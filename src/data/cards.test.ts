/**
 * Seed-data integrity: guards the syllabus rules from CLAUDE.md so content
 * edits can't silently break the path, the quizzes, or the zero-romaji rule.
 */
import { describe, expect, it } from 'vitest';

import { readingAid } from '@/lib/pair';
import type { LanguageCode, LocalizedPhrase } from '@/types/card';

import { CARDS_PER_LEVEL, CONCEPTS } from './cards';

/** Languages written in a non-Latin script, where any Latin letter would be romaji. */
const NON_LATIN: readonly LanguageCode[] = ['ja', 'ko'];
const LATIN = /[A-Za-zÀ-ɏ]/;
/** Hiragana, katakana, the long-vowel mark and Japanese punctuation; no kanji. */
const KANA_ONLY = /^[぀-ゟ゠-ヿ　-〿！？\s]+$/;

function phrases(lang: LanguageCode): [string, LocalizedPhrase][] {
    return CONCEPTS.flatMap((c) => {
        const phrase = c.translations[lang];
        return phrase ? [[c.id, phrase] as [string, LocalizedPhrase]] : [];
    });
}

function allStrings(phrase: LocalizedPhrase): string[] {
    return [phrase.text, phrase.readingText ?? '', ...(phrase.readingDistractors ?? [])].filter(Boolean);
}

describe('syllabus shape', () => {
    it('has 24 concepts in 3 levels of 8', () => {
        expect(CONCEPTS).toHaveLength(24);
        for (const level of [1, 2, 3]) {
            expect(CONCEPTS.filter((c) => c.level === level)).toHaveLength(CARDS_PER_LEVEL);
        }
    });

    it('uses unique `${slug}-cat-01` ids with matching image paths', () => {
        expect(new Set(CONCEPTS.map((c) => c.id)).size).toBe(CONCEPTS.length);
        for (const c of CONCEPTS) {
            expect(c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*-cat-01$/);
            expect(c.imageUrl).toBe(`/cats/${c.id}.jpg`);
        }
    });

    it('gives every level an English title, shared by all its concepts', () => {
        for (const level of [1, 2, 3]) {
            const titles = new Set(CONCEPTS.filter((c) => c.level === level).map((c) => JSON.stringify(c.levelTitle)));
            expect(titles.size).toBe(1);
            expect(CONCEPTS.find((c) => c.level === level)?.levelTitle.en).toBeTruthy();
        }
    });
});

describe('cat photos', () => {
    it('pins a distinct TheCatAPI image id to every concept', () => {
        for (const c of CONCEPTS) expect(c.catImageId, c.id).toMatch(/^[A-Za-z0-9_-]+$/);
        const ids = CONCEPTS.map((c) => c.catImageId);
        expect(new Set(ids).size).toBe(ids.length);
    });
});

describe('translation coverage', () => {
    it('fully populates English and Japanese', () => {
        for (const c of CONCEPTS) {
            expect(c.translations.en?.text, c.id).toBeTruthy();
            expect(c.translations.ja?.text, c.id).toBeTruthy();
        }
    });

    it('covers Level 1 in Vietnamese and Spanish', () => {
        for (const c of CONCEPTS.filter((concept) => concept.level === 1)) {
            expect(c.translations.vi?.text, c.id).toBeTruthy();
            expect(c.translations.es?.text, c.id).toBeTruthy();
        }
    });
});

describe('zero romaji', () => {
    it.each(NON_LATIN)('has no Latin letters in %s phrases, readings or distractors', (lang) => {
        for (const [id, phrase] of phrases(lang)) {
            for (const text of allStrings(phrase)) {
                expect(text, `${id} (${lang})`).not.toMatch(LATIN);
            }
        }
    });

    it.each(NON_LATIN)('has no Latin letters in %s level titles', (lang) => {
        for (const c of CONCEPTS) {
            expect(c.levelTitle[lang] ?? '', c.id).not.toMatch(LATIN);
        }
    });

    it('only uses reading aids for Japanese', () => {
        for (const lang of ['en', 'es', 'vi', 'ko'] as const) {
            for (const [id, phrase] of phrases(lang)) {
                expect(phrase.readingText ?? null, `${id} (${lang})`).toBeNull();
                expect(phrase.readingDistractors ?? [], `${id} (${lang})`).toEqual([]);
            }
        }
    });
});

describe('Japanese readings', () => {
    it('gives every phrase a kana-only reading', () => {
        for (const [id, phrase] of phrases('ja')) {
            expect(phrase.readingText, id).toMatch(KANA_ONLY);
        }
    });

    it('keeps the reading equal to the text for kana-only phrases', () => {
        for (const [id, phrase] of phrases('ja')) {
            if (KANA_ONLY.test(phrase.text)) expect(phrase.readingText, id).toBe(phrase.text);
        }
    });

    it('gives each phrase three distinct kana distractors that differ from the answer', () => {
        for (const [id, phrase] of phrases('ja')) {
            const distractors = phrase.readingDistractors ?? [];
            expect(distractors, id).toHaveLength(3);
            expect(new Set(distractors).size, id).toBe(3);
            expect(distractors, id).not.toContain(phrase.readingText);
            for (const d of distractors) expect(d, id).toMatch(KANA_ONLY);
        }
    });

    it('has kanji phrases to drive the Reading Recognition quiz', () => {
        expect(phrases('ja').filter(([, phrase]) => readingAid(phrase) !== null).length).toBeGreaterThan(0);
    });
});
