/**
 * Persisted in-session progress for the active Learn or Quiz session, so a
 * reload resumes the same card instead of returning home. Lives in
 * `sessionStorage` (per tab, never synced). Storage is injected so the module
 * stays pure and testable; every storage call is wrapped so it never throws.
 */
import { isLanguageCode } from '@/data/languages';
import type { LanguageCode, LocalizedPhrase, PairKey, PhraseSegment, UserPairProgress } from '@/types/card';

import { readingAid, readingSegments, type PairCard } from './pair';
import { hintEliminationCount, type QuizMode, type QuizOption, type QuizQuestion } from './quiz';
import { isPairKey, isUserPairProgress } from './storage';

export const SESSION_STORAGE_KEY = 'lingocat:session';

export interface LearnProgressState {
    index: number;
    finished: boolean;
}

/**
 * One first-try answer, shown in the quiz summary. `nextDue` and `reviewedAt`
 * are ISO dates for a graded answer and both null for an ungraded (cram) one.
 */
export interface QuizResult {
    card: PairCard;
    correct: boolean;
    nextDue: string | null;
    reviewedAt: string | null;
    /** This answer got the card mastered; only ever true for a correct, graded answer. */
    newlyMastered?: boolean;
}

/** A used Cat Paw hint. */
export interface QuizHint {
    /** Indices of the wrong options it removed. */
    eliminated: number[];
}

/** The grade the current question has in the store, so an undone answer can be replaced. */
export interface GradedAnswer {
    /** The card before its first grade on this question; null when it was untracked. */
    before: UserPairProgress | null;
    /** `lastReviewedAt` of the grade now in the store. */
    reviewedAt: string;
}

export interface QuizProgressState {
    queue: QuizQuestion[];
    /** Current question; `queue.length` means the quiz is finished. */
    index: number;
    /** Picked option of the current question, or null while unanswered. */
    selected: number | null;
    results: QuizResult[];
    /** Present iff the hint was used on the current question; kept once it is answered. */
    hint?: QuizHint;
    /** Present once the current question has been graded; kept through an undo until the learner advances. */
    graded?: GradedAnswer;
}

export interface PersistedSession {
    /** Random id, also stored in `history.state`. */
    id: string;
    /** The session URL it belongs to, e.g. '/?view=quiz&level=cafe&pair=en-ja'. */
    url: string;
    pairKey: PairKey;
    kind: 'learn' | 'quiz';
    status: 'active' | 'done';
    /** Present iff `kind === 'learn'`. */
    learn?: LearnProgressState;
    /** Present iff `kind === 'quiz'`. */
    quiz?: QuizProgressState;
}

export type SessionStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Number of first-try (graded) questions; retries appended after misses don't count. */
export function quizFirstTryTotal(state: QuizProgressState): number {
    return state.queue.filter((q) => !q.isRetry).length;
}

// ---------------------------------------------------------------------------
// Runtime validation (sessionStorage content is untrusted input)
// ---------------------------------------------------------------------------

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

function isQuizMode(value: unknown): value is QuizMode {
    return value === 'match' || value === 'reading' || value === 'meaning';
}

/** Absent, or a non-empty list of segments. */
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
    return (
        isRecord(value) &&
        typeof value.key === 'string' &&
        isQuizMode(value.mode) &&
        isPairCard(value.card, ctx) &&
        Array.isArray(value.options) &&
        value.options.length > 0 &&
        value.options.every(isQuizOption) &&
        isIndex(value.correctIndex) &&
        value.correctIndex < value.options.length &&
        typeof value.isRetry === 'boolean'
    );
}

/** Both dates (graded) or neither (ungraded cram answer), never a mix. */
function hasReviewDates(value: UnknownRecord): boolean {
    const { nextDue, reviewedAt } = value;
    return (nextDue === null && reviewedAt === null) || (isIsoDate(nextDue) && isIsoDate(reviewedAt));
}

/** Absent or a boolean, and true only where an answer can master a card: correct and graded. */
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

function isLearnProgressState(value: unknown): value is LearnProgressState {
    return isRecord(value) && isIndex(value.index) && typeof value.finished === 'boolean';
}

