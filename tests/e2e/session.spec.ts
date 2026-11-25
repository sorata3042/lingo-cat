import {
    expect,
    expectHome,
    finishQuiz,
    gotoHome,
    LEVEL_1,
    levelCard,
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
