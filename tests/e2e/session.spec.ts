import type { Locator, Page, Response } from '@playwright/test';

import {
    expect,
    expectHome,
    finishQuiz,
    gotoHome,
    learnLevel,
    LEVEL_1,
    LEVEL_2,
    LEVEL_3,
    levelCard,
    openLaterLevels,
    quizSummary,
    searchParams,
    sessionProgress,
    test,
} from './fixtures';

const LEARN_LEVEL_1 = { view: 'learn', level: 'greetings', pair: 'en-ja' };
const QUIZ_LEVEL_1 = { view: 'quiz', level: 'greetings', pair: 'en-ja' };

test.describe('learn → quiz flow', () => {
    test('steps through a level, takes the quiz and reaches the summary', async ({ page }) => {
        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();

        await expect(page.getByText('Learn · Cat Greetings & Basics')).toBeVisible();
        expect(searchParams(page)).toEqual(LEARN_LEVEL_1);

        for (let card = 0; card < 8; card++) {
            await expect(sessionProgress(page)).toHaveAttribute('aria-label', `${card} of 8`);
            await page.getByRole('button', { name: /^Got it/ }).click();
        }
        await expect(page.getByRole('heading', { name: 'Level 1 learned!' })).toBeVisible();

        await page.getByRole('button', { name: /^Take the Quiz/ }).click();
        await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();
        expect(searchParams(page)).toEqual(QUIZ_LEVEL_1);

        await finishQuiz(page);
        await page.getByRole('button', { name: 'Back to path' }).click();
        await expectHome(page);
        await expect(levelCard(page, LEVEL_1)).toContainText('8/8 learned');
    });

    test('keyboard: arrows step cards, 1–4 answers, Enter advances, Esc exits', async ({ page }) => {
        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();

        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '2 of 8');
        await page.keyboard.press('ArrowLeft');
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '1 of 8');
        await page.keyboard.press('Escape');
        await expectHome(page);

        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '0 of 8');
        await page.keyboard.press('1');
        await expect(page.getByText(/Purr-fect!|Not quite!/)).toBeVisible();
        // "Got it" is auto-focused; Enter must advance exactly one question, not two.
        await page.keyboard.press('Enter');
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', /^1 of (8|9)$/);
        await page.keyboard.press('Escape');
        await expectHome(page);
    });
});

test.describe('review rounds', () => {
    const REVIEW = { view: 'review', pair: 'en-ja' };

    test('a backlog of 24 due cards is reviewed 10 at a time, each round replacing the last', async ({ page }) => {
        test.slow(); // Learns all 24 cards first.
        await gotoHome(page);
        for (const level of [LEVEL_1, LEVEL_2, LEVEL_3]) await learnLevel(page, level);

        await page.getByRole('button', { name: 'Review next 10 (24 due)' }).click();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '0 of 10');
        expect(searchParams(page)).toEqual(REVIEW);

        // Misses add ungraded retries to the progress total, so count first tries on the summary.
        await finishQuiz(page);
        await expect(page.getByText(/ of 10 correct on the first try$/)).toBeVisible();
        await expect(page.getByRole('button', { name: /Quiz again/ })).toHaveCount(0);
        const keepGoing = page.getByRole('button', { name: /^Keep going · Review next 10 \(14 remaining\)/ });
        await expect(keepGoing).toBeVisible();
        await expect(page.getByRole('button', { name: 'Back to path' })).toBeVisible();

        const historyLength = await page.evaluate(() => window.history.length);
        await keepGoing.click();
        await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '0 of 10');
        expect(searchParams(page)).toEqual(REVIEW);
        expect(await page.evaluate(() => window.history.length)).toBe(historyLength);

        await page.goBack();
        await expectHome(page);
        await expect.poll(() => new URL(page.url()).search).toBe('');
    });

    test('with 10 or fewer due, the round reviews them all and ends with "All caught up!"', async ({ page }) => {
        await gotoHome(page);
        await learnLevel(page, LEVEL_1);

        await page.getByRole('button', { name: 'Review All Due (8)' }).click();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '0 of 8');
        await finishQuiz(page);
        await expect(page.getByText(/ of 8 correct on the first try$/)).toBeVisible();
        await expect(page.getByText('All caught up!')).toBeVisible();
        await expect(page.getByRole('button', { name: /Quiz again|Keep going/ })).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Back to path' })).toBeVisible();

        await page.keyboard.press('Enter');
        await expectHome(page);
        await expect.poll(() => new URL(page.url()).search).toBe('');
    });
});

