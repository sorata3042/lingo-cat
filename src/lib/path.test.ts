import { describe, expect, it } from 'vitest';

import type { ConceptCard, PairKey, ProgressMap, SectionInfo } from '@/types/card';

import { buildPairSyllabus, toProgressKey, type LanguagePair } from './pair';
import {
    buildPairPath,
    CHECKPOINT_SIZE,
    closedRouteReason,
    getCurrentSectionId,
    getOpenedPhotos,
    getOpenPath,
    pickCheckpointCards,
    pickLearnCards,
    pickTestOutCards,
} from './path';
import type { SessionRoute } from './sessionUrl';
import { createProgress } from './srs';

const enJa: LanguagePair = { source: 'en', target: 'ja' };
const viJa: LanguagePair = { source: 'vi', target: 'ja' };
const NOW = new Date('2026-12-01T10:00:00.000Z');

function concepts(levelId: string, level: number, count: number, { ja = true, vi = false } = {}): ConceptCard[] {
    return Array.from({ length: count }, (_, i) => {
        const id = `${levelId}-${i}`;
        return {
            id,
            level,
            levelId,
            levelTitle: { en: levelId },
            imageUrl: `/cats/${id}.jpg`,
            translations: {
                en: { text: id },
                ...(ja ? { ja: { text: `日${id}` } } : {}),
                ...(vi ? { vi: { text: `v${id}` } } : {}),
            },
        };
    });
}

const CONCEPTS = [
    ...concepts('one', 1, 2),
    ...concepts('two', 2, 2, { vi: true }),
    ...concepts('three', 3, 2, { ja: false }),
    ...concepts('four', 4, 2),
    ...concepts('five', 5, 2, { vi: true }),
];

const SECTIONS: SectionInfo[] = [
    {
        id: 'first',
        title: { en: 'Beginner 1', vi: 'Sơ cấp 1' },
        examLabels: { ja: '≈ JLPT N5', en: '≈ CEFR A1' },
        levels: [
            { id: 'one', icon: 'waving-hand' },
            { id: 'two', icon: 'luggage' },
            { id: 'three', icon: 'hot-beverage' },
        ],
    },
    { id: 'second', title: { en: 'Beginner 2' }, examLabels: {}, levels: [{ id: 'four', icon: 'luggage' }] },
    { id: 'third', title: { en: 'Beginner 3' }, examLabels: {}, levels: [{ id: 'five', icon: 'luggage' }] },
];

const pathOf = (pair: LanguagePair) => buildPairPath(SECTIONS, buildPairSyllabus(CONCEPTS, pair));

function progressOf(ids: readonly string[], pairKey: PairKey = 'en->ja'): ProgressMap {
    return Object.fromEntries(ids.map((id) => [toProgressKey(pairKey, id), createProgress(pairKey, id, NOW)]));
}

function open(ids: readonly string[], pair = enJa, pairKey: PairKey = 'en->ja') {
    const { levelIds, checkpointIds } = getOpenPath(pathOf(pair), progressOf(ids), pairKey);
    return { levels: [...levelIds], checkpoints: [...checkpointIds] };
}

