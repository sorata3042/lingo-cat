import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from './manifest';

const PNG_SIGNATURE = '89504e470d0a1a0a';

/** Width, height and colour type from the PNG IHDR chunk. */
function pngInfo(file: string) {
    const bytes = readFileSync(file);
    expect(bytes.subarray(0, 8).toString('hex'), `${file} is a PNG`).toBe(PNG_SIGNATURE);
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25] };
}

describe('web app manifest', () => {
    const m = manifest();

    it('describes a standalone LingoCat app', () => {
        expect(m).toMatchObject({
            id: '/',
            name: 'LingoCat',
            short_name: 'LingoCat',
            start_url: '/',
            scope: '/',
            display: 'standalone',
            theme_color: '#2563eb',
            background_color: '#ffffff',
        });
        expect(m.description).toBeTruthy();
    });

    it('offers any and maskable icons, at 192 and 512', () => {
        const icons = m.icons ?? [];
        const purposes = icons.map((i) => i.purpose);
        expect(purposes).toContain('any');
        expect(purposes).toContain('maskable');
        const anySizes = icons.filter((i) => i.purpose === 'any').map((i) => i.sizes);
        expect(anySizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    });

    it('lists only PNG files that exist with their declared size (run `npm run icons`)', () => {
        for (const icon of m.icons ?? []) {
            expect(icon.type).toBe('image/png');
            const { width, height } = pngInfo(join(process.cwd(), 'public', icon.src));
            expect(`${width}x${height}`).toBe(icon.sizes);
        }
    });

    it('has a 180x180 Apple icon without an alpha channel (run `npm run icons`)', () => {
        const { width, height, colorType } = pngInfo(join(process.cwd(), 'src/app/apple-icon.png'));
        expect([width, height]).toEqual([180, 180]);
        // PNG colour types 4 (grey+alpha) and 6 (RGBA) carry alpha.
        expect([4, 6]).not.toContain(colorType);
    });
});
