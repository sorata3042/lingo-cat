'use client';

import { useCallback, useEffect, useRef } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

import { SoundPlayer } from '@/lib/soundEffects';

interface SoundToggleProps {
    enabled: boolean;
    onToggle: () => void;
}

/** Opt-in UI sound effects switch (no hotkey). Turning it on plays a short preview chime. */
export function SoundToggle({ enabled, onToggle }: SoundToggleProps) {
    const playerRef = useRef<SoundPlayer | null>(null);

    const dispose = useCallback(() => {
        playerRef.current?.dispose();
        playerRef.current = null;
    }, []);

    useEffect(() => {
        if (!enabled) dispose();
    }, [enabled, dispose]);
    useEffect(() => dispose, [dispose]);

    const handleClick = () => {
        // `enabled` is still the old value here: turning on previews the chime (sound only, no vibration).
        if (!enabled) {
            playerRef.current ??= new SoundPlayer();
            playerRef.current.play('correct');
        }
        onToggle();
    };

    const toneClasses = enabled
        ? 'border-blue-300 bg-blue-50 text-blue-700 focus-visible:ring-blue-200 dark:border-blue-400/50 dark:bg-blue-950/40 dark:text-blue-300 dark:focus-visible:ring-blue-400/40'
        : 'border-ink/15 bg-surface text-ink/60 hover:text-ink focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40';
    return (
        <button
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={handleClick}
            title="Soft chimes and purrs for answers and finished sessions"
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-4 ${toneClasses}`}
        >
            {enabled ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
            Sound effects
        </button>
    );
}
