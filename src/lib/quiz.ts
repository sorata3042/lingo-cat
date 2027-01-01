import type { LanguageCode, PhraseSegment } from '@/types/card';

import { readingAid, readingSegments, type PairCard } from './pair';

export type QuizMode = 'match' | 'reading' | 'meaning';

export const QUIZ_MODE_LABELS: Record<QuizMode, string> = {
    match: 'Cat-to-Phrase Match',
    reading: 'Reading Recognition',
    meaning: 'Phrase-to-Meaning Match',
};

export interface QuizOption {
    key: string;
    text: string;
    lang: LanguageCode;
    reading: string | null;
    segments?: readonly PhraseSegment[];
    imageUrl: string | null;
}

export interface QuizQuestion {
    key: string;
    mode: QuizMode;
    card: PairCard;
    options: QuizOption[];
    correctIndex: number;
    isRetry: boolean;
}

export type Rng = () => number;

const OPTION_COUNT = 4;

const MAX_HINT_ELIMINATIONS = 2;

export function supportsReadingQuiz(card: PairCard): boolean {
    return readingAid(card.target) !== null;
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

function* neighbours(card: PairCard, pool: readonly PairCard[], rng: Rng): Generator<PairCard> {
    yield* shuffle(
        pool.filter((c) => c.level === card.level && c.id !== card.id),
        rng,
    );
    yield* shuffle(
        pool.filter((c) => c.level !== card.level),
        rng,
    );
}

function targetOption(card: PairCard): QuizOption {
    const segments = readingSegments(card.target);
    return {
        key: card.id,
        text: card.target.text,
        lang: card.targetLang,
        reading: readingAid(card.target),
        ...(segments ? { segments } : {}),
        imageUrl: null,
    };
}

function meaningOption(card: PairCard): QuizOption {
    return { key: card.id, text: card.source.text, lang: card.sourceLang, reading: null, imageUrl: card.imageUrl };
}

function readingOption(text: string, lang: LanguageCode): QuizOption {
    return { key: `reading:${text}`, text, lang, reading: null, imageUrl: null };
}

function* readingCandidates(
    distractors: readonly string[],
    others: Iterable<PairCard>,
    lang: LanguageCode,
): Generator<QuizOption> {
    for (const text of distractors) yield readingOption(text, lang);
    for (const { target } of others) {
        const reading = readingAid(target);
        if (reading) yield readingOption(reading, lang);
    }
}

function* mapLazily<T, U>(items: Iterable<T>, transform: (item: T) => U): Generator<U> {
    for (const item of items) yield transform(item);
}

function assemble(
    card: PairCard,
    mode: QuizMode,
    correct: QuizOption,
    candidates: Iterable<QuizOption>,
    rng: Rng,
    isRetry: boolean,
): QuizQuestion {
    const seen = new Set([correct.text]);
    const distractors: QuizOption[] = [];
    for (const option of candidates) {
        if (distractors.length >= OPTION_COUNT - 1) break;
        if (seen.has(option.text)) continue;
        seen.add(option.text);
        distractors.push({ ...option, key: `d${distractors.length}` });
    }

    const options = shuffle([{ ...correct, key: 'correct' }, ...distractors], rng);
    return {
        key: `${mode}:${card.id}:${isRetry ? 'retry' : 'first'}`,
        mode,
        card,
        options,
        correctIndex: options.findIndex((o) => o.key === 'correct'),
        isRetry,
    };
}

export function buildQuestion(
    card: PairCard,
    mode: QuizMode,
    pool: readonly PairCard[],
    rng: Rng,
    isRetry = false,
): QuizQuestion {
    const others = neighbours(card, pool, rng);
    const reading = readingAid(card.target);

    if (mode === 'reading' && reading) {
        const lang = card.targetLang;
        const distractors = shuffle(card.target.readingDistractors ?? [], rng);
        const candidates = readingCandidates(distractors, others, lang);
        return assemble(card, 'reading', readingOption(reading, lang), candidates, rng, isRetry);
    }

    if (mode === 'reading' || mode === 'meaning') {
        return assemble(card, 'meaning', meaningOption(card), mapLazily(others, meaningOption), rng, isRetry);
    }

    return assemble(card, 'match', targetOption(card), mapLazily(others, targetOption), rng, isRetry);
}

export function hintEliminationCount(question: QuizQuestion): number {
    return Math.min(MAX_HINT_ELIMINATIONS, Math.max(0, question.options.length - 2));
}

export function pickEliminatedOptions(question: QuizQuestion, rng: Rng): number[] {
    const wrong = question.options.map((_, i) => i).filter((i) => i !== question.correctIndex);
    return shuffle(wrong, rng)
        .slice(0, hintEliminationCount(question))
        .sort((a, b) => a - b);
}

export function buildQuiz(cards: readonly PairCard[], pool: readonly PairCard[], rng: Rng): QuizQuestion[] {
    const rotation: QuizMode[] = ['match', 'reading', 'meaning'];
    let cursor = Math.floor(rng() * rotation.length);

    return shuffle(cards, rng).map((card) => {
        const mode = rotation[cursor];
        cursor = (cursor + 1) % rotation.length;
        return buildQuestion(card, mode, pool, rng);
    });
}
