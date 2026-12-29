/**
 * Loads and validates the syllabus in `content/`. English is the required
 * baseline; every other language is a layer of translation files:
 *
 *   content/levels.json                          level ids, in path order
 *   content/levels/<level-id>.json               English master: title + concepts
 *                                                ({ slug, text, photo }) in teaching order
 *   content/translations/<lang>/<level-id>.json  one language's title + phrases for one level
 *   content/schema/*.json                        JSON Schemas (editor autocomplete only)
 *
 * A level's number is its position in levels.json and its size is however many
 * concepts its English file lists. A concept is available in a language when
 * that language's file for the concept's level has a phrase for its slug, so
 * partial translations simply show fewer cards. Slugs are unique across levels,
 * since a card's id (and its saved progress) comes from the slug alone.
 *
 * Two mistakes that would silently weaken quizzes are rejected too: two concepts
 * with the same text in one language (a quiz drops the duplicate option), and
 * reading distractors on a phrase with no reading aid (they are never shown).
 *
 * A phrase's optional `segments` place its reading over each kanji; they must
 * join to exactly its text and its readingText.
 *
 * Invalid content throws a `ContentError` naming the file, so `next build` and
 * the tests fail fast instead of shipping a broken path.
 *
 * Runtime imports are limited to `node:` modules so the catapi scripts can load
 * this file with plain Node. Server-only: never import it from a client component.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { CatPhoto, ConceptCard, LanguageCode, LevelInfo, LocalizedPhrase, PhraseSegment } from '@/types/card';

export const CONTENT_DIR = join(process.cwd(), 'content');
export const LEVELS_FILE = 'levels.json';
export const LEVELS_DIR = 'levels';
export const TRANSLATIONS_DIR = 'translations';

/** Languages that come from translation files (English lives in the level files). */
const TRANSLATED: readonly LanguageCode[] = ['ja', 'es', 'ko', 'vi'];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PHOTO_ID = /^[A-Za-z0-9_-]+$/;
const KANJI = /\p{Script=Han}/u; // Includes 々
const HIRAGANA = /\p{Script=Hiragana}/u;
const PUNCTUATION = /\p{P}/u; // Not ー, 々 or ヶ, which are letters

export class ContentError extends Error {
    constructor(where: string, message: string) {
        super(`${where}: ${message}`);
        this.name = 'ContentError';
    }
}

export interface Content {
    levels: LevelInfo[];
    concepts: ConceptCard[];
}

