import type { Page } from '@playwright/test';

import { expect, expectHome, gotoHome, LEVEL_1, levelCard, test } from './fixtures';

test.describe('home view', () => {
    test('renders the header, stats and level path for the default EN → JA pair', async ({ page }) => {
        await gotoHome(page);

        await expect(page.getByRole('heading', { name: 'LingoCat', level: 1 })).toBeVisible();
        await expect(page.getByLabel('I speak')).toHaveValue('en');
        await expect(page.getByLabel("I'm learning")).toHaveValue('ja');
        await expect(page.getByRole('button', { name: 'Nothing due right now' })).toBeDisabled();

        const level1 = levelCard(page, LEVEL_1);
        await expect(level1.getByRole('button', { name: 'Learn (8)' })).toBeVisible();
        await expect(level1.getByRole('button', { name: 'Quiz' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Beginner 1 · ≈ JLPT N5' })).toBeVisible();
        // Three levels, then the section's checkpoint.
        await expect(page.getByRole('list', { name: 'Level path' }).getByRole('heading')).toHaveCount(4);
    });

    test('has no horizontal overflow', async ({ page }) => {
        await gotoHome(page);
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
    });

    test('the theme switcher sits top right, beside the title, at phone widths', async ({ page }) => {
        for (const width of [360, 412]) {
            await page.setViewportSize({ width, height: 800 });
            await gotoHome(page);
            const title = await page.getByRole('heading', { name: 'LingoCat', level: 1 }).boundingBox();
            const theme = await page.getByRole('radiogroup', { name: 'Theme' }).boundingBox();
            expect(title).not.toBeNull();
            expect(theme).not.toBeNull();
            if (!title || !theme) return;
            expect(Math.abs(theme.y - title.y), `same row at ${width}px`).toBeLessThan(5);
            expect(theme.x + theme.width, `right edge at ${width}px`).toBeGreaterThan(width - 24);
        }
    });

    test('F toggles the furigana switch', async ({ page }) => {
        await gotoHome(page);
        const furigana = page.getByRole('switch', { name: /Furigana/ });
        const before = await furigana.getAttribute('aria-checked');

        await page.keyboard.press('f');
        await expect(furigana).not.toHaveAttribute('aria-checked', before ?? '');
    });

    test('switching the target language filters levels and marks untranslated ones', async ({ page }) => {
        await gotoHome(page);

        await page.getByLabel("I'm learning").selectOption('es');
        await expect(levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' })).toBeVisible();
        await expect(page.getByText('Coming soon for this pair')).toHaveCount(2);
        await expect(page.getByRole('switch', { name: /Furigana/ })).toHaveCount(0);

        await page.getByRole('button', { name: 'Swap languages' }).click();
        await expect(page.getByLabel('I speak')).toHaveValue('es');
        await expect(page.getByLabel("I'm learning")).toHaveValue('en');
    });

    test('a pair with no cards shows the empty state', async ({ page }) => {
        await gotoHome(page);

        await page.getByLabel("I'm learning").selectOption('ko');
        await expect(page.getByText('Our cats are still learning this pair.', { exact: false })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Your path' })).toHaveCount(0);
    });
});

test.describe('theme', () => {
    const themeRadio = (page: Page, name: 'System' | 'Light' | 'Dark') =>
        page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name });
    const html = (page: Page) => page.locator('html');
    const DARK_CLASS = /(^|\s)dark(\s|$)/;

    /**
     * Pre-paint script only: Next's JS chunks are aborted, so the app never hydrates and ThemeSync never runs.
     * Only the inline `THEME_INIT_SCRIPT` in `<head>` can set the theme. Stylesheets in the same folder still load.
     * Aborted chunks only log "Failed to load resource", which the shared fixture allows.
     */
    async function gotoWithoutAppScripts(page: Page, storedSettings: string | null): Promise<void> {
        let abortedScripts = 0;
        await page.route('**/_next/static/chunks/**', (route) => {
            if (route.request().resourceType() !== 'script') return route.fallback();
            abortedScripts++;
            return route.abort();
        });
        if (storedSettings !== null) {
            await page.addInitScript(
                (settings) => window.localStorage.setItem('lingocat:settings', settings),
                storedSettings,
            );
        }
        await page.goto('/');
        expect(abortedScripts).toBeGreaterThan(0);
        // After `load` with every app chunk aborted, the server-rendered placeholders stay: nothing hydrated.
        await expect(page.getByRole('region', { name: 'Your stats' })).toContainText('–');
    }

    async function expectPrePaintTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
        if (theme === 'dark') await expect(html(page)).toHaveClass(DARK_CLASS);
        else await expect(html(page)).not.toHaveClass(DARK_CLASS);
        expect(await page.evaluate(() => document.documentElement.style.colorScheme)).toBe(theme);
        await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
            'content',
            theme === 'dark' ? '#1e40af' : '#2563eb',
        );
    }

    test('the pre-paint script applies a stored Dark theme without app JS', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'light' });
        await gotoWithoutAppScripts(page, '{"theme":"dark"}');
        await expectPrePaintTheme(page, 'dark');
        const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        expect(background).toBe('rgb(15, 23, 42)'); // --canvas (dark), not white
    });

    test('the pre-paint script follows a dark OS with no stored theme, without app JS', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'dark' });
        await gotoWithoutAppScripts(page, null);
        await expectPrePaintTheme(page, 'dark');
    });

    test('the pre-paint script keeps a stored Light theme on a dark OS, without app JS', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'dark' });
        await gotoWithoutAppScripts(page, '{"theme":"light"}');
        await expectPrePaintTheme(page, 'light');
    });

    test('a stored Dark theme stays applied after hydration', async ({ page }) => {
        await page.addInitScript(() => window.localStorage.setItem('lingocat:settings', '{"theme":"dark"}'));
        await gotoHome(page);
        await expect(themeRadio(page, 'Dark')).toBeChecked();
        await expect(html(page)).toHaveClass(DARK_CLASS);
        await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1e40af');
        const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        expect(background).toBe('rgb(15, 23, 42)'); // --canvas (dark), not white
    });

    test('Light and Dark persist across reloads', async ({ page }) => {
        // The OS prefers dark, so a persisted Light is a real override.
        await page.emulateMedia({ colorScheme: 'dark' });
        await gotoHome(page);
        await expect(themeRadio(page, 'System')).toBeChecked();
        await expect(html(page)).toHaveClass(DARK_CLASS);

        await themeRadio(page, 'Light').click();
        await expect(themeRadio(page, 'Light')).toBeChecked();
        await expect(html(page)).not.toHaveClass(DARK_CLASS);
        await page.reload();
        await expectHome(page);
        await expect(themeRadio(page, 'Light')).toBeChecked();
        await expect(html(page)).not.toHaveClass(DARK_CLASS);

        await page.emulateMedia({ colorScheme: 'light' });
        await themeRadio(page, 'Dark').click();
        await expect(html(page)).toHaveClass(DARK_CLASS);
        // Pre-paint on reload is covered by the "without app JS" tests above.
        await page.reload();
        await expectHome(page);
        await expect(themeRadio(page, 'Dark')).toBeChecked();
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1e40af');
    });

    test('System follows the OS appearance live', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'light' });
        await gotoHome(page);
        await expect(themeRadio(page, 'System')).toBeChecked();
        await expect(html(page)).not.toHaveClass(DARK_CLASS);

        await page.emulateMedia({ colorScheme: 'dark' });
        await expect(html(page)).toHaveClass(DARK_CLASS);
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1e40af');

        await page.emulateMedia({ colorScheme: 'light' });
        await expect(html(page)).not.toHaveClass(DARK_CLASS);
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#2563eb');
    });

    test('arrow keys move the selection in the theme radio group', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'light' });
        await gotoHome(page);
        const system = themeRadio(page, 'System');
        await expect(system).toBeChecked();
        await system.focus();

        await page.keyboard.press('ArrowRight');
        await expect(themeRadio(page, 'Light')).toBeChecked();
        await expect(themeRadio(page, 'Light')).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(themeRadio(page, 'Dark')).toBeChecked();
        await expect(html(page)).toHaveClass(DARK_CLASS);
        await page.keyboard.press('ArrowRight');
        await expect(system).toBeChecked();
        await expect(system).toBeFocused();
        await page.keyboard.press('ArrowLeft');
        await expect(themeRadio(page, 'Dark')).toBeChecked();
        await expect(themeRadio(page, 'Dark')).toBeFocused();
        await expect(themeRadio(page, 'System')).toHaveAttribute('tabindex', '-1');
    });
});
