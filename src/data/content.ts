import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type {
    CatPhoto,
    ConceptCard,
    LanguageCode,
    LevelInfo,
    LocalizedPhrase,
    PhraseSegment,
    SectionInfo,
} from '@/types/card';

import { LEVEL_ICONS, type LevelIcon } from './levelIcons.ts';

export const CONTENT_DIR = join(process.cwd(), 'content');
export const LEVELS_FILE = 'levels.json';
export const LEVELS_DIR = 'levels';
export const TRANSLATIONS_DIR = 'translations';
const SECTION_TITLES = 'sections';

const TRANSLATED: readonly LanguageCode[] = ['ja', 'es', 'ko', 'vi'];
const LANGUAGES: readonly LanguageCode[] = ['en', ...TRANSLATED];
const EXAM_LABEL = /^≈ \S/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PHOTO_ID = /^[A-Za-z0-9_-]+$/;
const KANJI = /\p{Script=Han}/u; // Includes 々
const LATIN_CAPITAL = /[A-Z]/;
const HIRAGANA = /\p{Script=Hiragana}/u;
const PUNCTUATION = /\p{P}/u; // Not ー, 々 or ヶ, which are letters

export class ContentError extends Error {
    constructor(where: string, message: string) {
        super(`${where}: ${message}`);
        this.name = 'ContentError';
    }
}

export interface Content {
    sections: SectionInfo[];
    levels: LevelInfo[];
    concepts: ConceptCard[];
}

