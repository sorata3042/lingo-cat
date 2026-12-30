import type { Page } from '@playwright/test';

import type { UserPairProgress } from '../../src/types/card';
import { createProgress, Grade, reviewProgress } from '../../src/lib/srs';
import {
    captureState,
    expect,
    expectHome,
    gotoHome,
    learnLevel,
    LEVEL_1,
    LEVEL_2,
    LEVEL_3,
    levelCard,
    searchParams,
    sessionProgress,
    test,
} from './fixtures';

const PROGRESS_KEY = 'lingocat:progress';

/** The 24 cards in path order (content/levels/*.json), 8 per level. */
const LEVEL_SLUGS = [
    ['hello', 'thank-you', 'excuse-me', 'yes', 'no', 'please', 'dont-understand', 'good-morning'],
    ['where-station', 'toilet', 'help', 'left', 'right', 'ticket', 'train', 'how-much'],
    ['water-please', 'coffee', 'delicious', 'hungry', 'check-please', 'menu', 'spicy', 'delicious-fish'],
];
const idsOf = (level: number) => LEVEL_SLUGS[level - 1].map((slug) => `${slug}-cat-01`);

interface StoredQuestion {
    card: { id: string };
    mode: 'match' | 'reading' | 'meaning';
    correctIndex: number;
    isRetry: boolean;
    options: { text: string }[];
}

const rawProgress = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), PROGRESS_KEY);

async function storedProgress(page: Page): Promise<Record<string, UserPairProgress>> {
    return JSON.parse((await rawProgress(page)) ?? '{}') as Record<string, UserPairProgress>;
}

async function currentQuestion(page: Page): Promise<StoredQuestion> {
    const raw = await page.evaluate(() => window.sessionStorage.getItem('lingocat:session'));
    const { quiz } = JSON.parse(raw ?? '{}') as { quiz: { queue: StoredQuestion[]; index: number } };
    return quiz.queue[quiz.index];
}

const answerGroup = (page: Page) => page.getByRole('group', { name: 'Answer options' });
const gotIt = (page: Page) => page.getByRole('button', { name: /^Got it/ });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const badge = (page: Page) => page.getByTestId('session-badge');
const heading = (page: Page, name: string) => page.getByRole('heading', { name });
const toast = (page: Page) => page.getByRole('status');

/** The open question's right answer appears nowhere on screen except among the options. */
async function expectAnswerHidden(page: Page): Promise<void> {
    const { mode, correctIndex, options } = await currentQuestion(page);
    const outside = await page.evaluate(() => {
        const main = document.querySelector('main')?.cloneNode(true) as HTMLElement;
        main.querySelector('[aria-label="Answer options"]')?.remove();
        return main.textContent ?? '';
    });
    expect(outside).not.toContain(options[correctIndex].text);
    // Furigana over the prompt would give a Reading Recognition answer away.
    if (mode === 'reading') await expect(page.locator('main rt')).toHaveCount(0);
}

/** Answer the open question right or wrong and advance. Returns the card asked. */
async function answer(page: Page, correct: boolean): Promise<string> {
    await expect(answerGroup(page)).toBeVisible();
    await expect(gotIt(page)).toHaveCount(0);
    const { card, correctIndex } = await currentQuestion(page);
    await answerGroup(page)
        .getByRole('button')
        .nth(correct ? correctIndex : (correctIndex + 1) % 4)
        .click();
    await gotIt(page).click();
    return card.id;
}

/** Answer `total` test-out questions, the first `wrong` of them wrong. Returns the ids missed. */
async function answerTestOut(page: Page, total: number, wrong: number): Promise<string[]> {
    const missed: string[] = [];
    for (let i = 0; i < total; i++) {
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', `${i} of ${total}`);
        await expectAnswerHidden(page);
        const id = await answer(page, i >= wrong);
        if (i < wrong) missed.push(id);
    }
    return missed;
}

/** Each entry is exactly one `Good` review, or (for `introduced` ids) a card seen and never graded. */
function expectScheduled(progress: Record<string, UserPairProgress>, ids: string[], introduced: string[]): void {
    for (const id of ids) {
        const entry = progress[`en->ja:${id}`];
        expect(entry, id).toBeDefined();
        const at = new Date(entry.lastReviewedAt);
        expect(entry, id).toEqual(
            introduced.includes(id)
                ? createProgress('en->ja', id, at)
                : reviewProgress('en->ja', id, undefined, Grade.Good, at),
        );
    }
}

