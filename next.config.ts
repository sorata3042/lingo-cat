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

const nextConfig: NextConfig = {
    /* config options here */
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
        ];
    },
    cacheComponents: true,
    partialPrefetching: true,
    // src/data/cards.ts reads the syllabus from content/ at runtime (e.g. when cached photos revalidate).
    outputFileTracingIncludes: { '/*': ['content/**/*.json'] },
    images: {
        // TheCatAPI photos (see src/lib/catApi.ts) fill in for missing /public/cats files.
        remotePatterns: [{ protocol: 'https', hostname: 'cdn2.thecatapi.com', pathname: '/images/**' }],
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
