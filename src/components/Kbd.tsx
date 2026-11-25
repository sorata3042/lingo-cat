import type { ReactNode } from 'react';

const TONES = {
    /** Key cap on the page or a card (flips with dark mode via the semantic tokens). */
    default: 'border-ink/15 bg-surface text-ink/60',
    /** Translucent key cap on a solid colored button (e.g. the green "Got it"). */
    onColor: 'border-white/30 bg-white/20 text-white',
} as const;

/** Small keyboard-shortcut hint, hidden on touch-sized screens. */
export function Kbd({
    children,
    className = '',
    tone = 'default',
}: {
    children: ReactNode;
    className?: string;
    tone?: keyof typeof TONES;
}) {
    return (
        <kbd
            className={`hidden min-w-[1.5rem] items-center justify-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-semibold shadow-[0_1px_0_rgba(0,0,0,0.08)] sm:inline-flex ${TONES[tone]} ${className}`}
        >
            {children}
        </kbd>
    );
}
