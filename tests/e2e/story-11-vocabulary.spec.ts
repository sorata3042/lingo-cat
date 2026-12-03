import type { Locator, Page } from '@playwright/test';

import {
    captureState,
    expect,
    expectHome,
    finishQuiz,
    gotoHome,
    learnLevel,
    LEVEL_1,
    LEVEL_2,
    LEVEL_3,
    levelCard,
    test,
} from './fixtures';

const LEVEL_1_TITLE = 'Cat Greetings & Basics';
/** "お願いします" is the Level 1 card whose furigana differs from its text. */
const PLEASE_TEXT = 'お願いします';
const PLEASE_READING = 'おねがいします';

function vocabularyButton(page: Page, level = LEVEL_1): Locator {
    return levelCard(page, level).getByRole('button', { name: 'Vocabulary (8)' });
}

function gallery(page: Page, title = LEVEL_1_TITLE): Locator {
    return page.getByRole('dialog', { name: title });
}

function cardButtons(page: Page, title = LEVEL_1_TITLE): Locator {
    return gallery(page, title)
        .getByRole('list', { name: `${title} cards` })
        .getByRole('button');
}

/** Open the Level 1 gallery; `title` is the level title in the active source language. */
async function openGallery(page: Page, title = LEVEL_1_TITLE): Promise<Locator> {
    await vocabularyButton(page, `Level 1: ${title}`).click();
    const dialog = gallery(page, title);
    await expect(dialog).toBeVisible();
    await expect(cardButtons(page, title)).toHaveCount(8);
    return dialog;
}

/** Store settings before the app loads (missing keys fall back to the defaults). */
async function seedSettings(page: Page, settings: Record<string, string>): Promise<void> {
    await page.addInitScript(
        (value) => window.localStorage.setItem('lingocat:settings', value),
        JSON.stringify(settings),
    );
}

/**
 * Make the page's next `Math.random()` call return `value`, then behave normally again. "Practice this card"
 * draws its mini-game with that first call (0 → match, 0.5 → reading, 0.99 → meaning).
 */
async function forceNextRandom(page: Page, value: number): Promise<void> {
    await page.evaluate((next) => {
        const original = Math.random;
        Math.random = () => {
            Math.random = original;
            return next;
        };
    }, value);
}

/** Text and photo count of the card details, leaving out the practice question itself. */
async function detailsOutsideQuestion(inspector: Locator): Promise<{ text: string; images: number }> {
    return inspector.evaluate((root) => {
        const copy = root.cloneNode(true);
        if (!(copy instanceof HTMLElement)) return { text: '', images: 0 };
        copy.querySelector('[aria-label="Practice question"]')?.remove();
        return { text: copy.textContent ?? '', images: copy.querySelectorAll('img').length };
    });
}

/**
 * Visible, within the viewport's width, and (after scrolling into view inside the dialog if needed) fully on
 * screen; `partly` only needs some of it on screen, for content taller than the dialog's scroll area.
 */
async function expectOnScreen(locator: Locator, { partly = false } = {}): Promise<void> {
    await expect(locator).toBeVisible();
    await locator.scrollIntoViewIfNeeded();
    await expect(locator).toBeInViewport(partly ? {} : { ratio: 1 });
    const box = await locator.boundingBox();
    const width = await locator.page().evaluate(() => document.documentElement.clientWidth);
    expect(box).not.toBeNull();
    if (!box) return;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
}

/**
 * Elements in the dialog (and the dialog itself) whose content is wider than their box. Waits for running
 * animations first (a wrong answer's wiggle briefly shifts its button sideways).
 */
