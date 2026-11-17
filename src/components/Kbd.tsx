import type { ReactNode } from 'react';

/** Small keyboard-shortcut hint, hidden on touch-sized screens. */
export function Kbd({ children, className = '' }: { children: ReactNode; className?: string }) {
    return (
        <kbd
            className={`hidden min-w-[1.5rem] items-center justify-center rounded-md border border-ink/15 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink/60 shadow-[0_1px_0_rgba(0,0,0,0.08)] sm:inline-flex ${className}`}
        >
            {children}
        </kbd>
    );
}
