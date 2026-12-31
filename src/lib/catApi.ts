export const CAT_API_BASE_URL = 'https://api.thecatapi.com/v1';

/**
 * Host serving TheCatAPI images. Fallback photos load from it directly in the browser (images are
 * unoptimized, no `remotePatterns`), so it must stay in the CSP `img-src` in next.config.ts.
 */
export const CAT_API_IMAGE_HOST = 'cdn2.thecatapi.com';

export interface CatApiImage {
    id: string;
    url: string;
    width: number;
    height: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isCatImageUrl(value: string): boolean {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && url.hostname === CAT_API_IMAGE_HOST;
    } catch {
        return false;
    }
}

export function parseCatImages(body: unknown): CatApiImage[] {
    if (!Array.isArray(body)) return [];
    return body.flatMap((item: unknown): CatApiImage[] => {
        if (!isRecord(item)) return [];
        const { id, url, width, height } = item;
        if (typeof id !== 'string' || typeof url !== 'string' || !isCatImageUrl(url)) return [];
        return [
            { id, url, width: typeof width === 'number' ? width : 0, height: typeof height === 'number' ? height : 0 },
        ];
    });
}

/** HTTP failure from TheCatAPI. The message carries only the status, never the API key. */
export class CatApiError extends Error {
    readonly status: number;

    constructor(status: number) {
        super(`TheCatAPI request failed: ${status}`);
        this.name = 'CatApiError';
        this.status = status;
    }
}

export function normalizeApiKey(raw: string | null | undefined): string | null {
    const key = raw
        ?.trim()
        .replace(/^(["'])(.*)\1$/, '$2')
        .trim();
    return key ? key : null;
}

export type FetchFn = (url: string, init: { headers: Record<string, string> }) => Promise<Response>;

export function buildCatImageUrl(imageId: string): string {
    return `${CAT_API_BASE_URL}/images/${encodeURIComponent(imageId)}`;
}

export interface FetchCatImageOptions {
    imageId: string;
    apiKey?: string | null;
    fetchFn?: FetchFn;
}

export async function fetchCatImage({
    imageId,
    apiKey: rawApiKey,
    fetchFn = fetch,
}: FetchCatImageOptions): Promise<CatApiImage | null> {
    const apiKey = normalizeApiKey(rawApiKey);
    const headers: Record<string, string> = apiKey ? { 'x-api-key': apiKey } : {};
    const response = await fetchFn(buildCatImageUrl(imageId), { headers });
    if (response.status === 404) return null;
    if (!response.ok) throw new CatApiError(response.status);
    const [image] = parseCatImages([await response.json()]);
    return image ?? null;
}
