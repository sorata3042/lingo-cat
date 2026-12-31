/**
 * Minimal local curation UI: `npm run photos -- curate [--port 4321]`.
 *
 * Serves curate.html on 127.0.0.1 and a small JSON API for picking each card's
 * photo from TheCatAPI, or importing one downloaded by hand from unsplash.com
 * (its API forbids keeping our own copies). Approving writes `photo` into
 * content/levels/<level-id>.json (formatted with Prettier). Words of later
 * sections, listed when the owner's git-ignored .vocab/worklist.csv exists, have
 * no card yet: their photos wait in .vocab/ until the section is drafted, as do
 * photos saved for later without a word.
 *
 * The API key never reaches the browser; API calls need a per-run token and a
 * localhost Host header, so other sites can't drive the server.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';

import * as prettier from 'prettier';

import { CONCEPTS, LEVELS, SECTIONS } from '../../src/data/cards.ts';
import { levelFileFor, levelPath } from '../../src/data/content.ts';
import type { CatApiImage } from '../../src/lib/catApi.ts';
import type { CatPhoto } from '../../src/types/card.ts';

import { encodeTo, importCatImage, writeAtomic } from './download.mts';
import { CAT_IMAGE_DIR, imageFileName } from './imageAsset.mts';
import { setPhoto } from './levelFile.mts';
import { apiKey, lookupImage, searchImages, slugOf } from './core.mts';
import { parsePlannedWords, storePhoto, type StoredPhotos } from './planned.mts';
import { parseUnsplashFileName } from './unsplash.mts';

const PAGE_FILE = resolve('scripts/photos/curate.html');
const WORD_LIST = resolve('.vocab/worklist.csv');
const PLANNED_PHOTOS = resolve('.vocab/photos.json');
const SAVED_PHOTOS = resolve('.vocab/saved-photos.json');
const STORED_DIR = resolve('.vocab/photos');
const STORED_URL = /^\/stored\/([\w-]+)\.jpg$/;
const MAX_BODY = 10_000;
const MAX_UPLOAD = 50 * 1024 * 1024;

const pinned = new Map<string, CatPhoto | null>(CONCEPTS.map((c) => [slugOf(c.id), c.photo ?? null]));

const levelOf = new Map(LEVELS.flatMap((level) => level.conceptIds.map((id) => [slugOf(id), level.id] as const)));

function levelIdFor(slug: string): string {
    const levelId = levelOf.get(slug);
    if (!levelId) throw new HttpError(404, `Unknown concept "${slug}"`);
    return levelId;
}

const planned = new Map(
    (existsSync(WORD_LIST) ? parsePlannedWords(readFileSync(WORD_LIST, 'utf8'), SECTIONS.length) : []).map(
        (word) => [word.slug, word] as const,
    ),
);

const readStored = (file: string): StoredPhotos =>
    existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as StoredPhotos) : {};

function writeStored(file: string, photos: StoredPhotos): void {
    mkdirSync(dirname(file), { recursive: true });
    writeAtomic(file, `${JSON.stringify(photos, null, 4)}\n`);
}

const storedFile = (photoId: string) => resolve(STORED_DIR, `${photoId}.jpg`);
const storedUrl = (photoId: string) => `/stored/${photoId}.jpg`;

type UnsplashPhoto = Extract<CatPhoto, { source: 'unsplash' }>;
type PhotoView = Pick<CatApiImage, 'id' | 'url'> & { by?: string; note?: string };

const conceptIdOf = new Map(CONCEPTS.map((c) => [slugOf(c.id), c.id]));

const importedView = (slug: string, { id, by }: { id: string; by: string }): PhotoView => ({
    id,
    by,
    url: planned.has(slug) ? storedUrl(id) : `/cats/${conceptIdOf.get(slug)}.jpg?${id}`,
});

async function currentView(slug: string, photo: CatPhoto | null): Promise<PhotoView | null> {
    if (photo?.source === 'unsplash') return importedView(slug, photo);
    return photo ? lookupImage(photo.id).catch(() => null) : null;
}

async function conceptViews() {
    const cards = await Promise.all(
        CONCEPTS.map(async (concept) => {
            const slug = slugOf(concept.id);
            const phrases: Record<string, string> = {};
            for (const [lang, phrase] of Object.entries(concept.translations)) if (phrase) phrases[lang] = phrase.text;
            return {
                slug,
                file: levelPath(levelIdFor(slug)),
                group: `Unit ${concept.level} · ${concept.levelTitle.en ?? concept.levelId}`,
                phrases,
                reading: concept.translations.ja?.readingText ?? '',
                photo: await currentView(slug, pinned.get(slug) ?? null),
            };
        }),
    );
    const photos = readStored(PLANNED_PHOTOS);
    const words = await Promise.all(
        [...planned.values()].map(async ({ slug, section, unit, word, reading, meaning }) => ({
            slug,
            file: '.vocab/photos.json',
            group: `Beginner ${section} · ${unit}`,
            phrases: { en: meaning, ja: word },
            reading,
            photo: await currentView(slug, photos[slug] ?? null),
        })),
    );
    return [...cards, ...words];
}

async function search(params: URLSearchParams): Promise<PhotoView[]> {
    const { images } = await searchImages({
        limit: 30,
        page: Math.max(0, Number(params.get('page')) || 0),
        order: params.get('order') === 'RAND' ? 'RAND' : 'ASC',
    });
    return images;
}

async function preview(id: string): Promise<PhotoView> {
    const image = await lookupImage(id);
    if (!image) throw new HttpError(404, 'TheCatAPI has no image with that id');
    return image;
}

async function savePhoto(slug: string, photo: CatPhoto, note: string): Promise<void> {
    if (planned.has(slug)) {
        writeStored(PLANNED_PHOTOS, storePhoto(readStored(PLANNED_PHOTOS), slug, photo, note));
        return;
    }
    const file = levelFileFor(levelIdFor(slug));
    const edited = setPhoto(readFileSync(file, 'utf8'), slug, photo, note);
    const options = await prettier.resolveConfig(file);
    writeFileSync(file, await prettier.format(edited, { ...options, filepath: file }));
    pinned.set(slug, photo);
}

async function approve(slug: string, id: string, note: string): Promise<PhotoView> {
    if (!pinned.has(slug) && !planned.has(slug)) throw new HttpError(404, `Unknown concept "${slug}"`);

    const saved = readStored(SAVED_PHOTOS)[id];
    if (saved?.source === 'unsplash') return importUnsplash(slug, saved, note, readFileSync(storedFile(id)));

    const view = await preview(id);
    await savePhoto(slug, { source: 'thecatapi', id }, note);
    console.log(`  ${slug}: ${id}${note ? ` (${note})` : ''}`);
    return view;
}

async function importStoredImage(photoId: string, input: Uint8Array): Promise<number> {
    mkdirSync(STORED_DIR, { recursive: true });
    return (await encodeTo(storedFile(photoId), input)).size;
}

function parseUnsplash(fileName: string): UnsplashPhoto {
    const parsed = parseUnsplashFileName(fileName);
    if (!parsed) {
        throw new HttpError(400, `"${fileName}" isn't an Unsplash download name (<photographer>-<id>-unsplash.jpg)`);
    }
    return { source: 'unsplash', ...parsed };
}

async function savedViews(): Promise<PhotoView[]> {
    return Promise.all(
        Object.values(readStored(SAVED_PHOTOS)).map(async (photo) => ({
            ...(photo.source === 'unsplash'
                ? { id: photo.id, by: photo.by, url: storedUrl(photo.id) }
                : ((await lookupImage(photo.id).catch(() => null)) ?? { id: photo.id, url: '' })),
            note: photo.note ?? '',
        })),
    );
}

function saveForLater(photo: CatPhoto, note: string): void {
    if (!note.trim()) throw new HttpError(400, 'Say what the photo could be for');
    writeStored(SAVED_PHOTOS, storePhoto(readStored(SAVED_PHOTOS), photo.id, photo, note));
}

function removeSaved(photoId: string): void {
    const { [photoId]: photo, ...rest } = readStored(SAVED_PHOTOS);
    if (!photo) return;
    writeStored(SAVED_PHOTOS, rest);
    const inUse = Object.values(readStored(PLANNED_PHOTOS)).some(({ id }) => id === photoId);
    if (photo.source === 'unsplash' && !inUse) rmSync(storedFile(photoId), { force: true });
}

async function importUnsplash(slug: string, photo: UnsplashPhoto, note: string, input: Uint8Array): Promise<PhotoView> {
    const conceptId = conceptIdOf.get(slug);
    if (!conceptId && !planned.has(slug)) throw new HttpError(404, `Unknown concept "${slug}"`);
    const size = conceptId
        ? await importCatImage(conceptId, photo.id, input)
        : await importStoredImage(photo.id, input);
    await savePhoto(slug, photo, note);
    console.log(`  ${slug}: Unsplash ${photo.id}, ${Math.round(size / 1024)} KB`);
    return importedView(slug, photo);
}

function importedFile(pathname: string): string | null {
    const plannedId = STORED_URL.exec(pathname)?.[1];
    if (plannedId) return storedFile(plannedId);
    const concept = CONCEPTS.find((c) => pathname === c.imageUrl);
    return concept ? resolve(CAT_IMAGE_DIR, imageFileName(concept.id)) : null;
}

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

async function readUpload(req: IncomingMessage): Promise<Uint8Array> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
        size += chunk.byteLength;
        if (size > MAX_UPLOAD) throw new HttpError(413, 'Photo is over 50 MB');
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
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
            const file = importedFile(url.pathname);
            if (req.method === 'GET' && file) {
                if (!existsSync(file)) throw new HttpError(404, 'Not imported');
                res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' });
                res.end(readFileSync(file));
                return;
            }
            if (!url.pathname.startsWith('/api/')) throw new HttpError(404, 'Not found');
            if (req.headers['x-curate-token'] !== token) throw new HttpError(403, 'Bad token');

            const params = url.searchParams;
            if (req.method === 'GET' && url.pathname === '/api/concepts') {
                send(res, 200, await conceptViews());
            } else if (req.method === 'GET' && url.pathname === '/api/search') {
                send(res, 200, await search(params));
            } else if (req.method === 'GET' && url.pathname === '/api/image') {
                send(res, 200, await preview(params.get('id') ?? ''));
            } else if (req.method === 'POST' && url.pathname === '/api/approve') {
                const body = await readJson(req);
                const view = await approve(str(body.slug), str(body.id), str(body.note));
                removeSaved(str(body.id));
                send(res, 200, view);
            } else if (req.method === 'POST' && url.pathname === '/api/import') {
                const [slug, name, note] = ['slug', 'name', 'note'].map((param) => params.get(param) ?? '');
                const photo = parseUnsplash(name);
                const view = await importUnsplash(slug, photo, note, await readUpload(req));
                removeSaved(photo.id);
                send(res, 200, view);
            } else if (req.method === 'GET' && url.pathname === '/api/saved') {
                send(res, 200, await savedViews());
            } else if (req.method === 'POST' && url.pathname === '/api/saved') {
                const body = await readJson(req);
                const { id } = await preview(str(body.id));
                saveForLater({ source: 'thecatapi', id }, str(body.note));
                send(res, 200, await savedViews());
            } else if (req.method === 'POST' && url.pathname === '/api/saved/import') {
                const photo = parseUnsplash(params.get('name') ?? '');
                await importStoredImage(photo.id, await readUpload(req));
                saveForLater(photo, params.get('note') ?? '');
                send(res, 200, await savedViews());
            } else if (req.method === 'POST' && url.pathname === '/api/saved/remove') {
                removeSaved(str((await readJson(req)).id));
                send(res, 200, await savedViews());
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
