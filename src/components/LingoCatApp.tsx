'use client';

import { Keyboard, RotateCcw, Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { getLanguage, LANGUAGES, languageLabel } from '@/data/languages';
import { useHotkeys } from '@/hooks/useHotkeys';
import { useLingoCat } from '@/hooks/useLingoCat';
import {
    buildPairSyllabus,
    hasPairCards,
    readingAid,
    type LanguagePair,
    type PairCard,
    type PairLevel,
} from '@/lib/pair';
import { buildQuiz, type QuizQuestion } from '@/lib/quiz';
import { getDueCardIds, summarizeCards } from '@/lib/srs';
import { computeStreak } from '@/lib/stats';
import { pairFromSettings } from '@/lib/store';
import type { ConceptCard, LanguageCode, PairKey } from '@/types/card';

import { AppHeader } from './AppHeader';
import { Kbd } from './Kbd';
import { LearnSession } from './LearnSession';
import { ComingSoonBadge, LevelPath } from './LevelPath';
import { QuizSession } from './QuizSession';
import { ReadingToggle } from './ReadingToggle';
import { StatsBar } from './StatsBar';

type QuizSource = { kind: 'level'; level: number } | { kind: 'review' };

/** Sessions capture their pair so a mid-session change (e.g. from another tab) can't mix schedules. */
type View =
    | { kind: 'home' }
    | { kind: 'learn'; pairKey: PairKey; level: PairLevel }
    | {
          kind: 'quiz';
          pairKey: PairKey;
          pool: readonly PairCard[];
          source: QuizSource;
          title: string;
          subtitle?: string;
          questions: QuizQuestion[];
          run: number;
      };

/** `concepts` comes from the server (src/data/cards.ts reads content/ from disk). */
export function LingoCatApp({ concepts }: { concepts: readonly ConceptCard[] }) {
    const { hydrated, progress, settings, activity, now, store } = useLingoCat();
    const [view, setView] = useState<View>({ kind: 'home' });
    const [confirmReset, setConfirmReset] = useState(false);

    const isPairAvailable = (candidate: LanguagePair) => hasPairCards(concepts, candidate);
    const pair = pairFromSettings(settings);
    const syllabus = buildPairSyllabus(concepts, pair);
    const { pairKey, cards: pairCards } = syllabus;
    const cardIds = pairCards.map((c) => c.id);
    const clock = new Date(now);

    const overall = hydrated ? summarizeCards(progress, pairKey, cardIds, clock) : null;
    const streak = hydrated ? computeStreak(activity, clock) : null;
    const readingLabel = pairCards.some((c) => readingAid(c.target) !== null)
        ? getLanguage(pair.target).readingAidLabel
        : null;

    // --- Navigation (randomness and the clock are only read in handlers) -----

    const startQuiz = (source: QuizSource, run = 0) => {
        let cards: PairCard[];
        let title: string;
        let subtitle: string | undefined;
        if (source.kind === 'level') {
            const level = syllabus.levels.find((l) => l.level === source.level);
            if (!level) return;
            cards = level.cards;
            title = `Quiz · ${level.title}`;
            subtitle = `Level ${level.level}`;
        } else {
            const byId = new Map(pairCards.map((c) => [c.id, c]));
            cards = getDueCardIds(store.getSnapshot().progress, pairKey, cardIds, new Date())
                .map((id) => byId.get(id))
                .filter((c): c is PairCard => c !== undefined);
            title = 'Review All Due';
            subtitle = `${cards.length} card${cards.length === 1 ? '' : 's'} due`;
        }
        if (cards.length === 0) {
            setView({ kind: 'home' });
            return;
        }
        const questions = buildQuiz(cards, pairCards, Math.random);
        setView({ kind: 'quiz', pairKey, pool: pairCards, source, title, subtitle, questions, run });
    };

    const goHome = () => setView({ kind: 'home' });

    useHotkeys({ f: store.toggleShowReading });

    // --- Views ----------------------------------------------------------------

    if (view.kind === 'learn') {
        const { pairKey: sessionPair, level } = view;
        return (
            <Shell session>
                <LearnSession
                    key={`${sessionPair}:${level.level}`}
                    level={level}
                    showReading={settings.showReading}
                    readingLabel={readingLabel}
                    onToggleReading={store.toggleShowReading}
                    onCardsSeen={(ids) => store.introduceCards(sessionPair, ids)}
                    onStartQuiz={() => startQuiz({ kind: 'level', level: level.level })}
                    onExit={goHome}
                />
            </Shell>
        );
    }

    if (view.kind === 'quiz') {
        const sessionPair = view.pairKey;
        return (
            <Shell session>
                <QuizSession
                    key={`${sessionPair}:${view.title}-${view.run}`}
                    title={view.title}
                    subtitle={view.subtitle}
                    questions={view.questions}
                    pool={view.pool}
                    showReading={settings.showReading}
                    readingLabel={readingLabel}
                    onToggleReading={store.toggleShowReading}
                    onGrade={(cardId, grade) => store.recordReview(sessionPair, cardId, grade)}
                    onRestart={() => startQuiz(view.source, view.run + 1)}
                    onExit={goHome}
                />
            </Shell>
        );
    }

    const levelItems = syllabus.levels.map((level) => ({
        level,
        summary: summarizeCards(
            hydrated ? progress : {},
            pairKey,
            level.cards.map((c) => c.id),
            clock,
        ),
    }));
    const dueCount = overall?.due ?? 0;

    return (
        <Shell>
            <AppHeader
                pair={pair}
                onChangeSource={store.setSourceLang}
                onChangeTarget={store.setTargetLang}
                onSwap={store.swapLanguages}
                isPairAvailable={isPairAvailable}
            />

            {pairCards.length === 0 ? (
                <EmptyPair pair={pair} isPairAvailable={isPairAvailable} onPickTarget={store.setTargetLang} />
            ) : (
                <>
                    <StatsBar
                        due={overall?.due ?? null}
                        mastered={overall?.mastered ?? null}
                        streak={streak}
                        totalCards={pairCards.length}
                    />

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <button
                            type="button"
                            onClick={() => startQuiz({ kind: 'review' })}
                            disabled={dueCount === 0}
                            className="inline-flex items-center justify-center gap-2 rounded-md border-b-4 border-blue-800 bg-blue-600 px-6 py-3 font-semibold text-white transition hover:bg-blue-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-not-allowed disabled:border-ink/10 disabled:bg-ink/10 disabled:text-ink/40"
                        >
                            <Sparkles size={18} aria-hidden />
                            {dueCount > 0 ? `Review All Due (${dueCount})` : 'Nothing due right now'}
                        </button>
                        {readingLabel && (
                            <div className="self-start sm:self-auto">
                                <ReadingToggle
                                    showReading={settings.showReading}
                                    label={readingLabel}
                                    onToggle={store.toggleShowReading}
                                />
                            </div>
                        )}
                    </div>

                    <section aria-labelledby="path-heading" className="flex flex-col gap-3">
                        <h2 id="path-heading" className="text-sm font-bold uppercase tracking-wider text-ink/50">
                            Your path
                        </h2>
                        <LevelPath
                            items={levelItems}
                            upcoming={syllabus.upcoming}
                            targetLang={pair.target}
                            onLearn={(level) => setView({ kind: 'learn', pairKey, level })}
                            onQuiz={(level) => startQuiz({ kind: 'level', level: level.level })}
                        />
                    </section>
                </>
            )}

            <footer className="mt-4 flex flex-col gap-3 border-t border-ink/10 pt-5 text-xs text-ink/55 sm:flex-row sm:items-center sm:justify-between">
                <p className="hidden flex-wrap items-center gap-x-3 gap-y-1 sm:flex">
                    <Keyboard size={14} aria-hidden />
                    <span>
                        <Kbd>1</Kbd>–<Kbd>4</Kbd> answer
                    </span>
                    <span>
                        <Kbd>Enter</Kbd> next
                    </span>
                    <span>
                        <Kbd>F</Kbd> reading
                    </span>
                    <span>
                        <Kbd>Esc</Kbd> exit
                    </span>
                </p>
                {confirmReset ? (
                    <span className="flex items-center gap-2">
                        Erase progress for all pairs?
                        <button
                            type="button"
                            onClick={() => {
                                store.resetProgress();
                                setConfirmReset(false);
                            }}
                            className="rounded-full bg-rose-500 px-3 py-1 font-semibold text-white hover:bg-rose-600"
                        >
                            Yes, reset
                        </button>
                        <button
                            type="button"
                            onClick={() => setConfirmReset(false)}
                            className="rounded-full px-3 py-1 font-semibold hover:bg-ink/5"
                        >
                            Cancel
                        </button>
                    </span>
                ) : (
                    <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="inline-flex items-center gap-1.5 self-start rounded-full px-2 py-1 hover:bg-ink/5 hover:text-ink sm:self-auto"
                    >
                        <RotateCcw size={13} aria-hidden /> Reset progress
                    </button>
                )}
            </footer>
        </Shell>
    );
}

/** Friendly placeholder for pairs with no translated cards yet (e.g. EN→KO). */
function EmptyPair({
    pair,
    isPairAvailable,
    onPickTarget,
}: {
    pair: LanguagePair;
    isPairAvailable: (pair: LanguagePair) => boolean;
    onPickTarget: (lang: LanguageCode) => void;
}) {
    const suggestions = LANGUAGES.filter(
        (l) => l.code !== pair.source && isPairAvailable({ source: pair.source, target: l.code }),
    );

    return (
        <section className="animate-pop-in flex flex-col items-center gap-4 rounded-md border-2 border-dashed border-ink/10 bg-white/60 p-8 text-center">
            <ComingSoonBadge />
            <h2 className="text-xl font-extrabold text-ink">
                {languageLabel(pair.source)} → {languageLabel(pair.target)}
            </h2>
            <p className="max-w-sm text-sm text-ink/70">
                Our cats are still learning this pair. Pick another language for now; your progress is saved separately
                for every pair.
            </p>
            {suggestions.length > 0 ? (
                <div className="flex flex-wrap justify-center gap-2">
                    {suggestions.map((l) => (
                        <button
                            key={l.code}
                            type="button"
                            onClick={() => onPickTarget(l.code)}
                            className="rounded-md border-2 border-blue-500 bg-white px-4 py-2 text-sm font-semibold text-blue-600 transition hover:border-blue-600 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                        >
                            Learn{' '}
                            <span lang={l.code} className={l.fontClass}>
                                {l.nativeName}
                            </span>
                        </button>
                    ))}
                </div>
            ) : (
                <p className="text-sm font-medium text-ink/60">Try a different &ldquo;I speak&rdquo; language above.</p>
            )}
        </section>
    );
}

function Shell({ children, session = false }: { children: ReactNode; session?: boolean }) {
    return (
        <main
            className={`mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 sm:px-6 ${
                session ? 'pt-0 pb-16' : 'pt-0 pb-6 sm:pb-10'
            }`}
        >
            {children}
        </main>
    );
}
