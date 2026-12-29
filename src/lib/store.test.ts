import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProgressMap, UserPairProgress } from '@/types/card';

import { toProgressKey } from './pair';
import type { GradedAnswer } from './sessionState';
import { createProgress, Grade, reviewProgress } from './srs';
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

describe('LingoCatStore.replaceReview', () => {
    const PAIR = 'en->ja';
    const ID = 'hello-cat-01';
    const KEY = toProgressKey(PAIR, ID);
    const FIRST = new Date('2026-12-01T10:00:00.000Z');
    const SECOND = new Date('2026-12-01T10:00:05.000Z');

    beforeEach(() => void vi.useFakeTimers({ now: FIRST }));
    afterEach(() => void vi.useRealTimers());

    /** A card in long-term review, so a wrong answer costs it a lapse. */
    function learned(): UserPairProgress {
        let entry: UserPairProgress | undefined;
        let at = new Date('2026-10-01T10:00:00.000Z');
        for (let i = 0; i < 4; i++) {
            entry = reviewProgress(PAIR, ID, entry, Grade.Good, at);
            at = new Date(entry.dueDate);
        }
        if (entry?.fsrs.scheduleStatus !== 'review') throw new Error('expected a card in review');
        return entry;
    }

    /** A store where the card has just been graded at FIRST, starting from `before`. */
    function graded(before: UserPairProgress | null, grade: Grade) {
        const context = setup();
        context.repo.progress = before ? { [KEY]: before } : {};
        const first = context.store.recordReview(PAIR, ID, grade);
        const undone: GradedAnswer = { before, reviewedAt: first.lastReviewedAt };
        return { ...context, first, undone };
    }

    const STARTS: [string, () => UserPairProgress | null][] = [
        ['an untracked card', () => null],
        ['an introduced card', () => createProgress(PAIR, ID, new Date('2026-11-30T10:00:00.000Z'))],
        ['a learned card', learned],
    ];

    it.each(STARTS)('leaves %s as if only the second answer had happened', (_, start) => {
        const before = start();
        for (const [wrong, right] of [
            [Grade.Again, Grade.Good],
            [Grade.Again, Grade.Hard],
            [Grade.Good, Grade.Again],
        ]) {
            vi.setSystemTime(FIRST);
            const { repo, store, changes, undone } = graded(before, wrong);
            vi.setSystemTime(SECOND);

            const result = store.replaceReview(PAIR, ID, undone, right);

            const expected = reviewProgress(PAIR, ID, before ?? undefined, right, SECOND);
            expect(result).toEqual({ before, progress: expected });
            expect(result.progress.repetitions).toBe((before?.repetitions ?? 0) + 1);
            expect(store.getSnapshot().progress).toEqual({ [KEY]: expected });
            expect(store.getSnapshot().now).toBe(SECOND.getTime());
            expect(repo.progress).toEqual({ [KEY]: expected });
            expect(changes).toHaveLength(2);
            expect(changes[1]).toEqual({ kind: 'progress', entries: [expected] });
        }
    });

    it('drops the lapse of an undone wrong answer', () => {
        const before = learned();
        const { store, first, undone } = graded(before, Grade.Again);
        expect(first.lapses).toBe(before.lapses + 1);
        expect(store.replaceReview(PAIR, ID, undone, Grade.Good).progress.lapses).toBe(before.lapses);
    });

    it.each(STARTS)('never adds repetitions or lapses to %s over repeated replacements', (_, start) => {
        const before = start();
        const { store, undone } = graded(before, Grade.Again);
        let current = undone;
        for (const grade of [Grade.Again, Grade.Good, Grade.Again, Grade.Good]) {
            vi.advanceTimersByTime(1000);
            const { progress } = store.replaceReview(PAIR, ID, current, grade);
            current = { before, reviewedAt: progress.lastReviewedAt };
        }
        const expected = reviewProgress(PAIR, ID, before ?? undefined, Grade.Good, new Date());
        expect(store.getSnapshot().progress[KEY]).toEqual(expected);
    });

    it.each([
        ['has not moved', FIRST],
        ['stepped back', new Date('2026-12-01T09:00:00.000Z')],
    ])('reviews just after the undone grade when the clock %s', (_, clock) => {
        const { store, undone } = graded(null, Grade.Again);
        vi.setSystemTime(clock);
        const { progress } = store.replaceReview(PAIR, ID, undone, Grade.Good);
        expect(progress).toEqual(reviewProgress(PAIR, ID, undefined, Grade.Good, new Date('2026-12-01T10:00:00.001Z')));
        expect(store.getSnapshot().now).toBe(clock.getTime());
    });

    it('grades on top of a newer review synced from another device', () => {
        const { store, first, undone } = graded(null, Grade.Again);
        const synced = reviewProgress(PAIR, ID, first, Grade.Good, new Date('2026-12-01T10:00:02.000Z'));
        store.applyRemote({ [KEY]: synced });
        vi.setSystemTime(SECOND);

        const result = store.replaceReview(PAIR, ID, undone, Grade.Good);

        expect(result).toEqual({ before: synced, progress: reviewProgress(PAIR, ID, synced, Grade.Good, SECOND) });
        expect(store.getSnapshot().progress[KEY]).toEqual(result.progress);
    });

    it('starts the card afresh after a reset', () => {
        const { store, undone } = graded(learned(), Grade.Again);
        store.resetProgress();
        vi.setSystemTime(SECOND);

        const result = store.replaceReview(PAIR, ID, undone, Grade.Good);

        expect(result).toEqual({
            before: null,
            progress: reviewProgress(PAIR, ID, undefined, Grade.Good, SECOND),
        });
    });

    it('leaves other cards and pairs alone', () => {
        const { store, undone } = graded(null, Grade.Again);
        const other = store.recordReview(PAIR, 'yes-cat-01', Grade.Good);
        const otherPair = store.recordReview('vi->ja', ID, Grade.Good);
        store.replaceReview(PAIR, ID, undone, Grade.Good);
        expect(store.getSnapshot().progress).toMatchObject({
            [toProgressKey(PAIR, 'yes-cat-01')]: other,
            [toProgressKey('vi->ja', ID)]: otherPair,
        });
    });
});