async function overflowingElements(dialog: Locator): Promise<string[]> {
    await dialog.evaluate((root) =>
        Promise.all(
            root
                .getAnimations({ subtree: true })
                .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
                .map((animation) => animation.finished.catch(() => undefined)),
        ),
    );
    return dialog.evaluate((root) => {
        const elements = [root, ...Array.from(root.querySelectorAll('*'))];
        const viewport = document.documentElement.clientWidth;
        const found: string[] = [];
        for (const el of elements) {
            if (!(el instanceof HTMLElement)) continue;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0) continue;
            const label = `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 120);
            if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
                found.push(`${label} (${el.scrollWidth} > ${el.clientWidth})`);
            }
            if (rect.right > viewport + 1 || rect.left < -1) found.push(`${label} outside the viewport`);
        }
        return found;
    });
}

test.describe('vocabulary gallery', () => {
    test('each level offers Vocabulary (8)', async ({ page }) => {
        await gotoHome(page);
        for (const level of [LEVEL_1, LEVEL_2, LEVEL_3]) {
            await expect(vocabularyButton(page, level)).toBeVisible();
        }
    });

    test('lists every Level 1 card as New, and an unlearned card is not yet introduced', async ({ page }) => {
        await gotoHome(page);
        const dialog = await openGallery(page);

        await expect(dialog.locator('[data-stage]')).toHaveCount(8);
        await expect(dialog.locator('[data-stage="new"]')).toHaveCount(8);
        await expect(cardButtons(page).first()).toContainText('New');

        await cardButtons(page).first().click();
        const stats = dialog.getByRole('region', { name: 'Memory stats' });
        await expect(stats).toContainText('Not yet introduced');
        await expect(stats).toContainText('Learn this level to start tracking this card.');
        await expect(stats.locator('dl')).toHaveCount(0);
        await expect(dialog).not.toContainText('NaN');
    });

    test('shows FSRS stats after learning the level and taking its quiz', async ({ page }) => {
        await gotoHome(page);
        await learnLevel(page, LEVEL_1);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        await finishQuiz(page);
        await page.getByRole('button', { name: 'Back to path' }).click();
        await expect.poll(() => new URL(page.url()).search).toBe('');
        await expectHome(page);

        const dialog = await openGallery(page);
        await expect(dialog.locator('[data-stage="new"]')).toHaveCount(0);

        await cardButtons(page).first().click();
        const stats = dialog.getByRole('region', { name: 'Memory stats' });
        await expect(stats.locator('dl [data-stage]')).toHaveAttribute('data-stage', /^(learning|review)$/);
        const repetitions = Number(await stats.locator('dt:text-is("Repetitions") + dd').textContent());
        expect(repetitions).toBeGreaterThanOrEqual(1);
        await expect(stats.locator('dt:text-is("Next review") + dd')).toHaveText(/^(now|in \d+ (min|h|days?))$/);
        await expect(stats.locator('dt:text-is("Difficulty") + dd')).toHaveText(/^\d+\.\d \/ 10$/);
        await expect(dialog).not.toContainText('NaN');
    });

    test('F and the inline toggle show and hide furigana inside the dialog', async ({ page }) => {
        await gotoHome(page);
        const dialog = await openGallery(page);
        const reading = dialog.getByText(PLEASE_READING, { exact: true });

        await expect(reading).toBeVisible();
        await page.keyboard.press('f');
        await expect(reading).toHaveCount(0);
        await expect(dialog).toBeVisible();
        await page.keyboard.press('f');
        await expect(reading).toBeVisible();

        await cardButtons(page).filter({ hasText: PLEASE_TEXT }).click();
        const toggle = dialog.getByRole('switch', { name: /Furigana/ });
        await expect(toggle).toHaveAttribute('aria-checked', 'true');
        await expect(reading).toBeVisible();

        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-checked', 'false');
        await expect(reading).toHaveCount(0);

        await page.keyboard.press('f');
        await expect(toggle).toHaveAttribute('aria-checked', 'true');
        await expect(reading).toBeVisible();
        await expect(dialog).toBeVisible();
    });

    test('Practice this card answers by key and by click without touching the URL or session', async ({ page }) => {
        await gotoHome(page);
        const historyLength = await page.evaluate(() => window.history.length);
        const dialog = await openGallery(page);
        await cardButtons(page).first().click();

        const practiceButton = dialog.getByRole('button', { name: 'Practice this card' });
        const question = dialog.getByRole('group', { name: 'Practice question' });
        const result = dialog.getByText(/^(Correct!|Not quite)$/);

        // Answer with a number key.
        await practiceButton.click();
        await expect(question).toBeFocused();
        await page.keyboard.press('2');
        await expect(result).toBeVisible();
        await expect(question.locator('[data-correct="true"]')).toHaveCount(1);
        await expect(question.getByRole('button', { name: /^Option 2:/ })).toBeDisabled();

        // Then by click.
        const tryAnother = dialog.getByRole('button', { name: 'Try another' });
        await expect(tryAnother).toBeFocused();
        await tryAnother.click();
        await expect(result).toHaveCount(0);
        await question.getByRole('button', { name: /^Option 1:/ }).click();
        await expect(result).toBeVisible();
        await expect(question.locator('[data-correct="true"]')).toHaveCount(1);

        await dialog.getByRole('button', { name: 'Done' }).click();
        await expect(practiceButton).toBeFocused();

        expect(new URL(page.url()).pathname).toBe('/');
        expect(new URL(page.url()).search).toBe('');
        expect(await page.evaluate(() => window.history.length)).toBe(historyLength);
        expect(await page.evaluate(() => window.sessionStorage.getItem('lingocat:session'))).toBeNull();
        await expect(dialog).toBeVisible();
    });

    for (const game of [
        { mode: 'match', random: 0, prompt: 'Which phrase means…', photo: 1, optionPhotos: 0 },
        { mode: 'reading', random: 0.5, prompt: 'How do you read this?', photo: 1, optionPhotos: 0 },
        // As in the quiz, Phrase-to-Meaning answers are cat photos with their translations.
        { mode: 'meaning', random: 0.99, prompt: 'What does this mean?', photo: 0, optionPhotos: 4 },
    ]) {
        test(`Practice hides the answer until it is answered: "${game.prompt}"`, async ({ page }) => {
            await gotoHome(page);
            const dialog = await openGallery(page);
            await cardButtons(page).filter({ hasText: PLEASE_TEXT }).click();

            const inspector = dialog.getByRole('group', { name: 'Card details' });
            const question = dialog.getByRole('group', { name: 'Practice question' });
            const stats = dialog.getByRole('region', { name: 'Memory stats' });
            await expect(stats).toBeVisible();

            await forceNextRandom(page, game.random);
            await dialog.getByRole('button', { name: 'Practice this card' }).click();
            await expect(question).toBeFocused();
            await expect(question).toContainText(game.prompt);
            await expect(question.getByRole('group', { name: 'Answer options' }).locator('img')).toHaveCount(
                game.optionPhotos,
            );
            await captureState(page, `story-11-practice-${game.mode}-unanswered`);

            // Nothing outside the question gives the answer away; the photo stays only as the prompt's cue.
            await expect(stats).toHaveCount(0);
            const hidden = await detailsOutsideQuestion(inspector);
            expect(hidden.text).not.toContain(PLEASE_TEXT);
            expect(hidden.text).not.toContain(PLEASE_READING);
            expect(hidden.text).not.toContain('Please');
            expect(hidden.images).toBe(game.photo);
            await expect(dialog.getByRole('group', { name: 'Correct answer' })).toHaveCount(0);

            // Answering reveals the card's phrases with the reading aid.
            await page.keyboard.press('1');
            await expect(dialog.getByText(/^(Correct!|Not quite)$/)).toBeVisible();
            const answer = dialog.getByRole('group', { name: 'Correct answer' });
            await expect(answer).toContainText(PLEASE_TEXT);
            await expect(answer).toContainText(PLEASE_READING);
            await expect(answer).toContainText('Please');
            await expect(stats).toHaveCount(0);

            // Done brings back the full card.
            await dialog.getByRole('button', { name: 'Done' }).click();
            await expect(dialog.getByRole('button', { name: 'Practice this card' })).toBeFocused();
            await expect(stats).toBeVisible();
            const restored = await detailsOutsideQuestion(inspector);
            expect(restored.text).toContain(PLEASE_TEXT);
            expect(restored.text).toContain('Please');
            expect(restored.images).toBe(1);
        });
    }

    test('re-renders from F or the inline toggle never steal focus from Practice', async ({ page }) => {
        await gotoHome(page);
        const dialog = await openGallery(page);
        await cardButtons(page).filter({ hasText: PLEASE_TEXT }).click();

        const inspector = dialog.getByRole('group', { name: 'Card details' });
        const question = dialog.getByRole('group', { name: 'Practice question' });
        const toggle = dialog.getByRole('switch', { name: /Furigana/ });
        const result = dialog.getByText(/^(Correct!|Not quite)$/);
        await expect(inspector).toBeFocused();

        // The inline toggle keeps focus on itself after the app re-renders.
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-checked', 'false');
        await expect(toggle).toBeFocused();
        await expect(inspector).not.toBeFocused();

        // F mid-question re-renders the app; the question keeps focus, so 1-4 still answer.
        await dialog.getByRole('button', { name: 'Practice this card' }).click();
        await expect(question).toBeFocused();
        await page.keyboard.press('f');
        await expect(toggle).toHaveAttribute('aria-checked', 'true');
        await page.keyboard.press('f');
        await expect(toggle).toHaveAttribute('aria-checked', 'false');
        await expect(question).toBeFocused();
        await expect(inspector).not.toBeFocused();
        await expect(result).toHaveCount(0);

        await page.keyboard.press('3');
        await expect(result).toBeVisible();
        await expect(question.locator('[data-correct="true"]')).toHaveCount(1);
        await expect(inspector).not.toBeFocused();

        // Leaving the inspector still refocuses the inspected card.
        await dialog.getByRole('button', { name: 'Back to list' }).click();
        await expect(cardButtons(page).filter({ hasText: PLEASE_TEXT })).toBeFocused();
    });

    test('Escape returns from the inspector to the list, then closes and refocuses Vocabulary', async ({ page }) => {
        await gotoHome(page);
        const dialog = await openGallery(page);

        const third = cardButtons(page).nth(2);
        await third.click();
        await expect(dialog.getByRole('region', { name: 'Memory stats' })).toBeVisible();

        await page.keyboard.press('Escape');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('region', { name: 'Memory stats' })).toHaveCount(0);
        await expect(third).toBeFocused();

        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(vocabularyButton(page)).toBeFocused();
        expect(new URL(page.url()).search).toBe('');
    });

    test('Back to list refocuses the card, and the close button refocuses Vocabulary', async ({ page }) => {
        await gotoHome(page);
        const dialog = await openGallery(page);

        const second = cardButtons(page).nth(1);
        await second.click();
        await dialog.getByRole('button', { name: 'Back to list' }).click();
        await expect(second).toBeFocused();

        await dialog.getByRole('button', { name: 'Close' }).click();
        await expect(dialog).toHaveCount(0);
        await expect(vocabularyButton(page)).toBeFocused();
    });

    test('a backdrop click closes the dialog', async ({ page }) => {
        await gotoHome(page);
        const dialog = await openGallery(page);
        const viewport = page.viewportSize();
        expect(viewport).not.toBeNull();
        if (!viewport) return;

        await page.mouse.click(4, Math.round(viewport.height / 2));
        await expect(dialog).toHaveCount(0);
        await expect(vocabularyButton(page)).toBeFocused();
    });

    test('a text selection dragged out onto the backdrop keeps the dialog open', async ({ page }) => {
        await gotoHome(page);
        const dialog = await openGallery(page);
        const viewport = page.viewportSize();
        const title = await dialog.getByRole('heading', { name: LEVEL_1_TITLE }).boundingBox();
        expect(viewport).not.toBeNull();
        expect(title).not.toBeNull();
        if (!viewport || !title) return;

        // Press on the title, drag left past the panel's edge and release over the backdrop.
        await page.mouse.move(title.x + title.width - 4, title.y + title.height / 2);
        await page.mouse.down();
        await page.mouse.move(4, title.y + title.height / 2, { steps: 8 });
        await page.mouse.up();
        await expect(dialog).toBeVisible();

        // A plain backdrop tap still closes it.
        await page.mouse.click(4, Math.round(viewport.height / 2));
        await expect(dialog).toHaveCount(0);
        await expect(vocabularyButton(page)).toBeFocused();
    });

    test('a gallery whose level another tab removed closes itself and leaves focus on Home', async ({
        page,
        context,
    }) => {
        await gotoHome(page);
        await vocabularyButton(page, LEVEL_2).click();
        const dialog = gallery(page, 'Lost Cat Travel');
        await expect(dialog).toBeVisible();

        // English → Spanish only has Level 1, so switching the pair in another tab removes Level 2.
        const other = await context.newPage();
        await gotoHome(other);
        await other.evaluate(() => {
            const settings = JSON.parse(window.localStorage.getItem('lingocat:settings') ?? '{}');
            window.localStorage.setItem(
                'lingocat:settings',
                JSON.stringify({ ...settings, sourceLang: 'en', targetLang: 'es' }),
            );
        });
        await other.close();

        await page.bringToFront();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Your path' })).toBeFocused();
    });

    test('level buttons keep their labels on one line at 375px', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 740 });
        await gotoHome(page);
        // Buttons that share a row stretch to the tallest, so count lines from each button's own box.
        const buttons = page.getByRole('list', { name: 'Level path' }).getByRole('button');
        await expect(buttons.filter({ hasText: 'Vocabulary (8)' })).toHaveCount(3);
        for (const button of await buttons.all()) {
            const lines = await button.evaluate((el) => {
                const style = getComputedStyle(el);
                const content = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
                return Math.floor(content / parseFloat(style.lineHeight));
            });
            expect(lines, await button.innerText()).toBe(1);
        }
    });

    test('nothing in the dialog overflows horizontally at 375px', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 740 });
        await gotoHome(page);
        const dialog = await openGallery(page);
        expect(await overflowingElements(dialog)).toEqual([]);

        const count = await cardButtons(page).count();
        for (let i = 0; i < count; i++) {
            await cardButtons(page).nth(i).click();
            await dialog.getByRole('button', { name: 'Practice this card' }).click();
            await expect(dialog.getByRole('group', { name: 'Practice question' })).toBeVisible();
            expect(await overflowingElements(dialog), `card ${i + 1}`).toEqual([]);
            await dialog.getByRole('button', { name: 'Back to list' }).click();
        }

        const pageOverflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(pageOverflow).toBeLessThanOrEqual(0);
    });

    for (const pair of [
        { sourceLang: 'vi', targetLang: 'ja', title: 'Mèo chào hỏi & cơ bản' },
        { sourceLang: 'en', targetLang: 'vi', title: LEVEL_1_TITLE },
    ]) {
        test(`Vietnamese ${pair.sourceLang}-${pair.targetLang} content wraps at 375px`, async ({ page }) => {
            await seedSettings(page, { sourceLang: pair.sourceLang, targetLang: pair.targetLang });
            await page.setViewportSize({ width: 375, height: 740 });
            await gotoHome(page);
            await expect(page.getByLabel('I speak')).toHaveValue(pair.sourceLang);
            await expect(page.getByLabel("I'm learning")).toHaveValue(pair.targetLang);

            const dialog = await openGallery(page, pair.title);
            await expect(dialog).toContainText(/Xin chào|Tôi không hiểu/);
            expect(await overflowingElements(dialog), 'list').toEqual([]);

            const count = await cardButtons(page, pair.title).count();
            for (let i = 0; i < count; i++) {
                await cardButtons(page, pair.title).nth(i).click();
                await expect(dialog.getByRole('region', { name: 'Memory stats' })).toBeVisible();
                expect(await overflowingElements(dialog), `inspector ${i + 1}`).toEqual([]);

                await dialog.getByRole('button', { name: 'Practice this card' }).click();
                await expect(dialog.getByRole('group', { name: 'Practice question' })).toBeFocused();
                await page.keyboard.press('1');
                await expect(dialog.getByText(/^(Correct!|Not quite)$/)).toBeVisible();
                expect(await overflowingElements(dialog), `answered practice ${i + 1}`).toEqual([]);

                await dialog.getByRole('button', { name: 'Back to list' }).click();
            }

            const pageOverflow = await page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            expect(pageOverflow).toBeLessThanOrEqual(0);
        });
    }

    test('the list and inspector render in the Dark theme', async ({ page }) => {
        await seedSettings(page, { theme: 'dark' });
        await gotoHome(page);
        await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/);
        await expect(
            page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' }),
        ).toBeChecked();

        const dialog = await openGallery(page);
        await expectOnScreen(dialog.getByRole('list', { name: `${LEVEL_1_TITLE} cards` }), { partly: true });
        await expectOnScreen(cardButtons(page).first().locator('[data-stage="new"]'));

        await cardButtons(page).first().click();
        const inspector = dialog.getByRole('group', { name: 'Card details' });
        const photo = inspector.locator('img').first();
        await expectOnScreen(photo);
        await expect
            .poll(() => photo.evaluate((img) => img instanceof HTMLImageElement && img.naturalWidth > 0))
            .toBe(true);

        const stats = inspector.getByRole('region', { name: 'Memory stats' });
        await expectOnScreen(stats);
        await expectOnScreen(stats.getByRole('heading', { name: 'Not yet introduced' }));
        await expectOnScreen(stats.locator('[data-stage="new"]'));
        await expect(page.locator('html')).toHaveClass(/(^|\s)dark(\s|$)/);
    });
});
