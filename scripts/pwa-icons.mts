/**
 * `npm run icons`: render the PWA icons from scripts/pwa-icons/cat.svg with sharp.
 *
 *  - any:      rounded blue square on transparency, cat at about 72% of the width
 *  - maskable: full-bleed blue, whole cat inside the central circle of 80% diameter
 *  - apple:    like maskable, flattened (no alpha channel)
 *
 * Plain Node (type stripping): only node: and sharp imports.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const BLUE = '#2563eb';
const path = (relative: string) => fileURLToPath(new URL(relative, new URL('..', import.meta.url)));

/** Cat art spans x -220..220 and has a bounding-circle radius of 252 (the lower whisker tips) around (0, 0). */
const CAT_RADIUS = 252;
const CAT_WIDTH = 440;

const catSvg = await readFile(path('scripts/pwa-icons/cat.svg'), 'utf8');
const cat = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(catSvg)?.[1];
if (!cat) throw new Error('scripts/pwa-icons/cat.svg has no <svg> element');

const document = (body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${body}</svg>`;

// Cat at 72% of the width, on a rounded square (22% radius) with transparent corners.
const anyScale = (0.72 * 512) / CAT_WIDTH;
const anySvg = document(
    `<rect width="512" height="512" rx="${Math.round(512 * 0.22)}" fill="${BLUE}"/>` +
        `<g transform="translate(256 256) scale(${anyScale})">${cat}</g>`,
);

// Whole cat inside the central circle of 80% diameter (radius 204.8).
const safeScale = (0.4 * 512) / CAT_RADIUS;
const maskableSvg = document(
    `<rect width="512" height="512" fill="${BLUE}"/>` +
        `<g transform="translate(256 256) scale(${safeScale})">${cat}</g>`,
);

const render = (svg: string, size: number) => sharp(Buffer.from(svg), { density: 288 }).resize(size, size);

await mkdir(path('public/icons'), { recursive: true });
const outputs: [string, Promise<Buffer>][] = [
    ['public/icons/icon-192.png', render(anySvg, 192).png().toBuffer()],
    ['public/icons/icon-512.png', render(anySvg, 512).png().toBuffer()],
    ['public/icons/icon-maskable-512.png', render(maskableSvg, 512).png().toBuffer()],
    ['src/app/apple-icon.png', render(maskableSvg, 180).flatten({ background: BLUE }).removeAlpha().png().toBuffer()],
];
for (const [file, bytes] of outputs) {
    await writeFile(path(file), await bytes);
    console.log(`wrote ${file}`);
}
