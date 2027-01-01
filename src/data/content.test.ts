import { describe, expect, it } from 'vitest';

import { buildContent, ContentError, type ContentFiles } from './content';

const PHOTO = { source: 'thecatapi', id: 'abc', note: 'why it fits' };

const path = (...sections: unknown[]) => ({ $schema: './schema/levels.schema.json', sections });

const section = (id: string, levels: string[], extra: Record<string, unknown> = {}) => ({
    id,
    title: 'Beginner',
    levels,
    ...extra,
});

const order = (...levels: string[]) => path(section('beginner-1', levels));

const level = (title: string, concepts: unknown[], extra: Record<string, unknown> = {}) => ({
    $schema: '../schema/level.schema.json',
    title,
    icon: 'luggage',
    concepts,
    ...extra,
});

const en = (slug: string, text: string, extra: Record<string, unknown> = {}) => ({
    slug,
    text,
    photo: PHOTO,
    ...extra,
});

const translation = (phrases: Record<string, unknown>, title?: string) => ({
    $schema: '../../schema/translation.schema.json',
    ...(title ? { title } : {}),
    phrases,
});

const NEKO = { text: '猫', readingText: 'ねこ', readingDistractors: ['ねご'] };

const BASE: ContentFiles = {
    levels: order('greetings', 'cafe'),
    levelFiles: {
        greetings: level('Greetings', [en('hello', 'Hello'), en('thank-you', 'Thank you')]),
        cafe: level('Cafe', [en('coffee', 'Coffee')]),
    },
    translationFiles: {
        ja: {
            greetings: translation({ hello: NEKO, 'thank-you': { text: 'ありがとう' } }, 'あいさつ'),
            cafe: translation({ coffee: { text: 'コーヒー' } }),
        },
        vi: { greetings: translation({ hello: { text: 'Xin chào' } }, 'Chào hỏi') },
    },
};

const build = (changes: Partial<ContentFiles> = {}) => buildContent({ ...BASE, ...changes });

