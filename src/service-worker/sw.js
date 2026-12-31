// `skipWaiting` would swap the worker under open tabs, whose files are only in the old version's cache.
const CACHE_PREFIX = 'lingocat-';
const CACHE = `${CACHE_PREFIX}${SW_VERSION}`;
const SHELL = '/';

/** Query parameters Supabase Auth puts on the URL it sends people back to. */
const AUTH_PARAMS = ['code', 'error', 'error_code', 'error_description', 'token_hash', 'access_token'];

/** Assets are found by path (Vercel may add `?dpl=…`), and Next's `Vary` headers don't apply to our own copies. */
const MATCH = { cacheName: CACHE, ignoreSearch: true, ignoreVary: true };

/** A stalled photo must not keep the whole install (and so offline use) from ever finishing. */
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

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    if (request.mode === 'navigate') {
        const isAuthRedirect = AUTH_PARAMS.some((param) => url.searchParams.has(param));
        if (url.pathname === SHELL && !isAuthRedirect) event.respondWith(respondWithShell(request));
    } else if (isStaticAsset(url.pathname) || isCatPhoto(url.pathname)) {
        event.respondWith(respondCacheFirst(event));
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

    const cache = await caches.open(CACHE);
    await Promise.all([...files].map(([url, response]) => cache.put(url, response)));
    await cache.put(SHELL, shell);

    await Promise.allSettled(
        photos.map(async (url) => {
            // Photo names are stable and cached for a week, so ask the server whether the photo has changed.
            const photo = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
            if (isStorable(photo)) await cache.put(url, photo);
            // An unread body holds its connection, and a few missing photos would stall the rest.
            else await photo.body?.cancel();
        }),
    );
}

async function activate() {
    // While a still newer version is installing, its cache is in the list too; leave the cleanup to that one.
    if (!self.registration.installing) {
        const names = await caches.keys();
        const old = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE);
        await Promise.all(old.map((name) => caches.delete(name)));
    }
    await self.clients.claim();
}

async function respondWithShell(request) {
    return (await findCached(SHELL)) ?? fetch(request);
}

async function respondCacheFirst(event) {
    const { request } = event;
    const cached = await findCached(request.url);
    if (cached) return cached;
    const response = await fetch(request);
    if (isStorable(response)) {
        const copy = response.clone();
        event.waitUntil(
            caches
                .open(CACHE)
                .then((cache) => cache.put(request.url, copy))
                .catch(() => undefined),
        );
    }
    return response;
}

async function findCached(url) {
    try {
        return await caches.match(url, MATCH);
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
