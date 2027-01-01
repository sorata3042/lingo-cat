import { isLanguageCode } from '@/data/languages';
import type { LanguageCode, LocalizedPhrase, PairKey, PhraseSegment, UserPairProgress } from '@/types/card';

import { readingAid, readingSegments, type PairCard } from './pair';
import {
    answerCount,
    hintEliminationCount,
    isAllowedBank,
    isTrayCorrect,
    type ChoiceMode,
    type ChoiceQuestion,
    type QuizOption,
    type QuizQuestion,
    type TilesQuestion,
} from './quiz';
import { isPairKey, isUserPairProgress } from './storage';

export const SESSION_STORAGE_KEY = 'lingocat:session';

export interface LearnProgressState {
    index: number;
    finished: boolean;
    cardIds?: string[];
}

export interface QuizResult {
    card: PairCard;
    correct: boolean;
    nextDue: string | null;
    reviewedAt: string | null;
    newlyMastered?: boolean;
}

export interface QuizHint {
    eliminated: number[];
}

export interface GradedAnswer {
    before: UserPairProgress | null;
    reviewedAt: string;
}

export interface QuizProgressState {
    queue: QuizQuestion[];
    index: number;
    /** The picked option, or the picked grade of a recall question (an index in `GRADES`). */
    selected: number | null;
    revealed?: true;
    /** The bank indexes placed in the current tiles question, in order; `selected` marks them as checked. */
    tray?: number[];
    results: QuizResult[];
    hint?: QuizHint;
    graded?: GradedAnswer;
}

export interface PersistedSession {
    id: string;
    url: string;
    pairKey: PairKey;
    kind: 'learn' | 'quiz';
    status: 'active' | 'done';
    learn?: LearnProgressState;
    quiz?: QuizProgressState;
}

export type SessionStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function quizFirstTryTotal(state: QuizProgressState): number {
    return state.queue.filter((q) => !q.isRetry).length;
}

type UnknownRecord = Record<string, unknown>;

interface ValidationContext {
    validCardIds: ReadonlySet<string>;
    pairKey: PairKey;
    sourceLang: LanguageCode;
    targetLang: LanguageCode;
}

function isRecord(value: unknown): value is UnknownRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

