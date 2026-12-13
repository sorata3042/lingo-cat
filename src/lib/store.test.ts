import { describe, expect, it } from 'vitest';

import type { ProgressMap } from '@/types/card';

import { DEFAULT_SETTINGS, type AppSettings, type LingoCatRepository } from './storage';
import { LingoCatStore, type LocalChange } from './store';

/** In-memory repository; the store never touches `window` unless subscribed. */
class MemoryRepository implements LingoCatRepository {
    readonly keys = ['lingocat:progress', 'lingocat:settings'] as const;
    readonly savedSettings: AppSettings[] = [];
    progress: ProgressMap = {};

    constructor(public settings: AppSettings = DEFAULT_SETTINGS) {}

    loadProgress = (): ProgressMap => this.progress;
    saveProgress = (progress: ProgressMap): void => void (this.progress = progress);
    loadSettings = (): AppSettings => this.settings;
    saveSettings = (settings: AppSettings): void => {
        this.settings = settings;
        this.savedSettings.push(settings);
    };
}

function setup(settings?: AppSettings) {
    const repo = new MemoryRepository(settings);
    const store = new LingoCatStore(repo);
    const changes: LocalChange[] = [];
    store.onLocalChange((change) => changes.push(change));
    return { repo, store, changes };
}

describe('LingoCatStore theme actions', () => {
    it('setTheme updates the snapshot and persists the full settings', () => {
        const initial: AppSettings = {
            showReading: false,
            sourceLang: 'vi',
            targetLang: 'es',
            theme: 'system',
            soundEffects: true,
        };
        const { repo, store } = setup(initial);

        store.setTheme('dark');

        const expected: AppSettings = { ...initial, theme: 'dark' };
        expect(store.getSnapshot().settings).toEqual(expected);
        expect(repo.savedSettings).toEqual([expected]);
        expect(new LingoCatStore(repo).getSnapshot().settings).toEqual(expected);
    });

    it('cycleTheme goes system → light → dark → system, persisting each step', () => {
        const { repo, store } = setup();
        const seen: string[] = [];
        for (let i = 0; i < 3; i++) {
            store.cycleTheme();
            seen.push(store.getSnapshot().settings.theme);
        }
        expect(seen).toEqual(['light', 'dark', 'system']);
        expect(repo.savedSettings.map((s) => s.theme)).toEqual(['light', 'dark', 'system']);
        expect(repo.savedSettings.at(-1)).toEqual(DEFAULT_SETTINGS);
    });

    it('cycles from the stored theme', () => {
        const { store } = setup({ ...DEFAULT_SETTINGS, theme: 'dark' });
        store.cycleTheme();
        expect(store.getSnapshot().settings.theme).toBe('system');
    });

    it('never reports theme changes to sync (settings stay per device)', () => {
        const { store, changes, repo } = setup();
        store.setTheme('light');
        store.cycleTheme();
        expect(changes).toEqual([]);
        expect(repo.progress).toEqual({});
    });

    it('keeps the theme when other settings change', () => {
        const { store } = setup({ ...DEFAULT_SETTINGS, theme: 'dark' });
        store.swapLanguages();
        store.toggleShowReading();
        expect(store.getSnapshot().settings).toMatchObject({ sourceLang: 'ja', targetLang: 'en', theme: 'dark' });
    });
});

describe('LingoCatStore.toggleSoundEffects', () => {
    it('flips the setting, persists it and leaves the others alone', () => {
        const initial: AppSettings = { ...DEFAULT_SETTINGS, showReading: false, theme: 'dark' };
        const { repo, store } = setup(initial);

        store.toggleSoundEffects();
        expect(store.getSnapshot().settings).toEqual({ ...initial, soundEffects: true });
        expect(new LingoCatStore(repo).getSnapshot().settings.soundEffects).toBe(true);

        store.toggleSoundEffects();
        expect(store.getSnapshot().settings).toEqual(initial);
        expect(repo.savedSettings.map((s) => s.soundEffects)).toEqual([true, false]);
    });

    it('is never reported to sync (settings stay per device)', () => {
        const { store, changes } = setup();
        store.toggleSoundEffects();
        expect(changes).toEqual([]);
    });
});
