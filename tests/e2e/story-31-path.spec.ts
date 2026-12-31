import type { Page } from '@playwright/test';

import type { UserPairProgress } from '../../src/types/card';
import { createProgress, Grade, reviewProgress } from '../../src/lib/srs';
import {
    BEGINNER_1,
    BEGINNER_1_UNITS,
    captureState,
    expect,
    expectHome,
    gotoHome,
    learnLevel,
    LEVEL_1,
    LEVEL_2,
    LEVEL_3,
    searchParams,
    sessionProgress,
    test,
    openVocabulary,
    openUnit,
    unitButton,
    unitCardIds,
    openLanguages,
    testOutUnit,
    openCheckpoint,
} from './fixtures';

const PROGRESS_KEY = 'lingocat:progress';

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

async function expectAnswerHidden(page: Page): Promise<void> {
    const { mode, correctIndex, options } = await currentQuestion(page);
    const outside = await page.evaluate(() => {
        const main = document.querySelector('main')?.cloneNode(true) as HTMLElement;
        main.querySelector('[aria-label="Answer options"]')?.remove();
        return (main.textContent ?? '').replaceAll('Cat Paw hint', '');
    });
    expect(outside).not.toContain(options[correctIndex].text);
    // Furigana over the prompt would give a Reading Recognition answer away.
    if (mode === 'reading') await expect(page.locator('main rt')).toHaveCount(0);
}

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

