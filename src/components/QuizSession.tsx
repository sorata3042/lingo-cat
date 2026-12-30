'use client';

import { CircleCheck, CircleX, PawPrint, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { getLanguage } from '@/data/languages';
import { useHotkeys } from '@/hooks/useHotkeys';
import { useScrollToTop } from '@/hooks/useScrollToTop';
import { useSessionFeedback } from '@/hooks/useSessionFeedback';
import { readingAid, readingSegments, type PairCard } from '@/lib/pair';
import {
    buildQuestion,
    hintEliminationCount,
    pickEliminatedOptions,
    QUIZ_MODE_LABELS,
    type QuizQuestion,
} from '@/lib/quiz';
import { getSessionStats, passesTestOut, shouldCelebrate, testOutPassMark } from '@/lib/sessionStats';
import {
    quizFirstTryTotal,
    type GradedAnswer,
    type QuizHint,
    type QuizProgressState,
    type QuizResult,
} from '@/lib/sessionState';
import { formatInterval, gradeAnswer, REVIEW_BATCH_SIZE, type Grade } from '@/lib/srs';
import type { UserPairProgress } from '@/types/card';

import { AnswerOptions } from './AnswerOptions';
import { CatImage } from './CatImage';
import { Kbd } from './Kbd';
import { PawCelebration } from './PawCelebration';
import { PhraseDisplay } from './PhraseDisplay';
import { PhraseText } from './PhraseText';
import { SessionHeader } from './SessionHeader';
import { SessionStatsGrid } from './SessionStatsGrid';

const GOT_IT =
    'inline-flex items-center gap-2 rounded-md border-b-4 border-green-800 bg-green-600 px-8 py-3 text-xl font-bold text-white transition hover:bg-green-700 active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-200 dark:focus-visible:ring-green-400/50';
const CRAM_BADGE = 'Cram Mode · Ungraded';
const HINT_BUTTON =
    'inline-flex items-center gap-1.5 min-h-8 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide transition pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60';
const HINT_AVAILABLE = 'border-yellow-500 bg-yellow-300 text-blue-950 hover:bg-yellow-200';
const HINT_USED = 'cursor-default border-white/40 bg-white/15 text-white';
const TEXT_LINK =
    'rounded-md px-3 py-2 text-sm font-semibold text-ink/60 transition pointer-coarse:min-h-11 hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40';

interface QuizSessionProps {
    title: string;
    subtitle?: string;
    questions: QuizQuestion[];
    /** All cards of the active language pair, used to build retry questions. */
    pool: readonly PairCard[];
    showReading: boolean;
    readingLabel: string | null;
    onToggleReading: () => void;
    /**
     * Grades one answer, replacing the `undone` grade when given. `before` is the entry the grade was computed from
     * (null when untracked); newlyMastered is true when this answer is what got the card mastered.
     */
    onGrade: (
        cardId: string,
        grade: Grade,
        undone?: GradedAnswer,
    ) => { progress: UserPairProgress; before: UserPairProgress | null; newlyMastered: boolean };
    /** Whether opt-in UI sound effects are on. */
    soundEffects: boolean;
    /** Level quiz: "Quiz again". Review/cram round: "Keep going" into the next round (all replace the history entry). */
    onRestart: () => void;
    onExit: () => void;
    /**
     * Review rounds only: cards still due once this round is done. Above 0 the summary offers the
     * next round; at 0 it shows "All caught up!" with "Back to path" as the primary action.
     * Undefined for a level quiz (summary with "Quiz again").
     */
    reviewRemaining?: number;
    /**
     * Cram (tough cats) mode: ungraded practice. `remaining` = tough cards still ranked after this round. Never calls
     * `onGrade`, shows a "Cram Mode · Ungraded" badge, re-asks every miss until answered right, and ends with a
     * "Keep going" / "Cram again" summary. Undefined = graded (level quiz or Review).
     */
    cram?: { remaining: number };
    /**
     * Test-out mode: ungraded, no hint and no re-asks. `onPass` gets the ids answered right, at most once, when the
     * summary opens on a pass. `name` is the level or section being tested out of. Never set together with `cram`.
     */
    testOut?: { name: string; onPass: (correctIds: readonly string[]) => void };
    /** Progress to resume from instead of `questions` (read on mount only; remount with a new `key` to restore). */
    initialState?: QuizProgressState;
    /** Called synchronously from the answer and advance handlers with the new progress, so it can be persisted. */
    onStateChange?: (state: QuizProgressState) => void;
}

/** Active-recall quiz: Cat-to-Phrase, Reading Recognition and Phrase-to-Meaning mini-games. */
export function QuizSession({
    title,
    subtitle,
    questions: initialQuestions,
    pool,
    showReading,
    readingLabel,
    onToggleReading,
    onGrade,
    soundEffects,
    onRestart,
    onExit,
    reviewRemaining,
    cram,
    testOut,
    initialState,
    onStateChange,
}: QuizSessionProps) {
    // Test-out and cram never touch the schedule and never offer a hint.
    const ungraded = cram !== undefined || testOut !== undefined;
    const [queue, setQueue] = useState(() => initialState?.queue ?? initialQuestions);
    const [index, setIndex] = useState(() => initialState?.index ?? 0);
    const [selected, setSelected] = useState<number | null>(() => initialState?.selected ?? null);
    const [results, setResults] = useState<QuizResult[]>(() => initialState?.results ?? []);
    // Index of the answered question (null once undone or advanced), updated synchronously so a double tap or key
    // press that lands before the re-render can never grade twice, advance an undone question or undo an advanced one.
    const answeredIndex = useRef<number | null>(
        initialState && initialState.selected !== null ? initialState.index : null,
    );

    // The Cat Paw hint of the open question (kept once it is answered). Held in a ref too, updated synchronously,
    // so `H` followed at once by a number key can neither grade `Good` nor pick a removed option. Never when ungraded.
    const [hint, setHint] = useState<QuizHint | undefined>(() => (ungraded ? undefined : initialState?.hint));
    const hintRef = useRef<QuizHint | undefined>(hint);

    // The open question's grade in the store: kept through an Undo, so the next answer replaces it.
    const [graded, setGraded] = useState(() => initialState?.graded);
    const gradedRef = useRef<GradedAnswer | undefined>(graded);

    // True from an Undo until the next answer or question: announces it, and moves focus to the answers.
    const [undone, setUndone] = useState(false);
    const optionsRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (undone) optionsRef.current?.focus();
    }, [undone]);

    const feedback = useSessionFeedback(soundEffects);
    // Decided once, in the advance that opens the summary (never derived in render: reviewRemaining changes by
    // itself later). celebrated marks the summary for as long as it lasts; pawsShowing is the animated layer.
    const [celebrated, setCelebrated] = useState(false);
    const [pawsShowing, setPawsShowing] = useState(false);
    const summaryOpened = useRef(false);

    const finished = index >= queue.length;
    const question = finished ? null : queue[index];
    const answered = selected !== null;
    // A graded answer can only be undone while its earlier progress is known (a session saved without it can't).
    const canUndo = question !== null && answered && (ungraded || question.isRetry || graded !== undefined);
    const firstTryTotal = quizFirstTryTotal({ queue, index, selected, results });
    const testOutPassed =
        testOut !== undefined && passesTestOut(results.filter((r) => r.correct).length, firstTryTotal);
    // The summary's primary (green, Enter) action: home once a Review has nothing left or a test-out passed, else go
    // again.
    const summaryPrimary = reviewRemaining === 0 || testOutPassed ? onExit : onRestart;

    const choose = (optionIndex: number) => {
        if (!question || answered || answeredIndex.current === index || optionIndex >= question.options.length) {
            return;
        }
        if (hintRef.current?.eliminated.includes(optionIndex)) return;
        answeredIndex.current = index;
        const usedHint = hintRef.current;
        const correct = optionIndex === question.correctIndex;
        if (correct) feedback.correct();
        let nextQueue = queue;
        let nextResults = results;

        if (ungraded) {
            // Never touch the schedule. In cram every miss (even on a retry) is asked again at the end.
            if (!question.isRetry) {
                nextResults = [...results, { card: question.card, correct, nextDue: null, reviewedAt: null }];
            }
            if (cram && !correct) {
                nextQueue = [...queue, buildQuestion(question.card, question.mode, pool, Math.random, true)];
            }
        } else if (!question.isRetry) {
            const { progress, before, newlyMastered } = onGrade(
                question.card.id,
                gradeAnswer(correct, usedHint !== undefined),
                gradedRef.current,
            );
            gradedRef.current = { before, reviewedAt: progress.lastReviewedAt };
            setGraded(gradedRef.current);
            nextResults = [
                ...results,
                {
                    card: question.card,
                    correct,
                    nextDue: progress.dueDate,
                    reviewedAt: progress.lastReviewedAt,
                    ...(correct && newlyMastered && { newlyMastered: true }),
                },
            ];
            if (!correct) {
                // Ask missed cards once more at the end of the session (ungraded).
                nextQueue = [...queue, buildQuestion(question.card, question.mode, pool, Math.random, true)];
            }
        }

        setUndone(false);
        setSelected(optionIndex);
        setResults(nextResults);
        setQueue(nextQueue);
        onStateChange?.({
            queue: nextQueue,
            index,
            selected: optionIndex,
            results: nextResults,
            ...(usedHint && { hint: usedHint }),
            ...(gradedRef.current && { graded: gradedRef.current }),
        });
    };

    // Reopens the answered question. The store keeps the grade until the next answer replaces it, so leaving now
    // keeps the first answer; the hint stays used.
    const undo = () => {
        if (!question || !canUndo || answeredIndex.current !== index) return;
        answeredIndex.current = null;
        // Take back what this answer added: its first-try result, and the re-ask a miss queued at the end.
        const nextResults = question.isRetry ? results : results.slice(0, -1);
        // A test-out queues no re-ask.
        const requeued =
            selected !== question.correctIndex && testOut === undefined && (cram !== undefined || !question.isRetry);
        const nextQueue = requeued ? queue.slice(0, -1) : queue;

        setUndone(true);
        setSelected(null);
        setResults(nextResults);
        setQueue(nextQueue);
        onStateChange?.({
            queue: nextQueue,
            index,
            selected: null,
            results: nextResults,
            ...(hintRef.current && { hint: hintRef.current }),
            ...(gradedRef.current && { graded: gradedRef.current }),
        });
    };

    // Enter on the focused Undo button presses it, instead of reaching the global "advance" shortcut.
    const keepEnterOnButton = (event: KeyboardEvent) => {
        if (event.key === 'Enter') event.stopPropagation();
    };

    const advance = () => {
        if (!answered || answeredIndex.current !== index) return;
        answeredIndex.current = null;
        if (index + 1 >= queue.length && !summaryOpened.current) {
            // A stale double call must not fire the feedback twice.
            summaryOpened.current = true;
            const celebrate = shouldCelebrate(
                getSessionStats(results),
                testOut
                    ? { kind: 'testout', passed: testOutPassed }
                    : cram
                      ? { kind: 'cram' }
                      : reviewRemaining !== undefined
                        ? { kind: 'review', remaining: reviewRemaining }
                        : { kind: 'level' },
            );
            if (testOutPassed) testOut?.onPass(results.filter((r) => r.correct).map((r) => r.card.id));
            setCelebrated(celebrate);
            setPawsShowing(celebrate);
            feedback.complete(celebrate);
        }
        // Absolute (not functional) update: a stale double call lands on the same question.
        hintRef.current = undefined;
        setHint(undefined);
        gradedRef.current = undefined;
        setGraded(undefined);
        setUndone(false);
        setSelected(null);
        setIndex(index + 1);
        onStateChange?.({ queue, index: index + 1, selected: null, results });
    };

    // Eliminates wrong options once, on a graded first try. Persisted at once so a reload keeps the 50/50 state.
    const applyHint = () => {
        if (!question || ungraded || question.isRetry || answered || answeredIndex.current === index) return;
        if (hintRef.current) return;
        const eliminated = pickEliminatedOptions(question, Math.random);
        if (eliminated.length === 0) return;
        const next = { eliminated };
        hintRef.current = next;
        setHint(next);
        onStateChange?.({
            queue,
            index,
            selected: null,
            results,
            hint: next,
            ...(gradedRef.current && { graded: gradedRef.current }),
        });
    };

    useHotkeys({
        h: applyHint,
        '1': () => choose(0),
        '2': () => choose(1),
        '3': () => choose(2),
        '4': () => choose(3),
        Enter: () => (finished ? summaryPrimary() : advance()),
        Escape: onExit,
        // Bound only while there is something to undo, so the browser keeps Ctrl/Cmd+Z otherwise.
        ...(canUndo && {
            z: (event: globalThis.KeyboardEvent) => {
                if (!event.shiftKey) undo();
            },
            'Mod+z': undo,
        }),
    });

    // Each question (and the summary, at index === queue.length) starts at the top of the page.
    useScrollToTop(index);

    const renderHeader = (children?: ReactNode, overlap = true) => (
        <SessionHeader
            title={title}
            subtitle={subtitle}
            current={finished ? queue.length : index}
            total={queue.length}
            showReading={showReading}
            readingLabel={readingLabel}
            onToggleReading={onToggleReading}
            onExit={onExit}
            overlap={overlap}
            badge={
                testOut
                    ? `Test out · ${testOutPassMark(firstTryTotal)} of ${firstTryTotal} to pass`
                    : cram
                      ? CRAM_BADGE
                      : undefined
            }
        >
            {children}
        </SessionHeader>
    );

    if (finished || !question) {
        return (
            <div className="flex flex-col">
                <QuizSummary
                    header={renderHeader}
                    results={results}
                    total={firstTryTotal}
                    showReading={showReading}
                    onRestart={onRestart}
                    onExit={onExit}
                    reviewRemaining={reviewRemaining}
                    cram={cram}
                    testOut={testOut && { name: testOut.name, passed: testOutPassed }}
                    celebrated={celebrated}
                />
                {pawsShowing && <PawCelebration onDone={() => setPawsShowing(false)} />}
            </div>
        );
    }

    const { card } = question;
    const isCorrect = answered && selected === question.correctIndex;
    const isImageGrid = question.mode === 'meaning';

    // Graded first tries with something to remove. After a plain answer the button stays as invisible spacing, so
    // the band doesn't shift while the feedback shows.
    const hintOffered = !ungraded && !question.isRetry && hintEliminationCount(question) > 0;
    const removedLabel = hint ? describeRemoved(hint.eliminated) : '';
    const removedCount = hintEliminationCount(question);
    const clawsisted = isCorrect && hint !== undefined && !question.isRetry;
    const lastResult = results.at(-1);
    const nextReview =
        clawsisted && lastResult?.nextDue && lastResult.reviewedAt
            ? formatInterval(lastResult.nextDue, new Date(lastResult.reviewedAt))
            : null;

    const chips = (
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold uppercase tracking-wide">
            <span className="rounded-full bg-white px-2.5 py-1 text-blue-700">{QUIZ_MODE_LABELS[question.mode]}</span>
            {hintOffered && (
                <button
                    type="button"
                    onClick={applyHint}
                    aria-disabled={hint ? true : undefined}
                    aria-label={
                        hint
                            ? `Cat Paw used: ${removedLabel} removed, the card will be marked Hard if you get it right`
                            : `Cat Paw hint: removes ${removedCount === 1 ? '1 wrong answer' : `${removedCount} wrong answers`}, marks the card Hard`
                    }
                    className={`${HINT_BUTTON} ${hint ? HINT_USED : HINT_AVAILABLE} ${answered && !hint ? 'invisible' : ''}`}
                >
                    <PawPrint size={14} aria-hidden />
                    {hint ? 'Cat Paw used' : 'Cat Paw hint'}
                    {!hint && (
                        <kbd className="hidden min-w-[1.5rem] items-center justify-center rounded-md border border-blue-900/30 bg-blue-900/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-950 sm:inline-flex">
                            H
                        </kbd>
                    )}
                </button>
            )}
            {question.isRetry && (
                <span className="rounded-full bg-yellow-300 px-2.5 py-1 text-blue-900">
                    {cram ? 'Try again' : 'Second chance'}
                </span>
            )}
        </div>
    );

    const bandContent = isImageGrid ? (
        <div className="flex flex-col items-center gap-3">
            {chips}
            <p className="text-sm font-semibold text-white/90">Which cat means…</p>
            <PhraseDisplay phrase={card.target} lang={card.targetLang} showReading={showReading} tone="onBlue" />
        </div>
    ) : (
        chips
    );

    return (
        <div className="flex flex-col">
            {renderHeader(bandContent, !isImageGrid)}
            <div aria-live="polite" className="sr-only">
                {hint ? `Cat Paw hint: ${removedLabel} removed.` : ''}
            </div>

            <p aria-live="polite" className="sr-only" data-testid="undo-announcement">
                {undone ? 'Answer undone. Choose again.' : ''}
            </p>

            <section
                key={`${index}:${question.key}`}
                className={`animate-pop-in flex flex-col items-center gap-5 ${isImageGrid ? 'pt-6' : ''}`}
            >
                {!isImageGrid && <QuestionPrompt question={question} />}

                <AnswerOptions
                    question={question}
                    selected={selected}
                    onChoose={choose}
                    showReading={showReading}
                    eliminated={hint?.eliminated}
                    groupRef={optionsRef}
                />

                {answered && (
                    <div role="status" className="animate-pop-in flex flex-col items-center gap-4 text-center">
                        <p
                            className={`text-xl font-bold ${isCorrect ? 'text-green-700 dark:text-green-400' : 'text-rose-600 dark:text-rose-400'}`}
                        >
                            {isCorrect ? 'Purr-fect!' : 'Not quite!'}
                        </p>
                        {clawsisted && (
                            <p className="flex flex-col items-center gap-1 text-sm font-semibold text-ink/70">
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-yellow-500 bg-yellow-300 px-3 py-1 text-xs font-bold text-blue-950">
                                    <PawPrint size={14} aria-hidden />
                                    Claw-sisted! (Marked as Hard)
                                </span>
                                {nextReview && <span>Next review {nextReview}</span>}
                            </p>
                        )}
                        {!isCorrect && (
                            <PhraseDisplay
                                phrase={card.target}
                                lang={card.targetLang}
                                showReading={showReading}
                                size="md"
                                translation={{ text: card.source.text, lang: card.sourceLang }}
                            />
                        )}
                        <div className="flex flex-col items-center gap-2">
                            <button type="button" onClick={advance} autoFocus className={GOT_IT}>
                                Got it <Kbd tone="onColor">Enter</Kbd>
                            </button>
                            {canUndo && (
                                <button
                                    type="button"
                                    onClick={undo}
                                    onKeyDown={keepEnterOnButton}
                                    className={`inline-flex items-center gap-1.5 ${TEXT_LINK}`}
                                >
                                    Undo <Kbd>Z</Kbd>
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {!answered && (
                    <p className="hidden text-center text-xs text-ink/50 sm:block dark:text-ink/60">
                        Press <Kbd>1</Kbd>–<Kbd>4</Kbd> to answer
                        {hintOffered && !hint && (
                            <>
                                {' '}
                                or <Kbd>H</Kbd> for a Cat Paw hint
                            </>
                        )}
                    </p>
                )}
            </section>
        </div>
    );
}

/** "option 2", "options 2 and 4": the 1-based numbers of the removed options. */
function describeRemoved(eliminated: readonly number[]): string {
    const numbers = eliminated.map((i) => i + 1);
    return numbers.length === 1 ? `option ${numbers[0]}` : `options ${numbers.join(' and ')}`;
}

/** Photo (straddling the band) plus the question text for the Cat-to-Phrase and Reading Recognition modes. */
function QuestionPrompt({ question }: { question: QuizQuestion }) {
    const { card } = question;

    // The reading aid is the answer in Reading Recognition, so it is never shown in the prompt.
    const text =
        question.mode === 'reading' ? (
            <>
                <p className="text-sm font-semibold text-ink/60">How do you read this?</p>
                <p
                    lang={card.targetLang}
                    className={`text-4xl font-bold tracking-wide text-blue-600 sm:text-5xl dark:text-blue-400 ${getLanguage(card.targetLang).fontClass}`}
                >
                    {card.target.text}
                </p>
            </>
        ) : (
            <>
                <p className="text-sm font-semibold text-ink/60">How do you say…</p>
                <p
                    lang={card.sourceLang}
                    className={`text-2xl font-bold text-ink ${getLanguage(card.sourceLang).fontClass}`}
                >
                    {card.source.text}
                </p>
            </>
        );

    return (
        <div
            data-testid="quiz-prompt"
            className="relative z-10 -mt-32 flex flex-col items-center gap-3 text-center sm:-mt-36"
        >
            <CatImage
                src={card.imageUrl}
                shape="square"
                framed
                sizes="(max-width: 640px) 256px, 288px"
                className="w-64 sm:w-72"
            />
            {text}
        </div>
    );
}

interface QuizSummaryProps {
    header: (children?: ReactNode, overlap?: boolean) => ReactNode;
    results: QuizResult[];
    total: number;
    showReading: boolean;
    onRestart: () => void;
    onExit: () => void;
    reviewRemaining?: number;
    cram?: { remaining: number };
    testOut?: { name: string; passed: boolean };
    celebrated: boolean;
}

function QuizSummary({
    header,
    results,
    total,
    showReading,
    onRestart,
    onExit,
    reviewRemaining,
    cram,
    testOut,
    celebrated,
}: QuizSummaryProps) {
    const cramBatch = cram ? Math.min(REVIEW_BATCH_SIZE, cram.remaining) : 0;
    const correct = results.filter((r) => r.correct).length;
    const perfect = total > 0 && correct === total;
    const stats = getSessionStats(results);
    const reference = new Date(results.at(-1)?.reviewedAt ?? 0);
    const heading = testOut
        ? testOut.passed
            ? `You tested out of ${testOut.name}!`
            : 'Not this time'
        : perfect
          ? 'Flawless, cool cat!'
          : 'Quiz complete!';

    return (
        <>
            {header(
                <div className="animate-pop-in flex flex-col items-center gap-1 text-center">
                    <h2 className="text-2xl font-extrabold text-white">
                        {/* Inline, so it stays beside the first word when the heading wraps. */}
                        {celebrated && (
                            <PawPrint
                                data-testid="celebration-badge"
                                size={26}
                                aria-hidden
                                className="relative -top-0.5 mr-2 inline fill-yellow-300 align-middle text-yellow-300"
                            />
                        )}
                        {heading}
                    </h2>
                    <p className="text-white/90">
                        {testOut && !testOut.passed ? (
                            `You got ${correct} of ${total}; ${testOutPassMark(total)} needed. Nothing was saved.`
                        ) : (
                            <>
                                <span className="font-bold text-white">{correct}</span> of {total} correct on the first
                                try
                            </>
                        )}
                    </p>
                </div>,
                false,
            )}

            <section className="animate-pop-in flex flex-col items-center gap-5 pt-6">
                <SessionStatsGrid stats={stats} graded={!cram && !testOut} />
                <ul className="w-full divide-y divide-ink/10">
                    {results.map(({ card, correct: ok, nextDue, newlyMastered }) => {
                        const segments = readingSegments(card.target);
                        const reading = showReading && !segments ? readingAid(card.target) : null;
                        return (
                            <li key={card.id} className="flex items-center gap-3 px-1 py-2.5">
                                {ok ? (
                                    <CircleCheck
                                        size={20}
                                        className="shrink-0 text-green-600 dark:text-green-400"
                                        aria-label="Correct"
                                    />
                                ) : (
                                    <CircleX
                                        size={20}
                                        className="shrink-0 text-rose-600 dark:text-rose-400"
                                        aria-label="Missed"
                                    />
                                )}
                                <div className="min-w-0 flex-1">
                                    <p
                                        lang={card.targetLang}
                                        className={`truncate font-semibold text-blue-600 dark:text-blue-400 ${segments ? '-mb-2.5 leading-[2.9]' : ''} ${getLanguage(card.targetLang).fontClass}`}
                                    >
                                        <PhraseText
                                            text={card.target.text}
                                            segments={segments}
                                            showReading={showReading}
                                        />
                                        {reading && (
                                            <span className="ml-2 text-sm font-normal text-blue-600 dark:text-blue-400">
                                                {reading}
                                            </span>
                                        )}
                                    </p>
                                    <p lang={card.sourceLang} className="truncate text-xs text-ink/60">
                                        {card.source.text}
                                    </p>
                                </div>
                                {((!cram && nextDue !== null) || newlyMastered) && (
                                    <div className="flex shrink-0 flex-col items-end gap-0.5 text-xs text-ink/60">
                                        {!cram && nextDue !== null && (
                                            <span>Next {formatInterval(nextDue, reference)}</span>
                                        )}
                                        {newlyMastered && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-yellow-300 px-2 py-0.5 font-bold text-blue-950">
                                                <PawPrint size={12} aria-hidden />
                                                Mastered
                                            </span>
                                        )}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>

                {testOut ? (
                    testOut.passed ? (
                        <>
                            <p className="text-center text-sm font-semibold text-ink/70">
                                Every card now counts as learned.
                            </p>
                            <button type="button" onClick={onExit} className={GOT_IT}>
                                Back to path <Kbd tone="onColor">Enter</Kbd>
                            </button>
                        </>
                    ) : (
                        <>
                            <button type="button" onClick={onRestart} className={GOT_IT}>
                                <RotateCcw size={18} aria-hidden /> Try again <Kbd tone="onColor">Enter</Kbd>
                            </button>
                            <button type="button" onClick={onExit} className={TEXT_LINK}>
                                Back to path
                            </button>
                        </>
                    )
                ) : cram ? (
                    <>
                        <p className="text-center text-sm font-semibold text-ink/70">
                            Just practice: your review schedule hasn&apos;t changed.
                        </p>
                        <button type="button" onClick={onRestart} className={`${GOT_IT} justify-center text-center`}>
                            {cram.remaining > 0 ? (
                                <>
                                    <Sparkles size={18} className="shrink-0" aria-hidden />
                                    {`Keep going · Next ${cramBatch} tough ${cramBatch === 1 ? 'cat' : 'cats'} (${cram.remaining} more)`}
                                </>
                            ) : (
                                <>
                                    <RotateCcw size={18} aria-hidden /> Cram again
                                </>
                            )}
                            <Kbd tone="onColor">Enter</Kbd>
                        </button>
                        <button type="button" onClick={onExit} className={TEXT_LINK}>
                            Back to path
                        </button>
                    </>
                ) : reviewRemaining === undefined ? (
                    <>
                        <button type="button" onClick={onRestart} className={GOT_IT}>
                            <RotateCcw size={18} aria-hidden /> Quiz again <Kbd tone="onColor">Enter</Kbd>
                        </button>
                        <button type="button" onClick={onExit} className={TEXT_LINK}>
                            Back to path
                        </button>
                    </>
                ) : reviewRemaining > 0 ? (
                    <>
                        <button type="button" onClick={onRestart} className={`${GOT_IT} justify-center text-center`}>
                            <Sparkles size={18} className="shrink-0" aria-hidden />
                            {`Keep going · Review next ${Math.min(REVIEW_BATCH_SIZE, reviewRemaining)} (${reviewRemaining} remaining)`}
                            <Kbd tone="onColor">Enter</Kbd>
                        </button>
                        <button type="button" onClick={onExit} className={TEXT_LINK}>
                            Back to path
                        </button>
                    </>
                ) : (
                    <>
                        <p className="text-xl font-bold text-green-700 dark:text-green-400">All caught up!</p>
                        <button type="button" onClick={onExit} className={GOT_IT}>
                            Back to path <Kbd tone="onColor">Enter</Kbd>
                        </button>
                    </>
                )}
            </section>
        </>
    );
}
