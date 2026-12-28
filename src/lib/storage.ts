/**
 * Persistence layer. The app only talks to the `LingoCatRepository` interface,
 * so swapping localStorage for a database (Supabase, Postgres, …) later means
 * writing one new implementation without touching UI or SRS code.
 *
 * Progress is one map keyed per language pair:
 *   `${sourceLang}->${targetLang}:${cardId}` → UserPairProgress
 */
import { isLanguageCode } from '@/data/languages';
import type {
    FsrsScheduleStatus,
    FsrsStateValue,
    LanguageCode,
    PairKey,
    ProgressMap,
    SerializedFsrsCard,
    UserPairProgress,
} from '@/types/card';

import { toProgressKey } from './pair';
import { isThemeSetting, SETTINGS_STORAGE_KEY, type ThemeSetting } from './theme';

export interface AppSettings {
    /** Show `readingText` (e.g. furigana for JA) across the app. */
    showReading: boolean;
    /** "I speak" */
    sourceLang: LanguageCode;
    /** "I'm learning" */
    targetLang: LanguageCode;
    /** Appearance: follow the OS, or force light / dark (per device, never synced). */
    theme: ThemeSetting;
    /** Play soft UI sounds in sessions (per device, never synced). */
    soundEffects: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
    showReading: true,
    sourceLang: 'en',
    targetLang: 'ja',
    theme: 'system',
    soundEffects: false,
};

export interface LingoCatRepository {
    loadProgress(): ProgressMap;
    saveProgress(progress: ProgressMap): void;
    loadSettings(): AppSettings;
    saveSettings(settings: AppSettings): void;
    /** Storage keys this repository owns, so other tabs' edits can be detected. */
    readonly keys: readonly string[];
}

// ---------------------------------------------------------------------------
// Runtime validation (localStorage content is untrusted input)
// ---------------------------------------------------------------------------

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

function isIsoDate(value: unknown): value is string {
    return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function isFsrsState(value: unknown): value is FsrsStateValue {
    return value === 0 || value === 1 || value === 2 || value === 3;
}

function isScheduleStatus(value: unknown): value is FsrsScheduleStatus {
    return value === 'new' || value === 'learning' || value === 'review';
}

export function isPairKey(value: unknown): value is PairKey {
    if (typeof value !== 'string') return false;
    const [source, target, ...rest] = value.split('->');
    return rest.length === 0 && isLanguageCode(source) && isLanguageCode(target) && source !== target;
}

function isSerializedFsrsCard(value: unknown): value is SerializedFsrsCard {
    return (
        isRecord(value) &&
        isFiniteNumber(value.stability) &&
        isFiniteNumber(value.stabilityFast) &&
        isFiniteNumber(value.difficulty) &&
        isFsrsState(value.state) &&
        isScheduleStatus(value.scheduleStatus) &&
        isFiniteNumber(value.learningStep) &&
        isIsoDate(value.dueAt) &&
        (value.lastReviewAt === null || isIsoDate(value.lastReviewAt))
    );
}

export function isUserPairProgress(value: unknown): value is UserPairProgress {
    return (
        isRecord(value) &&
        isPairKey(value.pairKey) &&
        typeof value.cardId === 'string' &&
        isIsoDate(value.dueDate) &&
        isFiniteNumber(value.intervalDays) &&
        isFiniteNumber(value.easeFactor) &&
        isFiniteNumber(value.repetitions) &&
        isIsoDate(value.lastReviewedAt) &&
        isFiniteNumber(value.lapses) &&
        isSerializedFsrsCard(value.fsrs)
    );
}

function parseSettings(value: unknown): AppSettings {
    if (!isRecord(value)) return DEFAULT_SETTINGS;
    const showReading = typeof value.showReading === 'boolean' ? value.showReading : DEFAULT_SETTINGS.showReading;
    const sourceLang = isLanguageCode(value.sourceLang) ? value.sourceLang : DEFAULT_SETTINGS.sourceLang;
    const targetLang = isLanguageCode(value.targetLang) ? value.targetLang : DEFAULT_SETTINGS.targetLang;
    const theme = isThemeSetting(value.theme) ? value.theme : DEFAULT_SETTINGS.theme;
    const soundEffects = typeof value.soundEffects === 'boolean' ? value.soundEffects : DEFAULT_SETTINGS.soundEffects;
    if (sourceLang === targetLang) {
        return {
            showReading,
            sourceLang: DEFAULT_SETTINGS.sourceLang,
            targetLang: DEFAULT_SETTINGS.targetLang,
            theme,
            soundEffects,
        };
    }
    return { showReading, sourceLang, targetLang, theme, soundEffects };
}

function parseProgress(value: unknown): ProgressMap {
    if (!isRecord(value)) return {};
    const result: Record<string, UserPairProgress> = {};
    for (const [key, entry] of Object.entries(value)) {
        if (isUserPairProgress(entry) && key === toProgressKey(entry.pairKey, entry.cardId)) result[key] = entry;
    }
    return result;
}

// ---------------------------------------------------------------------------
// localStorage implementation
// ---------------------------------------------------------------------------

const KEYS = {
    progress: 'lingocat:progress',
    settings: SETTINGS_STORAGE_KEY,
} as const;

function readJson(key: string): unknown {
    try {
        const raw = window.localStorage.getItem(key);
        return raw === null ? undefined : (JSON.parse(raw) as unknown);
    } catch {
        // Private mode, blocked storage, or corrupt JSON: fall back to defaults.
        return undefined;
    }
}

function writeJson(key: string, value: unknown): void {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Quota exceeded or storage blocked: progress stays in memory for this session.
    }
}

export class LocalStorageRepository implements LingoCatRepository {
    readonly keys: readonly string[] = Object.values(KEYS);

    loadProgress(): ProgressMap {
        return parseProgress(readJson(KEYS.progress));
    }

    saveProgress(progress: ProgressMap): void {
        writeJson(KEYS.progress, progress);
    }

    loadSettings(): AppSettings {
        return parseSettings(readJson(KEYS.settings));
    }

    saveSettings(settings: AppSettings): void {
        writeJson(KEYS.settings, settings);
    }
}
