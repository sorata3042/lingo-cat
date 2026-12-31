'use client';

import { BookOpen, Clock, KeyRound } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

import type { PairLevel } from '@/lib/pair';
import { pickLearnCards, type OpenPath, type PairSection } from '@/lib/path';
import { summarizeCards, type LevelProgressSummary } from '@/lib/srs';
import type { PairKey, ProgressMap } from '@/types/card';

import { keepFocusOnRemoval } from './focusFallback';
import { LevelIcon } from './LevelIcon';
import { NodePopover } from './NodePopover';
import { useDismiss } from './useDismiss';

interface LevelPathProps {
    path: readonly PairSection[];
    section: PairSection;
    open: OpenPath | null;
    progress: ProgressMap;
    pairKey: PairKey;
    now: Date;
    nextSection: PairSection | undefined;
    onShowSection: (sectionId: string) => void;
    onLearn: (level: PairLevel) => void;
    onQuiz: (level: PairLevel) => void;
    onVocabulary: (level: PairLevel, trigger: HTMLElement) => void;
    onTestOutLevel: (level: PairLevel) => void;
    onTestOutSection: (section: PairSection) => void;
    onCheckpoint: (section: PairSection) => void;
}

type Align = 'left' | 'center' | 'right';

const BUTTON =
    'inline-flex min-h-11.5 flex-1 items-center justify-center gap-2 rounded-md px-3 text-[0.9375rem] font-bold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40';
const GREEN = `${BUTTON} border-b-4 border-green-800 bg-green-700 text-white hover:bg-green-800`;
const OUTLINE = `${BUTTON} border-2 border-blue-500 bg-surface text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/40`;
const DETAIL = 'mt-1 text-sm text-ink/70';

const LOCKED_FACE =
    'bg-[#ecebee] shadow-[inset_0_-5px_0_#d5d3d8] dark:bg-[#243146] dark:shadow-[inset_0_-5px_0_#1a2537]';
const OPEN_FACE = 'bg-blue-100 shadow-[inset_0_-5px_0_#a9c8f8] dark:bg-blue-200 dark:shadow-[inset_0_-5px_0_#7fa9e6]';
const GOLD_FACE = 'bg-amber-200 shadow-[inset_0_-5px_0_#f5b93a]';
const BADGE =
    'absolute right-0 bottom-0.5 grid h-8 w-8 place-items-center rounded-full border-3 border-canvas text-[0.9375rem] font-extrabold';
const RING_LENGTH = 2 * Math.PI * 43;

export function ComingSoonBadge() {
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
            <Clock size={12} aria-hidden /> Coming soon for this pair
        </span>
    );
}

/** Rows alternate 1, 2, 1, 2…; a node with no partner is centred. */
function alignOf(index: number, count: number): Align {
    if (index % 3 === 0 || (index % 3 === 1 && index === count - 1)) return 'center';
    return index % 3 === 1 ? 'left' : 'right';
}

function Ring({ learned, total, gold }: { learned: number; total: number; gold: boolean }) {
    return (
        <svg viewBox="0 0 96 96" aria-hidden className="absolute inset-0 -rotate-90 fill-none stroke-[7]">
            <circle cx="48" cy="48" r="43" className="stroke-ink/10" />
            {learned > 0 && (
                <circle
                    cx="48"
                    cy="48"
                    r="43"
                    strokeLinecap="round"
                    strokeDasharray={`${(RING_LENGTH * learned) / total} ${RING_LENGTH}`}
                    className={gold ? 'stroke-amber-500' : 'stroke-blue-500'}
                />
            )}
        </svg>
    );
}

interface TreeNodeProps {
    id: string;
    align: Align;
    label: string;
    unit?: number;
    title: string;
    expanded: boolean;
    onToggle: () => void;
    onClose: () => void;
    disc: ReactNode;
    comingSoon?: boolean;
    muted?: boolean;
    vocabularyId?: string;
    children: ReactNode;
}

