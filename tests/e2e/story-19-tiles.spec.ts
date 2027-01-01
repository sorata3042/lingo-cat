import type { Page } from '@playwright/test';

import type { UserPairProgress } from '../../src/types/card';
import {
    captureState,
    checkButton,
    doublePressOver,
    expect,
    expectHome,
    forceNextRandom,
    gotoHome,
    LEVEL_3,
    overdueProgress,
    overflowingElements,
    placeTiles,
    pressUntil,
    quizSummary,
    showAnswerButton,
    solveTiles,
    startQuiz,
    storedTiles,
    test,
    unitCardIds,
    wordChips,
} from './fixtures';

const PROGRESS_KEY = 'lingocat:progress';
const SESSION_KEY = 'lingocat:session';

/** お腹 | が | 空きました */
const HUNGRY = 'hungry-cat-01';
const TARGET = 'お腹が空きました';
const TILES = ['お腹', 'が', '空きました'];
/** 日本 | の | 歴史 | の | 本 */
const REPEATED = 'history-cat-01';

interface StoredQuiz {
    queue: { mode: string; isRetry: boolean; card: { id: string } }[];
    index: number;
    selected: number | null;
    tray?: number[];
    results: { correct: boolean }[];
}

async function storedQuiz(page: Page): Promise<StoredQuiz> {
    const raw = await page.evaluate((key) => window.sessionStorage.getItem(key), SESSION_KEY);
    return (JSON.parse(raw ?? '{}') as { quiz: StoredQuiz }).quiz;
}

async function progressOf(page: Page, cardId = HUNGRY): Promise<UserPairProgress> {
    const raw = await page.evaluate((key) => window.localStorage.getItem(key), PROGRESS_KEY);
    return (JSON.parse(raw ?? '{}') as Record<string, UserPairProgress>)[`en->ja:${cardId}`];
}

async function seedStorage(page: Page, key: string, value: string): Promise<void> {
    await page.addInitScript(
        ([k, v]) => {
            if (window.localStorage.getItem(k) === null) window.localStorage.setItem(k, v);
        },
        [key, value],
    );
}

/** Reviews cards that are in review; the first one with tiles is asked as tiles. */
async function startTiles(page: Page, cardIds: readonly string[] = [HUNGRY]): Promise<void> {
    await seedStorage(page, PROGRESS_KEY, overdueProgress(cardIds));
    await gotoHome(page);
    // Every draw, so the bank and its distractors are the same on each run.
    await page.evaluate(() => {
        Math.random = () => 0.6;
    });
    await page.getByRole('button', { name: `Review All Due (${cardIds.length})` }).click();
    await expect(checkButton(page)).toBeVisible();
}

const tray = (page: Page) => page.getByRole('group', { name: 'Your answer' });
const trayChips = (page: Page) => tray(page).getByRole('button');
const bankChips = (page: Page) => wordChips(page).getByRole('button');
const announcement = (page: Page) => page.getByTestId('tray-announcement');
const gotIt = (page: Page) => page.getByRole('button', { name: /^Got it/ });
const undoButton = (page: Page) => page.getByRole('button', { name: /^Undo/ });

/** The bank positions (1-based number keys) that spell the phrase. */
async function rightKeys(page: Page): Promise<string[]> {
    const { bank, tiles } = await storedTiles(page);
    const used = new Set<number>();
    return tiles.map((tile) => {
        const at = bank.findIndex((chip, i) => chip === tile && !used.has(i));
        used.add(at);
        return String(at + 1);
    });
}

async function expectUnanswered(page: Page): Promise<void> {
    const markup = await page.evaluate(() => {
        const root = document.documentElement.cloneNode(true) as HTMLElement;
        root.querySelectorAll('script').forEach((script) => script.remove());
        root.querySelector('[data-testid="tray-announcement"]')?.remove();
        return root.outerHTML;
    });
    for (const secret of [TARGET, 'おなかがすきました', 'おなか', 'なか', '<rt']) expect(markup).not.toContain(secret);
    await expect(gotIt(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Cat Paw/ })).toHaveCount(0);
}

