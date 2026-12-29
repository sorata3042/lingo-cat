import { Check, X } from 'lucide-react';
import type { Ref } from 'react';

import { getLanguage } from '@/data/languages';
import type { QuizOption, QuizQuestion } from '@/lib/quiz';

import { CatImage } from './CatImage';
import { PhraseText } from './PhraseText';

const WRAP = 'min-w-0 break-words [overflow-wrap:anywhere]';
const ANSWER =
    'relative w-full min-w-0 rounded-md border-b-4 px-12 py-3 text-center font-semibold text-white shadow-sm transition active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-default dark:focus-visible:ring-blue-400/50';
const ANSWER_IDLE = 'border-blue-800 bg-blue-600 enabled:hover:bg-blue-700';
const ANSWER_CORRECT = 'border-green-900 bg-green-700';
const ANSWER_WRONG = 'animate-wiggle border-rose-800 bg-rose-600';

interface AnswerOptionsProps {
    question: QuizQuestion;
    /** Index of the picked option, or null while unanswered. */
    selected: number | null;
    onChoose: (optionIndex: number) => void;
    showReading: boolean;
    /** Indices removed by a Cat Paw hint: disabled, dimmed and ignored. Absent in the inspector's practice check. */
    eliminated?: readonly number[];
    /** The answer group itself, made focusable so the quiz can return focus to it after an Undo. */
    groupRef?: Ref<HTMLDivElement>;
}

/**
 * The 4 answer buttons of a quiz question, shared by the quiz and the inspector's practice check so both
 * play the same game: stacked blue buttons, or (Phrase-to-Meaning) a 2×2 grid of cat photos with their
 * translations. Once answered, the right option turns green and a wrong pick rose. Keys `1`–`4` are
 * handled by the caller.
 */
export function AnswerOptions({ question, selected, onChoose, showReading, eliminated, groupRef }: AnswerOptionsProps) {
    const answered = selected !== null;
    const isImageGrid = question.mode === 'meaning';

    return (
        <div
            ref={groupRef}
            tabIndex={groupRef ? -1 : undefined}
            role="group"
            aria-label="Answer options"
            className={`rounded-md focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40 ${
                isImageGrid
                    ? 'grid w-full max-w-md min-w-0 grid-cols-2 gap-3 sm:gap-4'
                    : 'mx-auto flex w-full max-w-md min-w-0 flex-col gap-3'
            }`}
        >
            {question.options.map((option, i) => {
                const isAnswer = i === question.correctIndex;
                const isPicked = i === selected;
                const marker =
                    answered && isAnswer ? (
                        <Check size={18} aria-hidden />
                    ) : answered && isPicked ? (
                        <X size={18} aria-hidden />
                    ) : (
                        i + 1
                    );
                const removed = eliminated?.includes(i) ?? false;
                const common = {
                    type: 'button',
                    onClick: () => onChoose(i),
                    disabled: answered || removed,
                    'aria-label': `Option ${i + 1}: ${option.text}${removed ? ' (removed by Cat Paw hint)' : ''}`,
                    'data-removed': removed ? 'true' : undefined,
                    'data-correct': answered && isAnswer ? 'true' : undefined,
                } as const;

                if (isImageGrid) {
                    let ring = 'hover:ring-4 hover:ring-blue-300';
                    if (removed) ring = 'opacity-30 grayscale';
                    else if (answered && isAnswer) ring = 'ring-4 ring-green-500';
                    else if (answered && isPicked) ring = 'animate-wiggle ring-4 ring-rose-500';
                    else if (answered) ring = 'opacity-50';
                    return (
                        <button
                            key={option.key}
                            {...common}
                            className={`relative flex min-w-0 flex-col gap-2 rounded-md text-center transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 disabled:cursor-default ${ring}`}
                        >
                            <span className="absolute top-3 left-3 z-10 inline-flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-xs font-bold text-white">
                                {marker}
                            </span>
                            <OptionContent option={option} showReading={showReading} />
                        </button>
                    );
                }

                let state = ANSWER_IDLE;
                if (removed) state = `${ANSWER_IDLE} border-dashed opacity-30 line-through`;
                else if (answered && isAnswer) state = ANSWER_CORRECT;
                else if (answered && isPicked) state = ANSWER_WRONG;
                else if (answered) state = `${ANSWER_IDLE} opacity-50`;
                return (
                    <button key={option.key} {...common} className={`${ANSWER} ${state}`}>
                        <span className="absolute top-1/2 left-4 -translate-y-1/2 text-sm font-bold text-white/90">
                            {marker}
                        </span>
                        <OptionContent option={option} showReading={showReading} />
                    </button>
                );
            })}
        </div>
    );
}

function OptionContent({ option, showReading }: { option: QuizOption; showReading: boolean }) {
    const font = getLanguage(option.lang).fontClass;

    if (option.imageUrl) {
        return (
            <>
                <CatImage src={option.imageUrl} shape="square" framed sizes="(max-width: 640px) 45vw, 200px" />
                <span
                    lang={option.lang}
                    className={`px-1 pb-1 text-sm font-semibold text-ink sm:text-base ${font} ${WRAP}`}
                >
                    {option.text}
                </span>
            </>
        );
    }

    return (
        <span className={`flex flex-col ${WRAP}`}>
            {showReading && option.reading && !option.segments && (
                <span lang={option.lang} className={`text-xs text-white/90 sm:text-sm ${font}`}>
                    {option.reading}
                </span>
            )}
            <span
                lang={option.lang}
                className={`text-lg font-bold sm:text-xl ${option.segments ? 'leading-[2.6]' : ''} ${font}`}
            >
                <PhraseText text={option.text} segments={option.segments} showReading={showReading} />
            </span>
        </span>
    );
}
