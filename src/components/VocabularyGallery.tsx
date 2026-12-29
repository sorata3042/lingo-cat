'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';

import { getLanguage } from '@/data/languages';
import { readingAid, readingSegments, type PairCard, type PairLevel } from '@/lib/pair';
import { getCardStage, getPairProgress, type CardStage } from '@/lib/srs';
import type { PairKey, ProgressMap } from '@/types/card';

import { CardInspector, StagePill } from './CardInspector';
import { CatImage } from './CatImage';
import { PhraseText } from './PhraseText';

interface VocabularyGalleryProps {
    level: PairLevel;
    progress: ProgressMap;
    pairKey: PairKey;
    /** Reference time for "Next review" labels. */
    now: Date;
    /** All cards of the active pair, used for practice distractors. */
    pool: readonly PairCard[];
    showReading: boolean;
    readingLabel: string | null;
    onToggleReading: () => void;
    /** Called once the dialog has closed (Escape on the list, the close button or a backdrop click). */
    onClose: () => void;
}

const WRAP = 'min-w-0 break-words [overflow-wrap:anywhere]';

/**
 * Modal vocabulary list of one level for the active pair, with a card detail inspector in the same
 * native `<dialog>`. Mount it to open it; it calls `onClose` when it closes. Keydown events are not
 * stopped, so the global `F` reading shortcut keeps working. Never touches history, the URL or storage.
 */
