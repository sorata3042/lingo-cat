/**
 * Per-device sync bookkeeping, persisted under `lingocat:sync` so it survives
 * reloads: which account this device's progress was last synced with, which
 * reset epoch it has seen, and whether a local reset still has to reach the
 * account.
 */

export interface SyncMeta {
    /** Supabase user id the local progress belongs to. */
    userId: string;
    /** The account's reset epoch as of the last successful sync. */
    resetEpoch: number;
    /** "Reset progress" was pressed while signed in and the account hasn't confirmed it yet. */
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

/** localStorage-backed store; storage errors (private mode, quota) fall back to "unknown". */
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
