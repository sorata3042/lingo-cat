'use client';

import { Eye, EyeOff } from 'lucide-react';

import { Kbd } from './Kbd';

interface ReadingToggleProps {
    showReading: boolean;
    /** "Furigana" for Japanese, "Reading" otherwise. */
    label: string;
    onToggle: () => void;
    /** 'onBlue' for use on the session band. */
    tone?: 'light' | 'onBlue';
}

/** Global reading-aid switch (also bound to the F key). */
export function ReadingToggle({ showReading, label, onToggle, tone = 'light' }: ReadingToggleProps) {
    const toneClasses =
        tone === 'onBlue'
            ? showReading
                ? 'border-white bg-white text-blue-700 focus-visible:ring-white/80'
                : 'border-white/50 bg-transparent text-white hover:bg-white/15 focus-visible:ring-white/80'
            : showReading
              ? 'border-blue-300 bg-blue-50 text-blue-700 focus-visible:ring-blue-200 dark:border-blue-400/50 dark:bg-blue-950/40 dark:text-blue-300 dark:focus-visible:ring-blue-400/40'
              : 'border-ink/15 bg-surface text-ink/60 hover:text-ink focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40';
    return (
        <button
            type="button"
            role="switch"
            aria-checked={showReading}
            onClick={onToggle}
            title={`Show or hide ${label.toLowerCase()} (F)`}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-4 ${toneClasses}`}
        >
            {showReading ? <Eye size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
            {label}
            <Kbd>F</Kbd>
        </button>
    );
}