function TreeNode({
    id,
    align,
    label,
    unit,
    title,
    expanded,
    onToggle,
    onClose,
    disc,
    comingSoon = false,
    muted = false,
    vocabularyId,
    children,
}: TreeNodeProps) {
    const itemRef = useRef<HTMLLIElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);

    useDismiss(expanded, itemRef, (restoreFocus) => {
        onClose();
        if (restoreFocus) buttonRef.current?.focus();
    });

    return (
        <li
            ref={itemRef}
            data-node={id}
            className={`relative flex min-w-0 justify-center ${align === 'center' ? 'col-span-2' : ''}`}
        >
            <button
                ref={buttonRef}
                type="button"
                onClick={onToggle}
                aria-label={label}
                aria-expanded={expanded}
                data-vocabulary-level={vocabularyId}
                className={`flex scroll-mt-24 flex-col items-center self-start rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40 ${
                    align === 'center' ? 'w-[46%]' : 'w-full'
                }`}
            >
                {disc}
                <span className={`flex w-full flex-col items-center px-1 ${expanded ? 'invisible' : ''}`}>
                    {comingSoon ? (
                        <span className="mt-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                            Coming soon
                        </span>
                    ) : (
                        unit !== undefined && <span className="mt-0.5 text-xs font-bold text-ink/70">Unit {unit}</span>
                    )}
                    <span
                        className={`w-full text-[0.9375rem] leading-tight font-bold text-balance break-words ${muted ? 'text-ink/70' : 'text-ink'}`}
                    >
                        {title}
                    </span>
                </span>
            </button>
            {expanded && children}
        </li>
    );
}

function Disc({ face, square = false, children }: { face: string; square?: boolean; children: ReactNode }) {
    return (
        <span aria-hidden className="relative grid h-24 w-24 place-items-center">
            <span
                className={`grid h-18 w-18 place-items-center ${square ? 'rounded-[1.375rem]' : 'rounded-full'} ${face}`}
            />
            {children}
        </span>
    );
}

const ART = 'absolute top-1/2 left-1/2 h-10.5 w-10.5 -translate-x-1/2 -translate-y-[calc(50%+2px)]';

const LockBadge = () => (
    <span className={`${BADGE} bg-[#ecebee] dark:bg-[#243146]`}>
        <LevelIcon icon="locked" className="h-5 w-5 grayscale" />
    </span>
);

function unitLabel(summary: LevelProgressSummary): string {
    const learned = `${summary.learned} of ${summary.total} learned`;
    if (summary.mastered === summary.total) return `${learned}, all mastered`;
    return summary.mastered > 0 ? `${learned}, ${summary.mastered} mastered` : learned;
}

