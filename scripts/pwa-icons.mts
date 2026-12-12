/**
 * `npm run icons`: render the PWA icons from scripts/pwa-icons/cat.jpg (the owner's cat, not TheCatAPI) with sharp.
 *
 *  - any:      head close-up on a rounded square with transparent corners
 *  - maskable: full-bleed and framed wider, so the whole head is inside the central circle of 80% diameter
 *  - apple:    the close-up, full-bleed without an alpha channel (iOS rounds the corners itself)
 *
 * Plain Node (type stripping): only node: and sharp imports.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp, { type Sharp } from 'sharp';

const path = (relative: string) => fileURLToPath(new URL(relative, new URL('..', import.meta.url)));
const PHOTO = path('scripts/pwa-icons/cat.jpg');

/** Square part of the photo, in photo pixels. A negative `top` adds background above the photo. */
interface Frame {
    left: number;
    top: number;
    side: number;
}

const CLOSE_UP: Frame = { left: 96, top: 0, side: 1248 };
const MASKABLE: Frame = { left: 26, top: -96, side: 1348 };

/**
 * The photo was taken in dim, yellow light: lift the midtones, or the cat turns to mud at icon size, and cool the
 * colors a little. The background stays near black.
 */
const BLACK_POINT = 22;
const CHANNEL_GAIN = [1.2, 1.22, 1.42]; // red, green, blue

function brighten(pixels: Buffer): Buffer {
    const curves = CHANNEL_GAIN.map((gain) =>
        Array.from({ length: 256 }, (_, value) => {
            const lit = Math.min(1, (Math.max(0, value - BLACK_POINT) / (255 - BLACK_POINT)) * gain);
            return Math.round(16 + 239 * lit ** 0.78);
        }),
    );
    return Buffer.from(pixels.map((value, index) => curves[index % 3][value]));
}

async function render(frame: Frame, size: number): Promise<Sharp> {
    const above = Math.max(0, -frame.top);
    const cropped = await sharp(PHOTO)
        .extract({ left: frame.left, top: Math.max(0, frame.top), width: frame.side, height: frame.side - above })
        // Mirrored rather than a flat color, so the added background has the same grain.
        .extend({ top: above, extendWith: 'mirror' })
        .toBuffer();
    const { data, info } = await sharp(cropped)
        .resize(size, size)
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return sharp(brighten(data), { raw: { width: info.width, height: info.height, channels: 3 } }).modulate({
        saturation: 0.82,
    });
}

/** Cuts the corners to a radius of 22% of the width. */
async function rounded(icon: Sharp, size: number): Promise<Sharp> {
    const corners = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.22}"/></svg>`;
    return icon.ensureAlpha().composite([{ input: Buffer.from(corners), blend: 'dest-in' }]);
}

/** 256 dithered colors look the same on a photo this small and take about a third of the bytes. */
const png = (icon: Sharp) => icon.png({ palette: true, quality: 95, effort: 10 }).toBuffer();

await mkdir(path('public/icons'), { recursive: true });
const outputs: [string, Buffer][] = [
    ['public/icons/icon-192.png', await png(await rounded(await render(CLOSE_UP, 192), 192))],
    ['public/icons/icon-512.png', await png(await rounded(await render(CLOSE_UP, 512), 512))],
    ['public/icons/icon-maskable-512.png', await png(await render(MASKABLE, 512))],
    ['src/app/apple-icon.png', await png(await render(CLOSE_UP, 180))],
];
for (const [file, bytes] of outputs) {
    await writeFile(path(file), bytes);
    console.log(`wrote ${file} (${Math.round(bytes.length / 1024)} KB)`);
}
