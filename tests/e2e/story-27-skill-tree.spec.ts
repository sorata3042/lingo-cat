import type { Locator, Page } from '@playwright/test';

import {
    BEGINNER_1,
    BEGINNER_1_UNITS,
    SECTION_COUNT,
    captureState,
    expect,
    gotoHome,
    introduceCards,
    LEVEL_1,
    LEVEL_2,
    LEVEL_3,
    openLanguages,
    openUnit,
    openVocabulary,
    overflowingElements,
    searchParams,
    sessionProgress,
    startQuiz,
    test,
    unitButton,
    unitCardIds,
} from './fixtures';

async function box(locator: Locator) {
    const rect = await locator.boundingBox();
    if (!rect) throw new Error('not rendered');
    return rect;
}

async function expectUnderIconAndOnScreen(page: Page, icon: Locator, popover: Locator): Promise<void> {
    // The disc is the top 96px of the icon button; the popover may cover only the labels below it.
    await expect(async () => {
        const [button, panel] = [await box(icon), await box(popover)];
        const viewport = page.viewportSize();
        if (!viewport) throw new Error('no viewport');
        expect(panel.y).toBeGreaterThanOrEqual(button.y + 96);
        expect(panel.x).toBeGreaterThanOrEqual(0);
        expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width);
        expect(panel.y + panel.height).toBeLessThanOrEqual(viewport.height);
        expect(button.y).toBeGreaterThanOrEqual(0);
    }).toPass();
}

