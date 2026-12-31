import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://lingocat.test';
const SOURCE = readFileSync(fileURLToPath(new URL('./sw.js', import.meta.url)), 'utf8');

const CSS = '/_next/static/chunks/app.css';
const JS = '/_next/static/chunks/main.js';
const LAZY_JS = '/_next/static/chunks/0z-85~ex.js';
const FONT = '/_next/static/media/nunito-s.p.woff2';
const HELLO = '/cats/hello-cat-01.jpg';
const YES = '/cats/yes-cat-01.jpg';
const PHOTOS = 'lingocat-photos';

const page = (query = '') => `<!DOCTYPE html><html><head>
<link rel="stylesheet" href="${CSS}${query}" data-precedence="next"/><script src="${JS}${query}" async=""></script>
</head><body><script>self.__next_f.push([1,"1b:\\"${LAZY_JS}${query}\\"\\n\\"imageUrl\\":\\"${HELLO}\\",\\"imageUrl\\":\\"/cats/yes-"])</script><script>self.__next_f.push([1,"cat-01.jpg\\",\\"url\\":\\"https://cdn2.thecatapi.com/images/abc.jpg\\""])</script></body></html>`;

const absolute = (url: string): string => new URL(url, ORIGIN).href;

interface FakeResponse {
    status?: number;
    type?: string;
    redirected?: boolean;
    etag?: string;
}

function respond(
    body: string | null,
    { status = 200, type = 'text/plain', redirected = false, etag }: FakeResponse = {},
): Response {
    const headers = { 'content-type': type, vary: 'rsc', ...(etag ? { etag } : {}) };
    const response = new Response(body, { status, headers });
    if (redirected) Object.defineProperty(response, 'redirected', { value: true });
    return response;
}

class FakeCaches {
    readonly stores = new Map<string, Map<string, Response>>();

    async open(name: string) {
        const store = this.stores.get(name) ?? new Map<string, Response>();
        this.stores.set(name, store);
        return {
            put: async (url: string, response: Response): Promise<void> => void store.set(absolute(url), response),
            keys: async () => [...store.keys()].map((url) => ({ url })),
            delete: async ({ url }: { url: string }): Promise<boolean> => store.delete(url),
        };
    }

    async match(url: string, options: { cacheName: string; ignoreSearch?: boolean; ignoreVary?: boolean }) {
        if (!options.ignoreVary) return undefined;
        const key = (value: string): string => (options.ignoreSearch ? absolute(value).split('?')[0] : absolute(value));
        const entry = [...(this.stores.get(options.cacheName) ?? [])].find(([stored]) => key(stored) === key(url));
        return entry?.[1].clone();
    }

    keys = async (): Promise<string[]> => [...this.stores.keys()];
    has = async (name: string): Promise<boolean> => this.stores.has(name);
    delete = async (name: string): Promise<boolean> => this.stores.delete(name);

    paths = (name: string): string[] =>
        [...(this.stores.get(name)?.keys() ?? [])].map((url) => url.slice(ORIGIN.length)).sort();
}

interface RequestLike {
    url: string;
    method: string;
    mode: string;
}

type Handler = (event: Record<string, unknown>) => void;

