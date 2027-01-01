import { describe, expect, it } from 'vitest';

import { CONCEPTS, LEVELS } from '@/data/cards';
import type { ConceptCard } from '@/types/card';

import {
    buildPairSyllabus,
    hasPairCards,
    localize,
    phraseTiles,
    readingAid,
    readingSegments,
    resolvePairCard,
    swapPair,
    toPairKey,
    toProgressKey,
    withSource,
    withTarget,
} from './pair';

const LEVEL_NUMBERS = LEVELS.map((l) => l.level);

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

describe('phraseTiles', () => {
    it('uses the hand-written tiles for Japanese', () => {
        const tiles = ['お水', 'を', 'ください'];
        expect(phraseTiles({ text: 'お水をください', tiles }, 'ja')).toEqual(tiles);
    });

    it('never splits Japanese without tiles, even at a space', () => {
        expect(phraseTiles({ text: 'お水をください' }, 'ja')).toBeNull();
        expect(phraseTiles({ text: 'はい、 そうです' }, 'ja')).toBeNull();
    });

    it.each([
        ['en', 'Where is the station?', ['where', 'is', 'the', 'station']],
        ['es', '¿Dónde está el gato?', ['dónde', 'está', 'el', 'gato']],
        ['vi', 'Xin chào!', ['xin', 'chào']],
        ['ko', '물 주세요', ['물', '주세요']],
    ] as const)('splits %s on whitespace', (lang, text, tiles) => {
        expect(phraseTiles({ text }, lang)).toEqual(tiles);
    });

    it('ignores surrounding and repeated whitespace, keeping repeated words', () => {
        expect(phraseTiles({ text: '  very   very good ' }, 'en')).toEqual(['very', 'very', 'good']);
    });

    it.each([
        ['The test is hard. We are tired!', ['the', 'test', 'is', 'hard', 'we', 'are', 'tired']],
        ["I'm sure I'll go", ["I'm", 'sure', "I'll", 'go']],
        ["Japan's cherry blossoms", ["Japan's", 'cherry', 'blossoms']],
        ['Japanese-style room', ['Japanese-style', 'room']],
        ['Mt. Fuji', ['Mt', 'Fuji']],
        ['T-shirt and TV', ['T-shirt', 'and', 'TV']],
        ['Sunday is fun', ['Sunday', 'is', 'fun']],
        ['Put on (a hat)', ['put', 'on']],
        ['The fish is 1,000 yen', ['the', 'fish', 'is', '1,000', 'yen']],
        ["It's good-looking - very", ["it's", 'good-looking', 'very']],
    ])('leaves no cue to a tile its place in "%s"', (text, tiles) => {
        expect(phraseTiles({ text }, 'en')).toEqual(tiles);
    });

    it('strips Japanese punctuation from tiles, not from the text', () => {
        const phrase = { text: 'はい、そうです。', tiles: ['はい、', 'そうです', '。'] };
        expect(phraseTiles(phrase, 'ja')).toEqual(['はい', 'そうです']);
        expect(phraseTiles({ text: 'はい！', tiles: ['はい', '！'] }, 'ja')).toBeNull();
    });

    it.each([
        'Today is Monday',
        'I drink coffee every day',
        'I swim in the sea in July',
        'I ran yesterday morning',
        'We meet the day after tomorrow',
        'I study at night',
        'I often cook rice',
        'The shop opens on Sunday',
        'I go there next week',
        'It snows in winter',
        'The test is on the 2nd',
        "I wake up around 8 o'clock",
        'He is busy now',
        "I'll eat it later",
        'It will be spring soon',
        "I'm busy these days",
        'I ate a moment ago',
        'Cats sleep in the daytime',
        'I play outside during the day',
        'I walk in the early evening',
        'I wake up in the dead of night',
        "I'll wake up in one hour",
        'The cat suddenly stopped',
        'I met a friend at the station by chance',
        'I only eat fish',
    ])('has no English tiles where a word or time expression can move: "%s"', (text) => {
        expect(phraseTiles({ text }, 'en')).toBeNull();
    });

    it('still splits two-word time phrases, and words that only look like one', () => {
        expect(phraseTiles({ text: 'Every day' }, 'en')).toEqual(['every', 'day']);
        expect(phraseTiles({ text: 'I know the way' }, 'en')).toEqual(['I', 'know', 'the', 'way']);
    });

    it('has no English tiles for a phrase with a comma, whose parts read in either order', () => {
        expect(phraseTiles({ text: 'Cool, good-looking' }, 'en')).toBeNull();
        expect(phraseTiles({ text: 'Water, please' }, 'en')).toBeNull();
    });

    it('gives no cue anywhere in the real English content', () => {
        const proper = new Set(
            (
                "I I'm I'll I've Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April " +
                'May June July August September October November December Japan Japanese Japanese-style English ' +
                'French German Korean Chinese America China France Germany Italy South Korea Switzerland United ' +
                "Kingdom East Western Western-style Golden Week Mt Fuji Japan's JLPT TV OK"
            ).split(' '),
        );
        const tiles = CONCEPTS.flatMap((c) => (c.translations.en ? (phraseTiles(c.translations.en, 'en') ?? []) : []));
        expect(tiles.length).toBeGreaterThan(500);
        expect(tiles.filter((tile) => /[.,!?;:()¿¡"](?!\d)/.test(tile))).toEqual([]);
        expect([...new Set(tiles.filter((tile) => /^\p{Lu}/u.test(tile) && !proper.has(tile)))]).toEqual([]);
        // A name capitalised in mid-sentence somewhere is never lowered at the start of another phrase.
        const phrases = CONCEPTS.flatMap((c) => (c.translations.en ? [c.translations.en] : []));
        const midSentence = new Set(phrases.flatMap(({ text }) => text.split(/\s+/).slice(1)));
        const lowered = phrases.flatMap((phrase) => {
            const first = phrase.text.split(/\s+/)[0];
            const tile = phraseTiles(phrase, 'en')?.[0];
            return tile && tile !== first && midSentence.has(first) ? [first] : [];
        });
        expect(lowered).toEqual([]);
    });

    it('returns null under 2 tiles', () => {
        expect(phraseTiles({ text: 'Hello' }, 'en')).toBeNull();
        expect(phraseTiles({ text: ' Sí ' }, 'es')).toBeNull();
        expect(phraseTiles({ text: 'はい', tiles: ['はい'] }, 'ja')).toBeNull();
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
        expect(syllabus.levels.map((l) => [l.id, l.level, l.cards.map((c) => c.id)])).toEqual(
            LEVELS.map((l) => [l.id, l.level, l.conceptIds]),
        );
        expect(syllabus.cards.map((c) => c.id)).toEqual(CONCEPTS.map((c) => c.id));
        expect(syllabus.upcoming).toEqual([]);
    });

    it('moves untranslated levels to "upcoming", titled in the source language', () => {
        const syllabus = buildPairSyllabus(CONCEPTS, { source: 'vi', target: 'ja' });
        expect(syllabus.levels.map((l) => l.level)).toEqual([1]);
        expect(syllabus.levels[0].title).toBe('Mèo chào hỏi & cơ bản');
        expect(syllabus.upcoming).toEqual(
            LEVELS.slice(1).map(({ id, level, title }) => ({ id, level, title: title.vi ?? title.en })),
        );
        expect(syllabus.upcoming[0].title).toBe('Mèo lạc đi du lịch');
    });

    it('falls back to English level titles when the source language has none', () => {
        const syllabus = buildPairSyllabus([concept], { source: 'ko', target: 'ja' });
        expect(syllabus.upcoming).toEqual([{ id: 'cafe', level: 3, title: 'Hungry Cat Cafe' }]);
    });

    it('keeps path order regardless of concept order', () => {
        const syllabus = buildPairSyllabus([...CONCEPTS].reverse(), { source: 'en', target: 'ja' });
        expect(syllabus.levels.map((l) => l.level)).toEqual(LEVEL_NUMBERS);
    });

    it('produces an empty path for a pair with no cards', () => {
        const syllabus = buildPairSyllabus(CONCEPTS, { source: 'ko', target: 'ja' });
        expect(syllabus.cards).toEqual([]);
        expect(syllabus.levels).toEqual([]);
        expect(syllabus.upcoming.map((l) => l.level)).toEqual(LEVEL_NUMBERS);
    });
});

describe('hasPairCards', () => {
    it('reports whether any concept is playable for the pair', () => {
        expect(hasPairCards(CONCEPTS, { source: 'vi', target: 'es' })).toBe(true);
        expect(hasPairCards(CONCEPTS, { source: 'ko', target: 'ja' })).toBe(false);
    });
});
