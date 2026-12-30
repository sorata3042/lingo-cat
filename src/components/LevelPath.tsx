import { BookOpen, Clock, Flag, KeyRound, Library, Lock, Trophy } from 'lucide-react';
import type { ReactNode } from 'react';

import { getLanguage } from '@/data/languages';
import type { PairLevel } from '@/lib/pair';
import type { OpenPath, PairSection } from '@/lib/path';
import type { LevelProgressSummary } from '@/lib/srs';
import type { LanguageCode } from '@/types/card';

import { LevelIcon } from './LevelIcon';

interface LevelPathProps {
    sections: readonly PairSection[];
    /** Which levels and checkpoints are open; null (progress not loaded yet) shows everything open. */
    open: OpenPath | null;
    summaryFor: (level: PairLevel) => LevelProgressSummary;
    targetLang: LanguageCode;
    onLearn: (level: PairLevel) => void;
    onQuiz: (level: PairLevel) => void;
    /** Open the level's vocabulary gallery; `trigger` is the clicked button, refocused when the gallery closes. */
    onVocabulary: (level: PairLevel, trigger: HTMLElement) => void;
    onTestOutLevel: (level: PairLevel) => void;
    onTestOutSection: (section: PairSection) => void;
    onCheckpoint: (section: PairSection) => void;
}

const BUTTON =
    'inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 text-sm font-semibold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 sm:flex-none';
const PRIMARY = `${BUTTON} border-b-4 border-blue-800 bg-blue-600 py-2.5 text-white hover:bg-blue-700`;
const SECONDARY = `${BUTTON} border-2 border-blue-500 bg-surface py-2 pointer-coarse:min-h-11 text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/40`;

const CARD =
    'min-w-0 flex-1 rounded-md bg-surface p-4 shadow-md shadow-ink/10 dark:shadow-black/40 dark:ring-1 dark:ring-white/10 sm:p-5';
const LOCKED_CARD = 'min-w-0 flex-1 rounded-md border-2 border-ink/10 bg-ink/5 p-4 sm:p-5';

export function ComingSoonBadge() {
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
            <Clock size={12} aria-hidden /> Coming soon for this pair
        </span>
    );
}

/** The round marker on the path line. */
function Node({ tone, children }: { tone: string; children: ReactNode }) {
    return (
        // Opaque backing: the tones may be translucent, and the path line runs behind.
        <span aria-hidden className="z-10 h-12 w-12 shrink-0 rounded-full bg-white dark:bg-canvas">
            <span
                className={`inline-flex h-12 w-12 items-center justify-center rounded-full shadow-md ring-4 ring-white dark:shadow-black/40 dark:ring-canvas ${tone}`}
            >
                {children}
            </span>
        </span>
    );
}

/** The vertical path: difficulty sections of levels, opened in order, each ending in a checkpoint. */
export function LevelPath({ sections, open, summaryFor, targetLang, ...actions }: LevelPathProps) {
    // Playable levels in path order, across sections: a locked level names the one before it.
    const levels = sections.flatMap((section) => section.levels);

    return (
        <div className="flex flex-col gap-6">
            {sections.map((section) => (
                <section key={section.id} aria-labelledby={`section-${section.id}`} className="flex flex-col gap-3">
                    <h3 id={`section-${section.id}`} className="text-base font-extrabold text-ink">
                        {section.title}
                        {section.examLabel && (
                            <span className="font-semibold text-ink/60 dark:text-ink/70"> · {section.examLabel}</span>
                        )}
                    </h3>
                    <ol className="relative flex flex-col gap-4" aria-label={`Level path: ${section.title}`}>
                        {/* Path line connecting the level nodes */}
                        <span
                            aria-hidden
                            className="absolute top-6 bottom-6 left-6 w-1 -translate-x-1/2 rounded-full bg-ink/10"
                        />

                        {section.levels.map((level) => {
                            const previous = levels[levels.findIndex(({ id }) => id === level.id) - 1];
                            return (
                                <LevelItem
                                    key={level.id}
                                    level={level}
                                    lockedBehind={open && !open.levelIds.has(level.id) ? previous : undefined}
                                    summary={summaryFor(level)}
                                    targetLang={targetLang}
                                    {...actions}
                                />
                            );
                        })}

                        {section.upcoming.map((level) => (
                            <li key={level.id} className="relative flex gap-4">
                                <Node tone="bg-ink/10">
                                    <LevelIcon icon={level.icon} className="h-7 w-7 opacity-40 grayscale" />
                                </Node>
                                <article className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 rounded-md border-2 border-dashed border-ink/10 p-4 sm:p-5">
                                    <h4 className="font-bold text-ink/50 dark:text-ink/60">
                                        <span className="sr-only">Level {level.level}: </span>
                                        {level.title}
                                    </h4>
                                    <ComingSoonBadge />
                                </article>
                            </li>
                        ))}

                        {section.levels.length > 0 && (
                            <CheckpointItem
                                section={section}
                                locked={open !== null && !open.checkpointIds.has(section.id)}
                                onCheckpoint={actions.onCheckpoint}
                                onTestOutSection={actions.onTestOutSection}
                            />
                        )}
                    </ol>
                </section>
            ))}
        </div>
    );
}

type LevelItemProps = Pick<LevelPathProps, 'targetLang' | 'onLearn' | 'onQuiz' | 'onVocabulary' | 'onTestOutLevel'> & {
    level: PairSection['levels'][number];
    /** The level to finish first, when this one is locked. */
    lockedBehind: PairLevel | undefined;
    summary: LevelProgressSummary;
};

