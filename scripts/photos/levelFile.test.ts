import { describe, expect, it } from 'vitest';

import type { CatPhoto } from '../../src/types/card.ts';

import { cleanPhoto, setPhoto } from './levelFile.mts';

const FILE = {
    $schema: '../schema/level.schema.json',
    title: 'Cat Greetings & Basics',
    concepts: [
        { slug: 'hello', text: 'Hello', photo: { source: 'thecatapi', id: '3dv', note: 'kitten waving a paw' } },
        { slug: 'no', text: 'No' },
    ],
};
const JSON_TEXT = `${JSON.stringify(FILE, null, 4)}\n`;

const cat = (id: string): CatPhoto => ({ source: 'thecatapi', id });

interface Level {
    $schema: string;
    title: string;
    concepts: Record<string, unknown>[];
}
const parse = (json: string) => JSON.parse(json) as Level;

describe('setPhoto', () => {
    it('replaces one concept photo and note, keeping everything else', () => {
        const out = parse(setPhoto(JSON_TEXT, 'hello', cat('abc'), 'cat saying hi'));
        expect(out.concepts[0]).toEqual({
            slug: 'hello',
            text: 'Hello',
            photo: { source: 'thecatapi', id: 'abc', note: 'cat saying hi' },
        });
        expect(out.concepts[1]).toEqual(FILE.concepts[1]);
        expect(out.title).toBe(FILE.title);
        expect(out.$schema).toBe(FILE.$schema);
    });

    it('drops the old note when no note is given', () => {
        expect(parse(setPhoto(JSON_TEXT, 'hello', cat('abc'))).concepts[0].photo).toEqual(cat('abc'));
    });

    it('adds a photo after the other fields when missing', () => {
        const added = parse(setPhoto(JSON_TEXT, 'no', cat('ZfqxG7ZHH'), 'grumpy')).concepts[1];
        expect(Object.keys(added)).toEqual(['slug', 'text', 'photo']);
        expect(added.photo).toEqual({ source: 'thecatapi', id: 'ZfqxG7ZHH', note: 'grumpy' });
    });

    it('keeps notes on one line', () => {
        const photo = parse(setPhoto(JSON_TEXT, 'no', cat('x1'), 'two\nlines')).concepts[1].photo;
        expect(photo).toEqual({ source: 'thecatapi', id: 'x1', note: 'two lines' });
    });

    it('accepts a byte-order mark and ends with a newline', () => {
        const withBom = `${String.fromCharCode(0xfeff)}${JSON_TEXT}`;
        expect(setPhoto(withBom, 'no', cat('x1')).endsWith('}\n')).toBe(true);
    });

    it('rejects unknown slugs and files without concepts', () => {
        expect(() => setPhoto(JSON_TEXT, 'nope', cat('x1'))).toThrow('found 0');
        expect(() => setPhoto('{}', 'hello', cat('x1'))).toThrow('concepts array');
    });
});

describe('cleanPhoto', () => {
    it('strips unknown fields', () => {
        expect(cleanPhoto({ ...cat('x1'), note: 'old' })).toEqual(cat('x1'));
    });

    it('rejects bad ids', () => {
        expect(() => cleanPhoto(cat("x1', evil: '"))).toThrow('Invalid photo id');
    });
});
