/* global SW_VERSION */
/**
 * LingoCat's service worker: after one visit the whole app opens and runs offline. Plain dependency-free JS,
 * served at /sw.js by src/app/sw.js/route.ts, which puts `const SW_VERSION = "…";` (different in every build)
 * in front of it. Tested in sw.test.ts and tests/e2e/story-13-offline.spec.ts.
 *
 * - Each version installs a complete copy of the app (`/`, its JS, CSS, fonts and cat photos) into its own cache, so
 *   the cached page always finds exactly the files it was built with.
 * - A new version never interrupts anyone: it waits until every LingoCat tab is closed. Don't add `skipWaiting` or a
 *   reload here.
 * - Sign-in redirects and other origins (Supabase, TheCatAPI) always go to the network, untouched.
 */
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
            throw error; // The browser drops this worker and retries on a later visit.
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

    // Best effort: a missing photo falls back to the app's placeholder and is stored once it has loaded.
    await Promise.allSettled(
        photos.map(async (url) => {
            // Photo names are stable and cached for a week, so ask the server whether the photo has changed.
            const photo = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
            if (isStorable(photo)) await cache.put(url, photo);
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
    // Photos work offline from the first visit, without a reload.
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
                .catch(() => undefined), // e.g. storage is full: the page still gets its file
        );
    }
    return response;
}

/** Unreadable storage counts as "not cached", so the request still goes to the network. */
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

/** Complete, direct answers only: no errors, no partial content, nothing that came from a redirect. */
function isStorable(response) {
    return response.status === 200 && !response.redirected;
}

function isStaticAsset(pathname) {
    return pathname.startsWith('/_next/static/');
}

function isCatPhoto(pathname) {
    return /^\/cats\/[^/]+\.jpg$/.test(pathname);
}

/** URLs of the files the page uses, from its tags and from the (escaped) React data in its inline scripts. */
function findAssets(html) {
    // Next may split that data anywhere, even inside a URL, so join the pieces first.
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

/** Same-origin files a stylesheet refers to (fonts), relative to the stylesheet. */
function findCssAssets(css, cssUrl) {
    return [...css.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g)]
        .map(([, url]) => new URL(url, cssUrl))
        .filter((url) => url.origin === self.location.origin && isStaticAsset(url.pathname))
        .map((url) => url.href);
}

/** One URL per path, keeping a query string (Vercel's `?dpl=…`) if any of them has one. */
function byPath(urls) {
    const found = new Map();
    for (const url of urls) {
        const { pathname, search } = new URL(url);
        if (search || !found.has(pathname)) found.set(pathname, url);
    }
    return [...found.values()];
}
