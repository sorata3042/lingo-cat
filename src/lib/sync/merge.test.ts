import { describe, expect, it, vi } from 'vitest';

import type { ProgressMap, UserPairProgress } from '@/types/card';

import { toProgressKey } from '../pair';
import { createProgress, Grade, reviewProgress } from '../srs';
import { DEFAULT_SETTINGS, type LingoCatRepository } from '../storage';
import { LingoCatStore } from '../store';
import { mergeProgress, pickWinner } from './merge';
import { MERGE_RULE_CASES, type MergeRuleSide } from './mergeRuleCases';

const T0 = new Date('2026-11-18T09:00:00.000Z');
const T1 = new Date('2026-11-18T10:00:00.000Z');
const T2 = new Date('2026-11-19T10:00:00.000Z');

const ID = 'hello-cat-01';
const KEY = toProgressKey('en->ja', ID);

function introduced(at: Date, cardId = ID): UserPairProgress {
    return createProgress('en->ja', cardId, at);
}

function reviewed(at: Date, times = 1, cardId = ID): UserPairProgress {
    let progress: UserPairProgress | undefined;
    for (let i = 0; i < times; i++) progress = reviewProgress('en->ja', cardId, progress, Grade.Good, at);
    if (!progress) throw new Error('times must be >= 1');
    return progress;
}

function map(...entries: UserPairProgress[]): ProgressMap {
    return Object.fromEntries(entries.map((e) => [toProgressKey(e.pairKey, e.cardId), e]));
}

describe('pickWinner: shared rule cases (also checked against SQL by `npm run db:verify`)', () => {
    const entry = (side: MergeRuleSide): UserPairProgress => ({ ...reviewed(T0), ...side });

    it.each(MERGE_RULE_CASES)('$name', ({ stored, incoming, winner }) => {
        const a = entry(stored);
        const b = entry(incoming);
        expect(pickWinner(a, b)).toBe(winner === 'stored' ? a : b);
    });
});

describe('pickWinner', () => {
    it('prefers a reviewed entry over a merely introduced one, even if older', () => {
        const old = reviewed(T0);
        const fresh = introduced(T2);
        expect(pickWinner(old, fresh)).toBe(old);
        expect(pickWinner(fresh, old)).toBe(old);
    });

    it('prefers a longer history over a newer single review', () => {
        const mature = reviewed(T0, 2);
        const single = reviewed(T2, 1);
        expect(pickWinner(mature, single)).toBe(mature);
        expect(pickWinner(single, mature)).toBe(mature);
    });

    it('prefers the more recent review when both were reviewed twice or more', () => {
        const a = reviewed(T0, 3);
        const b = reviewed(T1, 2);
        expect(pickWinner(a, b)).toBe(b);
        expect(pickWinner(b, a)).toBe(b);
    });

    it('breaks a timestamp tie by repetitions', () => {
        const a = reviewed(T1, 2);
        const b = reviewed(T1, 3);
        expect(pickWinner(a, b)).toBe(b);
        expect(pickWinner(b, a)).toBe(b);
    });

    it('keeps the first argument when entries are equivalent', () => {
        const a = reviewed(T1);
        const b = { ...a };
        expect(pickWinner(a, b)).toBe(a);
    });
});

describe('pickWinner: a replaced (undone) grade', () => {
    function storeWith(progress: ProgressMap): LingoCatStore {
        const repo: LingoCatRepository = {
            keys: [],
            loadProgress: () => progress,
            saveProgress: () => {},
            loadSettings: () => DEFAULT_SETTINGS,
            saveSettings: () => {},
        };
        return new LingoCatStore(repo);
    }

    it.each([
        ['an untracked card', null],
        ['an introduced card', introduced(T0)],
        ['a reviewed card', reviewed(T0, 3)],
    ])('loses to its replacement, even within the same millisecond (%s)', (_, before) => {
        vi.useFakeTimers({ now: T1 });
        try {
            const store = storeWith(before ? map(before) : {});
            const undone = store.recordReview('en->ja', ID, Grade.Again);
            const { progress: replacement } = store.replaceReview(
                'en->ja',
                ID,
                { before, reviewedAt: undone.lastReviewedAt },
                Grade.Good,
            );
            expect(replacement.repetitions).toBe(undone.repetitions);
            expect(pickWinner(undone, replacement)).toBe(replacement);
            expect(pickWinner(replacement, undone)).toBe(replacement);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('mergeProgress', () => {
    it('unions keys and reports which local entries the remote lacks or loses to', () => {
        const localOnly = reviewed(T0, 1, 'yes-cat-01');
        const remoteOnly = reviewed(T0, 1, 'no-cat-01');
        const localNewer = reviewed(T2);
        const remoteOlder = reviewed(T0);

        const { merged, toPush } = mergeProgress(map(localOnly, localNewer), map(remoteOnly, remoteOlder));

        expect(Object.keys(merged).sort()).toEqual(
            [KEY, toProgressKey('en->ja', 'yes-cat-01'), toProgressKey('en->ja', 'no-cat-01')].sort(),
        );
        expect(merged[KEY]).toBe(localNewer);
        expect(toPush.map((e) => e.cardId).sort()).toEqual([ID, 'yes-cat-01']);
    });

    it('takes the remote entry when it wins and pushes nothing', () => {
        const remote = reviewed(T2);
        const { merged, toPush } = mergeProgress(map(reviewed(T0)), map(remote));
        expect(merged[KEY]).toBe(remote);
        expect(toPush).toEqual([]);
    });

    it('pushes nothing when both sides are identical', () => {
        const entry = reviewed(T1);
        expect(mergeProgress(map(entry), map({ ...entry })).toPush).toEqual([]);
    });
});