async function expectLocked(page: Page, name: string, behind: number): Promise<void> {
    const card = levelCard(page, name);
    await expect(card).toContainText(`Finish Level ${behind} to open this level, or test out if you already know it`);
    await expect(card.getByRole('button', { name: /^Test out/ })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Vocabulary (8)' })).toBeVisible();
    await expect(card.getByRole('button', { name: /^Learn|^Quiz/ })).toHaveCount(0);
}

async function expectOpen(page: Page, name: string): Promise<void> {
    const card = levelCard(page, name);
    await expect(card.getByRole('button', { name: 'Learn (8)' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Quiz' })).toBeVisible();
    await expect(card.getByRole('button', { name: /^Test out/ })).toHaveCount(0);
}

test.describe('unlock order', () => {
    test('a fresh learner sees level 1 open, the rest and the checkpoint locked', async ({ page }) => {
        await gotoHome(page);

        await expect(heading(page, 'Beginner 1 · ≈ JLPT N5')).toBeVisible();
        await expectOpen(page, LEVEL_1);
        await expectLocked(page, LEVEL_2, 1);
        await expectLocked(page, LEVEL_3, 2);
        await expect(heading(page, 'Beginner 1 checkpoint')).toBeVisible();
        await expect(button(page, 'Test out of Beginner 1')).toBeVisible();
        await expect(button(page, 'Take checkpoint')).toHaveCount(0);
        await heading(page, 'Beginner 1 checkpoint').scrollIntoViewIfNeeded();
        await captureState(page, 'story-31-locked-path');

        await levelCard(page, LEVEL_2).getByRole('button', { name: 'Vocabulary (8)' }).click();
        await expect(page.getByRole('dialog', { name: 'Lost Cat Travel' })).toBeVisible();
    });

    test('learning level 1 opens level 2, for that pair only', async ({ page }) => {
        await gotoHome(page);
        await learnLevel(page, LEVEL_1);

        await expectOpen(page, LEVEL_2);
        await expectLocked(page, LEVEL_3, 2);

        // Japanese → English has the same three levels and none of this progress.
        await page.getByRole('button', { name: 'Swap languages' }).click();
        await expect(page.getByLabel('I speak')).toHaveValue('ja');
        await expect(page.getByRole('button', { name: /^Test out of Level/ })).toHaveCount(2);
    });

    test('progress written by another tab opens a level without a reload', async ({ page, context }) => {
        await gotoHome(page);
        await expectLocked(page, LEVEL_2, 1);
        await page.evaluate(() => Object.assign(window, { notReloaded: true }));

        const other = await context.newPage();
        await gotoHome(other);
        await learnLevel(other, LEVEL_1);
        await other.close();

        await page.bringToFront();
        await expectOpen(page, LEVEL_2);
        expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
    });

    test('links to locked levels and checkpoints go home with a toast', async ({ page }) => {
        for (const [query, message] of [
            ['view=learn&level=travel', 'Level 2 is still locked'],
            ['view=quiz&level=cafe', 'Level 3 is still locked'],
            ['view=checkpoint&section=beginner-1', 'The Beginner 1 checkpoint is still locked'],
            ['view=testout&level=greetings', 'Level 1 is already open'],
        ]) {
            await page.goto(`/?${query}&pair=en-ja`);
            await expectHome(page);
            await expect(toast(page)).toContainText(message);
            if (query.includes('level=travel')) await captureState(page, 'story-31-locked-link-toast');
            await expect.poll(() => new URL(page.url()).search).toBe('');
        }
        expect(await rawProgress(page)).toBeNull();
    });
});

test.describe('test-out', () => {
    test('passing opens the next level: right answers graded Good once, the rest introduced', async ({ page }) => {
        await gotoHome(page);
        await button(page, 'Test out of Level 2').click();
        await expect(badge(page)).toHaveText('Test out · 7 of 8 to pass');
        expect(searchParams(page)).toEqual({ view: 'testout', level: 'travel', pair: 'en-ja' });
        await expect(page.getByRole('button', { name: /^Cat Paw hint/ })).toHaveCount(0);
        await captureState(page, 'story-31-testout-question');

        const missed = await answerTestOut(page, 8, 1);

        await expect(heading(page, 'You tested out of Level 2!')).toBeVisible();
        await captureState(page, 'story-31-testout-passed');
        const progress = await storedProgress(page);
        expect(Object.keys(progress)).toHaveLength(8);
        expectScheduled(progress, idsOf(2), missed);

        await page.keyboard.press('Enter');
        await expectHome(page);
        await expectOpen(page, LEVEL_2);
        await expectOpen(page, LEVEL_3);
    });

    test('failing writes nothing and offers another try; so does leaving early', async ({ page }) => {
        await gotoHome(page);
        await button(page, 'Test out of Level 2').click();
        await answerTestOut(page, 8, 2);

        await expect(heading(page, 'Not this time')).toBeVisible();
        await expect(page.getByText('You got 6 of 8; 7 needed. Nothing was saved.')).toBeVisible();
        await captureState(page, 'story-31-testout-failed');
        expect(await rawProgress(page)).toBeNull();

        await page.keyboard.press('Enter');
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '0 of 8');
        await answer(page, true);
        await page.keyboard.press('Escape');
        await expectHome(page);
        await expectLocked(page, LEVEL_2, 1);
        expect(await rawProgress(page)).toBeNull();
    });

    test('a reload resumes on the same question', async ({ page }) => {
        await gotoHome(page);
        await button(page, 'Test out of Level 2').click();
        await answer(page, true);
        await answer(page, true);
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '2 of 8');
        const before = await currentQuestion(page);

        await page.reload();

        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '2 of 8');
        await expect(badge(page)).toHaveText('Test out · 7 of 8 to pass');
        expect(await currentQuestion(page)).toEqual(before);
        expect(await rawProgress(page)).toBeNull();

        for (let i = 2; i < 8; i++) await answer(page, true);
        await expect(heading(page, 'You tested out of Level 2!')).toBeVisible();
        expect(Object.keys(await storedProgress(page))).toHaveLength(8);
    });

    test('undoing a miss on the last question asks it again, and the new answer counts', async ({ page }) => {
        await gotoHome(page);
        await button(page, 'Test out of Level 2').click();
        for (let i = 0; i < 7; i++) await answer(page, true);

        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '7 of 8');
        const last = await currentQuestion(page);
        await answerGroup(page)
            .getByRole('button')
            .nth((last.correctIndex + 1) % 4)
            .click();
        await expect(page.getByText('Not quite!')).toBeVisible();
        await page.keyboard.press('z');

        // The same question is open again: nothing was queued after it, so Undo must not drop it.
        await expect(gotIt(page)).toHaveCount(0);
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '7 of 8');
        await expect(badge(page)).toHaveText('Test out · 7 of 8 to pass');
        expect(await currentQuestion(page)).toEqual(last);
        expect(await rawProgress(page)).toBeNull();

        await answer(page, true);
        await expect(heading(page, 'You tested out of Level 2!')).toBeVisible();
        await expect(page.getByText('8 of 8 correct on the first try')).toBeVisible();
        const progress = await storedProgress(page);
        expect(Object.keys(progress)).toHaveLength(8);
        expectScheduled(progress, idsOf(2), []);
    });

    test('testing out of the section opens its checkpoint, which is graded', async ({ page }) => {
        test.slow();
        await gotoHome(page);
        await button(page, 'Test out of Beginner 1').click();
        await expect(badge(page)).toHaveText('Test out · 12 of 15 to pass');
        expect(searchParams(page)).toEqual({ view: 'testout', section: 'beginner-1', pair: 'en-ja' });
        await expect(answerGroup(page)).toBeVisible();
        await captureState(page, 'story-31-section-testout-question');
        await answerTestOut(page, 15, 0);

        await expect(heading(page, 'You tested out of Beginner 1!')).toBeVisible();
        await captureState(page, 'story-31-section-testout-passed');
        const passed = await storedProgress(page);
        const all = [1, 2, 3].flatMap(idsOf);
        expect(Object.keys(passed)).toHaveLength(24);
        const graded = all.filter((id) => passed[`en->ja:${id}`].repetitions === 1);
        expect(graded).toHaveLength(15);
        expectScheduled(
            passed,
            all,
            all.filter((id) => !graded.includes(id)),
        );

        await page.getByRole('button', { name: /^Back to path/ }).click();
        await expectHome(page);
        for (const level of [LEVEL_1, LEVEL_2, LEVEL_3]) await expectOpen(page, level);
        const take = button(page, 'Take checkpoint');
        await take.scrollIntoViewIfNeeded();
        await captureState(page, 'story-31-checkpoint-open');

        await take.click();
        expect(searchParams(page)).toEqual({ view: 'checkpoint', section: 'beginner-1', pair: 'en-ja' });
        await expect(page.getByText('Checkpoint · Beginner 1')).toBeVisible();
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', '0 of 15');
        await expect(answerGroup(page)).toBeVisible();
        await captureState(page, 'story-31-checkpoint-question');
        const asked: string[] = [];
        for (let i = 0; i < 15; i++) {
            await expect(sessionProgress(page)).toHaveAttribute('aria-label', `${i} of 15`);
            await expectAnswerHidden(page);
            asked.push(await answer(page, true));
        }

        await expect(heading(page, 'Flawless, cool cat!')).toBeVisible();
        await captureState(page, 'story-31-checkpoint-summary');
        expect(new Set(asked).size).toBe(15);
        const after = await storedProgress(page);
        for (const id of all) {
            const key = `en->ja:${id}`;
            // Each card asked got exactly one more review; the rest of the section is untouched.
            if (asked.includes(id)) expect(after[key].repetitions, id).toBe(passed[key].repetitions + 1);
            else expect(after[key], id).toEqual(passed[key]);
        }
    });

    test('works with the keyboard alone', async ({ page }) => {
        await gotoHome(page);
        const key = button(page, 'Test out of Level 2');
        for (let i = 0; i < 40 && !(await key.evaluate((el) => el === document.activeElement)); i++) {
            await page.keyboard.press('Tab');
        }
        await expect(key).toBeFocused();
        await page.keyboard.press('Enter');

        for (let i = 0; i < 8; i++) {
            await expect(sessionProgress(page)).toHaveAttribute('aria-label', `${i} of 8`);
            const { correctIndex } = await currentQuestion(page);
            await page.keyboard.press(String(correctIndex + 1));
            await expect(gotIt(page)).toBeVisible();
            await page.keyboard.press('Enter');
        }
        await expect(heading(page, 'You tested out of Level 2!')).toBeVisible();
        await page.keyboard.press('Enter');
        await expectHome(page);
        await expectOpen(page, LEVEL_3);
    });
});