export interface ContentFiles {
    levels: unknown;
    levelFiles: Readonly<Record<string, unknown>>;
    translationFiles: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

export const conceptIdFor = (slug: string) => `${slug}-cat-01`;
export const levelPath = (levelId: string) => `${LEVELS_DIR}/${levelId}.json`;
export const translationPath = (lang: string, levelId: string) => `${TRANSLATIONS_DIR}/${lang}/${levelId}.json`;
export const levelFileFor = (levelId: string, dir = CONTENT_DIR) => join(dir, LEVELS_DIR, `${levelId}.json`);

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
        if (LATIN_CAPITAL.test(result.text)) {
            throw new ContentError(where, `"${result.text}" contains Latin letters and needs a reading`);
        }
        return result;
    }
    result.reading = text(raw.reading, `${where}.reading`);
    if (!KANJI.test(result.text) && !LATIN_CAPITAL.test(result.text)) {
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

function phraseTileList(value: unknown, whole: LocalizedPhrase, lang: LanguageCode, where: string) {
    if (lang !== 'ja') throw new ContentError(where, 'only Japanese takes tiles (others split on spaces); remove them');
    const tiles = nonEmptyArray(value, where, 'tiles').map((t, i) => text(t, `${where}[${i}]`));
    if (tiles.length < 2) throw new ContentError(where, 'needs at least 2 tiles; remove them');
    const joined = tiles.join('');
    if (joined !== whole.text) {
        throw new ContentError(where, `tiles join to "${joined}", expected "${whole.text}" (text)`);
    }
    return tiles;
}

function phrase(value: unknown, lang: LanguageCode, where: string): LocalizedPhrase {
    const raw = object(value, where, ['text', 'readingText', 'readingDistractors', 'segments', 'tiles']);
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
    if (raw.tiles !== undefined) result.tiles = phraseTileList(raw.tiles, result, lang, `${where}.tiles`);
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
    if (source === 'unsplash') {
        const raw = object(value, where, ['source', 'id', 'by', 'note']);
        return {
            source,
            id: matching(raw.id, PHOTO_ID, `${where}.id`, 'a photo id'),
            by: text(raw.by, `${where}.by`),
            ...note(raw),
        };
    }
    throw new ContentError(`${where}.source`, 'expected "thecatapi" or "unsplash"');
}

interface BaseSection {
    id: string;
    title: string;
    examLabels: SectionInfo['examLabels'];
    levelIds: string[];
}

interface BaseLevel {
    id: string;
    title: string;
    icon: LevelIcon;
    concepts: { slug: string; text: string; photo: CatPhoto | null }[];
}

function parseExamLabels(value: unknown, where: string): SectionInfo['examLabels'] {
    if (value === undefined) return {};
    const labels: SectionInfo['examLabels'] = {};
    for (const [lang, label] of Object.entries(object(value, where, LANGUAGES))) {
        labels[lang as LanguageCode] = matching(
            label,
            EXAM_LABEL,
            `${where}.${lang}`,
            'an approximate label; start it with "≈ ", e.g. "≈ JLPT N5"',
        );
    }
    return labels;
}

function parseSections(json: unknown): BaseSection[] {
    const root = object(json, LEVELS_FILE, ['$schema', 'sections']);
    const sectionIds = new Set<string>();
    const sectionOfLevel = new Map<string, string>();
    return nonEmptyArray(root.sections, `${LEVELS_FILE} sections`, 'sections').map((value, i) => {
        const where = `${LEVELS_FILE} sections[${i}]`;
        const raw = object(value, where, ['id', 'title', 'examLabels', 'levels']);
        const id = matching(raw.id, SLUG, `${where}.id`, 'a kebab-case section id');
        if (sectionIds.has(id)) throw new ContentError(`${where}.id`, `duplicate section id "${id}"; rename one`);
        sectionIds.add(id);

        const levelIds = nonEmptyArray(raw.levels, `${where}.levels`, 'level ids').map((entry, j) => {
            const at = `${where}.levels[${j}]`;
            const levelId = matching(entry, SLUG, at, 'a kebab-case level id');
            if (levelId === SECTION_TITLES) {
                throw new ContentError(
                    at,
                    `"${levelId}" can't be a level id (${translationPath('<lang>', levelId)} holds section titles); rename it`,
                );
            }
            const earlier = sectionOfLevel.get(levelId);
            if (earlier) {
                throw new ContentError(
                    at,
                    `duplicate level id "${levelId}", already in section "${earlier}"; remove one`,
                );
            }
            sectionOfLevel.set(levelId, id);
            return levelId;
        });
        return {
            id,
            title: text(raw.title, `${where}.title`),
            examLabels: parseExamLabels(raw.examLabels, `${where}.examLabels`),
            levelIds,
        };
    });
}

function levelIcon(value: unknown, where: string): LevelIcon {
    const known = LEVEL_ICONS.join(', ');
    if (value === undefined) throw new ContentError(where, `missing; add one of ${known}`);
    const name = text(value, where);
    const icon = LEVEL_ICONS.find((candidate) => candidate === name);
    if (!icon) {
        throw new ContentError(where, `no icon "${name}"; use one of ${known}, or add it to src/data/levelIcons.ts`);
    }
    return icon;
}

function parseSectionTitles(
    lang: LanguageCode,
    json: unknown,
    sections: readonly BaseSection[],
    titles: Map<string, SectionInfo['title']>,
) {
    const file = translationPath(lang, SECTION_TITLES);
    const raw = object(json, file, ['$schema', 'titles']);
    if (!isObject(raw.titles)) throw new ContentError(`${file} titles`, 'expected an object keyed by section id');
    for (const [id, value] of Object.entries(raw.titles)) {
        const where = `${file} titles.${id}`;
        if (!sections.some((section) => section.id === id)) {
            const known = sections.map((section) => section.id).join(', ');
            throw new ContentError(where, `no section "${id}" in ${LEVELS_FILE} (sections: ${known})`);
        }
        titles.set(id, { ...titles.get(id), [lang]: text(value, where) });
    }
}

function mergeTitles(en: string, translated: Partial<Record<LanguageCode, string>> = {}) {
    const title: Partial<Record<LanguageCode, string>> = { en };
    for (const lang of TRANSLATED) if (translated[lang]) title[lang] = translated[lang];
    return title;
}

function parseBaseLevel(id: string, json: unknown, levelOfSlug: Map<string, string>): BaseLevel {
    const file = levelPath(id);
    const raw = object(json, file, ['$schema', 'title', 'icon', 'concepts']);
    const concepts = nonEmptyArray(raw.concepts, `${file} concepts`, 'concepts').map((entry, i) => {
        const where = `${file} concepts[${i}]`;
        const concept = object(entry, where, ['slug', 'text', 'photo']);
        const slug = matching(concept.slug, SLUG, `${where}.slug`, 'a kebab-case slug');
        const earlier = levelOfSlug.get(slug);
        if (earlier) throw new ContentError(`${where}.slug`, `"${slug}" is already in ${levelPath(earlier)}`);
        levelOfSlug.set(slug, id);
        return { slug, text: text(concept.text, `${where}.text`), photo: photo(concept.photo, `${where}.photo`) };
    });
    return { id, title: text(raw.title, `${file} title`), icon: levelIcon(raw.icon, `${file} icon`), concepts };
}

export function buildContent({ levels: levelsJson, levelFiles, translationFiles }: ContentFiles): Content {
    const baseSections = parseSections(levelsJson);
    const order = baseSections.flatMap((section) => section.levelIds);
    const stray = Object.keys(levelFiles).filter((id) => !order.includes(id));
    if (stray.length > 0) {
        throw new ContentError(
            levelPath(stray[0]),
            `level "${stray[0]}" is not in ${LEVELS_FILE}; add it to a section's levels`,
        );
    }

    const levelOfSlug = new Map<string, string>();
    const base = order.map((id, i) => {
        if (!(id in levelFiles))
            throw new ContentError(`${LEVELS_FILE} sections`, `level "${id}" has no ${levelPath(id)}`);
        return { ...parseBaseLevel(id, levelFiles[id], levelOfSlug), level: i + 1 };
    });

    const sectionTitles = new Map<string, SectionInfo['title']>();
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
            if (levelId === SECTION_TITLES) {
                parseSectionTitles(lang, json, baseSections, sectionTitles);
                continue;
            }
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
                phrases.set(slug, { ...phrases.get(slug), [lang]: phrase(value, lang, where) });
            }
        }
    }

    const usedTexts = new Map<string, string>();
    const claimText = (lang: LanguageCode, value: string, where: string) => {
        const key = `${lang}:${value.trim().normalize('NFC')}`;
        const earlier = usedTexts.get(key);
        if (earlier) throw new ContentError(where, `text "${value}" is already used by ${earlier}`);
        usedTexts.set(key, where);
    };

    const levels: LevelInfo[] = [];
    const concepts: ConceptCard[] = [];
    base.forEach((entry) => {
        const { level } = entry;
        const title = mergeTitles(entry.title, titles.get(entry.id));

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
        levels.push({ id: entry.id, level, title, icon: entry.icon, conceptIds });
    });

    const sections = baseSections.map(({ id, title, examLabels, levelIds }): SectionInfo => ({
        id,
        title: mergeTitles(title, sectionTitles.get(id)),
        examLabels,
        levels: base
            .filter((level) => levelIds.includes(level.id))
            .map((level) => ({ id: level.id, icon: level.icon })),
    }));
    return { sections, levels, concepts };
}

function readJson(file: string, label: string): unknown {
    try {
        return JSON.parse(readFileSync(file, 'utf8').trimStart()) as unknown;
    } catch (error) {
        throw new ContentError(label, error instanceof Error ? error.message : String(error));
    }
}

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
