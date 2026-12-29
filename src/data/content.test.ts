import { describe, expect, it } from 'vitest';

import { buildContent, ContentError, type ContentFiles } from './content';

const PHOTO = { source: 'thecatapi', id: 'abc', note: 'why it fits' };

const order = (...levels: string[]) => ({ $schema: './schema/levels.schema.json', levels });

const level = (title: string, concepts: unknown[]) => ({ $schema: '../schema/level.schema.json', title, concepts });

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

/** Two levels, Japanese for both and Vietnamese for greetings only. */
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

    it.each<[string, Partial<ContentFiles>, string]>([
        ['an empty path', { levels: order() }, 'non-empty array of level ids'],
        ['a duplicate level id', { levels: order('greetings', 'greetings') }, 'duplicate level id'],
        [
            'a level with no file',
            { levels: order('greetings', 'cafe', 'travel') },
            '"travel" has no levels/travel.json',
        ],
        ['a level file not in the path', { levels: order('greetings') }, 'levels/cafe.json: level "cafe" is not in'],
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
            'an Unsplash photo (no longer supported)',
            {
                levelFiles: {
                    ...BASE.levelFiles,
                    cafe: level('Cafe', [en('coffee', 'C', { photo: { source: 'unsplash', id: 'x' } })]),
                },
            },
            'photo.source: expected "thecatapi"',
        ],
    ])('rejects %s, naming the file', (_name, changes, message) => {
        expect(() => build(changes)).toThrow(ContentError);
        expect(() => build(changes)).toThrow(message);
    });
});