export function VocabularyGallery({
    level,
    progress,
    pairKey,
    now,
    pool,
    showReading,
    readingLabel,
    onToggleReading,
    onClose,
}: VocabularyGalleryProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const inspectorRef = useRef<HTMLDivElement>(null);
    const cardButtons = useRef(new Map<string, HTMLButtonElement>());
    // Card whose list button gets focus once the list is back on screen.
    const refocusCardId = useRef<string | null>(null);
    // Whether the current press started on the backdrop (see the dialog's onClick).
    const pressedBackdrop = useRef(false);
    const titleId = useId();
    const [inspectingId, setInspectingId] = useState<string | null>(null);

    const inspecting = inspectingId === null ? undefined : level.cards.find((c) => c.id === inspectingId);
    // The parent rebuilds its `PairCard`s on every render (F toggle, clock tick, sync pull), so focus is keyed
    // on this stable id: it only moves when entering or leaving the inspector, never on a plain re-render.
    const inspectedCardId = inspecting?.id ?? null;

    useEffect(() => {
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) dialog.showModal();
    }, []);

    useLayoutEffect(() => {
        if (inspectedCardId !== null) {
            inspectorRef.current?.focus();
            return;
        }
        const cardId = refocusCardId.current;
        if (cardId === null) return;
        refocusCardId.current = null;
        cardButtons.current.get(cardId)?.focus();
    }, [inspectedCardId]);

    const backToList = () => {
        if (inspectingId !== null) refocusCardId.current = inspectingId;
        setInspectingId(null);
    };

    // Escape while inspecting goes back to the list instead of closing the dialog. Handled on keydown
    // (which keeps Chromium from turning it into a close request) and on `cancel` for other close requests.
    const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
        if (event.key !== 'Escape' || !inspecting || event.defaultPrevented) return;
        event.preventDefault();
        backToList();
    };

    const onCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
        if (!inspecting) return;
        event.preventDefault();
        backToList();
    };

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            onKeyDown={onKeyDown}
            onCancel={onCancel}
            onClose={onClose}
            // A backdrop tap closes the dialog. Both ends of the click must land on the backdrop (the dialog
            // element itself): a text selection dragged out of the panel also clicks the dialog, but must not close it.
            onPointerDown={(event) => {
                pressedBackdrop.current = event.target === event.currentTarget;
            }}
            onClick={(event) => {
                const fromBackdrop = pressedBackdrop.current;
                pressedBackdrop.current = false;
                if (fromBackdrop && event.target === event.currentTarget) event.currentTarget.close();
            }}
            className="my-0 mr-0 ml-auto h-full max-h-none w-[calc(100%-max(2.5rem,var(--safe-left)))] max-w-none overflow-hidden bg-canvas p-0 text-ink shadow-2xl open:flex open:flex-col backdrop:bg-ink/50 dark:shadow-black/60 dark:ring-1 dark:ring-white/10 sm:m-auto sm:h-auto sm:max-h-[min(85vh,calc(100dvh-2rem-var(--safe-top)-var(--safe-bottom)))] sm:w-[calc(100%-2rem-2*max(var(--safe-left),var(--safe-right)))] sm:max-w-2xl sm:rounded-md"
        >
            <header className="flex shrink-0 items-start justify-between gap-3 border-b border-ink/10 bg-surface pt-[calc(0.75rem+var(--safe-top))] pr-[calc(1rem+var(--safe-right))] pb-3 pl-4 sm:px-6 sm:py-4">
                <div className={WRAP}>
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink/50 dark:text-ink/70">
                        Level {level.level} · Vocabulary
                    </p>
                    <h2 id={titleId} className={`text-xl font-extrabold text-ink ${WRAP}`}>
                        {level.title}
                    </h2>
                </div>
                <button
                    type="button"
                    onClick={() => dialogRef.current?.close()}
                    aria-label="Close"
                    className="-mr-2 shrink-0 rounded-md p-2 pointer-coarse:p-3 text-ink/50 transition hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:text-ink/70 dark:focus-visible:ring-blue-400/40"
                >
                    <X size={20} aria-hidden />
                </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-4 pr-[calc(1rem+var(--safe-right))] pb-[calc(1rem+var(--safe-bottom))] pl-4 sm:px-6 sm:py-5">
                {inspecting ? (
                    <div
                        ref={inspectorRef}
                        tabIndex={-1}
                        role="group"
                        aria-label="Card details"
                        className="rounded-md focus-visible:outline-none"
                    >
                        <CardInspector
                            card={inspecting}
                            progress={getPairProgress(progress, pairKey, inspecting.id)}
                            now={now}
                            pool={pool}
                            showReading={showReading}
                            readingLabel={readingLabel}
                            onToggleReading={onToggleReading}
                            onBack={backToList}
                        />
                    </div>
                ) : (
                    <ul className="flex flex-col gap-2" aria-label={`${level.title} cards`}>
                        {level.cards.map((card) => (
                            <li key={card.id}>
                                <VocabularyCardButton
                                    card={card}
                                    showReading={showReading}
                                    stage={getCardStage(getPairProgress(progress, pairKey, card.id))}
                                    onInspect={() => setInspectingId(card.id)}
                                    buttonRef={(button) => {
                                        if (button) cardButtons.current.set(card.id, button);
                                        else cardButtons.current.delete(card.id);
                                    }}
                                />
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </dialog>
    );
}

function VocabularyCardButton({
    card,
    showReading,
    stage,
    onInspect,
    buttonRef,
}: {
    card: PairCard;
    showReading: boolean;
    stage: CardStage;
    onInspect: () => void;
    buttonRef: (button: HTMLButtonElement | null) => void;
}) {
    const segments = readingSegments(card.target);
    const reading = showReading && !segments ? readingAid(card.target) : null;
    const targetFont = getLanguage(card.targetLang).fontClass;

    return (
        <button
            ref={buttonRef}
            type="button"
            onClick={onInspect}
            data-card-id={card.id}
            className="flex w-full min-w-0 items-center gap-3 rounded-md bg-surface p-2 text-left shadow-sm ring-1 ring-ink/10 transition hover:ring-blue-300 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:ring-white/10 dark:hover:ring-blue-500 dark:focus-visible:ring-blue-400/40 sm:gap-4 sm:p-3"
        >
            <div className="w-16 shrink-0 sm:w-20">
                <CatImage src={card.imageUrl} shape="square" sizes="80px" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <div className={`flex w-full flex-col sm:w-auto sm:flex-1 ${WRAP}`}>
                    {reading && (
                        <span
                            lang={card.targetLang}
                            className={`text-xs text-blue-600 dark:text-blue-400 ${targetFont} ${WRAP}`}
                        >
                            {reading}
                        </span>
                    )}
                    <span
                        lang={card.targetLang}
                        className={`text-lg font-bold ${segments ? '-mb-1.5 leading-[2.3]' : 'leading-tight'} text-blue-600 dark:text-blue-400 ${targetFont} ${WRAP}`}
                    >
                        <PhraseText text={card.target.text} segments={segments} showReading={showReading} />
                    </span>
                    <span
                        lang={card.sourceLang}
                        className={`text-sm text-ink/70 ${getLanguage(card.sourceLang).fontClass} ${WRAP}`}
                    >
                        {card.source.text}
                    </span>
                </div>
                <StagePill stage={stage} />
            </div>
        </button>
    );
}
