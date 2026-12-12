'use client';

import { useEffect } from 'react';

/**
 * Registers `/sw.js` (src/service-worker/sw.js), which makes the app open offline. Production only; waits for `load`
 * so installing (which downloads every photo) never competes with the first render. New versions are picked up by
 * the browser on later visits and wait for all tabs to close; nothing here reloads the page.
 */
export function ServiceWorkerRegistration(): null {
    useEffect(() => {
        if (process.env.NODE_ENV !== 'production') return;
        const start = (): void => void register();
        if (document.readyState === 'complete') {
            start();
            return;
        }
        window.addEventListener('load', start, { once: true });
        return () => window.removeEventListener('load', start);
    }, []);

    return null;
}

/** Offline use is a bonus: without it (private mode, blocked storage, old browsers) the app works as before. */
async function register(): Promise<void> {
    try {
        await navigator.serviceWorker?.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    } catch {
        // Nothing the learner can do about it, and the next visit tries again.
    }
}
