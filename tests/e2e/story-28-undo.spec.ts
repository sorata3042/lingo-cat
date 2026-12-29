import type { Page } from '@playwright/test';

import { captureState, expect, expectHome, gotoHome, LEVEL_1, levelCard, quizSummary, test } from './fixtures';

const PROGRESS_KEY = 'lingocat:progress';
const SESSION_KEY = 'lingocat:session';
const ANNOUNCEMENT = 'Answer undone. Choose again.';
const DAY = 24 * 60 * 60 * 1000;

/** The 8 card slugs of Level 1 (content/levels/greetings.json). */
const LEVEL_1_SLUGS = ['hello', 'thank-you', 'excuse-me', 'yes', 'no', 'please', 'dont-understand', 'good-morning'];

interface StoredQuestion {
    card: { id: string; source: { text: string } };
    mode: 'match' | 'reading' | 'meaning';
    correctIndex: number;
    isRetry: boolean;
    options: { text: string }[];
}

interface StoredQuiz {
    queue: StoredQuestion[];
    index: number;
    selected: number | null;
    hint?: { eliminated: number[] };
    graded?: { reviewedAt: string };
    results: { correct: boolean }[];
}

interface StoredProgress {
    dueDate: string;
    lastReviewedAt: string;
    repetitions: number;
    lapses: number;
}

async function storedQuiz(page: Page): Promise<StoredQuiz> {
    const raw = await page.evaluate((key) => window.sessionStorage.getItem(key), SESSION_KEY);
    expect(raw, 'stored session').not.toBeNull();
    const session = JSON.parse(raw ?? '{}') as { quiz?: StoredQuiz };
    expect(session.quiz, 'stored quiz').toBeDefined();
    return session.quiz as StoredQuiz;
}

const rawProgress = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), PROGRESS_KEY);

async function currentQuestion(page: Page): Promise<StoredQuestion> {
    const { queue, index } = await storedQuiz(page);
    return queue[index];
}

/** The stored en->ja progress of a card, plus the seconds from its review to its next due date. */
async function progressOf(page: Page, cardId: string): Promise<StoredProgress & { gap: number }> {
    const all = JSON.parse((await rawProgress(page)) ?? '{}') as Record<string, StoredProgress>;
    const entry = all[`en->ja:${cardId}`];
    expect(entry, `progress of ${cardId}`).toBeDefined();
    return { ...entry, gap: (Date.parse(entry.dueDate) - Date.parse(entry.lastReviewedAt)) / 1000 };
}

const answerGroup = (page: Page) => page.getByRole('group', { name: 'Answer options' });
const optionButtons = (page: Page) => answerGroup(page).getByRole('button');
const enabledOptions = (page: Page) => answerGroup(page).getByRole('button', { disabled: false });
const gotIt = (page: Page) => page.getByRole('button', { name: /^Got it/ });
const undoButton = (page: Page) => page.getByRole('button', { name: /^Undo/ });
const announcement = (page: Page) => page.getByTestId('undo-announcement');

/** Click the right option or a wrong one that is still enabled; doesn't advance. */
async function answer(page: Page, correct: boolean): Promise<void> {
    const { queue, index, hint } = await storedQuiz(page);
    const { correctIndex, options } = queue[index];
    const wrong = options.findIndex((_, i) => i !== correctIndex && !hint?.eliminated.includes(i));
    await optionButtons(page)
        .nth(correct ? correctIndex : wrong)
        .click();
    await expect(gotIt(page)).toBeVisible();
}

/** Click Undo and wait for the question to be open again. */
async function undo(page: Page): Promise<void> {
    await undoButton(page).click();
    await expectReopened(page);
}

async function expectReopened(page: Page): Promise<void> {
    await expect(gotIt(page)).toHaveCount(0);
    await expect(undoButton(page)).toHaveCount(0);
    await expect(announcement(page)).toHaveText(ANNOUNCEMENT);
    expect((await storedQuiz(page)).selected).toBeNull();
}

