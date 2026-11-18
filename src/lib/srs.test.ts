import { describe, expect, it } from 'vitest';

import type { PairKey, ProgressMap, UserPairProgress } from '@/types/card';

import { toProgressKey } from './pair';
import {
    createProgress,
    deserializeFsrsCard,
    formatInterval,
    getDueCardIds,
    getPairProgress,
    Grade,
    gradeAnswer,
    isDue,
    isMastered,
    MASTERED_INTERVAL_DAYS,
    reviewProgress,
    serializeFsrsCard,
    summarizeCards,
} from './srs';

const PAIR: PairKey = 'en->ja';
const CARD = 'hungry-cat-01';
const T0 = new Date('2026-11-18T09:00:00.000Z');

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function at(offsetMs: number): Date {
    return new Date(T0.getTime() + offsetMs);
}

/** Answer "Good" every time the card comes due until the scheduler graduates it to review. */
function graduate(): UserPairProgress {
    let progress = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
    for (let i = 0; i < 10 && progress.fsrs.scheduleStatus !== 'review'; i += 1) {
        progress = reviewProgress(PAIR, CARD, progress, Grade.Good, new Date(progress.dueDate));
    }
    expect(progress.fsrs.scheduleStatus).toBe('review');
    return progress;
}

function progressMap(...entries: UserPairProgress[]): ProgressMap {
    return Object.fromEntries(entries.map((p) => [toProgressKey(p.pairKey, p.cardId), p]));
}

/** A progress record due at `dueAt`, for query tests that don't care about FSRS internals. */
function dueAt(cardId: string, due: Date, pairKey: PairKey = PAIR): UserPairProgress {
    const base = createProgress(pairKey, cardId, T0);
    return { ...base, dueDate: due.toISOString() };
}

describe('createProgress', () => {
    it('tracks a new card that is due immediately', () => {
        const progress = createProgress(PAIR, CARD, T0);
        expect(progress).toMatchObject({
            pairKey: PAIR,
            cardId: CARD,
            dueDate: T0.toISOString(),
            lastReviewedAt: T0.toISOString(),
            intervalDays: 0,
            repetitions: 0,
            lapses: 0,
        });
        expect(progress.fsrs.scheduleStatus).toBe('new');
        expect(isDue(progress, T0)).toBe(true);
    });
});

describe('FSRS card serialization', () => {
    it('round-trips through JSON without loss', () => {
        const { fsrs } = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
        const json = JSON.parse(JSON.stringify(fsrs)) as typeof fsrs;
        expect(serializeFsrsCard(deserializeFsrsCard(json))).toEqual(fsrs);
    });
});

describe('reviewProgress', () => {
    it('schedules a correct first answer into the future', () => {
        const progress = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
        expect(progress.repetitions).toBe(1);
        expect(progress.lapses).toBe(0);
        expect(progress.lastReviewedAt).toBe(T0.toISOString());
        expect(new Date(progress.dueDate).getTime()).toBeGreaterThan(T0.getTime());
        expect(progress.easeFactor).toBe(progress.fsrs.difficulty);
    });

    it('brings a missed card back sooner than a correct one', () => {
        const missed = reviewProgress(PAIR, CARD, undefined, Grade.Again, T0);
        const good = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
        expect(new Date(missed.dueDate).getTime()).toBeLessThan(new Date(good.dueDate).getTime());
        expect(new Date(missed.dueDate).getTime()).toBeLessThanOrEqual(at(10 * MINUTE).getTime());
    });

    it('counts repetitions across reviews', () => {
        const first = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
        const second = reviewProgress(PAIR, CARD, first, Grade.Good, new Date(first.dueDate));
        expect(second.repetitions).toBe(2);
    });

    it('does not mutate the previous record', () => {
        const previous = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
        const snapshot = structuredClone(previous);
        reviewProgress(PAIR, CARD, previous, Grade.Again, new Date(previous.dueDate));
        expect(previous).toEqual(snapshot);
    });

    it('does not count a lapse for a card that is still being learned', () => {
        const learning = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
        expect(learning.fsrs.scheduleStatus).not.toBe('review');
        const missed = reviewProgress(PAIR, CARD, learning, Grade.Again, new Date(learning.dueDate));
        expect(missed.lapses).toBe(0);
    });

    it('counts a lapse when a learned card is forgotten', () => {
        const learned = graduate();
        const forgotten = reviewProgress(PAIR, CARD, learned, Grade.Again, new Date(learned.dueDate));
        expect(forgotten.lapses).toBe(1);
        expect(forgotten.fsrs.scheduleStatus).not.toBe('review');
        expect(forgotten.intervalDays).toBeLessThan(learned.intervalDays);
    });

    it('lengthens the interval with each successful review', () => {
        const first = graduate();
        const second = reviewProgress(PAIR, CARD, first, Grade.Good, new Date(first.dueDate));
        expect(second.intervalDays).toBeGreaterThan(first.intervalDays);
    });

    it('eventually masters a card that is always answered correctly', () => {
        let progress = graduate();
        for (let i = 0; i < 20 && !isMastered(progress); i += 1) {
            progress = reviewProgress(PAIR, CARD, progress, Grade.Good, new Date(progress.dueDate));
        }
        expect(isMastered(progress)).toBe(true);
        expect(progress.intervalDays).toBeLessThanOrEqual(365);
    });
});

