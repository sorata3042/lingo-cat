import { describe, expect, it } from 'vitest';

import { getSessionStats, shouldCelebrate, type SessionStats } from './sessionStats';

/** Results from a string of answers: `+` right, `-` wrong, `*` right and newly mastered. */
function results(answers: string) {
    return [...answers].map((a) => ({ correct: a !== '-', ...(a === '*' && { newlyMastered: true }) }));
}

function statsOf(answers: string): SessionStats {
    return getSessionStats(results(answers));
}

describe('getSessionStats', () => {
    it('is all zeros for no results', () => {
        expect(getSessionStats([])).toEqual({
            reviewed: 0,
            correct: 0,
            accuracy: 0,
            bestStreak: 0,
            newlyMastered: 0,
        });
    });

    it('reports a perfect session', () => {
        expect(statsOf('++*+')).toEqual({ reviewed: 4, correct: 4, accuracy: 100, bestStreak: 4, newlyMastered: 1 });
    });

    it('reports an all-wrong session', () => {
        expect(statsOf('---')).toEqual({ reviewed: 3, correct: 0, accuracy: 0, bestStreak: 0, newlyMastered: 0 });
    });

    it.each([
        ['+++-+', 3], // broken, then a shorter run
        ['+-+++', 3], // resumed with a longer run
        ['-++-++-', 2],
        ['+-+-+', 1],
        ['-+', 1],
    ])('finds the longest run of right answers in %s', (answers, bestStreak) => {
        expect(statsOf(answers).bestStreak).toBe(bestStreak);
    });

    it('rounds accuracy to the nearest whole percent', () => {
        expect(statsOf('+++++++-').accuracy).toBe(88); // 87.5
        expect(statsOf('++-').accuracy).toBe(67);
        expect(statsOf('+--').accuracy).toBe(33);
    });

    it('reports 100% only when every answer was right', () => {
        expect(statsOf(`${'+'.repeat(199)}-`).accuracy).toBe(99);
        expect(statsOf(`${'+'.repeat(999)}-`).accuracy).toBe(99);
        expect(statsOf('+'.repeat(200)).accuracy).toBe(100);
    });

    it('counts only results flagged as newly mastered', () => {
        expect(statsOf('*-+*').newlyMastered).toBe(2);
        expect(getSessionStats([{ correct: true, newlyMastered: false }, { correct: true }]).newlyMastered).toBe(0);
    });

    it('leaves the results untouched', () => {
        const input = Object.freeze(results('+-*'));
        expect(() => getSessionStats(input)).not.toThrow();
        expect(input).toEqual(results('+-*'));
    });
});

describe('shouldCelebrate', () => {
    it.each([
        ['every answer right', '+++', true],
        ['a new mastery despite a miss', '*-+', true],
        ['a miss and no new mastery', '++-', false],
        ['99% accuracy', `${'+'.repeat(199)}-`, false],
        ['nothing right', '--', false],
        ['no answers', '', false],
    ])('level quiz with %s', (_, answers, expected) => {
        expect(shouldCelebrate(statsOf(answers), { kind: 'level' })).toBe(expected);
    });

    it('celebrates a review only when nothing is left due', () => {
        for (const answers of ['+++', '*-+', '---']) {
            expect(shouldCelebrate(statsOf(answers), { kind: 'review', remaining: 0 })).toBe(true);
            expect(shouldCelebrate(statsOf(answers), { kind: 'review', remaining: 1 })).toBe(false);
        }
    });

    it('never celebrates a cram session', () => {
        for (const answers of ['+++', '*', '-', '']) {
            expect(shouldCelebrate(statsOf(answers), { kind: 'cram' })).toBe(false);
        }
    });
});
