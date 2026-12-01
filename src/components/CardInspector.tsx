'use client';

import { ArrowLeft, Check, Dumbbell, RotateCcw, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

import { getLanguage } from '@/data/languages';
import type { PairCard } from '@/lib/pair';
import { buildQuestion, type QuizMode, type QuizOption, type QuizQuestion } from '@/lib/quiz';
import { CARD_STAGE_LABELS, describeCardProgress, type CardProgressDetails, type CardStage } from '@/lib/srs';
import type { UserPairProgress } from '@/types/card';

import { CatImage } from './CatImage';
import { Kbd } from './Kbd';
import { PhraseDisplay } from './PhraseDisplay';
import { ReadingToggle } from './ReadingToggle';

const STAGE_TONES: Record<CardStage, string> = {
    new: 'bg-ink/10 text-ink/70 ring-ink/15',
    learning:
        'bg-amber-100 text-amber-800 ring-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-400/30',
    review: 'bg-sky-100 text-sky-800 ring-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-400/30',
    mastered:
        'bg-green-100 text-green-800 ring-green-300 dark:bg-green-950/60 dark:text-green-300 dark:ring-green-400/30',
};

const PRACTICE_MODES: readonly QuizMode[] = ['match', 'reading', 'meaning'];

const WRAP = 'min-w-0 break-words [overflow-wrap:anywhere]';
const ANSWER =
    'relative w-full min-w-0 rounded-md border-b-4 py-3 pr-4 pl-12 text-center font-semibold text-white shadow-sm transition active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-default dark:focus-visible:ring-blue-400/50';
const ANSWER_IDLE = 'border-blue-800 bg-blue-600 enabled:hover:bg-blue-700';
const ANSWER_CORRECT = 'border-green-900 bg-green-700';
const ANSWER_WRONG = 'animate-wiggle border-rose-800 bg-rose-600';
const PRIMARY =
    'inline-flex items-center justify-center gap-2 rounded-md border-b-4 border-green-800 bg-green-600 px-6 py-2.5 text-lg font-bold text-white transition hover:bg-green-700 active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-200 dark:focus-visible:ring-green-400/50';
const SECONDARY =
    'inline-flex items-center justify-center gap-2 rounded-md border-b-4 border-blue-800 bg-blue-600 px-6 py-2.5 text-lg font-bold text-white transition hover:bg-blue-700 active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/50';
const TEXT_LINK =
    'inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-semibold text-ink/60 transition hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40';

/** Small rounded pill naming a card's FSRS stage (New, Learning, Review, Mastered). */
export function StagePill({ stage }: { stage: CardStage }) {
    return (
        <span
            data-stage={stage}
            className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ring-1 ring-inset ${STAGE_TONES[stage]}`}
        >
            {CARD_STAGE_LABELS[stage]}
        </span>
    );
}

interface CardInspectorProps {
    card: PairCard;
    /** The card's progress for the active pair, `undefined` when it was never introduced. */
    progress: UserPairProgress | undefined;
    /** Reference time for the "Next review" label. */
    now: Date;
    /** All cards of the active pair, used for practice distractors. */
    pool: readonly PairCard[];
    showReading: boolean;
    readingLabel: string | null;
    onToggleReading: () => void;
    onBack: () => void;
}

/**
 * Detail view of one card: full-size photo, phrases, FSRS stats and an ungraded
 * "Practice this card" quick-check. Never touches the store, URL, history or sessionStorage.
 */
export function CardInspector({
    card,
    progress,
    now,
    pool,
    showReading,
    readingLabel,
    onToggleReading,
    onBack,
}: CardInspectorProps) {
    const details = describeCardProgress(progress, now);
    const practice = usePractice(card, pool);
    const mode = practice.state?.question.mode ?? null;
    // While practising, the phrases and stats are hidden: they would give the answer away. Like the quiz, the
    // photo stays as the prompt's cue, except in Phrase-to-Meaning, whose prompt is the phrase alone.
    const showPhoto = mode !== 'meaning';

    return (
        <article className={`flex w-full flex-col gap-5 ${WRAP}`}>
            <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={onBack} aria-label="Back to list" className={`${TEXT_LINK} -ml-3`}>
                    <ArrowLeft size={16} aria-hidden /> Back to list
                </button>
                {readingLabel && (
                    <ReadingToggle showReading={showReading} label={readingLabel} onToggle={onToggleReading} />
                )}
            </div>

            {showPhoto && (
                <CatImage
                    src={card.imageUrl}
                    shape="wide"
                    framed
                    sizes="(max-width: 640px) 100vw, 640px"
                    className="mx-auto w-full max-w-md"
                />
            )}

            {mode === null && (
                <>
                    <div className={`w-full ${WRAP}`}>
                        <PhraseDisplay
                            phrase={card.target}
                            lang={card.targetLang}
                            showReading={showReading}
                            size="md"
                            translation={{ text: card.source.text, lang: card.sourceLang }}
                        />
                    </div>

                    <MemoryStats details={details} />
                </>
            )}

            <PracticeCard card={card} showReading={showReading} practice={practice} />
        </article>
    );
}

function MemoryStats({ details }: { details: CardProgressDetails }) {
    return (
        <section
            aria-label="Memory stats"
            className="flex flex-col gap-3 rounded-md bg-surface p-4 ring-1 ring-ink/10 dark:ring-white/10"
        >
            {details.introduced ? (
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 text-sm">
                    <dt className="font-semibold text-ink/60">Stage</dt>
                    <dd className="justify-self-end">
                        <StagePill stage={details.stage} />
                    </dd>
                    <dt className="font-semibold text-ink/60">Repetitions</dt>
                    <dd className="justify-self-end font-bold text-ink tabular-nums">{details.repetitions}</dd>
                    <dt className="font-semibold text-ink/60">Lapses</dt>
                    <dd className="justify-self-end font-bold text-ink tabular-nums">{details.lapses}</dd>
                    <dt className="font-semibold text-ink/60">Difficulty</dt>
                    <dd className="justify-self-end font-bold text-ink tabular-nums">
                        {details.difficulty === null ? '—' : `${details.difficulty.toFixed(1)} / 10`}
                    </dd>
                    <dt className="font-semibold text-ink/60">Next review</dt>
                    <dd className="justify-self-end text-right font-bold text-ink">{details.nextReview ?? '—'}</dd>
                </dl>
            ) : (
                <div className="flex flex-col items-start gap-2">
                    <StagePill stage={details.stage} />
                    <h3 className="text-lg font-extrabold text-ink">Not yet introduced</h3>
                    <p className="text-sm text-ink/70">Learn this level to start tracking this card.</p>
                </div>
            )}
        </section>
    );
}

interface PracticeState {
    /** Increments per question so each one remounts (focus + pop-in animation). */
    round: number;
    question: QuizQuestion;
    selected: number | null;
}

interface Practice {
    /** The question on screen, `null` when not practising. */
    state: PracticeState | null;
    /** Focus "Practice this card" when it next mounts (only after "Done", so focus isn't lost). */
    refocusStart: boolean;
    start: () => void;
    finish: () => void;
    choose: (optionIndex: number) => void;
}

function randomMode(): QuizMode {
    return PRACTICE_MODES[Math.floor(Math.random() * PRACTICE_MODES.length)] ?? 'match';
}

/** State of the ungraded quick-check, held by the inspector so it can hide what would give the answer away. */
function usePractice(card: PairCard, pool: readonly PairCard[]): Practice {
    const [state, setState] = useState<PracticeState | null>(null);
    const [refocusStart, setRefocusStart] = useState(false);
    // Round of the last answered question, set synchronously so a double tap or key
    // press landing before the re-render can't answer the same question twice.
    const answeredRound = useRef<number | null>(null);
    // Rounds keep counting across "Done", so a restarted practice never reuses an answered round.
    const lastRound = useRef(0);

    const start = () => {
        const question = buildQuestion(card, randomMode(), pool, Math.random);
        lastRound.current += 1;
        setState({ round: lastRound.current, question, selected: null });
    };

    const finish = () => {
        setState(null);
        setRefocusStart(true);
    };

    const choose = (optionIndex: number) => {
        if (!state || state.selected !== null || answeredRound.current === state.round) return;
        if (optionIndex < 0 || optionIndex >= state.question.options.length) return;
        answeredRound.current = state.round;
        setState({ ...state, selected: optionIndex });
    };

    return { state, refocusStart, start, finish, choose };
}

/** Ungraded one-question quick-check for a single card. */
function PracticeCard({
    card,
    showReading,
    practice: { state: practice, refocusStart, start, finish, choose },
}: {
    card: PairCard;
    showReading: boolean;
    practice: Practice;
}) {
    const questionRef = useRef<HTMLDivElement>(null);
    // Round of the unanswered question on screen. React ignores `autoFocus` on a div, so the question group
    // is focused here (once per question, never on later re-renders such as an F toggle).
    const unansweredRound = practice !== null && practice.selected === null ? practice.round : null;

    useLayoutEffect(() => {
        if (unansweredRound !== null) questionRef.current?.focus();
    }, [unansweredRound]);

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
        if (!/^[1-4]$/.test(event.key)) return;
        event.preventDefault();
        if (event.repeat) return;
        choose(Number(event.key) - 1);
    };

    const answered = practice !== null && practice.selected !== null;
    const isCorrect = answered && practice.selected === practice.question.correctIndex;
    const announcement = answered ? (isCorrect ? 'Correct!' : 'Not quite') : '';

    return (
        <section aria-label="Practice this card" className={`flex flex-col items-center gap-4 ${WRAP}`}>
            {practice === null ? (
                <button
                    type="button"
                    onClick={start}
                    // Only after "Done", so focus returns here instead of being lost.
                    autoFocus={refocusStart}
                    className={SECONDARY}
                >
                    <Dumbbell size={18} aria-hidden /> Practice this card
                </button>
            ) : (
                <div
                    key={practice.round}
                    ref={questionRef}
                    role="group"
                    aria-label="Practice question"
                    tabIndex={-1}
                    onKeyDown={onKeyDown}
                    className="animate-pop-in flex w-full min-w-0 flex-col items-center gap-4 rounded-md focus-visible:outline-none"
                >
                    <PracticePrompt question={practice.question} showReading={showReading} />

                    <div
                        role="group"
                        aria-label="Answer options"
                        className="mx-auto flex w-full max-w-md min-w-0 flex-col gap-3"
                    >
                        {practice.question.options.map((option, i) => {
                            const isAnswer = i === practice.question.correctIndex;
                            const isPicked = i === practice.selected;
                            let state = ANSWER_IDLE;
                            if (answered && isAnswer) state = ANSWER_CORRECT;
                            else if (answered && isPicked) state = ANSWER_WRONG;
                            else if (answered) state = `${ANSWER_IDLE} opacity-50`;
                            const marker =
                                answered && isAnswer ? (
                                    <Check size={18} aria-hidden />
                                ) : answered && isPicked ? (
                                    <X size={18} aria-hidden />
                                ) : (
                                    i + 1
                                );
                            return (
                                <button
                                    key={option.key}
                                    type="button"
                                    onClick={() => choose(i)}
                                    disabled={answered}
                                    aria-label={`Option ${i + 1}: ${option.text}`}
                                    data-correct={answered && isAnswer ? 'true' : undefined}
                                    className={`${ANSWER} ${state}`}
                                >
                                    <span className="absolute top-1/2 left-4 -translate-y-1/2 text-sm font-bold text-white/90">
                                        {marker}
                                    </span>
                                    <PracticeOption option={option} showReading={showReading} />
                                </button>
                            );
                        })}
                    </div>

                    {answered ? (
                        <>
                            {/* The card's phrases were hidden while answering; reveal them now. */}
                            <div role="group" aria-label="Correct answer" className={`w-full ${WRAP}`}>
                                <PhraseDisplay
                                    phrase={card.target}
                                    lang={card.targetLang}
                                    showReading={showReading}
                                    size="md"
                                    translation={{ text: card.source.text, lang: card.sourceLang }}
                                />
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-3">
                                <button type="button" onClick={start} autoFocus className={PRIMARY}>
                                    <RotateCcw size={18} aria-hidden /> Try another
                                </button>
                                <button type="button" onClick={finish} className={TEXT_LINK}>
                                    Done
                                </button>
                            </div>
                        </>
                    ) : (
                        <p className="hidden text-center text-xs text-ink/50 sm:block dark:text-ink/60">
                            Press <Kbd>1</Kbd>–<Kbd>4</Kbd> to answer
                        </p>
                    )}
                </div>
            )}

            <p
                aria-live="polite"
                className={`text-xl font-bold empty:hidden ${isCorrect ? 'text-green-700 dark:text-green-400' : 'text-rose-600 dark:text-rose-400'}`}
            >
                {announcement}
            </p>
        </section>
    );
}

function PracticePrompt({ question, showReading }: { question: QuizQuestion; showReading: boolean }) {
    const { card } = question;

    if (question.mode === 'reading') {
        // The reading aid is the answer here, so it is never shown in the prompt.
        return (
            <div className={`flex w-full flex-col items-center gap-1 text-center ${WRAP}`}>
                <p className="text-sm font-semibold text-ink/60">How do you read this?</p>
                <p
                    lang={card.targetLang}
                    className={`text-3xl font-bold tracking-wide text-blue-600 dark:text-blue-400 ${getLanguage(card.targetLang).fontClass}`}
                >
                    {card.target.text}
                </p>
            </div>
        );
    }

    if (question.mode === 'meaning') {
        return (
            <div className={`flex w-full flex-col items-center gap-1 text-center ${WRAP}`}>
                <p className="text-sm font-semibold text-ink/60">What does this mean?</p>
                <PhraseDisplay phrase={card.target} lang={card.targetLang} showReading={showReading} size="md" />
            </div>
        );
    }

    return (
        <div className={`flex w-full flex-col items-center gap-1 text-center ${WRAP}`}>
            <p className="text-sm font-semibold text-ink/60">Which phrase means…</p>
            <p
                lang={card.sourceLang}
                className={`text-2xl font-bold text-ink ${getLanguage(card.sourceLang).fontClass}`}
            >
                {card.source.text}
            </p>
        </div>
    );
}

function PracticeOption({ option, showReading }: { option: QuizOption; showReading: boolean }) {
    const font = getLanguage(option.lang).fontClass;
    return (
        <span className={`flex flex-col ${WRAP}`}>
            {showReading && option.reading && (
                <span lang={option.lang} className={`text-xs text-white/90 sm:text-sm ${font}`}>
                    {option.reading}
                </span>
            )}
            <span lang={option.lang} className={`text-lg font-bold sm:text-xl ${font}`}>
                {option.text}
            </span>
        </span>
    );
}
