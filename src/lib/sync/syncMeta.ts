export interface SyncMeta {
    userId: string;
    resetEpoch: number;
    resetPending: boolean;
}

export interface SyncMetaStore {
    load(): SyncMeta | null;
    save(meta: SyncMeta): void;
}

export const SYNC_META_KEY = 'lingocat:sync';

export function parseSyncMeta(value: unknown): SyncMeta | null {
    if (typeof value !== 'object' || value === null) return null;
    const { userId, resetEpoch, resetPending } = value as Record<string, unknown>;
    if (typeof userId !== 'string' || userId === '') return null;
    if (typeof resetEpoch !== 'number' || !Number.isInteger(resetEpoch) || resetEpoch < 0) return null;
    if (typeof resetPending !== 'boolean') return null;
    return { userId, resetEpoch, resetPending };
}

export class LocalSyncMetaStore implements SyncMetaStore {
    load(): SyncMeta | null {
        try {
            const raw = window.localStorage.getItem(SYNC_META_KEY);
            return raw === null ? null : parseSyncMeta(JSON.parse(raw));
        } catch {
            return null;
        }
    }

    save(meta: SyncMeta): void {
        try {
            window.localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
        } catch {
            // Storage blocked: the engine keeps the value in memory for this session.
        }
    }
}
