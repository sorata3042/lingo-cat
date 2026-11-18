'use client';

import { ArrowLeft, ArrowRight, PartyPopper } from 'lucide-react';
import { useState } from 'react';

import { getLanguage } from '@/data/languages';
import { useHotkeys } from '@/hooks/useHotkeys';
import type { PairLevel } from '@/lib/pair';

import { CatImage } from './CatImage';
import { Kbd } from './Kbd';
import { PhraseDisplay } from './PhraseDisplay';
import { SessionHeader } from './SessionHeader';

interface LearnSessionProps {
    level: PairLevel;
    showReading: boolean;
    readingLabel: string | null;
    onToggleReading: () => void;
    /** Called once per card after the learner has seen it. */
    onCardsSeen: (cardIds: string[]) => void;
    onStartQuiz: () => void;
    onExit: () => void;
}

/** Visual mnemonic discovery: step through the level's cards one by one. */
export function LearnSession({
    level,
    showReading,
    readingLabel,
    onToggleReading,
    onCardsSeen,
    onStartQuiz,
    onExit,
}: LearnSessionProps) {
    const [index, setIndex] = useState(0);
    const [finished, setFinished] = useState(false);
    const cards = level.cards;
    const card = cards[index];
    const isLast = index === cards.length - 1;

    const next = () => {
        if (finished) {
            onStartQuiz();
            return;
        }
        onCardsSeen([card.id]);
        if (isLast) setFinished(true);
        else setIndex(index + 1);
    };

    const previous = () => {
        if (!finished && index > 0) setIndex(index - 1);
    };

    useHotkeys({
        Enter: next,
        ArrowRight: next,
        ArrowLeft: previous,
        Escape: onExit,
    });

    return (
        <div className="flex flex-col gap-5">
            <SessionHeader
                title={`Learn · ${level.title}`}
                subtitle={`Level ${level.level}`}
                current={finished ? cards.length : index}
                total={cards.length}
                showReading={showReading}
                readingLabel={readingLabel}
                onToggleReading={onToggleReading}
                onExit={onExit}
            />

            {finished ? (
                <section className="animate-pop-in flex flex-col items-center gap-4 rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-ink/5">
                    <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-blue-100 text-blue-500">
                        <PartyPopper size={32} aria-hidden />
                    </span>
                    <h2 className="text-2xl font-extrabold text-ink">Level {level.level} learned!</h2>
                    <p className="max-w-sm text-ink/70">
                        You met {cards.length} new phrases. Lock them in with a quick quiz while they&apos;re fresh.
                    </p>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                        <button
                            type="button"
                            onClick={onStartQuiz}
                            className="inline-flex items-center justify-center gap-2 rounded-full bg-blue-500 px-6 py-3 font-semibold text-white shadow-md shadow-blue-500/30 transition hover:bg-blue-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                        >
                            Take the Quiz <Kbd className="border-white/30 bg-white/20 text-white">Enter</Kbd>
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
            ) : (
                <article
                    key={card.id}
                    className="animate-pop-in grid gap-5 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-ink/5 sm:p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start"
                >
                    <CatImage src={card.imageUrl} priority />

                    <div className="flex flex-col items-center gap-4 md:items-start">
                        <PhraseDisplay
                            phrase={card.target}
                            lang={card.targetLang}
                            showReading={showReading}
                            align="responsive"
                        />
                        <p
                            lang={card.sourceLang}
                            className={`text-center text-xl font-semibold text-ink md:text-left ${getLanguage(card.sourceLang).fontClass}`}
                        >
                            {card.source.text}
                        </p>
                    </div>
                </article>
            )}

            {!finished && (
                <nav className="flex items-center justify-between gap-3" aria-label="Card navigation">
                    <button
                        type="button"
                        onClick={previous}
                        disabled={index === 0}
                        className="inline-flex items-center gap-2 rounded-full px-4 py-3 font-semibold text-ink/70 transition hover:bg-ink/5 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                    >
                        <ArrowLeft size={18} aria-hidden /> Back
                    </button>
                    <button
                        type="button"
                        onClick={next}
                        className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 font-semibold text-white shadow-md transition hover:bg-ink/90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                    >
                        {isLast ? 'Finish' : 'Next'} <ArrowRight size={18} aria-hidden />
                        <Kbd className="border-white/20 bg-white/10 text-white/80">Enter</Kbd>
                    </button>
                </nav>
            )}
        </div>
    );
}
