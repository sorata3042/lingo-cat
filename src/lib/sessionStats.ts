import type { QuizResult } from './sessionState';

export interface SessionStats {
    reviewed: number;
    correct: number;
    accuracy: number;
    bestStreak: number;
    newlyMastered: number;
}

export type CelebrationSession =
    { kind: 'level' } | { kind: 'review'; remaining: number } | { kind: 'cram' } | { kind: 'testout'; passed: boolean };

export const TEST_OUT_PASS_RATIO = 0.8;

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
