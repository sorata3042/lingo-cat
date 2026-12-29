import { describe, expect, it } from 'vitest';

import { CONCEPTS } from '@/data/cards';
import type { ConceptCard } from '@/types/card';

import {
    buildPairSyllabus,
    hasPairCards,
    localize,
    readingAid,
    readingSegments,
    resolvePairCard,
    swapPair,
    toPairKey,
    toProgressKey,
    withSource,
    withTarget,
} from './pair';

const concept: ConceptCard = {
    id: 'water-cat-01',
    level: 3,
    levelId: 'cafe',
    levelTitle: { en: 'Hungry Cat Cafe', ja: 'はらぺこねこカフェ' },
    imageUrl: '/cats/water-cat-01.jpg',
    translations: {
        en: { text: 'Water please' },
        ja: { text: 'お水をください', readingText: 'おみずをください', readingDistractors: ['おみずをくだたい'] },
    },
};

describe('keys', () => {
    it('builds pair and progress keys', () => {
        expect(toPairKey({ source: 'vi', target: 'ja' })).toBe('vi->ja');
        expect(toProgressKey('en->ja', 'hungry-cat-01')).toBe('en->ja:hungry-cat-01');
    });
});

describe('pair selection', () => {
    const enJa = { source: 'en', target: 'ja' } as const;

    it('swaps source and target', () => {
        expect(swapPair(enJa)).toEqual({ source: 'ja', target: 'en' });
    });

    it('changes one side of the pair', () => {
        expect(withSource(enJa, 'vi')).toEqual({ source: 'vi', target: 'ja' });
        expect(withTarget(enJa, 'es')).toEqual({ source: 'en', target: 'es' });
    });

    it('swaps instead of producing a same-language pair', () => {
        expect(withSource(enJa, 'ja')).toEqual({ source: 'ja', target: 'en' });
        expect(withTarget(enJa, 'en')).toEqual({ source: 'ja', target: 'en' });
    });
});

describe('localize', () => {
    it('prefers the requested language, then English, then null', () => {
        expect(localize({ en: 'Hi', ja: 'やあ' }, 'ja')).toBe('やあ');
        expect(localize({ en: 'Hi' }, 'ko')).toBe('Hi');
        expect(localize({ ja: 'やあ' }, 'ko')).toBeNull();
    });
});

describe('readingAid', () => {
    it('returns the reading only when it differs from the text', () => {
        expect(readingAid({ text: 'お水', readingText: 'おみず' })).toBe('おみず');
        expect(readingAid({ text: 'はい', readingText: 'はい' })).toBeNull();
        expect(readingAid({ text: 'Hola' })).toBeNull();
        expect(readingAid({ text: 'Hola', readingText: null })).toBeNull();
    });
});

describe('readingSegments', () => {
    const segments = [{ text: 'お' }, { text: '水', reading: 'みず' }];

    it('returns the segments of a phrase with a reading aid', () => {
        expect(readingSegments({ text: 'お水', readingText: 'おみず', segments })).toEqual(segments);
    });

    it('returns null without segments or without a reading aid', () => {
        expect(readingSegments({ text: 'お水', readingText: 'おみず' })).toBeNull();
        expect(readingSegments({ text: 'お水', segments })).toBeNull();
        expect(readingSegments({ text: 'はい', readingText: 'はい', segments: [{ text: 'はい' }] })).toBeNull();
    });
});

describe('resolvePairCard', () => {
    it('bundles source and target phrases for the pair', () => {
        expect(resolvePairCard(concept, { source: 'en', target: 'ja' })).toEqual({
            id: 'water-cat-01',
            level: 3,
            imageUrl: '/cats/water-cat-01.jpg',
            sourceLang: 'en',
            targetLang: 'ja',
            source: concept.translations.en,
            target: concept.translations.ja,
        });
    });

    it('returns null when either translation is missing or the languages match', () => {
        expect(resolvePairCard(concept, { source: 'vi', target: 'ja' })).toBeNull();
        expect(resolvePairCard(concept, { source: 'en', target: 'es' })).toBeNull();
        expect(resolvePairCard(concept, { source: 'en', target: 'en' })).toBeNull();
    });
});

describe('buildPairSyllabus', () => {
    it('includes every level for a fully translated pair', () => {
        const syllabus = buildPairSyllabus(CONCEPTS, { source: 'en', target: 'ja' });
        expect(syllabus.pairKey).toBe('en->ja');
        expect(syllabus.levels.map((l) => l.level)).toEqual([1, 2, 3]);
        expect(syllabus.levels.map((l) => l.id)).toEqual(['greetings', 'travel', 'cafe']);
        expect(syllabus.levels.map((l) => l.cards.length)).toEqual([8, 8, 8]);
        expect(syllabus.cards).toHaveLength(24);
        expect(syllabus.upcoming).toEqual([]);
    });

    it('moves untranslated levels to "upcoming", titled in the source language', () => {
        const syllabus = buildPairSyllabus(CONCEPTS, { source: 'vi', target: 'ja' });
        expect(syllabus.levels.map((l) => l.level)).toEqual([1]);
        expect(syllabus.levels[0].title).toBe('Mèo chào hỏi & cơ bản');
        expect(syllabus.upcoming.map((l) => l.level)).toEqual([2, 3]);
        expect(syllabus.upcoming.map((l) => l.id)).toEqual(['travel', 'cafe']);
        const viTitle = (level: number) => CONCEPTS.find((c) => c.level === level)?.levelTitle.vi;
        expect(syllabus.upcoming.map((l) => l.title)).toEqual([viTitle(2), viTitle(3)]);
    });

    it('falls back to English level titles when the source language has none', () => {
        const syllabus = buildPairSyllabus([concept], { source: 'ko', target: 'ja' });
        expect(syllabus.upcoming).toEqual([{ id: 'cafe', level: 3, title: 'Hungry Cat Cafe' }]);
    });

    it('keeps path order regardless of concept order', () => {
        const syllabus = buildPairSyllabus([...CONCEPTS].reverse(), { source: 'en', target: 'ja' });
        expect(syllabus.levels.map((l) => l.level)).toEqual([1, 2, 3]);
    });

    it('produces an empty path for a pair with no cards', () => {
        const syllabus = buildPairSyllabus(CONCEPTS, { source: 'ko', target: 'ja' });
        expect(syllabus.cards).toEqual([]);
        expect(syllabus.levels).toEqual([]);
        expect(syllabus.upcoming.map((l) => l.level)).toEqual([1, 2, 3]);
    });
});

describe('hasPairCards', () => {
    it('reports whether any concept is playable for the pair', () => {
        expect(hasPairCards(CONCEPTS, { source: 'vi', target: 'es' })).toBe(true);
        expect(hasPairCards(CONCEPTS, { source: 'ko', target: 'ja' })).toBe(false);
    });
});