async function expectMissIsFinal(page: Page): Promise<void> {
    await expect(page.getByText('Not quite!')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Undo/ })).toHaveCount(0);
    for (const key of ['z', 'Control+z', 'Meta+z']) await page.keyboard.press(key);
    await expect(page.getByText('Not quite!')).toBeVisible();
    await expect(gotIt(page)).toBeVisible();
}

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
    const popover = await openUnit(page, name);
    await expect(unitButton(page, name)).toHaveAccessibleName(`${name}, locked`);
    await expect(popover).toContainText(`Finish Unit ${behind} to open this one, or test out if you already know it`);
    await expect(popover.getByRole('button', { name: 'Test out' })).toBeVisible();
    await expect(popover.getByRole('button', { name: 'Vocabulary' })).toBeVisible();
    await expect(popover.getByRole('button', { name: /^Learn|^Quiz/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
}

/** An open unit offers Learn until all its cards are learned, then Quiz. */
async function expectOpen(page: Page, name: string, action: 'Learn (8)' | 'Quiz'): Promise<void> {
    const popover = await openUnit(page, name);
    await expect(unitButton(page, name)).not.toHaveAccessibleName(/locked/);
    await expect(popover.getByRole('button', { name: action, exact: true })).toBeVisible();
    await expect(popover.getByRole('button', { name: 'Test out' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
}

test.describe('unlock order', () => {
    test('a fresh learner sees level 1 open, the rest and the checkpoint locked', async ({ page }) => {
        await gotoHome(page);

        await expect(page.getByRole('button', { name: BEGINNER_1, exact: true })).toBeVisible();
        await expectOpen(page, LEVEL_1, 'Learn (8)');
        await expectLocked(page, LEVEL_2, 1);
        await expectLocked(page, LEVEL_3, 2);
        const checkpoint = await openCheckpoint(page);
        await expect(checkpoint.getByRole('button', { name: 'Test out of Beginner 1' })).toBeVisible();
        await expect(button(page, 'Take checkpoint')).toHaveCount(0);
        await captureState(page, 'story-31-locked-path');
        await page.keyboard.press('Escape');

        await openVocabulary(page, LEVEL_2);
        await expect(page.getByRole('dialog', { name: 'Lost Cat Travel' })).toBeVisible();
    });

    test('learning level 1 opens level 2, for that pair only', async ({ page }) => {
        await gotoHome(page);
        await learnLevel(page, LEVEL_1);

        await expectOpen(page, LEVEL_2, 'Learn (8)');
        await expectLocked(page, LEVEL_3, 2);

        const languages = await openLanguages(page);
        await languages.getByRole('button', { name: 'Swap languages' }).click();
        await expect(languages.getByLabel('I speak')).toHaveValue('ja');
        await expect(page.getByRole('button', { name: /^Unit \d+: .*, locked$/ })).toHaveCount(
            BEGINNER_1_UNITS.length - 1,
        );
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
        await expectOpen(page, LEVEL_2, 'Learn (8)');
        expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
    });

    test('links to locked levels and checkpoints go home with a toast', async ({ page }) => {
        for (const [query, message] of [
            ['view=learn&level=travel', 'Unit 2 is still locked'],
            ['view=quiz&level=cafe', 'Unit 3 is still locked'],
            ['view=checkpoint&section=beginner-1', 'The Beginner 1 checkpoint is still locked'],
            ['view=testout&level=greetings', 'Unit 1 is already open'],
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
        await testOutUnit(page, LEVEL_2);
        await expect(badge(page)).toHaveText('Test out · 7 of 8 to pass');
        expect(searchParams(page)).toEqual({ view: 'testout', level: 'travel', pair: 'en-ja' });
        await expect(page.getByRole('button', { name: /^Cat Paw hint/ })).toHaveCount(0);
        await captureState(page, 'story-31-testout-question');

        const missed = await answerTestOut(page, 8, 1);

        await expect(heading(page, 'You tested out of Unit 2!')).toBeVisible();
        await captureState(page, 'story-31-testout-passed');
        const progress = await storedProgress(page);
        expect(Object.keys(progress)).toHaveLength(8);
        expectScheduled(progress, idsOf(2), missed);

        await page.keyboard.press('Enter');
        await expectHome(page);
        await expectOpen(page, LEVEL_2, 'Quiz');
        await expectOpen(page, LEVEL_3, 'Learn (8)');
    });

    test('failing writes nothing and offers another try; so does leaving early', async ({ page }) => {
        await gotoHome(page);
        await testOutUnit(page, LEVEL_2);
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
        await testOutUnit(page, LEVEL_2);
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
        await expect(heading(page, 'You tested out of Unit 2!')).toBeVisible();
        expect(Object.keys(await storedProgress(page))).toHaveLength(8);
    });

    test('a miss cannot be undone, even after a reload, and the summary counts it', async ({ page }) => {
        await gotoHome(page);
        await testOutUnit(page, LEVEL_2);
        await expect(answerGroup(page)).toBeVisible();
        const { correctIndex } = await currentQuestion(page);
        await answerGroup(page)
            .getByRole('button')
            .nth((correctIndex + 1) % 4)
            .click();

        await expectMissIsFinal(page);
        await page.reload();
        await expectMissIsFinal(page);
        await gotIt(page).scrollIntoViewIfNeeded();
        await captureState(page, 'story-33-testout-miss');

        await gotIt(page).click();
        for (let i = 1; i < 8; i++) await answer(page, true);
        await expect(heading(page, 'You tested out of Unit 2!')).toBeVisible();
        await expect(page.getByText('7 of 8 correct on the first try')).toBeVisible();
    });

    test('a section test-out can undo a right answer, but not the miss that follows', async ({ page }) => {
        await gotoHome(page);
        await (await openCheckpoint(page)).getByRole('button', { name: 'Test out of Beginner 1' }).click();
        await expect(answerGroup(page)).toBeVisible();
        const question = await currentQuestion(page);
        const options = answerGroup(page).getByRole('button');
        await options.nth(question.correctIndex).click();

        await page.getByRole('button', { name: /^Undo/ }).click();
        await expect(gotIt(page)).toHaveCount(0);
        expect(await currentQuestion(page)).toEqual(question);

        await options.nth((question.correctIndex + 1) % 4).click();
        await expectMissIsFinal(page);
    });

    test('testing out of the section opens its checkpoint, which is graded', async ({ page }) => {
        test.slow();
        await gotoHome(page);
        await (await openCheckpoint(page)).getByRole('button', { name: 'Test out of Beginner 1' }).click();
        await expect(badge(page)).toHaveText('Test out · 12 of 15 to pass');
        expect(searchParams(page)).toEqual({ view: 'testout', section: 'beginner-1', pair: 'en-ja' });
        await expect(answerGroup(page)).toBeVisible();
        await captureState(page, 'story-31-section-testout-question');
        await answerTestOut(page, 15, 0);

        await expect(heading(page, 'You tested out of Beginner 1!')).toBeVisible();
        await captureState(page, 'story-31-section-testout-passed');
        const passed = await storedProgress(page);
        const all = unitCardIds(...BEGINNER_1_UNITS);
        expect(Object.keys(passed)).toHaveLength(all.length);
        const graded = all.filter((id) => passed[`en->ja:${id}`].repetitions === 1);
        expect(graded).toHaveLength(15);
        expectScheduled(
            passed,
            all,
            all.filter((id) => !graded.includes(id)),
        );

        await page.getByRole('button', { name: /^Back to path/ }).click();
        await expectHome(page);
        for (const level of [LEVEL_1, LEVEL_2, LEVEL_3]) await expectOpen(page, level, 'Quiz');
        const take = (await openCheckpoint(page)).getByRole('button', { name: 'Take checkpoint' });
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
            if (asked.includes(id)) expect(after[key].repetitions, id).toBe(passed[key].repetitions + 1);
            else expect(after[key], id).toEqual(passed[key]);
        }
    });

    test('works with the keyboard alone', async ({ page }) => {
        await gotoHome(page);
        const key = unitButton(page, LEVEL_2);
        for (let i = 0; i < 40 && !(await key.evaluate((el) => el === document.activeElement)); i++) {
            await page.keyboard.press('Tab');
        }
        await expect(key).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('button', { name: 'Test out', exact: true })).toBeFocused();
        await page.keyboard.press('Enter');

        for (let i = 0; i < 8; i++) {
            await expect(sessionProgress(page)).toHaveAttribute('aria-label', `${i} of 8`);
            const { correctIndex } = await currentQuestion(page);
            await page.keyboard.press(String(correctIndex + 1));
            await expect(gotIt(page)).toBeVisible();
            await page.keyboard.press('Enter');
        }
        await expect(heading(page, 'You tested out of Unit 2!')).toBeVisible();
        await page.keyboard.press('Enter');
        await expectHome(page);
        await expectOpen(page, LEVEL_3, 'Learn (8)');
    });
});
