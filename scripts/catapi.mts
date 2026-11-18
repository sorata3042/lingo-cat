/**
 * Local admin tool for picking LingoCat's TheCatAPI photos. Not part of the app.
 *
 *   npm run catapi -- browse [--limit 50] [--page 0] [--order ASC|DESC|RAND] [--category 3] [--breed beng]
 *       Search candidates and write a clickable gallery to .catapi/browse.html.
 *   npm run catapi -- favourite <slug> <image_id>
 *       Bookmark a match under sub_id "phrase-<slug>" (replacing any previous pick).
 *   npm run catapi -- sync
 *       Bookmark every concept's catImageId from src/data/cards.ts.
 *   npm run catapi -- status
 *       Compare bookmarks with the catImageIds in src/data/cards.ts.
 *
 * Then store the chosen id as `catImageId` next to the phrase in src/data/cards.ts.
 * Needs THECATAPI_KEY (read from .env.local). Note: TheCatAPI currently ignores
 * `category_ids` (images carry no categories), so --category rarely narrows anything.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { CONCEPTS } from '../src/data/cards.ts';
import {
    CAT_API_BASE_URL,
    CatApiError,
    fetchCatImage,
    normalizeApiKey,
    parseCatImages,
    type CatApiImage,
} from '../src/lib/catApi.ts';

const OUT_DIR = resolve('.catapi');
const SUB_ID_PREFIX = 'phrase-';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const apiKey = normalizeApiKey(process.env.THECATAPI_KEY);

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

function requireKey(): string {
    if (!apiKey) throw new Error('THECATAPI_KEY is not set (add it to .env.local).');
    return apiKey;
}

async function api(path: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> {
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

// ---------------------------------------------------------------------------
// Favourites
// ---------------------------------------------------------------------------

interface Favourite {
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

async function listFavourites(subId?: string): Promise<Favourite[]> {
    const all: Favourite[] = [];
    for (let page = 0; ; page++) {
        const params = new URLSearchParams({ limit: '100', page: String(page) });
        if (subId) params.set('sub_id', subId);
        const batch = parseFavourites(await api(`/favourites?${params}`));
        all.push(...batch);
        if (batch.length < 100) return all;
    }
}

const subIdFor = (slug: string) => `${SUB_ID_PREFIX}${slug}`;
const slugOf = (conceptId: string) => conceptId.replace(/-cat-\d+$/, '');

/** Make `imageId` the single bookmark for `slug`. */
async function favourite(slug: string, imageId: string): Promise<void> {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`Invalid slug "${slug}" (use kebab-case).`);
    if (!CONCEPTS.some((c) => slugOf(c.id) === slug))
        console.warn(`  note: "${slug}" is not a concept in cards.ts yet`);
    if (!(await fetchCatImage({ imageId, apiKey }))) throw new Error(`TheCatAPI has no image "${imageId}".`);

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

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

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
    const params = new URLSearchParams({
        limit: values.limit,
        page: values.page,
        order: values.order.toUpperCase(),
        mime_types: 'jpg,png',
    });
    if (values.category) params.set('category_ids', values.category);
    if (values.breed) params.set('breed_ids', values.breed);

    const images = parseCatImages(await api(`/images/search?${params}`));
    mkdirSync(OUT_DIR, { recursive: true });
    const file = resolve(OUT_DIR, 'browse.html');
    writeFileSync(file, galleryHtml(`TheCatAPI search: ${params}`, images));
    for (const img of images) console.log(`${img.id.padEnd(12)} ${img.width}x${img.height}  ${img.url}`);
    console.log(`\n${images.length} images. Gallery: ${file}`);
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
    console.log('Usage: npm run catapi -- <browse|favourite|sync|status> (see scripts/catapi.mts)');
    process.exit(command ? 1 : 0);
}
run().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});
