'use client';

import { useCallback, useEffect, useRef } from 'react';

import { SoundPlayer } from '@/lib/soundEffects';

export interface SessionFeedback {
    correct(): void;
    complete(celebrate: boolean): void;
}

export function useSessionFeedback(soundEffects: boolean): SessionFeedback {
    const playerRef = useRef<SoundPlayer | null>(null);

    const dispose = useCallback(() => {
        playerRef.current?.dispose();
        playerRef.current = null;
    }, []);

    useEffect(() => {
        if (!soundEffects) dispose();
    }, [soundEffects, dispose]);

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
