/**
 * The merge rule as data, shared by the client tests (merge.test.ts, against
 * `pickWinner`) and the database check (`npm run db:verify`, against the
 * `merge_progress` SQL function), so the two implementations can't drift apart.
 *
 * Plain data with no runtime imports, so plain Node can load it from scripts/.
 */

export interface MergeRuleSide {
    repetitions: number;
    lastReviewedAt: string;
}

export interface MergeRuleCase {
    name: string;
    /** The copy already stored (server) or held first (client). */
    stored: MergeRuleSide;
    incoming: MergeRuleSide;
    winner: 'stored' | 'incoming';
}

const EARLY = '2026-11-18T09:00:00.000Z';
const LATE = '2026-11-19T09:00:00.000Z';

export const MERGE_RULE_CASES: readonly MergeRuleCase[] = [
    {
        name: 'a reviewed copy beats a newer introduced-only copy',
        stored: { repetitions: 2, lastReviewedAt: EARLY },
        incoming: { repetitions: 0, lastReviewedAt: LATE },
        winner: 'stored',
    },
    {
        name: 'an older reviewed copy replaces an introduced-only copy',
        stored: { repetitions: 0, lastReviewedAt: LATE },
        incoming: { repetitions: 1, lastReviewedAt: EARLY },
        winner: 'incoming',
    },
    {
        name: 'a copy reviewed twice or more beats a newer single review',
        stored: { repetitions: 5, lastReviewedAt: EARLY },
        incoming: { repetitions: 1, lastReviewedAt: LATE },
        winner: 'stored',
    },
    {
        name: 'an older copy reviewed twice replaces a newer single review',
        stored: { repetitions: 1, lastReviewedAt: LATE },
        incoming: { repetitions: 2, lastReviewedAt: EARLY },
        winner: 'incoming',
    },
    {
        name: 'between two copies reviewed twice or more the newer wins, even with fewer repetitions',
        stored: { repetitions: 5, lastReviewedAt: EARLY },
        incoming: { repetitions: 2, lastReviewedAt: LATE },
        winner: 'incoming',
    },
    {
        name: 'between two copies reviewed twice or more the older loses, even with more repetitions',
        stored: { repetitions: 2, lastReviewedAt: LATE },
        incoming: { repetitions: 5, lastReviewedAt: EARLY },
        winner: 'stored',
    },
    {
        name: 'between two single reviews the newer wins',
        stored: { repetitions: 1, lastReviewedAt: EARLY },
        incoming: { repetitions: 1, lastReviewedAt: LATE },
        winner: 'incoming',
    },
    {
        name: 'between two single reviews the older loses',
        stored: { repetitions: 1, lastReviewedAt: LATE },
        incoming: { repetitions: 1, lastReviewedAt: EARLY },
        winner: 'stored',
    },
    {
        name: 'a time tie goes to more repetitions',
        stored: { repetitions: 2, lastReviewedAt: LATE },
        incoming: { repetitions: 3, lastReviewedAt: LATE },
        winner: 'incoming',
    },
    {
        name: 'a time tie with fewer repetitions loses',
        stored: { repetitions: 3, lastReviewedAt: LATE },
        incoming: { repetitions: 2, lastReviewedAt: LATE },
        winner: 'stored',
    },
    {
        name: 'a full tie keeps the stored copy',
        stored: { repetitions: 2, lastReviewedAt: LATE },
        incoming: { repetitions: 2, lastReviewedAt: LATE },
        winner: 'stored',
    },
    {
        name: 'between two introduced-only copies the newer wins',
        stored: { repetitions: 0, lastReviewedAt: EARLY },
        incoming: { repetitions: 0, lastReviewedAt: LATE },
        winner: 'incoming',
    },
];
