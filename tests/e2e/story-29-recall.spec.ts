import type { Locator, Page } from '@playwright/test';

import type { UserPairProgress } from '../../src/types/card';
import {
    captureState,
    expect,
    expectHome,
    gotoHome,
    gradeGroup,
    gradeRecall,
    introduceCardsNow,
    LEVEL_1,
    overflowingElements,
    pressUntil,
    quizSummary,
    revealRecall,
    showAnswerButton,
    startQuiz,
    test,
    unitCardIds,
} from './fixtures';

const PROGRESS_KEY = 'lingocat:progress';
const SESSION_KEY = 'lingocat:session';
const DAY = 24 * 60 * 60 * 1000;

const CARD_ID = 'hungry-cat-01';
const TARGET = 'お腹が空きました';
const READING = 'おなかがすきました';
const SOURCE = "I'm hungry";
const GRADES = ['Again', 'Hard', 'Good', 'Easy'] as const;

interface StoredQuiz {
    queue: { mode: string; isRetry: boolean; correctIndex?: number; card: { id: string } }[];
    index: number;
    selected: number | null;
    revealed?: true;
    results: { correct: boolean }[];
}

function seed(cardIds: readonly string[], overrides: { status?: 'review' | 'learning'; lapses?: number } = {}): string {
    const { status = 'review', lapses = 0 } = overrides;
    const reviewed = new Date(Date.now() - 12 * DAY).toISOString();
    const due = new Date(Date.now() - 2 * DAY).toISOString();
    const entries = cardIds.map((cardId): [string, UserPairProgress] => [
        `en->ja:${cardId}`,
        {
            pairKey: 'en->ja',
            cardId,
            dueDate: due,
            intervalDays: 10,
            easeFactor: 5,
            repetitions: 3,
            lastReviewedAt: reviewed,
            lapses,
            fsrs: {
                stability: 5,
                stabilityFast: 5,
                difficulty: 5,
                state: status === 'review' ? 2 : 1,
                scheduleStatus: status,
                learningStep: 0,
                dueAt: due,
                lastReviewAt: reviewed,
            },
        },
    ]);
    return JSON.stringify(Object.fromEntries(entries));
}

async function seedStorage(page: Page, key: string, value: string): Promise<void> {
    await page.addInitScript(
        ([k, v]) => {
            if (window.localStorage.getItem(k) === null) window.localStorage.setItem(k, v);
        },
        [key, value],
    );
}

async function storedQuiz(page: Page): Promise<StoredQuiz> {
    const raw = await page.evaluate((key) => window.sessionStorage.getItem(key), SESSION_KEY);
    return (JSON.parse(raw ?? '{}') as { quiz: StoredQuiz }).quiz;
}

async function progressOf(page: Page, cardId = CARD_ID): Promise<UserPairProgress> {
    const raw = await page.evaluate((key) => window.localStorage.getItem(key), PROGRESS_KEY);
    return (JSON.parse(raw ?? '{}') as Record<string, UserPairProgress>)[`en->ja:${cardId}`];
}

async function startReview(page: Page, cardIds: readonly string[] = [CARD_ID]): Promise<void> {
    await seedStorage(page, PROGRESS_KEY, seed(cardIds));
    await gotoHome(page);
    await page.getByRole('button', { name: `Review All Due (${cardIds.length})` }).click();
    await expect(showAnswerButton(page)).toBeVisible();
}

/** Everything the page holds (text, attributes, hidden elements), without the scripts that carry the whole content. */
const pageMarkup = (page: Page) =>
    page.evaluate(() => {
        const root = document.documentElement.cloneNode(true) as HTMLElement;
        root.querySelectorAll('script').forEach((script) => script.remove());
        return root.outerHTML;
    });

const answerShown = (page: Page) => page.getByTestId('recall-answer');
const gradeButtons = (page: Page) => gradeGroup(page).getByRole('button');
const gradeButton = (page: Page, grade: (typeof GRADES)[number]) =>
    gradeGroup(page).getByRole('button', { name: new RegExp(`^${grade},`) });
const gotIt = (page: Page) => page.getByRole('button', { name: /^Got it/ });
const undoButton = (page: Page) => page.getByRole('button', { name: /^Undo/ });
const options = (page: Page) => page.getByRole('group', { name: 'Answer options' }).getByRole('button');

