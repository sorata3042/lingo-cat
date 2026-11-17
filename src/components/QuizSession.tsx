'use client';

import { ArrowRight, Check, CircleCheck, CircleX, RotateCcw, Trophy, X } from 'lucide-react';
import { useState } from 'react';

import { getLanguage } from '@/data/languages';
import { useHotkeys } from '@/hooks/useHotkeys';
import { readingAid, type PairCard } from '@/lib/pair';
import { buildQuestion, QUIZ_MODE_LABELS, type QuizOption, type QuizQuestion } from '@/lib/quiz';
import { formatInterval, gradeAnswer, type Grade } from '@/lib/srs';
import type { UserPairProgress } from '@/types/card';

import { CatImage } from './CatImage';
import { Kbd } from './Kbd';
import { PhraseDisplay } from './PhraseDisplay';
import { SessionHeader } from './SessionHeader';

interface QuizSessionProps {
    title: string;
    subtitle?: string;
    questions: QuizQuestion[];
    /** All cards of the active language pair, used to build retry questions. */
    pool: readonly PairCard[];
    showReading: boolean;
    readingLabel: string | null;
    onToggleReading: () => void;
    onGrade: (cardId: string, grade: Grade) => UserPairProgress;
    onRestart: () => void;
    onExit: () => void;
}

