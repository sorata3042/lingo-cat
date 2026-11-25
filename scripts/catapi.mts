/**
 * Local admin tool for picking LingoCat's cat photos from TheCatAPI. Not part of the app.
 *
 *   npm run catapi -- curate [--port 4321]
 *       Open a local browser UI: browse TheCatAPI, click a photo, approve it for a card.
 *       Approving writes `photo` into content/levels/<level-id>.json.
 *   npm run catapi -- browse [--limit 50] [--page 0] [--order ASC|DESC|RAND] [--breed beng]
 *       Search candidates and write a clickable gallery to .catapi/browse.html.
 *   npm run catapi -- download [--force] [--only <slug>]
 *       Fetch each concept's pinned photo, resize/compress it (<= 120KB JPEG) and write
 *       public/cats/<concept id>.jpg plus public/cats/sources.json (concept id -> photo id).
 *       Skips files whose photo id still matches unless --force; --only limits it to one concept.
 *
 * curate and browse need THECATAPI_KEY (read from .env.local); download works without it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import type { CatApiImage } from '../src/lib/catApi.ts';

import { searchImages } from './catapi/core.mts';
import { startCurateServer } from './catapi/curate.mts';

const OUT_DIR = resolve('.catapi');

const escapeHtml = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

function galleryHtml(title: string, images: CatApiImage[]): string {
    const cards = images
        .map(
            (img) =>
                `<figure data-id="${escapeHtml(img.id)}"><img src="${escapeHtml(img.url)}" loading="lazy" alt="">` +
                `<figcaption><b>${escapeHtml(img.id)}</b> ${img.width}×${img.height}</figcaption></figure>`,
        )
        .join('\n');
    return `<!doctype html><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
body{font:14px system-ui,sans-serif;margin:16px;background:#f8fafc;color:#0f172a}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
figure{margin:0;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px #0002;cursor:pointer}
img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block}
figcaption{padding:6px 8px}
figure.copied{outline:3px solid #2563eb}
</style>
<h1>${escapeHtml(title)}</h1>
<p>Click a photo to copy its id, then paste it into the curate UI (<code>npm run catapi -- curate</code>, Photo id → Preview) to approve it for a card.</p>
<main>${cards}</main>
<script>
document.querySelectorAll('figure').forEach((f) => f.addEventListener('click', () => {
  navigator.clipboard.writeText(f.dataset.id);
  document.querySelectorAll('.copied').forEach((c) => c.classList.remove('copied'));
  f.classList.add('copied');
}));
</script>`;
}

async function browse(args: string[]): Promise<void> {
    const { values } = parseArgs({
        args,
        options: {
            limit: { type: 'string', default: '50' },
            page: { type: 'string', default: '0' },
            order: { type: 'string', default: 'ASC' },
            breed: { type: 'string' },
        },
    });
    const { params, images } = await searchImages({
        limit: Number(values.limit),
        page: Number(values.page),
        order: values.order,
        breed: values.breed,
    });
    mkdirSync(OUT_DIR, { recursive: true });
    const file = resolve(OUT_DIR, 'browse.html');
    writeFileSync(file, galleryHtml(`TheCatAPI search: ${params}`, images));
    for (const img of images) console.log(`${img.id.padEnd(12)} ${img.width}x${img.height}  ${img.url}`);
    console.log(`\n${images.length} images. Gallery: ${file}`);
}

async function curate(args: string[]): Promise<void> {
    const { values } = parseArgs({ args, options: { port: { type: 'string', default: '4321' } } });
    startCurateServer(Number(values.port));
}

async function download(args: string[]): Promise<void> {
    const { values } = parseArgs({
        args,
        options: { force: { type: 'boolean', default: false }, only: { type: 'string' } },
    });
    // Imported lazily so curate/browse don't load sharp.
    const { downloadCatImages } = await import('./catapi/download.mts');
    await downloadCatImages({ force: values.force, only: values.only });
}

const [command, ...rest] = process.argv.slice(2);
const commands: Record<string, () => Promise<void>> = {
    curate: () => curate(rest),
    browse: () => browse(rest),
    download: () => download(rest),
};

const run = command ? commands[command] : undefined;
if (!run) {
    console.log('Usage: npm run catapi -- <curate|browse|download> (see scripts/catapi.mts)');
    process.exit(command ? 1 : 0);
}
run().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});
