'use client';

import { Info, X } from 'lucide-react';
import { useEffect, useEffectEvent } from 'react';

const AUTO_DISMISS_MS = 5000;

interface ToastProps {
    message: string;
    onDismiss: () => void;
}

/**
 * Short notice pinned to the bottom of the screen; dismisses itself after a few
 * seconds. Give it a new `key` to restart the timer for a repeated message.
 */
export function Toast({ message, onDismiss }: ToastProps) {
    // An effect event, so parent re-renders (new `onDismiss` identity) don't restart the timer.
    const dismiss = useEffectEvent(onDismiss);

    useEffect(() => {
        const timer = window.setTimeout(() => dismiss(), AUTO_DISMISS_MS);
        return () => window.clearTimeout(timer);
    }, [message]);

    return (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+var(--safe-bottom))] z-50 flex justify-center pr-[calc(1rem+var(--safe-right))] pl-[calc(1rem+var(--safe-left))] sm:bottom-[calc(1.5rem+var(--safe-bottom))]">
            <div
                role="status"
                aria-live="polite"
                className="animate-pop-in pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-md border-b-4 border-blue-800 bg-blue-600 py-3 pr-2 pl-4 text-white shadow-lg dark:border-blue-950 dark:bg-blue-700 dark:shadow-black/40 dark:ring-1 dark:ring-white/10"
            >
                <Info size={20} className="mt-0.5 shrink-0" aria-hidden />
                <p className="flex-1 text-sm font-semibold">{message}</p>
                <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Dismiss"
                    className="shrink-0 rounded-md p-1 text-white/80 transition hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                >
                    <X size={18} aria-hidden />
                </button>
            </div>
        </div>
    );
}
