/**
 * Local admin tool for picking LingoCat's TheCatAPI photos. Not part of the app.
 *
 *   npm run catapi -- curate [--port 4321]
 *       Open a local browser UI: click a candidate photo, approve it for a card.
 *       Approving bookmarks it (sub_id "phrase-<slug>") and writes `catImageId` into cards.ts.
 *   npm run catapi -- browse [--limit 50] [--page 0] [--order ASC|DESC|RAND] [--category 3] [--breed beng]
 *       Search candidates and write a clickable gallery to .catapi/browse.html.
 *   npm run catapi -- favourite <slug> <image_id>
 *       Bookmark a match under sub_id "phrase-<slug>" (replacing any previous pick).
 *   npm run catapi -- sync
 *       Bookmark every concept's catImageId from src/data/cards.ts.
 *   npm run catapi -- status
 *       Compare bookmarks with the catImageIds in src/data/cards.ts.
 *
 * Topic ids for --category (and the UI's Topic dropdown): 1 hats, 2 space, 4 sunglasses,
 * 5 boxes, 7 ties, 14 sinks, 15 clothes. Note: TheCatAPI currently ignores `category_ids`
 * (images carry no categories), so topics don't narrow results right now.
 *
 * Needs THECATAPI_KEY (read from .env.local).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { CONCEPTS } from '../src/data/cards.ts';
import type { CatApiImage } from '../src/lib/catApi.ts';

import { favourite, listFavourites, searchImages, slugOf, SUB_ID_PREFIX, subIdFor } from './catapi/core.mts';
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
<p>Click a photo to copy its id, then run <code>npm run catapi -- favourite &lt;slug&gt; &lt;id&gt;</code>.</p>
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
            category: { type: 'string' },
            breed: { type: 'string' },
        },
    });
    const { params, images } = await searchImages({
        limit: Number(values.limit),
        page: Number(values.page),
        order: values.order,
        category: values.category,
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

async function sync(): Promise<void> {
    for (const concept of CONCEPTS) {
        if (concept.catImageId) await favourite(slugOf(concept.id), concept.catImageId);
        else console.log(`  ${subIdFor(slugOf(concept.id))}: no catImageId in cards.ts, skipped`);
    }
}

async function status(): Promise<void> {
    const favourites = (await listFavourites()).filter((f) => f.subId.startsWith(SUB_ID_PREFIX));
    const bySubId = new Map<string, string[]>();
    for (const f of favourites) bySubId.set(f.subId, [...(bySubId.get(f.subId) ?? []), f.imageId]);

    let problems = 0;
    for (const concept of CONCEPTS) {
        const subId = subIdFor(slugOf(concept.id));
        const bookmarked = bySubId.get(subId) ?? [];
        bySubId.delete(subId);
        const pinned = concept.catImageId ?? '-';
        const state =
            bookmarked.length === 0
                ? 'not bookmarked'
                : bookmarked.length === 1 && bookmarked[0] === pinned
                  ? 'ok'
                  : `bookmarked ${bookmarked.join(', ')}`;
        if (state !== 'ok') problems++;
        console.log(`${subId.padEnd(30)} ${pinned.padEnd(12)} ${state}`);
    }
    for (const [subId, ids] of bySubId) console.log(`${subId.padEnd(30)} ${'-'.padEnd(12)} bookmark only: ${ids}`);
    console.log(problems === 0 ? '\nAll concepts match their bookmarks.' : `\n${problems} concept(s) need attention.`);
}

const [command, ...rest] = process.argv.slice(2);
const commands: Record<string, () => Promise<void>> = {
    curate: () => curate(rest),
    browse: () => browse(rest),
    favourite: () => {
        const [slug, imageId] = rest;
        if (!slug || !imageId) throw new Error('Usage: npm run catapi -- favourite <slug> <image_id>');
        return favourite(slug, imageId);
    },
    sync,
    status,
};

const run = command ? commands[command] : undefined;
if (!run) {
    console.log('Usage: npm run catapi -- <curate|browse|favourite|sync|status> (see scripts/catapi.mts)');
    process.exit(command ? 1 : 0);
}
run().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});
