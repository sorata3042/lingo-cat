import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProgressMap, UserPairProgress } from '@/types/card';

import { toProgressKey } from '../pair';
import { Grade } from '../srs';
import { DEFAULT_SETTINGS, type AppSettings, type LingoCatRepository } from '../storage';
import { LingoCatStore } from '../store';
import { pickWinner } from './merge';
import { StaleEpochError, type RemoteSnapshot, type RemoteSyncApi } from './remote';
import { SyncEngine, type SyncAccount } from './syncEngine';
import type { SyncMeta, SyncMetaStore } from './syncMeta';

const DEBOUNCE = 1000;
const RETRY = 5000;
const PAIR = 'en->ja';

class MemoryRepository implements LingoCatRepository {
    readonly keys: readonly string[] = [];
    progress: ProgressMap = {};
    settings: AppSettings = DEFAULT_SETTINGS;
    loadProgress = () => this.progress;
    saveProgress = (p: ProgressMap) => void (this.progress = p);
    loadSettings = () => this.settings;
    saveSettings = (s: AppSettings) => void (this.settings = s);
}

class MemoryMetaStore implements SyncMetaStore {
    meta: SyncMeta | null = null;
    load = () => this.meta;
    save = (meta: SyncMeta) => void (this.meta = meta);
}

/** The backend: one record per account, applying the same rules as the SQL functions. */
class FakeServer {
    readonly accounts = new Map<string, { progress: Record<string, UserPairProgress>; epoch: number }>();
    offline = false;

    data(userId: string) {
        let data = this.accounts.get(userId);
        if (!data) {
            data = { progress: {}, epoch: 0 };
            this.accounts.set(userId, data);
        }
        return data;
    }

    cardIds(userId: string): string[] {
        return Object.values(this.data(userId).progress)
            .map((p) => p.cardId)
            .sort();
    }

    /** A fresh signed-in session for `userId`. */
    account(userId: string): SyncAccount {
        const check = () => {
            if (this.offline) throw new Error('network down');
        };
        const remote: RemoteSyncApi = {
            pull: async (): Promise<RemoteSnapshot> => {
                check();
                const { progress, epoch } = this.data(userId);
                return { progress: { ...progress }, resetEpoch: epoch };
            },
            pushProgress: async (entries, expectedEpoch) => {
                check();
                const data = this.data(userId);
                if (expectedEpoch !== data.epoch) throw new StaleEpochError();
                for (const entry of entries) {
                    const key = toProgressKey(entry.pairKey, entry.cardId);
                    const current = data.progress[key];
                    data.progress[key] = current ? pickWinner(current, entry) : entry;
                }
            },
            reset: async () => {
                check();
                const data = this.data(userId);
                data.progress = {};
                data.epoch += 1;
                return data.epoch;
            },
        };
        return { userId, remote };
    }
}

interface Device {
    repo: MemoryRepository;
    meta: MemoryMetaStore;
    store: LingoCatStore;
    engine: SyncEngine;
}

let server: FakeServer;
let online: boolean;

function device(storage?: Pick<Device, 'repo' | 'meta'>): Device {
    const repo = storage?.repo ?? new MemoryRepository();
    const meta = storage?.meta ?? new MemoryMetaStore();
    const store = new LingoCatStore(repo);
    const engine = new SyncEngine(store, meta, { debounceMs: DEBOUNCE, retryBaseMs: RETRY, isOnline: () => online });
    return { repo, meta, store, engine };
}

/** Simulate closing and reopening the app: same localStorage, new store and engine. */
function reload(old: Device): Device {
    old.engine.dispose();
    return device(old);
}

function cardIds(d: Device): string[] {
    return Object.values(d.store.getSnapshot().progress)
        .map((p) => p.cardId)
        .sort();
}

function goOffline(): void {
    server.offline = true;
    online = false;
}

function goOnline(): void {
    server.offline = false;
    online = true;
}

/** Let the debounce timer fire and the queued push settle. */
async function flushPush(): Promise<void> {
    await vi.advanceTimersByTimeAsync(DEBOUNCE + 1);
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-18T09:00:00.000Z'));
    server = new FakeServer();
    online = true;
});

afterEach(() => {
    vi.useRealTimers();
});

