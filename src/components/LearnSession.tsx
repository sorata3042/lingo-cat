'use client';

import { PartyPopper } from 'lucide-react';
import { useState } from 'react';

import { useHotkeys } from '@/hooks/useHotkeys';
import { useScrollToTop } from '@/hooks/useScrollToTop';
import { useSessionFeedback } from '@/hooks/useSessionFeedback';
import type { PairCard, PairLevel } from '@/lib/pair';
import type { LearnProgressState } from '@/lib/sessionState';

import { CatImage } from './CatImage';
import { Kbd } from './Kbd';
import { PhraseDisplay } from './PhraseDisplay';
import { SessionHeader } from './SessionHeader';

const GOT_IT =
    'inline-flex items-center gap-2 rounded-md border-b-4 border-green-800 bg-green-600 px-8 py-3 text-xl font-bold text-white transition hover:bg-green-700 active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-200 dark:focus-visible:ring-green-400/50';
const TEXT_LINK =
    'rounded-md px-3 py-2 text-sm font-semibold text-ink/60 transition pointer-coarse:min-h-11 hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40';

interface LearnSessionProps {
    level: PairLevel;
    cards: readonly PairCard[];
    /** Size of the next batch; 0 once every card of the unit is learned. */
    nextBatchSize: number;
    onLearnNext: () => void;
    showReading: boolean;
    readingLabel: string | null;
    onToggleReading: () => void;
    soundEffects: boolean;
    onCardsSeen: (cardIds: string[]) => void;
    onStartQuiz: () => void;
    onExit: () => void;
    initialState?: LearnProgressState;
    onStateChange?: (state: LearnProgressState) => void;
}

export function LearnSession({
    level,
    cards,
    nextBatchSize,
    onLearnNext,
    showReading,
    readingLabel,
    onToggleReading,
    soundEffects,
    onCardsSeen,
    onStartQuiz,
    onExit,
    initialState,
    onStateChange,
}: LearnSessionProps) {
    const [index, setIndex] = useState(() => clampIndex(initialState?.index ?? 0, cards.length));
    const [finished, setFinished] = useState(() => initialState?.finished ?? false);
    const feedback = useSessionFeedback(soundEffects);
    const card = cards[index];
    const isLast = index === cards.length - 1;

    const update = (state: LearnProgressState) => {
        setIndex(state.index);
        setFinished(state.finished);
        onStateChange?.(state);
    };

    const advance = nextBatchSize > 0 ? onLearnNext : onStartQuiz;

    const next = () => {
        if (finished) {
            advance();
            return;
        }
        onCardsSeen([card.id]);
        if (isLast) feedback.complete(false);
        update(isLast ? { index, finished: true } : { index: index + 1, finished: false });
    };

    const previous = () => {
        if (!finished && index > 0) update({ index: index - 1, finished: false });
    };

    useHotkeys({
        Enter: next,
        ArrowRight: next,
        ArrowLeft: previous,
        Escape: onExit,
    });

    useScrollToTop(finished ? 'finished' : index);

    return (
        <div className="flex flex-col">
            <SessionHeader
                title={`Learn · ${level.title}`}
                subtitle={`Unit ${level.level}`}
                current={finished ? cards.length : index}
                total={cards.length}
                showReading={showReading}
                readingLabel={readingLabel}
                onToggleReading={onToggleReading}
                onExit={onExit}
                overlap={!finished}
            />

            {finished ? (
                <section className="animate-pop-in flex flex-col items-center gap-4 pt-8 text-center">
                    <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                        <PartyPopper size={32} aria-hidden />
                    </span>
                    <h2 className="text-2xl font-extrabold text-ink">
                        {nextBatchSize > 0
                            ? `${cards.length} ${cards.length === 1 ? 'cat' : 'cats'} learned!`
                            : `Unit ${level.level} learned!`}
                    </h2>
                    <p className="max-w-sm text-ink/70">
                        {nextBatchSize > 0
                            ? 'Meet the rest of this unit, then lock them in with a quiz.'
                            : `You met ${cards.length} new ${cards.length === 1 ? 'phrase' : 'phrases'}. Lock them in with a quick quiz while they're fresh.`}
                    </p>
                    <button type="button" onClick={advance} className={GOT_IT}>
                        {nextBatchSize > 0 ? `Learn next (${nextBatchSize})` : 'Take the Quiz'}{' '}
                        <Kbd tone="onColor">Enter</Kbd>
                    </button>
                    <button type="button" onClick={onExit} className={TEXT_LINK}>
                        Back to path
                    </button>
                </section>
            ) : (
                <div className="flex flex-col items-center gap-5 pb-4">
                    <article key={card.id} className="animate-pop-in flex flex-col items-center gap-5">
                        <CatImage
                            src={card.imageUrl}
                            priority
                            shape="square"
                            framed
                            credit={card.photo}
                            className="z-10 -mt-32 w-64 text-white sm:-mt-36 sm:w-72"
                        />
                        <PhraseDisplay
                            phrase={card.target}
                            lang={card.targetLang}
                            showReading={showReading}
                            translation={{ text: card.source.text, lang: card.sourceLang }}
                        />
                    </article>
                    <button type="button" onClick={next} className={GOT_IT}>
                        Got it <Kbd tone="onColor">Enter</Kbd>
                    </button>
                    {index > 0 && (
                        <button type="button" onClick={previous} className={TEXT_LINK}>
                            <span aria-hidden>←</span> Back
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

function clampIndex(index: number, cardCount: number): number {
    return Math.max(0, Math.min(index, cardCount - 1));
}
