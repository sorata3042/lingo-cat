/**
 * Shared TheCatAPI admin helpers for scripts/catapi.mts and the curation UI:
 * authenticated search, topics and image lookups.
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
    category?: string;
    breed?: string;
}

/** Still images from `GET /v1/images/search`. Note: TheCatAPI currently ignores `category_ids`. */
export async function searchImages({
    limit = 50,
    page = 0,
    order = 'ASC',
    category,
    breed,
}: SearchOptions): Promise<{ params: URLSearchParams; images: CatApiImage[] }> {
    const params = new URLSearchParams({
        limit: String(limit),
        page: String(page),
        order: order.toUpperCase(),
        mime_types: 'jpg,png',
    });
    if (category) params.set('category_ids', category);
    if (breed) params.set('breed_ids', breed);
    return { params, images: parseCatImages(await api(`/images/search?${params}`)) };
}

export interface Topic {
    id: number;
    name: string;
}

/**
 * TheCatAPI's historical topic ids (`category_ids`). `/v1/categories` now
 * returns an empty list and search ignores the filter, so this is the fallback.
 */
export const BUILT_IN_TOPICS: readonly Topic[] = [
    { id: 5, name: 'boxes' },
    { id: 15, name: 'clothes' },
    { id: 1, name: 'hats' },
    { id: 14, name: 'sinks' },
    { id: 2, name: 'space' },
    { id: 4, name: 'sunglasses' },
    { id: 7, name: 'ties' },
];

/** Live topics from `/v1/categories`, or the built-in list when TheCatAPI returns none. */
export async function fetchTopics(): Promise<{ topics: Topic[]; live: boolean }> {
    const body = await api('/categories').catch(() => null);
    const topics = Array.isArray(body)
        ? body.flatMap((item: unknown): Topic[] => {
              if (typeof item !== 'object' || item === null) return [];
              const { id, name } = item as Record<string, unknown>;
              return typeof id === 'number' && typeof name === 'string' ? [{ id, name }] : [];
          })
        : [];
    return topics.length > 0 ? { topics, live: true } : { topics: [...BUILT_IN_TOPICS], live: false };
}

export async function lookupImage(imageId: string): Promise<CatApiImage | null> {
    return fetchCatImage({ imageId, apiKey });
}

export const slugOf = (conceptId: string) => conceptId.replace(/-cat-\d+$/, '');
