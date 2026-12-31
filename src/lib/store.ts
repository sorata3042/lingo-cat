/**
 * Client-side app store: an in-memory snapshot of the repository exposed via
 * `useSyncExternalStore`. The server snapshot is a static "not hydrated" value,
 * so prerendering never touches localStorage or the clock.
 */
import type { LanguageCode, PairKey, ProgressMap, UserPairProgress } from '@/types/card';

import { swapPair, toProgressKey, withSource, withTarget, type LanguagePair } from './pair';
import type { GradedAnswer } from './sessionState';
import { createProgress, Grade, reviewProgress } from './srs';
import { DEFAULT_SETTINGS, LocalStorageRepository, type AppSettings, type LingoCatRepository } from './storage';
import { nextTheme, type ThemeSetting } from './theme';

export interface LingoCatSnapshot {
    /** False during prerender / hydration, before localStorage has been read. */
    hydrated: boolean;
    progress: ProgressMap;
    settings: AppSettings;
    /** Clock used for due-date math; refreshed on every change and each minute. */
    now: number;
}

const SERVER_SNAPSHOT: LingoCatSnapshot = {
    hydrated: false,
    progress: {},
    settings: DEFAULT_SETTINGS,
    now: 0,
};

const CLOCK_TICK_MS = 60_000;

/** What the learner just changed on this device (consumed by the sync engine). */
export type LocalChange = { kind: 'progress'; entries: readonly UserPairProgress[] } | { kind: 'reset' };

export function pairFromSettings(settings: AppSettings): LanguagePair {
    return { source: settings.sourceLang, target: settings.targetLang };
}

export class LingoCatStore {
    private snapshot: LingoCatSnapshot | null = null;
    private readonly listeners = new Set<() => void>();
    private readonly changeListeners = new Set<(change: LocalChange) => void>();
    private clockTimer: ReturnType<typeof setInterval> | null = null;

    constructor(private readonly repo: LingoCatRepository) {}

