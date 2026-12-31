import { describe, expect, it } from 'vitest';

import { photoCredit } from './photoCredit';

describe('photoCredit', () => {
    it('names the site for TheCatAPI photos', () => {
        expect(photoCredit({ source: 'thecatapi', id: 'abc' })).toBe('Image from thecatapi.com');
    });

    it('names the photographer and the site for Unsplash photos', () => {
        expect(photoCredit({ source: 'unsplash', id: 'AbC123xyz_0', by: 'Jane Doe' })).toBe(
            'Image by Jane Doe on Unsplash',
        );
    });
});
