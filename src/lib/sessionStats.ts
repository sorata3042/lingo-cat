/** Session summary numbers and the rule for celebrating them. Pure: first-try results in, plain values out. */
import type { QuizResult } from './sessionState';

export interface SessionStats {
    /** First-try answers given. */
    reviewed: number;
    correct: number;
    /** Whole percent of first tries that were right; 100 only when all of them were, 0 for no answers. */
    accuracy: number;
    /** Longest run of right answers in a row. */
    bestStreak: number;
    newlyMastered: number;
}

/** What kind of session ended. `remaining` is the number of cards still due after a review round. */
export type CelebrationSession =
    { kind: 'level' } | { kind: 'review'; remaining: number } | { kind: 'cram' } | { kind: 'testout'; passed: boolean };

/** Share of a test-out's cards that must be right on the first try. */
export const TEST_OUT_PASS_RATIO = 0.8;

/** Fewest right answers that pass a test-out of `total` cards. */
export function testOutPassMark(total: number): number {
    return Math.ceil(total * TEST_OUT_PASS_RATIO);
}

export function passesTestOut(correct: number, total: number): boolean {
    return total > 0 && correct >= testOutPassMark(total);
}

function accuracyPercent(correct: number, reviewed: number): number {
    if (reviewed === 0) return 0;
    if (correct === reviewed) return 100;
    return Math.min(99, Math.round((correct / reviewed) * 100));
}

/** Stats of a session's first-try results, in answer order. */
export function getSessionStats(results: readonly Pick<QuizResult, 'correct' | 'newlyMastered'>[]): SessionStats {
    let correct = 0;
    let streak = 0;
    let bestStreak = 0;
    let newlyMastered = 0;
    for (const result of results) {
        streak = result.correct ? streak + 1 : 0;
        bestStreak = Math.max(bestStreak, streak);
        if (result.correct) correct += 1;
        if (result.newlyMastered) newlyMastered += 1;
    }
    const reviewed = results.length;
    return { reviewed, correct, accuracy: accuracyPercent(correct, reviewed), bestStreak, newlyMastered };
}

/** Level quiz: a new mastery or a perfect score. Review: nothing left due. Test-out: passed. Cram: never. */
export function shouldCelebrate(stats: SessionStats, session: CelebrationSession): boolean {
    switch (session.kind) {
        case 'level':
            return stats.reviewed > 0 && (stats.newlyMastered >= 1 || stats.correct === stats.reviewed);
        case 'review':
            return session.remaining === 0;
        case 'cram':
            return false;
        case 'testout':
            return session.passed;
    }
}