async function expectUnrevealed(page: Page): Promise<void> {
    await expect(showAnswerButton(page)).toBeVisible();
    await expect(page.getByTestId('quiz-prompt')).toContainText(SOURCE);
    await expect(gradeGroup(page)).toHaveCount(0);
    await expect(options(page)).toHaveCount(0);
    const markup = await pageMarkup(page);
    expect(markup).toContain('hungry');
    // The kanji and every reading, whole or per segment.
    for (const secret of [TARGET, READING, '腹', '空', 'なか', 'がす', 'きました'])
        expect(markup).not.toContain(secret);
}

const pressKeyUntil = (page: Page, key: string, done: Locator) => pressUntil(() => page.keyboard.press(key), done);

/** Waits out the moment in which a recall question ignores the second half of a double press. */
async function doublePressOver(page: Page): Promise<void> {
    const start = await page.evaluate(() => performance.now());
    await page.waitForFunction((from) => performance.now() - from > 450, start);
}

async function expectRevealedUngraded(page: Page): Promise<void> {
    await expect(answerShown(page).locator('[data-phrase]')).toHaveAttribute('data-phrase', TARGET);
    await expect(answerShown(page)).toContainText(SOURCE);
    await expect(page.getByTestId('quiz-prompt')).not.toContainText(SOURCE);
    await expect(gradeGroup(page).getByRole('button', { disabled: false })).toHaveCount(4);
    await expect(gotIt(page)).toHaveCount(0);
    const quiz = await storedQuiz(page);
    expect([quiz.revealed, quiz.selected, quiz.results.length]).toEqual([true, null, 0]);
}

const intervalOf = async (page: Page, grade: (typeof GRADES)[number]) =>
    ((await gradeButton(page, grade).getAttribute('aria-label')) ?? '').replace(`${grade}, `, '');

/** The same wording as the buttons, worked out here from what was stored. */
function scheduledInterval({ dueDate, lastReviewedAt }: UserPairProgress): string {
    const minutes = Math.round((Date.parse(dueDate) - Date.parse(lastReviewedAt)) / 60_000);
    if (minutes < 60) return `in ${minutes} min`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `in ${hours} h`;
    const days = Math.round(hours / 24);
    return `in ${days} day${days === 1 ? '' : 's'}`;
}