export function LevelPath({
    path,
    section,
    open,
    progress,
    pairKey,
    now,
    nextSection,
    onShowSection,
    ...actions
}: LevelPathProps) {
    const [openId, setOpenId] = useState<string | null>(null);
    const playable = path.flatMap(({ levels }) => levels);
    const count = section.levels.length + section.upcoming.length;
    const toggle = (id: string) => setOpenId((current) => (current === id ? null : id));
    const close = (id: string) => setOpenId((current) => (current === id ? null : current));
    const checkpointTitle = `${section.title} checkpoint`;
    const checkpointLocked = open !== null && !open.checkpointIds.has(section.id);

    return (
        <div className="flex flex-col items-center gap-6 pt-2">
            <ol
                aria-label={`Level path: ${section.title}`}
                className="@container grid w-full max-w-110 grid-cols-2 gap-x-2 gap-y-5"
            >
                {section.levels.map((level, i) => {
                    const summary = summarizeCards(
                        progress,
                        pairKey,
                        level.cards.map((c) => c.id),
                        now,
                    );
                    const locked = open !== null && !open.levelIds.has(level.id);
                    const gold = !locked && summary.mastered === summary.total;
                    const align = alignOf(i, count);
                    return (
                        <TreeNode
                            key={level.id}
                            id={level.id}
                            vocabularyId={level.id}
                            align={align}
                            unit={level.level}
                            title={level.title}
                            label={`Unit ${level.level}: ${level.title}, ${locked ? 'locked' : unitLabel(summary)}`}
                            muted={locked}
                            expanded={openId === level.id}
                            onToggle={() => toggle(level.id)}
                            onClose={() => close(level.id)}
                            disc={
                                <Disc face={locked ? LOCKED_FACE : gold ? GOLD_FACE : OPEN_FACE}>
                                    {!locked && <Ring learned={summary.learned} total={summary.total} gold={gold} />}
                                    <LevelIcon
                                        icon={level.icon}
                                        className={`${ART} ${locked ? 'opacity-45 grayscale' : ''}`}
                                    />
                                    {locked ? (
                                        <LockBadge />
                                    ) : gold ? (
                                        <span className={`${BADGE} bg-amber-50 ring-2 ring-amber-500 ring-inset`}>
                                            <LevelIcon icon="trophy" className="h-5 w-5" />
                                        </span>
                                    ) : (
                                        summary.mastered > 0 && (
                                            <span className={`${BADGE} bg-amber-400 text-amber-950`}>
                                                {summary.mastered}
                                            </span>
                                        )
                                    )}
                                </Disc>
                            }
                        >
                            {(() => {
                                const vocabulary = (
                                    <button
                                        type="button"
                                        onClick={(event) => {
                                            const icon = event.currentTarget.closest('li')?.querySelector('button');
                                            setOpenId(null);
                                            if (icon) actions.onVocabulary(level, icon);
                                        }}
                                        className={OUTLINE}
                                    >
                                        Vocabulary
                                    </button>
                                );
                                const previous = playable[playable.findIndex(({ id }) => id === level.id) - 1];
                                return (
                                    <NodePopover unit={level.level} title={level.title} align={align}>
                                        <p className={DETAIL}>
                                            {locked && previous ? (
                                                `Finish Unit ${previous.level} to open this one, or test out if you already know it.`
                                            ) : (
                                                <>
                                                    {summary.learned}/{summary.total} learned · {summary.mastered}{' '}
                                                    mastered
                                                    {summary.due > 0 && (
                                                        <span className="font-bold text-blue-600 dark:text-blue-400">
                                                            {' '}
                                                            · {summary.due} due
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                        </p>
                                        <div className="mt-3.5 flex gap-2">
                                            {locked ? (
                                                <button
                                                    type="button"
                                                    onClick={() => actions.onTestOutLevel(level)}
                                                    className={OUTLINE}
                                                >
                                                    <KeyRound size={18} aria-hidden />
                                                    Test out
                                                </button>
                                            ) : summary.learned === summary.total ? (
                                                <button
                                                    type="button"
                                                    onClick={() => actions.onQuiz(level)}
                                                    className={GREEN}
                                                >
                                                    Quiz
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => actions.onLearn(level)}
                                                    className={GREEN}
                                                >
                                                    <BookOpen size={18} aria-hidden />
                                                    Learn ({pickLearnCards(level, progress, pairKey).length})
                                                </button>
                                            )}
                                            {vocabulary}
                                        </div>
                                    </NodePopover>
                                );
                            })()}
                        </TreeNode>
                    );
                })}

                {section.upcoming.map((level, i) => {
                    const align = alignOf(section.levels.length + i, count);
                    return (
                        <TreeNode
                            key={level.id}
                            id={level.id}
                            align={align}
                            title={level.title}
                            label={`Unit ${level.level}: ${level.title}, coming soon`}
                            comingSoon
                            muted
                            expanded={openId === level.id}
                            onToggle={() => toggle(level.id)}
                            onClose={() => close(level.id)}
                            disc={
                                <Disc face={LOCKED_FACE}>
                                    <LevelIcon icon={level.icon} className={`${ART} opacity-30 grayscale`} />
                                </Disc>
                            }
                        >
                            <NodePopover unit={level.level} title={level.title} align={align}>
                                <p className={DETAIL}>Coming soon for this pair</p>
                            </NodePopover>
                        </TreeNode>
                    );
                })}

                {section.levels.length > 0 && (
                    <TreeNode
                        id={`checkpoint:${section.id}`}
                        align="center"
                        title={checkpointTitle}
                        label={`${checkpointTitle}, ${checkpointLocked ? 'locked' : 'open'}`}
                        muted={checkpointLocked}
                        expanded={openId === `checkpoint:${section.id}`}
                        onToggle={() => toggle(`checkpoint:${section.id}`)}
                        onClose={() => close(`checkpoint:${section.id}`)}
                        disc={
                            <Disc face={checkpointLocked ? LOCKED_FACE : OPEN_FACE} square>
                                <LevelIcon
                                    icon="chequered-flag"
                                    className={`${ART} ${checkpointLocked ? 'opacity-45 grayscale' : ''}`}
                                />
                                {checkpointLocked && <LockBadge />}
                            </Disc>
                        }
                    >
                        <NodePopover title={checkpointTitle} align="center">
                            <p className={DETAIL}>
                                {checkpointLocked
                                    ? 'Learn every unit above to open it, or test out of them all now.'
                                    : 'A graded quiz on a mix of cards from this section.'}
                            </p>
                            <div className="mt-3.5 flex gap-2">
                                {checkpointLocked ? (
                                    <button
                                        type="button"
                                        onClick={() => actions.onTestOutSection(section)}
                                        className={OUTLINE}
                                    >
                                        <KeyRound size={18} aria-hidden />
                                        Test out of {section.title}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => actions.onCheckpoint(section)}
                                        className={GREEN}
                                    >
                                        Take checkpoint
                                    </button>
                                )}
                            </div>
                        </NodePopover>
                    </TreeNode>
                )}
            </ol>

            {nextSection && (
                <button
                    ref={keepFocusOnRemoval}
                    type="button"
                    onClick={() => onShowSection(nextSection.id)}
                    className={`${OUTLINE} flex-none px-6`}
                >
                    Go to {nextSection.title}
                </button>
            )}
        </div>
    );
}
