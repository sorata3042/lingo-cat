import { describe, expect, it } from 'vitest';

import { addActivityDay, computeStreak, localDayKey } from './stats';

/** Local noon, so day arithmetic never trips over DST transitions or the test machine's time zone. */
function day(year: number, month: number, date: number): Date {
    return new Date(year, month - 1, date, 12);
}

describe('localDayKey', () => {
    it('formats the local calendar day with zero padding', () => {
        expect(localDayKey(day(2026, 3, 5))).toBe('2026-03-05');
        expect(localDayKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    });
});

describe('addActivityDay', () => {
    it('adds a day and keeps the log sorted', () => {
        expect(addActivityDay(['2026-11-17', '2026-11-15'], '2026-11-16')).toEqual([
            '2026-11-15',
            '2026-11-16',
            '2026-11-17',
        ]);
    });

    it('does not duplicate a day and does not mutate its input', () => {
        const days = ['2026-11-17'];
        const result = addActivityDay(days, '2026-11-17');
        expect(result).toEqual(['2026-11-17']);
        expect(result).not.toBe(days);
    });

    it('keeps only the most recent 400 days', () => {
        const days = Array.from({ length: 400 }, (_, i) => localDayKey(new Date(2025, 0, 1 + i, 12)));
        const result = addActivityDay(days, '2027-01-01');
        expect(result).toHaveLength(400);
        expect(result[0]).toBe(days[1]);
        expect(result.at(-1)).toBe('2027-01-01');
    });
});

describe('computeStreak', () => {
    const today = day(2026, 11, 18);

    it('is zero with no activity', () => {
        expect(computeStreak([], today)).toBe(0);
    });

    it('counts consecutive days ending today', () => {
        expect(computeStreak(['2026-11-16', '2026-11-17', '2026-11-18'], today)).toBe(3);
    });

    it('keeps a streak that ended yesterday alive', () => {
        expect(computeStreak(['2026-11-16', '2026-11-17'], today)).toBe(2);
    });

    it('drops a streak that ended two days ago', () => {
        expect(computeStreak(['2026-11-15', '2026-11-16'], today)).toBe(0);
    });

    it('stops at the first gap', () => {
        expect(computeStreak(['2026-11-14', '2026-11-16', '2026-11-17', '2026-11-18'], today)).toBe(3);
    });

    it('counts across month and year boundaries', () => {
        expect(computeStreak(['2026-02-27', '2026-02-28', '2026-03-01'], day(2026, 3, 1))).toBe(3);
        expect(computeStreak(['2025-12-30', '2025-12-31', '2026-01-01'], day(2026, 1, 1))).toBe(3);
    });

    it('ignores unordered input', () => {
        expect(computeStreak(['2026-11-18', '2026-11-16', '2026-11-17'], today)).toBe(3);
    });
});