test.describe('skill tree', () => {
    test('one press on the first icon and one on Learn starts Unit 1', async ({ page }) => {
        await gotoHome(page);
        await expect(page.getByRole('button', { name: /^Review/ })).toHaveCount(0);
        await expect(page.getByRole('button', { name: /^Tough Cats/ })).toHaveCount(0);
        await captureState(page, '27-path');

        await unitButton(page, LEVEL_1).click();
        const popover = page.getByRole('dialog', { name: 'Cat Greetings & Basics' });
        const learn = popover.getByRole('button', { name: 'Learn (8)' });
        await expect(learn).toBeFocused();
        await expect(popover).toContainText('0/8 learned · 0 mastered');
        await captureState(page, '27-learn-popover');
        await learn.click();

        await expect(page.getByText('Learn · Cat Greetings & Basics')).toBeVisible();
        expect(searchParams(page)).toMatchObject({ view: 'learn', level: 'greetings' });

        await page.getByRole('button', { name: /^Got it/ }).click();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '1 of 8');
        await page.reload();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '1 of 8');
    });

    test('a learned unit offers Quiz', async ({ page }) => {
        await introduceCards(page, unitCardIds('greetings'));
        await gotoHome(page);

        const popover = await openUnit(page, LEVEL_1);
        await expect(popover).toContainText('8/8 learned');
        await expect(popover.getByRole('button', { name: /^Learn/ })).toHaveCount(0);
        await captureState(page, '27-quiz-popover');
        await page.keyboard.press('Escape');

        await startQuiz(page, LEVEL_1);
        await expect(page.getByRole('button', { name: /^Option 1:/ })).toBeVisible();
        expect(searchParams(page)).toMatchObject({ view: 'quiz', level: 'greetings' });
    });

    test('a locked unit and checkpoint offer a test-out instead', async ({ page }) => {
        await gotoHome(page);

        const popover = await openUnit(page, LEVEL_2);
        await expect(popover).toContainText('Finish Unit 1 to open this one, or test out if you already know it.');
        await expect(popover.getByRole('button', { name: /^(Learn|Quiz)/ })).toHaveCount(0);
        await expect(popover.getByRole('button', { name: 'Vocabulary' })).toBeVisible();
        await captureState(page, '27-locked-popover');
        await page.keyboard.press('Escape');

        await page.getByRole('button', { name: 'Beginner 1 checkpoint, locked' }).click();
        const checkpoint = page.getByRole('dialog', { name: 'Beginner 1 checkpoint' });
        await expect(checkpoint.getByRole('button', { name: 'Test out of Beginner 1' })).toBeFocused();
        await captureState(page, '27-checkpoint-popover');
        await page.keyboard.press('Escape');

        await (await openUnit(page, LEVEL_2)).getByRole('button', { name: 'Test out' }).click();
        await expect(page.getByRole('button', { name: /^Option 1:/ })).toBeVisible();
        expect(searchParams(page)).toMatchObject({ view: 'testout', level: 'travel' });
    });

    test('icons open by keyboard, and one popover closes by Esc, outside press or another icon', async ({ page }) => {
        await gotoHome(page);
        const first = unitButton(page, LEVEL_1);
        const popovers = page.getByRole('dialog');

        await first.focus();
        await page.keyboard.press('Enter');
        await expect(first).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Escape');
        await expect(popovers).toHaveCount(0);
        await expect(first).toBeFocused();

        await page.keyboard.press('Tab');
        await expect(unitButton(page, LEVEL_2)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(popovers).toHaveCount(1);
        await page.getByRole('heading', { name: 'LingoCat' }).click();
        await expect(popovers).toHaveCount(0);

        await openUnit(page, LEVEL_2);
        await first.click();
        await expect(popovers).toHaveCount(1);
        await expect(popovers).toContainText('Cat Greetings & Basics');
    });

    test('closing the vocabulary returns focus to the icon', async ({ page }) => {
        await gotoHome(page);
        await openVocabulary(page, LEVEL_1);
        await expect(page.getByRole('dialog', { name: 'Cat Greetings & Basics' })).toContainText('Unit 1 · Vocabulary');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(unitButton(page, LEVEL_1)).toBeFocused();
    });

    test('popovers sit under their icon and on screen at 360px', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 640 });
        await gotoHome(page);
        for (const name of [LEVEL_1, LEVEL_2, LEVEL_3]) {
            const popover = await openUnit(page, name);
            await expectUnderIconAndOnScreen(page, unitButton(page, name), popover);
            await page.keyboard.press('Escape');
        }
    });

    test('long Vietnamese titles neither overflow nor overlap at 360px', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 800 });
        await gotoHome(page);
        await (await openLanguages(page)).getByLabel('I speak').selectOption('vi');
        await page.keyboard.press('Escape');

        const nodes = page.getByRole('list', { name: /^Level path/ }).getByRole('button');
        await expect(nodes).toHaveCount(BEGINNER_1_UNITS.length + 1);
        const rects = await Promise.all((await nodes.all()).map(box));
        for (const [i, a] of rects.entries()) {
            for (const b of rects.slice(i + 1)) {
                const apart =
                    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
                expect(apart, 'nodes overlap').toBe(true);
            }
        }
        expect(await overflowingElements(page.locator('main'))).toEqual([]);
        await captureState(page, '27-path-vi');
    });

    test('Review shows once something is due', async ({ page }) => {
        await introduceCards(page, unitCardIds('greetings'), { due: true });
        await gotoHome(page);
        await expect(page.getByRole('button', { name: 'Review All Due (8)' })).toBeVisible();
        await expect(page.getByRole('region', { name: 'Your stats' })).toContainText('8 due for review');
    });

    test('Review and Tough Cats share one row at 360px', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 800 });
        const cards = unitCardIds('greetings').slice(0, 3);
        await introduceCards(page, cards, { due: true, lapsed: cards.slice(0, 2) });
        await gotoHome(page);

        const review = await box(page.getByRole('button', { name: 'Review All Due (3)' }));
        const tough = await box(page.getByRole('button', { name: 'Tough Cats (2)' }));
        expect(tough.y).toBeCloseTo(review.y, 0);
        expect(tough.x).toBeGreaterThanOrEqual(review.x + review.width);
        expect(await overflowingElements(page.locator('main'))).toEqual([]);
        await captureState(page, '27-review-row');
    });

    test('mastered units show a trophy or a mastered count', async ({ page }) => {
        const greetings = unitCardIds('greetings');
        const travel = unitCardIds('travel');
        await introduceCards(page, [...greetings, ...travel], { mastered: [...greetings, ...travel.slice(0, 2)] });
        await gotoHome(page);

        const trophy = unitButton(page, LEVEL_1);
        await expect(trophy).toHaveAccessibleName(`${LEVEL_1}, 8 of 8 learned, all mastered`);
        const counted = unitButton(page, LEVEL_2);
        await expect(counted).toHaveAccessibleName(
            `${LEVEL_2}, ${travel.length} of ${travel.length} learned, 2 mastered`,
        );
        await expect(counted.getByText('2', { exact: true })).toBeVisible();
        await captureState(page, '27-trophy-and-mastered-badge');
    });

    test('a popover counts the cards due', async ({ page }) => {
        await introduceCards(page, unitCardIds('greetings'), { due: true });
        await gotoHome(page);

        const popover = await openUnit(page, LEVEL_1);
        await expect(popover).toContainText('8/8 learned · 0 mastered · 8 due');
        await captureState(page, '27-due-popover');
    });

    test('tabbing past a popover closes it', async ({ page }) => {
        await gotoHome(page);
        const popover = await openUnit(page, LEVEL_1);
        await expect(popover.getByRole('button', { name: 'Learn (8)' })).toBeFocused();

        await page.keyboard.press('Tab');
        await expect(popover.getByRole('button', { name: 'Vocabulary' })).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(unitButton(page, LEVEL_2)).toBeFocused();
        await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('the section selector lists sections and returns focus on Esc', async ({ page }) => {
        await introduceCards(page, unitCardIds('greetings'));
        await gotoHome(page);

        const selector = page.getByRole('button', { name: BEGINNER_1 });
        await selector.click();
        const sections = page.getByRole('list', { name: 'Sections' });
        await expect(sections.getByRole('button')).toHaveCount(SECTION_COUNT);
        await expect(sections.getByRole('button').first()).toContainText('1 learned');
        await captureState(page, '27-section-selector');
        await page.keyboard.press('Escape');
        await expect(sections).toHaveCount(0);
        await expect(selector).toBeFocused();
    });

    test('the language switcher closes on Esc and shows the pair by native names', async ({ page }) => {
        await gotoHome(page);
        const trigger = page.getByRole('button', { name: /^Change languages/ });
        await expect(trigger).toHaveText('English → 日本語');

        const panel = await openLanguages(page);
        await captureState(page, '27-language-switcher');
        await page.keyboard.press('Escape');
        await expect(panel).toHaveCount(0);
        await expect(trigger).toBeFocused();
    });

    test('the path reads in dark mode', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'dark' });
        await introduceCards(page, unitCardIds('greetings'));
        await gotoHome(page);
        await openUnit(page, LEVEL_2);
        await captureState(page, '27-dark');
    });
});