test.describe('Phrase Builder', () => {
    test('gives nothing away before Check, and no chip stands out', async ({ page }) => {
        await startTiles(page);
        await expect(page.getByTestId('quiz-prompt')).toContainText("I'm hungry");
        await expect(page.getByRole('switch', { name: /Furigana/ })).toBeChecked();
        await expectUnanswered(page);
        await expect(checkButton(page)).toBeDisabled();

        const { bank, tiles } = await storedTiles(page);
        expect(tiles).toEqual(TILES);
        expect(bank.length - tiles.length).toBeGreaterThanOrEqual(2);
        expect(bank.length - tiles.length).toBeLessThanOrEqual(3);
        expect(bank.slice(0, tiles.length)).not.toEqual(TILES);
        const shapes = await bankChips(page).evaluateAll((chips) =>
            chips.map((chip) => [chip.className, ...chip.getAttributeNames().sort()].join(' ')),
        );
        expect(new Set(shapes).size).toBe(1);

        await page.keyboard.press('h');
        await page.keyboard.press('Enter');
        await expectUnanswered(page);

        await placeTiles(page, [...TILES].reverse());
        await expectUnanswered(page);
        expect((await storedQuiz(page)).results).toEqual([]);
    });

    test('builds the phrase by tapping, leaving a gap for each placed chip', async ({ page }) => {
        await startTiles(page);
        const boxes = () =>
            wordChips(page)
                .locator('button')
                .evaluateAll((chips) =>
                    chips.map((chip) => {
                        const { x, y, width, height } = chip.getBoundingClientRect();
                        return [x, y - (chip.parentElement?.getBoundingClientRect().y ?? 0), width, height];
                    }),
                );
        // Measured once the question's pop-in has finished.
        expect(await overflowingElements(page.locator('main'))).toEqual([]);
        const before = await boxes();
        const { bank } = await storedTiles(page);

        await placeTiles(page, [TILES[0]]);
        await expect(trayChips(page)).toHaveText([TILES[0]]);
        await expect(bankChips(page)).toHaveCount(bank.length - 1);
        await expect(announcement(page)).toHaveText(TILES[0]);
        expect(await boxes()).toEqual(before);

        await trayChips(page).first().click();
        await expect(trayChips(page)).toHaveCount(0);
        await expect(bankChips(page)).toHaveCount(bank.length);
        await expect(announcement(page)).toHaveText('Your answer is empty.');

        await placeTiles(page, TILES);
        await expect(trayChips(page)).toHaveText(TILES);
        await checkButton(page).click();
        await expect(page.getByText('Purr-fect!')).toBeVisible();
        await expect(wordChips(page)).toHaveCount(0);
        const progress = await progressOf(page);
        expect([progress.repetitions, progress.lapses]).toEqual([4, 0]);

        await doublePressOver(page);
        await gotIt(page).click();
        await expect(quizSummary(page)).toBeVisible();
        await expect(page.getByText('1 of 1 correct on the first try')).toBeVisible();
    });

    test('builds it by keyboard, and neither Backspace nor a double Enter goes too far', async ({ page }) => {
        await startTiles(page);
        const url = page.url();
        await page.keyboard.press('Backspace');
        const keys = await rightKeys(page);
        const { bank, tiles } = await storedTiles(page);
        const distractor = String(bank.findIndex((tile) => !tiles.includes(tile)) + 1);

        await page.keyboard.press(keys[0]);
        await page.keyboard.press(distractor);
        await expect(trayChips(page)).toHaveCount(2);
        await page.keyboard.press('Backspace');
        await expect(trayChips(page)).toHaveText([TILES[0]]);
        await page.keyboard.press(keys[1]);
        await page.keyboard.press(keys[2]);
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');

        await expect(page.getByText('Purr-fect!')).toBeVisible();
        await expect(gotIt(page)).toBeFocused();
        await page.keyboard.press('Backspace');
        await expect(trayChips(page)).toHaveCount(3);
        expect(page.url()).toBe(url);
        const quiz = await storedQuiz(page);
        expect([quiz.index, quiz.results.length]).toEqual([0, 1]);

        await doublePressOver(page);
        await page.keyboard.press('Enter');
        await expect(quizSummary(page)).toBeVisible();
    });

    test('Enter and Space on a focused chip press it once and keep focus in the chips', async ({ page }) => {
        await startTiles(page);
        const { bank } = await storedTiles(page);

        await bankChips(page).first().focus();
        await page.keyboard.press('Enter');
        await expect(trayChips(page)).toHaveText([bank[0]]);
        await expect(bankChips(page).first()).toBeFocused();

        await page.keyboard.press('Space');
        await expect(trayChips(page)).toHaveText([bank[0], bank[1]]);
        await expect(bankChips(page).first()).toBeFocused();

        for (let i = 0; i < 3; i++) await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
        await expect(trayChips(page)).toHaveCount(3);

        await trayChips(page).first().focus();
        await page.keyboard.press('Enter');
        await expect(trayChips(page)).toHaveCount(2);
        await expect(wordChips(page).getByRole('button', { name: bank[0], exact: true })).toBeFocused();
        expect((await storedQuiz(page)).selected).toBeNull();

        await trayChips(page).last().focus();
        await page.keyboard.press('Backspace');
        await expect(trayChips(page)).toHaveCount(1);
        await expect(page.getByRole('group', { name: 'Build the phrase' })).toBeFocused();

        await checkButton(page).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByText('Not quite!')).toBeVisible();
        expect((await storedQuiz(page)).index).toBe(0);
    });

    test('a miss shows the phrase, grades Again and queues a multiple-choice Second chance', async ({ page }) => {
        await startTiles(page);
        await solveTiles(page, false);
        await expect(page.getByText('Not quite!')).toBeVisible();
        await expect(page.getByRole('status').locator('[data-phrase]')).toHaveAttribute('data-phrase', TARGET);
        await expect(page.getByRole('status').locator('rt')).toHaveText(['なか', 'す']);
        await expect(page.getByRole('status')).toContainText("I'm hungry");
        const graded = await progressOf(page);
        expect([graded.repetitions, graded.lapses]).toEqual([4, 1]);

        await gotIt(page).click();
        await expect(page.getByText('Second chance', { exact: true })).toBeVisible();
        const options = page.getByRole('group', { name: 'Answer options' }).getByRole('button');
        await expect(options).toHaveCount(4);
        await options.first().click();
        expect(await progressOf(page)).toEqual(graded);
    });

    test('Undo reopens the tray as submitted, and the next Check replaces the grade', async ({ page }) => {
        await startTiles(page);
        await solveTiles(page, false);
        await undoButton(page).click();
        await expect(trayChips(page)).toHaveText([TILES[0]]);
        await expect(checkButton(page)).toBeEnabled();
        expect((await storedQuiz(page)).queue).toHaveLength(1);

        await page.reload();
        await expect(trayChips(page)).toHaveText([TILES[0]]);
        await placeTiles(page, TILES.slice(1));
        await doublePressOver(page);
        await pressUntil(() => page.keyboard.press('Enter'), gotIt(page));
        await expect(page.getByText('Purr-fect!')).toBeVisible();
        const progress = await progressOf(page);
        expect([progress.repetitions, progress.lapses]).toEqual([4, 0]);
        expect((await storedQuiz(page)).results.map((r) => r.correct)).toEqual([true]);
    });

    test('repeated tiles move one at a time and are interchangeable', async ({ page }) => {
        await startTiles(page, [REPEATED]);
        const { bank, tiles } = await storedTiles(page);
        const [first, second] = bank.flatMap((tile, i) => (tile === 'の' ? [String(i + 1)] : []));
        const key = (tile: string) => String(bank.indexOf(tile) + 1);

        await page.keyboard.press(second);
        await expect(trayChips(page)).toHaveText(['の']);
        await expect(wordChips(page).getByRole('button', { name: 'の', exact: true })).toHaveCount(1);
        await page.keyboard.press(second);
        await expect(trayChips(page)).toHaveCount(1);
        await page.keyboard.press('Backspace');

        for (const press of [key(tiles[0]), second, key(tiles[2]), first, key(tiles[4])]) {
            await page.keyboard.press(press);
        }
        await expect(trayChips(page)).toHaveText(tiles.slice());
        await checkButton(page).click();
        await expect(page.getByText('Purr-fect!')).toBeVisible();
    });

    for (const theme of ['light', 'dark'] as const) {
        test(`a reload keeps the tray before and after Check (${theme}, 360px)`, async ({ page }) => {
            await page.setViewportSize({ width: 360, height: 800 });
            await seedStorage(page, 'lingocat:settings', JSON.stringify({ theme }));
            await startTiles(page);
            await captureState(page, `story-19-empty-${theme}`);

            await placeTiles(page, [TILES[1], TILES[0]]);
            await page.reload();
            await expect(trayChips(page)).toHaveText([TILES[1], TILES[0]]);
            await expectUnanswered(page);
            expect(await overflowingElements(page.locator('main'))).toEqual([]);
            await captureState(page, `story-19-partly-${theme}`);

            await pressUntil(() => checkButton(page).click({ timeout: 1000 }), gotIt(page));
            const progress = await progressOf(page);
            await page.reload();
            await expect(page.getByText('Not quite!')).toBeVisible();
            await expect(trayChips(page)).toHaveText([TILES[1], TILES[0]]);
            await expect(trayChips(page).first()).toBeDisabled();
            expect(await progressOf(page)).toEqual(progress);
            await captureState(page, `story-19-checked-${theme}`);
        });
    }
});

