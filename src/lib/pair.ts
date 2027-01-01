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

const JA_PUNCTUATION = /[、。！？]/g;
const SENTENCE_PUNCTUATION = /^[.,!?;:¿¡…"“”«»–—-]+|[.,!?;:¿¡…"“”«»–—-]+$/g;
const SENTENCE_END = /(?<!\b(?:Mt|Mr|Mrs|Ms|Dr|St))[.!?…]["”»]*$/;

/** English words that keep their capital at the start of a sentence. */
const EN_CAPITALIZED: ReadonlySet<string> = new Set(
    (
        "i i'm i'll i've i'd monday tuesday wednesday thursday friday saturday sunday january february march april " +
        'may june july august september october november december japan japanese english french german korean ' +
        'chinese america china france germany italy korea switzerland western mt'
    ).split(' '),
);

const MONTH = 'january|february|march|april|may|june|july|august|september|october|november|december';
const WEEKDAY = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const SEASON = 'spring|summer|autumn|fall|winter';
const DAY_PART = 'morning|afternoon|evening|night|noon|midnight|weekend';
const DATE = "\\d{1,2}(?:st|nd|rd|th|\\so'clock)";

// An English sentence with one of these reads right with it at either end, so one order can't be the answer.
const EN_MOVABLE = new RegExp(
    [
        'today|yesterday|tomorrow|tonight|now|sometimes|often|recently|finally|later|soon|these days|a moment ago|suddenly|by chance|only',
        'during the day|in the (?:daytime|early evening|dead of night)|in \\w+ (?:minute|hour|day|week|month|year)s?',
        `(?:every|last|next|this) (?:day|week|month|year|${DAY_PART}|${MONTH}|${WEEKDAY}|${SEASON})s?`,
        `(?:in|on|at|around) (?:(?:the|a) )?(?:${MONTH}|${WEEKDAY}|${SEASON}|${DAY_PART}|${DATE})s?`,
    ]
        .map((pattern) => `\\b(?:${pattern})\\b`)
        .join('|'),
    'i',
);

function lowerSentenceStart(tile: string, lang: LanguageCode): string {
    // Initials (TV, T-shirt) are written in capitals anywhere.
    if (!/^\p{Lu}(?!-)[^\p{Lu}]*$/u.test(tile)) return tile;
    const word = tile.toLowerCase().replace('’', "'").replace(/'s$/, '').split('-')[0];
    if (lang === 'en' && EN_CAPITALIZED.has(word)) return tile;
    return tile.charAt(0).toLocaleLowerCase(lang) + tile.slice(1);
}

/** The words of a spaced language, without the glosses, punctuation and capitals that would show their place. */
function spacedTiles(text: string, lang: LanguageCode): string[] {
    const words = text
        .replace(/\([^)]*\)/g, ' ')
        .trim()
        .split(/\s+/);
    // Comma-separated parts ("Cool, good-looking") read in either order once the comma is gone.
    if (lang === 'en' && words.length >= 3 && EN_MOVABLE.test(words.join(' '))) return [];
    if (lang === 'en' && words.some((word) => word.endsWith(','))) return [];
    return words.flatMap((word, i) => {
        const tile = word.replace(SENTENCE_PUNCTUATION, '');
        if (!tile) return [];
        const startsSentence = i === 0 || SENTENCE_END.test(words[i - 1]);
        return [startsSentence ? lowerSentenceStart(tile, lang) : tile];
    });
}

export function phraseTiles(phrase: LocalizedPhrase, lang: LanguageCode): readonly string[] | null {
    const tiles =
        lang === 'ja'
            ? (phrase.tiles ?? []).map((tile) => tile.replace(JA_PUNCTUATION, '')).filter(Boolean)
            : spacedTiles(phrase.text, lang);
    return tiles.length >= 2 ? tiles : null;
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
