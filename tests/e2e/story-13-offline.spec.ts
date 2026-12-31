import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Page } from '@playwright/test';

import {
    BEGINNER_1_UNITS,
    captureState,
    expect,
    expectHome,
    gotoHome,
    LEVEL_1,
    LEVEL_2,
    searchParams,
    sessionProgress,
    test,
    startLearn,
    startQuiz,
    openUnit,
    unitCardIds,
    introduceCardsNow,
} from './fixtures';

test.use({ serviceWorkers: 'allow' });

const PHOTO_CACHE = 'lingocat-photos';
const SECTION_PHOTOS = unitCardIds(...BEGINNER_1_UNITS)
    .map((id) => `/cats/${id}.jpg`)
    .sort();

const LEARN_LEVEL_1 = '/?view=learn&level=greetings&pair=en-ja';

async function visitOnce(page: Page): Promise<void> {
    await gotoHome(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    await expect.poll(() => storedPhotos(page), { timeout: 20_000 }).toEqual(SECTION_PHOTOS);
}

async function storedPhotos(page: Page): Promise<string[]> {
    return page.evaluate(async (name) => {
        const cache = await caches.open(name);
        return (await cache.keys()).map(({ url }) => new URL(url).pathname).sort();
    }, PHOTO_CACHE);
}

async function expectPhotosLoaded(page: Page): Promise<void> {
    await expect
        .poll(() =>
            page.locator('img').evaluateAll((photos: HTMLImageElement[]) => ({
                some: photos.length > 0,
                broken: photos
                    .filter(
                        (photo) => !photo.complete || photo.naturalWidth === 0 || !/\/cats\//.test(photo.currentSrc),
                    )
                    .map((photo) => photo.src),
            })),
        )
        .toEqual({ some: true, broken: [] });
}

async function cacheNames(page: Page): Promise<string[]> {
    return page.evaluate(async () => (await caches.keys()).filter((name) => /^lingocat-(?!photos$)/.test(name)));
}

async function waitingWorker(page: Page): Promise<string | undefined> {
    return page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state);
}

test('after one visit to Home, the app cold-opens offline with its photos, fonts and saved progress', async ({
    page,
    context,
}) => {
    await visitOnce(page);
    await page.close();
    await context.setOffline(true);

    const failed: string[] = [];
    context.on('requestfailed', (request) => failed.push(request.url()));

    const session = await context.newPage();
    await session.goto(LEARN_LEVEL_1);
    for (let card = 0; card < 8; card++) {
        await expect(sessionProgress(session)).toHaveAttribute('aria-label', `${card} of 8`);
        await expectPhotosLoaded(session);
        if (card === 0) await captureState(session, 'story-13-offline-learn');
        await session.getByRole('button', { name: /^Got it/ }).click();
    }
    await session.getByRole('button', { name: /^Take the Quiz/ }).click();
    await expect(session.getByRole('group', { name: 'Answer options' })).toBeVisible();
    await expectPhotosLoaded(session);
    await captureState(session, 'story-13-offline-quiz');
    await session.getByRole('button', { name: /^Option 1:/ }).click();
    await expect(session.getByText(/Purr-fect!|Not quite!/)).toBeVisible();
    await session.close();

    const home = await context.newPage();
    await gotoHome(home);
    await expect(await openUnit(home, LEVEL_1)).toContainText('8/8 learned');
    expect(
        await home.evaluate(async () => {
            await document.fonts.ready;
            return [...document.fonts].some((font) => font.family.includes('Nunito') && font.status === 'loaded');
        }),
    ).toBe(true);
    await captureState(home, 'story-13-offline-home');

    await home.keyboard.press('Escape');
    await startLearn(home, LEVEL_2);
    await expectPhotosLoaded(home);
    expect(failed).toEqual([]);
});

