import type { ProgressMap, UserPairProgress } from '@/types/card';

export interface RemoteSnapshot {
    progress: ProgressMap;
    resetEpoch: number;
}

export interface RemoteSyncApi {
    pull(): Promise<RemoteSnapshot>;
    /**
     * Upsert entries; the backend keeps whichever copy wins `pickWinner`.
     * Throws `StaleEpochError` if the account was reset since `expectedEpoch`.
     */
    pushProgress(entries: readonly UserPairProgress[], expectedEpoch: number): Promise<void>;
    reset(): Promise<number>;
}

export class StaleEpochError extends Error {
    constructor() {
        super('The account was reset on another device.');
        this.name = 'StaleEpochError';
    }
}
