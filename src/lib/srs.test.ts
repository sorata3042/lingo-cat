import { describe, expect, it } from 'vitest';

import type { PairKey, ProgressMap, UserPairProgress } from '@/types/card';

import { toProgressKey } from './pair';
import {
    CARD_STAGE_LABELS,
    createProgress,
    describeCardProgress,
    deserializeFsrsCard,
    formatInterval,
    getCardStage,
    getDueCardIds,
    getPairProgress,
    getRecallCardIds,
    getToughCardIds,
    Grade,
    gradeAnswer,
    GRADES,
    isDue,
    isMastered,
    isNewlyMastered,
    isTough,
    MASTERED_INTERVAL_DAYS,
    previewDueDates,
    REVIEW_BATCH_SIZE,
    reviewProgress,
    reviewTime,
    serializeFsrsCard,
    summarizeCards,
    takeReviewBatch,
    takeToughBatch,
    TOUGH_MIN_DIFFICULTY,
    TOUGH_MIN_LAPSES,
} from './srs';

const PAIR: PairKey = 'en->ja';
const CARD = 'hungry-cat-01';
const T0 = new Date('2026-11-18T09:00:00.000Z');

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function at(offsetMs: number): Date {
    return new Date(T0.getTime() + offsetMs);
}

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

describe('previewDueDates', () => {
    const learned = graduate();
    const due = new Date(learned.dueDate);

    it.each<[string, UserPairProgress | undefined, Date]>([
        ['a card in review', learned, due],
        ['an overdue card', learned, new Date(due.getTime() + 30 * DAY)],
        ['a card still being learned', reviewProgress(PAIR, CARD, undefined, Grade.Good, T0), at(10 * MINUTE)],
        ['a card without progress', undefined, T0],
    ])('matches what each grade then schedules for %s', (_, previous, now) => {
        const preview = previewDueDates(previous, now);
        for (const grade of GRADES) {
            expect(preview[grade]).toBe(reviewProgress(PAIR, CARD, previous, grade, now).dueDate);
        }
    });

    it('orders the grades from soonest to latest for a card in review, and leaves the card untouched', () => {
        const snapshot = structuredClone(learned);
        const preview = previewDueDates(learned, due);
        const dates = GRADES.map((grade) => preview[grade]);
        expect(new Set(dates).size).toBe(4);
        expect(dates).toEqual([...dates].sort());
        expect(learned).toEqual(snapshot);
    });
});

describe('a last review ahead of the clock', () => {
    const learned = graduate();
    const lastReview = new Date(learned.lastReviewedAt);
    const early = new Date(lastReview.getTime() - 60 * MINUTE);

    it('previews and grades as if reviewed at that last review', () => {
        const preview = previewDueDates(learned, early);
        expect(preview).toEqual(previewDueDates(learned, lastReview));
        for (const grade of GRADES) {
            const next = reviewProgress(PAIR, CARD, learned, grade, early);
            expect(next).toEqual(reviewProgress(PAIR, CARD, learned, grade, lastReview));
            expect(next.dueDate).toBe(preview[grade]);
            expect(next.lastReviewedAt).toBe(learned.lastReviewedAt);
        }
    });

    it('takes the later of the clock and the last review as the review time', () => {
        expect(reviewTime(learned, early)).toEqual(lastReview);
        expect(reviewTime(learned, at(365 * DAY))).toEqual(at(365 * DAY));
        expect(reviewTime(undefined, early)).toEqual(early);
    });
});