test('a photo that was never stored shows a placeholder offline, and its card stays answerable', async ({
    page,
    context,
}) => {
    await visitOnce(page);
    await page.evaluate((name) => caches.delete(name), PHOTO_CACHE);
    await (await context.newCDPSession(page)).send('Network.clearBrowserCache');
    await page.close();
    await context.setOffline(true);

    const session = await context.newPage();
    await session.goto(LEARN_LEVEL_1);
    await expect(sessionProgress(session)).toHaveAttribute('aria-label', '0 of 8');
    await expect(session.locator('img')).toHaveCount(0);
    await session.getByRole('button', { name: /^Got it/ }).click();
    await expect(sessionProgress(session)).toHaveAttribute('aria-label', '1 of 8');
});

test('sign-in redirects always go to the network, never to the cached app', async ({ page, context }) => {
    await visitOnce(page);
    expect((await page.goto('/'))?.fromServiceWorker(), 'Home comes from the worker').toBe(true);

    for (const query of ['code=abc', 'error=access_denied&error_code=otp_expired&error_description=Expired']) {
        const response = await page.goto(`/?${query}`);
        expect(response?.status()).toBe(200);
        expect(response?.fromServiceWorker(), query).toBe(false);
        await expectHome(page);
    }

    await context.setOffline(true);
    await expect(page.goto('/?code=abc')).rejects.toThrow('ERR_INTERNET_DISCONNECTED');
    await gotoHome(await context.newPage());
});

interface Deployment {
    origin: string;
    update: () => void;
}

/**
 * Runs the app behind a small proxy that can change `/sw.js`. Playwright can't do this with `route`: the browser's
 * update check for an installed worker never reaches it.
 */
const deploymentTest = test.extend<{ deployment: Deployment }>({
    deployment: async ({}, provide) => {
        const app = test.info().project.use.baseURL;
        let updated = false;
        const server = createServer(async (request, response) => {
            try {
                const answer = await fetch(new URL(request.url ?? '/', app), { redirect: 'manual' });
                const headers = [...answer.headers].filter(
                    ([name]) =>
                        !/^(content-encoding|content-length|transfer-encoding|connection|keep-alive)$/.test(name),
                );
                let body = Buffer.from(await answer.arrayBuffer());
                if (updated && request.url === '/sw.js') {
                    body = Buffer.from(
                        body.toString().replace(/^const SW_VERSION = "[^"]+";/, 'const SW_VERSION = "next";'),
                    );
                }
                response.writeHead(answer.status, Object.fromEntries(headers)).end(body);
            } catch {
                response.writeHead(502).end();
            }
        });
        await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
        const { port } = server.address() as AddressInfo;
        await provide({ origin: `http://localhost:${port}`, update: () => void (updated = true) });
        server.closeAllConnections();
        server.close();
    },
    baseURL: async ({ deployment }, provide) => provide(deployment.origin),
});

deploymentTest(
    'an update waits in the background: an open quiz is never reloaded, and the next launch uses it',
    async ({ page, context, deployment }) => {
        await visitOnce(page);
        await introduceCardsNow(page, unitCardIds('greetings'));
        const [current, ...others] = await cacheNames(page);
        expect(others).toEqual([]);

        await startQuiz(page, LEVEL_1);
        const options = page.getByRole('group', { name: 'Answer options' });
        await expect(options).toBeVisible();
        const question = await options.innerText();
        await page.evaluate(() => document.documentElement.setAttribute('data-same-page', ''));

        deployment.update();
        await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()));
        await expect.poll(() => waitingWorker(page), { timeout: 20_000 }).toBe('installed');
        expect(await cacheNames(page)).toEqual([current, 'lingocat-next']);

        await expect(page.locator('html[data-same-page]')).toBeAttached();
        expect(await options.innerText()).toBe(question);
        await page.getByRole('button', { name: /^Option 1:/ }).click();
        await expect(page.getByText(/Purr-fect!|Not quite!/)).toBeVisible();
        expect(searchParams(page).view).toBe('quiz');
        expect(await waitingWorker(page)).toBe('installed');

        await page.close();
        const next = await context.newPage();
        await gotoHome(next);
        await expect.poll(() => cacheNames(next)).toEqual(['lingocat-next']);
    },
);