function createBrowser() {
    const storage = new FakeCaches();
    const server = new Map<string, (init?: RequestInit) => Response>();
    let online = true;

    const fetchMock = vi.fn(async (input: string | RequestLike, init?: RequestInit): Promise<Response> => {
        if (!online) throw new TypeError('Failed to fetch');
        const url = new URL(typeof input === 'string' ? input : input.url, ORIGIN);
        const answer = server.get(url.pathname + url.search) ?? server.get(url.pathname);
        return answer ? answer(init) : respond('not found', { status: 404 });
    });

    function deploy({ html = page(), photos = [HELLO, YES], label = 'v1' } = {}): void {
        server.clear();
        server.set('/', () => respond(html, { type: 'text/html; charset=utf-8' }));
        server.set(CSS, () =>
            respond(
                `@font-face{src:url(../media/nunito-s.p.woff2)format("woff2")}a{background:url("data:image/png;base64,AA")}`,
                { type: 'text/css' },
            ),
        );
        for (const path of [JS, LAZY_JS, FONT]) server.set(path, () => respond(`${label} ${path}`));
        for (const path of photos) {
            const etag = `"${label}"`;
            server.set(path, (init) =>
                new Headers(init?.headers).get('if-none-match') === etag
                    ? respond(null, { status: 304 })
                    : respond(`${label} ${path}`, { etag }),
            );
        }
    }

    function startWorker(version: string) {
        const handlers = new Map<string, Handler>();
        const self = {
            location: new URL('/sw.js', ORIGIN),
            registration: { installing: null as object | null },
            clients: { claim: vi.fn(async () => undefined), matchAll: vi.fn(), openWindow: vi.fn() },
            skipWaiting: vi.fn(async () => undefined),
            addEventListener: (type: string, handler: Handler) => void handlers.set(type, handler),
        };
        new Function('self', 'caches', 'fetch', `const SW_VERSION = ${JSON.stringify(version)};\n${SOURCE}`)(
            self,
            storage,
            fetchMock,
        );

        async function dispatch(type: string, event: Record<string, unknown> = {}): Promise<void> {
            const pending: Promise<unknown>[] = [];
            handlers.get(type)?.({ ...event, waitUntil: (promise: Promise<unknown>) => void pending.push(promise) });
            await Promise.all(pending);
        }

        async function request(url: string, init: Partial<RequestLike> = {}): Promise<Response | null> {
            let answer: Promise<Response> | null = null;
            const pending: Promise<unknown>[] = [];
            handlers.get('fetch')?.({
                request: { url: absolute(url), method: 'GET', mode: 'no-cors', ...init },
                respondWith: (response: Promise<Response>) => void (answer = response),
                waitUntil: (promise: Promise<unknown>) => void pending.push(promise),
            });
            const response = await (answer as Promise<Response> | null);
            await Promise.all(pending);
            return response;
        }

        return {
            self,
            install: () => dispatch('install'),
            activate: () => dispatch('activate'),
            message: (data: unknown) => dispatch('message', { data }),
            keepPhotos: (...urls: string[]) => dispatch('message', { data: { type: 'keep-photos', urls } }),
            request,
            navigate: (url: string) => request(url, { mode: 'navigate' }),
        };
    }

    return {
        storage,
        server,
        fetchMock,
        deploy,
        startWorker,
        goOffline: () => void (online = false),
        requests: () =>
            fetchMock.mock.calls.map(([input, init]) => {
                const url = new URL(typeof input === 'string' ? input : input.url, ORIGIN);
                return [url.pathname + url.search, init] as const;
            }),
    };
}

let browser: ReturnType<typeof createBrowser>;

beforeEach(() => {
    browser = createBrowser();
    browser.deploy();
});

describe('install', () => {
    it('stores a fresh shell, its JS, CSS and fonts in a cache named after the version, and no photos', async () => {
        await browser.startWorker('v1').install();
        expect(await browser.storage.keys()).toEqual(['lingocat-v1']);
        expect(browser.storage.paths('lingocat-v1')).toEqual(['/', CSS, JS, LAZY_JS, FONT].sort());
        expect(new Map(browser.requests()).get('/')).toMatchObject({ cache: 'reload' });
    });

    it('keeps a deployment query when fetching, and finds the file with or without it', async () => {
        browser.deploy({ html: page('?dpl=dpl_1') });
        const worker = browser.startWorker('v1');
        await worker.install();
        await worker.keepPhotos(HELLO);
        expect(browser.requests().map(([path]) => path)).toContain(`${JS}?dpl=dpl_1`);
        browser.goOffline();
        expect(await (await worker.request(JS))?.text()).toBe(`v1 ${JS}`);
        expect(await (await worker.request(`${HELLO}?dpl=dpl_1`))?.text()).toBe(`v1 ${HELLO}`);
    });

    it.each([JS, LAZY_JS, CSS, FONT])('fails and stores nothing when %s is missing', async (path) => {
        browser.server.delete(path);
        await expect(browser.startWorker('v1').install()).rejects.toThrow(path);
        expect(await browser.storage.keys()).toEqual([]);
    });

    it('gives up the photos when the browser has no room for the app', async () => {
        await browser.startWorker('v1').keepPhotos(HELLO);
        const open = browser.storage.open.bind(browser.storage);
        vi.spyOn(browser.storage, 'open').mockImplementation(async (name) => {
            const cache = await open(name);
            if (await browser.storage.has(PHOTOS)) {
                cache.put = async () => {
                    throw new DOMException('No room', 'QuotaExceededError');
                };
            }
            return cache;
        });
        await browser.startWorker('v2').install();
        expect(await browser.storage.keys()).toEqual(['lingocat-v2']);
        expect(browser.storage.paths('lingocat-v2')).toContain('/');
    });

    it.each([
        ['redirected', () => respond(page(), { type: 'text/html', redirected: true })],
        ['an error', () => respond(page(), { type: 'text/html', status: 500 })],
        ['not HTML', () => respond(page(), { type: 'application/json' })],
        ['a page without any assets', () => respond('<html>Sign in to the Wi-Fi</html>', { type: 'text/html' })],
    ])('refuses a shell that is %s', async (_name, answer) => {
        browser.server.set('/', answer);
        await expect(browser.startWorker('v1').install()).rejects.toThrow();
        expect(await browser.storage.keys()).toEqual([]);
    });
});

