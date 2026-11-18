import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
    /* config options here */
    cacheComponents: true,
    partialPrefetching: true,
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
