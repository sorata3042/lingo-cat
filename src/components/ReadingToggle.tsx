'use client';

import { Eye, EyeOff } from 'lucide-react';

import { Kbd } from './Kbd';

interface ReadingToggleProps {
    showReading: boolean;
    /** "Furigana" for Japanese, "Reading" otherwise. */
    label: string;
    onToggle: () => void;
}

/** Global reading-aid switch (also bound to the F key). */
export function ReadingToggle({ showReading, label, onToggle }: ReadingToggleProps) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={showReading}
            onClick={onToggle}
            title={`Show or hide ${label.toLowerCase()} (F)`}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 ${
                showReading
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-ink/15 bg-white text-ink/60 hover:text-ink'
            }`}
        >
            {showReading ? <Eye size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
            {label}
            <Kbd>F</Kbd>
        </button>
    );
}
