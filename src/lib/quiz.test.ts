import { describe, expect, it } from 'vitest';

import { CONCEPTS } from '@/data/cards';

import { buildPairSyllabus, readingAid, type PairCard } from './pair';
import {
    answerCount,
    buildQuestion,
    buildQuiz,
    buildRetry,
    hintEliminationCount,
    isRightAnswer,
    pickEliminatedOptions,
    shuffle,
    supportsReadingQuiz,
    type ChoiceMode,
    type ChoiceQuestion,
    type QuizQuestion,
    type Rng,
} from './quiz';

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
const MODES: readonly ChoiceMode[] = ['match', 'reading', 'meaning'];

const enJa = buildPairSyllabus(CONCEPTS, { source: 'en', target: 'ja' }).cards;
const viEs = buildPairSyllabus(CONCEPTS, { source: 'vi', target: 'es' }).cards;

function card(pool: readonly PairCard[], id: string): PairCard {
    const found = pool.find((c) => c.id === id);
    if (!found) throw new Error(`missing card ${id}`);
    return found;
}

function choices(questions: readonly QuizQuestion[]): ChoiceQuestion[] {
    return questions.filter((q) => q.mode !== 'recall');
}

function expectedAnswer(question: ChoiceQuestion): string {
    const { card: c } = question;
    if (question.mode === 'match') return c.target.text;
    if (question.mode === 'reading') return readingAid(c.target) ?? '';
    return c.source.text;
}

