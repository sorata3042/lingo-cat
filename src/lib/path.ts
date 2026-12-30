/**
 * Path rules for one language pair: which levels and checkpoints are open, and which cards a checkpoint or a
 * test-out asks. Everything is derived from progress (which syncs), so unlocks need no storage of their own.
 * Pure functions; randomness is injected (`rng`).
 */
import type { LevelIcon } from '@/data/levelIcons';
import type { PairKey, ProgressMap, SectionInfo } from '@/types/card';

import { localize, toPairKey, type PairCard, type PairLevel, type PairSyllabus, type UpcomingLevel } from './pair';
import { shuffle, type Rng } from './quiz';
import type { SessionRoute } from './sessionUrl';
import { getPairProgress } from './srs';

/** Most cards one checkpoint or section test-out asks. */
export const CHECKPOINT_SIZE = 15;

/** A difficulty section resolved for one pair. */
export interface PairSection {
    id: string;
    title: string;
    /** Approximate exam level of the language being learned, e.g. "≈ JLPT N5". */
    examLabel: string | null;
    /** Playable levels, in path order. */
    levels: (PairLevel & { icon: LevelIcon })[];
    /** Levels with no cards for the pair yet, in path order. */
    upcoming: (UpcomingLevel & { icon: LevelIcon })[];
}

export interface OpenPath {
    levelIds: ReadonlySet<string>;
    /** Sections whose checkpoint is open. */
    checkpointIds: ReadonlySet<string>;
}

/** Group a pair's syllabus into the sections of `content/levels.json`. */
export function buildPairPath(sections: readonly SectionInfo[], syllabus: PairSyllabus): PairSection[] {
    const { source, target } = syllabus.pair;
    const playable = new Map(syllabus.levels.map((level) => [level.id, level]));
    const upcoming = new Map(syllabus.upcoming.map((level) => [level.id, level]));
    return sections.map((section) => ({
        id: section.id,
        title: localize(section.title, source) ?? section.id,
        examLabel: section.examLabels[target] ?? null,
        levels: section.levels.flatMap(({ id, icon }) => {
            const level = playable.get(id);
            return level ? [{ ...level, icon }] : [];
        }),
        upcoming: section.levels.flatMap(({ id, icon }) => {
            const level = upcoming.get(id);
            return level ? [{ ...level, icon }] : [];
        }),
    }));
}

/**
 * A level is open when it is the pair's first playable one, when any of its cards has progress, or when every card of
 * the previous playable level (also across sections) has progress. A checkpoint is open when every card of its
 * section's playable levels has progress; a section with no playable level has none.
 */
export function getOpenPath(path: readonly PairSection[], progress: ProgressMap, pairKey: PairKey): OpenPath {
    const isTracked = (card: PairCard) => getPairProgress(progress, pairKey, card.id) !== undefined;
    const isLearned = (level: PairLevel) => level.cards.every(isTracked);

    const levels = path.flatMap((section) => section.levels);
    const open = levels.filter((level, i) => i === 0 || level.cards.some(isTracked) || isLearned(levels[i - 1]));
    const checkpoints = path.filter((section) => section.levels.length > 0 && section.levels.every(isLearned));
    return {
        levelIds: new Set(open.map((level) => level.id)),
        checkpointIds: new Set(checkpoints.map((section) => section.id)),
    };
}

/** Up to `size` random cards, taking one from each group in turn so every group gets a fair share. */
function sampleEvenly(groups: readonly (readonly PairCard[])[], size: number, rng: Rng): PairCard[] {
    const decks = shuffle(groups, rng).map((cards) => shuffle(cards, rng));
    const rounds = Math.max(0, ...decks.map((deck) => deck.length));
    return Array.from({ length: rounds }, (_, round) => decks.flatMap((deck) => deck.slice(round, round + 1)))
        .flat()
        .slice(0, size);
}

/** The cards one checkpoint asks: up to `CHECKPOINT_SIZE`, spread evenly over the section's levels. */
export function pickCheckpointCards(section: Pick<PairSection, 'levels'>, rng: Rng): PairCard[] {
    return sampleEvenly(
        section.levels.map((level) => level.cards),
        CHECKPOINT_SIZE,
        rng,
    );
}

/**
 * The cards a test-out asks, only ever ones without progress: all of them for a single level, up to
 * `CHECKPOINT_SIZE` spread evenly over the levels of a section.
 */
export function pickTestOutCards(
    levels: readonly PairLevel[],
    progress: ProgressMap,
    pairKey: PairKey,
    rng: Rng,
): PairCard[] {
    const untracked = levels.map((level) =>
        level.cards.filter((card) => getPairProgress(progress, pairKey, card.id) === undefined),
    );
    return sampleEvenly(untracked, levels.length === 1 ? Infinity : CHECKPOINT_SIZE, rng);
}

/**
 * Why `route` can't be started right now, as a toast: a locked level or checkpoint, or a test-out of something that is
 * already open. Null when it can. `path` must be built for the route's own pair, and the route already validated by
 * `parseSessionUrl`.
 */
export function closedRouteReason(
    route: SessionRoute,
    path: readonly PairSection[],
    progress: ProgressMap,
): string | null {
    if (!('levelId' in route || 'sectionId' in route)) return null;
    const open = getOpenPath(path, progress, toPairKey(route.pair));
    const isTestOut = route.view === 'testout';

    if ('sectionId' in route) {
        const section = path.find(({ id }) => id === route.sectionId);
        if (!section || open.checkpointIds.has(section.id) !== isTestOut) return null;
        return isTestOut
            ? `The ${section.title} checkpoint is already open, so we took you home.`
            : `The ${section.title} checkpoint is still locked, so we took you home. ` +
                  `Finish its levels or test out of ${section.title} to open it.`;
    }

    const levels = path.flatMap((section) => section.levels);
    const index = levels.findIndex(({ id }) => id === route.levelId);
    if (index === -1 || open.levelIds.has(route.levelId) !== isTestOut) return null;
    const name = `Level ${levels[index].level}`;
    // A locked level always has one before it: the first playable level is open.
    return isTestOut
        ? `${name} is already open, so we took you home.`
        : `${name} is still locked, so we took you home. ` +
              `Finish Level ${levels[index - 1].level} or test out of ${name} to open it.`;
}