test.describe('Think, then reveal', () => {
    test('gives nothing away before Show answer, and 1–4 and H do nothing', async ({ page }) => {
        await startReview(page);
        await expectUnrevealed(page);
        await expect(page.getByRole('button', { name: /Cat Paw/ })).toHaveCount(0);
        const before = await progressOf(page);
        for (const key of ['1', '2', '3', '4', 'h', 'z']) await page.keyboard.press(key);
        await expectUnrevealed(page);
        expect(await progressOf(page)).toEqual(before);

        await showAnswerButton(page).click();
        await expectRevealedUngraded(page);
        await expect(answerShown(page).locator('rt')).toHaveText(['なか', 'す']);
        await expect(gradeGroup(page)).toBeFocused();
        await expect(page.getByRole('button', { name: /Cat Paw/ })).toHaveCount(0);

        await page.keyboard.press('f');
        await expect(answerShown(page).locator('rt')).toHaveCount(0);
        await expectRevealedUngraded(page);
    });

    for (const key of ['Enter', 'Space']) {
        for (const focused of [false, true]) {
            const from = focused ? 'on the focused Show answer button' : 'on the page';
            test(`${key} ${from}, pressed twice and held, reveals but never grades`, async ({ page }) => {
                await startReview(page);
                const before = await progressOf(page);
                if (focused) await showAnswerButton(page).focus();
                await page.keyboard.press(key);
                await page.keyboard.press(key);
                await expectRevealedUngraded(page);
                await doublePressOver(page);
                await page.keyboard.press(key);
                await page.keyboard.down(key);
                await page.keyboard.down(key);
                await page.keyboard.up(key);
                await expectRevealedUngraded(page);
                expect(await progressOf(page)).toEqual(before);
            });
        }

        test(`${key} on a grade reached with Tab grades once and stays on the answer`, async ({ page }) => {
            await startReview(page, [CARD_ID, 'hello-cat-01']);
            const { card } = (await storedQuiz(page)).queue[0];
            await page.keyboard.press(key);
            await expect(gradeGroup(page)).toBeFocused();
            await page.keyboard.press('Tab');
            await expect(gradeButton(page, 'Again')).toBeFocused();
            await page.keyboard.press('Tab');
            await expect(gradeButton(page, 'Hard')).toBeFocused();
            await doublePressOver(page);
            await page.keyboard.press(key);

            await expect(gotIt(page)).toBeFocused();
            await expect(gradeButton(page, 'Hard')).toHaveAttribute('aria-pressed', 'true');
            const quiz = await storedQuiz(page);
            expect([quiz.index, quiz.selected, quiz.results.length]).toEqual([0, 1, 1]);
            expect((await progressOf(page, card.id)).repetitions).toBe(4);
        });
    }

    test('holding Enter on a focused grade grades once and does not advance', async ({ page }) => {
        await startReview(page, [CARD_ID, 'hello-cat-01']);
        await page.keyboard.press('Enter');
        await gradeButton(page, 'Good').focus();
        await doublePressOver(page);
        for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
        await expect(gotIt(page)).toBeVisible();
        const quiz = await storedQuiz(page);
        expect([quiz.index, quiz.selected, quiz.results.length]).toEqual([0, 2, 1]);
    });

    test('keys landing together grade only an answer that was on screen, and only once', async ({ page }) => {
        await startReview(page);
        const burst = (keys: string[]) =>
            page.evaluate((list) => {
                for (const key of list) {
                    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
                }
            }, keys);
        await burst(['Enter', '3']);
        await expectRevealedUngraded(page);
        await doublePressOver(page);
        await burst(['3', '4', 'Enter', '1']);
        await expect(gotIt(page)).toBeVisible();
        const quiz = await storedQuiz(page);
        expect([quiz.index, quiz.selected, quiz.results.length]).toEqual([0, 2, 1]);
        expect((await progressOf(page)).repetitions).toBe(4);
    });

    test('a double tap on Show answer does not grade', async ({ page }) => {
        await startReview(page);
        const box = await showAnswerButton(page).boundingBox();
        if (!box) throw new Error('Show answer has no box');
        await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        await expectRevealedUngraded(page);
        await gradeRecall(page, 'Good');
        expect((await storedQuiz(page)).results).toHaveLength(1);
    });

    test('a grade pressed right after the reveal is ignored, wherever the button lands', async ({ page }) => {
        await startReview(page);
        await page.evaluate(async () => {
            const find = (label: RegExp) =>
                [...document.querySelectorAll('button')].find((b) =>
                    label.test(b.getAttribute('aria-label') ?? b.textContent),
                );
            find(/^Show answer/)?.click();
            while (!find(/^Good,/)) await new Promise(requestAnimationFrame);
            find(/^Good,/)?.click();
        });
        await expectRevealedUngraded(page);
        await gradeRecall(page, 'Good');
        expect((await storedQuiz(page)).selected).toBe(2);
    });

    for (const how of ['double click', 'double tap', 'Enter', 'Space']) {
        test(`${how} on "Got it" opens the next recall card without revealing it`, async ({ page, hasTouch }) => {
            test.skip(how === 'double tap' && !hasTouch, 'needs a touch screen');
            await startReview(page, [CARD_ID, 'hello-cat-01']);
            await gradeRecall(page, 'Good');
            await expect(gotIt(page)).toBeFocused();
            await gotIt(page).scrollIntoViewIfNeeded();
            if (how === 'Enter' || how === 'Space') {
                await page.keyboard.press(how);
                await page.keyboard.press(how);
            } else {
                const box = await gotIt(page).boundingBox();
                if (!box) throw new Error('Got it has no box');
                const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
                if (how === 'double click') {
                    await page.mouse.dblclick(x, y);
                } else {
                    await page.touchscreen.tap(x, y);
                    await page.touchscreen.tap(x, y);
                }
            }
            await expect(showAnswerButton(page)).toBeVisible();
            const quiz = await storedQuiz(page);
            expect([quiz.index, quiz.revealed]).toEqual([1, undefined]);

            await pressKeyUntil(page, 'Space', gradeGroup(page));
            await pressKeyUntil(page, '3', gotIt(page));
            await pressKeyUntil(page, 'Enter', quizSummary(page));
            await expect(page.getByText('2 of 2 correct on the first try')).toBeVisible();
        });
    }

    test('an immediate second Show answer press after an advance is ignored', async ({ page }) => {
        await startReview(page, [CARD_ID, 'hello-cat-01']);
        await gradeRecall(page, 'Good');
        await page.evaluate(async () => {
            const find = (label: RegExp) =>
                [...document.querySelectorAll('button')].find((b) => label.test(b.textContent));
            find(/^Got it/)?.click();
            while (!find(/^Show answer/)) await new Promise(requestAnimationFrame);
            find(/^Show answer/)?.click();
        });
        await expect(showAnswerButton(page)).toBeVisible();
        expect((await storedQuiz(page)).revealed).toBeUndefined();
        await revealRecall(page);
    });

    test('Enter on a focused header control presses it instead of revealing', async ({ page }) => {
        await startReview(page);
        const reading = page.getByRole('switch', { name: /Furigana/ });
        await expect(reading).toBeChecked();
        await reading.focus();
        await page.keyboard.press('Enter');
        await expect(reading).not.toBeChecked();
        await expectUnrevealed(page);
        await page.getByRole('button', { name: /^Back to level path/ }).focus();
        await page.keyboard.press('Enter');
        await expectHome(page);
    });

    test('the live region is rendered before the answer fills it, and takes no room', async ({ page }) => {
        await startReview(page);
        const region = await answerShown(page).evaluate((el) => ({
            display: getComputedStyle(el).display,
            live: el.getAttribute('aria-live'),
            height: el.getBoundingClientRect().height,
        }));
        expect(region).toEqual({ display: 'block', live: 'polite', height: 0 });
    });

    for (const minutesAhead of [0, 60]) {
        const name = minutesAhead === 0 ? 'just now' : 'by a clock that runs an hour ahead';
        test(`another tab reviews the card ${name} while its answer is shown`, async ({ page, context }) => {
            await startReview(page);
            await revealRecall(page);
            const shown = await intervalOf(page, 'Good');

            const other = await context.newPage();
            await other.goto('/');
            const reviewedAt = await other.evaluate(
                ([key, id, ahead]) => {
                    const all = JSON.parse(window.localStorage.getItem(key) ?? '{}') as Record<
                        string,
                        UserPairProgress
                    >;
                    const entry = all[id];
                    const reviewed = new Date(Date.now() + ahead * 60_000).toISOString();
                    const due = new Date(Date.parse(reviewed) + 20 * 86_400_000).toISOString();
                    all[id] = {
                        ...entry,
                        repetitions: entry.repetitions + 1,
                        lastReviewedAt: reviewed,
                        dueDate: due,
                        fsrs: { ...entry.fsrs, stability: 20, stabilityFast: 20, dueAt: due, lastReviewAt: reviewed },
                    };
                    window.localStorage.setItem(key, JSON.stringify(all));
                    return reviewed;
                },
                [PROGRESS_KEY, `en->ja:${CARD_ID}`, minutesAhead] as const,
            );
            await other.close();

            await expect.poll(() => intervalOf(page, 'Good')).not.toBe(shown);
            await expectRevealedUngraded(page);
            const updated = await intervalOf(page, 'Good');
            await gradeRecall(page, 'Good');
            const progress = await progressOf(page);
            expect(progress.repetitions).toBe(5);
            expect(Date.parse(progress.lastReviewedAt)).toBeGreaterThanOrEqual(Date.parse(reviewedAt));
            expect(scheduledInterval(progress)).toBe(updated);
        });
    }

    for (const [width, height] of [
        [375, 667],
        [1280, 720],
        [360, 640],
    ]) {
        for (const cardId of [CARD_ID, 'strong-point-cat-01']) {
            test(`all grades fit on screen after the reveal at ${width}×${height} (${cardId})`, async ({ page }) => {
                await page.setViewportSize({ width, height });
                await startReview(page, [cardId]);
                await showAnswerButton(page).click();
                await expect(gradeButtons(page)).toHaveCount(4);
                expect(await page.evaluate(() => window.scrollY)).toBe(0);
                const bar = await page.getByTestId('session-progress').boundingBox();
                for (const button of await gradeButtons(page).all()) {
                    const box = await button.boundingBox();
                    if (!box || !bar) throw new Error('not laid out');
                    expect(box.y).toBeGreaterThan(0);
                    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
                }
                await captureState(page, `story-29-revealed-${width}x${height}-${cardId}`);
            });
        }
    }

    for (const [i, grade] of GRADES.entries()) {
        test(`${grade} (key ${i + 1}) schedules the interval its button shows`, async ({ page }) => {
            await startReview(page);
            await page.keyboard.press('Space');
            await expectRevealedUngraded(page);
            const shown = await Promise.all(GRADES.map((name) => intervalOf(page, name)));
            expect(new Set(shown).size).toBe(4);

            await pressKeyUntil(page, String(i + 1), gotIt(page));
            await expect(page.getByText(grade === 'Again' ? 'Not quite!' : 'Purr-fect!')).toBeVisible();
            await expect(answerShown(page).locator('[data-phrase]')).toBeVisible();
            await expect(gradeButton(page, grade)).toHaveAttribute('aria-pressed', 'true');
            await expect(gradeGroup(page).getByRole('button', { pressed: true })).toHaveCount(1);
            expect(await Promise.all(GRADES.map((name) => intervalOf(page, name)))).toEqual(shown);

            const progress = await progressOf(page);
            expect(progress.repetitions).toBe(4);
            expect(progress.lapses).toBe(grade === 'Again' ? 1 : 0);
            expect(scheduledInterval(progress)).toBe(shown[i]);
            expect((await storedQuiz(page)).results.map((r) => r.correct)).toEqual([grade !== 'Again']);
        });
    }

    test('Again queues an ungraded multiple-choice Second chance and counts as a miss', async ({ page }) => {
        await startReview(page);
        await gradeRecall(page, 'Again');
        const graded = await progressOf(page);
        await gotIt(page).click();

        await expect(page.getByText('Second chance', { exact: true })).toBeVisible();
        await expect(options(page)).toHaveCount(4);
        await expect(showAnswerButton(page)).toHaveCount(0);
        const { queue, index } = await storedQuiz(page);
        expect(queue[index]).toMatchObject({ mode: 'match', isRetry: true });
        await options(page)
            .nth(queue[index].correctIndex ?? -1)
            .click();
        await gotIt(page).click();
        await expect(page.getByText('0 of 1 correct on the first try')).toBeVisible();
        expect(await progressOf(page)).toEqual(graded);
    });

    test('Easy can master a card: the summary counts it and clearing all due celebrates', async ({ page }) => {
        await startReview(page);
        await gradeRecall(page, 'Easy');
        await gotIt(page).click();
        await expect(quizSummary(page)).toBeVisible();
        await expect(page.getByText('1 of 1 correct on the first try')).toBeVisible();
        await expect(page.getByRole('group', { name: 'Session stats' })).toContainText(/1\s*newly mastered/);
        await expect(page.getByText('All caught up!')).toBeVisible();
        await expect(page.getByTestId('celebration-badge')).toBeVisible();
    });

    test('Undo returns to the shown answer, and the next grade replaces the first', async ({ page }) => {
        await startReview(page);
        await page.keyboard.press('Space');
        await expectRevealedUngraded(page);
        const shown = await Promise.all(GRADES.map((name) => intervalOf(page, name)));

        await pressKeyUntil(page, '1', gotIt(page));
        await expect(undoButton(page)).toBeVisible();
        expect((await storedQuiz(page)).queue).toHaveLength(2);
        await page.keyboard.press('z');
        await expectRevealedUngraded(page);
        await expect(gradeGroup(page)).toBeFocused();
        expect((await storedQuiz(page)).queue).toHaveLength(1);
        expect(await Promise.all(GRADES.map((name) => intervalOf(page, name)))).toEqual(shown);

        await page.reload();
        await expectRevealedUngraded(page);
        expect(await Promise.all(GRADES.map((name) => intervalOf(page, name)))).toEqual(shown);

        await pressKeyUntil(page, '4', gotIt(page));
        await expect(gotIt(page)).toBeVisible();
        const progress = await progressOf(page);
        expect([progress.repetitions, progress.lapses]).toEqual([4, 0]);
        expect(scheduledInterval(progress)).toBe(shown[3]);
    });

    for (const theme of ['light', 'dark'] as const) {
        test(`a reload resumes before the reveal, after it and after the grade (${theme}, 360px)`, async ({ page }) => {
            await page.setViewportSize({ width: 360, height: 800 });
            await seedStorage(page, 'lingocat:settings', JSON.stringify({ theme }));
            await startReview(page);
            await page.reload();
            await expectUnrevealed(page);
            await captureState(page, `story-29-question-${theme}`);

            await showAnswerButton(page).click();
            await page.reload();
            await expectRevealedUngraded(page);
            expect(await overflowingElements(gradeGroup(page))).toEqual([]);
            const boxes = await gradeButtons(page).evaluateAll((buttons) =>
                buttons.map((b) => {
                    const { left, top, width, height } = b.getBoundingClientRect();
                    return { left, top, width, height, text: b.textContent };
                }),
            );
            boxes.forEach((box, i) => {
                expect(box.text).toContain(GRADES[i]);
                expect(box.top).toBe(boxes[0].top);
                if (i > 0) expect(box.left).toBeGreaterThan(boxes[i - 1].left);
                expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
            });
            await captureState(page, `story-29-revealed-${theme}`);

            await gradeRecall(page, 'Good');
            const progress = await progressOf(page);
            await page.reload();
            await expect(gotIt(page)).toBeVisible();
            await expect(gotIt(page)).toBeFocused();
            await expect(gradeButton(page, 'Good')).toHaveAttribute('aria-pressed', 'true');
            expect(await intervalOf(page, 'Good')).toBe(scheduledInterval(progress));
            expect(await progressOf(page)).toEqual(progress);
            await captureState(page, `story-29-graded-${theme}`);
        });
    }
});

