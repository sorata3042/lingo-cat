import { cacheLife } from 'next/cache';

import { CONCEPTS } from '@/data/cards';

import { fetchCatImage } from './catApi';

/** Local image path (`ConceptCard.imageUrl`) -> TheCatAPI CDN URL used when that file is missing. */
export type CatImageFallbacks = Record<string, string>;

/** CDN URL for a TheCatAPI image id, or null (logged) if it can't be resolved right now. */
async function resolveCatApiImage(imageId: string): Promise<string | null> {
    try {
        const image = await fetchCatImage({ imageId });
        if (!image) console.warn(`[catImages] TheCatAPI has no image "${imageId}"; check content/levels/.`);
        return image?.url ?? null;
    } catch (error) {
        console.warn(`[catImages] Could not resolve TheCatAPI image "${imageId}":`, error);
        return null;
    }
}

/**
 * Server-only: each concept's hand-picked `photo`, keyed by the concept's
 * local `imageUrl`, with TheCatAPI ids resolved to CDN URLs via
 * `GET /v1/images/{id}`. Cached so a deploy prerenders a fixed set. If any
 * photo fails to resolve, the result is cached only briefly so it retries;
 * those concepts show the placeholder.
 */
export async function getCatImageFallbacks(): Promise<CatImageFallbacks> {
    'use cache';

    const resolved = await Promise.all(
        CONCEPTS.flatMap((concept) =>
            concept.photo ? [resolveCatApiImage(concept.photo.id).then((url) => ({ key: concept.imageUrl, url }))] : [],
        ),
    );

    const fallbacks: CatImageFallbacks = {};
    for (const { key, url } of resolved) if (url) fallbacks[key] = url;

    if (resolved.every(({ url }) => url)) cacheLife('max');
    else cacheLife('minutes');
    return fallbacks;
}
