/**
 * Pure conflict resolution for cross-device sync. The same rule runs on the
 * server (`merge_progress` in supabase/migrations), so both sides always agree
 * on which copy of a card's schedule wins; mergeRuleCases.ts holds the cases
 * both are tested against.
 */
import type { ProgressMap, UserPairProgress } from '@/types/card';

/**
 * Which copy of one card's progress to keep:
 * 1. a reviewed entry beats one only introduced in Learn mode (repetitions 0),
 * 2. otherwise the more recent review wins,
 * 3. a tie goes to more repetitions, then to `a`.
 */
export function pickWinner(a: UserPairProgress, b: UserPairProgress): UserPairProgress {
    const aReviewed = a.repetitions > 0;
    const bReviewed = b.repetitions > 0;
    if (aReviewed !== bReviewed) return aReviewed ? a : b;

    const aTime = Date.parse(a.lastReviewedAt);
    const bTime = Date.parse(b.lastReviewedAt);
    if (aTime !== bTime) return aTime > bTime ? a : b;

    return b.repetitions > a.repetitions ? b : a;
}

export interface ProgressMergeResult {
    merged: ProgressMap;
    /** Local entries the remote is missing or holds an older copy of. */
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
