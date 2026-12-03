'use client';

import { useLayoutEffect } from 'react';

/**
 * Scroll the page to the top on mount and whenever `step` changes, so a session (started from anywhere down
 * Home) and each new question, card or summary start at their top: the learner may have scrolled down to reach
 * the answers or "Got it", and the next step would otherwise open with its header out of view.
 */
export function useScrollToTop(step: string | number): void {
    useLayoutEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }, [step]);
}