test.describe('dark mode', () => {
    /** Computed `background-color` of a Tailwind color variable, serialized the same way as the band's. */
    const resolveColor = (page: Page, variable: string) =>
        page.evaluate((name) => {
            const probe = document.createElement('div');
            probe.style.backgroundColor = `var(${name})`;
            document.body.append(probe);
            const color = getComputedStyle(probe).backgroundColor;
            probe.remove();
            return color;
        }, variable);

    const expectDark = (page: Page) => expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/);

    test('Learn → Quiz → summary runs in the Night Cat theme', async ({ page }) => {
        // Runs before every navigation: only seed when the app hasn't written its own settings yet.
        await page.addInitScript(() => {
            if (!localStorage.getItem('lingocat:settings')) {
                localStorage.setItem('lingocat:settings', JSON.stringify({ theme: 'dark' }));
            }
        });
        await gotoHome(page);
        await expectDark(page);

        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();
        await expect(page.getByText('Learn · Cat Greetings & Basics')).toBeVisible();
        await expectDark(page);
        const band = page.getByTestId('session-band');
        const blue800 = await resolveColor(page, '--color-blue-800');
        const blue600 = await resolveColor(page, '--color-blue-600');
        expect(blue800).not.toBe(blue600);
        await expect(band).toHaveCSS('background-color', blue800);

        for (let card = 0; card < 8; card++) {
            await expect(sessionProgress(page)).toHaveAttribute('aria-label', `${card} of 8`);
            await page.getByRole('button', { name: /^Got it/ }).click();
        }
        await expect(page.getByRole('heading', { name: 'Level 1 learned!' })).toBeVisible();

        await page.getByRole('button', { name: /^Take the Quiz/ }).click();
        await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();
        await expectDark(page);
        await expect(band).toHaveCSS('background-color', blue800);

        await finishQuiz(page);
        await expectDark(page);
        await expect(band).toHaveCSS('background-color', blue800);
    });
});

test.describe('offline', () => {
    test('switching between home, Learn and Quiz works with the network off', async ({ page, context }) => {
        await gotoHome(page);
        await context.setOffline(true);

        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();
        await expect(page.getByText('Learn · Cat Greetings & Basics')).toBeVisible();
        await page.getByRole('button', { name: /^Got it/ }).click();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '1 of 8');
        await page.keyboard.press('Escape');
        await expectHome(page);

        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        await page.getByRole('button', { name: /^Option 1:/ }).click();
        await expect(page.getByText(/Purr-fect!|Not quite!/)).toBeVisible();
        await page.keyboard.press('Escape');
        await expectHome(page);
    });
});

test.describe('cat photos', () => {
    const CAT_PHOTO_SRC = /^\/cats\/[a-z0-9]+(-[a-z0-9]+)*-cat-01\.jpg$/;
    const CAT_PHOTO_CACHE_CONTROL = 'public, max-age=604800, stale-while-revalidate=2592000';

    /**
     * Wait until a photo has actually decoded (`naturalWidth > 0`; lazy images are scrolled into view first)
     * and check it came from this app's `/cats/` folder. Returns its path. (next/image re-assigns `img.src`
     * after hydration to replay load errors, so the attribute can be absolute; compare the resolved URL.)
     */
    async function expectLoadedCatPhoto(page: Page, img: Locator): Promise<string> {
        await img.scrollIntoViewIfNeeded();
        await expect
            .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), {
                message: 'photo loaded',
            })
            .toBe(true);
        const url = new URL(await img.evaluate((el: HTMLImageElement) => el.currentSrc || el.src));
        expect(url.origin).toBe(new URL(page.url()).origin);
        expect(`${url.pathname}${url.search}`).toMatch(CAT_PHOTO_SRC);
        return url.pathname;
    }

    test('Learn and quiz photos are the committed /cats/ files, served as-is with cache headers', async ({ page }) => {
        // Image Optimization and TheCatAPI must never be needed: abort and record any request to them.
        const forbidden: string[] = [];
        await page.route(
            (url) => url.pathname.startsWith('/_next/image') || url.hostname === 'cdn2.thecatapi.com',
            (route) => {
                forbidden.push(route.request().url());
                return route.abort();
            },
        );
        const photoResponses = new Map<string, Response>();
        page.on('response', (response) => {
            const { pathname } = new URL(response.url());
            if (pathname.startsWith('/cats/')) photoResponses.set(pathname, response);
        });

        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();
        await expect(page.getByText('Learn · Cat Greetings & Basics')).toBeVisible();

        const learnPhoto = page.locator('main article img');
        await expect(learnPhoto).toHaveCount(1);
        const learnSrc = await expectLoadedCatPhoto(page, learnPhoto);
        await expect.poll(() => photoResponses.has(learnSrc), { message: `response for ${learnSrc}` }).toBe(true);
        const response = photoResponses.get(learnSrc);
        expect(response?.status()).toBe(200);
        const headers = (await response?.allHeaders()) ?? {};
        expect(headers['cache-control']).toBe(CAT_PHOTO_CACHE_CONTROL);
        expect(headers['content-type']).toBe('image/jpeg');
        expect(headers['x-content-type-options']).toBe('nosniff');

        // Quiz the level: the three mini-games rotate one per question, so a Phrase-to-Meaning
        // question (a 2x2 grid of photo options) is always among the first three.
        await page.keyboard.press('Escape');
        await expectHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        const options = page.getByRole('group', { name: 'Answer options' });
        let photoGrids = 0;
        for (let question = 0; question < 3; question++) {
            await expect(sessionProgress(page)).toHaveAttribute('aria-label', new RegExp(`^${question} of \\d+$`));
            const photos = page.locator('main img');
            const count = await photos.count();
            expect(count, 'quiz photos').toBeGreaterThan(0);
            for (let i = 0; i < count; i++) await expectLoadedCatPhoto(page, photos.nth(i));
            if ((await options.locator('img').count()) === 4) photoGrids++;

            await page.getByRole('button', { name: /^Option 1:/ }).click();
            await page.getByRole('button', { name: /^Got it/ }).click();
        }
        expect(photoGrids, 'Phrase-to-Meaning photo grids').toBeGreaterThan(0);

        expect(forbidden, 'requests to /_next/image or TheCatAPI').toEqual([]);
    });
});

