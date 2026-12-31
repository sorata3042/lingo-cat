import type { Locator, Page } from '@playwright/test';

import {
    captureState,
    expect,
    expectHome,
    gotoHome,
    LEVEL_1,
    overflowingElements,
    test,
    startQuiz,
    openVocabulary,
    unitCardIds,
    introduceCardsNow,
} from './fixtures';

/**
 * Story 13: with `viewport-fit=cover` the page extends under the notch, status bar and home indicator. These tests
 * emulate device safe-area insets through CDP and check that text and controls stay clear of them while the blue
 * bands and the progress bar still bleed to the screen edges. Each test first asserts that the CSS variables really
 * resolve to the emulated insets, so nothing passes vacuously.
 */
interface Insets {
    top: number;
    bottom: number;
    left: number;
    right: number;
}

const PORTRAIT: Insets = { top: 59, bottom: 34, left: 0, right: 0 };
const LANDSCAPE: Insets = { top: 0, bottom: 21, left: 59, right: 59 };
const LANDSCAPE_LEFT_ONLY: Insets = { top: 0, bottom: 21, left: 59, right: 0 };

async function setInsets(page: Page, insets: Insets): Promise<void> {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
}

async function resolvedInsets(page: Page): Promise<Insets> {
    return page.evaluate(() => {
        const probe = document.createElement('div');
        probe.style.cssText =
            'position:fixed;visibility:hidden;padding:var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left)';
        document.body.append(probe);
        const style = getComputedStyle(probe);
        const result = {
            top: parseFloat(style.paddingTop),
            right: parseFloat(style.paddingRight),
            bottom: parseFloat(style.paddingBottom),
            left: parseFloat(style.paddingLeft),
        };
        probe.remove();
        return result;
    });
}

async function expectInsets(page: Page, insets: Insets): Promise<void> {
    await expect.poll(() => resolvedInsets(page)).toEqual(insets);
}

async function box(locator: Locator) {
    const rect = await locator.boundingBox();
    if (!rect) throw new Error('element has no box');
    return rect;
}

async function expectClearOfSideInsets(page: Page, locator: Locator, insets: Insets): Promise<void> {
    const size = page.viewportSize();
    if (!size) throw new Error('no viewport');
    const rect = await box(locator);
    expect(rect.x, 'left edge right of the left inset').toBeGreaterThanOrEqual(insets.left - 0.5);
    expect(rect.x + rect.width, 'right edge left of the right inset').toBeLessThanOrEqual(
        size.width - insets.right + 0.5,
    );
}

async function expectClearOfInsets(page: Page, locator: Locator, insets: Insets): Promise<void> {
    const size = page.viewportSize();
    if (!size) throw new Error('no viewport');
    const rect = await box(locator);
    expect(rect.y, 'top edge below the top inset').toBeGreaterThanOrEqual(insets.top - 0.5);
    expect(rect.y + rect.height, 'bottom edge above the bottom inset').toBeLessThanOrEqual(
        size.height - insets.bottom + 0.5,
    );
    await expectClearOfSideInsets(page, locator, insets);
}

function progressHeight(insets: Insets): number {
    return Math.max(8, insets.bottom * 0.6);
}

async function resolveColor(page: Page, variable: string): Promise<string> {
    return page.evaluate((name) => {
        const probe = document.createElement('div');
        probe.style.backgroundColor = `var(${name})`;
        document.body.append(probe);
        const color = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return color;
    }, variable);
}

async function openQuiz(page: Page): Promise<void> {
    await introduceCardsNow(page, unitCardIds('greetings'));
    await startQuiz(page, LEVEL_1);
    await expect(page.getByRole('button', { name: /^Option 1:/ })).toBeVisible();
}

async function advanceToSecondQuestion(page: Page): Promise<void> {
    await page.getByRole('button', { name: /^Option 1:/ }).click();
    await page.getByRole('button', { name: /^Got it/ }).click();
    await expect(page.getByTestId('session-progress')).toHaveAttribute('aria-valuenow', '1');
    await expect(page.getByRole('button', { name: /^Option 1:/ })).toBeEnabled();
    await page.evaluate(() => window.scrollTo(0, 0));
}