describe('gradeAnswer', () => {
    it('maps quiz answers to FSRS grades', () => {
        expect(gradeAnswer(false)).toBe(Grade.Again);
        expect(gradeAnswer(false, true)).toBe(Grade.Again);
        expect(gradeAnswer(true, true)).toBe(Grade.Hard);
        expect(gradeAnswer(true)).toBe(Grade.Good);
    });
});

describe('isMastered', () => {
    const learned = graduate();

    it('needs review status and an interval of at least the threshold', () => {
        expect(isMastered({ ...learned, intervalDays: MASTERED_INTERVAL_DAYS })).toBe(true);
        expect(isMastered({ ...learned, intervalDays: MASTERED_INTERVAL_DAYS - 0.01 })).toBe(false);
    });

    it('is false for cards that are not in review, whatever the interval', () => {
        const relearning = { ...learned.fsrs, scheduleStatus: 'learning' as const };
        expect(isMastered({ ...learned, intervalDays: 100, fsrs: relearning })).toBe(false);
    });
});

describe('queries', () => {
    it('looks up progress for one pair only', () => {
        const progress = progressMap(createProgress('vi->ja', CARD, T0));
        expect(getPairProgress(progress, 'vi->ja', CARD)?.cardId).toBe(CARD);
        expect(getPairProgress(progress, 'en->ja', CARD)).toBeUndefined();
    });

    it('treats a card as due exactly at its due date', () => {
        const progress = dueAt(CARD, at(DAY));
        expect(isDue(progress, at(DAY - 1))).toBe(false);
        expect(isDue(progress, at(DAY))).toBe(true);
    });

    it('lists due cards of the pair, most overdue first', () => {
        const progress = progressMap(
            dueAt('a', at(-1 * DAY)),
            dueAt('b', at(-3 * DAY)),
            dueAt('c', at(2 * DAY)), // not due yet
            dueAt('d', at(-5 * DAY), 'vi->ja'), // other pair
        );
        expect(getDueCardIds(progress, PAIR, ['a', 'b', 'c', 'd', 'untracked'], T0)).toEqual(['b', 'a']);
    });

    it('summarizes a level for the pair', () => {
        const mastered = {
            ...graduate(),
            cardId: 'm',
            intervalDays: MASTERED_INTERVAL_DAYS,
            dueDate: at(DAY).toISOString(),
        };
        const progress = progressMap(
            dueAt('a', at(-DAY)),
            dueAt('b', at(DAY)),
            mastered,
            dueAt('x', at(-DAY), 'vi->ja'),
        );
        expect(summarizeCards(progress, PAIR, ['a', 'b', 'm', 'x', 'new'], T0)).toEqual({
            total: 5,
            learned: 3,
            mastered: 1,
            due: 1,
        });
    });
});

describe('formatInterval', () => {
    const label = (offsetMs: number) => formatInterval(at(offsetMs).toISOString(), T0);

    it('says "now" for due or overdue dates', () => {
        expect(label(0)).toBe('now');
        expect(label(-DAY)).toBe('now');
    });

    it('uses minutes, hours or days', () => {
        expect(label(10 * 1000)).toBe('in 1 min');
        expect(label(10 * MINUTE)).toBe('in 10 min');
        expect(label(90 * MINUTE)).toBe('in 2 h');
        expect(label(DAY)).toBe('in 1 day');
        expect(label(3 * DAY)).toBe('in 3 days');
    });
});
