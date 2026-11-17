'use client';

import Image from 'next/image';
import { Cat } from 'lucide-react';
import { useState } from 'react';

interface CatImageProps {
    src: string;
    className?: string;
    /** Responsive `sizes` hint for next/image. */
    sizes?: string;
    priority?: boolean;
}

/**
 * Card image in a 4:3 frame. Images are decorative (the English meaning is
 * always shown next to them), and a missing file falls back to a placeholder.
 */
export function CatImage({ src, className = '', sizes = '(max-width: 640px) 100vw, 480px', priority }: CatImageProps) {
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const failed = failedSrc === src;

    return (
        <div className={`relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-blue-100 ${className}`}>
            {failed ? (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-100 to-sky-200">
                    <Cat className="h-1/3 w-1/3 text-blue-400/70" strokeWidth={1.5} aria-hidden />
                </div>
            ) : (
                <Image
                    src={src}
                    alt=""
                    fill
                    sizes={sizes}
                    priority={priority}
                    className="object-cover"
                    onError={() => setFailedSrc(src)}
                />
            )}
        </div>
    );
}
