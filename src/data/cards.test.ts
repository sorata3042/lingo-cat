import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { readingAid } from '@/lib/pair';
import type { LanguageCode, LocalizedPhrase } from '@/types/card';

import { CAT_IMAGE_DIR, MAX_IMAGE_BYTES, parseManifest, SOURCES_FILE } from '../../scripts/photos/imageAsset.mts';
import { CONCEPTS, LEVELS, SECTIONS } from './cards';
import { LEVEL_ICONS } from './levelIcons';

const MIN_LEVEL_SIZE = 4;
const MAX_LEVEL_SIZE = 12;

const MAX_AVERAGE_IMAGE_BYTES = 50 * 1024;

const NON_LATIN: readonly LanguageCode[] = ['ja', 'ko'];
const ABBREVIATION = /(?<![A-Za-z])[A-Z]{1,3}(?![A-Za-z])/g;
const withoutAbbreviations = (text: string) => text.replace(ABBREVIATION, '');
const LATIN = /[A-Za-zÀ-ɏ]/;
const KANA_ONLY = /^[぀-ゟ゠-ヿ　-〿！？\s]+$/;

function phrases(lang: LanguageCode): [string, LocalizedPhrase][] {
    return CONCEPTS.flatMap((c) => {
        const phrase = c.translations[lang];
        return phrase ? [[c.id, phrase] as [string, LocalizedPhrase]] : [];
    });
}

const writtenStrings = (phrase: LocalizedPhrase) => [phrase.text, ...(phrase.segments ?? []).map((s) => s.text)];

const readingStrings = (phrase: LocalizedPhrase) => [
    phrase.readingText ?? '',
    ...(phrase.readingDistractors ?? []),
    ...(phrase.segments ?? []).map((s) => s.reading ?? ''),
];

describe('syllabus shape', () => {
    it('numbers levels 1..n in path order, with unique ids', () => {
        expect(LEVELS.map((l) => l.level)).toEqual(LEVELS.map((_, i) => i + 1));
        expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
    });

    it(`keeps every level between ${MIN_LEVEL_SIZE} and ${MAX_LEVEL_SIZE} concepts`, () => {
        for (const level of LEVELS) {
            expect(level.conceptIds.length, level.id).toBeGreaterThanOrEqual(MIN_LEVEL_SIZE);
            expect(level.conceptIds.length, level.id).toBeLessThanOrEqual(MAX_LEVEL_SIZE);
        }
    });

    it('lists concepts in level order, matching levels.json', () => {
        expect(CONCEPTS.map((c) => c.id)).toEqual(LEVELS.flatMap((l) => l.conceptIds));
        for (const c of CONCEPTS) expect(LEVELS.find((l) => l.level === c.level)?.conceptIds, c.id).toContain(c.id);
    });

    it('uses unique `${slug}-cat-01` ids with matching image paths', () => {
        expect(new Set(CONCEPTS.map((c) => c.id)).size).toBe(CONCEPTS.length);
        for (const c of CONCEPTS) {
            expect(c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*-cat-01$/);
            expect(c.imageUrl).toBe(`/cats/${c.id}.jpg`);
        }
    });

    it('gives every level an English title, shared by all its concepts', () => {
        for (const level of LEVELS) {
            expect(level.title.en, level.id).toBeTruthy();
            for (const c of CONCEPTS.filter((concept) => concept.level === level.level)) {
                expect(c.levelTitle, c.id).toEqual(level.title);
                expect(c.levelId, c.id).toBe(level.id);
            }
        }
    });
});

describe('sections', () => {
    it('hold every level once, in path order, with the same icons', () => {
        expect(SECTIONS.flatMap((s) => s.levels)).toEqual(LEVELS.map(({ id, icon }) => ({ id, icon })));
    });
});