/** A hint that `question` could have produced: first try only, and exactly as many wrong options as a hint removes. */
function isQuizHint(value: unknown, question: QuizQuestion): value is QuizHint {
    if (question.isRetry || !isRecord(value) || !Array.isArray(value.eliminated)) return false;
    const eliminated: unknown[] = value.eliminated;
    const count = hintEliminationCount(question);
    return (
        count > 0 &&
        eliminated.length === count &&
        new Set(eliminated).size === count &&
        eliminated.every((i) => isIndex(i) && i < question.options.length && i !== question.correctIndex)
    );
}

/** A grade `question` could have been given: first try only, with the earlier progress of its own card and pair. */
function isGradedAnswer(value: unknown, question: QuizQuestion, ctx: ValidationContext): value is GradedAnswer {
    if (question.isRetry || !isRecord(value) || !isIsoDate(value.reviewedAt)) return false;
    const { before } = value;
    if (before === null) return true;
    return isUserPairProgress(before) && before.pairKey === ctx.pairKey && before.cardId === question.card.id;
}

function isQuizProgressState(value: unknown, ctx: ValidationContext): value is QuizProgressState {
    if (!isRecord(value)) return false;
    const { queue, index, selected, results, hint, graded } = value;
    if (!Array.isArray(queue) || queue.length === 0 || !queue.every((q) => isQuizQuestion(q, ctx))) return false;
    if (!Array.isArray(results) || !results.every((r) => isQuizResult(r, ctx))) return false;
    if (!isIndex(index) || index > queue.length) return false;
    // A finished quiz (index === queue.length) has no current question to have picked from, used a hint on or graded.
    const current: QuizQuestion | undefined = queue[index];
    if (hint !== undefined && (current === undefined || !isQuizHint(hint, current))) return false;
    if (graded !== undefined && (current === undefined || !isGradedAnswer(graded, current, ctx))) return false;
    if (selected === null) return true;
    if (current === undefined || !isIndex(selected) || selected >= current.options.length) return false;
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
        if (quiz !== undefined || !isLearnProgressState(learn)) return null;
        return { ...base, kind, learn: { index: learn.index, finished: learn.finished } };
    }
    if (kind === 'quiz') {
        if (learn !== undefined || !isQuizProgressState(quiz, ctx)) return null;
        return { ...base, kind, quiz };
    }
    return null;
}

// ---------------------------------------------------------------------------
// Re-binding a restored quiz to the current content
// ---------------------------------------------------------------------------

/** What an option shows, as a comparable value (its `key` is only a React key). */
function optionValue({ lang, text, reading, segments, imageUrl }: Omit<QuizOption, 'key'>): string {
    const parts = segments?.map((s) => [s.text, s.reading ?? null]) ?? null;
    return JSON.stringify([lang, text, reading, parts, imageUrl]);
}

/** A `match` option for `card`: its target phrase. */
const matchValue = (card: PairCard) =>
    optionValue({
        lang: card.targetLang,
        text: card.target.text,
        reading: readingAid(card.target),
        segments: readingSegments(card.target) ?? undefined,
        imageUrl: null,
    });

/** A `meaning` option for `card`: its cat picture and source phrase. */
const meaningValue = (card: PairCard) =>
    optionValue({ lang: card.sourceLang, text: card.source.text, reading: null, imageUrl: card.imageUrl });

/** A `reading` option showing `text`. */
const readingValue = (lang: LanguageCode, text: string) => optionValue({ lang, text, reading: null, imageUrl: null });

interface PoolOptions {
    match: ReadonlySet<string>;
    meaning: ReadonlySet<string>;
    /** Every reading aid in the pool (reading distractors drawn from other cards). */
    readings: readonly string[];
}

/** The correct option and every option the current content could offer for `question` (its card already current). */
function expectedOptions(
    question: QuizQuestion,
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

/** True when every option is one the current content could produce and the correct one is the card's own. */
function hasCurrentOptions(question: QuizQuestion, pool: PoolOptions): boolean {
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
 * id, and every option must be one the current content would produce, with the
 * correct option matching its question's card. Returns null on any mismatch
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
        if (!hasCurrentOptions(current, options)) return null;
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

// ---------------------------------------------------------------------------
// Storage access
// ---------------------------------------------------------------------------

/** The stored session, or null when missing, unreadable or invalid for the current content. */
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
        // Blocked storage or corrupt JSON.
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
