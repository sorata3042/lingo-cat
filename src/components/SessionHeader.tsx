'use client';

import { X } from 'lucide-react';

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
}

/** Top bar for Learn / Quiz sessions: exit, title, progress and the reading switch. */
export function SessionHeader({
    title,
    subtitle,
    current,
    total,
    showReading,
    readingLabel,
    onToggleReading,
    onExit,
}: SessionHeaderProps) {
    const percent = total === 0 ? 0 : Math.round((current / total) * 100);
    return (
        <header className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
                <button
                    type="button"
                    onClick={onExit}
                    aria-label="Back to level path (Esc)"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink/60 transition hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                >
                    <X size={22} aria-hidden />
                </button>
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{title}</p>
                    {subtitle && <p className="truncate text-xs text-ink/60">{subtitle}</p>}
                </div>
                <Kbd className="mr-1">Esc</Kbd>
                {readingLabel && (
                    <ReadingToggle showReading={showReading} label={readingLabel} onToggle={onToggleReading} />
                )}
            </div>
            <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-ink/10"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={current}
                aria-label={`${current} of ${total}`}
            >
                <div
                    className="h-full rounded-full bg-blue-500 transition-[width] duration-300"
                    style={{ width: `${percent}%` }}
                />
            </div>
        </header>
    );
}
