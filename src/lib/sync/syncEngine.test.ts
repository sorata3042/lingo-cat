import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProgressMap, UserPairProgress } from '@/types/card';

import { toProgressKey } from '../pair';
import { Grade, reviewProgress } from '../srs';
import { DEFAULT_SETTINGS, type AppSettings, type LingoCatRepository } from '../storage';
import { LingoCatStore } from '../store';
import { pickWinner, type ProgressMergeResult } from './merge';
import { StaleEpochError, type RemoteSnapshot, type RemoteSyncApi } from './remote';
import { SyncEngine, type SyncAccount } from './syncEngine';
import type { SyncMeta, SyncMetaStore } from './syncMeta';

/** Makes the engine merge like an app version from before a longer history beat a newer single review. */
const client = vi.hoisted(() => ({ usesOldRule: false }));

vi.mock('./merge', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./merge')>();
    return {
        ...actual,
        mergeProgress: (local: ProgressMap, remote: ProgressMap) =>
            client.usesOldRule ? oldMergeProgress(local, remote) : actual.mergeProgress(local, remote),
    };
});

/** The previous merge rule: any reviewed copy beats an introduced one, then the newer review wins. */
function oldPickWinner(a: UserPairProgress, b: UserPairProgress): UserPairProgress {
    if (a.repetitions > 0 !== b.repetitions > 0) return a.repetitions > 0 ? a : b;
    const [aTime, bTime] = [Date.parse(a.lastReviewedAt), Date.parse(b.lastReviewedAt)];
    if (aTime !== bTime) return aTime > bTime ? a : b;
    return b.repetitions > a.repetitions ? b : a;
}

function oldMergeProgress(local: ProgressMap, remote: ProgressMap): ProgressMergeResult {
    const merged: Record<string, UserPairProgress> = { ...remote };
    const toPush: UserPairProgress[] = [];
    for (const [key, entry] of Object.entries(local)) {
        merged[key] = remote[key] ? oldPickWinner(remote[key], entry) : entry;
        if (merged[key] === entry) toPush.push(entry);
    }
    return { merged, toPush };
}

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
    /** The merge rule in `merge_progress`. */
    rule = pickWinner;
    /** Number of accepted pushes. */
    pushes = 0;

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
                // Copies, like parsed JSON: the engine must not see its own objects come back.
                return { progress: structuredClone(progress), resetEpoch: epoch };
            },
            pushProgress: async (entries, expectedEpoch) => {
                check();
                const data = this.data(userId);
                if (expectedEpoch !== data.epoch) throw new StaleEpochError();
                this.pushes += 1;
                for (const entry of entries) {
                    const key = toProgressKey(entry.pairKey, entry.cardId);
                    const current = data.progress[key];
                    data.progress[key] = current ? this.rule(current, entry) : entry;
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
    client.usesOldRule = false;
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

    describe('first reviews on a device that has not pulled the account yet', () => {
        const DAY = 24 * 60 * 60 * 1000;

        /** A card the account has reviewed three times, last a day before the test starts. */
        function mature(cardId: string): UserPairProgress {
            let progress: UserPairProgress | undefined;
            for (const daysAgo of [20, 10, 1]) {
                progress = reviewProgress(PAIR, cardId, progress, Grade.Good, new Date(Date.now() - daysAgo * DAY));
            }
            return progress!;
        }

        function store(...entries: UserPairProgress[]): void {
            for (const entry of entries) server.data('alice').progress[toProgressKey(PAIR, entry.cardId)] = entry;
        }

        const onServer = (cardId: string) => server.data('alice').progress[toProgressKey(PAIR, cardId)];
        const onDevice = (d: Device, cardId: string) => d.store.getSnapshot().progress[toProgressKey(PAIR, cardId)];

        /** Sync repeatedly: each sync ends without an error and pushes at most once, and nothing runs in between. */
        async function expectSettled(d: Device): Promise<void> {
            for (let i = 0; i < 3; i++) {
                const before = server.pushes;
                await d.engine.syncNow();
                expect(d.engine.getState().status).toBe('synced');
                expect(server.pushes - before).toBeLessThanOrEqual(1);

                const after = server.pushes;
                await vi.advanceTimersByTimeAsync(10 * RETRY);
                expect(server.pushes).toBe(after);
                expect(d.engine.getState().status).toBe('synced');
            }
        }

        it('a test-out keeps the account’s mature schedules and uploads the cards it lacked', async () => {
            const hello = mature('hello-cat-01');
            const no = mature('no-cat-01');
            store(hello, no);

            goOffline();
            const d = device();
            await d.engine.setAccount(server.account('alice')); // Signed in, but the first pull fails.
            d.store.passTestOut(
                PAIR,
                ['hello-cat-01', 'yes-cat-01'],
                ['hello-cat-01', 'no-cat-01', 'water-cat-01', 'yes-cat-01'],
            );
            expect(onDevice(d, 'hello-cat-01').repetitions).toBe(1);
            goOnline();
            await d.engine.syncNow();
            await flushPush();

            for (const card of [hello, no]) {
                expect(onServer(card.cardId)).toEqual(card);
                expect(onDevice(d, card.cardId)).toEqual(card);
            }
            expect(onServer('yes-cat-01').repetitions).toBe(1);
            expect(onServer('water-cat-01').repetitions).toBe(0);
            expect(server.data('alice').progress).toEqual(d.store.getSnapshot().progress);

            const { pushes } = server;
            await expectSettled(d);
            expect(server.pushes).toBe(pushes); // Both sides agree, so nothing is pushed again.
        });

        it('new app, old server rule: settles, and the device keeps its longer history', async () => {
            server.rule = oldPickWinner;
            const hello = mature('hello-cat-01');
            const single = reviewProgress(PAIR, 'hello-cat-01', undefined, Grade.Good, new Date());
            store(single);

            const d = device();
            d.store.applyRemote({ [toProgressKey(PAIR, 'hello-cat-01')]: hello });
            await d.engine.setAccount(server.account('alice'));
            await expectSettled(d);
            expect(onDevice(d, 'hello-cat-01')).toEqual(hello);
            expect(onServer('hello-cat-01')).toEqual(single); // The old rule refuses it, without an error.

            server.rule = pickWinner; // The migration is applied: the next sync heals the account.
            await expectSettled(d);
            expect(onServer('hello-cat-01')).toEqual(hello);
        });

        it('new app, old server rule: settles after a first review made before the first pull', async () => {
            server.rule = oldPickWinner;
            const hello = mature('hello-cat-01');
            store(hello);

            goOffline();
            const d = device();
            await d.engine.setAccount(server.account('alice'));
            d.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
            goOnline();
            await expectSettled(d);
            expect(onDevice(d, 'hello-cat-01')).toEqual(hello);
        });

        it('old app, new server rule: settles, and the account keeps its longer history', async () => {
            client.usesOldRule = true;
            const hello = mature('hello-cat-01');
            store(hello);

            const d = device();
            const single = d.store.recordReview(PAIR, 'hello-cat-01', Grade.Good);
            await d.engine.setAccount(server.account('alice'));
            await expectSettled(d);
            expect(onServer('hello-cat-01')).toEqual(hello);
            expect(onDevice(d, 'hello-cat-01')).toEqual(single);

            client.usesOldRule = false; // The app updates: the next sync brings the longer history down.
            await expectSettled(d);
            expect(onDevice(d, 'hello-cat-01')).toEqual(hello);
        });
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
