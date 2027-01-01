'use client';

import { CircleCheck, CircleX, PawPrint, RotateCcw, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { getLanguage } from '@/data/languages';
import { useHotkeys } from '@/hooks/useHotkeys';
import { useScrollToTop } from '@/hooks/useScrollToTop';
import { useSessionFeedback } from '@/hooks/useSessionFeedback';
import { readingAid, readingSegments, type PairCard } from '@/lib/pair';
import {
    answerCount,
    buildRetry,
    hintEliminationCount,
    isRightAnswer,
    isTrayCorrect,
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
import {
    formatInterval,
    gradeAnswer,
    GRADES,
    previewDueDates,
    REVIEW_BATCH_SIZE,
    reviewTime,
    type Grade,
} from '@/lib/srs';
import type { UserPairProgress } from '@/types/card';

import { AnswerOptions } from './AnswerOptions';
import { CatImage } from './CatImage';
import { Kbd } from './Kbd';
import { PawCelebration } from './PawCelebration';
import { PhraseDisplay } from './PhraseDisplay';
import { PhraseText } from './PhraseText';
import { RecallCard } from './RecallCard';
import { SessionHeader } from './SessionHeader';
import { SessionStatsGrid } from './SessionStatsGrid';
import { TileBuilder } from './TileBuilder';

const GOT_IT =
    'inline-flex items-center gap-2 rounded-md border-b-4 border-green-800 bg-green-600 px-8 py-3 text-xl font-bold text-white transition hover:bg-green-700 active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-200 dark:focus-visible:ring-green-400/50';
const DOUBLE_PRESS_MS = 400;
const NUMBER_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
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
    pool: readonly PairCard[];
    showReading: boolean;
    readingLabel: string | null;
    onToggleReading: () => void;
    /** The card's progress that the next grade builds on, given the grade it replaces after an Undo. */
    progressBefore: (cardId: string, undone?: GradedAnswer) => UserPairProgress | undefined;
    onGrade: (
        cardId: string,
        grade: Grade,
        undone?: GradedAnswer,
    ) => { progress: UserPairProgress; before: UserPairProgress | null; newlyMastered: boolean };
    soundEffects: boolean;
    onRestart: () => void;
    onExit: () => void;
    reviewRemaining?: number;
    cram?: { remaining: number };
    testOut?: { name: string; onPass: (correctIds: readonly string[]) => void };
    initialState?: QuizProgressState;
    onStateChange?: (state: QuizProgressState) => void;
}

export function QuizSession({
    title,
    subtitle,
    questions: initialQuestions,
    pool,
    showReading,
    readingLabel,
    onToggleReading,
    progressBefore,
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
    const ungraded = cram !== undefined || testOut !== undefined;
    const [queue, setQueue] = useState(() => initialState?.queue ?? initialQuestions);
    const [index, setIndex] = useState(() => initialState?.index ?? 0);
    const [selected, setSelected] = useState<number | null>(() => initialState?.selected ?? null);
    const [revealed, setRevealed] = useState(() => initialState?.revealed ?? false);
    // When the recall answer was last opened for grading: the shown intervals count from then.
    const [previewedAt, setPreviewedAt] = useState(() => new Date());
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

    // The chips placed in the open tiles question, also in a ref so key presses landing together build on each other.
    const [tray, setTray] = useState<number[]>(() => initialState?.tray ?? []);
    const trayRef = useRef(tray);

    const doublePress = useDoublePressGuard();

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
    const isCorrect =
        question !== null &&
        answered &&
        (question.mode === 'tiles' ? isTrayCorrect(question, tray) : isRightAnswer(question, selected));
    const typedAnswer = question?.mode === 'recall' || question?.mode === 'tiles';
    // The miss has shown the right answer, so redoing it would fake a first-try pass.
    const testOutMiss = testOut !== undefined && answered && !isCorrect;
    const canUndo =
        question !== null && answered && !testOutMiss && (ungraded || question.isRetry || graded !== undefined);
    const firstTryTotal = quizFirstTryTotal({ queue, index, selected, results });
    const testOutPassed =
        testOut !== undefined && passesTestOut(results.filter((r) => r.correct).length, firstTryTotal);
    const summaryPrimary = reviewRemaining === 0 || testOutPassed ? onExit : onRestart;

    const reveal = () => {
        if (question?.mode !== 'recall' || revealed || doublePress.isSecond()) return;
        doublePress.start();
        setRevealed(true);
        setPreviewedAt(new Date());
        onStateChange?.({ queue, index, selected: null, revealed: true, results });
    };

    const choose = (optionIndex: number) => {
        if (!question || question.mode === 'tiles') return;
        if (answered || answeredIndex.current === index || optionIndex >= answerCount(question)) return;
        if (question.mode === 'recall' && (!revealed || doublePress.isSecond())) return;
        if (hintRef.current?.eliminated.includes(optionIndex)) return;
        commit(question, optionIndex, isRightAnswer(question, optionIndex));
    };

    const moveTray = (next: number[]) => {
        trayRef.current = next;
        setTray(next);
        onStateChange?.({
            queue,
            index,
            selected: null,
            results,
            tray: next,
            ...(gradedRef.current && { graded: gradedRef.current }),
        });
    };

    const isBuilding = () => question?.mode === 'tiles' && !answered && answeredIndex.current !== index;

    const placeChip = (bankIndex: number) => {
        if (question?.mode !== 'tiles' || !isBuilding()) return;
        if (bankIndex >= question.bank.length || trayRef.current.includes(bankIndex)) return;
        moveTray([...trayRef.current, bankIndex]);
    };

    const removeChip = (position: number) => {
        if (!isBuilding() || position < 0 || position >= trayRef.current.length) return;
        moveTray(trayRef.current.filter((_, i) => i !== position));
    };

    const check = () => {
        if (question?.mode !== 'tiles' || !isBuilding()) return;
        if (trayRef.current.length === 0 || doublePress.isSecond()) return;
        // The second half of a double press must not skip the feedback.
        doublePress.start();
        commit(question, 0, isTrayCorrect(question, trayRef.current));
    };

    const commit = (question: QuizQuestion, answer: number, correct: boolean) => {
        answeredIndex.current = index;
        const usedHint = hintRef.current;
        if (correct) feedback.correct();
        let nextQueue = queue;
        let nextResults = results;

        if (ungraded) {
            if (!question.isRetry) {
                nextResults = [...results, { card: question.card, correct, nextDue: null, reviewedAt: null }];
            }
            if (cram && !correct) {
                nextQueue = [...queue, buildRetry(question, pool, Math.random)];
            }
        } else if (!question.isRetry) {
            const { progress, before, newlyMastered } = onGrade(
                question.card.id,
                question.mode === 'recall' ? GRADES[answer] : gradeAnswer(correct, usedHint !== undefined),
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
                nextQueue = [...queue, buildRetry(question, pool, Math.random)];
            }
        }

        setUndone(false);
        setSelected(answer);
        setResults(nextResults);
        setQueue(nextQueue);
        onStateChange?.({
            queue: nextQueue,
            index,
            selected: answer,
            ...(revealed && { revealed }),
            ...(question.mode === 'tiles' && { tray: trayRef.current }),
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
        const nextResults = question.isRetry ? results : results.slice(0, -1);
        const requeued = !isCorrect && (cram !== undefined || !question.isRetry);
        const nextQueue = requeued ? queue.slice(0, -1) : queue;

        setUndone(true);
        setPreviewedAt(new Date());
        setSelected(null);
        setResults(nextResults);
        setQueue(nextQueue);
        onStateChange?.({
            queue: nextQueue,
            index,
            selected: null,
            ...(revealed && { revealed }),
            ...(question.mode === 'tiles' && { tray: trayRef.current }),
            results: nextResults,
            ...(hintRef.current && { hint: hintRef.current }),
            ...(gradedRef.current && { graded: gradedRef.current }),
        });
    };

    // Enter on a focused button presses it, instead of reaching the session's Enter shortcut.
    const keepEnterOnButton = (event: KeyboardEvent) => {
        if (event.key === 'Enter') event.stopPropagation();
    };

    const advance = () => {
        if (!answered || answeredIndex.current !== index) return;
        if (question?.mode === 'tiles' && doublePress.isSecond()) return;
        answeredIndex.current = null;
        doublePress.start();
        if (index + 1 >= queue.length && !summaryOpened.current) {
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
        setRevealed(false);
        trayRef.current = [];
        setTray([]);
        setIndex(index + 1);
        onStateChange?.({ queue, index: index + 1, selected: null, results });
    };

    const applyHint = () => {
        if (!question || question.mode === 'recall' || question.mode === 'tiles') return;
        if (ungraded || question.isRetry) return;
        if (answered || answeredIndex.current === index) return;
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
        ...Object.fromEntries(
            NUMBER_KEYS.map((key, i) => [key, () => (question?.mode === 'tiles' ? placeChip(i) : choose(i))]),
        ),
        // Bound on every tiles question, answered or not, so Backspace never reaches the browser.
        ...(question?.mode === 'tiles' && { Backspace: () => removeChip(trayRef.current.length - 1) }),
        Enter: () => {
            if (finished) summaryPrimary();
            else if (answered) advance();
            else if (question?.mode === 'tiles') check();
            else reveal();
        },
        // While a recall answer waits for its grade Space does nothing, rather than scroll the page.
        ...(question?.mode === 'recall' && !answered && { Space: reveal }),
        Escape: onExit,
        // Bound only while there is something to undo, so the browser keeps Ctrl/Cmd+Z otherwise.
        ...(canUndo && {
            z: (event: globalThis.KeyboardEvent) => {
                if (!event.shiftKey) undo();
            },
            'Mod+z': undo,
        }),
    });

    useScrollToTop(index);

    const renderHeader = (children?: ReactNode, overlap: boolean | 'grid' = true) => (
        <div className="contents" onKeyDown={typedAnswer && !answered ? keepEnterOnButton : undefined}>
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
        </div>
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
    const isImageGrid = question.mode === 'meaning';
    const isTiles = question.mode === 'tiles';

    const removedCount = question.mode === 'recall' || question.mode === 'tiles' ? 0 : hintEliminationCount(question);
    const hintOffered = !ungraded && !question.isRetry && removedCount > 0;
    const removedLabel = hint ? describeRemoved(hint.eliminated) : '';
    const clawsisted = isCorrect && hint !== undefined && !question.isRetry;
    const lastResult = results.at(-1);
    const nextReview =
        clawsisted && lastResult?.nextDue && lastResult.reviewedAt
            ? formatInterval(lastResult.nextDue, new Date(lastResult.reviewedAt))
            : null;

    const recallIntervals = () => {
        const given = answered ? graded : undefined;
        const before = given ? (given.before ?? undefined) : progressBefore(card.id, graded);
        const at = reviewTime(before, given ? new Date(given.reviewedAt) : previewedAt);
        const dueDates = previewDueDates(before, at);
        return GRADES.map((grade) => formatInterval(dueDates[grade], at));
    };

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

    const feedbackPanel = answered && (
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
            {!isCorrect && question.mode !== 'recall' && (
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
    );

    return (
        <div className={isTiles ? TILES_GRID : 'flex flex-col'}>
            {renderHeader(bandContent, isTiles ? 'grid' : !isImageGrid)}
            <div aria-live="polite" className="sr-only">
                {hint ? `Cat Paw hint: ${removedLabel} removed.` : ''}
            </div>

            <p aria-live="polite" className="sr-only" data-testid="undo-announcement">
                {undone ? 'Answer undone. Choose again.' : ''}
            </p>

            <section
                key={`${index}:${question.key}`}
                className={`animate-pop-in ${isTiles ? 'col-start-1 row-span-4 row-start-2 grid grid-rows-subgrid' : 'flex flex-col items-center gap-5'} ${isImageGrid ? 'pt-6' : ''}`}
            >
                {!isImageGrid && <QuestionPrompt question={question} answerShown={revealed} />}

                {question.mode === 'recall' ? (
                    <RecallCard
                        card={card}
                        intervals={revealed ? recallIntervals() : null}
                        selected={selected}
                        onReveal={reveal}
                        onGrade={choose}
                        showReading={showReading}
                        groupRef={optionsRef}
                    />
                ) : question.mode === 'tiles' ? (
                    <TileBuilder
                        question={question}
                        tray={tray}
                        correct={answered ? isCorrect : null}
                        onPlace={placeChip}
                        onRemove={removeChip}
                        onCheck={check}
                        groupRef={optionsRef}
                    >
                        {feedbackPanel}
                    </TileBuilder>
                ) : (
                    <AnswerOptions
                        question={question}
                        selected={selected}
                        onChoose={choose}
                        showReading={showReading}
                        eliminated={hint?.eliminated}
                        groupRef={optionsRef}
                    />
                )}

                {!isTiles && feedbackPanel}

                {!answered && !typedAnswer && (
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

/**
 * Spots the second half of a double tap or key press after a reveal or an advance: it must not grade the answer just
 * revealed, nor reveal the next recall card before the learner has thought about it.
 */
function useDoublePressGuard(): { start: () => void; isSecond: () => boolean } {
    const startedAt = useRef(-Infinity);
    const start = useCallback(() => {
        startedAt.current = performance.now();
    }, []);
    const isSecond = useCallback(() => performance.now() - startedAt.current < DOUBLE_PRESS_MS, []);
    return { start, isSecond };
}

function describeRemoved(eliminated: readonly number[]): string {
    const numbers = eliminated.map((i) => i + 1);
    return numbers.length === 1 ? `option ${numbers[0]}` : `options ${numbers.join(' and ')}`;
}

const PROMPT_PHOTO = 'w-64 sm:w-72';
const REVEALED_PHOTO = 'w-44 [@media(min-height:741px)]:w-64 sm:[@media(min-height:821px)]:w-72';
// One screen tall. Rows: the band's content, the photo above and below the band's edge (together 8rem up to 16rem or
// 18rem, whatever the rest leaves free), the phrase, and the tray with the bank and Check. `-mb-16` cancels the page's
// own bottom padding, and `svh` keeps a phone's collapsing toolbar from resizing the photo.
const TILES_GRID =
    'grid h-[calc(100svh-var(--safe-bottom))] -mb-16 content-start grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(4.5rem,9rem)_minmax(3.5rem,7rem)_auto_auto] sm:grid-rows-[auto_minmax(4.5rem,10rem)_minmax(3.5rem,8rem)_auto_auto]';

/** With `answerShown` (recall) only the photo is left: the answer below repeats the phrase as its translation. */
function QuestionPrompt({ question, answerShown }: { question: QuizQuestion; answerShown: boolean }) {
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
                    className={`text-2xl font-bold text-ink ${question.mode === 'tiles' ? 'max-sm:[@media(max-height:740px)]:text-xl' : ''} ${getLanguage(card.sourceLang).fontClass}`}
                >
                    {card.source.text}
                </p>
            </>
        );

    if (question.mode === 'tiles') {
        return (
            <div data-testid="quiz-prompt" className="relative z-10 row-span-3 grid grid-rows-subgrid text-center">
                {/* The frame is static so that the credit above it gets the whole width, however small the photo is. */}
                <div className="relative row-span-2 flex justify-center [container-type:size]">
                    <CatImage
                        src={card.imageUrl}
                        shape="square"
                        framed
                        credit={card.photo}
                        className="static! h-fit w-[100cqh] text-white"
                    />
                </div>
                <div className="pt-2 pb-3">{text}</div>
            </div>
        );
    }

    return (
        <div
            data-testid="quiz-prompt"
            className="relative z-10 -mt-32 flex flex-col items-center gap-3 text-center sm:-mt-36"
        >
            <CatImage
                src={card.imageUrl}
                shape="square"
                framed
                credit={card.photo}
                className={`${answerShown ? REVEALED_PHOTO : PROMPT_PHOTO} text-white`}
            />
            {!answerShown && text}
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
