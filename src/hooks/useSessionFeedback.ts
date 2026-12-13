'use client';

import { useCallback, useEffect, useRef } from 'react';

import { SoundPlayer } from '@/lib/soundEffects';

export interface SessionFeedback {
    /** A right answer. Call from the answer handler. */
    correct(): void;
    /** The session summary opened. Call from the advance handler. */
    complete(celebrate: boolean): void;
}

/**
 * Synthesized sounds for a session, silent unless `soundEffects` is on. The AudioContext is created on the first
 * sound and closed on unmount or when the setting turns off.
 */
export function useSessionFeedback(soundEffects: boolean): SessionFeedback {
    const playerRef = useRef<SoundPlayer | null>(null);

    const dispose = useCallback(() => {
        playerRef.current?.dispose();
        playerRef.current = null;
    }, []);

    useEffect(() => {
        if (!soundEffects) dispose();
    }, [soundEffects, dispose]);

    // Closes on unmount. StrictMode's extra cleanup is harmless: the player is recreated lazily on the next sound.
    useEffect(() => dispose, [dispose]);

    const play = useCallback(
        (effect: 'correct' | 'complete' | 'celebrate') => {
            if (!soundEffects) return;
            playerRef.current ??= new SoundPlayer();
            playerRef.current.play(effect);
        },
        [soundEffects],
    );

    const correct = useCallback(() => {
        play('correct');
    }, [play]);

    const complete = useCallback(
        (celebrate: boolean) => {
            play(celebrate ? 'celebrate' : 'complete');
        },
        [play],
    );

    return { correct, complete };
}