    // --- useSyncExternalStore contract --------------------------------------

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        if (this.listeners.size === 1) this.start();
        return () => {
            this.listeners.delete(listener);
            if (this.listeners.size === 0) this.stop();
        };
    };

    getSnapshot = (): LingoCatSnapshot => {
        if (this.snapshot === null) this.snapshot = this.load();
        return this.snapshot;
    };

    getServerSnapshot = (): LingoCatSnapshot => SERVER_SNAPSHOT;

    // --- Progress actions (always scoped to one language pair) ---------------

    /** Begin tracking cards seen in Learn mode (already-tracked cards are untouched). */
    introduceCards = (pairKey: PairKey, cardIds: readonly string[]): void => {
        const now = new Date();
        const current = this.getSnapshot();
        const progress: Record<string, UserPairProgress> = { ...current.progress };
        const created: UserPairProgress[] = [];
        for (const id of cardIds) {
            const key = toProgressKey(pairKey, id);
            if (progress[key]) continue;
            progress[key] = createProgress(pairKey, id, now);
            created.push(progress[key]);
        }
        if (created.length === 0) return;
        this.repo.saveProgress(progress);
        this.commit({ progress }, now);
        this.notifyChange({ kind: 'progress', entries: created });
    };

    /** Grade one answer and return the card's updated schedule for that pair. */
    recordReview = (pairKey: PairKey, cardId: string, grade: Grade): UserPairProgress => {
        const now = new Date();
        const previous = this.getSnapshot().progress[toProgressKey(pairKey, cardId)];
        const updated = reviewProgress(pairKey, cardId, previous, grade, now);
        this.saveReview(updated, now);
        return updated;
    };

    /**
     * Grade the answer given after an undo, as if the undone one had never happened. If the undone grade is no
     * longer the stored one (a newer review was synced in, or progress was reset), this is a normal review instead.
     * Returns the entry the grade was computed from (null when untracked) and the updated one.
     */
    replaceReview = (
        pairKey: PairKey,
        cardId: string,
        undone: GradedAnswer,
        grade: Grade,
    ): { before: UserPairProgress | null; progress: UserPairProgress } => {
        const now = new Date();
        const stored = this.getSnapshot().progress[toProgressKey(pairKey, cardId)];
        const replaces = stored?.lastReviewedAt === undone.reviewedAt;
        const before = replaces ? undone.before : (stored ?? null);
        // Strictly newer than the undone grade, which may already be synced: the merge rule keeps the newer review.
        const reviewedAt = replaces ? new Date(Math.max(now.getTime(), Date.parse(undone.reviewedAt) + 1)) : now;
        const progress = reviewProgress(pairKey, cardId, before ?? undefined, grade, reviewedAt);
        this.saveReview(progress, now);
        return { before, progress };
    };

    /**
     * Mark every card of a passed test-out (`allIds`) as learned: the ones answered right (`correctIds`) as one `Good`
     * review, the others as introduced. Cards that already have progress keep it, whatever the answer was.
     * That covers only progress already on this device. If the account's progress wasn't pulled yet, the merge rule
     * protects it: these copies have at most one review, so they lose to any copy reviewed twice or more.
     */
    passTestOut = (pairKey: PairKey, correctIds: readonly string[], allIds: readonly string[]): void => {
        const now = new Date();
        const correct = new Set(correctIds);
        const progress: Record<string, UserPairProgress> = { ...this.getSnapshot().progress };
        const entries: UserPairProgress[] = [];
        for (const id of allIds) {
            const key = toProgressKey(pairKey, id);
            if (progress[key]) continue;
            progress[key] = correct.has(id)
                ? reviewProgress(pairKey, id, undefined, Grade.Good, now)
                : createProgress(pairKey, id, now);
            entries.push(progress[key]);
        }
        if (entries.length === 0) return;
        this.repo.saveProgress(progress);
        this.commit({ progress }, now);
        this.notifyChange({ kind: 'progress', entries });
    };

    resetProgress = (): void => {
        this.repo.saveProgress({});
        this.commit({ progress: {} }, new Date());
        this.notifyChange({ kind: 'reset' });
    };

    // --- Sync hooks ------------------------------------------------------------

    /** Listen for changes made on this device. Returns an unsubscribe function. */
    onLocalChange = (listener: (change: LocalChange) => void): (() => void) => {
        this.changeListeners.add(listener);
        return () => this.changeListeners.delete(listener);
    };

    /** Replace progress with a merged copy from the account (not a local change). */
    applyRemote = (progress: ProgressMap): void => {
        this.repo.saveProgress(progress);
        this.commit({ progress }, new Date());
    };

    // --- Settings actions ----------------------------------------------------

    updateSettings = (patch: Partial<AppSettings>): void => {
        const settings = { ...this.getSnapshot().settings, ...patch };
        this.repo.saveSettings(settings);
        this.commit({ settings }, new Date());
    };

    toggleShowReading = (): void => {
        this.updateSettings({ showReading: !this.getSnapshot().settings.showReading });
    };

    toggleSoundEffects = (): void => {
        this.updateSettings({ soundEffects: !this.getSnapshot().settings.soundEffects });
    };

    /** Per-device appearance; like all settings it is never synced (no `notifyChange`). */
    setTheme = (theme: ThemeSetting): void => {
        this.updateSettings({ theme });
    };

    /** System → Light → Dark → System. */
    cycleTheme = (): void => {
        this.setTheme(nextTheme(this.getSnapshot().settings.theme));
    };

    setSourceLang = (lang: LanguageCode): void => {
        this.setPair(withSource(this.currentPair(), lang));
    };

    setTargetLang = (lang: LanguageCode): void => {
        this.setPair(withTarget(this.currentPair(), lang));
    };

    swapLanguages = (): void => {
        this.setPair(swapPair(this.currentPair()));
    };

    // --- Internals -----------------------------------------------------------

    private saveReview(updated: UserPairProgress, now: Date): void {
        const key = toProgressKey(updated.pairKey, updated.cardId);
        const progress = { ...this.getSnapshot().progress, [key]: updated };
        this.repo.saveProgress(progress);
        this.commit({ progress }, now);
        this.notifyChange({ kind: 'progress', entries: [updated] });
    }

    private currentPair(): LanguagePair {
        return pairFromSettings(this.getSnapshot().settings);
    }

    private setPair(pair: LanguagePair): void {
        this.updateSettings({ sourceLang: pair.source, targetLang: pair.target });
    }

    private load(): LingoCatSnapshot {
        return {
            hydrated: true,
            progress: this.repo.loadProgress(),
            settings: this.repo.loadSettings(),
            now: Date.now(),
        };
    }

    private commit(patch: Partial<LingoCatSnapshot>, now: Date): void {
        this.snapshot = { ...this.getSnapshot(), ...patch, now: now.getTime() };
        this.emit();
    }

    private emit(): void {
        for (const listener of this.listeners) listener();
    }

    private notifyChange(change: LocalChange): void {
        for (const listener of this.changeListeners) listener(change);
    }

    private onStorage = (event: StorageEvent): void => {
        // Another tab changed our data: reload so stats stay in sync.
        if (event.key === null || this.repo.keys.includes(event.key)) {
            this.snapshot = this.load();
            this.emit();
        }
    };

    private onClockTick = (): void => {
        this.commit({}, new Date());
    };

    private start(): void {
        window.addEventListener('storage', this.onStorage);
        this.clockTimer = setInterval(this.onClockTick, CLOCK_TICK_MS);
    }

    private stop(): void {
        window.removeEventListener('storage', this.onStorage);
        if (this.clockTimer !== null) clearInterval(this.clockTimer);
        this.clockTimer = null;
    }
}

let browserStore: LingoCatStore | null = null;

/** Lazily-created singleton; only call from client code (effects, handlers, hooks). */
export function getLingoCatStore(): LingoCatStore {
    browserStore ??= new LingoCatStore(new LocalStorageRepository());
    return browserStore;
}
