/**
 * Language-pair helpers: pure functions that turn the concept-centric seed data
 * into the cards, levels and storage keys of one "I speak -> I'm learning" pair.
 */
import type { ConceptCard, LanguageCode, LocalizedPhrase, PairKey, PhraseSegment } from '@/types/card';

export interface LanguagePair {
    source: LanguageCode; // "I speak"
    target: LanguageCode; // "I'm learning"
}

export function toPairKey(pair: LanguagePair): PairKey {
    return `${pair.source}->${pair.target}`;
}

/** Storage key for one concept's progress within one pair, e.g. "en->ja:hungry-cat-01". */
export function toProgressKey(pairKey: PairKey, cardId: string): string {
    return `${pairKey}:${cardId}`;
}

export function swapPair(pair: LanguagePair): LanguagePair {
    return { source: pair.target, target: pair.source };
}

/** Pick a new "I speak" language; choosing the current target swaps the pair instead. */
export function withSource(pair: LanguagePair, source: LanguageCode): LanguagePair {
    return source === pair.target ? swapPair(pair) : { source, target: pair.target };
}

/** Pick a new "I'm learning" language; choosing the current source swaps the pair instead. */
export function withTarget(pair: LanguagePair, target: LanguageCode): LanguagePair {
    return target === pair.source ? swapPair(pair) : { source: pair.source, target };
}

/** Value for `lang`, falling back to English, or null when neither exists. */
export function localize(values: Partial<Record<LanguageCode, string>>, lang: LanguageCode): string | null {
    return values[lang] ?? values.en ?? null;
}

/** The phrase's reading aid, only when it adds information (kana-only words return null). */
export function readingAid(phrase: LocalizedPhrase): string | null {
    const reading = phrase.readingText;
    return reading && reading !== phrase.text ? reading : null;
}

/** The phrase split into segments with per-kanji readings, or null when it has no reading aid or no segments. */
export function readingSegments(phrase: LocalizedPhrase): readonly PhraseSegment[] | null {
    return readingAid(phrase) !== null && phrase.segments?.length ? phrase.segments : null;
}

/** A concept resolved for one pair: everything the Learn and Quiz screens need. */
export interface PairCard {
    id: string;
    level: number;
    imageUrl: string;
    sourceLang: LanguageCode;
    targetLang: LanguageCode;
    source: LocalizedPhrase;
    target: LocalizedPhrase;
}

export function resolvePairCard(concept: ConceptCard, pair: LanguagePair): PairCard | null {
    if (pair.source === pair.target) return null;
    const source = concept.translations[pair.source];
    const target = concept.translations[pair.target];
    if (!source || !target) return null;
    return {
        id: concept.id,
        level: concept.level,
        imageUrl: concept.imageUrl,
        sourceLang: pair.source,
        targetLang: pair.target,
        source,
        target,
    };
}

export function hasPairCards(concepts: readonly ConceptCard[], pair: LanguagePair): boolean {
    return concepts.some((concept) => resolvePairCard(concept, pair) !== null);
}

export interface PairLevel {
    id: string; // Level id from content/levels.json, e.g. "cafe"
    level: number;
    title: string;
    cards: PairCard[];
}

/** A syllabus level that has no translations for the active pair yet. */
export interface UpcomingLevel {
    id: string;
    level: number;
    title: string;
}

export interface PairSyllabus {
    pair: LanguagePair;
    pairKey: PairKey;
    /** Every playable card for the pair, in path order. */
    cards: PairCard[];
    levels: PairLevel[];
    upcoming: UpcomingLevel[];
}

/** Filter the shared syllabus down to concepts translated into both languages of `pair`. */
export function buildPairSyllabus(concepts: readonly ConceptCard[], pair: LanguagePair): PairSyllabus {
    const byLevel = new Map<number, PairLevel>();
    for (const concept of concepts) {
        let entry = byLevel.get(concept.level);
        if (!entry) {
            const title = localize(concept.levelTitle, pair.source) ?? `Level ${concept.level}`;
            entry = { id: concept.levelId, level: concept.level, title, cards: [] };
            byLevel.set(concept.level, entry);
        }
        const card = resolvePairCard(concept, pair);
        if (card) entry.cards.push(card);
    }

    const ordered = [...byLevel.values()].sort((a, b) => a.level - b.level);
    const levels = ordered.filter((l) => l.cards.length > 0);
    const upcoming = ordered.filter((l) => l.cards.length === 0).map(({ id, level, title }) => ({ id, level, title }));

    return { pair, pairKey: toPairKey(pair), cards: levels.flatMap((l) => l.cards), levels, upcoming };
}