describe('SyncEngine', () => {
    it('starts signed out and does nothing for local changes', async () => {
        const a = device();
        a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
        await flushPush();
        expect(a.engine.getState().status).toBe('signed-out');
        expect(server.accounts.size).toBe(0);
    });

    it('uploads guest progress on first sign-in', async () => {
        const a = device();
        a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
        await a.engine.setAccount(server.account('alice'));

        expect(server.cardIds('alice')).toEqual(['hello-cat-01']);
        expect(a.engine.getState().status).toBe('synced');
        expect(a.meta.meta).toEqual({ userId: 'alice', resetEpoch: 0, resetPending: false });
    });

    it('brings another device’s cards down and merges them with local ones', async () => {
        const a = device();
        a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
        await a.engine.setAccount(server.account('alice'));

        const b = device();
        b.store.recordReview(PAIR, 'yes-cat-01', Grade.Good);
        await b.engine.setAccount(server.account('alice'));

        expect(cardIds(b)).toEqual(['hello-cat-01', 'yes-cat-01']);
        await a.engine.syncNow();
        expect(cardIds(a)).toEqual(['hello-cat-01', 'yes-cat-01']);
    });

    it('keeps the newer review when both devices studied the same card', async () => {
        const a = device();
        const b = device();
        await a.engine.setAccount(server.account('alice'));
        await b.engine.setAccount(server.account('alice'));

        a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
        await flushPush();
        vi.setSystemTime(new Date('2026-11-19T09:00:00.000Z'));
        const newer = b.store.recordReview(PAIR, 'hello-cat-01', Grade.Again);
        await flushPush();

        await a.engine.syncNow();
        expect(a.store.getSnapshot().progress[toProgressKey(PAIR, 'hello-cat-01')]).toEqual(newer);
    });

    it('debounces pushes after local reviews', async () => {
        const a = device();
        await a.engine.setAccount(server.account('alice'));
        const push = vi.spyOn(server, 'data');

        a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
        a.store.recordReview(PAIR, 'yes-cat-01', Grade.Good);
        await vi.advanceTimersByTimeAsync(DEBOUNCE / 2);
        expect(push).not.toHaveBeenCalled();

        await flushPush();
        expect(push).toHaveBeenCalledTimes(1);
        expect(server.cardIds('alice')).toEqual(['hello-cat-01', 'yes-cat-01']);
    });

    it('pushes unsent changes immediately with flushNow (used before signing out)', async () => {
        const a = device();
        await a.engine.setAccount(server.account('alice'));
        a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
        await a.engine.flushNow();
        expect(server.cardIds('alice')).toEqual(['hello-cat-01']);
    });

    describe('failures', () => {
        it('reports offline, keeps the change, and pushes it on the next sync', async () => {
            const a = device();
            await a.engine.setAccount(server.account('alice'));

            goOffline();
            a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
            await flushPush();
            expect(a.engine.getState().status).toBe('offline');
            expect(server.cardIds('alice')).toEqual([]);

            goOnline();
            await a.engine.syncNow();
            expect(a.engine.getState().status).toBe('synced');
            expect(server.cardIds('alice')).toEqual(['hello-cat-01']);
        });

        it('reports an error when the backend fails while online', async () => {
            const a = device();
            server.offline = true;
            await a.engine.setAccount(server.account('alice'));
            expect(a.engine.getState().status).toBe('error');
        });

        it('retries on its own with exponential backoff', async () => {
            const a = device();
            a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
            server.offline = true;
            await a.engine.setAccount(server.account('alice'));
            expect(a.engine.getState().status).toBe('error');

            await vi.advanceTimersByTimeAsync(RETRY); // 1st retry fails too
            expect(a.engine.getState().status).toBe('error');

            server.offline = false;
            await vi.advanceTimersByTimeAsync(RETRY * 2 - 1); // 2nd retry is not due yet
            expect(a.engine.getState().status).toBe('error');
            await vi.advanceTimersByTimeAsync(1);
            expect(a.engine.getState().status).toBe('synced');
            expect(server.cardIds('alice')).toEqual(['hello-cat-01']);
        });
    });

    describe('reset', () => {
        it('spreads to other devices instead of being re-uploaded by them', async () => {
            const a = device();
            const b = device();
            a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
            await a.engine.setAccount(server.account('alice'));
            await b.engine.setAccount(server.account('alice'));
            expect(cardIds(b)).toEqual(['hello-cat-01']);

            a.store.resetProgress();
            await a.engine.syncNow();
            expect(server.data('alice')).toEqual({ progress: {}, epoch: 1 });

            await b.engine.syncNow();
            expect(cardIds(b)).toEqual([]);
            expect(server.cardIds('alice')).toEqual([]);

            // Studying after the reset still syncs normally.
            b.store.recordReview(PAIR, 'yes-cat-01', Grade.Good);
            await flushPush();
            await a.engine.syncNow();
            expect(cardIds(a)).toEqual(['yes-cat-01']);
        });

        it('made while offline is kept, retried after a reload, and not undone by the old server copy', async () => {
            let a = device();
            a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
            await a.engine.setAccount(server.account('alice'));

            goOffline();
            a.store.resetProgress();
            await vi.advanceTimersByTimeAsync(0);
            expect(a.engine.getState().status).toBe('offline');
            expect(a.meta.meta?.resetPending).toBe(true);

            a = reload(a); // App closed and reopened before it ever reached the server.
            goOnline();
            await a.engine.setAccount(server.account('alice'));

            expect(server.data('alice')).toEqual({ progress: {}, epoch: 1 });
            expect(cardIds(a)).toEqual([]);
            expect(a.meta.meta).toEqual({ userId: 'alice', resetEpoch: 1, resetPending: false });
        });

        it('does not depend on device clocks: a device running behind keeps reviews made after the reset', async () => {
            const a = device();
            const b = device();
            a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
            await a.engine.setAccount(server.account('alice'));
            await b.engine.setAccount(server.account('alice'));

            vi.setSystemTime(new Date('2026-11-20T09:00:00.000Z'));
            a.store.resetProgress();
            await a.engine.syncNow();

            vi.setSystemTime(new Date('2026-11-17T09:00:00.000Z')); // b's clock is three days slow
            await b.engine.syncNow();
            b.store.recordReview(PAIR, 'yes-cat-01', Grade.Good);
            await flushPush();

            await a.engine.syncNow();
            expect(cardIds(a)).toEqual(['yes-cat-01']);
            expect(server.cardIds('alice')).toEqual(['yes-cat-01']);
        });

        it('is not undone by a device that was offline with older unsent reviews', async () => {
            const a = device();
            const b = device();
            await a.engine.setAccount(server.account('alice'));
            await b.engine.setAccount(server.account('alice'));

            goOffline();
            b.store.recordReview(PAIR, 'hello-cat-01', Grade.Good); // stuck on b
            await flushPush();
            goOnline();

            a.store.resetProgress();
            await a.engine.syncNow();

            // b comes back: its stale push is refused, and it adopts the reset instead.
            await b.engine.flushNow();
            expect(server.data('alice')).toEqual({ progress: {}, epoch: 1 });
            expect(cardIds(b)).toEqual([]);
            expect(b.engine.getState().status).toBe('synced');
        });
    });

    describe('accounts', () => {
        it('never uploads one account’s progress into another account', async () => {
            const d = device();
            d.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
            await d.engine.setAccount(server.account('alice'));
            await d.engine.setAccount(null); // alice signs out; her progress stays on the device

            server.data('bob').progress = {}; // bob has an (empty) account
            await d.engine.setAccount(server.account('bob'));

            expect(server.cardIds('bob')).toEqual([]);
            expect(cardIds(d)).toEqual([]); // the device now shows bob's progress
            expect(server.cardIds('alice')).toEqual(['hello-cat-01']);
            expect(d.meta.meta?.userId).toBe('bob');
        });

        it('stops syncing after sign-out and keeps local progress', async () => {
            const a = device();
            a.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
            await a.engine.setAccount(server.account('alice'));
            await a.engine.setAccount(null);

            a.store.recordReview(PAIR, 'yes-cat-01', Grade.Good);
            await flushPush();
            expect(a.engine.getState().status).toBe('signed-out');
            expect(server.cardIds('alice')).toEqual(['hello-cat-01']);
            expect(cardIds(a)).toEqual(['hello-cat-01', 'yes-cat-01']);
        });

        it('merges progress made while signed out back into the same account', async () => {
            const a = device();
            await a.engine.setAccount(server.account('alice'));
            await a.engine.setAccount(null);
            a.store.recordReview(PAIR, 'yes-cat-01', Grade.Good);

            await a.engine.setAccount(server.account('alice'));
            expect(server.cardIds('alice')).toEqual(['yes-cat-01']);
        });
    });
});
