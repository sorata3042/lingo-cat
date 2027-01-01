import { dateChrono, defineScheduler, Rating } from 'ts-fsrs';
import {
    schedulerDesiredRetentionMiddleware,
    schedulerLearningStepsMiddleware,
    schedulerMaximumIntervalMiddleware,
} from 'ts-fsrs/middlewares';
import { FSRS7_DEFAULT_WEIGHTS, FSRS7Model } from 'ts-fsrs/models/fsrs-7';

import type { PairKey, ProgressMap, SerializedFsrsCard, UserPairProgress } from '@/types/card';

import { toProgressKey } from './pair';

export const MASTERED_INTERVAL_DAYS = 21;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const schedulerDefinition = defineScheduler({ model: FSRS7Model, chrono: dateChrono })
    .use(schedulerDesiredRetentionMiddleware)
    .use(schedulerLearningStepsMiddleware)
    .use(schedulerMaximumIntervalMiddleware);

const scheduler = schedulerDefinition.create({
    config: {
        weights: FSRS7_DEFAULT_WEIGHTS,
        fractionalDays: true,
        desiredRetention: 0.9,
        enableShortTerm: true,
        learningSteps: ['1m', '10m'],
        relearningSteps: ['10m'],
        maximumInterval: 365,
    },
});

type SchedulerCard = ReturnType<typeof scheduler.newCard>;

export const Grade = {
    Again: Rating.Again,
    Hard: Rating.Hard,
    Good: Rating.Good,
    Easy: Rating.Easy,
} as const;
export type Grade = (typeof Grade)[keyof typeof Grade];

export const GRADES = [Grade.Again, Grade.Hard, Grade.Good, Grade.Easy] as const;

export const GRADE_LABELS: Record<Grade, string> = {
    [Grade.Again]: 'Again',
    [Grade.Hard]: 'Hard',
    [Grade.Good]: 'Good',
    [Grade.Easy]: 'Easy',
};

export function serializeFsrsCard(card: SchedulerCard): SerializedFsrsCard {
    return {
        stability: card.stability,
        stabilityFast: card.stabilityFast,
        difficulty: card.difficulty,
        state: card.state,
        scheduleStatus: card.scheduleStatus,
        learningStep: card.learningStep,
        dueAt: card.dueAt.toISOString(),
        lastReviewAt: card.lastReviewAt ? card.lastReviewAt.toISOString() : null,
    };
}

export function deserializeFsrsCard(data: SerializedFsrsCard): SchedulerCard {
    return {
        stability: data.stability,
        stabilityFast: data.stabilityFast,
        difficulty: data.difficulty,
        state: data.state,
        scheduleStatus: data.scheduleStatus,
        learningStep: data.learningStep,
        dueAt: new Date(data.dueAt),
        lastReviewAt: data.lastReviewAt ? new Date(data.lastReviewAt) : null,
    };
}

function toProgress(
    pairKey: PairKey,
    cardId: string,
    card: SchedulerCard,
    now: Date,
    repetitions: number,
    lapses: number,
): UserPairProgress {
    const lastReviewedAt = card.lastReviewAt ?? now;
    return {
        pairKey,
        cardId,
        dueDate: card.dueAt.toISOString(),
        intervalDays: Math.max(0, (card.dueAt.getTime() - lastReviewedAt.getTime()) / MS_PER_DAY),
        easeFactor: card.difficulty,
        repetitions,
        lastReviewedAt: lastReviewedAt.toISOString(),
        lapses,
        fsrs: serializeFsrsCard(card),
    };
}

export function createProgress(pairKey: PairKey, cardId: string, now: Date): UserPairProgress {
    return toProgress(pairKey, cardId, scheduler.newCard({ now }), now, 0, 0);
}

/**
 * When a review made at `now` counts: never before the card's last review, which a synced or wrong clock can put ahead
 * of this one (the scheduler throws on negative elapsed time).
 */
export function reviewTime(previous: UserPairProgress | undefined, now: Date): Date {
    const lastReview = previous?.fsrs.lastReviewAt;
    return lastReview ? new Date(Math.max(now.getTime(), Date.parse(lastReview))) : now;
}

