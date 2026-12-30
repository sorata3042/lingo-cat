/**
 * Core LingoCat data model.
 *
 * Concept-centric: each `ConceptCard` is one idea ("I'm hungry") with one cat
 * picture and one `LocalizedPhrase` per language. Any two languages a concept
 * is translated into form a playable "I speak -> I'm learning" pair, so adding
 * a translation unlocks every pairwise combination without duplicating cards.
 *
 * Zero romaji: phrases are stored in native script only. The single reading
 * aid is `readingText`, a script-specific helper such as hiragana for Japanese;
 * `segments` splits that same reading over the kanji it belongs to.
 */
import type { LevelIcon } from '@/data/levelIcons';

export type LanguageCode = 'en' | 'ja' | 'es' | 'ko' | 'vi';

/** One piece of a phrase; `reading` is set exactly when `text` contains kanji. */
export interface PhraseSegment {
    text: string; // e.g., "水" or "をください"
    reading?: string; // Reading of this segment alone (e.g., "みず")
}

export interface LocalizedPhrase {
    text: string; // Native script (e.g., "お腹が空きました" | "Tengo hambre" | "Tôi đói bụng")
    readingText?: string | null; // Script-specific reading aid ONLY (e.g., hiragana for JA). Never romaji.
    readingDistractors?: string[]; // Look-alike reading options for recognition quizzes
    segments?: PhraseSegment[]; // The phrase in order, for per-kanji readings; joins to text and to readingText
}

/**
 * A concept's hand-picked cat photo: a TheCatAPI image id (e.g. "3dv"),
 * resolved to a CDN URL at build time. `note` is the curator's reason for the
 * pick; the app never shows it.
 */
export interface CatPhoto {
    source: 'thecatapi';
    id: string;
    note?: string;
}

/** One level of the path, from `content/levels/<id>.json`. */
export interface LevelInfo {
    id: string; // Stable kebab-case id, e.g. "greetings"
    level: number; // 1-based position in the path
    title: Partial<Record<LanguageCode, string>>;
    icon: LevelIcon;
    conceptIds: string[]; // Card ids in teaching order
}

/** One difficulty section of the path, from `content/levels.json`. */
export interface SectionInfo {
    id: string; // Stable kebab-case id, e.g. "beginner-1"
    title: Partial<Record<LanguageCode, string>>; // Keyed by the language the learner speaks, like level titles
    examLabels: Partial<Record<LanguageCode, string>>; // Keyed by the language being learned, e.g. ja: "≈ JLPT N5"
    levels: { id: string; icon: LevelIcon }[]; // In path order
}

export interface ConceptCard {
    id: string; // e.g., "hungry-cat-01"
    level: number; // Continuous vertical path: 1, 2, 3... (position in content/levels.json; any number of cards)
    levelId: string; // Stable kebab-case level id from content/levels.json, e.g. "cafe"
    levelTitle: Partial<Record<LanguageCode, string>>;
    imageUrl: string;
    /**
     * Hand-picked photo shown when the local `imageUrl` file is missing.
     * Pick one with `npm run catapi -- curate`.
     */
    photo?: CatPhoto | null;

    // Keyed by language code — enables ANY source -> target pair
    translations: Partial<Record<LanguageCode, LocalizedPhrase>>;
}

/** "I speak -> I'm learning" identifier, e.g. "en->ja" or "vi->ja". */
export type PairKey = `${LanguageCode}->${LanguageCode}`;

/** FSRS lifecycle state, mirroring ts-fsrs `State` (New=0, Learning=1, Review=2, Relearning=3). */
export type FsrsStateValue = 0 | 1 | 2 | 3;

/** Coarse scheduler status, mirroring ts-fsrs `ScheduleStatus`. */
export type FsrsScheduleStatus = 'new' | 'learning' | 'review';

/**
 * JSON-safe snapshot of a ts-fsrs card. Dates are ISO strings so the record
 * can round-trip through localStorage (or a database row) unchanged.
 */
export interface SerializedFsrsCard {
    stability: number;
    stabilityFast: number;
    difficulty: number;
    state: FsrsStateValue;
    scheduleStatus: FsrsScheduleStatus;
    learningStep: number;
    dueAt: string; // ISO timestamp
    lastReviewAt: string | null; // ISO timestamp
}

/** Scheduling state of one concept for one language pair. */
export interface UserPairProgress {
    pairKey: PairKey; // e.g., "en->ja" or "vi->ja"
    cardId: string;
    dueDate: string; // ISO timestamp
    intervalDays: number;
    /** FSRS has no SM-2 ease factor; this holds FSRS difficulty (1 = easy … 10 = hard). */
    easeFactor: number;
    repetitions: number;
    lastReviewedAt: string;

    /** Number of times the card was forgotten (graded "Again" after it was learned). */
    lapses: number;
    /** Full scheduler state, the source of truth for the next review. */
    fsrs: SerializedFsrsCard;
}

/**
 * All persisted progress, keyed `${sourceLang}->${targetLang}:${cardId}`
 * (see `toProgressKey`), so each language pair keeps its own schedule.
 */
export type ProgressMap = Readonly<Record<string, UserPairProgress>>;
