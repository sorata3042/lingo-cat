import { describe, expect, it } from 'vitest';

import { setCatImageId } from './cardsSource.mts';

const SOURCE = [
    '    [',
    '        {',
    "            slug: 'hello',",
    "            catImageId: '3dv', // kitten waving a paw",
    '            translations: {},',
    '        },',
    '        {',
    "            slug: 'no',",
    '            translations: {},',
    '        },',
    '    ]',
    '',
].join('\n');

describe('setCatImageId', () => {
    it('replaces an existing catImageId line, with a note', () => {
        const out = setCatImageId(SOURCE, 'hello', 'abc', 'cat saying hi');
        expect(out).toContain("            catImageId: 'abc', // cat saying hi\n            translations");
        expect(out).not.toContain('3dv');
    });

    it('drops the old comment when no note is given', () => {
        expect(setCatImageId(SOURCE, 'hello', 'abc')).toContain("catImageId: 'abc',\n");
    });

    it('inserts a catImageId line after the slug when missing', () => {
        const out = setCatImageId(SOURCE, 'no', 'ZfqxG7ZHH', 'grumpy');
        expect(out).toContain("slug: 'no',\n            catImageId: 'ZfqxG7ZHH', // grumpy\n            translations");
    });

    it('leaves the rest of the source untouched', () => {
        const out = setCatImageId(SOURCE, 'no', 'x1');
        expect(out.replace("            catImageId: 'x1',\n", '')).toBe(SOURCE);
    });

    it('matches the slug exactly, not as a prefix', () => {
        const src = SOURCE.replace("slug: 'no'", "slug: 'no-thanks'");
        expect(() => setCatImageId(src, 'no', 'x1')).toThrow('found 0');
    });

    it('preserves CRLF line endings', () => {
        const crlf = SOURCE.replace(/\n/g, '\r\n');
        const out = setCatImageId(crlf, 'no', 'x1', 'note');
        expect(out).toContain("slug: 'no',\r\n            catImageId: 'x1', // note\r\n");
        expect(out.replace(/\r\n/g, '')).not.toContain('\n');
    });

    it('keeps notes on one line', () => {
        expect(setCatImageId(SOURCE, 'no', 'x1', 'two\nlines')).toContain("catImageId: 'x1', // two lines\n");
    });

    it('rejects bad slugs and image ids', () => {
        expect(() => setCatImageId(SOURCE, "no', evil: '", 'x1')).toThrow('Invalid slug');
        expect(() => setCatImageId(SOURCE, 'no', "x1', evil: '")).toThrow('Invalid image id');
    });
});