function seeded(seed: number) {
    let state = seed;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

describe('buildPairPath', () => {
    it('groups playable and upcoming levels by section, with their icons', () => {
        const path = pathOf(enJa);
        expect(
            path.map(({ id, levels, upcoming }) => [id, levels.map((l) => l.id), upcoming.map((l) => l.id)]),
        ).toEqual([
            ['first', ['one', 'two'], ['three']],
            ['second', ['four'], []],
            ['third', ['five'], []],
        ]);
        expect(path[0].levels[1]).toMatchObject({ level: 2, icon: 'luggage' });
        expect(path[0].levels[1].cards).toHaveLength(2);
        expect(path[0].upcoming[0]).toEqual({ id: 'three', level: 3, title: 'three', icon: 'hot-beverage' });
    });

    it('gives each section its range of unit numbers, counting upcoming ones', () => {
        expect(pathOf(enJa).map(({ firstUnit, lastUnit }) => [firstUnit, lastUnit])).toEqual([
            [1, 3],
            [4, 4],
            [5, 5],
        ]);
    });

    it('titles sections in the language spoken and labels them for the language learned', () => {
        expect(pathOf(viJa)[0]).toMatchObject({ title: 'Sơ cấp 1', examLabel: '≈ JLPT N5' });
        expect(pathOf({ source: 'ja', target: 'vi' })[0]).toMatchObject({ title: 'Beginner 1', examLabel: null });
    });
});

describe('getOpenPath', () => {
    it('opens only the first playable level on a fresh device', () => {
        expect(open([])).toEqual({ levels: ['one'], checkpoints: [] });
        expect(open([], viJa, 'vi->ja')).toEqual({ levels: ['two'], checkpoints: [] });
    });

    it('opens a level once every card of the previous one has progress', () => {
        expect(open(['one-0']).levels).toEqual(['one']);
        expect(open(['one-0', 'one-1']).levels).toEqual(['one', 'two']);
    });

    it('keeps a level with any progress open, without opening the next', () => {
        expect(open(['four-0']).levels).toEqual(['one', 'four']);
    });

    it('skips upcoming levels, also across sections', () => {
        expect(open(['two-0', 'two-1']).levels).toEqual(['one', 'two', 'four']);
        const vi = getOpenPath(pathOf(viJa), progressOf(['two-0', 'two-1'], 'vi->ja'), 'vi->ja');
        expect([...vi.levelIds]).toEqual(['two', 'five']);
    });

    it('ignores progress of another pair', () => {
        expect(open(['two-0', 'two-1'], viJa, 'vi->ja')).toEqual({ levels: ['two'], checkpoints: [] });
    });

    it('opens a checkpoint once all playable levels of its section are learned', () => {
        expect(open(['one-0', 'one-1', 'two-0']).checkpoints).toEqual([]);
        expect(open(['one-0', 'one-1', 'two-0', 'two-1']).checkpoints).toEqual(['first']);
    });

    it('has no checkpoint for a section with no playable level', () => {
        const all = progressOf(['two-0', 'two-1', 'five-0', 'five-1'], 'vi->ja');
        expect([...getOpenPath(pathOf(viJa), all, 'vi->ja').checkpointIds]).toEqual(['first', 'third']);
    });
});

describe('card sampling', () => {
    const levelsOf = (...sizes: number[]) => {
        const all = sizes.flatMap((size, i) => concepts(`l${i}`, i + 1, size));
        const ids = sizes.map((_, i) => ({ id: `l${i}`, icon: 'luggage' as const }));
        const section = { id: 's', title: { en: 'S' }, examLabels: {}, levels: ids };
        return buildPairPath([section], buildPairSyllabus(all, enJa))[0].levels;
    };
    const countPerLevel = (cards: { level: number }[], levels: number) =>
        Array.from({ length: levels }, (_, i) => cards.filter((card) => card.level === i + 1).length);
    const seeds = Array.from({ length: 30 }, (_, i) => seeded(i));

    it('takes up to 15 distinct cards, spread evenly', () => {
        for (const rng of seeds) {
            const cards = pickCheckpointCards({ levels: levelsOf(8, 8, 8, 8) }, rng);
            expect(cards).toHaveLength(CHECKPOINT_SIZE);
            expect(new Set(cards.map((c) => c.id)).size).toBe(CHECKPOINT_SIZE);
            expect(countPerLevel(cards, 4).sort()).toEqual([3, 4, 4, 4]);
        }
    });

    it('fills up from larger levels when a small one runs out', () => {
        for (const rng of seeds) {
            expect(countPerLevel(pickCheckpointCards({ levels: levelsOf(3, 12, 12) }, rng), 3)).toEqual([3, 6, 6]);
        }
    });

    it('takes every card when there are fewer than 15', () => {
        const cards = pickCheckpointCards({ levels: levelsOf(4, 5) }, seeded(1));
        expect(cards.map((c) => c.id).sort()).toEqual(
            levelsOf(4, 5)
                .flatMap((l) => l.cards.map((c) => c.id))
                .sort(),
        );
        expect(pickCheckpointCards({ levels: [] }, seeded(1))).toEqual([]);
    });

    it('varies with the generator', () => {
        const sample = (seed: number) =>
            pickCheckpointCards({ levels: levelsOf(12, 12) }, seeded(seed)).map((c) => c.id);
        expect(sample(1)).toEqual(sample(1));
        expect(sample(1)).not.toEqual(sample(2));
    });

    it('asks a level test-out for all its untracked cards', () => {
        const cards = pickTestOutCards(levelsOf(20), progressOf(['l0-3']), 'en->ja', seeded(1));
        expect(cards).toHaveLength(19);
        expect(cards.map((c) => c.id)).not.toContain('l0-3');
    });

    it('asks a section test-out for up to 15 untracked cards, spread evenly', () => {
        const tracked = progressOf(Array.from({ length: 7 }, (_, i) => `l0-${i}`));
        for (const rng of seeds) {
            const cards = pickTestOutCards(levelsOf(10, 10, 10), tracked, 'en->ja', rng);
            expect(countPerLevel(cards, 3)).toEqual([3, 6, 6]);
            expect(cards.some((c) => toProgressKey('en->ja', c.id) in tracked)).toBe(false);
        }
        expect(pickTestOutCards(levelsOf(4), progressOf(['l0-0'], 'vi->ja'), 'en->ja', seeded(1))).toHaveLength(4);
    });
});

describe('pickLearnCards', () => {
    const levelOf = (size: number) => buildPairSyllabus(concepts('long', 1, size), enJa).levels[0];
    const batch = (size: number, learned: number, pairKey: PairKey = 'en->ja') => {
        const tracked = progressOf(
            Array.from({ length: learned }, (_, i) => `long-${i}`),
            pairKey,
        );
        return pickLearnCards(levelOf(size), tracked, 'en->ja').map((c) => c.id);
    };
    const ids = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `long-${from + i}`);

    it('takes every card of a level with 8 or fewer, learned or not', () => {
        expect(batch(8, 0)).toEqual(ids(0, 8));
        expect(batch(8, 3)).toEqual(ids(0, 8));
    });

    it('takes the next 5 unlearned cards of a longer level, in order', () => {
        expect(batch(9, 0)).toEqual(ids(0, 5));
        expect(batch(12, 5)).toEqual(ids(5, 10));
        expect(batch(12, 10)).toEqual(ids(10, 12));
    });

    it('takes every card once all are learned', () => {
        expect(batch(12, 12)).toEqual(ids(0, 12));
    });

    it('ignores progress of another pair', () => {
        expect(batch(12, 5, 'vi->ja')).toEqual(ids(0, 5));
    });
});

