/**
 * Minimal local curation UI: `npm run catapi -- curate [--port 4321]`.
 *
 * Serves curate.html on 127.0.0.1 and a small JSON API. Approving a photo
 * bookmarks it in TheCatAPI (sub_id "phrase-<slug>") and writes `catImageId`
 * into src/data/cards.ts. The API key never reaches the browser; API calls
 * need a per-run token and a localhost Host header, so other sites can't
 * drive the server.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';

import { CONCEPTS } from '../../src/data/cards.ts';
import type { CatApiImage } from '../../src/lib/catApi.ts';

import { setCatImageId } from './cardsSource.mts';
import { favourite, fetchTopics, listFavourites, lookupImage, searchImages, slugOf, subIdFor } from './core.mts';

const CARDS_FILE = resolve('src/data/cards.ts');
const PAGE_FILE = resolve('scripts/catapi/curate.html');
const MAX_BODY = 10_000;

/** Card state the UI edits; starts from cards.ts and is updated as photos are approved. */
const pinned = new Map<string, string | null>(CONCEPTS.map((c) => [slugOf(c.id), c.catImageId ?? null]));

interface ConceptView {
    slug: string;
    level: number;
    levelTitle: string;
    phrases: Record<string, string>;
    catImageId: string | null;
    imageUrl: string | null;
    bookmarked: string[];
}

async function conceptViews(): Promise<ConceptView[]> {
    const favourites = await listFavourites();
    return Promise.all(
        CONCEPTS.map(async (concept): Promise<ConceptView> => {
            const slug = slugOf(concept.id);
            const catImageId = pinned.get(slug) ?? null;
            const image = catImageId ? await lookupImage(catImageId).catch(() => null) : null;
            const phrases: Record<string, string> = {};
            for (const [lang, phrase] of Object.entries(concept.translations)) if (phrase) phrases[lang] = phrase.text;
            return {
                slug,
                level: concept.level,
                levelTitle: concept.levelTitle.en ?? `Level ${concept.level}`,
                phrases,
                catImageId,
                imageUrl: image?.url ?? null,
                bookmarked: favourites.filter((f) => f.subId === subIdFor(slug)).map((f) => f.imageId),
            };
        }),
    );
}

async function approve(slug: string, imageId: string, note: string): Promise<void> {
    if (!pinned.has(slug)) throw new HttpError(404, `Unknown concept "${slug}"`);
    await favourite(slug, imageId);
    writeFileSync(CARDS_FILE, setCatImageId(readFileSync(CARDS_FILE, 'utf8'), slug, imageId, note));
    pinned.set(slug, imageId);
    console.log(`  cards.ts: ${slug} -> ${imageId}${note ? ` (${note})` : ''}`);
}

// ---------------------------------------------------------------------------
// HTTP plumbing
// ---------------------------------------------------------------------------

class HttpError extends Error {
    readonly status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json'): void {
    res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' });
    res.end(type === 'application/json' ? JSON.stringify(body) : String(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
    let raw = '';
    for await (const chunk of req) {
        raw += String(chunk);
        if (raw.length > MAX_BODY) throw new HttpError(413, 'Body too large');
    }
    const body: unknown = JSON.parse(raw || '{}');
    if (typeof body !== 'object' || body === null) throw new HttpError(400, 'Expected a JSON object');
    return body as Record<string, unknown>;
}

const str = (value: unknown) => (typeof value === 'string' ? value : '');

export function startCurateServer(port: number): void {
    const token = randomBytes(16).toString('hex');
    const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

    const server = createServer((req, res) => {
        void (async () => {
            if (!allowedHosts.has(req.headers.host ?? '')) throw new HttpError(403, 'Bad host');
            const url = new URL(req.url ?? '/', `http://${req.headers.host}`);

            if (req.method === 'GET' && url.pathname === '/') {
                send(res, 200, readFileSync(PAGE_FILE, 'utf8').replace('__CURATE_TOKEN__', token), 'text/html');
                return;
            }
            if (!url.pathname.startsWith('/api/')) throw new HttpError(404, 'Not found');
            if (req.headers['x-curate-token'] !== token) throw new HttpError(403, 'Bad token');

            if (req.method === 'GET' && url.pathname === '/api/concepts') {
                send(res, 200, await conceptViews());
            } else if (req.method === 'GET' && url.pathname === '/api/topics') {
                send(res, 200, await fetchTopics());
            } else if (req.method === 'GET' && url.pathname === '/api/search') {
                const topic = url.searchParams.get('topic') ?? '';
                const { images } = await searchImages({
                    limit: Math.min(Number(url.searchParams.get('limit')) || 30, 100),
                    page: Number(url.searchParams.get('page')) || 0,
                    order: url.searchParams.get('order') === 'RAND' ? 'RAND' : 'ASC',
                    category: /^\d+$/.test(topic) ? topic : undefined,
                });
                send(res, 200, images);
            } else if (req.method === 'GET' && url.pathname === '/api/image') {
                const image: CatApiImage | null = await lookupImage(url.searchParams.get('id') ?? '');
                if (!image) throw new HttpError(404, 'TheCatAPI has no image with that id');
                send(res, 200, image);
            } else if (req.method === 'POST' && url.pathname === '/api/approve') {
                const body = await readJson(req);
                await approve(str(body.slug), str(body.imageId), str(body.note));
                send(res, 200, { ok: true });
            } else {
                throw new HttpError(404, 'Not found');
            }
        })().catch((error: unknown) => {
            const status = error instanceof HttpError ? error.status : 500;
            const message = error instanceof Error ? error.message : String(error);
            if (status === 500) console.error(`  error: ${message}`);
            if (!res.headersSent) send(res, status, { error: message });
        });
    });

    server.on('error', (error: NodeJS.ErrnoException) => {
        console.error(
            error.code === 'EADDRINUSE'
                ? `Port ${port} is already in use (another curate server?). Try --port ${port + 1}.`
                : error.message,
        );
        process.exit(1);
    });
    server.listen(port, '127.0.0.1', () => {
        console.log(`LingoCat photo curation: http://localhost:${port}  (Ctrl+C to stop)`);
    });
}