/** Raw parsed files, as `loadContent` reads them. */
export interface ContentFiles {
    /** content/levels.json */
    levels: unknown;
    /** content/levels/<level-id>.json, keyed by level id */
    levelFiles: Readonly<Record<string, unknown>>;
    /** content/translations/<folder>/<file>.json, keyed by folder then file name (without .json) */
    translationFiles: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

export const conceptIdFor = (slug: string) => `${slug}-cat-01`;
/** Paths relative to content/, for messages: "levels/greetings.json", "translations/ja/greetings.json". */
export const levelPath = (levelId: string) => `${LEVELS_DIR}/${levelId}.json`;
export const translationPath = (lang: string, levelId: string) => `${TRANSLATIONS_DIR}/${lang}/${levelId}.json`;
export const levelFileFor = (levelId: string, dir = CONTENT_DIR) => join(dir, LEVELS_DIR, `${levelId}.json`);

// ---------------------------------------------------------------------------
// Field validators
// ---------------------------------------------------------------------------

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

function object(value: unknown, where: string, allowed: readonly string[]): JsonObject {
    if (!isObject(value)) throw new ContentError(where, 'expected an object');
    const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
    if (unknown.length > 0) {
        throw new ContentError(where, `unknown field(s) ${unknown.join(', ')} (allowed: ${allowed.join(', ')})`);
    }
    return value;
}

function text(value: unknown, where: string): string {
    if (typeof value !== 'string' || value.trim() === '') throw new ContentError(where, 'expected a non-empty string');
    return value;
}

function matching(value: unknown, pattern: RegExp, where: string, hint: string): string {
    const result = text(value, where);
    if (!pattern.test(result)) throw new ContentError(where, `"${result}" is not ${hint}`);
    return result;
}

function nonEmptyArray(value: unknown, where: string, hint: string): unknown[] {
    if (!Array.isArray(value) || value.length === 0)
        throw new ContentError(where, `expected a non-empty array of ${hint}`);
    return value;
}

function segment(value: unknown, where: string): PhraseSegment {
    const raw = object(value, where, ['text', 'reading']);
    const result: PhraseSegment = { text: text(raw.text, `${where}.text`) };
    if (raw.reading === undefined) {
        if (KANJI.test(result.text)) {
            throw new ContentError(where, `"${result.text}" contains kanji and needs a reading`);
        }
        return result;
    }
    result.reading = text(raw.reading, `${where}.reading`);
    if (!KANJI.test(result.text)) {
        throw new ContentError(
            `${where}.reading`,
            `"${result.text}" has no kanji; remove the reading, or join it to the neighbouring kanji segment (e.g. 一ヶ)`,
        );
    }
    if (HIRAGANA.test(result.text)) {
        throw new ContentError(
            `${where}.reading`,
            `"${result.text}" mixes kanji and hiragana; put the hiragana in its own segment without a reading`,
        );
    }
    if (PUNCTUATION.test(result.text)) {
        throw new ContentError(
            `${where}.reading`,
            `"${result.text}" contains punctuation; put it in its own segment without a reading`,
        );
    }
    return result;
}

/** Segments of `whole`, each checked on its own first so the most specific message wins. */
function phraseSegments(value: unknown, whole: LocalizedPhrase, hasReadingAid: boolean, where: string) {
    const segments = nonEmptyArray(value, where, 'segments').map((s, i) => segment(s, `${where}[${i}]`));
    if (!hasReadingAid) throw new ContentError(where, 'need a readingText that differs from text; remove them');
    const texts = segments.map((s) => s.text).join('');
    if (texts !== whole.text) {
        throw new ContentError(where, `texts join to "${texts}", expected "${whole.text}" (text)`);
    }
    const readings = segments.map((s) => s.reading ?? s.text).join('');
    if (readings !== whole.readingText) {
        throw new ContentError(where, `readings join to "${readings}", expected "${whole.readingText}" (readingText)`);
    }
    return segments;
}

function phrase(value: unknown, where: string): LocalizedPhrase {
    const raw = object(value, where, ['text', 'readingText', 'readingDistractors', 'segments']);
    const result: LocalizedPhrase = { text: text(raw.text, `${where}.text`) };
    if (raw.readingText !== undefined && raw.readingText !== null) {
        result.readingText = text(raw.readingText, `${where}.readingText`);
    }
    if (raw.readingDistractors !== undefined) {
        if (!Array.isArray(raw.readingDistractors)) {
            throw new ContentError(`${where}.readingDistractors`, 'expected an array of strings');
        }
        result.readingDistractors = raw.readingDistractors.map((d, i) => text(d, `${where}.readingDistractors[${i}]`));
    }
    // The same condition as `readingAid` in src/lib/pair.ts, which can't be imported here.
    const hasReadingAid = result.readingText !== undefined && result.readingText !== result.text;
    if (result.readingDistractors?.length && !hasReadingAid) {
        throw new ContentError(
            `${where}.readingDistractors`,
            'never shown without a readingText that differs from text; remove them',
        );
    }
    if (raw.segments !== undefined) {
        result.segments = phraseSegments(raw.segments, result, hasReadingAid, `${where}.segments`);
    }
    return result;
}

function photo(value: unknown, where: string): CatPhoto | null {
    if (value === undefined || value === null) return null;
    const source = isObject(value) ? value.source : undefined;
    const note = (raw: JsonObject) => (raw.note === undefined ? {} : { note: text(raw.note, `${where}.note`) });

    if (source === 'thecatapi') {
        const raw = object(value, where, ['source', 'id', 'note']);
        return { source, id: matching(raw.id, PHOTO_ID, `${where}.id`, 'a photo id'), ...note(raw) };
    }
    throw new ContentError(`${where}.source`, 'expected "thecatapi"');
}

// ---------------------------------------------------------------------------
// Pure assembly
// ---------------------------------------------------------------------------

/** One level's English master file, validated. */
interface BaseLevel {
    id: string;
    title: string;
    concepts: { slug: string; text: string; photo: CatPhoto | null }[];
}

function parseLevelOrder(json: unknown): string[] {
    const root = object(json, LEVELS_FILE, ['$schema', 'levels']);
    const ids = nonEmptyArray(root.levels, `${LEVELS_FILE} levels`, 'level ids');
    const seen = new Set<string>();
    return ids.map((value, i) => {
        const id = matching(value, SLUG, `${LEVELS_FILE} levels[${i}]`, 'a kebab-case level id');
        if (seen.has(id)) throw new ContentError(`${LEVELS_FILE} levels[${i}]`, `duplicate level id "${id}"`);
        seen.add(id);
        return id;
    });
}

function parseBaseLevel(id: string, json: unknown, levelOfSlug: Map<string, string>): BaseLevel {
    const file = levelPath(id);
    const raw = object(json, file, ['$schema', 'title', 'concepts']);
    const concepts = nonEmptyArray(raw.concepts, `${file} concepts`, 'concepts').map((entry, i) => {
        const where = `${file} concepts[${i}]`;
        const concept = object(entry, where, ['slug', 'text', 'photo']);
        const slug = matching(concept.slug, SLUG, `${where}.slug`, 'a kebab-case slug');
        const earlier = levelOfSlug.get(slug);
        if (earlier) throw new ContentError(`${where}.slug`, `"${slug}" is already in ${levelPath(earlier)}`);
        levelOfSlug.set(slug, id);
        return { slug, text: text(concept.text, `${where}.text`), photo: photo(concept.photo, `${where}.photo`) };
    });
    return { id, title: text(raw.title, `${file} title`), concepts };
}

/** Validate every content file and assemble the cards in path order. */
export function buildContent({ levels: levelsJson, levelFiles, translationFiles }: ContentFiles): Content {
    const order = parseLevelOrder(levelsJson);
    const stray = Object.keys(levelFiles).filter((id) => !order.includes(id));
    if (stray.length > 0) throw new ContentError(levelPath(stray[0]), `level "${stray[0]}" is not in ${LEVELS_FILE}`);

    const levelOfSlug = new Map<string, string>();
    const base = order.map((id, i) => {
        if (!(id in levelFiles))
            throw new ContentError(`${LEVELS_FILE} levels[${i}]`, `"${id}" has no ${levelPath(id)}`);
        return parseBaseLevel(id, levelFiles[id], levelOfSlug);
    });

    // Translations: titles[levelId][lang] and phrases[slug][lang].
    const titles = new Map<string, Partial<Record<LanguageCode, string>>>();
    const phrases = new Map<string, Partial<Record<LanguageCode, LocalizedPhrase>>>();
    for (const [folder, files] of Object.entries(translationFiles)) {
        const lang = TRANSLATED.find((code) => code === folder);
        if (!lang) {
            const hint =
                folder === 'en' ? 'English lives in levels/<level-id>.json' : `expected ${TRANSLATED.join(', ')}`;
            throw new ContentError(`${TRANSLATIONS_DIR}/${folder}/`, `not a translation language (${hint})`);
        }
        for (const [levelId, json] of Object.entries(files)) {
            const file = translationPath(lang, levelId);
            if (!order.includes(levelId)) throw new ContentError(file, `no level "${levelId}" in ${LEVELS_FILE}`);
            const raw = object(json, file, ['$schema', 'title', 'phrases']);
            if (raw.title !== undefined) {
                titles.set(levelId, { ...titles.get(levelId), [lang]: text(raw.title, `${file} title`) });
            }
            if (!isObject(raw.phrases)) throw new ContentError(`${file} phrases`, 'expected an object keyed by slug');
            for (const [slug, value] of Object.entries(raw.phrases)) {
                const where = `${file} phrases.${slug}`;
                const home = levelOfSlug.get(slug);
                if (!home) throw new ContentError(where, `no concept "${slug}" in any level`);
                if (home !== levelId) {
                    throw new ContentError(
                        where,
                        `"${slug}" is in level "${home}"; move it to ${translationPath(lang, home)}`,
                    );
                }
                phrases.set(slug, { ...phrases.get(slug), [lang]: phrase(value, where) });
            }
        }
    }

    // Where each text was first used, per language. A quiz drops options with the same text, across levels too.
    const usedTexts = new Map<string, string>();
    const claimText = (lang: LanguageCode, value: string, where: string) => {
        const key = `${lang}:${value.trim().normalize('NFC')}`;
        const earlier = usedTexts.get(key);
        if (earlier) throw new ContentError(where, `text "${value}" is already used by ${earlier}`);
        usedTexts.set(key, where);
    };

    const levels: LevelInfo[] = [];
    const concepts: ConceptCard[] = [];
    base.forEach((entry, index) => {
        const level = index + 1;
        const translated = titles.get(entry.id) ?? {};
        const title: Partial<Record<LanguageCode, string>> = { en: entry.title };
        for (const lang of TRANSLATED) if (translated[lang]) title[lang] = translated[lang];

        const conceptIds = entry.concepts.map(({ slug, text: en, photo: picked }, i) => {
            const id = conceptIdFor(slug);
            const others = phrases.get(slug) ?? {};
            const translations: ConceptCard['translations'] = { en: { text: en } };
            claimText('en', en, `${levelPath(entry.id)} concepts[${i}] (${slug})`);
            for (const lang of TRANSLATED) {
                const localized = others[lang];
                if (!localized) continue;
                claimText(lang, localized.text, `${translationPath(lang, entry.id)} phrases.${slug}`);
                translations[lang] = localized;
            }
            concepts.push({
                id,
                level,
                levelId: entry.id,
                levelTitle: title,
                imageUrl: `/cats/${id}.jpg`,
                photo: picked,
                translations,
            });
            return id;
        });
        levels.push({ id: entry.id, level, title, conceptIds });
    });
    return { levels, concepts };
}

// ---------------------------------------------------------------------------
// File system
// ---------------------------------------------------------------------------

function readJson(file: string, label: string): unknown {
    try {
        return JSON.parse(readFileSync(file, 'utf8').trimStart()) as unknown;
    } catch (error) {
        throw new ContentError(label, error instanceof Error ? error.message : String(error));
    }
}

/** Every `<name>.json` in `dir`, parsed and keyed by name. */
function readJsonFolder(dir: string, label: string): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const file of readdirSync(dir).sort()) {
        if (!file.endsWith('.json')) continue;
        const name = file.slice(0, -'.json'.length);
        if (!SLUG.test(name)) throw new ContentError(`${label}/${file}`, 'file name must be kebab-case');
        result[name] = readJson(join(dir, file), `${label}/${file}`);
    }
    return result;
}

/** Read and validate `content/` (or `dir`). */
export function loadContent(dir = CONTENT_DIR): Content {
    const translationsDir = join(dir, TRANSLATIONS_DIR);
    const translationFiles: Record<string, Record<string, unknown>> = {};
    if (existsSync(translationsDir)) {
        for (const entry of readdirSync(translationsDir, { withFileTypes: true })) {
            if (entry.isFile() && entry.name.endsWith('.json')) {
                throw new ContentError(`${TRANSLATIONS_DIR}/${entry.name}`, 'must be in a language folder, e.g. ja/');
            }
            if (!entry.isDirectory()) continue;
            const label = `${TRANSLATIONS_DIR}/${entry.name}`;
            translationFiles[entry.name] = readJsonFolder(join(translationsDir, entry.name), label);
        }
    }
    return buildContent({
        levels: readJson(join(dir, LEVELS_FILE), LEVELS_FILE),
        levelFiles: readJsonFolder(join(dir, LEVELS_DIR), LEVELS_DIR),
        translationFiles,
    });
}
