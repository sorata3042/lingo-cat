import {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type KeyboardEvent,
    type MouseEvent,
    type ReactNode,
    type RefObject,
} from 'react';

import { getLanguage } from '@/data/languages';
import { mostTrayRows, type TilesQuestion } from '@/lib/quiz';

import { Kbd } from './Kbd';

const CHIP =
    'relative inline-flex min-h-11 min-w-11 max-w-full items-center justify-center rounded-md border border-b-4 px-2 py-1 sm:px-3 text-lg font-bold [overflow-wrap:anywhere] transition enabled:active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 disabled:cursor-default sm:text-xl';
const CHIP_IDLE = 'border-ink/20 bg-surface text-ink enabled:hover:border-blue-500';
const CHIP_CORRECT = 'border-green-900 bg-green-700 text-white';
const CHIP_WRONG = 'animate-wiggle border-rose-800 bg-rose-600 text-white';
const CHECK =
    'inline-flex min-h-11 items-center gap-2 rounded-md border-b-4 border-blue-800 bg-blue-600 px-8 py-2 text-xl font-bold text-white transition enabled:hover:bg-blue-700 enabled:active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-default disabled:opacity-50 dark:focus-visible:ring-blue-400/50';
const NUMBERED_CHIPS = 9;

interface TileBuilderProps {
    question: TilesQuestion;
    /** Bank indexes in the order they were placed. */
    tray: readonly number[];
    /** Whether the checked answer was right; null until it is checked. */
    correct: boolean | null;
    onPlace: (bankIndex: number) => void;
    onRemove: (position: number) => void;
    onCheck: () => void;
    groupRef: RefObject<HTMLDivElement | null>;
    /** The feedback on a checked answer. It covers the bank, so the photo and tray stay where they were. */
    children: ReactNode;
}

// Enter on a focused button presses it once, instead of reaching the session's Enter shortcut.
function pressOnEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    event.stopPropagation();
    if (event.repeat) event.preventDefault();
}

