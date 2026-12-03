import { BookOpen, Clock, Library, Trophy } from 'lucide-react';

import { getLanguage } from '@/data/languages';
import type { PairLevel, UpcomingLevel } from '@/lib/pair';
import type { LevelProgressSummary } from '@/lib/srs';
import type { LanguageCode } from '@/types/card';

export interface LevelPathItem {
    level: PairLevel;
    summary: LevelProgressSummary;
}

interface LevelPathProps {
    items: LevelPathItem[];
    /** Syllabus levels not yet translated for this pair. */
    upcoming: UpcomingLevel[];
    targetLang: LanguageCode;
    onLearn: (level: PairLevel) => void;
    onQuiz: (level: PairLevel) => void;
    /** Open the level's vocabulary gallery; `trigger` is the clicked button, refocused when the gallery closes. */
    onVocabulary: (level: PairLevel, trigger: HTMLElement) => void;
}

const NODE_TONES = ['bg-blue-400', 'bg-blue-500', 'bg-blue-600', 'bg-blue-700'];

export function ComingSoonBadge() {
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
            <Clock size={12} aria-hidden /> Coming soon for this pair
        </span>
    );
}

/** Continuous vertical path of 8-card levels. All available levels are unlocked. */
export function LevelPath({ items, upcoming, targetLang, onLearn, onQuiz, onVocabulary }: LevelPathProps) {
    const targetFont = getLanguage(targetLang).fontClass;

    return (
        <ol className="relative flex flex-col gap-4" aria-label="Level path">
            {/* Path line connecting the level nodes */}
            <span aria-hidden className="absolute top-6 bottom-6 left-6 w-1 -translate-x-1/2 rounded-full bg-ink/10" />

            {items.map(({ level, summary }, index) => {
                const learnedPct = (summary.learned / summary.total) * 100;
                const masteredPct = (summary.mastered / summary.total) * 100;
                const complete = summary.total > 0 && summary.mastered === summary.total;
                const tone = NODE_TONES[index % NODE_TONES.length];

                return (
                    <li key={level.level} className="relative flex gap-4">
                        <span
                            className={`z-10 inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-extrabold text-white shadow-md ring-4 ring-white dark:shadow-black/40 dark:ring-canvas ${tone}`}
                            aria-hidden
                        >
                            {complete ? <Trophy size={22} /> : level.level}
                        </span>

                        <article className="min-w-0 flex-1 rounded-md bg-surface p-4 shadow-md shadow-ink/10 dark:shadow-black/40 dark:ring-1 dark:ring-white/10 sm:p-5">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                                <h3 className="text-lg font-bold text-ink">
                                    <span className="sr-only">Level {level.level}: </span>
                                    {level.title}
                                </h3>
                                <p className="text-xs font-semibold uppercase tracking-wide text-ink/50 dark:text-ink/70">
                                    Level {level.level}
                                </p>
                            </div>

                            <p lang={targetLang} className={`mt-1 truncate text-sm text-ink/60 ${targetFont}`}>
                                {level.cards.map((c) => c.target.text).join(' · ')}
                            </p>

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

                            <div className="mt-4 flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => onLearn(level)}
                                    className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md border-b-4 border-blue-800 bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 sm:flex-none"
                                >
                                    <BookOpen size={16} aria-hidden />
                                    Learn ({level.cards.length})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onQuiz(level)}
                                    className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md border-2 border-blue-500 bg-surface px-4 py-2 pointer-coarse:min-h-11 text-sm font-semibold text-blue-600 transition hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/40 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 sm:flex-none"
                                >
                                    Quiz
                                </button>
                                <button
                                    type="button"
                                    onClick={(event) => onVocabulary(level, event.currentTarget)}
                                    data-vocabulary-level={level.id}
                                    className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md border-2 border-blue-500 bg-surface px-4 py-2 pointer-coarse:min-h-11 text-sm font-semibold text-blue-600 transition hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/40 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 sm:flex-none"
                                >
                                    <Library size={16} aria-hidden />
                                    Vocabulary ({level.cards.length})
                                </button>
                            </div>
                        </article>
                    </li>
                );
            })}

            {upcoming.map((level) => (
                <li key={level.level} className="relative flex gap-4">
                    <span
                        className="z-10 inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink/15 text-lg font-extrabold text-white ring-4 ring-white dark:ring-canvas"
                        aria-hidden
                    >
                        {level.level}
                    </span>
                    <article className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 rounded-md border-2 border-dashed border-ink/10 p-4 sm:p-5">
                        <h3 className="font-bold text-ink/50 dark:text-ink/60">
                            <span className="sr-only">Level {level.level}: </span>
                            {level.title}
                        </h3>
                        <ComingSoonBadge />
                    </article>
                </li>
            ))}
        </ol>
    );
}