describe('getCurrentSectionId', () => {
    const current = (ids: readonly string[], pair = enJa, pairKey: PairKey = 'en->ja') =>
        getCurrentSectionId(pathOf(pair), progressOf(ids, pairKey), pairKey);

    it('starts at the first section with playable levels', () => {
        expect(current([])).toBe('first');
        const later = buildPairPath(SECTIONS, buildPairSyllabus(concepts('four', 4, 2), enJa));
        expect(getCurrentSectionId(later, {}, 'en->ja')).toBe('second');
    });

    it('is the last section with any progress', () => {
        expect(current(['four-0'])).toBe('second');
        expect(current(['one-0', 'five-1'])).toBe('third');
    });

    it('ignores progress of another pair', () => {
        expect(getCurrentSectionId(pathOf(enJa), progressOf(['five-0'], 'vi->ja'), 'en->ja')).toBe('first');
    });

    it('falls back to the first section, or null without any', () => {
        const none = buildPairPath(SECTIONS, buildPairSyllabus([], enJa));
        expect(getCurrentSectionId(none, {}, 'en->ja')).toBe('first');
        expect(getCurrentSectionId([], {}, 'en->ja')).toBeNull();
    });
});

describe('getOpenedPhotos', () => {
    const photos = (ids: readonly string[], shown: string | null) =>
        getOpenedPhotos(pathOf(enJa), progressOf(ids), 'en->ja', shown);
    const FIRST = ['one-0', 'one-1', 'two-0', 'two-1'].map((id) => `/cats/${id}.jpg`);
    const SECOND = ['four-0', 'four-1'].map((id) => `/cats/${id}.jpg`);

    it('covers only the section on screen when nothing is learned', () => {
        expect(photos([], 'first')).toEqual(FIRST);
        expect(photos([], 'second')).toEqual(SECOND);
    });

    it('adds every section with progress, whose cards can come up in a review', () => {
        expect(photos(['one-0'], 'second')).toEqual([...FIRST, ...SECOND]);
    });

    it('is empty without a section', () => {
        expect(photos([], null)).toEqual([]);
    });
});

describe('closedRouteReason', () => {
    const reason = (route: SessionRoute, ids: readonly string[] = []) =>
        closedRouteReason(route, pathOf('pair' in route ? route.pair : enJa), progressOf(ids));
    const ONE_TWO = ['one-0', 'one-1', 'two-0', 'two-1'];

    it('lets home, review, tough and everything open through', () => {
        expect(reason({ view: 'home' })).toBeNull();
        expect(reason({ view: 'review', pair: enJa })).toBeNull();
        expect(reason({ view: 'tough', pair: enJa })).toBeNull();
        expect(reason({ view: 'learn', levelId: 'one', pair: enJa })).toBeNull();
        expect(reason({ view: 'quiz', levelId: 'two', pair: enJa }, ONE_TWO)).toBeNull();
        expect(reason({ view: 'checkpoint', sectionId: 'first', pair: enJa }, ONE_TWO)).toBeNull();
    });

    it('lets test-outs of locked levels and checkpoints through', () => {
        expect(reason({ view: 'testout', levelId: 'two', pair: enJa })).toBeNull();
        expect(reason({ view: 'testout', sectionId: 'first', pair: enJa })).toBeNull();
    });

    it.each(['learn', 'quiz'] as const)('names the playable level that opens a locked one (%s)', (view) => {
        expect(reason({ view, levelId: 'four', pair: enJa })).toBe(
            'Unit 4 is still locked, so we took you home. Finish Unit 2 or test out of Unit 4 to open it.',
        );
    });

    it('explains how to open a locked checkpoint', () => {
        expect(reason({ view: 'checkpoint', sectionId: 'first', pair: enJa })).toBe(
            'The Beginner 1 checkpoint is still locked, so we took you home. ' +
                'Finish its units or test out of Beginner 1 to open it.',
        );
    });

    it('rejects a test-out of something already open', () => {
        expect(reason({ view: 'testout', levelId: 'one', pair: enJa })).toBe(
            'Unit 1 is already open, so we took you home.',
        );
        expect(reason({ view: 'testout', sectionId: 'first', pair: enJa }, ONE_TWO)).toBe(
            'The Beginner 1 checkpoint is already open, so we took you home.',
        );
    });

    it("uses the route's own pair", () => {
        expect(reason({ view: 'learn', levelId: 'five', pair: viJa }, ONE_TWO)).toContain('Finish Unit 2');
    });
});
