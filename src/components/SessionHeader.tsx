'use client';

import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { Kbd } from './Kbd';
import { ReadingToggle } from './ReadingToggle';

interface SessionHeaderProps {
    title: string;
    subtitle?: string;
    current: number;
    total: number;
    showReading: boolean;
    /** Toggle label, or null when the language being learned has no reading aid. */
    readingLabel: string | null;
    onToggleReading: () => void;
    onExit: () => void;
    /** Centered inside the band below the title row (e.g. the Phrase-to-Meaning prompt). */
    children?: ReactNode;
    /** Leave extra bottom space in the band for a photo to straddle it (consumer pulls the photo up with -mt-32 sm:-mt-36). */
    overlap?: boolean;
    /** Mode badge (e.g. "Cram Mode · Ungraded") on its own centered row directly below the title row. */
    badge?: string;
}

/** Blue band for Learn / Quiz sessions (exit, title, reading switch) plus the fixed bottom progress bar. */
export function SessionHeader({
    title,
    subtitle,
    current,
    total,
    showReading,
    readingLabel,
    onToggleReading,
    onExit,
    children,
    overlap = true,
    badge,
}: SessionHeaderProps) {
    const percent = total === 0 ? 0 : Math.round((current / total) * 100);
    return (
        <>
            <header
                data-testid="session-band"
                className={`band-texture band-bleed-left relative flex w-screen -translate-x-1/2 flex-col gap-4 bg-blue-600 pt-[calc(1rem+var(--safe-top))] dark:bg-blue-800 text-white ${
                    overlap ? 'pb-36 sm:pb-40' : 'pb-6'
                }`}
            >
                <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-safe">
                    <button
                        type="button"
                        onClick={onExit}
                        aria-label="Back to level path (Esc)"
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full pointer-coarse:h-11 pointer-coarse:w-11 text-white/80 transition hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/80"
                    >
                        <X size={22} aria-hidden />
                    </button>
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-white">{title}</p>
                        {subtitle && <p className="truncate text-xs text-white/90">{subtitle}</p>}
                    </div>
                    <Kbd className="mr-1">Esc</Kbd>
                    {readingLabel && (
                        <ReadingToggle
                            showReading={showReading}
                            label={readingLabel}
                            onToggle={onToggleReading}
                            tone="onBlue"
                        />
                    )}
                </div>
                {badge && (
                    <div className="mx-auto flex w-full max-w-3xl justify-center px-safe">
                        <span
                            data-testid="session-badge"
                            className="rounded-full border border-white/70 bg-blue-900 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white dark:bg-blue-950"
                        >
                            {badge}
                        </span>
                    </div>
                )}
                {children && (
                    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-safe">{children}</div>
                )}
            </header>
            {/* Sits on the screen edge, under the home indicator: an inset below it looked like a gap. It is thicker there,
                or the screen's rounded corners would hide the first bit of progress. */}
            <div
                data-testid="session-progress"
                className="fixed inset-x-0 bottom-0 z-20 bg-blue-700 dark:bg-blue-900"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={current}
                aria-label={`${current} of ${total}`}
            >
                <div data-testid="session-progress-track" className="h-[max(0.5rem,calc(var(--safe-bottom)*0.6))]">
                    <div
                        className="h-full bg-yellow-400 transition-[width] duration-300"
                        style={{ width: `${percent}%` }}
                    />
                </div>
            </div>
        </>
    );
}
