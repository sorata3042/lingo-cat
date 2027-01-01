import { describe, expect, it } from 'vitest';

import { CONCEPTS } from '@/data/cards';
import type { LanguageCode } from '@/types/card';

import { buildPairSyllabus, phraseTiles, readingAid, type PairCard } from './pair';
import {
    answerCount,
    buildQuestion,
    buildQuiz,
    buildRetry,
    hintEliminationCount,
    isAllowedBank,
    isTrayCorrect,
    mostTrayRows,
    isRightAnswer,
    pickEliminatedOptions,
    shuffle,
    supportsReadingQuiz,
    type ChoiceMode,
    type ChoiceQuestion,
    type QuizQuestion,
    type Rng,
    type TilesQuestion,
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
    return questions.filter((q) => q.mode !== 'recall' && q.mode !== 'tiles');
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

describe('tiles questions', () => {
    function phrase(id: string, source: string, tiles: string[], level = 1, lang: LanguageCode = 'ja'): PairCard {
        const text = tiles.join(lang === 'ja' ? '' : ' ');
        return {
            id,
            level,
            imageUrl: `/cats/${id}.jpg`,
            sourceLang: lang === 'en' ? 'ja' : 'en',
            targetLang: lang,
            source: { text: source },
            target: { text, ...(lang === 'ja' ? { tiles } : {}) },
        };
    }

    const eat = phrase('eat', 'I eat fish', ['魚', 'を', '食べます']);
    const single: PairCard = { ...phrase('hello', 'Hello', ['こんにちは']), target: { text: 'こんにちは' } };

    function tilesQuestion(target: PairCard, pool: readonly PairCard[], rng: Rng = () => 0.99): TilesQuestion {
        const [question] = buildQuiz([target], pool, rng, new Set([target.id]));
        if (question.mode !== 'tiles') throw new Error('not a tiles question');
        return question;
    }

    function distractors(question: TilesQuestion): string[] {
        const rest = [...question.bank];
        for (const tile of phraseTiles(question.card.target, question.card.targetLang) ?? []) {
            rest.splice(rest.indexOf(tile), 1);
        }
        return rest.sort();
    }

    it('alternates with recall among the cards that have tiles, from a random start', () => {
        const cards = [1, 2, 3, 4].map((n) => phrase(`c${n}`, `Card ${n}`, [`名${n}`, `詞${n}`]));
        const ids = new Set([...cards, single].map((c) => c.id));
        const starts = new Set<string>();
        for (const seed of SEEDS) {
            const quiz = buildQuiz([...cards, single], cards, seeded(seed), ids);
            const modes = quiz.filter((q) => q.card.id !== single.id).map((q) => q.mode);
            expect(modes.join()).toMatch(/^(tiles,recall,tiles,recall|recall,tiles,recall,tiles)$/);
            expect(quiz.find((q) => q.card.id === single.id)?.mode).toBe('recall');
            starts.add(modes[0]);
        }
        expect(starts).toEqual(new Set(['tiles', 'recall']));
    });

    it('is not asked for cards outside the recall set', () => {
        const quiz = buildQuiz([eat], [eat, single], seeded(1));
        expect(quiz[0].mode).not.toBe('tiles');
    });

    it('draws nothing extra from rng when no recall card has tiles', () => {
        const count = (recallIds?: ReadonlySet<string>) => {
            let calls = 0;
            buildQuiz([single], [single], () => ((calls += 1), 0.5), recallIds);
            return calls;
        };
        expect(count(new Set([single.id]))).toBeLessThanOrEqual(count());
    });

    it('banks the phrase with 2–3 distractors, the nearest unit first', () => {
        const near = phrase('near', 'Near', ['犬', '鳥']);
        const far = phrase('far', 'Far', ['馬', '牛', '虫'], 2);
        for (const seed of SEEDS) {
            const [question] = buildQuiz([eat], [eat, near, far], seeded(seed), new Set([eat.id]));
            if (question.mode !== 'tiles') continue;
            const extra = distractors(question);
            expect([2, 3]).toContain(extra.length);
            expect(extra).toEqual(expect.arrayContaining(['犬', '鳥']));
        }
    });

    it('never offers particles, copulas, punctuation, another form of its own word, or a repeat', () => {
        const other = phrase('other', 'Other', [
            'は',
            'です',
            'でした',
            'ではありません',
            'じゃないですか',
            'から',
            '。',
            '食べました',
            '魚。',
            '犬',
        ]);
        const again = phrase('again', 'Again', ['犬', 'お腹']);
        const same = phrase('same', 'I eat fish', ['鳥', '馬']);
        expect(distractors(tilesQuestion(eat, [eat, other, again, same]))).toEqual(['お腹', '犬']);
    });

    it('folds the politeness and tense of kana words', () => {
        const target = phrase('a', 'A', ['ねこ', 'います']);
        const other = phrase('b', 'B', ['いました', 'いる', 'ねこです', 'いぬ']);
        expect(distractors(tilesQuestion(target, [target, other]))).toEqual(['いぬ']);
    });

    it.each<[LanguageCode, string[], string[], string[]]>([
        ['en', ['I', 'like', 'fish.'], ['The', 'a', 'of', 'my', 'Fish', 'liked', 'milk'], ['milk']],
        ['es', ['Me', 'gusta', 'el', 'gato'], ['la', 'un', 'de', 'gatos', 'Gusto', 'perro'], ['perro']],
        ['vi', ['Tôi', 'thích', 'cá'], ['là', 'của', 'một', 'Cá!', 'sữa'], ['sữa']],
        ['ko', ['저는', '고양이', '좋아해요'], ['그', '것', '고양이예요', '우유'], ['우유']],
    ])('offers no function words in %s', (lang, own, theirs, expected) => {
        const target = phrase('a', 'A', own, 1, lang);
        const other = phrase('b', 'B', theirs, 1, lang);
        expect(distractors(tilesQuestion(target, [target, other]))).toEqual(expected);
    });

    const SYNONYMS = [
        'おいしい 美味しい',
        '気持ち 気分',
        '使用します 利用します',
        '今晩 今夜 夕方',
        '昼 昼間 午後',
        '仕事 職業',
        '考え 意見',
        '規則 法律',
        '市民 国民',
        '家 お宅',
        '所 ところ',
        'どこ どちら どれ',
        'それ あれ',
        'ここ この辺',
        'しかし でも',
        'それから そして',
        'いい 結構',
        '忙しい 大変',
        '休み 夏休み 連休',
        '恋人 彼 彼女',
        '話します 言います',
        '聞きます 質問します',
        '通います 行きます',
        'もう一度 また',
        'すぐに もうすぐ',
        'ご飯 食べ物',
        '旅行 観光',
        '小さい 少ない',
        '寒い 冷たい',
        '暑い 暖かい',
        '全然 あまり',
        'どうも ありがとう',
    ].map((group) => group.split(' '));

    it('offers no word that could stand in for one of its own in any real Japanese card', () => {
        const offered: string[] = [];
        for (const target of enJa) {
            const tiles = phraseTiles(target.target, 'ja');
            if (!tiles) continue;
            for (const group of SYNONYMS.filter((words) => words.some((word) => tiles.includes(word)))) {
                for (const word of group.filter((w) => !tiles.includes(w))) {
                    const source = phrase('source', 'Source of the word', [word, '鳥']);
                    if (isAllowedBank(target, [...tiles, word], [target, source])) {
                        offered.push(`${target.id}: ${word}`);
                    }
                }
            }
        }
        expect(offered).toEqual([]);
    });

    it('treats conjugations of a synonym as the synonym, and offers no linking words', () => {
        const target = phrase('a', 'A', ['先生', 'に', '言います']);
        const other = phrase('b', 'B', ['話しました', 'それから', 'そして', 'しかし', 'でも', 'もし', '例えば', '猫']);
        expect(distractors(tilesQuestion(target, [target, other]))).toEqual(['猫']);
    });

    it.each<[string, number[], number]>([
        ['one row', [90, 90, 90], 1],
        ['one row, exactly filled', [145, 145], 1],
        ['two rows in any order', [200, 200], 2],
        ['a third row only some orders need', [160, 150, 160, 100], 3],
        ['a chip wider than the row', [400, 50], 2],
    ])('reserves the most rows any tray can need: %s', (_, widths, rows) => {
        expect(mostTrayRows(widths, 300, 10)).toBe(rows);
    });

    it('uses what distractors there are', () => {
        expect(tilesQuestion(eat, [eat, single]).bank.sort()).toEqual(['を', '食べます', '魚']);
    });

    it('is checked by the text of the placed chips, so repeated chips are interchangeable', () => {
        const repeated = phrase('r', 'R', ['ねこ', 'の', 'ねこ', 'の', 'て']);
        const question: TilesQuestion = {
            ...tilesQuestion(repeated, [repeated]),
            bank: ['の', 'ねこ', 'て', 'ねこ', 'の'],
        };
        expect(isTrayCorrect(question, [1, 0, 3, 4, 2])).toBe(true);
        expect(isTrayCorrect(question, [3, 4, 1, 0, 2])).toBe(true);
        expect(isTrayCorrect(question, [1, 0, 3, 2, 4])).toBe(false);
        expect(isTrayCorrect(question, [1, 0, 3, 4])).toBe(false);
    });

    it('allows only banks the content could have built', () => {
        const other = phrase('o', 'O', ['犬', 'は', '鳥', '馬', '牛']);
        const pool = [eat, other];
        expect(isAllowedBank(eat, ['犬', '魚', '食べます', 'を', '鳥'], pool)).toBe(true);
        for (const bank of [
            ['魚', 'を'],
            ['魚', 'を', '食べます', 'は'],
            ['魚', 'を', '食べます', 'にせ'],
            ['魚', 'を', '食べます', '犬', '犬'],
            ['魚', 'を', '食べます', '犬', '鳥', '馬', '牛'],
        ]) {
            expect(isAllowedBank(eat, bank, pool)).toBe(false);
        }
        expect(isAllowedBank(single, ['こんにちは', '犬'], pool)).toBe(false);
    });

    it('takes one answer, Check, and is re-asked as Cat-to-Phrase', () => {
        const question = tilesQuestion(eat, [eat, ...enJa]);
        expect(answerCount(question)).toBe(1);
        const retry = buildRetry(question, enJa, seeded(1));
        expect([retry.mode, retry.isRetry]).toEqual(['match', true]);
    });
});

describe('recall questions', () => {
    const [recall] = buildQuiz([enJa[0]], enJa, seeded(1), new Set([enJa[0].id]));

    it('take one of four grades, and only Again is a miss', () => {
        if (recall.mode !== 'recall') throw new Error('not a recall question');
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
