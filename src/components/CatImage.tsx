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
    /** Responsive `sizes` hint for next/image. */
    sizes?: string;
    priority?: boolean;
}

/**
 * Card image in a 4:3 frame. Images are decorative (the meaning is always shown
 * next to them). Tries the local file, then the concept's TheCatAPI photo, then
 * a neutral placeholder.
 */
export function CatImage({ src, className = '', sizes = '(max-width: 640px) 100vw, 480px', priority }: CatImageProps) {
    const fallback = useContext(CatImageFallbackContext)[src];
    const [failed, setFailed] = useState<readonly string[]>([]);
    const current = [src, fallback].find((url) => url && !failed.includes(url));

    return (
        <div className={`relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-blue-100 ${className}`}>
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
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-100 to-sky-200">
                    <Cat className="h-1/3 w-1/3 text-blue-400/70" strokeWidth={1.5} aria-hidden />
                </div>
            )}
        </div>
    );
}
