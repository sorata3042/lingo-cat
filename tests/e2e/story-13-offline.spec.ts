import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Page } from '@playwright/test';

import {
    captureState,
    expect,
    expectHome,
    gotoHome,
    LEVEL_1,
    LEVEL_2,
    levelCard,
    searchParams,
    sessionProgress,
    test,
} from './fixtures';

// The only spec with a real service worker: playwright.config.ts blocks it everywhere else.
test.use({ serviceWorkers: 'allow' });

const LEARN_LEVEL_1 = '/?view=learn&level=greetings&pair=en-ja';

/** Open Home once and wait until the worker has installed (everything is stored) and taken over the page. */
async function visitOnce(page: Page): Promise<void> {
    await gotoHome(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
}

/** Every photo on screen has decoded and is the committed one, not the TheCatAPI fallback. */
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

/** Names of LingoCat's caches, one per installed version. */
async function cacheNames(page: Page): Promise<string[]> {
    return page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith('lingocat-')));
}

/** State of the new version that waits for its turn, if there is one. */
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

    // A bookmark or reloaded tab opens straight into a session.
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

    // Tapping the app's icon the next day: still offline, and nothing learned offline is lost.
    const home = await context.newPage();
    await gotoHome(home);
    await expect(levelCard(home, LEVEL_1)).toContainText('8/8 learned');
    expect(
        await home.evaluate(async () => {
            await document.fonts.ready;
            return [...document.fonts].some((font) => font.family.includes('Nunito') && font.status === 'loaded');
        }),
    ).toBe(true);
    await captureState(home, 'story-13-offline-home');

    // A level that was never opened online has its photos too.
    await levelCard(home, LEVEL_2).getByRole('button', { name: 'Learn (8)' }).click();
    await expectPhotosLoaded(home);
    expect(failed).toEqual([]);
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

    // Visiting one hasn't changed what `/` opens offline, and offline it fails instead of showing a cached page.
    await context.setOffline(true);
    await expect(page.goto('/?code=abc')).rejects.toThrow('ERR_INTERNET_DISCONNECTED');
    await gotoHome(await context.newPage());
});

interface Deployment {
    origin: string;
    /** From now on `/sw.js` has another version, like after a deployment. */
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
        const [current, ...others] = await cacheNames(page);
        expect(others).toEqual([]);

        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        const options = page.getByRole('group', { name: 'Answer options' });
        await expect(options).toBeVisible();
        const question = await options.innerText();
        await page.evaluate(() => document.documentElement.setAttribute('data-same-page', ''));

        deployment.update();
        await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()));
        await expect.poll(() => waitingWorker(page)).toBe('installed');
        expect(await cacheNames(page)).toEqual([current, 'lingocat-next']);

        // Same document, same question, still answerable, still served by the old version.
        await expect(page.locator('html[data-same-page]')).toBeAttached();
        expect(await options.innerText()).toBe(question);
        await page.getByRole('button', { name: /^Option 1:/ }).click();
        await expect(page.getByText(/Purr-fect!|Not quite!/)).toBeVisible();
        expect(searchParams(page).view).toBe('quiz');
        expect(await waitingWorker(page)).toBe('installed');

        // Once every tab is closed, the next launch runs the new version and the old copy is gone.
        await page.close();
        const next = await context.newPage();
        await gotoHome(next);
        await expect.poll(() => cacheNames(next)).toEqual(['lingocat-next']);
    },
);