describe('getRecallCardIds', () => {
    it('picks the cards of the pair in review status, mastered ones included', () => {
        const review = { ...graduate(), cardId: 'review' };
        const mastered = { ...review, cardId: 'mastered', intervalDays: MASTERED_INTERVAL_DAYS };
        expect(isMastered(mastered)).toBe(true);
        const forgotten = reviewProgress(PAIR, 'forgotten', review, Grade.Again, new Date(review.dueDate));
        const progress = progressMap(
            review,
            mastered,
            forgotten,
            createProgress(PAIR, 'new', T0),
            reviewProgress(PAIR, 'learning', undefined, Grade.Good, T0),
            { ...review, pairKey: 'vi->ja', cardId: 'other-pair' },
        );
        const ids = ['new', 'learning', 'forgotten', 'review', 'mastered', 'other-pair', 'untracked'];
        expect(getRecallCardIds(progress, PAIR, ids)).toEqual(new Set(['review', 'mastered']));
        expect(getRecallCardIds(progress, PAIR, ['new'])).toEqual(new Set());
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

describe('Hard grade (a correct answer after a hint)', () => {
    it('schedules a brand-new card at a valid future date', () => {
        for (const previous of [undefined, createProgress(PAIR, CARD, T0)]) {
            const hard = reviewProgress(PAIR, CARD, previous, gradeAnswer(true, true), T0);
            expect(Number.isFinite(hard.intervalDays)).toBe(true);
            expect(hard.intervalDays).toBeGreaterThan(0);
            expect(new Date(hard.dueDate).getTime()).toBeGreaterThan(T0.getTime());
            expect(hard.repetitions).toBe(1);
            expect(hard.lapses).toBe(0);
            const numbers = Object.values(hard.fsrs).filter((value) => typeof value === 'number');
            expect(numbers.length).toBeGreaterThan(0);
            expect(numbers.every(Number.isFinite)).toBe(true);
        }
    });

    it('brings a learned card back sooner than Good, without a lapse', () => {
        const learned = graduate();
        const now = new Date(learned.dueDate);
        const hard = reviewProgress(PAIR, CARD, learned, gradeAnswer(true, true), now);
        const good = reviewProgress(PAIR, CARD, learned, gradeAnswer(true), now);
        expect(new Date(hard.dueDate).getTime()).toBeGreaterThan(now.getTime());
        expect(new Date(hard.dueDate).getTime()).toBeLessThan(new Date(good.dueDate).getTime());
        expect(hard.lapses).toBe(learned.lapses);
        expect(hard.fsrs.scheduleStatus).toBe('review');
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

describe('isNewlyMastered', () => {
    const learned = graduate();
    const below = { ...learned, intervalDays: MASTERED_INTERVAL_DAYS - 1 };
    const mastered = { ...learned, intervalDays: MASTERED_INTERVAL_DAYS };

    it('is true only when the answer crosses into mastered', () => {
        expect(isNewlyMastered(below, mastered)).toBe(true);
        expect(isNewlyMastered(mastered, mastered)).toBe(false);
        expect(isNewlyMastered(below, below)).toBe(false);
        expect(isNewlyMastered(mastered, below)).toBe(false);
    });

    it('treats a card with no progress yet as not mastered', () => {
        expect(isNewlyMastered(undefined, mastered)).toBe(true);
        expect(isNewlyMastered(undefined, below)).toBe(false);
    });

    it('happens once while a card is always answered correctly', () => {
        let progress = learned;
        let crossings = 0;
        for (let i = 0; i < 20; i += 1) {
            const after = reviewProgress(PAIR, CARD, progress, Grade.Good, new Date(progress.dueDate));
            if (isNewlyMastered(progress, after)) crossings += 1;
            progress = after;
        }
        expect(crossings).toBe(1);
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
            dueAt('c', at(2 * DAY)),
            dueAt('d', at(-5 * DAY), 'vi->ja'),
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

describe('takeReviewBatch', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `card-${i}`);

    it('defaults to a batch of 10', () => {
        expect(REVIEW_BATCH_SIZE).toBe(10);
    });

    it('returns an empty batch when nothing is due', () => {
        expect(takeReviewBatch([])).toEqual([]);
    });

    it('returns the whole set, in order, when fewer than 10 are due', () => {
        expect(takeReviewBatch(['c', 'a', 'b'])).toEqual(['c', 'a', 'b']);
    });

    it('returns all of exactly 10 due ids in order', () => {
        expect(takeReviewBatch(ids(10))).toEqual(ids(10));
    });

    it('returns the first 10, in order, when more than 10 are due', () => {
        expect(takeReviewBatch(ids(25))).toEqual(ids(10));
    });

    it('takes the 10 most overdue cards from getDueCardIds', () => {
        const cardIds = ids(12);
        const progress = progressMap(...cardIds.map((id, i) => dueAt(id, at(-(i + 1) * DAY))));
        const due = getDueCardIds(progress, PAIR, cardIds, T0);
        expect(takeReviewBatch(due)).toEqual(cardIds.slice(2).reverse());
    });

    it('honors a custom batch size', () => {
        expect(takeReviewBatch(ids(10), 3)).toEqual(ids(3));
        expect(takeReviewBatch(ids(2), 5)).toEqual(ids(2));
    });

    it.each([0, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])('falls back to the default for size %s', (size) => {
        expect(takeReviewBatch(ids(25), size)).toEqual(ids(REVIEW_BATCH_SIZE));
    });

    it('never mutates the input and returns a new array', () => {
        const input = ids(15);
        const snapshot = [...input];
        const batch = takeReviewBatch(input);
        expect(input).toEqual(snapshot);
        expect(batch).not.toBe(input);

        const small = ids(3);
        expect(takeReviewBatch(small)).not.toBe(small);
    });
});

function rated(cardId: string, lapses: number, easeFactor: number, pairKey: PairKey = PAIR): UserPairProgress {
    return { ...createProgress(pairKey, cardId, T0), repetitions: 5, lapses, easeFactor };
}

describe('isTough', () => {
    it('uses the documented thresholds', () => {
        expect(TOUGH_MIN_LAPSES).toBe(2);
        expect(TOUGH_MIN_DIFFICULTY).toBe(7);
    });

    it.each<[number, number, boolean]>([
        [0, 5, false],
        [1, 5, false],
        [2, 5, true],
        [3, 1, true],
        [0, 7, false],
        [0, 7.01, true],
        [1, 7, false],
        [2, 7.01, true],
    ])('%d lapses at difficulty %d -> %s', (lapses, easeFactor, expected) => {
        expect(isTough(rated(CARD, lapses, easeFactor))).toBe(expected);
    });

    it('excludes mastered cards, and only those', () => {
        const leech = { ...graduate(), lapses: 4, easeFactor: 9 };
        expect(isTough({ ...leech, intervalDays: MASTERED_INTERVAL_DAYS })).toBe(false);
        expect(isTough({ ...leech, intervalDays: MASTERED_INTERVAL_DAYS - 0.01 })).toBe(true);
    });

    it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
        'counts a corrupted number (%s) as 0',
        (bad) => {
            expect(isTough(rated(CARD, bad, bad))).toBe(false);
            expect(isTough(rated(CARD, 2, bad))).toBe(true);
            expect(isTough(rated(CARD, bad, 8))).toBe(true);
        },
    );

    it('lets a leech leave the list after enough correct scheduled reviews', () => {
        const review = (p: UserPairProgress, grade: Grade) => reviewProgress(PAIR, CARD, p, grade, new Date(p.dueDate));
        let progress = graduate();
        for (let i = 0; i < 30 && progress.lapses < TOUGH_MIN_LAPSES; i += 1) {
            progress = review(progress, progress.fsrs.scheduleStatus === 'review' ? Grade.Again : Grade.Good);
        }
        expect(isTough(progress)).toBe(true);

        for (let i = 0; i < 30 && isTough(progress); i += 1) progress = review(progress, Grade.Good);
        expect(isTough(progress)).toBe(false);
        expect(isMastered(progress)).toBe(true);
        expect(progress.lapses).toBe(TOUGH_MIN_LAPSES);
    });
});

describe('getToughCardIds', () => {
    it('ranks by lapses, then difficulty, then input order', () => {
        const progress = progressMap(
            rated('tie-1', 2, 6),
            rated('hard', 0, 9.5),
            rated('easier', 2, 5),
            rated('worst', 5, 3),
            rated('tie-2', 2, 6),
            rated('fine', 1, 7),
        );
        const cardIds = ['hard', 'fine', 'easier', 'tie-2', 'tie-1', 'worst'];
        expect(getToughCardIds(progress, PAIR, cardIds)).toEqual(['worst', 'tie-2', 'tie-1', 'easier', 'hard']);
    });

    it('skips untracked cards, cards left out of `cardIds`, and other pairs', () => {
        const progress = progressMap(rated('a', 3, 5), rated('b', 3, 5), rated('c', 3, 5, 'vi->ja'));
        expect(getToughCardIds(progress, PAIR, ['a', 'c', 'untracked'])).toEqual(['a']);
        expect(getToughCardIds(progress, 'vi->ja', ['a', 'b', 'c'])).toEqual(['c']);
        expect(getToughCardIds({}, PAIR, ['a'])).toEqual([]);
    });

    it('skips mastered cards', () => {
        const mastered = { ...graduate(), cardId: 'm', lapses: 9, intervalDays: MASTERED_INTERVAL_DAYS };
        expect(getToughCardIds(progressMap(mastered, rated('a', 2, 5)), PAIR, ['m', 'a'])).toEqual(['a']);
    });

    it('ranks corrupted numbers as 0', () => {
        const progress = progressMap(
            rated('nan-lapses', Number.NaN, 8),
            rated('nan-difficulty', 2, Number.NaN),
            rated('both-fine', 2, 5),
            rated('infinite', Number.POSITIVE_INFINITY, 7.5),
        );
        expect(getToughCardIds(progress, PAIR, ['infinite', 'nan-lapses', 'nan-difficulty', 'both-fine'])).toEqual([
            'both-fine',
            'nan-difficulty',
            'nan-lapses',
            'infinite',
        ]);
    });

    it('does not mutate its input', () => {
        const cardIds = ['a', 'b'];
        getToughCardIds(progressMap(rated('a', 2, 5), rated('b', 3, 5)), PAIR, cardIds);
        expect(cardIds).toEqual(['a', 'b']);
    });
});

describe('takeToughBatch', () => {
    const ranked = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `card-${from + i}`);

    it.each<[number, number, number]>([
        [0, 0, 0],
        [3, 3, 0],
        [10, 10, 0],
        [15, 10, 5],
        [25, 10, 15],
    ])('starts a first round of %d tough cards with the %d worst (%d left)', (total, size, remaining) => {
        expect(takeToughBatch(ranked(1, total))).toEqual({ cardIds: ranked(1, size), remaining });
    });

    it('continues after the previous round, then starts over from the top', () => {
        const ids = ranked(1, 25);
        const second = takeToughBatch(ids, ranked(1, 10));
        expect(second).toEqual({ cardIds: ranked(11, 20), remaining: 5 });
        const third = takeToughBatch(ids, second.cardIds);
        expect(third).toEqual({ cardIds: ranked(21, 25), remaining: 0 });
        expect(takeToughBatch(ids, third.cardIds)).toEqual({ cardIds: ranked(1, 10), remaining: 15 });
    });

    it('serves 15 tough cards as 10, then 5, then the top 10 again', () => {
        const ids = ranked(1, 15);
        expect(takeToughBatch(ids, ranked(1, 10))).toEqual({ cardIds: ranked(11, 15), remaining: 0 });
        expect(takeToughBatch(ids, ranked(11, 15))).toEqual({ cardIds: ranked(1, 10), remaining: 5 });
    });

    it.each([3, 10])('repeats the same %d cards when they fit in one round', (total) => {
        const ids = ranked(1, total);
        expect(takeToughBatch(ids, ids)).toEqual({ cardIds: ids, remaining: 0 });
    });

    it('continues from the lowest-ranked previous card, whatever order the round was played in', () => {
        expect(takeToughBatch(ranked(1, 15), ranked(1, 10).reverse())).toEqual({
            cardIds: ranked(11, 15),
            remaining: 0,
        });
    });

    it('ignores previous cards that are no longer tough', () => {
        const ids = ranked(1, 15);
        expect(takeToughBatch(ids, ['gone'])).toEqual({ cardIds: ranked(1, 10), remaining: 5 });
        expect(takeToughBatch(ids, [...ranked(1, 4), 'gone'])).toEqual({ cardIds: ranked(5, 14), remaining: 1 });
        expect(takeToughBatch([], ranked(1, 10))).toEqual({ cardIds: [], remaining: 0 });
    });

    it('never mutates the input and returns a new array', () => {
        const ids = ranked(1, 3);
        const batch = takeToughBatch(ids);
        expect(batch.cardIds).not.toBe(ids);
        expect(ids).toEqual(ranked(1, 3));
    });
});

describe('getCardStage', () => {
    it('labels every stage', () => {
        expect(CARD_STAGE_LABELS).toEqual({ new: 'New', learning: 'Learning', review: 'Review', mastered: 'Mastered' });
    });

    it('is new for a card without progress or only introduced', () => {
        expect(getCardStage(undefined)).toBe('new');
        expect(getCardStage(createProgress(PAIR, CARD, T0))).toBe('new');
    });

    it('is learning after a first Again or Good', () => {
        expect(getCardStage(reviewProgress(PAIR, CARD, undefined, Grade.Again, T0))).toBe('learning');
        expect(getCardStage(reviewProgress(PAIR, CARD, undefined, Grade.Good, T0))).toBe('learning');
    });

    it('is review for a graduated card under the mastery threshold', () => {
        const learned = { ...graduate(), intervalDays: MASTERED_INTERVAL_DAYS - 1 };
        expect(getCardStage(learned)).toBe('review');
    });

    it('is mastered for a review card at or past the threshold', () => {
        let progress = graduate();
        for (let i = 0; i < 20 && !isMastered(progress); i += 1) {
            progress = reviewProgress(PAIR, CARD, progress, Grade.Good, new Date(progress.dueDate));
        }
        expect(getCardStage(progress)).toBe('mastered');
        expect(getCardStage({ ...graduate(), intervalDays: MASTERED_INTERVAL_DAYS })).toBe('mastered');
    });

    it('is learning again when a learned card lapses', () => {
        const learned = graduate();
        const forgotten = reviewProgress(PAIR, CARD, learned, Grade.Again, new Date(learned.dueDate));
        expect(getCardStage(forgotten)).toBe('learning');
    });
});

describe('describeCardProgress', () => {
    it('reports a card without progress as not yet introduced', () => {
        expect(describeCardProgress(undefined, T0)).toEqual({ introduced: false, stage: 'new' });
    });

    it('describes an introduced-only card as new and due now', () => {
        const progress = createProgress(PAIR, CARD, T0);
        expect(describeCardProgress(progress, T0)).toEqual({
            introduced: true,
            stage: 'new',
            repetitions: 0,
            lapses: 0,
            difficulty: Math.round(progress.easeFactor * 10) / 10,
            nextReview: 'now',
        });
    });

    it('describes a learning card after one Again', () => {
        const progress = reviewProgress(PAIR, CARD, undefined, Grade.Again, T0);
        expect(describeCardProgress(progress, T0)).toMatchObject({
            introduced: true,
            stage: 'learning',
            repetitions: 1,
            lapses: 0,
            nextReview: formatInterval(progress.dueDate, T0),
        });
    });

    it('describes a learning card after one Good with a future review', () => {
        const progress = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
        const details = describeCardProgress(progress, T0);
        expect(details).toMatchObject({ introduced: true, stage: 'learning', repetitions: 1, lapses: 0 });
        expect(details.introduced && details.nextReview).toMatch(/^in \d+ (min|h|days?)$/);
    });

    it('describes a review card under the mastery threshold', () => {
        const learned = { ...graduate(), intervalDays: 5, dueDate: at(5 * DAY).toISOString() };
        expect(describeCardProgress(learned, T0)).toMatchObject({
            introduced: true,
            stage: 'review',
            nextReview: 'in 5 days',
        });
    });

    it('describes a mastered card', () => {
        const mastered = { ...graduate(), intervalDays: 30, dueDate: at(30 * DAY).toISOString() };
        expect(describeCardProgress(mastered, T0)).toMatchObject({
            introduced: true,
            stage: 'mastered',
            nextReview: 'in 30 days',
        });
    });

    it('describes a relearning lapse', () => {
        const learned = graduate();
        const forgotten = reviewProgress(PAIR, CARD, learned, Grade.Again, new Date(learned.dueDate));
        expect(describeCardProgress(forgotten, new Date(learned.dueDate))).toMatchObject({
            introduced: true,
            stage: 'learning',
            lapses: 1,
            repetitions: learned.repetitions + 1,
        });
    });

    it('rounds difficulty to one decimal', () => {
        const base = createProgress(PAIR, CARD, T0);
        const difficulty = (easeFactor: number) => {
            const details = describeCardProgress({ ...base, easeFactor }, T0);
            return details.introduced ? details.difficulty : undefined;
        };
        expect(difficulty(5.2834)).toBe(5.3);
        expect(difficulty(5.24)).toBe(5.2);
        expect(difficulty(7)).toBe(7);
    });

    it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
        'never yields NaN for corrupted numbers (%s)',
        (bad) => {
            const base = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
            const details = describeCardProgress(
                { ...base, easeFactor: bad, repetitions: bad, lapses: bad, intervalDays: bad },
                T0,
            );
            expect(details).toMatchObject({ introduced: true, repetitions: 0, lapses: 0, difficulty: null });
            for (const value of Object.values(details)) expect(Number.isNaN(value)).toBe(false);
        },
    );

    it('reports no next review for an unparsable due date', () => {
        const base = createProgress(PAIR, CARD, T0);
        const details = describeCardProgress({ ...base, dueDate: 'not-a-date' }, T0);
        expect(details).toMatchObject({ introduced: true, nextReview: null });
    });

    it('never reads the clock and does not mutate its input', () => {
        const progress = reviewProgress(PAIR, CARD, undefined, Grade.Good, T0);
        const snapshot = structuredClone(progress);
        const later = at(365 * DAY);
        expect(describeCardProgress(progress, later)).toMatchObject({ nextReview: 'now' });
        expect(progress).toEqual(snapshot);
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
