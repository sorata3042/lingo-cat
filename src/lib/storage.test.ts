import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UserPairProgress } from '@/types/card';

import { createProgress } from './srs';
import { DEFAULT_SETTINGS, isPairKey, isUserPairProgress, LocalStorageRepository } from './storage';
import { SETTINGS_STORAGE_KEY } from './theme';

const T0 = new Date('2026-11-18T09:00:00.000Z');

/** Minimal in-memory `localStorage`; tests run in Node, which has no `window`. */
class MemoryStorage {
    readonly data = new Map<string, string>();
    getItem(key: string): string | null {
        return this.data.get(key) ?? null;
    }
    setItem(key: string, value: string): void {
        this.data.set(key, value);
    }
}

let storage: MemoryStorage;
let repo: LocalStorageRepository;

beforeEach(() => {
    storage = new MemoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    repo = new LocalStorageRepository();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

function store(key: string, value: unknown): void {
    storage.setItem(key, JSON.stringify(value));
}

describe('isPairKey', () => {
    it('accepts two different supported languages', () => {
        expect(isPairKey('en->ja')).toBe(true);
        expect(isPairKey('vi->es')).toBe(true);
    });

    it('rejects malformed, unsupported or same-language keys', () => {
        for (const value of ['en->en', 'en->fr', 'en-ja', 'en->ja->ko', '', 42, null]) {
            expect(isPairKey(value)).toBe(false);
        }
    });
});

describe('isUserPairProgress', () => {
    const valid = createProgress('en->ja', 'hello-cat-01', T0);

    it('accepts a freshly created record', () => {
        expect(isUserPairProgress(valid)).toBe(true);
    });

    it('rejects records with bad fields', () => {
        const broken: unknown[] = [
            { ...valid, dueDate: 'not a date' },
            { ...valid, intervalDays: Number.NaN },
            { ...valid, pairKey: 'en->en' },
            { ...valid, fsrs: { ...valid.fsrs, state: 7 } },
            { ...valid, fsrs: { ...valid.fsrs, scheduleStatus: 'done' } },
            { ...valid, fsrs: null },
            [valid],
        ];
        for (const value of broken) expect(isUserPairProgress(value)).toBe(false);
    });
});

describe('LocalStorageRepository', () => {
    it('returns defaults when storage is empty', () => {
        expect(repo.loadProgress()).toEqual({});
        expect(repo.loadSettings()).toEqual(DEFAULT_SETTINGS);
    });

    it('uses the documented unversioned keys', () => {
        expect([...repo.keys].sort()).toEqual(['lingocat:progress', 'lingocat:settings']);
    });

    it('round-trips progress and settings', () => {
        const progress = { 'vi->ja:hello-cat-01': createProgress('vi->ja', 'hello-cat-01', T0) };
        const settings = {
            showReading: false,
            sourceLang: 'vi',
            targetLang: 'es',
            theme: 'dark',
            soundEffects: true,
        } as const;
        repo.saveProgress(progress);
        repo.saveSettings(settings);

        const reloaded = new LocalStorageRepository();
        expect(reloaded.loadProgress()).toEqual(progress);
        expect(reloaded.loadSettings()).toEqual(settings);
    });

    it('drops invalid progress entries and entries stored under the wrong key', () => {
        const good: UserPairProgress = createProgress('en->ja', 'hello-cat-01', T0);
        store('lingocat:progress', {
            'en->ja:hello-cat-01': good,
            'en->ja:yes-cat-01': { ...good, cardId: 'yes-cat-01', lapses: 'many' },
            'vi->ja:hello-cat-01': good, // key says vi->ja, record says en->ja
        });
        expect(repo.loadProgress()).toEqual({ 'en->ja:hello-cat-01': good });
    });

    it('falls back to defaults for corrupt JSON', () => {
        storage.setItem('lingocat:progress', '{oops');
        storage.setItem('lingocat:settings', 'nope');
        expect(repo.loadProgress()).toEqual({});
        expect(repo.loadSettings()).toEqual(DEFAULT_SETTINGS);
    });

    it('keeps valid settings fields and defaults the rest', () => {
        store('lingocat:settings', { showReading: false, sourceLang: 'xx', targetLang: 'ko' });
        expect(repo.loadSettings()).toEqual({
            showReading: false,
            sourceLang: 'en',
            targetLang: 'ko',
            theme: 'system',
            soundEffects: false,
        });
    });

    it('resets a same-language pair to the default pair', () => {
        store('lingocat:settings', { showReading: false, sourceLang: 'ja', targetLang: 'ja' });
        expect(repo.loadSettings()).toEqual({ ...DEFAULT_SETTINGS, showReading: false });
    });

    it('keeps the theme when resetting a same-language pair', () => {
        store('lingocat:settings', { showReading: false, sourceLang: 'ja', targetLang: 'ja', theme: 'dark' });
        expect(repo.loadSettings()).toEqual({ ...DEFAULT_SETTINGS, showReading: false, theme: 'dark' });
    });

    it('defaults the theme to system', () => {
        expect(DEFAULT_SETTINGS.theme).toBe('system');
        store('lingocat:settings', { showReading: true, sourceLang: 'en', targetLang: 'ja' });
        expect(repo.loadSettings().theme).toBe('system');
        storage.setItem('lingocat:settings', '{oops');
        expect(repo.loadSettings().theme).toBe('system');
    });

    it('replaces an invalid theme with system and keeps a valid one', () => {
        for (const theme of ['night', 'DARK', '', 1, null, true, ['dark'], { dark: true }]) {
            store('lingocat:settings', { ...DEFAULT_SETTINGS, theme });
            expect(repo.loadSettings().theme).toBe('system');
        }
        for (const theme of ['system', 'light', 'dark'] as const) {
            store('lingocat:settings', { ...DEFAULT_SETTINGS, theme });
            expect(repo.loadSettings()).toEqual({ ...DEFAULT_SETTINGS, theme });
        }
    });

    it('defaults sound effects to off, also for settings stored before they existed', () => {
        expect(DEFAULT_SETTINGS.soundEffects).toBe(false);
        store('lingocat:settings', { showReading: false, sourceLang: 'vi', targetLang: 'es', theme: 'dark' });
        expect(repo.loadSettings()).toEqual({
            showReading: false,
            sourceLang: 'vi',
            targetLang: 'es',
            theme: 'dark',
            soundEffects: false,
        });
    });

    it('turns non-boolean sound effects off and keeps a valid choice', () => {
        for (const soundEffects of ['true', 1, null, [true], { on: true }]) {
            store('lingocat:settings', { ...DEFAULT_SETTINGS, soundEffects });
            expect(repo.loadSettings().soundEffects).toBe(false);
        }
        for (const soundEffects of [true, false]) {
            store('lingocat:settings', { ...DEFAULT_SETTINGS, soundEffects });
            expect(repo.loadSettings()).toEqual({ ...DEFAULT_SETTINGS, soundEffects });
        }
    });

    it('validates sound effects when resetting a same-language pair too', () => {
        store('lingocat:settings', { ...DEFAULT_SETTINGS, sourceLang: 'ja', soundEffects: true });
        expect(repo.loadSettings()).toEqual({ ...DEFAULT_SETTINGS, soundEffects: true });
        store('lingocat:settings', { ...DEFAULT_SETTINGS, sourceLang: 'ja', soundEffects: 'yes' });
        expect(repo.loadSettings()).toEqual(DEFAULT_SETTINGS);
    });

    it('stores settings under the key the pre-paint theme script reads', () => {
        expect(repo.keys).toContain(SETTINGS_STORAGE_KEY);
        repo.saveSettings({ ...DEFAULT_SETTINGS, theme: 'light' });
        expect(JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY) ?? 'null')).toMatchObject({ theme: 'light' });
    });

    it('survives storage that throws', () => {
        vi.stubGlobal('window', {
            localStorage: {
                getItem: () => {
                    throw new Error('SecurityError');
                },
                setItem: () => {
                    throw new Error('QuotaExceededError');
                },
            },
        });
        expect(() => repo.saveProgress({})).not.toThrow();
        expect(repo.loadSettings()).toEqual(DEFAULT_SETTINGS);
    });
});
