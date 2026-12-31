import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Browsers only update a worker whose bytes change at the same URL, so /sw.js must never move and every
// build must differ.
const WORKER = readFileSync(join(process.cwd(), 'src', 'service-worker', 'sw.js'), 'utf8');

/**
 * Outside production: replaces a worker that `next start` left on localhost, which would otherwise keep serving its
 * cached build to `next dev`. It has no page to protect, so it takes over at once, but it doesn't reload anything.
 */
const KILL_SWITCH = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            const names = await caches.keys();
            await Promise.all(names.filter((name) => name.startsWith('lingocat-')).map((name) => caches.delete(name)));
            await self.registration.unregister();
        })(),
    );
});
`;

function workerSource(): string {
    if (process.env.NODE_ENV !== 'production') return KILL_SWITCH;
    const version = process.env.SW_VERSION;
    if (!version) throw new Error('SW_VERSION is not set (see `env` in next.config.ts)');
    return `const SW_VERSION = ${JSON.stringify(version)};\n${WORKER}`;
}

export function GET(): Response {
    return new Response(workerSource(), {
        headers: {
            'Content-Type': 'text/javascript; charset=utf-8',
            'Cache-Control': 'public, max-age=0, must-revalidate',
        },
    });
}
