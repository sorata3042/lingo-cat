import { describe, expect, it, vi } from 'vitest';

import { CatApiError, fetchCatImage, normalizeApiKey, parseCatImages, type CatApiImage, type FetchFn } from './catApi';

function image(id: string): CatApiImage {
    return { id, url: `https://cdn2.thecatapi.com/images/${id}.jpg`, width: 640, height: 480 };
}

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('parseCatImages', () => {
    it('keeps well-formed images', () => {
        expect(parseCatImages([image('abc')])).toEqual([image('abc')]);
    });

    it('rejects non-arrays and malformed entries', () => {
        expect(parseCatImages({ message: 'nope' })).toEqual([]);
        expect(parseCatImages(null)).toEqual([]);
        expect(parseCatImages([null, 42, { id: 1, url: 'x' }, { id: 'a' }])).toEqual([]);
    });

    it('only accepts https URLs on the TheCatAPI CDN', () => {
        const items = [
            { id: 'a', url: 'https://evil.example.com/a.jpg' },
            { id: 'b', url: 'http://cdn2.thecatapi.com/images/b.jpg' },
            { id: 'c', url: 'not a url' },
        ];
        expect(parseCatImages(items)).toEqual([]);
    });

    it('defaults missing dimensions to 0', () => {
        expect(parseCatImages([{ id: 'a', url: 'https://cdn2.thecatapi.com/images/a.jpg' }])).toEqual([
            { id: 'a', url: 'https://cdn2.thecatapi.com/images/a.jpg', width: 0, height: 0 },
        ]);
    });
});

describe('normalizeApiKey', () => {
    it('trims keys and maps blank or missing values to null', () => {
        expect(normalizeApiKey(' live_abc ')).toBe('live_abc');
        expect(normalizeApiKey('')).toBeNull();
        expect(normalizeApiKey('  ')).toBeNull();
        expect(normalizeApiKey(undefined)).toBeNull();
        expect(normalizeApiKey(null)).toBeNull();
    });

    it('strips one pair of wrapping quotes', () => {
        expect(normalizeApiKey('"live_abc"')).toBe('live_abc');
        expect(normalizeApiKey(" 'live_abc' ")).toBe('live_abc');
        expect(normalizeApiKey('"live_abc\'')).toBe('"live_abc\'');
        expect(normalizeApiKey('""')).toBeNull();
    });
});

describe('fetchCatImage', () => {
    it('looks up an image by id without a key', async () => {
        const fetchFn = vi.fn<FetchFn>(async () => jsonResponse({ ...image('3dv'), breeds: [] }));
        expect(await fetchCatImage({ imageId: '3dv', fetchFn })).toEqual(image('3dv'));
        const [url, init] = fetchFn.mock.calls[0];
        expect(url).toBe('https://api.thecatapi.com/v1/images/3dv');
        expect(init.headers).toEqual({});
    });

    it('sends the API key when given', async () => {
        const fetchFn = vi.fn<FetchFn>(async () => jsonResponse(image('3dv')));
        await fetchCatImage({ imageId: '3dv', apiKey: ' secret ', fetchFn });
        expect(fetchFn.mock.calls[0][1].headers).toEqual({ 'x-api-key': 'secret' });
    });

    it('escapes the id in the URL', async () => {
        const fetchFn = vi.fn<FetchFn>(async () => jsonResponse(image('a')));
        await fetchCatImage({ imageId: '../breeds', fetchFn });
        expect(fetchFn.mock.calls[0][0]).toBe('https://api.thecatapi.com/v1/images/..%2Fbreeds');
    });

    it('returns null for unknown ids and malformed bodies', async () => {
        const notFound = vi.fn<FetchFn>(async () => jsonResponse({ message: 'Image not found' }, 404));
        expect(await fetchCatImage({ imageId: 'nope', fetchFn: notFound })).toBeNull();

        const offCdn = vi.fn<FetchFn>(async () => jsonResponse({ id: 'x', url: 'https://evil.example.com/x.jpg' }));
        expect(await fetchCatImage({ imageId: 'x', fetchFn: offCdn })).toBeNull();
    });

    it('throws a CatApiError carrying only the status on other HTTP errors', async () => {
        const fetchFn = vi.fn<FetchFn>(async () => jsonResponse({}, 401));
        const error = await fetchCatImage({ imageId: '3dv', apiKey: 'secret', fetchFn }).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(CatApiError);
        expect(error).toMatchObject({ status: 401 });
        expect(String(error)).not.toContain('secret');
    });
});