test('English chips carry no capital or punctuation that would place them', async ({ page }) => {
    const progress = overdueProgress(['where-station-cat-01']).replaceAll('en->ja', 'ja->en');
    await seedStorage(page, PROGRESS_KEY, progress);
    await seedStorage(page, 'lingocat:settings', JSON.stringify({ sourceLang: 'ja', targetLang: 'en' }));
    await gotoHome(page);
    await page.evaluate(() => {
        Math.random = () => 0.6;
    });
    await page.getByRole('button', { name: 'Review All Due (1)' }).click();
    await expect(checkButton(page)).toBeVisible();

    const { bank, tiles } = await storedTiles(page);
    expect(tiles).toEqual(['where', 'is', 'the', 'station']);
    for (const chip of bank) expect(chip).not.toMatch(/\p{Lu}|[.,!?;:()]/u);
    await captureState(page, 'story-19-english-chips');

    await solveTiles(page);
    await expect(page.getByText('Purr-fect!')).toBeVisible();
});

test.describe('the whole question fits, and nothing moves while the tray fills', () => {
    const SEVEN_TILES = 'ordinal-the-2nd-corner-cat-01';
    const EIGHT_TILES = 'strong-point-cat-01';

    const layout = (page: Page) =>
        page.evaluate(() => {
            const find = (selector: string) => {
                const element = document.querySelector<HTMLElement>(selector);
                if (!element) throw new Error(`missing ${selector}`);
                return element;
            };
            const box = (element: Element) => {
                const { x, y, width, height } = element.getBoundingClientRect();
                // Page coordinates, as tapping may scroll.
                return [x, y + window.scrollY, width, height].map(Math.round);
            };
            const bottom = ([, y, , height]: number[]) => y + height;
            const bank = find('[aria-label="Word chips"]');
            const check = [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Check'));
            if (!check) throw new Error('missing Check');
            const credit = find('[data-testid="photo-credit"]');
            const tray = find('[aria-label="Your answer"] > div');
            const placed = [...tray.children].map(box);
            return {
                bandEnd: bottom(box(find('[data-testid="session-band"]'))),
                promptTop: box(find('[data-testid="quiz-prompt"] p:not([data-testid="photo-credit"])'))[1],
                photo: box(find('[data-testid="quiz-prompt"] img'))[2],
                creditTruncated: credit.scrollWidth > credit.clientWidth,
                checkBottom: bottom(box(check)),
                barTop: Math.round(find('[data-testid="session-progress"]').getBoundingClientRect().y),
                trayReserved: box(tray)[3],
                trayUsed: placed.length ? Math.max(...placed.map(bottom)) - Math.min(...placed.map((b) => b[1])) : 0,
                row: box(bank.children[0])[3] + parseFloat(getComputedStyle(bank).rowGap),
                fixed: [...bank.children, check].map(box),
            };
        });

    for (const { width, height, scrolls } of [
        { width: 360, height: 800, scrolls: [EIGHT_TILES] },
        { width: 375, height: 667, scrolls: [EIGHT_TILES] },
        { width: 1280, height: 720, scrolls: [] },
        { width: 1280, height: 800, scrolls: [] },
    ]) {
        test(`at ${width}×${height}`, async ({ page }) => {
            test.slow();
            await page.setViewportSize({ width, height });
            await gotoHome(page);
            for (const cardId of [HUNGRY, REPEATED, 'golden-week-cat-01', SEVEN_TILES, EIGHT_TILES]) {
                await test.step(cardId, async () => {
                    await page.evaluate(
                        ([key, progress]) => window.localStorage.setItem(key, progress),
                        [PROGRESS_KEY, overdueProgress([cardId])],
                    );
                    await page.goto('/');
                    await startTiles(page, [cardId]);
                    const main = page.locator('main');
                    expect.soft(await overflowingElements(main), cardId).toEqual([]);

                    const empty = await layout(page);
                    const at = `${cardId} at ${width}×${height}`;
                    expect.soft(empty.promptTop, `${at}: prompt below the band`).toBeGreaterThan(empty.bandEnd);
                    expect.soft(empty.creditTruncated, `${at}: credit truncated`).toBe(false);
                    expect.soft(empty.photo, `${at}: photo width`).toBeGreaterThanOrEqual(112);
                    await captureState(page, `story-19-open-${width}x${height}-${cardId}`);

                    // Every chip, distractors too: the tray then holds the most it ever can.
                    const { bank, tiles } = await storedTiles(page);
                    for (const i of bank.keys()) {
                        if (i < 9) await page.keyboard.press(String(i + 1));
                        else await wordChips(page).locator('button').nth(i).click();
                        await expect(trayChips(page)).toHaveCount(i + 1);
                        const { fixed, trayReserved } = await layout(page);
                        expect.soft(fixed, `${at}: after ${i + 1} chips`).toEqual(empty.fixed);
                        expect.soft(trayReserved, `${at}: after ${i + 1} chips`).toBe(empty.trayReserved);
                    }
                    expect.soft(await overflowingElements(main), cardId).toEqual([]);
                    await captureState(page, `story-19-full-${width}x${height}-${cardId}`);

                    for (const left of [...bank.keys()].reverse()) {
                        await page.keyboard.press('Backspace');
                        await expect(trayChips(page)).toHaveCount(left);
                    }
                    await placeTiles(page, tiles);
                    const answered = await layout(page);
                    expect
                        .soft(answered.trayReserved, `${at}: tray room`)
                        .toBeLessThanOrEqual(answered.trayUsed + answered.row);
                    if (!scrolls.includes(cardId)) {
                        expect.soft(empty.checkBottom, `${at}: Check above the bar`).toBeLessThanOrEqual(empty.barTop);
                        expect.soft(await page.evaluate(() => window.scrollY), `${at}: scrolled`).toBe(0);
                    }
                });
            }
        });
    }
});

test.describe('where tiles are asked', () => {
    const modes = async (page: Page) => (await storedQuiz(page)).queue.map((q) => q.mode);

    for (const [draw, expected] of [
        [0, ['recall', 'tiles', 'recall', 'tiles']],
        [0.99, ['tiles', 'recall', 'tiles', 'recall']],
    ] as const) {
        test(`Review alternates recall and tiles (starting with ${expected[0]})`, async ({ page }) => {
            const cards = [HUNGRY, REPEATED, 'water-please-cat-01', 'check-please-cat-01'];
            await seedStorage(page, PROGRESS_KEY, overdueProgress(cards));
            await gotoHome(page);
            await forceNextRandom(page, draw);
            await page.getByRole('button', { name: 'Review All Due (4)' }).click();
            await expect(checkButton(page).or(showAnswerButton(page))).toBeVisible();
            expect(await modes(page)).toEqual(expected);
        });
    }

    test('never in a level quiz or Tough Cats', async ({ page }) => {
        const cards = unitCardIds('cafe');
        await seedStorage(page, PROGRESS_KEY, overdueProgress(cards, { lapses: 9 }));
        await gotoHome(page);
        await startQuiz(page, LEVEL_3);
        const options = page.getByRole('group', { name: 'Answer options' });
        await expect(options).toBeVisible();
        expect(await modes(page)).not.toContain('tiles');
        await page.keyboard.press('Escape');
        await expectHome(page);

        await page.getByRole('button', { name: /^Tough Cats \(/ }).click();
        await expect(options).toBeVisible();
        expect(await modes(page)).not.toContain('tiles');
    });
});