function reviewCard(previous: UserPairProgress | undefined, grade: Grade, now: Date) {
    const before = previous ? deserializeFsrsCard(previous.fsrs) : scheduler.newCard({ now });
    return { before, card: scheduler.review({ card: before, grade, now: reviewTime(previous, now) }).card };
}

export function reviewProgress(
    pairKey: PairKey,
    cardId: string,
    previous: UserPairProgress | undefined,
    grade: Grade,
    now: Date,
): UserPairProgress {
    const { before, card } = reviewCard(previous, grade, now);

    const wasLearned = before.scheduleStatus === 'review';
    const lapses = (previous?.lapses ?? 0) + (grade === Grade.Again && wasLearned ? 1 : 0);
    return toProgress(pairKey, cardId, card, now, (previous?.repetitions ?? 0) + 1, lapses);
}

/** The due date (ISO) each grade would give a card reviewed at `now`. */
export function previewDueDates(previous: UserPairProgress | undefined, now: Date): Record<Grade, string> {
    const dueAfter = (grade: Grade) => reviewCard(previous, grade, now).card.dueAt.toISOString();
    return {
        [Grade.Again]: dueAfter(Grade.Again),
        [Grade.Hard]: dueAfter(Grade.Hard),
        [Grade.Good]: dueAfter(Grade.Good),
        [Grade.Easy]: dueAfter(Grade.Easy),
    };
}

export function gradeAnswer(correct: boolean, usedHint = false): Grade {
    if (!correct) return Grade.Again;
    return usedHint ? Grade.Hard : Grade.Good;
}

export function getPairProgress(progress: ProgressMap, pairKey: PairKey, cardId: string): UserPairProgress | undefined {
    return progress[toProgressKey(pairKey, cardId)];
}

export function isDue(progress: UserPairProgress, now: Date): boolean {
    return new Date(progress.dueDate).getTime() <= now.getTime();
}

export function isMastered(progress: UserPairProgress): boolean {
    return progress.fsrs.scheduleStatus === 'review' && progress.intervalDays >= MASTERED_INTERVAL_DAYS;
}

export function isNewlyMastered(before: UserPairProgress | undefined, after: UserPairProgress): boolean {
    return isMastered(after) && (before === undefined || !isMastered(before));
}

export function getDueCardIds(
    progress: ProgressMap,
    pairKey: PairKey,
    cardIds: readonly string[],
    now: Date,
): string[] {
    return cardIds
        .map((id) => getPairProgress(progress, pairKey, id))
        .filter((p): p is UserPairProgress => p !== undefined && isDue(p, now))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .map((p) => p.cardId);
}

/** The cards past the learning stage, which Review asks to recall instead of pick from options. */
export function getRecallCardIds(progress: ProgressMap, pairKey: PairKey, cardIds: readonly string[]): Set<string> {
    return new Set(cardIds.filter((id) => getPairProgress(progress, pairKey, id)?.fsrs.scheduleStatus === 'review'));
}

export const REVIEW_BATCH_SIZE = 10;

export function takeReviewBatch(dueCardIds: readonly string[], size: number = REVIEW_BATCH_SIZE): string[] {
    const batchSize = Number.isInteger(size) && size > 0 ? size : REVIEW_BATCH_SIZE;
    return dueCardIds.slice(0, batchSize);
}

export const TOUGH_MIN_LAPSES = 2;

export const TOUGH_MIN_DIFFICULTY = 7;

/**
 * True for a card that is often forgotten or rated hard. `lapses` never goes
 * down and difficulty barely does, so mastering the card is what takes it off
 * the list. Corrupted numbers count as 0.
 */
export function isTough(progress: UserPairProgress): boolean {
    const isWeak =
        finiteOrZero(progress.lapses) >= TOUGH_MIN_LAPSES || finiteOrZero(progress.easeFactor) > TOUGH_MIN_DIFFICULTY;
    return isWeak && !isMastered(progress);
}