describe('LingoCatStore.passTestOut', () => {
    const PAIR = 'en->ja';
    const NOW = new Date('2026-12-01T10:00:00.000Z');
    const EARLIER = new Date('2026-11-01T10:00:00.000Z');
    const key = (id: string) => toProgressKey(PAIR, id);

    beforeEach(() => void vi.useFakeTimers({ now: NOW }));
    afterEach(() => void vi.useRealTimers());

    it('grades right answers Good and introduces the rest, in one save and one change', () => {
        const { repo, store, changes } = setup();
        const save = vi.spyOn(repo, 'saveProgress');

        store.passTestOut(PAIR, ['a', 'b'], ['a', 'b', 'c']);

        const a = reviewProgress(PAIR, 'a', undefined, Grade.Good, NOW);
        const b = reviewProgress(PAIR, 'b', undefined, Grade.Good, NOW);
        const c = createProgress(PAIR, 'c', NOW);
        const expected = { [key('a')]: a, [key('b')]: b, [key('c')]: c };
        expect(store.getSnapshot().progress).toEqual(expected);
        expect(store.getSnapshot().now).toBe(NOW.getTime());
        expect(repo.progress).toEqual(expected);
        expect(save).toHaveBeenCalledTimes(1);
        expect(changes).toEqual([{ kind: 'progress', entries: [a, b, c] }]);
    });

    it('never changes an existing entry, answered right or not, nor another pair', () => {
        const { repo, store, changes } = setup();
        const existing = {
            [key('a')]: reviewProgress(PAIR, 'a', undefined, Grade.Again, EARLIER),
            [key('b')]: createProgress(PAIR, 'b', EARLIER),
            [toProgressKey('vi->ja', 'c')]: createProgress('vi->ja', 'c', EARLIER),
        };
        repo.progress = existing;

        store.passTestOut(PAIR, ['a', 'c'], ['a', 'b', 'c']);

        const c = reviewProgress(PAIR, 'c', undefined, Grade.Good, NOW);
        expect(store.getSnapshot().progress).toEqual({ ...existing, [key('c')]: c });
        expect(changes).toEqual([{ kind: 'progress', entries: [c] }]);
    });

    it('does nothing when every card already has progress', () => {
        const { repo, store, changes } = setup();
        repo.progress = { [key('a')]: createProgress(PAIR, 'a', EARLIER) };
        const before = store.getSnapshot();
        const save = vi.spyOn(repo, 'saveProgress');

        store.passTestOut(PAIR, ['a'], ['a']);

        expect(store.getSnapshot()).toBe(before);
        expect(save).not.toHaveBeenCalled();
        expect(changes).toEqual([]);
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
