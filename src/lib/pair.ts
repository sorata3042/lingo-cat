import type { CatPhoto, ConceptCard, LanguageCode, LocalizedPhrase, PairKey, PhraseSegment } from '@/types/card';

export interface LanguagePair {
    source: LanguageCode;
    target: LanguageCode;
}

export function toPairKey(pair: LanguagePair): PairKey {
    return `${pair.source}->${pair.target}`;
}

export function toProgressKey(pairKey: PairKey, cardId: string): string {
    return `${pairKey}:${cardId}`;
}

export function swapPair(pair: LanguagePair): LanguagePair {
    return { source: pair.target, target: pair.source };
}

export function withSource(pair: LanguagePair, source: LanguageCode): LanguagePair {
    return source === pair.target ? swapPair(pair) : { source, target: pair.target };
}

export function withTarget(pair: LanguagePair, target: LanguageCode): LanguagePair {
    return target === pair.source ? swapPair(pair) : { source: pair.source, target };
}

export function localize(values: Partial<Record<LanguageCode, string>>, lang: LanguageCode): string | null {
    return values[lang] ?? values.en ?? null;
}

export function readingAid(phrase: LocalizedPhrase): string | null {
    const reading = phrase.readingText;
    return reading && reading !== phrase.text ? reading : null;
}

export function readingSegments(phrase: LocalizedPhrase): readonly PhraseSegment[] | null {
    return readingAid(phrase) !== null && phrase.segments?.length ? phrase.segments : null;
}

export interface PairCard {
    id: string;
    level: number;
    imageUrl: string;
    photo?: CatPhoto | null;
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
        photo: concept.photo,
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
    id: string;
    level: number;
    title: string;
    cards: PairCard[];
}

export interface UpcomingLevel {
    id: string;
    level: number;
    title: string;
}

export interface PairSyllabus {
    pair: LanguagePair;
    pairKey: PairKey;
    cards: PairCard[];
    levels: PairLevel[];
    upcoming: UpcomingLevel[];
}

export function buildPairSyllabus(concepts: readonly ConceptCard[], pair: LanguagePair): PairSyllabus {
    const byLevel = new Map<number, PairLevel>();
    for (const concept of concepts) {
        let entry = byLevel.get(concept.level);
        if (!entry) {
            const title = localize(concept.levelTitle, pair.source) ?? `Unit ${concept.level}`;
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