export function getToughCardIds(progress: ProgressMap, pairKey: PairKey, cardIds: readonly string[]): string[] {
    return cardIds
        .map((id) => getPairProgress(progress, pairKey, id))
        .filter((p): p is UserPairProgress => p !== undefined && isTough(p))
        .sort(
            (a, b) =>
                finiteOrZero(b.lapses) - finiteOrZero(a.lapses) ||
                finiteOrZero(b.easeFactor) - finiteOrZero(a.easeFactor),
        )
        .map((p) => p.cardId);
}

/**
 * The next drill round: up to `REVIEW_BATCH_SIZE` of `rankedIds` (pass
 * `getToughCardIds` output) and how many are ranked after them. Drilling never
 * changes the ranking, so a round continues after the lowest-ranked card of the
 * previous one (`previousIds`) and starts over from the top once the list is
 * used up. Previous cards that are no longer ranked are ignored.
 */
export function takeToughBatch(
    rankedIds: readonly string[],
    previousIds: readonly string[] = [],
): { cardIds: string[]; remaining: number } {
    const previous = new Set(previousIds);
    const next = rankedIds.findLastIndex((id) => previous.has(id)) + 1;
    const start = next < rankedIds.length ? next : 0;
    const cardIds = rankedIds.slice(start, start + REVIEW_BATCH_SIZE);
    return { cardIds, remaining: rankedIds.length - start - cardIds.length };
}

export interface LevelProgressSummary {
    total: number;
    learned: number;
    mastered: number;
    due: number;
}

export function summarizeCards(
    progress: ProgressMap,
    pairKey: PairKey,
    cardIds: readonly string[],
    now: Date,
): LevelProgressSummary {
    let learned = 0;
    let mastered = 0;
    let due = 0;
    for (const id of cardIds) {
        const p = getPairProgress(progress, pairKey, id);
        if (!p) continue;
        learned += 1;
        if (isMastered(p)) mastered += 1;
        if (isDue(p, now)) due += 1;
    }
    return { total: cardIds.length, learned, mastered, due };
}

export type CardStage = 'new' | 'learning' | 'review' | 'mastered';

export const CARD_STAGE_LABELS: Record<CardStage, string> = {
    new: 'New',
    learning: 'Learning',
    review: 'Review',
    mastered: 'Mastered',
};

export function getCardStage(progress: UserPairProgress | undefined): CardStage {
    if (!progress) return 'new';
    switch (progress.fsrs.scheduleStatus) {
        case 'learning':
            return 'learning';
        case 'review':
            return isMastered(progress) ? 'mastered' : 'review';
        default:
            return 'new';
    }
}

export type CardProgressDetails =
    | { introduced: false; stage: 'new' }
    | {
          introduced: true;
          stage: CardStage;
          repetitions: number;
          lapses: number;
          difficulty: number | null;
          nextReview: string | null;
      };

function finiteOrZero(value: number): number {
    return Number.isFinite(value) ? value : 0;
}

export function describeCardProgress(progress: UserPairProgress | undefined, now: Date): CardProgressDetails {
    if (!progress) return { introduced: false, stage: 'new' };
    const dueMs = new Date(progress.dueDate).getTime();
    return {
        introduced: true,
        stage: getCardStage(progress),
        repetitions: finiteOrZero(progress.repetitions),
        lapses: finiteOrZero(progress.lapses),
        difficulty: Number.isFinite(progress.easeFactor) ? Math.round(progress.easeFactor * 10) / 10 : null,
        nextReview: Number.isFinite(dueMs) ? formatInterval(progress.dueDate, now) : null,
    };
}

export function formatInterval(fromIso: string, now: Date): string {
    const ms = new Date(fromIso).getTime() - now.getTime();
    if (ms <= 0) return 'now';
    const minutes = Math.round(ms / 60_000);
    if (minutes < 60) return `in ${Math.max(1, minutes)} min`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `in ${hours} h`;
    const days = Math.round(hours / 24);
    return `in ${days} day${days === 1 ? '' : 's'}`;
}
