// `skipWaiting` would swap the worker under open tabs, whose files are only in the old version's cache.
const CACHE_PREFIX = 'lingocat-';
const CACHE = `${CACHE_PREFIX}${SW_VERSION}`;
/** Shared by all versions, so an update keeps the photos it already has. */
const PHOTOS = `${CACHE_PREFIX}photos`;
const SHELL = '/';

/** Query parameters Supabase Auth puts on the URL it sends people back to. */
const AUTH_PARAMS = ['code', 'error', 'error_code', 'error_description', 'token_hash', 'access_token'];

/** Files are found by path (Vercel may add `?dpl=…`), and Next's `Vary` headers don't apply to our own copies. */
const MATCH = { ignoreSearch: true, ignoreVary: true };

/** A stalled photo must not keep an install (and so the update) from ever finishing. */
const PHOTO_TIMEOUT_MS = 120_000;

self.addEventListener('install', (event) => {
    event.waitUntil(
        install().catch(async (error) => {
            await caches.delete(CACHE);
            throw error;
        }),
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(activate());
});

self.addEventListener('message', (event) => {
    if (event.data?.type === 'keep-photos') event.waitUntil(keepPhotos(event.data.urls));
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    if (request.mode === 'navigate') {
        const isAuthRedirect = AUTH_PARAMS.some((param) => url.searchParams.has(param));
        if (url.pathname === SHELL && !isAuthRedirect) event.respondWith(respondWithShell(request));
    } else if (isStaticAsset(url.pathname)) {
        event.respondWith(respondCacheFirst(event, CACHE));
    } else if (isCatPhoto(url.pathname)) {
        event.respondWith(respondCacheFirst(event, PHOTOS));
    }
});

async function install() {
    const shell = await fetch(SHELL, { cache: 'reload' });
    if (!shell.ok || shell.redirected || !shell.headers.get('content-type')?.includes('text/html')) {
        throw new Error(`Unusable app shell (status ${shell.status})`);
    }
    const { assets, photos } = findAssets(await shell.clone().text());
    if (assets.length === 0) throw new Error('No scripts or styles found in the app shell');

    // All or nothing: fetch everything the shell needs before storing any of it.
    const files = new Map(await Promise.all(assets.map(fetchAsset)));
    const stylesheets = [...files].filter(([url]) => new URL(url).pathname.endsWith('.css'));
    const fonts = await Promise.all(
        stylesheets.map(async ([url, css]) => findCssAssets(await css.clone().text(), url)),
    );
    const known = new Set(assets.map((url) => new URL(url).pathname));
    const missing = byPath(fonts.flat()).filter((url) => !known.has(new URL(url).pathname));
    for (const [url, response] of await Promise.all(missing.map(fetchAsset))) files.set(url, response);

    files.set(SHELL, shell);
    try {
        await storeShell(files);
    } catch (error) {
        if (error?.name !== 'QuotaExceededError') throw error;
        // The app matters more than its photos, which are stored again when their section is opened.
        await caches.delete(PHOTOS);
        await storeShell(files);
    }

    await Promise.allSettled(photos.map(refreshPhoto));
}

async function storeShell(files) {
    const cache = await caches.open(CACHE);
    await Promise.all([...files].map(([url, response]) => cache.put(url, response.clone())));
}

/** Photo names are stable, so ask the server whether a stored photo has changed. */
async function refreshPhoto(url) {
    const stored = await findCached(PHOTOS, url);
    if (!stored) return;
    const etag = stored.headers.get('etag');
    await fetchPhoto(url, { cache: 'no-store', headers: etag ? { 'If-None-Match': etag } : {} });
}

async function keepPhotos(urls) {
    const photos = urls.filter((url) => isCatPhoto(new URL(url, self.location.origin).pathname));
    await Promise.allSettled(
        photos.map(async (url) => {
            if (!(await findCached(PHOTOS, url))) await fetchPhoto(url, { cache: 'no-cache', priority: 'low' });
        }),
    );
}

async function fetchPhoto(url, init) {
    const photo = await fetch(url, { ...init, signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
    if (isStorable(photo)) await (await caches.open(PHOTOS)).put(url, photo);
    // An unread body holds its connection, and a few missing photos would stall the rest.
    else await photo.body?.cancel();
}

async function activate() {
    // While a still newer version is installing, its cache is in the list too; leave the cleanup to that one.
    if (!self.registration.installing) {
        const names = await caches.keys();
        const old = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE && name !== PHOTOS);
        await Promise.all(old.map((name) => caches.delete(name)));
        await deleteUnusedPhotos();
    }
    await self.clients.claim();
}

async function deleteUnusedPhotos() {
    const shell = await findCached(CACHE, SHELL);
    if (!shell || !(await caches.has(PHOTOS))) return;
    const used = new Set(findAssets(await shell.text()).photos.map((url) => new URL(url).pathname));
    const cache = await caches.open(PHOTOS);
    const unused = (await cache.keys()).filter(({ url }) => !used.has(new URL(url).pathname));
    await Promise.all(unused.map((request) => cache.delete(request)));
}

async function respondWithShell(request) {
    return (await findCached(CACHE, SHELL)) ?? fetch(request);
}

async function respondCacheFirst(event, cacheName) {
    const { request } = event;
    const cached = await findCached(cacheName, request.url);
    if (cached) return cached;
    const response = await fetch(request);
    if (isStorable(response)) {
        const copy = response.clone();
        event.waitUntil(
            caches
                .open(cacheName)
                .then((cache) => cache.put(request.url, copy))
                .catch(() => undefined),
        );
    }
    return response;
}

async function findCached(cacheName, url) {
    try {
        return await caches.match(url, { ...MATCH, cacheName });
    } catch {
        return undefined;
    }
}

async function fetchAsset(url) {
    const response = await fetch(url);
    if (!isStorable(response)) throw new Error(`Failed to fetch ${url} (status ${response.status})`);
    return [url, response];
}

function isStorable(response) {
    return response.status === 200 && !response.redirected;
}

function isStaticAsset(pathname) {
    return pathname.startsWith('/_next/static/');
}

function isCatPhoto(pathname) {
    return /^\/cats\/[^/]+\.jpg$/.test(pathname);
}

function findAssets(html) {
    // Next may split its inline data anywhere, even inside a URL.
    const text = html.replace(/"\]\)<\/script><script>self\.__next_f\.push\(\[1,"/g, '');
    const urls = text.match(/\/(?:_next\/static|cats)\/[^"'\\\s<>()&]+/g) ?? [];
    const found = byPath(urls.map((url) => new URL(url, self.location.origin).href));
    return {
        assets: found.filter((url) => {
            const { pathname } = new URL(url);
            return isStaticAsset(pathname) && /\.(?:js|css|woff2?|png|jpe?g|svg|webp|avif|gif|ico)$/.test(pathname);
        }),
        photos: found.filter((url) => isCatPhoto(new URL(url).pathname)),
    };
}

function findCssAssets(css, cssUrl) {
    return [...css.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g)]
        .map(([, url]) => new URL(url, cssUrl))
        .filter((url) => url.origin === self.location.origin && isStaticAsset(url.pathname))
        .map((url) => url.href);
}

function byPath(urls) {
    const found = new Map();
    for (const url of urls) {
        const { pathname, search } = new URL(url);
        if (search || !found.has(pathname)) found.set(pathname, url);
    }
    return [...found.values()];
}
