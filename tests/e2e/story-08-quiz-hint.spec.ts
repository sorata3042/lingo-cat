import type { Page } from '@playwright/test';

import { captureState, expect, expectHome, gotoHome, LEVEL_1, levelCard, test } from './fixtures';

const PROGRESS_KEY = 'lingocat:progress';
const SESSION_KEY = 'lingocat:session';

type Mode = 'match' | 'reading' | 'meaning';

interface StoredQuestion {
    card: { id: string };
    mode: Mode;
    correctIndex: number;
    isRetry: boolean;
    options: { text: string }[];
}

interface StoredQuiz {
    queue: StoredQuestion[];
    index: number;
    selected: number | null;
    hint?: { eliminated: number[] };
    results: { correct: boolean; nextDue: string | null; reviewedAt: string | null }[];
}

interface StoredProgress {
    dueDate: string;
    lastReviewedAt: string;
}

async function storedQuiz(page: Page): Promise<StoredQuiz> {
    const raw = await page.evaluate((key) => window.sessionStorage.getItem(key), SESSION_KEY);
    expect(raw, 'stored session').not.toBeNull();
    const session = JSON.parse(raw ?? '{}') as { quiz?: StoredQuiz };
    expect(session.quiz, 'stored quiz').toBeDefined();
    return session.quiz as StoredQuiz;
}

/** The stored en->ja progress of one card, or undefined when it was never graded. */
async function storedProgress(page: Page, cardId: string): Promise<StoredProgress | undefined> {
    const raw = await page.evaluate((key) => window.localStorage.getItem(key), PROGRESS_KEY);
    const all = JSON.parse(raw ?? '{}') as Record<string, StoredProgress>;
    return all[`en->ja:${cardId}`];
}

/** Seconds between the review and the next due date: a new card is due in 1 min after Again, ~5.5 after Hard, 10 after Good. */
async function reviewGapSeconds(page: Page, cardId: string): Promise<number> {
    const progress = await storedProgress(page, cardId);
    expect(progress, `progress of ${cardId}`).toBeDefined();
    const { dueDate, lastReviewedAt } = progress as StoredProgress;
    return (Date.parse(dueDate) - Date.parse(lastReviewedAt)) / 1000;
}

const optionButtons = (page: Page) => page.getByRole('group', { name: 'Answer options' }).getByRole('button');
const enabledOptions = (page: Page) =>
    page.getByRole('group', { name: 'Answer options' }).getByRole('button', { disabled: false });
const hintButton = (page: Page) => page.getByRole('button', { name: /^Cat Paw (hint|used):/ });
const liveRegion = (page: Page) => page.locator('div.sr-only[aria-live="polite"]');
const gotIt = (page: Page) => page.getByRole('button', { name: /^Got it/ });
const clawsisted = (page: Page) => page.getByText('Claw-sisted! (Marked as Hard)');

/** Answer the open question right with a number key (no hint) and advance. */
async function answerRight(page: Page): Promise<void> {
    const { queue, index } = await storedQuiz(page);
    await page.keyboard.press(String(queue[index].correctIndex + 1));
    await gotIt(page).click();
}

/**
 * Start Level 1's quiz until it holds a first-try question of `mode` (reading needs a kanji card, so a quiz may
 * lack one), answer the questions before it right, and leave that question open. Returns it.
 */
async function openQuestionOfMode(page: Page, mode: Mode): Promise<StoredQuestion> {
    await gotoHome(page);
    for (let attempt = 0; attempt < 20; attempt++) {
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        await expect(optionButtons(page).first()).toBeVisible();
        const { queue } = await storedQuiz(page);
        const target = queue.findIndex((question) => question.mode === mode && !question.isRetry);
        if (target >= 0) {
            for (let i = 0; i < target; i++) await answerRight(page);
            const quiz = await storedQuiz(page);
            expect(quiz.index).toBe(target);
            await expect(optionButtons(page)).toHaveCount(4);
            return quiz.queue[target];
        }
        await page.keyboard.press('Escape');
        await expect.poll(() => new URL(page.url()).search).toBe('');
        await expectHome(page);
    }
    throw new Error(`no quiz with a ${mode} question in 20 tries`);
}