async function expectYellowAtScreenBottom(page: Page, insets: Insets): Promise<void> {
    const size = page.viewportSize();
    if (!size) throw new Error('no viewport');
    const fill = page.getByTestId('session-progress-track').locator('> div');
    await expect(fill).toHaveCSS('background-color', await resolveColor(page, '--color-yellow-400'));
    await expect.poll(async () => (await box(fill)).width).toBeGreaterThan(insets.left + 8);
    const rect = await box(fill);
    expect(rect.height).toBeCloseTo(progressHeight(insets), 0);
    expect(rect.y + rect.height, 'yellow reaches the screen edge').toBeGreaterThanOrEqual(size.height - 0.5);
}

test.describe('safe-area insets, portrait phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('Home keeps its title and controls below the status bar and the footer above the home indicator', async ({
        page,
    }) => {
        await setInsets(page, PORTRAIT);
        await gotoHome(page);
        await expectInsets(page, PORTRAIT);

        await expectClearOfInsets(page, page.getByRole('heading', { name: 'LingoCat' }), PORTRAIT);
        const band = await box(page.getByTestId('home-band'));
        expect(band.y, 'band extends behind the status bar').toBeLessThanOrEqual(0.5);
        expect(band.x).toBeLessThanOrEqual(0.5);
        expect(band.width).toBeGreaterThanOrEqual(390 - 0.5);

        for (const button of await page.getByTestId('home-band').getByRole('button').all()) {
            await expectClearOfInsets(page, button, PORTRAIT);
        }
        await captureState(page, '13-safe-home-top');

        const reset = page.getByRole('button', { name: 'Reset progress' });
        await reset.scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await expectClearOfInsets(page, reset, PORTRAIT);
        await expectClearOfInsets(page, page.getByRole('button', { name: /^Beginner 1 Units/ }), PORTRAIT);
        await captureState(page, '13-safe-home-end');
    });

    test('the top bar controls are not covered by the sticky section selector', async ({ page }) => {
        await setInsets(page, PORTRAIT);
        await gotoHome(page);
        await expectInsets(page, PORTRAIT);

        const languages = page.getByRole('button', { name: /^Change languages/ });
        const stats = page.getByRole('region', { name: 'Your stats' });
        for (const [locator, vertical] of [
            [languages, 'centre'],
            [languages, 'bottom'],
            [stats, 'centre'],
        ] as const) {
            const hit = await locator.evaluate((element, where) => {
                const rect = element.getBoundingClientRect();
                const y = where === 'centre' ? rect.y + rect.height / 2 : rect.bottom - 3;
                return element.contains(document.elementFromPoint(rect.x + rect.width / 2, y));
            }, vertical);
            expect(hit, `${vertical} of ${await locator.evaluate((el) => el.tagName)} is on top`).toBe(true);
        }
    });

    test('a short page does not scroll when the insets are zero', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 2400 });
        await setInsets(page, { top: 0, bottom: 0, left: 0, right: 0 });
        await page.goto('/?view=learn&level=nope&pair=en-ja');
        await expectHome(page);
        expect(
            await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
        ).toBeLessThanOrEqual(0);
    });

    test('without a home indicator the progress bar stays 8px thin', async ({ page }) => {
        await setInsets(page, { top: 0, bottom: 0, left: 0, right: 0 });
        await gotoHome(page);
        await openQuiz(page);
        const bar = await box(page.getByTestId('session-progress'));
        expect(bar.height).toBeCloseTo(8, 0);
        expect(bar.y + bar.height).toBeGreaterThanOrEqual(844 - 0.5);
    });

    test('the toast stays above the home indicator', async ({ page }) => {
        await setInsets(page, PORTRAIT);
        await page.goto('/?view=learn&level=nope&pair=en-ja');
        await expectHome(page);
        await expectInsets(page, PORTRAIT);
        const toast = page.getByRole('status');
        await expect(toast).toBeVisible();
        await expectClearOfInsets(page, toast, PORTRAIT);
    });

    test('a quiz question keeps the exit button and title below the status bar and the progress bar on the screen edge', async ({
        page,
    }) => {
        await setInsets(page, PORTRAIT);
        await gotoHome(page);
        await openQuiz(page);
        await expectInsets(page, PORTRAIT);

        await expectClearOfInsets(page, page.getByRole('button', { name: /^Back to level path/ }), PORTRAIT);
        const band = await box(page.getByTestId('session-band'));
        expect(band.y, 'band extends behind the status bar').toBeLessThanOrEqual(0.5);
        expect(band.x).toBeLessThanOrEqual(0.5);
        expect(band.width).toBeGreaterThanOrEqual(390 - 0.5);

        const bar = await box(page.getByTestId('session-progress'));
        const track = await box(page.getByTestId('session-progress-track'));
        expect(bar.y + bar.height).toBeGreaterThanOrEqual(844 - 0.5);
        expect(track.y + track.height, 'no empty strip under the track').toBeGreaterThanOrEqual(844 - 0.5);
        expect(bar.height).toBeCloseTo(progressHeight(PORTRAIT), 0);
        const blue700 = await resolveColor(page, '--color-blue-700');
        expect(blue700, 'the theme color resolves').not.toBe('rgba(0, 0, 0, 0)');
        await expect(page.getByTestId('session-progress')).toHaveCSS('background-color', blue700);

        await advanceToSecondQuestion(page);
        await expectYellowAtScreenBottom(page, PORTRAIT);
        await captureState(page, '13-safe-quiz-question');
    });

    test('the vocabulary gallery header and last row clear the insets', async ({ page }) => {
        await setInsets(page, PORTRAIT);
        await gotoHome(page);
        await openVocabulary(page, LEVEL_1);
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        await expectInsets(page, PORTRAIT);

        await expectClearOfInsets(page, dialog.getByRole('button', { name: 'Close' }), PORTRAIT);
        await expectClearOfInsets(page, dialog.getByRole('heading', { level: 2 }), PORTRAIT);

        const rows = dialog.getByRole('list').getByRole('button');
        const last = rows.last();
        await last.scrollIntoViewIfNeeded();
        await dialog.locator('div.overflow-y-auto').evaluate((el) => el.scrollTo(0, el.scrollHeight));
        await expectClearOfInsets(page, last, PORTRAIT);
        await captureState(page, '13-safe-gallery');
    });
});

