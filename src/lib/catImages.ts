import { cacheLife } from 'next/cache';

import { CONCEPTS } from '@/data/cards';

import { fetchCatImage } from './catApi';

/** Local image path (`ConceptCard.imageUrl`) -> TheCatAPI photo used when that file is missing. */
export type CatImageFallbacks = Record<string, string>;

/** CDN URL for a hand-picked image id, or null (logged) if it can't be resolved right now. */
async function resolveCatImage(imageId: string): Promise<string | null> {
    try {
        const image = await fetchCatImage({ imageId });
        if (!image) console.warn(`[catImages] TheCatAPI has no image "${imageId}"; check src/data/cards.ts.`);
        return image?.url ?? null;
    } catch (error) {
        console.warn(`[catImages] Could not resolve TheCatAPI image "${imageId}":`, error);
        return null;
    }
}

/**
 * Server-only: each concept's hand-picked TheCatAPI photo (`catImageId`),
 * resolved to its CDN URL via `GET /v1/images/{id}` and keyed by the
 * concept's local `imageUrl`. Cached so a deploy prerenders a fixed set. If
 * any id fails to resolve, the result is cached only briefly so it retries;
 * those concepts show the placeholder meanwhile.
 */
export async function getCatImageFallbacks(): Promise<CatImageFallbacks> {
    'use cache';

    const resolved = await Promise.all(
        CONCEPTS.flatMap((concept) =>
            concept.catImageId
                ? [resolveCatImage(concept.catImageId).then((url) => ({ key: concept.imageUrl, url }))]
                : [],
        ),
    );

    const fallbacks: CatImageFallbacks = {};
    for (const { key, url } of resolved) if (url) fallbacks[key] = url;

    if (resolved.every(({ url }) => url)) cacheLife('max');
    else cacheLife('minutes');
    return fallbacks;
}
