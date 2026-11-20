/**
 * Background sync between this device's store (localStorage) and a signed-in
 * account. The UI never waits on it: local writes stay instant, and the engine
 * pulls, merges and pushes behind the scenes.
 *
 * - Every remote operation runs through one promise queue, so a reset, a pull
 *   and a push never interleave.
 * - Resets are tracked by the account's reset *epoch* (a counter, not a clock),
 *   and a pending local reset is persisted and retried before anything else.
 * - Local progress is tied to the account it was synced with (`SyncMeta.userId`):
 *   signing in to a different account replaces it instead of uploading it.
 * - Failures are retried with exponential backoff.
 */
import type { ProgressMap, UserPairProgress } from '@/types/card';

import { toProgressKey } from '../pair';
import type { LocalChange } from '../store';
import { mergeProgress } from './merge';
import { StaleEpochError, type RemoteSyncApi } from './remote';
import type { SyncMeta, SyncMetaStore } from './syncMeta';

export type SyncStatus = 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error';

export interface SyncState {
    status: SyncStatus;
    /** Epoch ms of the last successful sync, or null. */
    lastSyncedAt: number | null;
}

/** The signed-in account to sync with. */
export interface SyncAccount {
    userId: string;
    remote: RemoteSyncApi;
}

/** The part of `LingoCatStore` the engine uses. */
export interface SyncTarget {
    getSnapshot(): { progress: ProgressMap };
    applyRemote(progress: ProgressMap): void;
    onLocalChange(listener: (change: LocalChange) => void): () => void;
}

export interface SyncEngineOptions {
    /** Wait this long after the last local change before pushing. */
    debounceMs?: number;
    /** First retry delay after a failure; doubles each time up to `maxRetryMs`. */
    retryBaseMs?: number;
    maxRetryMs?: number;
    isOnline?: () => boolean;
}

const DEFAULT_DEBOUNCE_MS = 2_000;
const DEFAULT_RETRY_BASE_MS = 5_000;
const DEFAULT_MAX_RETRY_MS = 5 * 60_000;

export class SyncEngine {
    private account: SyncAccount | null = null;
    private meta: SyncMeta | null;
    private state: SyncState = { status: 'signed-out', lastSyncedAt: null };
    private readonly listeners = new Set<() => void>();
    private readonly pendingProgress = new Map<string, UserPairProgress>();
    private queue: Promise<void> = Promise.resolve();
    private flushTimer: ReturnType<typeof setTimeout> | null = null;
    private retryTimer: ReturnType<typeof setTimeout> | null = null;
    private retryAttempt = 0;
    /** Bumped on every local reset, so a pull that started before one is discarded. */
    private resets = 0;
    private readonly debounceMs: number;
    private readonly retryBaseMs: number;
    private readonly maxRetryMs: number;
    private readonly isOnline: () => boolean;
    private readonly unsubscribeStore: () => void;

