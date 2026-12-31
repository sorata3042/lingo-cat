import { describe, expect, it } from 'vitest';

import { parseUnsplashFileName } from './unsplash.mts';

describe('parseUnsplashFileName', () => {
    it.each([
        ['jane-doe-NodtnCsLdTE-unsplash.jpg', 'NodtnCsLdTE', 'Jane Doe'],
        ['jane-doe-a-B_c-D1e-f-unsplash.jpg', 'a-B_c-D1e-f', 'Jane Doe'],
        ['jane-NodtnCsLdTE-unsplash (1).jpg', 'NodtnCsLdTE', 'Jane'],
        ['jane-NodtnCsLdTE-unsplash.JPEG', 'NodtnCsLdTE', 'Jane'],
    ])('reads %s', (name, id, by) => {
        expect(parseUnsplashFileName(name)).toEqual({ id, by });
    });

    it.each(['cat.jpg', 'NodtnCsLdTE-unsplash.jpg', 'jane-short-unsplash.jpg', 'jane-NodtnCsLdTE-unsplash.html'])(
        'rejects %s',
        (name) => {
            expect(parseUnsplashFileName(name)).toBeNull();
        },
    );
});
