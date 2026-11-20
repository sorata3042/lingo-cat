/**
 * What the sync engine needs from a backend. `SupabaseRemote`
 * (./supabaseRemote.ts) implements it; tests use an in-memory fake.
 */
import type { ProgressMap, UserPairProgress } from '@/types/card';

export interface RemoteSnapshot {
    progress: ProgressMap;
    /** How many times the account has been reset (0 = never). */
    resetEpoch: number;
}

export interface RemoteSyncApi {
    pull(): Promise<RemoteSnapshot>;
    /**
     * Upsert entries; the backend keeps whichever copy wins `pickWinner`.
     * Throws `StaleEpochError` if the account was reset since `expectedEpoch`.
     */
    pushProgress(entries: readonly UserPairProgress[], expectedEpoch: number): Promise<void>;
    /** Delete all progress and return the account's new reset epoch. */
    reset(): Promise<number>;
}

/** The account was reset on another device; pull before pushing again. */
export class StaleEpochError extends Error {
    constructor() {
        super('The account was reset on another device.');
        this.name = 'StaleEpochError';
    }
}