test.describe('safe-area insets, landscape phone', () => {
    test.use({ viewport: { width: 844, height: 390 } });

    for (const [name, insets] of [
        ['notch on both sides', LANDSCAPE],
        ['notch on the left only', LANDSCAPE_LEFT_ONLY],
    ] as const) {
        test(`a quiz session keeps its controls inside the insets (${name})`, async ({ page }) => {
            await setInsets(page, insets);
            await gotoHome(page);
            await openQuiz(page);
            await expectInsets(page, insets);
            await advanceToSecondQuestion(page);
            await expectYellowAtScreenBottom(page, insets);

            await expectClearOfInsets(page, page.getByRole('button', { name: /^Back to level path/ }), insets);
            await expectClearOfInsets(page, page.getByTestId('session-band').locator('p').first(), insets);
            const options = page.getByRole('button', { name: /^Option \d:/ });
            await expect(options).toHaveCount(4);
            for (const option of await options.all()) await expectClearOfSideInsets(page, option, insets);

            const band = await box(page.getByTestId('session-band'));
            expect(band.x, 'band reaches the left edge').toBeLessThanOrEqual(0.5);
            expect(band.x + band.width, 'band reaches the right edge').toBeGreaterThanOrEqual(844 - 0.5);

            const bar = await box(page.getByTestId('session-progress'));
            expect(bar.x).toBeLessThanOrEqual(0.5);
            expect(bar.x + bar.width).toBeGreaterThanOrEqual(844 - 0.5);

            expect(
                await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
            ).toBeLessThanOrEqual(0);
            expect(await overflowingElements(page.locator('body'))).toEqual([]);
            if (insets === LANDSCAPE) await captureState(page, '13-safe-landscape-session');

            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            expect(await page.evaluate(() => window.scrollY), 'the page really scrolled').toBeGreaterThan(0);
            await expectClearOfInsets(page, options.last(), insets);
            const last = await box(options.last());
            const track = await box(page.getByTestId('session-progress-track'));
            expect(last.y + last.height, 'last option above the progress track').toBeLessThanOrEqual(track.y + 0.5);
            if (insets === LANDSCAPE) await captureState(page, '13-safe-landscape-session-end');
        });
    }

    test('Home bands stay full-bleed with a one-sided inset', async ({ page }) => {
        await setInsets(page, LANDSCAPE_LEFT_ONLY);
        await gotoHome(page);
        await expectInsets(page, LANDSCAPE_LEFT_ONLY);
        const band = await box(page.getByTestId('home-band'));
        expect(band.x).toBeLessThanOrEqual(0.5);
        expect(band.x + band.width).toBeGreaterThanOrEqual(844 - 0.5);
        await expectClearOfInsets(page, page.getByRole('heading', { name: 'LingoCat' }), LANDSCAPE_LEFT_ONLY);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
            0,
        );
    });
});
