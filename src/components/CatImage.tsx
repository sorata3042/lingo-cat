'use client';

import Image from 'next/image';
import { Cat } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';

import type { CatImageFallbacks } from '@/lib/catImages';

/** Local image path -> TheCatAPI photo URL to try when the local file is missing. */
const CatImageFallbackContext = createContext<Readonly<CatImageFallbacks>>({});

export function CatImageFallbackProvider({
    fallbacks,
    children,
}: {
    fallbacks: Readonly<CatImageFallbacks>;
    children: ReactNode;
}) {
    return <CatImageFallbackContext value={fallbacks}>{children}</CatImageFallbackContext>;
}

interface CatImageProps {
    src: string;
    className?: string;
    /**
     * Responsive `sizes` hint. Currently ignored: with `images.unoptimized` (next.config.ts) next/image drops it
     * and serves the single pre-sized file. Kept so call sites stay ready if optimization is ever turned back on.
     */
    sizes?: string;
    priority?: boolean;
    /** Aspect ratio: 4:3 (`wide`, default) or 1:1 (`square`). */
    shape?: 'wide' | 'square';
    /** Wrap the image in a white photo frame with a soft shadow. */
    framed?: boolean;
}

/**
 * Card image in a 4:3 (`wide`) or 1:1 (`square`) frame, optionally `framed` in a white photo border.
 * Images are decorative (the meaning is always shown next to them).
 *
 * `src` is the concept's committed photo (`/cats/<concept id>.jpg`, pre-sized by
 * `npm run catapi -- download`), served as-is: no `/_next/image` optimization, so it is a plain
 * static file the browser (and later a service worker) can cache. If it fails to load, the
 * concept's TheCatAPI photo is tried, then a neutral placeholder.
 */
export function CatImage({
    src,
    className = '',
    sizes = '(max-width: 640px) 100vw, 480px',
    priority,
    shape = 'wide',
    framed = false,
}: CatImageProps) {
    const fallback = useContext(CatImageFallbackContext)[src];
    const [failed, setFailed] = useState<readonly string[]>([]);
    const current = [src, fallback].find((url) => url && !failed.includes(url));

    const aspect = shape === 'square' ? 'aspect-square' : 'aspect-[4/3]';
    const radius = framed ? 'rounded-sm' : 'rounded-2xl';
    const image = (
        <div
            className={`relative ${aspect} w-full overflow-hidden ${radius} bg-blue-100 dark:bg-slate-800 ${framed ? '' : className}`}
        >
            {current ? (
                <Image
                    key={current}
                    src={current}
                    alt=""
                    fill
                    sizes={sizes}
                    priority={priority}
                    className="object-cover"
                    onError={() => setFailed((prev) => [...prev, current])}
                />
            ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-100 to-sky-200 dark:from-slate-800 dark:to-blue-950">
                    <Cat className="h-1/3 w-1/3 text-blue-400/70 dark:text-blue-300/70" strokeWidth={1.5} aria-hidden />
                </div>
            )}
        </div>
    );

    if (!framed) return image;
    return (
        <div
            className={`rounded-md bg-white p-2 shadow-lg shadow-ink/20 dark:bg-slate-700 dark:shadow-black/40 ${className || 'w-full'}`}
        >
            {image}
        </div>
    );
}
