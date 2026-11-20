/** `RemoteSyncApi` backed by the tables and functions in supabase/migrations. */
import type { UserPairProgress } from '@/types/card';

import { toProgressKey } from '../pair';
import { isUserPairProgress } from '../storage';
import { StaleEpochError, type RemoteSnapshot, type RemoteSyncApi } from './remote';
import type { LingoCatSupabase } from './supabaseClient';

/** PostgREST returns at most this many rows per request, so larger reads are paged. */
const PAGE_SIZE = 1000;
/** Re-read if a reset lands mid-pull; give up (and let the engine retry later) after this many tries. */
const PULL_ATTEMPTS = 3;
/** SQLSTATE raised by merge_progress when the account was reset since the client's epoch. */
const STALE_EPOCH_CODE = 'LC409';

export class SupabaseRemote implements RemoteSyncApi {
    constructor(private readonly supabase: LingoCatSupabase) {}

    /**
     * Progress and the reset epoch come from separate requests, so the epoch is
     * read before and after the progress pages; a mismatch means a reset landed
     * in between and the read is repeated, keeping the snapshot consistent.
     */
    async pull(): Promise<RemoteSnapshot> {
        for (let attempt = 0; attempt < PULL_ATTEMPTS; attempt++) {
            const before = await this.readEpoch();
            const rows = await this.pageAll((from, to) =>
                this.supabase
                    .from('progress')
                    .select('pair_key, card_id, data')
                    .order('pair_key')
                    .order('card_id')
                    .range(from, to),
            );
            if ((await this.readEpoch()) !== before) continue;

            const progress: Record<string, UserPairProgress> = {};
            for (const row of rows) {
                // Rows are written by clients, so validate them like localStorage content.
                const entry = row.data;
                if (isUserPairProgress(entry) && entry.pairKey === row.pair_key && entry.cardId === row.card_id) {
                    progress[toProgressKey(entry.pairKey, entry.cardId)] = entry;
                }
            }
            return { progress, resetEpoch: before };
        }
        throw new Error('The account kept changing while syncing; will retry.');
    }

    async pushProgress(entries: readonly UserPairProgress[], expectedEpoch: number): Promise<void> {
        if (entries.length === 0) return;
        const { error } = await this.supabase.rpc('merge_progress', {
            entries: [...entries],
            expected_epoch: expectedEpoch,
        });
        if (error?.code === STALE_EPOCH_CODE) throw new StaleEpochError();
        if (error) throw error;
    }

    async reset(): Promise<number> {
        const { data, error } = await this.supabase.rpc('reset_progress');
        if (error) throw error;
        if (typeof data !== 'number') throw new Error('reset_progress returned no epoch.');
        return data;
    }

    private async readEpoch(): Promise<number> {
        const { data, error } = await this.supabase.from('user_state').select('reset_epoch').maybeSingle();
        if (error) throw error;
        return data?.reset_epoch ?? 0;
    }

    private async pageAll<Row>(
        fetchPage: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: Error | null }>,
    ): Promise<Row[]> {
        const rows: Row[] = [];
        for (let from = 0; ; from += PAGE_SIZE) {
            const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
            if (error) throw error;
            rows.push(...(data ?? []));
            if (!data || data.length < PAGE_SIZE) return rows;
        }
    }
}
