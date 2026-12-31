/**
 * Pure conflict resolution for cross-device sync. The same rule runs on the
 * server (`merge_progress` in supabase/migrations), so both sides always agree
 * on which copy of a card's schedule wins; mergeRuleCases.ts holds the cases
 * both are tested against.
 */
import type { ProgressMap, UserPairProgress } from '@/types/card';

/**
 * Which copy of one card's progress to keep:
 * 1. reviewed twice or more beats reviewed once, which beats only introduced in Learn mode (repetitions 0):
 *    repetitions never go down, so a first review next to a longer history was made without knowing about it,
 * 2. otherwise the more recent review wins,
 * 3. a tie goes to more repetitions, then to `a`.
 */
export function pickWinner(a: UserPairProgress, b: UserPairProgress): UserPairProgress {
    const aHistory = Math.min(a.repetitions, 2);
    const bHistory = Math.min(b.repetitions, 2);
    if (aHistory !== bHistory) return aHistory > bHistory ? a : b;

    const aTime = Date.parse(a.lastReviewedAt);
    const bTime = Date.parse(b.lastReviewedAt);
    if (aTime !== bTime) return aTime > bTime ? a : b;

    return b.repetitions > a.repetitions ? b : a;
}

export interface ProgressMergeResult {
    merged: ProgressMap;
    /** Local entries the remote is missing or holds a losing copy of. */
    toPush: UserPairProgress[];
}

export function mergeProgress(local: ProgressMap, remote: ProgressMap): ProgressMergeResult {
    const merged: Record<string, UserPairProgress> = { ...remote };
    const toPush: UserPairProgress[] = [];
    for (const [key, entry] of Object.entries(local)) {
        const theirs = remote[key];
        // `pickWinner(theirs, entry)` keeps the remote copy on a full tie, so nothing is re-pushed.
        const winner = theirs ? pickWinner(theirs, entry) : entry;
        merged[key] = winner;
        if (winner === entry) toPush.push(entry);
    }
    return { merged, toPush };
}