describe('level icons', () => {
    const iconDir = fileURLToPath(new URL('../assets/fluent-emoji/', import.meta.url));

    it('have exactly one SVG each in src/assets/fluent-emoji/', () => {
        expect(new Set(LEVEL_ICONS).size).toBe(LEVEL_ICONS.length);
        expect(readdirSync(iconDir).sort()).toEqual(LEVEL_ICONS.map((icon) => `${icon}.svg`).sort());
    });

    it('are all used by a level', () => {
        const used = new Set(LEVELS.map((l) => l.icon));
        expect(LEVEL_ICONS.filter((icon) => !used.has(icon))).toEqual([]);
    });

    it('match the enum in content/schema/level.schema.json', () => {
        const file = fileURLToPath(new URL('../../content/schema/level.schema.json', import.meta.url));
        const schema = JSON.parse(readFileSync(file, 'utf8')) as { properties: { icon: { enum: string[] } } };
        expect(schema.properties.icon.enum).toEqual([...LEVEL_ICONS]);
    });
});

describe('cat photos', () => {
    const catDir = fileURLToPath(new URL(`../../${CAT_IMAGE_DIR}/`, import.meta.url));
    const fix = 'run `npm run photos -- download` and commit public/cats/';
    const fileOf = (id: string) => `${id}.jpg`;
    const readPhoto = (id: string): Buffer | null => {
        const path = join(catDir, fileOf(id));
        return existsSync(path) ? readFileSync(path) : null;
    };

    it('pins a distinct photo to every concept', () => {
        for (const c of CONCEPTS) expect(c.photo?.id, c.id).toMatch(/^[A-Za-z0-9_-]+$/);
        const keys = CONCEPTS.map((c) => `${c.photo?.source}:${c.photo?.id}`);
        expect(new Set(keys).size).toBe(keys.length);
    });

    it('commits a JPEG for every concept at its imageUrl', () => {
        for (const c of CONCEPTS) {
            expect(c.imageUrl, c.id).toBe(`/cats/${fileOf(c.id)}`);
            const bytes = readPhoto(c.id);
            expect(bytes, `${c.id}: ${CAT_IMAGE_DIR}/${fileOf(c.id)} is missing; ${fix}`).not.toBeNull();
            expect([...(bytes?.subarray(0, 3) ?? [])], `${c.id}: not a JPEG; ${fix}`).toEqual([0xff, 0xd8, 0xff]);
        }
    });

    it(`keeps each photo within ${MAX_IMAGE_BYTES} bytes and their average within ${MAX_AVERAGE_IMAGE_BYTES}`, () => {
        let total = 0;
        for (const c of CONCEPTS) {
            const size = readPhoto(c.id)?.byteLength ?? 0;
            const hint = `${c.id}: ${size} bytes is over budget; run \`npm run photos -- download --force --only <slug>\``;
            expect(size, hint).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
            total += size;
        }
        expect(total / CONCEPTS.length, 'average photo size in public/cats/').toBeLessThanOrEqual(
            MAX_AVERAGE_IMAGE_BYTES,
        );
    });

    it(`has no files besides concept photos and ${SOURCES_FILE}`, () => {
        const expected = new Set([...CONCEPTS.map((c) => fileOf(c.id)), SOURCES_FILE]);
        const orphans = readdirSync(catDir).filter((name) => !expected.has(name));
        expect(orphans, `orphan files in ${CAT_IMAGE_DIR}/ (no concept uses them); delete them`).toEqual([]);
    });

    it(`records every photo's TheCatAPI id in ${SOURCES_FILE}`, () => {
        const path = join(catDir, SOURCES_FILE);
        const manifest = parseManifest(existsSync(path) ? readFileSync(path, 'utf8') : null);
        expect(Object.keys(manifest).sort(), `${SOURCES_FILE} entries; ${fix}`).toEqual(
            CONCEPTS.map((c) => c.id).sort(),
        );
        for (const c of CONCEPTS) {
            expect(manifest[c.id], `${c.id}: photo was re-curated or never downloaded; ${fix}`).toBe(c.photo?.id);
        }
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
    it.each(NON_LATIN)('has no Latin letters in %s phrases but abbreviations, and none in readings', (lang) => {
        for (const [id, phrase] of phrases(lang)) {
            for (const text of [...writtenStrings(phrase).map(withoutAbbreviations), ...readingStrings(phrase)]) {
                expect(text, `${id} (${lang})`).not.toMatch(LATIN);
            }
        }
    });

    it.each([
        ['RPGゲーム', true],
        ['Tシャツ', true],
        ['neko', false],
        ['Neko', false],
        ['NEKO', false],
    ])('treats %s as native writing: %s', (text, native) => {
        expect(LATIN.test(withoutAbbreviations(text))).toBe(!native);
    });

    it.each(NON_LATIN)('has no Latin letters in %s level and section titles', (lang) => {
        for (const { id, title } of [...LEVELS, ...SECTIONS]) {
            expect(title[lang] ?? '', id).not.toMatch(LATIN);
        }
    });

    it('only uses reading aids for Japanese', () => {
        for (const lang of ['en', 'es', 'vi', 'ko'] as const) {
            for (const [id, phrase] of phrases(lang)) {
                expect(phrase.readingText ?? null, `${id} (${lang})`).toBeNull();
                expect(phrase.readingDistractors ?? [], `${id} (${lang})`).toEqual([]);
                expect(phrase.segments, `${id} (${lang})`).toBeUndefined();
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

    it('gives each phrase with a reading aid three distinct kana distractors that differ from the answer', () => {
        for (const [id, phrase] of phrases('ja').filter(([, p]) => readingAid(p) !== null)) {
            const distractors = phrase.readingDistractors ?? [];
            expect(distractors, id).toHaveLength(3);
            expect(new Set(distractors).size, id).toBe(3);
            expect(distractors, id).not.toContain(phrase.readingText);
            for (const d of distractors) expect(d, id).toMatch(KANA_ONLY);
        }
    });

    it('gives no distractors to phrases without a reading aid, where they are never shown', () => {
        for (const [id, phrase] of phrases('ja').filter(([, p]) => readingAid(p) === null)) {
            expect(phrase.readingDistractors ?? [], id).toEqual([]);
        }
    });

    it('splits every phrase with a reading aid into segments with kana-only readings, and no other phrase', () => {
        for (const [id, phrase] of phrases('ja')) {
            if (readingAid(phrase) === null) {
                expect(phrase.segments, id).toBeUndefined();
                continue;
            }
            expect(phrase.segments, `${id}: add "segments" (see content/schema/translation.schema.json)`).toBeDefined();
            const readings = (phrase.segments ?? []).flatMap((s) => (s.reading === undefined ? [] : [s.reading]));
            expect(readings.length, id).toBeGreaterThan(0);
            for (const reading of readings) expect(reading, id).toMatch(KANA_ONLY);
        }
    });

    it('has kanji phrases to drive the Reading Recognition quiz', () => {
        expect(phrases('ja').filter(([, phrase]) => readingAid(phrase) !== null).length).toBeGreaterThan(0);
    });
});

describe('Japanese tiles', () => {
    const tiles = phrases('ja').flatMap(([id, phrase]) => (phrase.tiles ?? []).map((tile) => ({ id, tile })));

    it('has phrases to drive the Phrase Builder', () => {
        expect(tiles.length).toBeGreaterThan(0);
    });

    it('keeps punctuation at the end of a tile, never at its start or alone', () => {
        for (const { id, tile } of tiles) expect(tile, id).toMatch(/^[^、。！？・\s]/);
    });

    it('never cuts an ending off its verb', () => {
        const endings = ['ます', 'ました', 'ません', 'ない', 'たい', 'て'];
        for (const { id, tile } of tiles) expect(endings, id).not.toContain(tile);
    });
});