/** What the learner (and a screen reader) can tell about the question, the Undo announcement aside. */
async function questionSnapshot(page: Page) {
    const options = await optionButtons(page).evaluateAll((buttons) =>
        buttons.map((b) => ({
            text: b.textContent,
            label: b.getAttribute('aria-label'),
            className: b.className,
            attributes: b.getAttributeNames().sort(),
        })),
    );
    const outside = await page.evaluate(() => {
        const main = document.querySelector('main')?.cloneNode(true) as HTMLElement;
        main.querySelector('[data-testid="undo-announcement"]')?.remove();
        main.querySelector('[aria-label="Answer options"]')?.remove();
        const labels = Array.from(main.querySelectorAll('[alt], [aria-label], [title]'), (el) =>
            ['alt', 'aria-label', 'title'].map((name) => el.getAttribute(name) ?? '').join('|'),
        );
        return [main.textContent, ...labels];
    });
    return { options, outside };
}

async function startQuiz(page: Page): Promise<void> {
    await gotoHome(page);
    await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
    await expect(optionButtons(page)).toHaveCount(4);
}

/** Answer everything still open right and advance, up to the summary. */
async function finishRight(page: Page): Promise<void> {
    for (let step = 0; step < 20; step++) {
        await expect(quizSummary(page).or(answerGroup(page))).toBeVisible();
        if (await quizSummary(page).isVisible()) return;
        if (!(await gotIt(page).isVisible())) await answer(page, true);
        await gotIt(page).click();
    }
    throw new Error('the quiz never reached its summary');
}

/** `lingocat:progress` JSON with every Level 1 card reviewed, overdue and without lapses. */
function reviewedProgress(lapses = 0): string {
    const reviewed = new Date(Date.now() - 3 * DAY).toISOString();
    const due = new Date(Date.now() - 2 * DAY).toISOString();
    const entries = LEVEL_1_SLUGS.map((slug) => [
        `en->ja:${slug}-cat-01`,
        {
            pairKey: 'en->ja',
            cardId: `${slug}-cat-01`,
            dueDate: due,
            intervalDays: 1,
            easeFactor: 5,
            repetitions: 3,
            lastReviewedAt: reviewed,
            lapses,
            fsrs: {
                stability: 1,
                stabilityFast: 1,
                difficulty: 5,
                state: 2,
                scheduleStatus: 'review',
                learningStep: 0,
                dueAt: due,
                lastReviewAt: reviewed,
            },
        },
    ]);
    return JSON.stringify(Object.fromEntries(entries));
}

/** `lingocat:progress` JSON with one overdue card that a `Good` review takes past the mastery interval. */
function nearlyMasteredProgress(): string {
    const reviewed = new Date(Date.now() - 12 * DAY).toISOString();
    const due = new Date(Date.now() - 2 * DAY).toISOString();
    return JSON.stringify({
        'en->ja:hello-cat-01': {
            pairKey: 'en->ja',
            cardId: 'hello-cat-01',
            dueDate: due,
            intervalDays: 10,
            easeFactor: 5,
            repetitions: 3,
            lastReviewedAt: reviewed,
            lapses: 0,
            fsrs: {
                stability: 5,
                stabilityFast: 5,
                difficulty: 5,
                state: 2,
                scheduleStatus: 'review',
                learningStep: 0,
                dueAt: due,
                lastReviewAt: reviewed,
            },
        },
    });
}

async function seedProgress(page: Page, value: string): Promise<void> {
    await page.addInitScript(
        ([key, v]) => {
            if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, v);
        },
        [PROGRESS_KEY, value],
    );
}