export function TileBuilder({
    question,
    tray,
    correct,
    onPlace,
    onRemove,
    onCheck,
    groupRef,
    children,
}: TileBuilderProps) {
    const { bank, card } = question;
    const checked = correct !== null;
    const font = getLanguage(card.targetLang).fontClass;

    const [touched, setTouched] = useState(false);
    if (tray.length > 0 && !touched) setTouched(true);

    const bankRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const checkRef = useRef<HTMLButtonElement>(null);
    const focusNext = useRef<() => HTMLElement | null>(null);
    const lastFocused = useRef<Element>(null);
    const chipsRef = useRef<HTMLDivElement>(null);
    const previousTray = useRef(tray);
    useEffect(() => {
        if (previousTray.current === tray) return;
        previousTray.current = tray;
        const target = focusNext.current?.();
        focusNext.current = null;
        const active = document.activeElement;
        if (target) target.focus();
        // A number key can place the focused chip, leaving focus on a disabled button, and Backspace can remove it.
        else if (
            (active instanceof HTMLButtonElement && active.disabled) ||
            (active === document.body && lastFocused.current?.isConnected === false)
        ) {
            groupRef.current?.focus({ preventScroll: true });
        }
    }, [tray, groupRef]);

    // The tray keeps room for the tallest answer the bank could make, so the bank and Check never move. The height is
    // the same whichever chips are placed, so it shows neither their order nor which are distractors.
    const [trayHeight, setTrayHeight] = useState(0);
    useLayoutEffect(() => {
        const chips = chipsRef.current;
        if (!chips) return;
        const measure = () => {
            const buttons = Array.from(chips.querySelectorAll('button'));
            const gap = parseFloat(getComputedStyle(chips).columnGap);
            // A pixel to spare, as `offsetWidth` is rounded.
            const widths = buttons.map((button) => button.offsetWidth + 1);
            const rows = mostTrayRows(widths, chips.clientWidth, gap);
            const row = Math.max(...buttons.map((button) => button.offsetHeight));
            setTrayHeight(rows * row + (rows - 1) * gap);
        };
        const observer = new ResizeObserver(measure);
        for (const element of [chips, ...chips.querySelectorAll('button')]) observer.observe(element);
        measure();
        return () => observer.disconnect();
    }, [bank]);

    // A click with no pointer behind it (`detail` 0) came from the keyboard, so focus goes on to another control.
    const place = (event: MouseEvent, bankIndex: number) => {
        if (event.detail === 0) {
            focusNext.current = () => {
                const order = bank.map((_, step) => (bankIndex + step + 1) % bank.length);
                const next = order.find((i) => i !== bankIndex && !tray.includes(i));
                return next === undefined ? checkRef.current : bankRefs.current[next];
            };
        }
        onPlace(bankIndex);
    };

    const remove = (event: MouseEvent, position: number) => {
        const bankIndex = tray[position];
        if (event.detail === 0) focusNext.current = () => bankRefs.current[bankIndex];
        onRemove(position);
    };

    const placedTone = correct === null ? CHIP_IDLE : correct ? CHIP_CORRECT : CHIP_WRONG;

    return (
        <div
            ref={groupRef}
            onFocus={(event) => {
                lastFocused.current = event.target;
            }}
            tabIndex={-1}
            role="group"
            aria-label="Build the phrase"
            className="mx-auto flex w-full max-w-2xl min-w-0 flex-col items-center gap-3 focus:outline-none"
        >
            <div role="group" aria-label="Your answer" className="w-full border-b-2 border-dashed border-ink/25 pb-2">
                <div
                    className="flex min-h-11 flex-wrap content-start justify-center gap-2"
                    style={{ minHeight: trayHeight || undefined }}
                >
                    {tray.map((bankIndex, position) => (
                        <button
                            key={bankIndex}
                            type="button"
                            lang={card.targetLang}
                            onClick={(event) => remove(event, position)}
                            onKeyDown={pressOnEnter}
                            disabled={checked}
                            aria-label={checked ? undefined : `${bank[bankIndex]}, take back`}
                            className={`${CHIP} ${placedTone} ${font}`}
                        >
                            {bank[bankIndex]}
                        </button>
                    ))}
                </div>
            </div>
            <p
                aria-live="polite"
                lang={tray.length > 0 ? card.targetLang : undefined}
                className="sr-only"
                data-testid="tray-announcement"
            >
                {tray.length > 0 ? tray.map((i) => bank[i]).join(' ') : touched ? 'Your answer is empty.' : ''}
            </p>

            <div className="relative w-full">
                <div className={`flex flex-col items-center gap-3 pb-4 sm:pb-6 ${checked ? 'invisible' : ''}`}>
                    <div
                        ref={chipsRef}
                        role="group"
                        aria-label="Word chips"
                        className="flex w-full flex-wrap justify-center gap-2"
                    >
                        {bank.map((tile, i) => {
                            const placed = tray.includes(i);
                            return (
                                <button
                                    key={i}
                                    ref={(element) => {
                                        bankRefs.current[i] = element;
                                    }}
                                    type="button"
                                    onClick={(event) => place(event, i)}
                                    onKeyDown={pressOnEnter}
                                    disabled={placed || checked}
                                    aria-keyshortcuts={i < NUMBERED_CHIPS ? String(i + 1) : undefined}
                                    className={`${CHIP} ${CHIP_IDLE} ${placed ? 'invisible' : ''}`}
                                >
                                    {i < NUMBERED_CHIPS && (
                                        <span aria-hidden className="absolute -top-2 -left-2 flex">
                                            <Kbd>{i + 1}</Kbd>
                                        </span>
                                    )}
                                    <span lang={card.targetLang} className={font}>
                                        {tile}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <button
                        ref={checkRef}
                        type="button"
                        onClick={onCheck}
                        onKeyDown={pressOnEnter}
                        disabled={tray.length === 0 || checked}
                        className={CHECK}
                    >
                        Check <Kbd tone="onColor">Enter</Kbd>
                    </button>
                    <p className="hidden text-center text-xs text-ink/50 sm:block dark:text-ink/60">
                        Press <Kbd>1</Kbd>–<Kbd>9</Kbd> to place a word, <Kbd>Backspace</Kbd> to take one back
                    </p>
                </div>
                {checked && <div className="absolute inset-x-0 top-0 pb-6">{children}</div>}
            </div>
        </div>
    );
}