interface CardResult {
    card: PairCard;
    correct: boolean;
    nextDue: string;
    reviewedAt: string;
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
    onRestart,
    onExit,
}: QuizSessionProps) {
    const [queue, setQueue] = useState(initialQuestions);
    const [index, setIndex] = useState(0);
    const [selected, setSelected] = useState<number | null>(null);
    const [results, setResults] = useState<CardResult[]>([]);

    const finished = index >= queue.length;
    const question = finished ? null : queue[index];
    const answered = selected !== null;
    const firstTryTotal = initialQuestions.length;

    const choose = (optionIndex: number) => {
        if (!question || answered || optionIndex >= question.options.length) return;
        const correct = optionIndex === question.correctIndex;
        setSelected(optionIndex);

        if (question.isRetry) return;
        const progress = onGrade(question.card.id, gradeAnswer(correct));
        setResults((prev) => [
            ...prev,
            { card: question.card, correct, nextDue: progress.dueDate, reviewedAt: progress.lastReviewedAt },
        ]);
        if (!correct) {
            // Ask missed cards once more at the end of the session (ungraded).
            const retry = buildQuestion(question.card, question.mode, pool, Math.random, true);
            setQueue((prev) => [...prev, retry]);
        }
    };

    const advance = () => {
        if (!answered) return;
        setSelected(null);
        setIndex((i) => i + 1);
    };

    useHotkeys({
        '1': () => choose(0),
        '2': () => choose(1),
        '3': () => choose(2),
        '4': () => choose(3),
        Enter: () => (finished ? onRestart() : advance()),
        Escape: onExit,
    });

    const header = (
        <SessionHeader
            title={title}
            subtitle={subtitle}
            current={finished ? queue.length : index}
            total={queue.length}
            showReading={showReading}
            readingLabel={readingLabel}
            onToggleReading={onToggleReading}
            onExit={onExit}
        />
    );

    if (finished || !question) {
        return (
            <div className="flex flex-col gap-5">
                {header}
                <QuizSummary
                    results={results}
                    total={firstTryTotal}
                    showReading={showReading}
                    onRestart={onRestart}
                    onExit={onExit}
                />
            </div>
        );
    }

    const { card } = question;
    const isCorrect = answered && selected === question.correctIndex;
    const isImageGrid = question.mode === 'meaning';

    return (
        <div className="flex flex-col gap-5">
            {header}

            <section
                key={question.key}
                className="animate-pop-in flex flex-col gap-4 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-ink/5 sm:p-6"
            >
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                    <span className="rounded-full bg-blue-100 px-2.5 py-1 text-blue-700">
                        {QUIZ_MODE_LABELS[question.mode]}
                    </span>
                    {question.isRetry && (
                        <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-700">Second chance</span>
                    )}
                </div>

                <QuestionPrompt question={question} showReading={showReading} />

                <div
                    role="group"
                    aria-label="Answer options"
                    className={`grid gap-2 sm:gap-3 ${isImageGrid ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}
                >
                    {question.options.map((option, i) => {
                        const isAnswer = i === question.correctIndex;
                        const isPicked = i === selected;
                        let state = 'border-ink/10 bg-white hover:border-blue-300 hover:bg-blue-50';
                        if (answered && isAnswer) state = 'border-emerald-500 bg-emerald-50';
                        else if (answered && isPicked) state = 'animate-wiggle border-rose-400 bg-rose-50';
                        else if (answered) state = 'border-ink/10 bg-white opacity-50';

                        return (
                            <button
                                key={option.key}
                                type="button"
                                onClick={() => choose(i)}
                                disabled={answered}
                                aria-label={`Option ${i + 1}: ${option.text}`}
                                className={`relative flex rounded-2xl border-2 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-default ${
                                    isImageGrid ? 'flex-col gap-2 p-2' : 'items-center gap-3 p-3'
                                } ${state}`}
                            >
                                <span className="absolute top-2 right-2 z-10 inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/90 text-xs font-bold text-ink/50 shadow-sm">
                                    {answered && isAnswer ? (
                                        <Check size={14} className="text-emerald-600" />
                                    ) : answered && isPicked ? (
                                        <X size={14} className="text-rose-500" />
                                    ) : (
                                        i + 1
                                    )}
                                </span>
                                <OptionContent option={option} showReading={showReading} />
                            </button>
                        );
                    })}
                </div>

                {answered && (
                    <div
                        role="status"
                        className={`animate-pop-in flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center ${
                            isCorrect ? 'bg-emerald-50 ring-1 ring-emerald-200' : 'bg-rose-50 ring-1 ring-rose-200'
                        }`}
                    >
                        <div className="flex flex-1 items-center gap-3">
                            {isCorrect ? (
                                <CircleCheck size={28} className="shrink-0 text-emerald-600" aria-hidden />
                            ) : (
                                <CircleX size={28} className="shrink-0 text-rose-500" aria-hidden />
                            )}
                            <div className="min-w-0">
                                <p className={`font-bold ${isCorrect ? 'text-emerald-700' : 'text-rose-600'}`}>
                                    {isCorrect ? 'Purr-fect!' : 'Not quite. Here it is:'}
                                </p>
                                <PhraseDisplay
                                    phrase={card.target}
                                    lang={card.targetLang}
                                    showReading={showReading}
                                    size="md"
                                    align="left"
                                />
                                <p
                                    lang={card.sourceLang}
                                    className={`text-sm font-medium text-ink/70 ${getLanguage(card.sourceLang).fontClass}`}
                                >
                                    {card.source.text}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={advance}
                            autoFocus
                            className="inline-flex items-center gap-2 self-end rounded-full bg-ink px-5 py-3 font-semibold text-white shadow-md transition hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 sm:self-center"
                        >
                            Continue <ArrowRight size={18} aria-hidden />
                            <Kbd className="border-white/20 bg-white/10 text-white/80">Enter</Kbd>
                        </button>
                    </div>
                )}

                {!answered && (
                    <p className="hidden text-center text-xs text-ink/50 sm:block">
                        Press <Kbd>1</Kbd>–<Kbd>4</Kbd> to answer
                    </p>
                )}
            </section>
        </div>
    );
}

function OptionContent({ option, showReading }: { option: QuizOption; showReading: boolean }) {
    const font = getLanguage(option.lang).fontClass;

    if (option.imageUrl) {
        return (
            <>
                <CatImage src={option.imageUrl} sizes="(max-width: 640px) 45vw, 320px" />
                <span lang={option.lang} className={`px-1 pb-1 text-sm font-semibold text-ink sm:text-base ${font}`}>
                    {option.text}
                </span>
            </>
        );
    }

    return (
        <span className="flex flex-col pr-8">
            {showReading && option.reading && (
                <span lang={option.lang} className={`text-xs text-blue-600 sm:text-sm ${font}`}>
                    {option.reading}
                </span>
            )}
            <span lang={option.lang} className={`text-xl font-bold text-ink sm:text-2xl ${font}`}>
                {option.text}
            </span>
        </span>
    );
}

function QuestionPrompt({ question, showReading }: { question: QuizQuestion; showReading: boolean }) {
    const { card } = question;

    if (question.mode === 'reading') {
        // The reading aid is the answer here, so it is never shown in the prompt.
        return (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
                <p className="text-sm font-medium text-ink/60">How do you read this?</p>
                <p
                    lang={card.targetLang}
                    className={`text-5xl font-bold tracking-wide text-ink sm:text-6xl ${getLanguage(card.targetLang).fontClass}`}
                >
                    {card.target.text}
                </p>
            </div>
        );
    }

    if (question.mode === 'meaning') {
        return (
            <div className="flex flex-col items-center gap-2 py-2 text-center">
                <p className="text-sm font-medium text-ink/60">Which cat means…</p>
                <PhraseDisplay phrase={card.target} lang={card.targetLang} showReading={showReading} />
            </div>
        );
    }

    return (
        <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,14rem)_1fr]">
            <CatImage
                src={card.imageUrl}
                className="mx-auto max-w-xs sm:max-w-none"
                sizes="(max-width: 640px) 80vw, 224px"
            />
            <div className="text-center sm:text-left">
                <p className="text-sm font-medium text-ink/60">How do you say…</p>
                <p
                    lang={card.sourceLang}
                    className={`text-2xl font-extrabold text-ink sm:text-3xl ${getLanguage(card.sourceLang).fontClass}`}
                >
                    “{card.source.text}”
                </p>
            </div>
        </div>
    );
}

interface QuizSummaryProps {
    results: CardResult[];
    total: number;
    showReading: boolean;
    onRestart: () => void;
    onExit: () => void;
}

function QuizSummary({ results, total, showReading, onRestart, onExit }: QuizSummaryProps) {
    const correct = results.filter((r) => r.correct).length;
    const perfect = total > 0 && correct === total;
    const reference = new Date(results.at(-1)?.reviewedAt ?? 0);

    return (
        <section className="animate-pop-in flex flex-col gap-5 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-ink/5 sm:p-8">
            <div className="flex flex-col items-center gap-2 text-center">
                <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-500">
                    <Trophy size={32} aria-hidden />
                </span>
                <h2 className="text-2xl font-extrabold text-ink">
                    {perfect ? 'Flawless, cool cat!' : 'Quiz complete!'}
                </h2>
                <p className="text-ink/70">
                    <span className="font-bold text-ink">{correct}</span> of {total} correct on the first try
                </p>
            </div>

            <ul className="divide-y divide-ink/5 rounded-2xl ring-1 ring-ink/5">
                {results.map(({ card, correct: ok, nextDue }) => {
                    const reading = showReading ? readingAid(card.target) : null;
                    return (
                        <li key={card.id} className="flex items-center gap-3 px-3 py-2.5">
                            {ok ? (
                                <CircleCheck size={20} className="shrink-0 text-emerald-500" aria-label="Correct" />
                            ) : (
                                <CircleX size={20} className="shrink-0 text-rose-500" aria-label="Missed" />
                            )}
                            <div className="min-w-0 flex-1">
                                <p
                                    lang={card.targetLang}
                                    className={`truncate font-semibold text-ink ${getLanguage(card.targetLang).fontClass}`}
                                >
                                    {card.target.text}
                                    {reading && (
                                        <span className="ml-2 text-sm font-normal text-blue-600">{reading}</span>
                                    )}
                                </p>
                                <p lang={card.sourceLang} className="truncate text-xs text-ink/60">
                                    {card.source.text}
                                </p>
                            </div>
                            <span className="shrink-0 text-xs text-ink/50">
                                Next {formatInterval(nextDue, reference)}
                            </span>
                        </li>
                    );
                })}
            </ul>

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                <button
                    type="button"
                    onClick={onRestart}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-blue-500 px-6 py-3 font-semibold text-white shadow-md shadow-blue-500/30 transition hover:bg-blue-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                >
                    <RotateCcw size={18} aria-hidden /> Quiz again{' '}
                    <Kbd className="border-white/30 bg-white/20 text-white">Enter</Kbd>
                </button>
                <button
                    type="button"
                    onClick={onExit}
                    className="rounded-full px-6 py-3 font-semibold text-ink/70 transition hover:bg-ink/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                >
                    Back to path
                </button>
            </div>
        </section>
    );
}