describe('photos', () => {
    let worker: ReturnType<typeof browser.startWorker>;

    beforeEach(async () => {
        worker = browser.startWorker('v1');
        await worker.install();
        await worker.activate();
    });

    it('stores the photos the page asks for, and nothing else', async () => {
        await worker.keepPhotos(HELLO, '/cats/sources.json', 'https://cdn2.thecatapi.com/images/abc.jpg');
        expect(browser.storage.paths(PHOTOS)).toEqual([HELLO]);
        browser.goOffline();
        expect(await (await worker.request(HELLO))?.text()).toBe(`v1 ${HELLO}`);
    });

    it('downloads a stored photo only once', async () => {
        await worker.keepPhotos(HELLO);
        browser.fetchMock.mockClear();
        await worker.keepPhotos(HELLO, YES);
        expect(browser.requests().map(([path]) => path)).toEqual([YES]);
    });

    it('stores the other photos when one is missing', async () => {
        browser.server.delete(HELLO);
        await worker.keepPhotos(HELLO, YES);
        expect(browser.storage.paths(PHOTOS)).toEqual([YES]);
    });

    it('ignores other messages', async () => {
        browser.fetchMock.mockClear();
        await worker.message({ type: 'something-else', urls: [HELLO] });
        await worker.message(undefined);
        expect(browser.fetchMock).not.toHaveBeenCalled();
    });

    it('a new version keeps unchanged photos and only downloads changed ones', async () => {
        await worker.keepPhotos(HELLO, YES);
        browser.deploy({ html: `${page()}<!-- v2 -->` });
        browser.server.set(YES, () => respond('new yes'));
        browser.fetchMock.mockClear();
        const v2 = browser.startWorker('v2');
        await v2.install();
        await v2.activate();

        expect(new Map(browser.requests()).get(HELLO)?.headers).toEqual({ 'If-None-Match': '"v1"' });
        expect(await (await v2.request(HELLO))?.text()).toBe(`v1 ${HELLO}`);
        expect(await (await v2.request(YES))?.text()).toBe('new yes');
    });

    it('a new version leaves photos that were never stored alone', async () => {
        await worker.keepPhotos(HELLO);
        browser.fetchMock.mockClear();
        await browser.startWorker('v2').install();
        expect(browser.requests().map(([path]) => path)).not.toContain(YES);
        expect(browser.storage.paths(PHOTOS)).toEqual([HELLO]);
    });

    it('deletes photos the app no longer uses once the new version takes over', async () => {
        await worker.keepPhotos(HELLO, YES);
        browser.deploy({ html: page().replace(HELLO, '/cats/bye-cat-01.jpg') });
        const v2 = browser.startWorker('v2');
        await v2.install();
        expect(browser.storage.paths(PHOTOS)).toEqual([HELLO, YES]);
        await v2.activate();
        expect(browser.storage.paths(PHOTOS)).toEqual([YES]);
    });
});