function expectWellFormed(question: ChoiceQuestion): void {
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

    it('match: gives each option the segments of its own phrase, and none to kana-only phrases', () => {
        const byText = new Map(enJa.map((c) => [c.target.text, c.target]));
        const seen = new Set<boolean>();
        for (const c of enJa) {
            for (const option of buildQuestion(c, 'match', enJa, seeded(1)).options) {
                const segments = byText.get(option.text)?.segments;
                seen.add(segments !== undefined);
                if (segments) expect(option.segments).toEqual(segments);
                else expect(option).not.toHaveProperty('segments');
            }
        }
        expect(seen).toEqual(new Set([true, false]));
    });

    it.each(['reading', 'meaning'] as const)('%s: never puts segments on an option', (mode) => {
        const jaEn = buildPairSyllabus(CONCEPTS, { source: 'ja', target: 'en' }).cards;
        for (const pool of [enJa, jaEn]) {
            for (const c of pool) {
                for (const option of buildQuestion(c, mode, pool, seeded(1)).options) {
                    expect(option).not.toHaveProperty('segments');
                }
            }
        }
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

describe('Cat Paw hint', () => {
    function questionWith(count: number, correctIndex = 0): ChoiceQuestion {
        const base = buildQuestion(enJa[0], 'match', enJa, seeded(1));
        const wrong = base.options.filter((_, i) => i !== base.correctIndex);
        const options = wrong.slice(0, count - 1);
        options.splice(correctIndex, 0, base.options[base.correctIndex]);
        expect(options).toHaveLength(count);
        return { ...base, options, correctIndex };
    }

    it.each([
        [4, 2],
        [3, 1],
        [2, 0],
        [1, 0],
    ])('with %i options eliminates %i, so the answer keeps a distractor', (count, eliminated) => {
        for (let correctIndex = 0; correctIndex < count; correctIndex += 1) {
            const question = questionWith(count, correctIndex);
            expect(hintEliminationCount(question)).toBe(eliminated);
            for (const seed of SEEDS) {
                const picked = pickEliminatedOptions(question, seeded(seed));
                expect(picked).toHaveLength(eliminated);
                expect(new Set(picked).size).toBe(eliminated);
                expect(picked).toEqual([...picked].sort((a, b) => a - b));
                expect(picked).not.toContain(correctIndex);
                expect(picked.every((i) => Number.isInteger(i) && i >= 0 && i < count)).toBe(true);
            }
        }
    });

    it.each([0, 1, 2, 3])('can leave any wrong option standing when the answer is option %i', (correctIndex) => {
        const question = questionWith(4, correctIndex);
        const wrong = [0, 1, 2, 3].filter((i) => i !== correctIndex);
        const picks = SEEDS.map((seed) => pickEliminatedOptions(question, seeded(seed)));
        expect(new Set(picks.flat())).toEqual(new Set(wrong));
        const standing = picks.map((picked) => wrong.find((i) => !picked.includes(i)));
        expect(new Set(standing)).toEqual(new Set(wrong));
    });

    it('is reproducible for the same seed and leaves the question untouched', () => {
        const question = questionWith(4, 2);
        const snapshot = structuredClone(question);
        expect(pickEliminatedOptions(question, seeded(5))).toEqual(pickEliminatedOptions(question, seeded(5)));
        expect(question).toEqual(snapshot);
    });
});

describe('buildQuiz', () => {
    const level1 = enJa.filter((c) => c.level === 1);

    it('asks about every card exactly once', () => {
        const quiz = buildQuiz(level1, enJa, seeded(42));
        expect(quiz.map((q) => q.card.id).sort()).toEqual(level1.map((c) => c.id).sort());
        expect(quiz.every((q) => !q.isRetry)).toBe(true);
        expect(choices(quiz)).toHaveLength(quiz.length);
        choices(quiz).forEach(expectWellFormed);
    });

    it('mixes the mini-games', () => {
        const quiz = buildQuiz(enJa, enJa, seeded(42));
        expect(new Set(quiz.map((q) => q.mode))).toEqual(new Set(MODES));
    });

    it('is reproducible for the same seed', () => {
        expect(buildQuiz(level1, enJa, seeded(9))).toEqual(buildQuiz(level1, enJa, seeded(9)));
    });

    it('asks exactly the given cards as recall questions, which carry no options', () => {
        const recallIds = new Set(level1.slice(0, 3).map((c) => c.id));
        const quiz = buildQuiz(level1, enJa, seeded(42), recallIds);
        expect(quiz.map((q) => q.card.id).sort()).toEqual(level1.map((c) => c.id).sort());
        const recall = quiz.filter((q) => q.mode === 'recall');
        expect(new Set(recall.map((q) => q.card.id))).toEqual(recallIds);
        for (const { card: c, ...question } of recall) {
            expect(question).toEqual({ key: `recall:${c.id}:first`, mode: 'recall', isRetry: false });
        }
        expect(choices(quiz)).toHaveLength(level1.length - 3);
        choices(quiz).forEach(expectWellFormed);
    });

    it('builds the same multiple-choice quiz when no card is recalled', () => {
        expect(buildQuiz(level1, enJa, seeded(9), new Set())).toEqual(buildQuiz(level1, enJa, seeded(9)));
    });

    it('keeps the other cards rotating evenly through the mini-games', () => {
        const withReading = enJa.filter(supportsReadingQuiz).slice(0, 12);
        const recallIds = new Set(withReading.filter((_, i) => i % 2 === 0).map((c) => c.id));
        const modes = choices(buildQuiz(withReading, enJa, seeded(4), recallIds)).map((q) => q.mode);
        for (const mode of MODES) expect(modes.filter((m) => m === mode)).toHaveLength(2);
    });
});

describe('recall questions', () => {
    const [recall] = buildQuiz([enJa[0]], enJa, seeded(1), new Set([enJa[0].id]));

    it('take one of four grades, and only Again is a miss', () => {
        expect(answerCount(recall)).toBe(4);
        expect([0, 1, 2, 3].map((i) => isRightAnswer(recall, i))).toEqual([false, true, true, true]);
    });

    it('are re-asked as Cat-to-Phrase', () => {
        const retry = buildRetry(recall, enJa, seeded(1));
        expect([retry.mode, retry.isRetry, retry.card]).toEqual(['match', true, enJa[0]]);
        expectWellFormed(retry);
    });
});

describe('multiple-choice questions', () => {
    it('have only their correct option right, and are re-asked in the same mode', () => {
        for (const mode of MODES) {
            const question = buildQuestion(card(enJa, 'hungry-cat-01'), mode, enJa, seeded(2));
            expect(answerCount(question)).toBe(4);
            const right = [0, 1, 2, 3].filter((i) => isRightAnswer(question, i));
            expect(right).toEqual([question.correctIndex]);
            expect(buildRetry(question, enJa, seeded(2))).toMatchObject({ mode, isRetry: true });
        }
    });
});