    constructor(
        private readonly target: SyncTarget,
        private readonly metaStore: SyncMetaStore,
        options: SyncEngineOptions = {},
    ) {
        this.meta = metaStore.load();
        this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
        this.retryBaseMs = options.retryBaseMs ?? DEFAULT_RETRY_BASE_MS;
        this.maxRetryMs = options.maxRetryMs ?? DEFAULT_MAX_RETRY_MS;
        this.isOnline = options.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false);
        this.unsubscribeStore = target.onLocalChange(this.onLocalChange);
    }

    // --- Status (useSyncExternalStore contract) --------------------------------

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    getState = (): SyncState => this.state;

    // --- Control ----------------------------------------------------------------

    /** Signed in: start syncing with `account`. Signed out: pass null to stop. */
    setAccount(account: SyncAccount | null): Promise<void> {
        this.account = account;
        this.clearPending();
        this.cancelRetry();
        if (account === null) {
            this.setState({ status: 'signed-out', lastSyncedAt: null });
            return this.queue;
        }
        return this.syncNow();
    }

    /** Pull, merge into this device, and push whatever the account is missing. */
    syncNow = (): Promise<void> => this.enqueue((account) => this.fullSync(account));

    /** Send a pending reset and unpushed changes now (e.g. right before signing out). */
    flushNow = (): Promise<void> => {
        this.cancelFlushTimer();
        return this.enqueue((account) => this.pushPending(account, true));
    };

    /** Detach from the store and stop timers. */
    dispose(): void {
        this.unsubscribeStore();
        this.cancelFlushTimer();
        this.cancelRetry();
        this.account = null;
    }

    // --- Local changes ------------------------------------------------------------

    private onLocalChange = (change: LocalChange): void => {
        const account = this.account;
        if (account === null) return;
        if (change.kind === 'reset') {
            this.resets += 1;
            this.clearPending();
            // Persist the intent first, so it survives a failure or a reload.
            const resetEpoch = this.meta?.userId === account.userId ? this.meta.resetEpoch : 0;
            this.saveMeta({ userId: account.userId, resetEpoch, resetPending: true });
            void this.syncNow();
            return;
        }
        if (change.entries.length === 0) return;
        for (const entry of change.entries) {
            this.pendingProgress.set(toProgressKey(entry.pairKey, entry.cardId), entry);
        }
        this.scheduleFlush();
    };

    private scheduleFlush(): void {
        this.cancelFlushTimer();
        this.flushTimer = setTimeout(() => {
            this.flushTimer = null;
            void this.enqueue((account) => this.pushPending(account, true));
        }, this.debounceMs);
    }

    // --- Remote operations (only ever run inside `enqueue`) --------------------------

    /**
     * Push pending entries. Falls back to a full sync when this device hasn't
     * synced with this account yet, or (if `resyncIfStale`) when another device
     * reset the account since our last pull.
     */
    private async pushPending(account: SyncAccount, resyncIfStale: boolean): Promise<void> {
        const meta = this.meta;
        if (meta === null || meta.userId !== account.userId) return this.fullSync(account);
        if (meta.resetPending) await this.sendReset(account);

        const entries = [...this.pendingProgress.values()];
        if (entries.length === 0) return this.markSynced();
        this.pendingProgress.clear();
        try {
            await account.remote.pushProgress(entries, this.requireMeta(account).resetEpoch);
        } catch (error) {
            if (error instanceof StaleEpochError && resyncIfStale) {
                // Another device reset the account: these entries predate it, so drop them.
                return this.fullSync(account);
            }
            // Keep them for the next attempt, unless a newer local change replaced them.
            for (const entry of entries) {
                const key = toProgressKey(entry.pairKey, entry.cardId);
                if (!this.pendingProgress.has(key)) this.pendingProgress.set(key, entry);
            }
            throw error;
        }
        this.markSynced();
    }

    private async fullSync(account: SyncAccount): Promise<void> {
        this.cancelFlushTimer();
        this.setState({ ...this.state, status: 'syncing' });

        const known = this.meta;
        const sameAccount = known?.userId === account.userId;
        if (sameAccount && known.resetPending) await this.sendReset(account);

        const resetsBefore = this.resets;
        const theirs = await account.remote.pull();
        // Signed out, switched account, or reset meanwhile: this pull is stale (a new sync is queued).
        if (account !== this.account || resetsBefore !== this.resets) return;

        let ours: ProgressMap;
        if (known === null) {
            ours = this.target.getSnapshot().progress; // Guest progress on a never-synced device: adopt it.
        } else if (!sameAccount) {
            ours = {}; // Progress synced with another account: never upload it into this one.
        } else if (theirs.resetEpoch !== this.requireMeta(account).resetEpoch) {
            ours = {}; // The account was reset on another device since our last sync.
        } else {
            ours = this.target.getSnapshot().progress;
        }
        if (Object.keys(ours).length === 0) this.pendingProgress.clear();

        const { merged, toPush } = mergeProgress(ours, theirs.progress);
        this.target.applyRemote(merged);
        this.saveMeta({ userId: account.userId, resetEpoch: theirs.resetEpoch, resetPending: false });

        for (const entry of toPush) this.pendingProgress.set(toProgressKey(entry.pairKey, entry.cardId), entry);
        // Don't recurse into another full sync if the account was reset again in between; the retry handles it.
        await this.pushPending(account, false);
    }

    private async sendReset(account: SyncAccount): Promise<void> {
        const resetEpoch = await account.remote.reset();
        this.saveMeta({ userId: account.userId, resetEpoch, resetPending: false });
    }

    // --- Queue, retries and state ------------------------------------------------------

    private enqueue(operation: (account: SyncAccount) => Promise<void>): Promise<void> {
        const run = async (): Promise<void> => {
            const account = this.account;
            if (account === null) return;
            try {
                await operation(account);
                this.cancelRetry();
                this.retryAttempt = 0;
            } catch {
                if (account === this.account) {
                    this.setState({ ...this.state, status: this.isOnline() ? 'error' : 'offline' });
                    this.scheduleRetry();
                }
            }
        };
        this.queue = this.queue.then(run);
        return this.queue;
    }

    private scheduleRetry(): void {
        if (this.retryTimer !== null) return;
        const delay = Math.min(this.retryBaseMs * 2 ** this.retryAttempt, this.maxRetryMs);
        this.retryAttempt += 1;
        this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            void this.syncNow();
        }, delay);
    }

    private cancelRetry(): void {
        if (this.retryTimer !== null) clearTimeout(this.retryTimer);
        this.retryTimer = null;
    }

    private requireMeta(account: SyncAccount): SyncMeta {
        if (this.meta === null || this.meta.userId !== account.userId) throw new Error('Sync state is missing.');
        return this.meta;
    }

    private saveMeta(meta: SyncMeta): void {
        this.meta = meta;
        this.metaStore.save(meta);
    }

    private markSynced(): void {
        this.setState({ status: 'synced', lastSyncedAt: Date.now() });
    }

    private clearPending(): void {
        this.cancelFlushTimer();
        this.pendingProgress.clear();
    }

    private cancelFlushTimer(): void {
        if (this.flushTimer !== null) clearTimeout(this.flushTimer);
        this.flushTimer = null;
    }

    private setState(state: SyncState): void {
        this.state = state;
        for (const listener of this.listeners) listener();
    }
}
