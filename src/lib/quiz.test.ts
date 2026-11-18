import { describe, expect, it } from 'vitest';

import { CONCEPTS } from '@/data/cards';

import { buildPairSyllabus, readingAid, type PairCard } from './pair';
import {
    buildQuestion,
    buildQuiz,
    shuffle,
    supportsReadingQuiz,
    type QuizMode,
    type QuizQuestion,
    type Rng,
} from './quiz';

/** Deterministic PRNG (mulberry32) so every run sees the same "random" quizzes. */
function seeded(seed: number): Rng {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const SEEDS = Array.from({ length: 25 }, (_, i) => i + 1);
const MODES: readonly QuizMode[] = ['match', 'reading', 'meaning'];

const enJa = buildPairSyllabus(CONCEPTS, { source: 'en', target: 'ja' }).cards;
const viEs = buildPairSyllabus(CONCEPTS, { source: 'vi', target: 'es' }).cards;

function card(pool: readonly PairCard[], id: string): PairCard {
    const found = pool.find((c) => c.id === id);
    if (!found) throw new Error(`missing card ${id}`);
    return found;
}

/** Text the correct option must show for the mode that was actually used. */
function expectedAnswer(question: QuizQuestion): string {
    const { card: c } = question;
    if (question.mode === 'match') return c.target.text;
    if (question.mode === 'reading') return readingAid(c.target) ?? '';
    return c.source.text;
}

function expectWellFormed(question: QuizQuestion): void {
    const texts = question.options.map((o) => o.text);
    expect(question.options).toHaveLength(4);
    expect(new Set(texts).size).toBe(texts.length);
    expect(new Set(question.options.map((o) => o.key)).size).toBe(texts.length);
    expect(question.correctIndex).toBeGreaterThanOrEqual(0);
    expect(question.options[question.correctIndex].text).toBe(expectedAnswer(question));
}

describe('shuffle', () => {
    it('returns a permutation without mutating the input', () => {
        const items = [1, 2, 3, 4, 5, 6, 7, 8];
        const result = shuffle(items, seeded(7));
        expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        expect([...result].sort((a, b) => a - b)).toEqual(items);
    });

    it('is deterministic for a given rng', () => {
        expect(shuffle(enJa, seeded(3))).toEqual(shuffle(enJa, seeded(3)));
    });
});

describe('supportsReadingQuiz', () => {
    it('is true only when the target reading differs from the written form', () => {
        expect(supportsReadingQuiz(card(enJa, 'hungry-cat-01'))).toBe(true);
        expect(supportsReadingQuiz(card(enJa, 'hello-cat-01'))).toBe(false);
        expect(supportsReadingQuiz(card(viEs, 'hello-cat-01'))).toBe(false);
    });
});

describe('buildQuestion', () => {
    it('always produces four distinct options with the correct answer marked, for every card and mode', () => {
        for (const pool of [enJa, viEs]) {
            for (const c of pool) {
                for (const mode of MODES) {
                    for (const seed of SEEDS.slice(0, 5)) {
                        expectWellFormed(buildQuestion(c, mode, pool, seeded(seed)));
                    }
                }
            }
        }
    });

    it('places the correct answer in every position across seeds', () => {
        const positions = new Set(
            SEEDS.map((seed) => buildQuestion(enJa[0], 'match', enJa, seeded(seed)).correctIndex),
        );
        expect(positions).toEqual(new Set([0, 1, 2, 3]));
    });

    it('match: offers target-language phrases', () => {
        const q = buildQuestion(card(enJa, 'hungry-cat-01'), 'match', enJa, seeded(1));
        expect(q.mode).toBe('match');
        expect(q.options.every((o) => o.lang === 'ja' && o.imageUrl === null)).toBe(true);
    });

    it('match: draws distractors from the same level first', () => {
        for (const seed of SEEDS) {
            const target = card(enJa, 'hungry-cat-01');
            const q = buildQuestion(target, 'match', enJa, seeded(seed));
            const levelTexts = new Set(enJa.filter((c) => c.level === target.level).map((c) => c.target.text));
            expect(q.options.every((o) => levelTexts.has(o.text))).toBe(true);
        }
    });

    it('reading: offers kana readings and never reveals the answer in a non-correct option', () => {
        const target = card(enJa, 'hungry-cat-01');
        for (const seed of SEEDS) {
            const q = buildQuestion(target, 'reading', enJa, seeded(seed));
            expect(q.mode).toBe('reading');
            expect(q.options[q.correctIndex].text).toBe('おなかがすきました');
            expect(q.options.every((o) => o.reading === null && o.imageUrl === null)).toBe(true);
            const wrong = q.options.filter((_, i) => i !== q.correctIndex).map((o) => o.text);
            expect(wrong).not.toContain('おなかがすきました');
        }
    });

    it("reading: uses the card's own look-alike distractors first", () => {
        const target = card(enJa, 'hungry-cat-01');
        const own = new Set(target.target.readingDistractors);
        const q = buildQuestion(target, 'reading', enJa, seeded(1));
        const wrong = q.options.filter((_, i) => i !== q.correctIndex).map((o) => o.text);
        expect(wrong.filter((t) => own.has(t))).toHaveLength(Math.min(3, own.size));
    });

    it('reading: falls back to phrase-to-meaning for kana-only phrases', () => {
        const q = buildQuestion(card(enJa, 'hello-cat-01'), 'reading', enJa, seeded(1));
        expect(q.mode).toBe('meaning');
    });

    it('reading: falls back to phrase-to-meaning for languages without reading aids', () => {
        const q = buildQuestion(card(viEs, 'thank-you-cat-01'), 'reading', viEs, seeded(1));
        expect(q.mode).toBe('meaning');
    });

    it('meaning: offers cat pictures with source-language translations', () => {
        const q = buildQuestion(card(viEs, 'hello-cat-01'), 'meaning', viEs, seeded(1));
        expect(q.mode).toBe('meaning');
        expect(q.options.every((o) => o.lang === 'vi' && o.imageUrl !== null)).toBe(true);
        expect(q.options[q.correctIndex].imageUrl).toBe('/cats/hello-cat-01.jpg');
    });

    it('marks retries with their own key', () => {
        const c = card(enJa, 'hungry-cat-01');
        const first = buildQuestion(c, 'match', enJa, seeded(1));
        const retry = buildQuestion(c, 'match', enJa, seeded(1), true);
        expect(first.isRetry).toBe(false);
        expect(retry.isRetry).toBe(true);
        expect(retry.key).not.toBe(first.key);
    });

    it('returns fewer options rather than duplicates when the pool is tiny', () => {
        const tiny = enJa.slice(0, 2);
        const q = buildQuestion(tiny[0], 'match', tiny, seeded(1));
        expect(q.options).toHaveLength(2);
        expect(q.options[q.correctIndex].text).toBe(tiny[0].target.text);
    });
});

describe('buildQuiz', () => {
    const level1 = enJa.filter((c) => c.level === 1);

    it('asks about every card exactly once', () => {
        const quiz = buildQuiz(level1, enJa, seeded(42));
        expect(quiz.map((q) => q.card.id).sort()).toEqual(level1.map((c) => c.id).sort());
        expect(quiz.every((q) => !q.isRetry)).toBe(true);
        quiz.forEach(expectWellFormed);
    });

    it('mixes the mini-games', () => {
        const quiz = buildQuiz(enJa, enJa, seeded(42));
        expect(new Set(quiz.map((q) => q.mode))).toEqual(new Set(MODES));
    });

    it('is reproducible for the same seed', () => {
        expect(buildQuiz(level1, enJa, seeded(9))).toEqual(buildQuiz(level1, enJa, seeded(9)));
    });
});
