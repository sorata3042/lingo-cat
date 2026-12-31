import type { LevelIcon } from '@/data/levelIcons';
import type { PairKey, ProgressMap, SectionInfo } from '@/types/card';

import { localize, toPairKey, type PairCard, type PairLevel, type PairSyllabus, type UpcomingLevel } from './pair';
import { shuffle, type Rng } from './quiz';
import type { SessionRoute } from './sessionUrl';
import { getPairProgress } from './srs';

export const CHECKPOINT_SIZE = 15;
const LEARN_ALL_LIMIT = 8;
const LEARN_BATCH_SIZE = 5;

export interface PairSection {
    id: string;
    title: string;
    examLabel: string | null;
    firstUnit: number;
    lastUnit: number;
    levels: (PairLevel & { icon: LevelIcon })[];
    upcoming: (UpcomingLevel & { icon: LevelIcon })[];
}

export interface OpenPath {
    levelIds: ReadonlySet<string>;
    checkpointIds: ReadonlySet<string>;
}

export function buildPairPath(sections: readonly SectionInfo[], syllabus: PairSyllabus): PairSection[] {
    const { source, target } = syllabus.pair;
    const playable = new Map(syllabus.levels.map((level) => [level.id, level]));
    const upcoming = new Map(syllabus.upcoming.map((level) => [level.id, level]));
    const unitsThrough = (count: number) =>
        sections.slice(0, count).reduce((units, section) => units + section.levels.length, 0);
    return sections.map((section, i) => ({
        id: section.id,
        firstUnit: unitsThrough(i) + 1,
        lastUnit: unitsThrough(i + 1),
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

export function pickLearnCards(level: PairLevel, progress: ProgressMap, pairKey: PairKey): PairCard[] {
    if (level.cards.length <= LEARN_ALL_LIMIT) return level.cards;
    const unlearned = level.cards.filter((card) => getPairProgress(progress, pairKey, card.id) === undefined);
    return unlearned.length > 0 ? unlearned.slice(0, LEARN_BATCH_SIZE) : level.cards;
}

function isStarted(section: PairSection, progress: ProgressMap, pairKey: PairKey): boolean {
    return section.levels.some((level) =>
        level.cards.some((card) => getPairProgress(progress, pairKey, card.id) !== undefined),
    );
}

export function getCurrentSectionId(
    path: readonly PairSection[],
    progress: ProgressMap,
    pairKey: PairKey,
): string | null {
    const started = path.findLast((section) => isStarted(section, progress, pairKey));
    const current = started ?? path.find((section) => section.levels.length > 0) ?? path[0];
    return current?.id ?? null;
}

/** The photos of every section the learner is looking at or has progress in, whose cards can come up in a review. */
export function getOpenedPhotos(
    path: readonly PairSection[],
    progress: ProgressMap,
    pairKey: PairKey,
    shownSectionId: string | null,
): string[] {
    return path
        .filter((section) => section.id === shownSectionId || isStarted(section, progress, pairKey))
        .flatMap((section) => section.levels.flatMap((level) => level.cards.map((card) => card.imageUrl)));
}

function sampleEvenly(groups: readonly (readonly PairCard[])[], size: number, rng: Rng): PairCard[] {
    const decks = shuffle(groups, rng).map((cards) => shuffle(cards, rng));
    const rounds = Math.max(0, ...decks.map((deck) => deck.length));
    return Array.from({ length: rounds }, (_, round) => decks.flatMap((deck) => deck.slice(round, round + 1)))
        .flat()
        .slice(0, size);
}

export function pickCheckpointCards(section: Pick<PairSection, 'levels'>, rng: Rng): PairCard[] {
    return sampleEvenly(
        section.levels.map((level) => level.cards),
        CHECKPOINT_SIZE,
        rng,
    );
}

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
                  `Finish its units or test out of ${section.title} to open it.`;
    }

    const levels = path.flatMap((section) => section.levels);
    const index = levels.findIndex(({ id }) => id === route.levelId);
    if (index === -1 || open.levelIds.has(route.levelId) !== isTestOut) return null;
    const name = `Unit ${levels[index].level}`;
    return isTestOut
        ? `${name} is already open, so we took you home.`
        : `${name} is still locked, so we took you home. ` +
              `Finish Unit ${levels[index - 1].level} or test out of ${name} to open it.`;
}
