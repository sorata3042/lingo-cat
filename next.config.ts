import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';
const isPreview = process.env.VERCEL_ENV === 'preview';
const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : '';

/**
 * Content-Security-Policy. Scripts need 'unsafe-inline' for Next's inline bootstrap
 * (nonces would make `/` dynamic); the main protection is `connect-src`, which limits
 * where a script could send the Supabase session, plus `frame-ancestors`.
 * Dev adds eval/websockets for Fast Refresh; previews add the Vercel Toolbar.
 */
function contentSecurityPolicy(): string {
    const toolbar = isPreview;
    const directives: Record<string, string[]> = {
        'default-src': ["'self'"],
        'script-src': [
            "'self'",
            "'unsafe-inline'",
            ...(isDev ? ["'unsafe-eval'"] : []),
            ...(toolbar ? ['https://vercel.live'] : []),
        ],
        'style-src': ["'self'", "'unsafe-inline'", ...(toolbar ? ['https://vercel.live'] : [])],
        'img-src': [
            "'self'",
            'data:',
            'blob:',
            'https://cdn2.thecatapi.com',
            ...(toolbar ? ['https://vercel.live', 'https://vercel.com'] : []),
        ],
        'font-src': ["'self'", ...(toolbar ? ['https://vercel.live', 'https://assets.vercel.com'] : [])],
        'connect-src': [
            "'self'",
            ...(supabaseOrigin ? [supabaseOrigin] : []),
            ...(isDev ? ['ws:'] : []),
            ...(toolbar ? ['https://vercel.live', 'wss://ws-us3.pusher.com'] : []),
        ],
        'frame-src': toolbar ? ['https://vercel.live'] : ["'none'"],
        'frame-ancestors': ["'none'"],
        'object-src': ["'none'"],
        // The service worker (/sw.js) and the web app manifest only ever come from this app.
        'worker-src': ["'self'", ...(toolbar ? ['https://vercel.live'] : [])],
        'manifest-src': ["'self'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
    };
    return Object.entries(directives)
        .map(([name, values]) => `${name} ${values.join(' ')}`)
        .join('; ');
}

/**
 * Browser caching for the committed cat photos (`public/cats/<concept id>.jpg`): a week fresh, then up to 30
 * more days served from cache while revalidating in the background. File names are stable (not content-hashed),
 * so no `immutable`: a re-curated photo replaces the old one on a view after the first week (at most ~37 days).
 */
const CAT_PHOTO_CACHE_CONTROL = 'public, max-age=604800, stale-while-revalidate=2592000';

/**
 * `headers()` source matching only the photos that exist at build time. A catch-all `/cats/:path*` would also
 * put the long Cache-Control on Vercel's 404 for a missing photo, so browsers would keep the 404 for weeks.
 */
function catPhotoSource(): string | null {
    let files: string[];
    try {
        files = readdirSync(join(process.cwd(), 'public', 'cats')).filter((file) => /^[a-z0-9-]+\.jpg$/.test(file));
    } catch {
        return null;
    }
    if (files.length === 0) return null;
    // e.g. `/cats/:file(hello-cat-01\\.jpg|yes-cat-01\\.jpg)`: escaped dots, ids are lowercase kebab-case.
    return `/cats/:file(${files.map((file) => file.replace(/\.jpg$/, '\\.jpg')).join('|')})`;
}

/**
 * Version of the service worker (src/app/sw.js/route.ts puts it into `/sw.js`). It must differ in every build:
 * browsers only install an update when the worker's bytes change.
 */
const SW_VERSION = process.env.VERCEL_DEPLOYMENT_ID || `build-${Date.now()}`;

const nextConfig: NextConfig = {
    env: { SW_VERSION },
    async headers() {
        const rules = [
            {
                source: '/:path*',
                headers: [
                    { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
                    { key: 'X-Content-Type-Options', value: 'nosniff' },
                    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
                ],
            },
        ];
        // A different header key, so the photos get this on top of the security headers above.
        const photos = catPhotoSource();
        if (photos) rules.push({ source: photos, headers: [{ key: 'Cache-Control', value: CAT_PHOTO_CACHE_CONTROL }] });
        return rules;
    },
    cacheComponents: true,
    partialPrefetching: true,
    // src/data/cards.ts reads the syllabus from content/ at runtime (e.g. when cached photos revalidate).
    // src/app/sw.js/route.ts reads the service worker's source.
    outputFileTracingIncludes: { '/*': ['content/**/*.json'], '/sw.js': ['src/service-worker/sw.js'] },
    images: {
        // No Next/Vercel Image Optimization anywhere, so Vercel Hobby's 5K transformations/month are never used:
        // public/cats/ photos are pre-sized by `npm run catapi -- download`, and the rare TheCatAPI fallback
        // loads straight from cdn2.thecatapi.com (allowed in CSP `img-src` above).
        unoptimized: true,
    },
    turbopack: {
        rules: {
            '*.css': {
                loaders: ['@tailwindcss/turbopack'],
                as: '*.css',
            },
        },
    },
};

export default nextConfig;
