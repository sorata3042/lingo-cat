'use client';

import Image from 'next/image';
import { Cat } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';

import type { CatImageFallbacks } from '@/lib/catImages';
import { photoCredit } from '@/lib/photoCredit';
import type { CatPhoto } from '@/types/card';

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
    priority?: boolean;
    shape?: 'wide' | 'square';
    framed?: boolean;
    /** Credits the photo's source above the frame, in the frame's text color. */
    credit?: CatPhoto | null;
}

export function CatImage({ src, className = '', priority, shape = 'wide', framed = false, credit }: CatImageProps) {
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
            className={`relative rounded-md bg-white p-2 shadow-lg shadow-ink/20 dark:bg-slate-700 dark:shadow-black/40 ${className || 'w-full'}`}
        >
            {credit && current && (
                <p
                    data-testid="photo-credit"
                    className="absolute inset-x-0 bottom-full truncate pb-1 text-center text-xs"
                >
                    {photoCredit(credit)}
                </p>
            )}
            {image}
        </div>
    );
}