test.describe('everything else stays multiple choice', () => {
    const modes = async (page: Page) => (await storedQuiz(page)).queue.map((q) => q.mode);

    test('Review of cards still being learned', async ({ page }) => {
        await seedStorage(page, PROGRESS_KEY, seed(unitCardIds('greetings'), { status: 'learning' }));
        await gotoHome(page);
        await page.getByRole('button', { name: 'Review All Due (8)' }).click();
        await expect(options(page)).toHaveCount(4);
        expect(await modes(page)).not.toContain('recall');
    });

    test('a level quiz and Tough Cats over cards in review', async ({ page }) => {
        await seedStorage(page, PROGRESS_KEY, seed(unitCardIds('greetings'), { lapses: 9 }));
        await gotoHome(page);
        await startQuiz(page, LEVEL_1);
        await expect(options(page)).toHaveCount(4);
        expect(await modes(page)).not.toContain('recall');
        await page.keyboard.press('Escape');
        await expectHome(page);

        await page.getByRole('button', { name: 'Tough Cats (8)' }).click();
        await expect(options(page)).toHaveCount(4);
        expect(await modes(page)).not.toContain('recall');
    });

    test('new cards in a Review that also recalls others', async ({ page }) => {
        await seedStorage(page, PROGRESS_KEY, seed([CARD_ID]));
        await gotoHome(page);
        await introduceCardsNow(page, ['hello-cat-01']);
        await page.evaluate((key) => {
            const all = JSON.parse(window.localStorage.getItem(key) ?? '{}') as Record<string, UserPairProgress>;
            all['en->ja:hello-cat-01'].dueDate = new Date(0).toISOString();
            window.localStorage.setItem(key, JSON.stringify(all));
        }, PROGRESS_KEY);
        await gotoHome(page);
        await page.getByRole('button', { name: 'Review All Due (2)' }).click();
        await expect(options(page).first().or(showAnswerButton(page))).toBeVisible();
        const { queue } = await storedQuiz(page);
        const modeOf = (cardId: string) => queue.find((q) => q.card.id === cardId)?.mode;
        expect(modeOf(CARD_ID)).toBe('recall');
        expect(modeOf('hello-cat-01')).not.toBe('recall');
    });
});