describe('buildContent', () => {
    it('orders levels by levels.json and concepts by their English file', () => {
        const { levels, concepts } = build({ levels: order('cafe', 'greetings') });
        expect(levels.map((l) => [l.id, l.level, l.conceptIds])).toEqual([
            ['cafe', 1, ['coffee-cat-01']],
            ['greetings', 2, ['hello-cat-01', 'thank-you-cat-01']],
        ]);
        expect(concepts.map((c) => [c.id, c.level, c.levelId])).toEqual([
            ['coffee-cat-01', 1, 'cafe'],
            ['hello-cat-01', 2, 'greetings'],
            ['thank-you-cat-01', 2, 'greetings'],
        ]);
    });

    it('numbers units on across sections', () => {
        const { levels, sections } = build({
            levels: path(section('beginner-1', ['cafe']), section('beginner-2', ['greetings'])),
        });
        expect(levels.map((l) => [l.id, l.level])).toEqual([
            ['cafe', 1],
            ['greetings', 2],
        ]);
        expect(sections.map((s) => [s.id, s.levels.map((l) => l.id)])).toEqual([
            ['beginner-1', ['cafe']],
            ['beginner-2', ['greetings']],
        ]);
    });

    it('takes any number of levels in a section', () => {
        const ids = Array.from({ length: 45 }, (_, i) => `unit-${i}`);
        const { levels } = build({
            levels: order(...ids),
            levelFiles: Object.fromEntries(ids.map((id) => [id, level(id, [en(id, id)])])),
            translationFiles: {},
        });
        expect(levels.map((l) => l.level)).toEqual(ids.map((_, i) => i + 1));
    });

    it('builds sections with exam labels, level icons and translated titles', () => {
        const examLabels = { ja: '≈ JLPT N5', es: '≈ CEFR A1' };
        const { sections, levels } = build({
            levels: path(section('beginner-1', ['cafe', 'greetings'], { title: 'Beginner 1', examLabels })),
            levelFiles: {
                ...BASE.levelFiles,
                cafe: level('Cafe', [en('coffee', 'Coffee')], { icon: 'hot-beverage' }),
            },
            translationFiles: {
                ja: { sections: { $schema: '../../schema/sections.schema.json', titles: { 'beginner-1': '初級' } } },
            },
        });
        expect(sections).toEqual([
            {
                id: 'beginner-1',
                title: { en: 'Beginner 1', ja: '初級' },
                examLabels,
                levels: [
                    { id: 'cafe', icon: 'hot-beverage' },
                    { id: 'greetings', icon: 'luggage' },
                ],
            },
        ]);
        expect(levels.map((l) => l.icon)).toEqual(['hot-beverage', 'luggage']);
    });

    it('allows a section without exam labels or translated titles', () => {
        const [only] = build().sections;
        expect(only.examLabels).toEqual({});
        expect(only.title).toEqual({ en: 'Beginner' });
    });

    it('merges English with each translated language', () => {
        const [hello, thanks] = build().concepts;
        expect(hello).toEqual({
            id: 'hello-cat-01',
            level: 1,
            levelId: 'greetings',
            levelTitle: { en: 'Greetings', ja: 'あいさつ', vi: 'Chào hỏi' },
            imageUrl: '/cats/hello-cat-01.jpg',
            photo: PHOTO,
            translations: { en: { text: 'Hello' }, ja: NEKO, vi: { text: 'Xin chào' } },
        });
        expect(thanks.translations).toEqual({ en: { text: 'Thank you' }, ja: { text: 'ありがとう' } });
    });

    it('allows partial translations and title-only files', () => {
        const { levels, concepts } = build({
            translationFiles: { es: { cafe: translation({}, 'Café') } },
        });
        expect(levels[1].title).toEqual({ en: 'Cafe', es: 'Café' });
        expect(concepts.every((c) => Object.keys(c.translations).join() === 'en')).toBe(true);
    });

    it('treats a missing photo and a null reading as absent', () => {
        const { concepts } = build({
            levelFiles: { ...BASE.levelFiles, cafe: level('Cafe', [{ slug: 'coffee', text: 'Coffee' }]) },
            translationFiles: { ja: { cafe: translation({ coffee: { text: 'コーヒー', readingText: null } }) } },
        });
        expect(concepts[2].photo).toBeNull();
        expect(concepts[2].translations.ja).toEqual({ text: 'コーヒー' });
    });

    it('allows the same text in two languages', () => {
        const { concepts } = build({
            translationFiles: { es: { cafe: translation({ coffee: { text: 'Hello' } }) } },
        });
        expect(concepts[2].translations.es).toEqual({ text: 'Hello' });
    });

    it('allows an empty distractor list without a reading aid', () => {
        const { concepts } = build({
            translationFiles: { ja: { cafe: translation({ coffee: { text: 'コーヒー', readingDistractors: [] } }) } },
        });
        expect(concepts[2].translations.ja).toEqual({ text: 'コーヒー', readingDistractors: [] });
    });

    it('outputs texts as written, without trimming or normalising them', () => {
        const written = ' Cafe\u0301 ';
        const { concepts } = build({
            levelFiles: { ...BASE.levelFiles, cafe: level('Cafe', [en('coffee', written)]) },
        });
        expect(concepts[2].translations.en?.text).toBe(written);
    });

    it.each<[string, Partial<ContentFiles>, string]>([
        [
            'within a level',
            {
                translationFiles: {
                    ja: { greetings: translation({ hello: NEKO, 'thank-you': { text: '猫' } }) },
                },
            },
            'translations/ja/greetings.json phrases.thank-you: text "猫" is already used by ' +
                'translations/ja/greetings.json phrases.hello',
        ],
        [
            'across levels',
            {
                translationFiles: {
                    ja: {
                        greetings: translation({ hello: NEKO }),
                        cafe: translation({ coffee: { text: '猫' } }),
                    },
                },
            },
            'translations/ja/cafe.json phrases.coffee: text "猫" is already used by ' +
                'translations/ja/greetings.json phrases.hello',
        ],
        [
            'in English',
            { levelFiles: { ...BASE.levelFiles, cafe: level('Cafe', [en('coffee', 'Hello')]) } },
            'levels/cafe.json concepts[0] (coffee): text "Hello" is already used by ' +
                'levels/greetings.json concepts[0] (hello)',
        ],
        [
            'differing only in surrounding spaces',
            { levelFiles: { ...BASE.levelFiles, cafe: level('Cafe', [en('coffee', ' Hello ')]) } },
            'is already used by levels/greetings.json concepts[0] (hello)',
        ],
        [
            'differing only in Unicode normalisation',
            {
                translationFiles: {
                    ja: {
                        greetings: translation({ hello: { text: '\u304C' } }),
                        cafe: translation({ coffee: { text: '\u304B\u3099' } }),
                    },
                },
            },
            'is already used by translations/ja/greetings.json phrases.hello',
        ],
    ])('rejects a duplicate text %s, naming both concepts', (_name, changes, message) => {
        expect(() => build(changes)).toThrow(ContentError);
        expect(() => build(changes)).toThrow(message);
    });

    it.each<[string, Record<string, unknown>]>([
        ['a missing', {}],
        ['a null', { readingText: null }],
        ['an equal', { readingText: 'コーヒー' }],
    ])('rejects distractors with %s reading', (_name, reading) => {
        const coffee = { text: 'コーヒー', ...reading, readingDistractors: ['こーひい'] };
        const changes: Partial<ContentFiles> = { translationFiles: { ja: { cafe: translation({ coffee }) } } };
        expect(() => build(changes)).toThrow(ContentError);
        expect(() => build(changes)).toThrow(
            'translations/ja/cafe.json phrases.coffee.readingDistractors: never shown',
        );
        expect(() => build(changes)).toThrow('remove them');
    });

    describe('segments', () => {
        const WATER = { text: 'お水をください', readingText: 'おみずをください' };
        const SEGMENTS = [{ text: 'お' }, { text: '水', reading: 'みず' }, { text: 'をください' }];
        const withPhrase = (coffee: Record<string, unknown>) => () =>
            build({ translationFiles: { ja: { cafe: translation({ coffee }) } } });

        it('keeps valid segments as written', () => {
            const { concepts } = withPhrase({ ...WATER, segments: SEGMENTS })();
            expect(concepts[2].translations.ja).toEqual({ ...WATER, segments: SEGMENTS });
        });

        it('leaves segments out when the phrase has none', () => {
            expect(withPhrase(WATER)().concepts[2].translations.ja).not.toHaveProperty('segments');
        });

        it('allows one reading over several kanji, 々 and punctuation of its own', () => {
            const segments = [{ text: '美味', reading: 'おい' }, { text: 'しい' }, { text: '！' }];
            expect(withPhrase({ text: '美味しい！', readingText: 'おいしい！', segments })).not.toThrow();
            const people = [{ text: '人々', reading: 'ひとびと' }];
            expect(withPhrase({ text: '人々', readingText: 'ひとびと', segments: people })).not.toThrow();
        });

        it.each([
            ['々', '時々', 'ときどき'],
            ['ヶ', '一ヶ月', 'いっかげつ'],
            ['the long-vowel mark ー', '生ビール', 'なまびーる'],
            ['a digit', '3時', 'さんじ'],
        ])('allows %s joined to kanji under one reading', (_name, text, reading) => {
            expect(withPhrase({ text, readingText: reading, segments: [{ text, reading }] })).not.toThrow();
        });

        it('allows a reading over a Latin abbreviation', () => {
            const segments = [{ text: 'RPG', reading: 'アールピージー' }, { text: 'ゲーム' }];
            expect(withPhrase({ text: 'RPGゲーム', readingText: 'アールピージーゲーム', segments })).not.toThrow();
        });

        it.each<[string, Record<string, unknown>, string]>([
            [
                'a Latin abbreviation without a reading',
                {
                    text: 'RPGゲーム',
                    readingText: 'アールピージーゲーム',
                    segments: [{ text: 'RPG' }, { text: 'ゲーム' }],
                },
                '.segments[0]: "RPG" contains Latin letters and needs a reading',
            ],
            ['a non-array', { segments: 'お水' }, '.segments: expected a non-empty array'],
            ['null', { segments: null }, '.segments: expected a non-empty array'],
            ['an empty list', { segments: [] }, '.segments: expected a non-empty array'],
            ['a segment that is not an object', { segments: ['お'] }, '.segments[0]: expected an object'],
            [
                'an unknown segment field',
                { segments: [{ text: 'お' }, { text: '水', readng: 'みず' }] },
                '.segments[1]: unknown field(s) readng (allowed: text, reading)',
            ],
            ['a segment without text', { segments: [{ reading: 'みず' }] }, '.segments[0].text: expected a non-empty'],
            [
                'an empty reading',
                { segments: [{ text: 'お' }, { text: '水', reading: '' }] },
                '.segments[1].reading: expected a non-empty',
            ],
            [
                'a kanji segment without a reading',
                { segments: [{ text: 'お' }, { text: '水' }, { text: 'をください' }] },
                '.segments[1]: "水" contains kanji and needs a reading',
            ],
            [
                'a lone 々 without a reading',
                { text: '人々', readingText: 'ひとびと', segments: [{ text: '人', reading: 'ひと' }, { text: '々' }] },
                '.segments[1]: "々" contains kanji and needs a reading',
            ],
            [
                'a reading on kana',
                { segments: [{ text: 'お', reading: 'お' }] },
                '.segments[0].reading: "お" has no kanji',
            ],
            [
                'a reading on ヶ alone, saying how to fix it',
                { segments: [{ text: 'ヶ', reading: 'か' }] },
                '.segments[0].reading: "ヶ" has no kanji; remove the reading, or join it to the neighbouring kanji segment (e.g. 一ヶ)',
            ],
            [
                'punctuation under a reading',
                { text: '左！', readingText: 'ひだり！', segments: [{ text: '左！', reading: 'ひだり！' }] },
                '.segments[0].reading: "左！" contains punctuation; put it in its own segment without a reading',
            ],
            [
                'a middle dot under a reading',
                {
                    text: '左・右',
                    readingText: 'ひだり・みぎ',
                    segments: [{ text: '左・右', reading: 'ひだり・みぎ' }],
                },
                '.segments[0].reading: "左・右" contains punctuation',
            ],
            [
                'a reading over okurigana',
                { text: '辛い', readingText: 'からい', segments: [{ text: '辛い', reading: 'からい' }] },
                '.segments[0].reading: "辛い" mixes kanji and hiragana',
            ],
            [
                'texts that do not join to the text',
                { segments: SEGMENTS.slice(0, 2) },
                '.segments: texts join to "お水", expected "お水をください" (text)',
            ],
            [
                'readings that do not join to the reading',
                { segments: [SEGMENTS[0], { text: '水', reading: 'すい' }, SEGMENTS[2]] },
                '.segments: readings join to "おすいをください", expected "おみずをください" (readingText)',
            ],
            [
                'segments without a readingText',
                { text: 'コーヒー', readingText: null, segments: [{ text: 'コーヒー' }] },
                '.segments: need a readingText that differs from text',
            ],
            [
                'segments with a readingText equal to the text',
                { text: 'コーヒー', readingText: 'コーヒー', segments: [{ text: 'コーヒー' }] },
                '.segments: need a readingText that differs from text',
            ],
        ])('rejects %s, naming the file, slug and segment', (_name, changes, message) => {
            const run = withPhrase({ ...WATER, ...changes });
            expect(run).toThrow(ContentError);
            expect(run).toThrow(`translations/ja/cafe.json phrases.coffee${message}`);
        });
    });

    describe('tiles', () => {
        const WATER = { text: 'お水をください', readingText: 'おみずをください' };
        const withPhrase = (coffee: Record<string, unknown>) => () =>
            build({ translationFiles: { ja: { cafe: translation({ coffee }) } } });

        it('keeps valid tiles as written', () => {
            const tiles = ['お水', 'を', 'ください'];
            const { concepts } = withPhrase({ ...WATER, tiles })();
            expect(concepts[2].translations.ja).toEqual({ ...WATER, tiles });
        });

        it('leaves tiles out when the phrase has none', () => {
            expect(withPhrase(WATER)().concepts[2].translations.ja).not.toHaveProperty('tiles');
        });

        it.each<[string, unknown, string]>([
            ['a non-array', 'お水', '.tiles: expected a non-empty array of tiles'],
            ['null', null, '.tiles: expected a non-empty array of tiles'],
            ['an empty list', [], '.tiles: expected a non-empty array of tiles'],
            ['a single tile', ['お水をください'], '.tiles: needs at least 2 tiles'],
            ['an empty tile', ['お水を', '', 'ください'], '.tiles[1]: expected a non-empty string'],
            ['a tile that is not a string', ['お水を', 1], '.tiles[1]: expected a non-empty string'],
            [
                'tiles that do not join to the text',
                ['お水', 'ください'],
                '.tiles: tiles join to "お水ください", expected "お水をください" (text)',
            ],
        ])('rejects %s, naming the file and slug', (_name, tiles, message) => {
            const run = withPhrase({ ...WATER, tiles });
            expect(run).toThrow(ContentError);
            expect(run).toThrow(`translations/ja/cafe.json phrases.coffee${message}`);
        });

        it('rejects tiles outside Japanese, where words are split on spaces', () => {
            const hello = { text: 'Xin chào', tiles: ['Xin ', 'chào'] };
            const run = () => build({ translationFiles: { vi: { greetings: translation({ hello }) } } });
            expect(run).toThrow(ContentError);
            expect(run).toThrow('translations/vi/greetings.json phrases.hello.tiles: only Japanese');
        });
    });

    it.each<[string, Partial<ContentFiles>, string]>([
        ['a path without sections', { levels: path() }, 'levels.json sections: expected a non-empty array of sections'],
        [
            'the old flat list of levels',
            { levels: { levels: ['greetings', 'cafe'] } },
            'levels.json: unknown field(s) levels (allowed: $schema, sections)',
        ],
        [
            'an empty section',
            { levels: path(section('beginner-1', ['greetings', 'cafe']), section('beginner-2', [])) },
            'levels.json sections[1].levels: expected a non-empty array of level ids',
        ],
        [
            'a duplicate section id',
            { levels: path(section('beginner-1', ['greetings']), section('beginner-1', ['cafe'])) },
            'levels.json sections[1].id: duplicate section id "beginner-1"',
        ],
        [
            'a section id that is not kebab-case',
            { levels: path(section('Beginner 1', ['greetings', 'cafe'])) },
            'levels.json sections[0].id: "Beginner 1" is not a kebab-case section id',
        ],
        [
            'a section without a title',
            { levels: path(section('beginner-1', ['greetings', 'cafe'], { title: '' })) },
            'levels.json sections[0].title',
        ],
        [
            'a level twice in one section',
            { levels: order('greetings', 'greetings') },
            'levels.json sections[0].levels[1]: duplicate level id "greetings"',
        ],
        [
            'a level in two sections',
            { levels: path(section('beginner-1', ['greetings', 'cafe']), section('beginner-2', ['cafe'])) },
            'levels.json sections[1].levels[0]: duplicate level id "cafe", already in section "beginner-1"',
        ],
        [
            'a level called sections',
            { levels: order('greetings', 'cafe', 'sections') },
            'levels.json sections[0].levels[2]: "sections" can\'t be a level id',
        ],
        [
            'an exam label without ≈',
            { levels: path(section('beginner-1', ['greetings', 'cafe'], { examLabels: { ja: 'JLPT N5' } })) },
            'levels.json sections[0].examLabels.ja: "JLPT N5" is not an approximate label; start it with "≈ "',
        ],
        [
            'an exam label with nothing after ≈',
            { levels: path(section('beginner-1', ['greetings', 'cafe'], { examLabels: { ja: '≈ ' } })) },
            'levels.json sections[0].examLabels.ja',
        ],
        [
            'an exam label for an unknown language',
            { levels: path(section('beginner-1', ['greetings', 'cafe'], { examLabels: { fr: '≈ CEFR A1' } })) },
            'levels.json sections[0].examLabels: unknown field(s) fr (allowed: en, ja, es, ko, vi)',
        ],
        [
            'an unknown icon',
            {
                levelFiles: {
                    ...BASE.levelFiles,
                    cafe: level('Cafe', [en('coffee', 'Coffee')], { icon: 'teapot' }),
                },
            },
            'levels/cafe.json icon: no icon "teapot"; use one of waving-hand',
        ],
        [
            'a missing icon',
            {
                levelFiles: {
                    ...BASE.levelFiles,
                    cafe: level('Cafe', [en('coffee', 'Coffee')], { icon: undefined }),
                },
            },
            'levels/cafe.json icon: missing; add one of waving-hand',
        ],
        [
            'a translated title for an unknown section',
            { translationFiles: { ja: { sections: { titles: { 'beginner-9': '初級' } } } } },
            'translations/ja/sections.json titles.beginner-9: no section "beginner-9" in levels.json',
        ],
        [
            'an empty translated section title',
            { translationFiles: { ja: { sections: { titles: { 'beginner-1': '' } } } } },
            'translations/ja/sections.json titles.beginner-1: expected a non-empty string',
        ],
        [
            'a sections.json without titles',
            { translationFiles: { ja: { sections: {} } } },
            'translations/ja/sections.json titles: expected an object',
        ],
        [
            'a level with no file',
            { levels: order('greetings', 'cafe', 'travel') },
            '"travel" has no levels/travel.json',
        ],
        [
            'a level in no section',
            { levels: order('greetings') },
            'levels/cafe.json: level "cafe" is not in levels.json; add it to a section',
        ],
        [
            'a slug in two levels',
            { levelFiles: { ...BASE.levelFiles, cafe: level('Cafe', [en('hello', 'Hi')]) } },
            '"hello" is already in levels/greetings.json',
        ],
        [
            'a level without concepts',
            { levelFiles: { ...BASE.levelFiles, cafe: level('Cafe', []) } },
            'cafe.json concepts',
        ],
        [
            'a concept without English text',
            { levelFiles: { ...BASE.levelFiles, cafe: level('Cafe', [{ slug: 'coffee' }]) } },
            'levels/cafe.json concepts[0].text',
        ],
        [
            'a reading aid on English',
            { levelFiles: { ...BASE.levelFiles, cafe: level('Cafe', [en('coffee', 'Coffee', { readingText: 'x' })]) } },
            'unknown field(s) readingText',
        ],
        [
            'a translation for a slug in another level',
            { translationFiles: { ja: { greetings: translation({ coffee: { text: 'コーヒー' } }) } } },
            'translations/ja/greetings.json phrases.coffee: "coffee" is in level "cafe"; move it to translations/ja/cafe.json',
        ],
        [
            'a translation for an unknown slug',
            { translationFiles: { ja: { cafe: translation({ tea: { text: 'お茶' } }) } } },
            'no concept "tea" in any level',
        ],
        [
            'a translation file for an unknown level',
            { translationFiles: { ja: { travel: translation({}) } } },
            'translations/ja/travel.json: no level "travel"',
        ],
        ['an English translation folder', { translationFiles: { en: {} } }, 'English lives in levels/'],
        [
            'an unknown language folder',
            { translationFiles: { fr: {} } },
            'translations/fr/: not a translation language',
        ],
        [
            'a translation without phrases',
            { translationFiles: { ja: { cafe: { title: 'カフェ' } } } },
            'translations/ja/cafe.json phrases',
        ],
        [
            'a typo in a phrase field',
            { translationFiles: { ja: { cafe: translation({ coffee: { text: 'コーヒー', readingtext: 'x' } }) } } },
            'unknown field(s) readingtext',
        ],
        [
            'non-string distractors',
            {
                translationFiles: {
                    ja: { cafe: translation({ coffee: { text: 'コーヒー', readingDistractors: [1] } }) },
                },
            },
            'phrases.coffee.readingDistractors[0]',
        ],
        [
            'a bad photo source',
            {
                levelFiles: {
                    ...BASE.levelFiles,
                    cafe: level('Cafe', [en('coffee', 'C', { photo: { source: 'x' } })]),
                },
            },
            'levels/cafe.json concepts[0].photo.source',
        ],
        [
            'a bad photo id',
            {
                levelFiles: {
                    ...BASE.levelFiles,
                    cafe: level('Cafe', [en('coffee', 'C', { photo: { source: 'thecatapi', id: 'a b' } })]),
                },
            },
            'not a photo id',
        ],
        [
            'a photo from anywhere else',
            {
                levelFiles: {
                    ...BASE.levelFiles,
                    cafe: level('Cafe', [en('coffee', 'C', { photo: { source: 'flickr', id: 'x' } })]),
                },
            },
            'photo.source: expected "thecatapi" or "unsplash"',
        ],
        [
            'an Unsplash photo without its photographer',
            {
                levelFiles: {
                    ...BASE.levelFiles,
                    cafe: level('Cafe', [en('coffee', 'C', { photo: { source: 'unsplash', id: 'x' } })]),
                },
            },
            'photo.by: expected a non-empty string',
        ],
    ])('rejects %s, naming the file', (_name, changes, message) => {
        expect(() => build(changes)).toThrow(ContentError);
        expect(() => build(changes)).toThrow(message);
    });
});