describe('update', () => {
    it('waits without touching open tabs, which keep the files they were opened with', async () => {
        const v1 = browser.startWorker('v1');
        await v1.install();
        await v1.activate();
        await v1.keepPhotos(HELLO);

        browser.deploy({ html: `${page()}<!-- v2 -->`, label: 'v2' });
        const v2 = browser.startWorker('v2');
        await v2.install();

        expect(v2.self.skipWaiting).not.toHaveBeenCalled();
        expect(v2.self.clients.claim).not.toHaveBeenCalled();
        expect(await browser.storage.keys()).toEqual(['lingocat-v1', PHOTOS, 'lingocat-v2']);
        expect(await (await v1.navigate('/'))?.text()).toBe(page());
        expect(await (await v1.request(JS))?.text()).toBe(`v1 ${JS}`);

        await v2.activate();
        expect(await browser.storage.keys()).toEqual([PHOTOS, 'lingocat-v2']);
        expect(await (await v2.navigate('/'))?.text()).toContain('v2');
        expect(await (await v2.request(HELLO))?.text()).toBe(`v2 ${HELLO}`);
    });

    it("never reloads, skips waiting or opens windows (the file doesn't contain such calls)", () => {
        expect(SOURCE).not.toMatch(/skipWaiting\(|\.navigate\(|\.reload\(|openWindow\(|postMessage\(/);
    });

    it("activating deletes only LingoCat's older caches and takes over the open page", async () => {
        await browser.storage.open('someone-elses');
        await browser.storage.open('lingocat-v0');
        const worker = browser.startWorker('v1');
        await worker.install();
        await worker.activate();
        expect(await browser.storage.keys()).toEqual(['someone-elses', 'lingocat-v1']);
        expect(worker.self.clients.claim).toHaveBeenCalledOnce();
    });

    it('leaves the cache of a newer version that is still installing alone', async () => {
        const v2 = browser.startWorker('v2');
        await v2.install();
        await browser.storage.open('lingocat-v3');
        v2.self.registration.installing = {};
        await v2.activate();
        expect(await browser.storage.keys()).toContain('lingocat-v3');
    });

    it('a failed update leaves the working version alone', async () => {
        const v1 = browser.startWorker('v1');
        await v1.install();
        browser.server.delete(JS);
        await expect(browser.startWorker('v2').install()).rejects.toThrow();
        browser.goOffline();
        expect(await (await v1.navigate('/'))?.text()).toBe(page());
    });
});

describe('fetch', () => {
    let worker: ReturnType<typeof browser.startWorker>;

    beforeEach(async () => {
        worker = browser.startWorker('v1');
        await worker.install();
        await worker.activate();
        await worker.keepPhotos(HELLO);
        browser.fetchMock.mockClear();
    });

    it.each(['/', '/?view=learn&level=greetings&pair=en-ja', '/?view=review&pair=en-ja'])(
        'opens %s from the cache, offline too',
        async (url) => {
            browser.goOffline();
            expect(await (await worker.navigate(url))?.text()).toBe(page());
            expect(browser.fetchMock).not.toHaveBeenCalled();
        },
    );

    it('opens `/` from the network when the cache is gone, without storing it', async () => {
        await browser.storage.delete('lingocat-v1');
        expect(await (await worker.navigate('/'))?.text()).toBe(page());
        expect(await browser.storage.keys()).toEqual([PHOTOS]);
    });

    it('opens `/` from the network when storage is unreadable', async () => {
        vi.spyOn(browser.storage, 'match').mockRejectedValue(new Error('storage is broken'));
        expect(await (await worker.navigate('/'))?.text()).toBe(page());
    });

    it.each(['code', 'error', 'error_code', 'error_description', 'token_hash', 'access_token'])(
        'never answers a sign-in redirect with `%s`',
        async (param) => {
            expect(await worker.navigate(`/?${param}=abc`)).toBeNull();
            expect(await worker.navigate(`/?view=review&pair=en-ja&${param}=`)).toBeNull();
        },
    );

    it.each([JS, FONT, HELLO])('answers %s from the cache', async (url) => {
        browser.goOffline();
        expect(await (await worker.request(url))?.text()).toBe(`v1 ${url}`);
    });

    it('stores an uncached photo once it has loaded', async () => {
        const url = '/cats/new-cat-01.jpg';
        browser.server.set(url, () => respond('new cat'));
        expect(await (await worker.request(url))?.text()).toBe('new cat');
        browser.goOffline();
        expect(await (await worker.request(url))?.text()).toBe('new cat');
    });

    it.each([
        ['a 404', { status: 404 }],
        ['partial content', { status: 206 }],
        ['a redirect', { redirected: true }],
    ])('passes on %s without storing it', async (_name, options) => {
        const url = '/_next/static/chunks/other.js';
        browser.server.set(url, () => respond('nope', options));
        expect(await (await worker.request(url))?.text()).toBe('nope');
        expect(browser.storage.paths('lingocat-v1')).not.toContain(url);
    });

    it('still delivers a file when storing it fails', async () => {
        browser.server.set('/cats/new-cat-01.jpg', () => respond('new cat'));
        vi.spyOn(browser.storage, 'open').mockRejectedValue(new Error('quota exceeded'));
        expect(await (await worker.request('/cats/new-cat-01.jpg'))?.text()).toBe('new cat');
    });

    it.each([
        ['Supabase', 'https://project.supabase.co/rest/v1/progress', {}],
        ['TheCatAPI photos', 'https://cdn2.thecatapi.com/images/abc.jpg', {}],
        ['a path like ours on another origin', `https://project.supabase.co${HELLO}`, {}],
        ['React Server Component requests', '/?_rsc=abc', { mode: 'cors' }],
        ['the worker itself', '/sw.js', { mode: 'same-origin' }],
        ['the manifest', '/manifest.webmanifest', { mode: 'cors' }],
        ['other pages', '/no-such-page', { mode: 'navigate' }],
        ['other files in /cats/', '/cats/sources.json', { mode: 'cors' }],
        ['writes', '/', { method: 'POST', mode: 'navigate' }],
    ])('leaves %s to the browser', async (_name, url, init) => {
        expect(await worker.request(url, init)).toBeNull();
        expect(browser.fetchMock).not.toHaveBeenCalled();
    });
});

describe('/sw.js route', () => {
    beforeEach(() => void vi.resetModules());
    afterEach(() => void vi.unstubAllEnvs());

    async function getWorker(): Promise<Response> {
        const { GET } = await import('@/app/sw.js/route');
        return GET();
    }

    it("serves this file after the build's version, as JavaScript that is always revalidated", async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('SW_VERSION', 'dpl_123');
        const response = await getWorker();
        expect(response.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
        expect(response.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
        expect(await response.text()).toBe(`const SW_VERSION = "dpl_123";\n${SOURCE}`);
    });

    it('fails the build rather than serving a worker that can never update', async () => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('SW_VERSION', '');
        await expect(getWorker()).rejects.toThrow('SW_VERSION');
    });

    it('outside production, replaces a leftover worker with one that removes itself and its caches', async () => {
        vi.stubEnv('NODE_ENV', 'development');
        const source = await (await getWorker()).text();
        await browser.storage.open('lingocat-v1');
        await browser.storage.open('someone-elses');
        const handlers = new Map<string, Handler>();
        const self = {
            registration: { unregister: vi.fn(async () => true) },
            skipWaiting: vi.fn(),
            addEventListener: (type: string, handler: Handler) => void handlers.set(type, handler),
        };
        new Function('self', 'caches', source)(self, browser.storage);

        handlers.get('install')?.({});
        let done: Promise<unknown> | undefined;
        handlers.get('activate')?.({ waitUntil: (promise: Promise<unknown>) => void (done = promise) });
        await done;

        expect([...handlers.keys()]).toEqual(['install', 'activate']);
        expect(self.skipWaiting).toHaveBeenCalledOnce();
        expect(self.registration.unregister).toHaveBeenCalledOnce();
        expect(await browser.storage.keys()).toEqual(['someone-elses']);
    });
});