function LevelItem({ level, lockedBehind, summary, targetLang, ...actions }: LevelItemProps) {
    const learnedPct = (summary.learned / summary.total) * 100;
    const masteredPct = (summary.mastered / summary.total) * 100;
    const complete = summary.total > 0 && summary.mastered === summary.total;
    const locked = lockedBehind !== undefined;

    const vocabulary = (
        <button
            type="button"
            onClick={(event) => actions.onVocabulary(level, event.currentTarget)}
            data-vocabulary-level={level.id}
            className={SECONDARY}
        >
            <Library size={16} aria-hidden />
            Vocabulary ({level.cards.length})
        </button>
    );

    return (
        <li className="relative flex gap-4">
            {locked ? (
                <Node tone="bg-ink/10 text-ink/60 dark:text-ink/70">
                    <Lock size={20} />
                </Node>
            ) : complete ? (
                <Node tone="bg-blue-600 text-white">
                    <Trophy size={22} />
                </Node>
            ) : (
                <Node tone="bg-blue-100 dark:bg-blue-200">
                    <LevelIcon icon={level.icon} className="h-7 w-7" />
                </Node>
            )}

            <article className={locked ? LOCKED_CARD : CARD}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <h4 className={`text-lg font-bold ${locked ? 'text-ink/70' : 'text-ink'}`}>
                        <span className="sr-only">Level {level.level}: </span>
                        {level.title}
                    </h4>
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink/50 dark:text-ink/70">
                        Level {level.level}
                    </p>
                </div>

                <p
                    lang={targetLang}
                    className={`mt-1 truncate text-sm text-ink/60 dark:text-ink/70 ${getLanguage(targetLang).fontClass}`}
                >
                    {level.cards.map((c) => c.target.text).join(' · ')}
                </p>

                {locked ? (
                    <p className="mt-3 flex items-start gap-1.5 text-sm font-semibold text-ink/70">
                        {/* Centred on the first line when the text wraps. */}
                        <Lock size={14} aria-hidden className="mt-[3px] shrink-0" />
                        <span>
                            Finish Level {lockedBehind.level} to open this level, or test out if you already know it
                        </span>
                    </p>
                ) : (
                    <div className="mt-3">
                        <div
                            className="relative h-2.5 w-full overflow-hidden rounded-full bg-ink/10"
                            role="progressbar"
                            aria-label={`Level ${level.level} progress`}
                            aria-valuemin={0}
                            aria-valuemax={summary.total}
                            aria-valuenow={summary.learned}
                        >
                            <div
                                className="absolute inset-y-0 left-0 rounded-full bg-blue-200 dark:bg-blue-800"
                                style={{ width: `${learnedPct}%` }}
                            />
                            <div
                                className="absolute inset-y-0 left-0 rounded-full bg-blue-500"
                                style={{ width: `${masteredPct}%` }}
                            />
                        </div>
                        <p className="mt-1.5 text-xs text-ink/60">
                            {summary.learned}/{summary.total} learned · {summary.mastered} mastered
                            {summary.due > 0 && (
                                <span className="font-semibold text-sky-600 dark:text-sky-400">
                                    {' '}
                                    · {summary.due} due
                                </span>
                            )}
                        </p>
                    </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                    {locked ? (
                        <button type="button" onClick={() => actions.onTestOutLevel(level)} className={SECONDARY}>
                            <KeyRound size={16} aria-hidden />
                            Test out<span className="sr-only"> of Level {level.level}</span>
                        </button>
                    ) : (
                        <>
                            <button type="button" onClick={() => actions.onLearn(level)} className={PRIMARY}>
                                <BookOpen size={16} aria-hidden />
                                Learn ({level.cards.length})
                            </button>
                            <button type="button" onClick={() => actions.onQuiz(level)} className={SECONDARY}>
                                Quiz
                            </button>
                        </>
                    )}
                    {vocabulary}
                </div>
            </article>
        </li>
    );
}

function CheckpointItem({
    section,
    locked,
    onCheckpoint,
    onTestOutSection,
}: Pick<LevelPathProps, 'onCheckpoint' | 'onTestOutSection'> & { section: PairSection; locked: boolean }) {
    return (
        <li className="relative flex gap-4">
            <Node tone={locked ? 'bg-ink/10 text-ink/60 dark:text-ink/70' : 'bg-blue-700 text-white'}>
                <Flag size={20} />
            </Node>
            <article className={locked ? LOCKED_CARD : CARD}>
                <h4 className={`text-lg font-bold ${locked ? 'text-ink/70' : 'text-ink'}`}>
                    {section.title} checkpoint
                </h4>
                <p className="mt-1 text-sm text-ink/70">
                    {locked
                        ? 'Learn every level above to open it, or test out of them all now.'
                        : 'A graded quiz on a mix of cards from this section.'}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                    {locked ? (
                        <button type="button" onClick={() => onTestOutSection(section)} className={SECONDARY}>
                            <KeyRound size={16} aria-hidden />
                            Test out of {section.title}
                        </button>
                    ) : (
                        <button type="button" onClick={() => onCheckpoint(section)} className={PRIMARY}>
                            <Flag size={16} aria-hidden />
                            Take checkpoint
                        </button>
                    )}
                </div>
            </article>
        </li>
    );
}
