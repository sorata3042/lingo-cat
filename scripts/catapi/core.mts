/**
 * Shared TheCatAPI admin helpers for scripts/catapi.mts and the curation UI:
 * authenticated requests, search, and favourites keyed by `phrase-<slug>`.
 */
import { existsSync } from 'node:fs';

import { CONCEPTS } from '../../src/data/cards.ts';
import {
    CAT_API_BASE_URL,
    CatApiError,
    fetchCatImage,
    normalizeApiKey,
    parseCatImages,
    type CatApiImage,
} from '../../src/lib/catApi.ts';

export const SUB_ID_PREFIX = 'phrase-';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
export const apiKey = normalizeApiKey(process.env.THECATAPI_KEY);

function requireKey(): string {
    if (!apiKey) throw new Error('THECATAPI_KEY is not set (add it to .env.local).');
    return apiKey;
}

export async function api(path: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> {
    const headers: Record<string, string> = { 'x-api-key': requireKey() };
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(`${CAT_API_BASE_URL}${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!response.ok) throw new CatApiError(response.status);
    const text = await response.text();
    return text ? (JSON.parse(text) as unknown) : null;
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

// ---------------------------------------------------------------------------
// Favourites
// ---------------------------------------------------------------------------

export interface Favourite {
    id: number;
    imageId: string;
    subId: string;
}

function parseFavourites(body: unknown): Favourite[] {
    if (!Array.isArray(body)) return [];
    return body.flatMap((item: unknown): Favourite[] => {
        if (typeof item !== 'object' || item === null) return [];
        const { id, image_id: imageId, sub_id: subId } = item as Record<string, unknown>;
        if (typeof id !== 'number' || typeof imageId !== 'string') return [];
        return [{ id, imageId, subId: typeof subId === 'string' ? subId : '' }];
    });
}

export async function listFavourites(subId?: string): Promise<Favourite[]> {
    const all: Favourite[] = [];
    for (let page = 0; ; page++) {
        const params = new URLSearchParams({ limit: '100', page: String(page) });
        if (subId) params.set('sub_id', subId);
        const batch = parseFavourites(await api(`/favourites?${params}`));
        all.push(...batch);
        if (batch.length < 100) return all;
    }
}

export const subIdFor = (slug: string) => `${SUB_ID_PREFIX}${slug}`;
export const slugOf = (conceptId: string) => conceptId.replace(/-cat-\d+$/, '');

/** Make `imageId` the single bookmark for `slug`. */
export async function favourite(slug: string, imageId: string): Promise<void> {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`Invalid slug "${slug}" (use kebab-case).`);
    if (!CONCEPTS.some((c) => slugOf(c.id) === slug))
        console.warn(`  note: "${slug}" is not a concept in cards.ts yet`);
    if (!(await lookupImage(imageId))) throw new Error(`TheCatAPI has no image "${imageId}".`);

    const subId = subIdFor(slug);
    const existing = await listFavourites(subId);
    for (const fav of existing.filter((f) => f.imageId !== imageId)) {
        await api(`/favourites/${fav.id}`, { method: 'DELETE' });
        console.log(`  ${subId}: removed previous pick ${fav.imageId}`);
    }
    if (existing.some((f) => f.imageId === imageId)) {
        console.log(`  ${subId}: ${imageId} already bookmarked`);
        return;
    }
    await api('/favourites', { method: 'POST', body: { image_id: imageId, sub_id: subId } });
    console.log(`  ${subId}: bookmarked ${imageId}`);
}