function isIndex(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isIsoDate(value: unknown): value is string {
    return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function isStringOrNull(value: unknown): value is string | null {
    return value === null || typeof value === 'string';
}

function isStringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isSessionStatus(value: unknown): value is PersistedSession['status'] {
    return value === 'active' || value === 'done';
}

function isChoiceMode(value: unknown): value is ChoiceMode {
    return value === 'match' || value === 'reading' || value === 'meaning';
}

function isOptionalSegments(value: unknown): value is PhraseSegment[] | undefined {
    if (value === undefined) return true;
    return (
        Array.isArray(value) &&
        value.length > 0 &&
        value.every(
            (item: unknown) =>
                isRecord(item) &&
                typeof item.text === 'string' &&
                item.text !== '' &&
                (item.reading === undefined || typeof item.reading === 'string'),
        )
    );
}

function isLocalizedPhrase(value: unknown): value is LocalizedPhrase {
    return (
        isRecord(value) &&
        typeof value.text === 'string' &&
        (value.readingText === undefined || isStringOrNull(value.readingText)) &&
        (value.readingDistractors === undefined || isStringArray(value.readingDistractors)) &&
        (value.tiles === undefined || isStringArray(value.tiles)) &&
        isOptionalSegments(value.segments)
    );
}

function isPairCard(value: unknown, ctx: ValidationContext): value is PairCard {
    return (
        isRecord(value) &&
        typeof value.id === 'string' &&
        ctx.validCardIds.has(value.id) &&
        isFiniteNumber(value.level) &&
        typeof value.imageUrl === 'string' &&
        value.sourceLang === ctx.sourceLang &&
        value.targetLang === ctx.targetLang &&
        isLocalizedPhrase(value.source) &&
        isLocalizedPhrase(value.target)
    );
}

function isQuizOption(value: unknown): value is QuizOption {
    return (
        isRecord(value) &&
        typeof value.key === 'string' &&
        typeof value.text === 'string' &&
        isLanguageCode(value.lang) &&
        isStringOrNull(value.reading) &&
        isOptionalSegments(value.segments) &&
        isStringOrNull(value.imageUrl)
    );
}

function isQuizQuestion(value: unknown, ctx: ValidationContext): value is QuizQuestion {
    if (!isRecord(value) || typeof value.key !== 'string' || !isPairCard(value.card, ctx)) return false;
    if (value.mode === 'recall') {
        return value.isRetry === false && value.options === undefined && value.correctIndex === undefined;
    }
    if (value.mode === 'tiles') {
        return (
            value.isRetry === false &&
            value.options === undefined &&
            value.correctIndex === undefined &&
            isStringArray(value.bank) &&
            value.bank.every((tile) => tile !== '')
        );
    }
    return (
        isChoiceMode(value.mode) &&
        Array.isArray(value.options) &&
        value.options.length > 0 &&
        value.options.every(isQuizOption) &&
        isIndex(value.correctIndex) &&
        value.correctIndex < value.options.length &&
        typeof value.isRetry === 'boolean'
    );
}

function hasReviewDates(value: UnknownRecord): boolean {
    const { nextDue, reviewedAt } = value;
    return (nextDue === null && reviewedAt === null) || (isIsoDate(nextDue) && isIsoDate(reviewedAt));
}

function hasValidMasteredFlag(value: UnknownRecord): boolean {
    const { newlyMastered, correct, reviewedAt } = value;
    if (newlyMastered === true) return correct === true && reviewedAt !== null;
    return newlyMastered === undefined || newlyMastered === false;
}

function isQuizResult(value: unknown, ctx: ValidationContext): value is QuizResult {
    return (
        isRecord(value) &&
        isPairCard(value.card, ctx) &&
        typeof value.correct === 'boolean' &&
        hasReviewDates(value) &&
        hasValidMasteredFlag(value)
    );
}

function isBatch(value: unknown, validCardIds: ReadonlySet<string>): value is string[] {
    return (
        isStringArray(value) &&
        value.length > 0 &&
        new Set(value).size === value.length &&
        value.every((id) => validCardIds.has(id))
    );
}

function isLearnProgressState(value: unknown, ctx: ValidationContext): value is LearnProgressState {
    return (
        isRecord(value) &&
        isIndex(value.index) &&
        typeof value.finished === 'boolean' &&
        (value.cardIds === undefined || isBatch(value.cardIds, ctx.validCardIds))
    );
}

function isQuizHint(value: unknown, question: QuizQuestion): value is QuizHint {
    if (question.mode === 'recall' || question.mode === 'tiles' || question.isRetry) return false;
    if (!isRecord(value) || !Array.isArray(value.eliminated)) return false;
    const eliminated: unknown[] = value.eliminated;
    const count = hintEliminationCount(question);
    return (
        count > 0 &&
        eliminated.length === count &&
        new Set(eliminated).size === count &&
        eliminated.every((i) => isIndex(i) && i < question.options.length && i !== question.correctIndex)
    );
}

function isGradedAnswer(value: unknown, question: QuizQuestion, ctx: ValidationContext): value is GradedAnswer {
    if (question.isRetry || !isRecord(value) || !isIsoDate(value.reviewedAt)) return false;
    const { before } = value;
    if (before === null) return true;
    return isUserPairProgress(before) && before.pairKey === ctx.pairKey && before.cardId === question.card.id;
}

function isTray(value: unknown, question: TilesQuestion): value is number[] {
    if (!Array.isArray(value)) return false;
    const tray: unknown[] = value;
    return new Set(tray).size === tray.length && tray.every((i) => isIndex(i) && i < question.bank.length);
}

/** A checked tray has its grade, and the result stored with it says what the tray says. */
function isCheckedTray(
    question: TilesQuestion,
    tray: readonly number[] | undefined,
    result: QuizResult | undefined,
): boolean {
    return (
        tray !== undefined &&
        tray.length > 0 &&
        result?.card.id === question.card.id &&
        result.correct === isTrayCorrect(question, tray)
    );
}

function isQuizProgressState(value: unknown, ctx: ValidationContext): value is QuizProgressState {
    if (!isRecord(value)) return false;
    const { queue, index, selected, revealed, tray, results, hint, graded } = value;
    if (!Array.isArray(queue) || queue.length === 0 || !queue.every((q) => isQuizQuestion(q, ctx))) return false;
    if (!Array.isArray(results) || !results.every((r) => isQuizResult(r, ctx))) return false;
    if (!isIndex(index) || index > queue.length) return false;
    const current: QuizQuestion | undefined = queue[index];
    if (hint !== undefined && (current === undefined || !isQuizHint(hint, current))) return false;
    if (graded !== undefined && (current === undefined || !isGradedAnswer(graded, current, ctx))) return false;
    if (revealed !== undefined && (revealed !== true || current?.mode !== 'recall')) return false;
    if (current?.mode === 'recall' && revealed === undefined && graded !== undefined) return false;
    if (tray !== undefined && (current?.mode !== 'tiles' || !isTray(tray, current))) return false;
    if (selected === null) return true;
    if (current === undefined || !isIndex(selected) || selected >= answerCount(current)) return false;
    if (current.mode === 'recall') return graded !== undefined;
    if (current.mode === 'tiles') {
        const placed = tray !== undefined && isTray(tray, current) ? tray : undefined;
        return graded !== undefined && isCheckedTray(current, placed, results.at(-1));
    }
    return hint === undefined || !hint.eliminated.includes(selected);
}

function parseSession(value: unknown, validCardIds: ReadonlySet<string>): PersistedSession | null {
    if (!isRecord(value)) return null;
    const { id, url, pairKey, kind, status, learn, quiz } = value;
    if (typeof id !== 'string' || id === '' || typeof url !== 'string') return null;
    if (!isPairKey(pairKey)) return null;
    if (!isSessionStatus(status)) return null;

    const [sourceLang, targetLang] = pairKey.split('->') as [LanguageCode, LanguageCode];
    const ctx: ValidationContext = { validCardIds, pairKey, sourceLang, targetLang };
    const base = { id, url, pairKey, status };

    if (kind === 'learn') {
        if (quiz !== undefined || !isLearnProgressState(learn, ctx)) return null;
        const { index, finished, cardIds } = learn;
        return { ...base, kind, learn: { index, finished, ...(cardIds ? { cardIds } : {}) } };
    }
    if (kind === 'quiz') {
        if (learn !== undefined || !isQuizProgressState(quiz, ctx)) return null;
        return { ...base, kind, quiz };
    }
    return null;
}

function optionValue({ lang, text, reading, segments, imageUrl }: Omit<QuizOption, 'key'>): string {
    const parts = segments?.map((s) => [s.text, s.reading ?? null]) ?? null;
    return JSON.stringify([lang, text, reading, parts, imageUrl]);
}

const matchValue = (card: PairCard) =>
    optionValue({
        lang: card.targetLang,
        text: card.target.text,
        reading: readingAid(card.target),
        segments: readingSegments(card.target) ?? undefined,
        imageUrl: null,
    });

const meaningValue = (card: PairCard) =>
    optionValue({ lang: card.sourceLang, text: card.source.text, reading: null, imageUrl: card.imageUrl });

const readingValue = (lang: LanguageCode, text: string) => optionValue({ lang, text, reading: null, imageUrl: null });

interface PoolOptions {
    match: ReadonlySet<string>;
    meaning: ReadonlySet<string>;
    readings: readonly string[];
}

function expectedOptions(
    question: ChoiceQuestion,
    pool: PoolOptions,
): { correct: string; allowed: ReadonlySet<string> } | null {
    const { card } = question;
    if (question.mode === 'match') return { correct: matchValue(card), allowed: pool.match };
    if (question.mode === 'meaning') return { correct: meaningValue(card), allowed: pool.meaning };

    const reading = readingAid(card.target);
    if (reading === null) return null;
    const texts = [reading, ...(card.target.readingDistractors ?? []), ...pool.readings];
    return {
        correct: readingValue(card.targetLang, reading),
        allowed: new Set(texts.map((text) => readingValue(card.targetLang, text))),
    };
}

function hasCurrentOptions(question: ChoiceQuestion, pool: PoolOptions): boolean {
    const expected = expectedOptions(question, pool);
    if (!expected) return false;
    const { options, correctIndex } = question;
    if (new Set(options.map((o) => o.text)).size !== options.length) return false;
    if (new Set(options.map((o) => o.key)).size !== options.length) return false;
    const values = options.map(optionValue);
    return values[correctIndex] === expected.correct && values.every((v) => expected.allowed.has(v));
}

/**
 * Ties a restored quiz to the current content: every question and result card is
 * replaced by the current card of `pool` (the session pair's cards) with the same
 * id, and every option of a multiple-choice question must be one the current content would produce, with the
 * correct option matching its question's card; a tile bank must hold the card's tiles. Returns null on any mismatch
 * (a card that's gone, changed text or images, or a tampered answer key).
 */
export function refreshQuizState(state: QuizProgressState, pool: readonly PairCard[]): QuizProgressState | null {
    const byId = new Map(pool.map((card) => [card.id, card]));
    const options: PoolOptions = {
        match: new Set(pool.map(matchValue)),
        meaning: new Set(pool.map(meaningValue)),
        readings: pool.flatMap((card) => {
            const reading = readingAid(card.target);
            return reading === null ? [] : [reading];
        }),
    };

    const queue: QuizQuestion[] = [];
    for (const question of state.queue) {
        const card = byId.get(question.card.id);
        if (!card) return null;
        const current: QuizQuestion = { ...question, card };
        if (current.mode === 'tiles') {
            if (!isAllowedBank(card, current.bank, pool)) return null;
        } else if (current.mode !== 'recall' && !hasCurrentOptions(current, options)) {
            return null;
        }
        queue.push(current);
    }

    const results: QuizResult[] = [];
    for (const result of state.results) {
        const card = byId.get(result.card.id);
        if (!card) return null;
        results.push({ ...result, card });
    }

    return { ...state, queue, results };
}

export function loadPersistedSession(
    storage: SessionStorageLike | null,
    validCardIds: ReadonlySet<string>,
): PersistedSession | null {
    if (!storage) return null;
    let parsed: unknown;
    try {
        const raw = storage.getItem(SESSION_STORAGE_KEY);
        if (raw === null) return null;
        parsed = JSON.parse(raw) as unknown;
    } catch {
        return null;
    }
    return parseSession(parsed, validCardIds);
}

export function savePersistedSession(storage: SessionStorageLike | null, session: PersistedSession): void {
    if (!storage) return;
    try {
        storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
        // Quota exceeded or storage blocked: the session just won't survive a reload.
    }
}

export function clearPersistedSession(storage: SessionStorageLike | null): void {
    if (!storage) return;
    try {
        storage.removeItem(SESSION_STORAGE_KEY);
    } catch {
        // Storage blocked: nothing to clear.
    }
}
