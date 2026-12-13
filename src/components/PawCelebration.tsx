'use client';

import { useState, type CSSProperties } from 'react';
import { PawPrint } from 'lucide-react';

interface PawCelebrationProps {
    /** Called once, when the whole celebration has finished. Not called when motion is reduced. */
    onDone: () => void;
}

interface Paw {
    /** Left of the paw's box, in percent of the viewport's width. */
    left: number;
    /** Top of the paw's box: percent of the viewport's height, or pixels for the paws in the blue band. */
    top: string;
    size: number;
    rotate: number;
    delay: number;
    fill: string;
}

/* Fixed on purpose: no randomness at render. A cat trots from the left edge, across the top, down the right and
   back along the bottom, leaving the middle mostly clear. The band has the same pixel height on every screen, so the
   paws crossing it use pixels below the top inset (`--safe-top`, which also pushes the band's content down): they stay
   in the strip above the centred headline (which starts 72px + the inset down) even while they pop and drift. The last paw ends at 850 + 900 ms, inside the layer's 1800 ms. */
const FILLS = ['fill-yellow-400', 'fill-green-500', 'fill-sky-300', 'fill-blue-300'] as const;
const PAWS: readonly Paw[] = [
    { left: 4, top: '74%', size: 36, rotate: -20, delay: 0, fill: FILLS[0] },
    { left: 10, top: '56%', size: 28, rotate: 15, delay: 60, fill: FILLS[1] },
    { left: 5, top: '36%', size: 44, rotate: -35, delay: 120, fill: FILLS[2] },
    { left: 14, top: '22%', size: 30, rotate: 25, delay: 180, fill: FILLS[3] },
    { left: 26, top: 'calc(var(--safe-top) + 30px)', size: 28, rotate: -10, delay: 260, fill: FILLS[0] },
    { left: 42, top: 'calc(var(--safe-top) + 34px)', size: 26, rotate: 30, delay: 340, fill: FILLS[1] },
    { left: 58, top: 'calc(var(--safe-top) + 32px)', size: 28, rotate: -25, delay: 420, fill: FILLS[2] },
    { left: 74, top: 'calc(var(--safe-top) + 34px)', size: 26, rotate: 20, delay: 500, fill: FILLS[3] },
    { left: 84, top: '30%', size: 42, rotate: -15, delay: 580, fill: FILLS[0] },
    { left: 82, top: '52%', size: 28, rotate: 35, delay: 640, fill: FILLS[1] },
    { left: 82, top: '72%', size: 46, rotate: -30, delay: 700, fill: FILLS[2] },
    { left: 66, top: '82%', size: 30, rotate: 10, delay: 760, fill: FILLS[3] },
    { left: 46, top: '88%', size: 38, rotate: -20, delay: 800, fill: FILLS[0] },
    { left: 26, top: '84%', size: 24, rotate: 28, delay: 850, fill: FILLS[1] },
];

/** A burst of paw prints running across the screen to mark a finished session. Mount it after a user action. */
export function PawCelebration({ onDone }: PawCelebrationProps) {
    const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reduced) return null;

    return (
        <div
            data-testid="paw-celebration"
            aria-hidden
            className="animate-paw-layer pointer-events-none fixed inset-0 z-30 overflow-hidden"
            onAnimationEnd={(event) => {
                // Paw animations bubble up here too; only the layer's own end counts.
                if (event.target === event.currentTarget) onDone();
            }}
        >
            {PAWS.map((paw, index) => (
                <PawPrint
                    key={index}
                    size={paw.size}
                    strokeWidth={1.75}
                    className={`animate-paw-pop absolute text-blue-900 dark:text-white ${paw.fill}`}
                    style={
                        {
                            left: `${paw.left}%`,
                            top: paw.top,
                            '--paw-r': `${paw.rotate}deg`,
                            animationDelay: `${paw.delay}ms`,
                        } as CSSProperties
                    }
                />
            ))}
        </div>
    );
}
