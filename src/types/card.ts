import type { LevelIcon } from '@/data/levelIcons';

export type LanguageCode = 'en' | 'ja' | 'es' | 'ko' | 'vi';

export interface PhraseSegment {
    text: string;
    reading?: string;
}

export interface LocalizedPhrase {
    text: string;
    readingText?: string | null;
    readingDistractors?: string[];
    segments?: PhraseSegment[];
    tiles?: string[];
}

export type CatPhoto =
    { source: 'thecatapi'; id: string; note?: string } | { source: 'unsplash'; id: string; by: string; note?: string };

export interface LevelInfo {
    id: string;
    level: number;
    title: Partial<Record<LanguageCode, string>>;
    icon: LevelIcon;
    conceptIds: string[];
}

export interface SectionInfo {
    id: string;
    title: Partial<Record<LanguageCode, string>>;
    examLabels: Partial<Record<LanguageCode, string>>;
    levels: { id: string; icon: LevelIcon }[];
}

export interface ConceptCard {
    id: string;
    level: number;
    levelId: string;
    levelTitle: Partial<Record<LanguageCode, string>>;
    imageUrl: string;
    photo?: CatPhoto | null;

    translations: Partial<Record<LanguageCode, LocalizedPhrase>>;
}

export type PairKey = `${LanguageCode}->${LanguageCode}`;

export type FsrsStateValue = 0 | 1 | 2 | 3;

export type FsrsScheduleStatus = 'new' | 'learning' | 'review';

export interface SerializedFsrsCard {
    stability: number;
    stabilityFast: number;
    difficulty: number;
    state: FsrsStateValue;
    scheduleStatus: FsrsScheduleStatus;
    learningStep: number;
    dueAt: string;
    lastReviewAt: string | null;
}

export interface UserPairProgress {
    pairKey: PairKey;
    cardId: string;
    dueDate: string;
    intervalDays: number;
    /** FSRS has no SM-2 ease factor; this holds FSRS difficulty (1 = easy … 10 = hard). */
    easeFactor: number;
    repetitions: number;
    lastReviewedAt: string;

    lapses: number;
    /** Full scheduler state, the source of truth for the next review. */
    fsrs: SerializedFsrsCard;
}

export type ProgressMap = Readonly<Record<string, UserPairProgress>>;
