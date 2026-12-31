import { describe, expect, it } from 'vitest';

import { parsePlannedWords, storePhoto } from './planned.mts';

const CSV = [
    '\uFEFFsection,unit,word,reading,meaning,type,source',
    '1,Animals,猫,ねこ,Cat,photo,School',
    '2,People,私,わたし,"I, me",photo,School',
    '3,Meals,朝ごはん,あさごはん,"The ""first"" meal",phrase,School',
    ',,上野,うえの,,skip,School',
    '',
].join('\r\n');

describe('parsePlannedWords', () => {
    it('lists the words of sections that have no cards yet, without skipped ones', () => {
        expect(parsePlannedWords(CSV, 1)).toEqual([
            {
                slug: 'planned:私:わたし',
                section: 2,
                unit: 'People',
                word: '私',
                reading: 'わたし',
                meaning: 'I, me',
            },
            {
                slug: 'planned:朝ごはん:あさごはん',
                section: 3,
                unit: 'Meals',
                word: '朝ごはん',
                reading: 'あさごはん',
                meaning: 'The "first" meal',
            },
        ]);
    });

    it('drops a section once it has cards', () => {
        expect(parsePlannedWords(CSV, 2).map((word) => word.word)).toEqual(['朝ごはん']);
    });

    it('names a missing column', () => {
        expect(() => parsePlannedWords('section,unit\r\n2,People', 1)).toThrow('no "word" column');
    });
});

describe('storePhoto', () => {
    it('keeps the other photos and replaces the word’s own', () => {
        const photos = storePhoto({}, 'a', { source: 'thecatapi', id: 'x' }, '');
        const both = storePhoto(photos, 'b', { source: 'unsplash', id: 'y', by: 'Jane Doe' }, ' a\nnote ');
        expect(storePhoto(both, 'a', { source: 'thecatapi', id: 'z' }, '')).toEqual({
            a: { source: 'thecatapi', id: 'z' },
            b: { source: 'unsplash', id: 'y', by: 'Jane Doe', note: 'a note' },
        });
    });
});
