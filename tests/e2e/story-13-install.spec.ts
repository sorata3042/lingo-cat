import type { Page } from '@playwright/test';

import { captureState, expect, expectHome, gotoHome, LEVEL_1, test, startLearn, unitButton } from './fixtures';

const IPHONE_UA =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

declare global {
    interface Window {
        __installPromptCalls?: number;
    }
}

async function fireInstallPrompt(page: Page): Promise<boolean> {
    return page.evaluate(() => {
        window.__installPromptCalls = 0;
        const event = new Event('beforeinstallprompt', { cancelable: true });
        Object.assign(event, {
            prompt: () => {
                window.__installPromptCalls = (window.__installPromptCalls ?? 0) + 1;
                return Promise.resolve();
            },
            userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
        });
        window.dispatchEvent(event);
        return event.defaultPrevented;
    });
}

const installButton = (page: Page) => page.getByRole('button', { name: 'Install App' });

test.describe('install pill (Chromium-style prompt)', () => {
    test('is hidden until the browser offers install, then prompts once and goes away', async ({ page }) => {
        await gotoHome(page);
        const card = unitButton(page, LEVEL_1);
        await expect(card).toBeVisible();
        // The pill sits in the footer, so clicking it scrolls: compare where the card is on the page.
        const cardPosition = () =>
            card.evaluate((el) => {
                const { x, y, width, height } = el.getBoundingClientRect();
                return { x, y: y + window.scrollY, width, height };
            });
        const before = await cardPosition();

        // A real beforeinstallprompt may already have fired in headed Chromium, so only a default-hidden check
        // is made when none has: the pill must come from the event dispatched here.
        const prevented = await fireInstallPrompt(page);
        expect(prevented, 'the mini-infobar is suppressed').toBe(true);
        await expect(installButton(page)).toBeVisible();
        expect(await cardPosition(), 'the pill arriving shifts nothing').toEqual(before);
        await captureState(page, '13-install-pill');

        await installButton(page).click();
        await expect(installButton(page)).toHaveCount(0);
        expect(await page.evaluate(() => window.__installPromptCalls)).toBe(1);
        expect(await cardPosition()).toEqual(before);
    });

    test('shows no pill by default', async ({ page }) => {
        await gotoHome(page);
        await expect(installButton(page)).toHaveCount(0);
    });

    test('is not offered inside a Learn session but waits on Home', async ({ page }) => {
        await gotoHome(page);
        await startLearn(page, LEVEL_1);
        await expect(page.getByRole('button', { name: /^Got it/ })).toBeVisible();
        await fireInstallPrompt(page);
        await expect(installButton(page)).toHaveCount(0);

        await page.keyboard.press('Escape');
        await expectHome(page);
        await expect(installButton(page)).toBeVisible();
    });
});

test.describe('installed app (standalone)', () => {
    test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => {
            const original = window.matchMedia.bind(window);
            window.matchMedia = (query: string) => {
                const list = original(query);
                if (!query.includes('display-mode: standalone')) return list;
                return new Proxy(list, {
                    get(target, key) {
                        if (key === 'matches') return true;
                        const value = Reflect.get(target, key, target);
                        return typeof value === 'function' ? value.bind(target) : value;
                    },
                });
            };
        });
    });

    test('hides the pill even when the browser offers install', async ({ page }) => {
        await gotoHome(page);
        await fireInstallPrompt(page);
        await expect(installButton(page)).toHaveCount(0);
    });
});

test.describe('install pill on iOS Safari', () => {
    test.use({ userAgent: IPHONE_UA });

    test('opens the Add to Home Screen steps; Escape and an outside tap close them', async ({ page }) => {
        await gotoHome(page);
        const pill = installButton(page);
        await expect(pill).toBeVisible();
        await expect(pill).toHaveAttribute('aria-expanded', 'false');

        const steps = page.getByText('Tap Share → Add to Home Screen');
        await expect(steps).toHaveCount(0);
        await pill.click();
        await expect(pill).toHaveAttribute('aria-expanded', 'true');
        await expect(steps).toBeVisible();
        await expect(
            page.getByText('The installed app keeps its own progress, separate from this browser.'),
        ).toBeVisible();
        await captureState(page, '13-install-ios-popover');

        await page.keyboard.press('Escape');
        await expect(steps).toHaveCount(0);
        await expect(pill).toBeFocused();

        await pill.click();
        await expect(steps).toBeVisible();
        await page.getByRole('heading', { name: 'LingoCat' }).click();
        await expect(steps).toHaveCount(0);
        await expect(pill).toHaveAttribute('aria-expanded', 'false');
    });

    test('is hidden when launched from the Home Screen', async ({ page }) => {
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
        });
        await gotoHome(page);
        await expect(installButton(page)).toHaveCount(0);
    });
});
