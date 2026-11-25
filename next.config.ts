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
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
    };
    return Object.entries(directives)
        .map(([name, values]) => `${name} ${values.join(' ')}`)
        .join('; ');
}

/**
 * Browser caching for the committed cat photos (`public/cats/<concept id>.jpg`): a week fresh, then served
 * stale for up to 30 days while revalidating. File names are stable (not content-hashed), so no `immutable`:
 * a re-curated photo shows up within a week.
 */
const CAT_PHOTO_CACHE_CONTROL = 'public, max-age=604800, stale-while-revalidate=2592000';

const nextConfig: NextConfig = {
    async headers() {
        return [
            {
                source: '/:path*',
                headers: [
                    { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
                    { key: 'X-Content-Type-Options', value: 'nosniff' },
                    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
                ],
            },
            // A different header key, so /cats/* gets this on top of the security headers above.
            { source: '/cats/:path*', headers: [{ key: 'Cache-Control', value: CAT_PHOTO_CACHE_CONTROL }] },
        ];
    },
    cacheComponents: true,
    partialPrefetching: true,
    // src/data/cards.ts reads the syllabus from content/ at runtime (e.g. when cached photos revalidate).
    outputFileTracingIncludes: { '/*': ['content/**/*.json'] },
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
