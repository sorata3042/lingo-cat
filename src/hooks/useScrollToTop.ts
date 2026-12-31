'use client';

import { useLayoutEffect } from 'react';

export function useScrollToTop(step: string | number): void {
    useLayoutEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }, [step]);
}
