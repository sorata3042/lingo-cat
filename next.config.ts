import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';
const isPreview = process.env.VERCEL_ENV === 'preview';
const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : '';

// Next's inline bootstrap needs 'unsafe-inline' scripts, and nonces would make `/` dynamic.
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

const MAX_SOURCE_LENGTH = 4000; // Next's limit is 4096 for the compiled pattern, which is slightly longer

// One rule per batch of existing files: Vercel would also put a catch-all's Cache-Control on 404s, so browsers would
// keep a missing photo's 404 for weeks.
function catPhotoSources(): string[] {
    let files: string[];
    try {
        files = readdirSync(join(process.cwd(), 'public', 'cats')).filter((file) => /^[a-z0-9-]+\.jpg$/.test(file));
    } catch {
        return [];
    }
    // e.g. `/cats/:file(hello-cat-01\\.jpg|yes-cat-01\\.jpg)`: escaped dots, ids are lowercase kebab-case.
    const toSource = (names: string) => `/cats/:file(${names})`;
    const batches: string[] = [];
    for (const file of files) {
        const name = file.replace(/\.jpg$/, '\\.jpg');
        const extended = batches.length > 0 ? `${batches[batches.length - 1]}|${name}` : '';
        if (extended && toSource(extended).length <= MAX_SOURCE_LENGTH) batches[batches.length - 1] = extended;
        else batches.push(name);
    }
    return batches.map(toSource);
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
        const photoHeaders = [{ key: 'Cache-Control', value: CAT_PHOTO_CACHE_CONTROL }];
        return [...rules, ...catPhotoSources().map((source) => ({ source, headers: photoHeaders }))];
    },
    cacheComponents: true,
    partialPrefetching: true,
    outputFileTracingIncludes: { '/*': ['content/**/*.json'], '/sw.js': ['src/service-worker/sw.js'] },
    images: {
        // No Next/Vercel Image Optimization anywhere, so Vercel Hobby's 5K transformations/month are never used:
        // public/cats/ photos are pre-sized by `npm run photos -- download`, and the rare TheCatAPI fallback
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
