'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

interface NodePopoverProps {
    unit?: number;
    title: string;
    /** Where the node sits in its row, so the popover can stay inside the tree. */
    align: 'left' | 'center' | 'right';
    children: ReactNode;
}

const ALIGN = { left: 'left-0', center: 'inset-x-0 mx-auto', right: 'right-0' };

export function NodePopover({ unit, title, align, children }: NodePopoverProps) {
    const ref = useRef<HTMLDivElement>(null);
    const titleId = useId();

    useEffect(() => {
        ref.current?.querySelector('button')?.focus({ preventScroll: true });
        ref.current?.scrollIntoView({ block: 'nearest' });
    }, []);

    return (
        <>
            <span
                aria-hidden
                className="absolute top-24 left-1/2 z-11 h-4 w-4 -translate-x-1/2 rotate-45 border-t border-l border-ink/10 bg-surface"
            />
            <div
                ref={ref}
                role="dialog"
                aria-labelledby={titleId}
                className={`absolute top-26 z-10 w-[min(18.75rem,100cqw)] scroll-mb-4 rounded-xl bg-surface p-4 text-left shadow-xl ring-1 ring-ink/10 dark:shadow-black/60 dark:ring-white/10 ${ALIGN[align]}`}
            >
                {unit !== undefined && <p className="text-xs font-bold text-ink/70">Unit {unit}</p>}
                <h3 id={titleId} className="text-lg leading-tight font-extrabold break-words text-ink">
                    {title}
                </h3>
                {children}
            </div>
        </>
    );
}
