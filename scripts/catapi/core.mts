/**
 * Shared TheCatAPI admin helpers for scripts/catapi.mts and the curation UI:
 * authenticated search and image lookups.
 */
import './env.mts';

import {
    CAT_API_BASE_URL,
    CatApiError,
    fetchCatImage,
    normalizeApiKey,
    parseCatImages,
    type CatApiImage,
} from '../../src/lib/catApi.ts';

export const apiKey = normalizeApiKey(process.env.THECATAPI_KEY);

function requireKey(): string {
    if (!apiKey) throw new Error('THECATAPI_KEY is not set (add it to .env.local).');
    return apiKey;
}

/** Authenticated `GET` against TheCatAPI. */
export async function api(path: string): Promise<unknown> {
    const response = await fetch(`${CAT_API_BASE_URL}${path}`, { headers: { 'x-api-key': requireKey() } });
    if (!response.ok) throw new CatApiError(response.status);
    return response.json();
}

export interface SearchOptions {
    limit?: number;
    page?: number;
    order?: string;
    breed?: string;
}

/** Still images from `GET /v1/images/search`. */
export async function searchImages({
    limit = 50,
    page = 0,
    order = 'ASC',
    breed,
}: SearchOptions): Promise<{ params: URLSearchParams; images: CatApiImage[] }> {
    const params = new URLSearchParams({
        limit: String(limit),
        page: String(page),
        order: order.toUpperCase(),
        mime_types: 'jpg,png',
    });
    if (breed) params.set('breed_ids', breed);
    return { params, images: parseCatImages(await api(`/images/search?${params}`)) };
}

export async function lookupImage(imageId: string): Promise<CatApiImage | null> {
    return fetchCatImage({ imageId, apiKey });
}

export const slugOf = (conceptId: string) => conceptId.replace(/-cat-\d+$/, '');
