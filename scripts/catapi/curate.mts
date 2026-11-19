/**
 * Minimal local curation UI: `npm run catapi -- curate [--port 4321]`.
 *
 * Serves curate.html on 127.0.0.1 and a small JSON API for picking each card's
 * photo from TheCatAPI. Approving writes `photo` into
 * content/levels/<level-id>.json (formatted with Prettier).
 *
 * The API key never reaches the browser; API calls need a per-run token and a
 * localhost Host header, so other sites can't drive the server.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';

import * as prettier from 'prettier';

import { CONCEPTS, LEVELS } from '../../src/data/cards.ts';
import { levelFileFor, levelPath } from '../../src/data/content.ts';
import type { CatApiImage } from '../../src/lib/catApi.ts';
import type { CatPhoto } from '../../src/types/card.ts';

import { setPhoto } from './levelFile.mts';
import { apiKey, fetchTopics, lookupImage, searchImages, slugOf } from './core.mts';

const PAGE_FILE = resolve('scripts/catapi/curate.html');
const MAX_BODY = 10_000;

/** Card state the UI edits; starts from content/ and is updated as photos are approved. */
const pinned = new Map<string, CatPhoto | null>(CONCEPTS.map((c) => [slugOf(c.id), c.photo ?? null]));

/** Concept slug -> its level id (its English file is content/levels/<level-id>.json). */
const levelOf = new Map(LEVELS.flatMap((level) => level.conceptIds.map((id) => [slugOf(id), level.id] as const)));

function levelIdFor(slug: string): string {
    const levelId = levelOf.get(slug);
    if (!levelId) throw new HttpError(404, `Unknown concept "${slug}"`);
    return levelId;
}

/** A photo as the UI shows it: candidates, previews and each card's current pick. */
type PhotoView = CatApiImage;

async function currentView(photo: CatPhoto | null): Promise<PhotoView | null> {
    return photo ? lookupImage(photo.id).catch(() => null) : null;
}

async function conceptViews() {
    return Promise.all(
        CONCEPTS.map(async (concept) => {
            const slug = slugOf(concept.id);
            const phrases: Record<string, string> = {};
            for (const [lang, phrase] of Object.entries(concept.translations)) if (phrase) phrases[lang] = phrase.text;
            return {
                slug,
                file: levelPath(levelIdFor(slug)),
                level: concept.level,
                levelTitle: concept.levelTitle.en ?? `Level ${concept.level}`,
                phrases,
                photo: await currentView(pinned.get(slug) ?? null),
            };
        }),
    );
}

async function search(params: URLSearchParams): Promise<PhotoView[]> {
    const topic = params.get('topic') ?? '';
    const { images } = await searchImages({
        limit: 30,
        page: Math.max(0, Number(params.get('page')) || 0),
        order: params.get('order') === 'RAND' ? 'RAND' : 'ASC',
        category: /^\d+$/.test(topic) ? topic : undefined,
    });
    return images;
}

async function preview(id: string): Promise<PhotoView> {
    const image = await lookupImage(id);
    if (!image) throw new HttpError(404, 'TheCatAPI has no image with that id');
    return image;
}

async function writeLevel(slug: string, photo: CatPhoto, note: string): Promise<void> {
    const file = levelFileFor(levelIdFor(slug));
    const edited = setPhoto(readFileSync(file, 'utf8'), slug, photo, note);
    const options = await prettier.resolveConfig(file);
    writeFileSync(file, await prettier.format(edited, { ...options, filepath: file }));
}

async function approve(slug: string, id: string, note: string): Promise<PhotoView> {
    if (!pinned.has(slug)) throw new HttpError(404, `Unknown concept "${slug}"`);

    const view = await preview(id);
    const photo: CatPhoto = { source: 'thecatapi', id };
    await writeLevel(slug, photo, note);
    pinned.set(slug, photo);
    console.log(`  ${levelPath(levelIdFor(slug))} ${slug}: ${id}${note ? ` (${note})` : ''}`);
    return view;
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

            const params = url.searchParams;
            if (req.method === 'GET' && url.pathname === '/api/concepts') {
                send(res, 200, await conceptViews());
            } else if (req.method === 'GET' && url.pathname === '/api/topics') {
                send(res, 200, await fetchTopics());
            } else if (req.method === 'GET' && url.pathname === '/api/search') {
                send(res, 200, await search(params));
            } else if (req.method === 'GET' && url.pathname === '/api/image') {
                send(res, 200, await preview(params.get('id') ?? ''));
            } else if (req.method === 'POST' && url.pathname === '/api/approve') {
                const body = await readJson(req);
                send(res, 200, await approve(str(body.slug), str(body.id), str(body.note)));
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
        if (!apiKey) console.log('  THECATAPI_KEY is not set: add it to .env.local to browse photos.');
    });
}
