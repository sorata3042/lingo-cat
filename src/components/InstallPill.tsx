'use client';

import { Download, Share } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { useAccount } from '@/hooks/useAccount';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';

/**
 * "Install App" pill for Home's path heading row. Where the browser offers install it opens the native dialog;
 * on iOS Safari (no install event) it opens a small popover with the Add to Home Screen steps. Renders nothing
 * when the app is already installed/standalone or can't be installed; the row reserves its height regardless.
 */
export function InstallPill() {
    const { kind, install } = useInstallPrompt();
    const { configured } = useAccount();
    const [open, setOpen] = useState(false);
    const popoverId = useId();
    const containerRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const popoverOpen = open && kind === 'ios';

    useEffect(() => {
        if (!popoverOpen) return;
        const onPointerDown = (event: PointerEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            setOpen(false);
            buttonRef.current?.focus();
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [popoverOpen]);

    if (kind === 'none') return null;

    return (
        <div ref={containerRef} className="relative">
            <button
                ref={buttonRef}
                type="button"
                onClick={() => (kind === 'ios' ? setOpen((current) => !current) : void install())}
                {...(kind === 'ios' ? { 'aria-expanded': popoverOpen, 'aria-controls': popoverId } : {})}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border-2 border-blue-600 px-3 text-sm font-bold text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 pointer-coarse:h-11 pointer-coarse:px-4 dark:border-blue-400 dark:text-blue-300 dark:hover:bg-white/10 dark:focus-visible:ring-blue-400/40"
            >
                <Download size={16} aria-hidden />
                Install App
            </button>

            {popoverOpen && (
                <div
                    id={popoverId}
                    className="absolute top-full right-0 z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-md bg-surface p-3 text-sm text-ink shadow-xl ring-1 ring-ink/10 dark:shadow-black/40 dark:ring-white/10"
                >
                    <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                        Tap <Share size={16} aria-hidden className="shrink-0 text-blue-600 dark:text-blue-300" /> Share
                        → Add to Home Screen
                    </p>
                    <p className="mt-2 text-xs text-ink/60 dark:text-ink/70">
                        The installed app keeps its own progress, separate from this browser.
                    </p>
                    {configured && (
                        <p className="mt-1 text-xs text-ink/60 dark:text-ink/70">
                            Sign in with Google in the app to sync it.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