/** What an option looks like from outside its text: its classes and attribute names (never which one is right). */
async function optionShape(page: Page, index: number): Promise<string> {
    return optionButtons(page)
        .nth(index)
        .evaluate((el) => `${el.tagName} ${el.className} ${el.getAttributeNames().sort().join(',')}`);
}

/** Text of everything visible outside the answer options (labels and alt text included). */
async function textOutsideOptions(page: Page): Promise<string> {
    return page.evaluate(() => {
        const group = document.querySelector('[aria-label="Answer options"]');
        const parts: string[] = [];
        const walk = (node: Node) => {
            if (node === group) return;
            if (node instanceof HTMLElement && ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(node.tagName)) return;
            if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? '');
            if (node instanceof HTMLElement) {
                for (const attr of ['alt', 'aria-label', 'title']) {
                    const value = node.getAttribute(attr);
                    if (value) parts.push(value);
                }
            }
            node.childNodes.forEach(walk);
        };
        walk(document.body);
        return parts.join('\n');
    });
}

/** Use the hint with `H`, and check what it left behind. Returns the stored question's eliminated indices. */
async function useHintAndCheck(page: Page, question: StoredQuestion): Promise<number[]> {
    // Before use: the live region is already mounted (and silent), the button offers the hint.
    await expect(liveRegion(page)).toBeAttached();
    await expect(liveRegion(page)).toHaveText('');
    await expect(hintButton(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(hintButton(page)).toHaveAccessibleName(/removes 2 wrong answers, marks the card Hard/);
    await expect(enabledOptions(page)).toHaveCount(4);

    await page.keyboard.press('h');
    await expect(enabledOptions(page)).toHaveCount(2);

    const { hint, selected, results: resultsBefore } = await storedQuiz(page);
    expect(selected).toBeNull();
    const eliminated = hint?.eliminated ?? [];
    expect(eliminated).toHaveLength(2);
    expect(eliminated).not.toContain(question.correctIndex);

    // Exactly the removed options are disabled; they say so, and the two left look the same.
    const enabledIndices = [0, 1, 2, 3].filter((i) => !eliminated.includes(i));
    expect(enabledIndices).toContain(question.correctIndex);
    for (const i of eliminated) {
        await expect(optionButtons(page).nth(i)).toBeDisabled();
        await expect(optionButtons(page).nth(i)).toHaveAccessibleName(
            new RegExp(`^Option ${i + 1}: .* \\(removed by Cat Paw hint\\)$`),
        );
    }
    expect(await optionShape(page, enabledIndices[0])).toBe(await optionShape(page, enabledIndices[1]));
    for (const i of enabledIndices) {
        await expect(optionButtons(page).nth(i)).not.toHaveAttribute('data-correct');
        await expect(optionButtons(page).nth(i)).toHaveAccessibleName(new RegExp(`^Option ${i + 1}: [^(]*$`));
    }

    // The announcement names only what was removed, and nothing outside the options gives the answer away.
    const [a, b] = eliminated;
    await expect(liveRegion(page)).toHaveText(`Cat Paw hint: options ${a + 1} and ${b + 1} removed.`);
    await expect(hintButton(page)).toHaveAttribute('aria-disabled', 'true');
    // The name starts with the visible label, so voice control can find the button by what it says.
    await expect(hintButton(page)).toHaveText('Cat Paw used');
    await expect(hintButton(page)).toHaveAccessibleName(
        `Cat Paw used: options ${a + 1} and ${b + 1} removed, the card will be marked Hard if you get it right`,
    );
    const answerText = question.options[question.correctIndex].text;
    expect(await textOutsideOptions(page)).not.toContain(answerText);

    // Removed options ignore their number keys, and a second H changes nothing.
    for (const i of eliminated) await page.keyboard.press(String(i + 1));
    await page.keyboard.press('h');
    await hintButton(page).click({ force: true });
    const after = await storedQuiz(page);
    expect(after.selected).toBeNull();
    expect(after.hint?.eliminated).toEqual(eliminated);
    expect(after.results).toHaveLength(resultsBefore.length);
    await expect(enabledOptions(page)).toHaveCount(2);
    return eliminated;
}

/** Height of the blue band: the hint button must not change it, or the answers jump under the learner's finger. */
async function bandHeight(page: Page): Promise<number> {
    return page.getByTestId('session-band').evaluate((band) => band.getBoundingClientRect().height);
}

const MODES: { mode: Mode; layout: string }[] = [
    { mode: 'match', layout: 'stacked' },
    { mode: 'reading', layout: 'stacked' },
    { mode: 'meaning', layout: 'photos' },
];

test.describe('Cat Paw hint', () => {
    for (const { mode, layout } of MODES) {
        test(`${mode}: leaves 2 enabled options, grades a correct answer Hard and tags it`, async ({ page }) => {
            const question = await openQuestionOfMode(page, mode);
            await expect(hintButton(page)).toBeVisible();
            // The desktop hint line mentions H while the hint is available (it is hidden on small screens).
            const wide = await page.evaluate(() => window.matchMedia('(min-width: 640px)').matches);
            await expect(page.getByText(/for a Cat Paw hint/)).toHaveCount(1);
            if (wide) await expect(page.getByText(/for a Cat Paw hint/)).toBeVisible();

            await captureState(page, `story-08-hint-available-${layout}-${mode}`);
            const height = await bandHeight(page);
            await useHintAndCheck(page, question);
            expect(await bandHeight(page), 'band height once the hint is used').toBeCloseTo(height, 0);
            await captureState(page, `story-08-hint-${layout}-${mode}`);

            await page.keyboard.press(String(question.correctIndex + 1));
            await expect(page.getByText('Purr-fect!')).toBeVisible();
            await expect(clawsisted(page)).toBeVisible();
            await expect(page.getByText(/^Next review in /)).toBeVisible();
            // Hard on a new card: due sooner than after Good (10 min), later than after Again (1 min).
            const gap = await reviewGapSeconds(page, question.card.id);
            expect(gap).toBeGreaterThan(60);
            expect(gap).toBeLessThan(600);
            expect(Number.isFinite(gap)).toBe(true);
            // The removed options stay marked once answered.
            await expect(page.locator('[data-removed="true"]')).toHaveCount(2);
            if (mode === 'match') await captureState(page, 'story-08-claw-sisted');
            // The hint button keeps its place (so the band doesn't shift), in its used state.
            await expect(hintButton(page)).toHaveAttribute('aria-disabled', 'true');
            expect(await bandHeight(page), 'band height once answered').toBeCloseTo(height, 0);
        });
    }

    for (const { mode, layout } of MODES.filter(({ mode }) => mode !== 'reading')) {
        test(`dark theme (${layout}): the button, the hinted question and the tag`, async ({ page }) => {
            await page.emulateMedia({ colorScheme: 'dark' });
            const question = await openQuestionOfMode(page, mode);
            await expect(page.locator('html')).toHaveClass(/(^| )dark( |$)/);
            await captureState(page, `story-08-dark-hint-available-${layout}`);

            await page.keyboard.press('h');
            await expect(enabledOptions(page)).toHaveCount(2);
            await captureState(page, `story-08-dark-hint-${layout}`);

            await page.keyboard.press(String(question.correctIndex + 1));
            await expect(clawsisted(page)).toBeVisible();
            await captureState(page, `story-08-dark-claw-sisted-${layout}`);
        });
    }

    test('without a hint a correct answer is graded Good and has no tag', async ({ page }) => {
        const question = await openQuestionOfMode(page, 'match');
        await page.keyboard.press(String(question.correctIndex + 1));
        await expect(page.getByText('Purr-fect!')).toBeVisible();
        await expect(clawsisted(page)).toHaveCount(0);
        expect(await reviewGapSeconds(page, question.card.id)).toBeGreaterThanOrEqual(600);
    });

    test('a wrong hinted answer is graded Again, has no tag and queues a retry without a hint', async ({ page }) => {
        const question = await openQuestionOfMode(page, 'match');
        const eliminated = await useHintAndCheck(page, question);
        const wrong = [0, 1, 2, 3].find((i) => i !== question.correctIndex && !eliminated.includes(i)) ?? 0;
        const before = await storedQuiz(page);

        await page.keyboard.press(String(wrong + 1));
        await expect(page.getByText('Not quite!')).toBeVisible();
        await expect(clawsisted(page)).toHaveCount(0);
        expect(await reviewGapSeconds(page, question.card.id)).toBeLessThanOrEqual(60);
        const answered = await storedQuiz(page);
        expect(answered.queue).toHaveLength(before.queue.length + 1);
        expect(answered.hint?.eliminated).toEqual(eliminated);
        expect(answered.results.at(-1)?.correct).toBe(false);

        // The next questions are fresh; the retry waits at the end, ungraded and with no hint to use.
        await gotIt(page).click();
        for (let step = 0; step < 12; step++) {
            const { queue, index, hint } = await storedQuiz(page);
            expect(hint).toBeUndefined();
            if (queue[index].isRetry) break;
            await answerRight(page);
        }
        const { queue, index } = await storedQuiz(page);
        expect(queue[index].isRetry).toBe(true);
        expect(queue[index].card.id).toBe(question.card.id);
        await expect(page.getByText('Second chance', { exact: true })).toBeVisible();
        await expect(hintButton(page)).toHaveCount(0);
        await expect(page.getByText('for a Cat Paw hint')).toHaveCount(0);
        await page.keyboard.press('h');
        await expect(enabledOptions(page)).toHaveCount(4);
        expect((await storedQuiz(page)).hint).toBeUndefined();
    });

    test('a reload keeps the hint mid-question and after answering, with its Hard grade', async ({ page }) => {
        const question = await openQuestionOfMode(page, 'meaning');
        const eliminated = await useHintAndCheck(page, question);
        const answerText = question.options[question.correctIndex].text;

        await page.reload();
        await expect(optionButtons(page)).toHaveCount(4);
        await expect(enabledOptions(page)).toHaveCount(2);
        for (const i of eliminated) await expect(optionButtons(page).nth(i)).toBeDisabled();
        await expect(hintButton(page)).toHaveAttribute('aria-disabled', 'true');
        expect((await storedQuiz(page)).hint?.eliminated).toEqual(eliminated);
        expect(await textOutsideOptions(page)).not.toContain(answerText);
        // Still used: another H after the reload does nothing.
        await page.keyboard.press('h');
        expect((await storedQuiz(page)).hint?.eliminated).toEqual(eliminated);

        await page.keyboard.press(String(question.correctIndex + 1));
        await expect(clawsisted(page)).toBeVisible();
        const tagged = await page.getByText(/^Next review in /).textContent();
        const gap = await reviewGapSeconds(page, question.card.id);
        expect(gap).toBeGreaterThan(60);
        expect(gap).toBeLessThan(600);

        await page.reload();
        await expect(clawsisted(page)).toBeVisible();
        await expect(page.getByText(/^Next review in /)).toHaveText(tagged ?? '');
        await expect(enabledOptions(page)).toHaveCount(0);
        for (const i of eliminated) await expect(optionButtons(page).nth(i)).toHaveAttribute('data-removed', 'true');
        expect(await reviewGapSeconds(page, question.card.id)).toBe(gap);
        expect((await storedQuiz(page)).hint?.eliminated).toEqual(eliminated);
        await captureState(page, 'story-08-claw-sisted-reloaded');

        // The next question starts fresh.
        await gotIt(page).click();
        await expect(enabledOptions(page)).toHaveCount(4);
        await expect(hintButton(page)).not.toHaveAttribute('aria-disabled', 'true');
        await expect(liveRegion(page)).toHaveText('');
        expect((await storedQuiz(page)).hint).toBeUndefined();
        await expect(clawsisted(page)).toHaveCount(0);
        await page.reload();
        await expect(enabledOptions(page)).toHaveCount(4);
    });

    test('the button works with a click too, and is announced in the live region', async ({ page }) => {
        const question = await openQuestionOfMode(page, 'match');
        await hintButton(page).click();
        await expect(enabledOptions(page)).toHaveCount(2);
        const { hint } = await storedQuiz(page);
        const [a, b] = hint?.eliminated ?? [];
        await expect(liveRegion(page)).toHaveText(`Cat Paw hint: options ${a + 1} and ${b + 1} removed.`);
        // Focus stays on the button (used state), so the keyboard user isn't thrown elsewhere.
        await expect(hintButton(page)).toBeFocused();
        await hintButton(page).click({ force: true });
        expect((await storedQuiz(page)).hint?.eliminated).toEqual([a, b]);
        await page.keyboard.press(String(question.correctIndex + 1));
        await expect(clawsisted(page)).toBeVisible();
    });

    test('H followed at once by the answer key grades Hard, never Good', async ({ page }) => {
        const question = await openQuestionOfMode(page, 'match');
        // Both keys in one task, so React can't re-render in between: only the synchronous ref knows of the hint.
        await page.evaluate(
            (keys) => {
                for (const key of keys) {
                    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
                }
            },
            ['h', String(question.correctIndex + 1)],
        );
        await expect(page.getByText('Purr-fect!')).toBeVisible();
        // Hard on a new card: between Again (1 min) and Good (10 min).
        const gap = await reviewGapSeconds(page, question.card.id);
        expect(gap).toBeGreaterThan(60);
        expect(gap).toBeLessThan(600);
        await expect(clawsisted(page)).toBeVisible();
    });
});

// ---- Tough Cats (cram): no hint ----

const idOf = (slug: string) => `${slug}-cat-01`;

function toughProgress(slugs: readonly string[]): string {
    const reviewed = '2026-01-01T00:00:00.000Z';
    const due = '2099-01-01T00:00:00.000Z';
    const entries = slugs.map((slug) => [
        `en->ja:${idOf(slug)}`,
        {
            pairKey: 'en->ja',
            cardId: idOf(slug),
            dueDate: due,
            intervalDays: 1,
            easeFactor: 5,
            repetitions: 3,
            lastReviewedAt: reviewed,
            lapses: 9,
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

test('Tough Cats has no hint button, no hint key and no hint text', async ({ page }) => {
    await page.addInitScript(
        ([key, value]) => {
            if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
        },
        [PROGRESS_KEY, toughProgress(['hello', 'thank-you', 'please'])],
    );
    await gotoHome(page);
    await page.getByRole('button', { name: 'Tough Cats (3)' }).click();
    await expect(page.getByTestId('session-badge')).toHaveText('Cram Mode · Ungraded');
    await expect(optionButtons(page)).toHaveCount(4);
    await expect(hintButton(page)).toHaveCount(0);
    await expect(page.getByText('for a Cat Paw hint')).toHaveCount(0);
    await page.keyboard.press('h');
    await expect(enabledOptions(page)).toHaveCount(4);
    expect((await storedQuiz(page)).hint).toBeUndefined();
    await captureState(page, 'story-08-cram-no-hint');
});
