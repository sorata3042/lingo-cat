/**
 * Core LingoCat data model.
 *
 * Concept-centric: each `ConceptCard` is one idea ("I'm hungry") with one cat
 * picture and one `LocalizedPhrase` per language. Any two languages a concept
 * is translated into form a playable "I speak -> I'm learning" pair, so adding
 * a translation unlocks every pairwise combination without duplicating cards.
 *
 * Zero romaji: phrases are stored in native script only. The single reading
 * aid is `readingText`, a script-specific helper such as hiragana for Japanese.
 */

export type LanguageCode = 'en' | 'ja' | 'es' | 'ko' | 'vi';

export interface LocalizedPhrase {
    text: string; // Native script (e.g., "お腹が空きました" | "Tengo hambre" | "Tôi đói bụng")
    readingText?: string | null; // Script-specific reading aid ONLY (e.g., hiragana for JA). Never romaji.
    literalBreakdown?: string; // CatSpanish-style word-for-word breakdown
    grammarTip?: string; // Short, playful Cat Tip explaining grammar or nuance
    readingDistractors?: string[]; // Look-alike reading options for recognition quizzes
}

export interface ConceptCard {
    id: string; // e.g., "hungry-cat-01"
    level: number; // Continuous vertical path: 1, 2, 3... (8 concepts per level)
    levelTitle: Partial<Record<LanguageCode, string>>;
    imageUrl: string;
    imageCaption: Partial<Record<LanguageCode, string>>;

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
