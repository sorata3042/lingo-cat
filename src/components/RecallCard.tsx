import { Check } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';

import type { PairCard } from '@/lib/pair';
import { GRADE_LABELS, GRADES, Grade } from '@/lib/srs';

import { Kbd } from './Kbd';
import { PhraseDisplay } from './PhraseDisplay';

const SHOW_ANSWER =
    'inline-flex min-h-11 items-center gap-2 rounded-md border-b-4 border-blue-800 bg-blue-600 px-8 py-3 text-xl font-bold text-white transition hover:bg-blue-700 active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/50';
const GRADE =
    'flex min-h-14 min-w-0 flex-col items-center justify-center rounded-md border-b-4 px-0.5 py-2 text-center text-white shadow-sm transition enabled:active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 disabled:cursor-default dark:focus-visible:ring-blue-200';
const GRADE_TONES: Record<Grade, string> = {
    [Grade.Again]: 'border-rose-900 bg-rose-700 enabled:hover:bg-rose-800',
    [Grade.Hard]: 'border-orange-900 bg-orange-700 enabled:hover:bg-orange-800',
    [Grade.Good]: 'border-green-900 bg-green-700 enabled:hover:bg-green-800',
    [Grade.Easy]: 'border-blue-800 bg-blue-600 enabled:hover:bg-blue-700',
};

interface RecallCardProps {
    card: PairCard;
    /** What each grade would schedule, in `GRADES` order; null until the answer is shown. */
    intervals: readonly string[] | null;
    selected: number | null;
    onReveal: () => void;
    onGrade: (gradeIndex: number) => void;
    showReading: boolean;
    groupRef: RefObject<HTMLDivElement | null>;
}

export function RecallCard({ card, intervals, selected, onReveal, onGrade, showReading, groupRef }: RecallCardProps) {
    const revealed = intervals !== null;
    const answered = selected !== null;

    // Focus goes to the group, never to a grade, so the key press that reveals can't grade.
    const wasRevealed = useRef(revealed);
    useEffect(() => {
        if (revealed && !wasRevealed.current) groupRef.current?.focus({ preventScroll: true });
        wasRevealed.current = revealed;
    }, [revealed, groupRef]);

    // Enter on a focused grade presses it, instead of reaching the session's Enter shortcut.
    const keepEnterOnButton = (event: KeyboardEvent) => {
        if (event.key === 'Enter') event.stopPropagation();
    };

    return (
        <div className="flex w-full max-w-md min-w-0 flex-col items-center">
            <div aria-live="polite" data-testid="recall-answer">
                {revealed && (
                    <div className="pb-4">
                        <PhraseDisplay
                            phrase={card.target}
                            lang={card.targetLang}
                            showReading={showReading}
                            translation={{ text: card.source.text, lang: card.sourceLang }}
                        />
                    </div>
                )}
            </div>

            {intervals === null ? (
                <button type="button" onClick={onReveal} className={SHOW_ANSWER}>
                    Show answer <Kbd tone="onColor">Space</Kbd>
                </button>
            ) : (
                <div
                    ref={groupRef}
                    tabIndex={-1}
                    role="group"
                    aria-label="How well did you know it?"
                    className="grid w-full grid-cols-4 gap-2 rounded-md focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40"
                >
                    {GRADES.map((grade, i) => {
                        const isPicked = i === selected;
                        return (
                            <button
                                key={grade}
                                type="button"
                                onClick={() => onGrade(i)}
                                onKeyDown={keepEnterOnButton}
                                disabled={answered}
                                aria-label={`${GRADE_LABELS[grade]}, ${intervals[i]}`}
                                aria-keyshortcuts={String(i + 1)}
                                aria-pressed={answered ? isPicked : undefined}
                                className={`${GRADE} ${GRADE_TONES[grade]} ${isPicked ? 'ring-4 ring-ink/70' : ''} ${answered && !isPicked ? 'opacity-50' : ''}`}
                            >
                                <span className="inline-flex items-center gap-1 text-base font-bold sm:text-lg">
                                    {isPicked && <Check size={16} className="shrink-0" aria-hidden />}
                                    {GRADE_LABELS[grade]}
                                </span>
                                <span className="text-xs font-semibold">{intervals[i]}</span>
                                <Kbd tone="onColor" className="mt-1">
                                    {i + 1}
                                </Kbd>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
