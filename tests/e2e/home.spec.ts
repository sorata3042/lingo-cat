import { expect, gotoHome, LEVEL_1, levelCard, test } from './fixtures';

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
        await expect(page.getByRole('list', { name: 'Level path' }).getByRole('heading')).toHaveCount(3);
    });

    test('has no horizontal overflow', async ({ page }) => {
        await gotoHome(page);
        const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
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