test.describe('Undo a misclicked answer', () => {
    test('a slip, Undo, then the right answer counts as one Good review and a first-try success', async ({ page }) => {
        await startQuiz(page);
        const question = await currentQuestion(page);
        await expect(undoButton(page)).toHaveCount(0);
        const open = await questionSnapshot(page);

        await answer(page, false);
        await expect(page.getByText('Not quite!')).toBeVisible();
        await expect(undoButton(page)).toBeVisible();
        // "Got it" stays the primary action.
        await expect(gotIt(page)).toBeFocused();
        expect((await storedQuiz(page)).queue).toHaveLength(9);
        await captureState(page, 'story-28-answered');

        await undo(page);
        // Exactly the question as it was first asked: same options, same order, no colours, marks or feedback.
        expect(await questionSnapshot(page)).toEqual(open);
        await expect(page.locator('[data-correct]')).toHaveCount(0);
        await expect(page.getByText(/Purr-fect!|Not quite!/)).toHaveCount(0);
        await expect(enabledOptions(page)).toHaveCount(4);
        await expect(answerGroup(page)).toBeFocused();
        const reopened = await storedQuiz(page);
        expect(reopened.queue).toHaveLength(8);
        expect(reopened.results).toEqual([]);
        await captureState(page, 'story-28-reopened');

        await answer(page, true);
        await expect(announcement(page)).toHaveText('');
        const progress = await progressOf(page, question.card.id);
        expect(progress.repetitions).toBe(1);
        expect(progress.lapses).toBe(0);
        expect(progress.gap).toBeGreaterThanOrEqual(590);
        expect(progress.gap).toBeLessThanOrEqual(660);

        await gotIt(page).click();
        await expect(undoButton(page)).toHaveCount(0);
        for (let i = 1; i < 8; i++) {
            expect((await currentQuestion(page)).isRetry).toBe(false);
            await answer(page, true);
            await gotIt(page).click();
        }
        // No "Second chance" was left behind.
        await expect(page.getByRole('heading', { name: 'Flawless, cool cat!' })).toBeVisible();
        await expect(page.getByText('8 of 8 correct on the first try')).toBeVisible();
        await expect(page.getByRole('group', { name: 'Session stats' })).toContainText(
            /100%\s*first try\s*8\s*in a row/,
        );
        await expect(undoButton(page)).toHaveCount(0);
        await page.keyboard.press('z');
        await expect(quizSummary(page)).toBeVisible();
    });

    test('a photo-grid question reopens without showing its answer', async ({ page }) => {
        await startQuiz(page);
        for (let i = 0; (await currentQuestion(page)).mode !== 'meaning'; i++) {
            expect(i, 'no Phrase-to-Meaning question').toBeLessThan(7);
            await answer(page, true);
            await gotIt(page).click();
        }
        const open = await questionSnapshot(page);
        await answer(page, false);
        await undo(page);
        expect(await questionSnapshot(page)).toEqual(open);
        await expect(page.locator('[data-correct]')).toHaveCount(0);
    });

    test('a right answer undone and then missed counts as one Again and queues one re-ask', async ({ page }) => {
        await startQuiz(page);
        const question = await currentQuestion(page);
        await answer(page, true);
        await undo(page);
        await answer(page, false);

        const progress = await progressOf(page, question.card.id);
        expect(progress.repetitions).toBe(1);
        expect(progress.gap).toBeLessThanOrEqual(60);
        const quiz = await storedQuiz(page);
        expect(quiz.queue).toHaveLength(9);
        expect(quiz.results).toHaveLength(1);
        expect(quiz.results[0].correct).toBe(false);
    });

    test('repeated undos never add repetitions or lapses', async ({ page }) => {
        await seedProgress(page, reviewedProgress());
        await startQuiz(page);
        const { card } = await currentQuestion(page);
        for (let round = 0; round < 3; round++) {
            await answer(page, false);
            const missed = await progressOf(page, card.id);
            expect([missed.repetitions, missed.lapses]).toEqual([4, 1]);
            await undo(page);
            expect((await storedQuiz(page)).queue).toHaveLength(8);
        }
        await answer(page, true);
        const progress = await progressOf(page, card.id);
        expect([progress.repetitions, progress.lapses]).toEqual([4, 0]);
        expect(progress.gap).toBeGreaterThan(DAY / 1000);
        expect((await storedQuiz(page)).results).toHaveLength(1);
    });

    for (const finalCorrect of [true, false]) {
        const name = finalCorrect ? 'right again counts it once' : 'then missed does not count it';
        test(`Review: a mastering answer undone, ${name} as newly mastered`, async ({ page }) => {
            await seedProgress(page, nearlyMasteredProgress());
            await gotoHome(page);
            await page.getByRole('button', { name: 'Review All Due (1)' }).click();
            await expect(page).toHaveURL(/view=review/);
            await expect(optionButtons(page)).toHaveCount(4);

            await answer(page, true);
            await undo(page);
            await answer(page, finalCorrect);
            await gotIt(page).click();
            if (!finalCorrect) {
                await expect(page.getByText('Second chance', { exact: true })).toBeVisible();
                await answer(page, true);
                await gotIt(page).click();
            }

            await expect(quizSummary(page)).toBeVisible();
            const stats = page.getByRole('group', { name: 'Session stats' });
            await expect(stats).toContainText('reviewed');
            if (finalCorrect) await expect(stats).toContainText(/1\s*newly mastered/);
            else await expect(stats).not.toContainText('newly mastered');
            await expect(page.getByText('Mastered', { exact: true })).toHaveCount(finalCorrect ? 1 : 0);
        });
    }

    test('a used Cat Paw hint stays used, and the right answer is still graded Hard', async ({ page }) => {
        await startQuiz(page);
        const { card } = await currentQuestion(page);
        await page.keyboard.press('h');
        await expect(enabledOptions(page)).toHaveCount(2);
        const eliminated = (await storedQuiz(page)).hint?.eliminated;

        await answer(page, false);
        await undo(page);
        await expect(enabledOptions(page)).toHaveCount(2);
        await expect(page.locator('[data-removed="true"]')).toHaveCount(2);
        expect((await storedQuiz(page)).hint?.eliminated).toEqual(eliminated);
        await captureState(page, 'story-28-reopened-hint');

        await answer(page, true);
        await expect(page.getByText('Claw-sisted! (Marked as Hard)')).toBeVisible();
        const progress = await progressOf(page, card.id);
        expect(progress.repetitions).toBe(1);
        expect(progress.gap).toBeGreaterThan(60);
        expect(progress.gap).toBeLessThan(590);
    });

    test('Undo works after a reload, both before and after it is used', async ({ page }) => {
        await startQuiz(page);
        const { card } = await currentQuestion(page);
        await answer(page, false);

        await page.reload();
        await undo(page);
        await page.reload();
        await expect(enabledOptions(page)).toHaveCount(4);
        await expect(gotIt(page)).toHaveCount(0);
        expect((await storedQuiz(page)).graded).toBeDefined();

        await answer(page, true);
        const progress = await progressOf(page, card.id);
        expect([progress.repetitions, progress.lapses]).toEqual([1, 0]);
        expect(progress.gap).toBeGreaterThanOrEqual(590);
    });

    test('an answered question saved without its earlier progress offers no Undo', async ({ page }) => {
        await startQuiz(page);
        await answer(page, false);
        await page.evaluate((key) => {
            const session = JSON.parse(window.sessionStorage.getItem(key) ?? '{}') as { quiz: { graded?: unknown } };
            delete session.quiz.graded;
            window.sessionStorage.setItem(key, JSON.stringify(session));
        }, SESSION_KEY);
        await page.reload();
        await expect(gotIt(page)).toBeVisible();
        await expect(undoButton(page)).toHaveCount(0);
        await page.keyboard.press('z');
        await expect(gotIt(page)).toBeVisible();
    });

    test('Z, Ctrl+Z and Cmd+Z undo; other modifiers do not', async ({ page }) => {
        await startQuiz(page);
        /** Dispatch a key; true when the app left the browser's default alone. */
        const press = (init: { key: string; ctrlKey?: boolean }) =>
            page.evaluate(
                (options) =>
                    window.dispatchEvent(new KeyboardEvent('keydown', { ...options, bubbles: true, cancelable: true })),
                init,
            );

        // Nothing to undo yet: the browser keeps Ctrl+Z.
        expect(await press({ key: 'z', ctrlKey: true })).toBe(true);

        for (const keys of ['z', 'Control+z', 'Meta+z']) {
            await answer(page, false);
            await page.keyboard.press(keys);
            await expectReopened(page);
        }

        await answer(page, false);
        for (const keys of ['Shift+Z', 'Control+Shift+Z', 'Alt+z', 'Control+Alt+z']) {
            await page.keyboard.press(keys);
            await expect(gotIt(page), keys).toBeVisible();
        }
        // Plain shortcuts still ignore modifiers.
        await page.keyboard.press('Control+Enter');
        await expect(gotIt(page)).toBeVisible();

        // Enter on the focused Undo button presses it rather than advancing.
        await undoButton(page).focus();
        await page.keyboard.press('Enter');
        await expectReopened(page);
        expect((await storedQuiz(page)).index).toBe(0);
    });

    test('keys landing together never grade twice, or advance an undone question', async ({ page }) => {
        await startQuiz(page);
        const { card, correctIndex } = await currentQuestion(page);
        /** Several keys in one task, so React may not re-render in between. */
        const burst = (keys: string[]) =>
            page.evaluate((list) => {
                for (const key of list) {
                    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
                }
            }, keys);

        await answer(page, false);
        await burst(['z', 'z', 'Enter']);
        await expectReopened(page);
        const reopened = await storedQuiz(page);
        expect([reopened.index, reopened.selected, reopened.results]).toEqual([0, null, []]);

        await burst([String(correctIndex + 1), String(correctIndex + 1)]);
        await expect(gotIt(page)).toBeVisible();
        const quiz = await storedQuiz(page);
        expect([quiz.index, quiz.results.length]).toEqual([0, 1]);
        expect((await progressOf(page, card.id)).repetitions).toBe(1);

        await burst(['Enter', 'z', 'Enter']);
        await expect(undoButton(page)).toHaveCount(0);
        const next = await storedQuiz(page);
        expect([next.index, next.selected, next.results.length]).toEqual([1, null, 1]);
    });

    test('leaving after Undo keeps the first grade', async ({ page }) => {
        await startQuiz(page);
        const { card } = await currentQuestion(page);
        await answer(page, false);
        const graded = await rawProgress(page);
        await undo(page);
        expect(await rawProgress(page)).toBe(graded);

        await page.keyboard.press('Escape');
        await expectHome(page);
        expect(await rawProgress(page)).toBe(graded);
        const progress = await progressOf(page, card.id);
        expect(progress.repetitions).toBe(1);
        expect(progress.gap).toBeLessThanOrEqual(60);
    });

    test('a "Second chance" question can be undone without ever grading', async ({ page }) => {
        await startQuiz(page);
        await answer(page, false);
        await gotIt(page).click();
        for (let step = 0; step < 8 && !(await currentQuestion(page)).isRetry; step++) {
            await answer(page, true);
            await gotIt(page).click();
        }
        await expect(page.getByText('Second chance', { exact: true })).toBeVisible();
        const progress = await rawProgress(page);
        const results = (await storedQuiz(page)).results;

        for (const correct of [false, true]) {
            await answer(page, correct);
            await undo(page);
            const quiz = await storedQuiz(page);
            expect(quiz.queue).toHaveLength(9);
            expect(quiz.results).toEqual(results);
        }
        await answer(page, true);
        expect(await rawProgress(page)).toBe(progress);
    });

    test('Tough Cats: Undo takes back the answer and its re-ask, and never grades', async ({ page }) => {
        await seedProgress(page, reviewedProgress(9));
        await gotoHome(page);
        const progress = await rawProgress(page);
        await page.getByRole('button', { name: 'Tough Cats (8)' }).click();
        await expect(optionButtons(page)).toHaveCount(4);

        await answer(page, false);
        expect((await storedQuiz(page)).queue).toHaveLength(9);
        await undo(page);
        const quiz = await storedQuiz(page);
        expect(quiz.queue).toHaveLength(8);
        expect(quiz.results).toEqual([]);

        await answer(page, true);
        expect((await storedQuiz(page)).results).toHaveLength(1);
        await gotIt(page).click();
        await finishRight(page);
        await expect(page.getByText('8 of 8 correct on the first try')).toBeVisible();
        await expect(undoButton(page)).toHaveCount(0);
        expect(await rawProgress(page)).toBe(progress);
    });

    test("the inspector's practice question has no Undo", async ({ page }) => {
        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Vocabulary (8)' }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('list').getByRole('button').first().click();
        await dialog.getByRole('button', { name: 'Practice this card' }).click();
        const practice = dialog.getByRole('group', { name: 'Practice question' });
        await practice.getByRole('button', { name: /^Option 1:/ }).click();
        await expect(dialog.getByRole('button', { name: 'Done' })).toBeVisible();
        await expect(undoButton(page)).toHaveCount(0);
        await page.keyboard.press('z');
        await expect(dialog.getByRole('button', { name: 'Done' })).toBeVisible();
    });
});