test.describe('scroll position', () => {
    // A short window, so every session screen scrolls and the learner has to scroll down to reach "Got it".
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 520 });
    });

    /** Scroll to the bottom like a learner reaching the buttons, and make sure the page actually moved. */
    async function scrollToBottom(page: Page): Promise<void> {
        await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    }

    async function expectAtTop(page: Page, where: string): Promise<void> {
        await expect.poll(() => page.evaluate(() => window.scrollY), where).toBe(0);
        await expect(sessionProgress(page)).toBeVisible();
        await expect(page.getByRole('button', { name: 'Back to level path (Esc)' })).toBeInViewport();
    }

    test('a session started from further down Home opens at its top', async ({ page }) => {
        await openLaterLevels(page);
        await gotoHome(page);
        await scrollToBottom(page);
        await levelCard(page, LEVEL_3).getByRole('button', { name: 'Learn (8)' }).click();
        await expectAtTop(page, 'first Learn card');
    });

    test('each Learn card and the "learned!" screen open at the top', async ({ page }) => {
        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();
        for (let card = 0; card < 8; card++) {
            await expect(sessionProgress(page)).toHaveAttribute('aria-label', `${card} of 8`);
            await scrollToBottom(page);
            await page.getByRole('button', { name: /^Got it/ }).click();
            await expectAtTop(page, card < 7 ? `card ${card + 2}` : '"learned!" screen');
        }
        await expect(page.getByRole('heading', { name: 'Level 1 learned!' })).toBeVisible();
    });

    test('each quiz question and the summary open at the top', async ({ page }) => {
        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        const summary = quizSummary(page);
        const firstOption = page.getByRole('button', { name: /^Option 1:/ });
        for (let step = 0; step < 40; step++) {
            await expect(summary.or(firstOption)).toBeVisible();
            if (await summary.isVisible()) break;
            await firstOption.click();
            await scrollToBottom(page);
            await page.getByRole('button', { name: /^Got it/ }).click();
            await expectAtTop(page, `after question ${step + 1}`);
        }
        await expect(summary).toBeVisible();
    });
});

test.describe('session URL and history', () => {
    test('reload mid-Learn resumes the same card', async ({ page }) => {
        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();
        for (let card = 0; card < 3; card++) await page.getByRole('button', { name: /^Got it/ }).click();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '3 of 8');
        const card = await page.locator('article').first().textContent();

        await page.reload();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '3 of 8');
        await expect(page.locator('article').first()).toHaveText(card ?? '');
        expect(searchParams(page)).toEqual(LEARN_LEVEL_1);
    });

    test('reload mid-Quiz resumes the same question', async ({ page }) => {
        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        await page.getByRole('button', { name: /^Option 1:/ }).click();
        await page.getByRole('button', { name: /^Got it/ }).click();
        const progress = await sessionProgress(page).getAttribute('aria-label');
        const options = await page.getByRole('group', { name: 'Answer options' }).textContent();

        await page.reload();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', progress ?? '');
        await expect(page.getByRole('group', { name: 'Answer options' })).toHaveText(options ?? '');
    });

    test('Back from a session returns home without a page reload', async ({ page }) => {
        await gotoHome(page);
        await page.evaluate(() => ((window as unknown as { e2eMarker: boolean }).e2eMarker = true));
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();
        await expect(page.getByText('Learn · Cat Greetings & Basics')).toBeVisible();

        await page.goBack();
        await expectHome(page);
        expect(new URL(page.url()).search).toBe('');
        expect(await page.evaluate(() => (window as unknown as { e2eMarker?: boolean }).e2eMarker)).toBe(true);
    });

    test('Back then Forward after finishing a quiz shows home', async ({ page }) => {
        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        await finishQuiz(page);

        await page.goBack();
        await expectHome(page);
        await page.goForward();
        await expectHome(page);
        await expect(quizSummary(page)).toHaveCount(0);
        await expect(page.getByRole('status')).toHaveCount(0);
    });

    test('a deep link starts the session directly', async ({ page }) => {
        await openLaterLevels(page);
        await page.goto('/?view=quiz&level=cafe&pair=en-ja');
        await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();
        await expect(page.getByText('Hungry Cat Cafe', { exact: false }).first()).toBeVisible();
    });

    test('a bad deep link goes home with a toast', async ({ page }) => {
        await page.goto('/?view=learn&level=no-such-level&pair=en-ja');
        await expectHome(page);
        await expect(page.getByRole('status')).toContainText("That level doesn't exist");
        expect(new URL(page.url()).search).toBe('');
    });
});
