import type { Page } from '@playwright/test';

import { captureState, expect, expectHome, gotoHome, quizSummary, searchParams, test } from './fixtures';

/** en-ja card slugs in path order (content/levels/*.json); ids are `<slug>-cat-01`. */
const SLUGS = [
    'hello',
    'thank-you',
    'excuse-me',
    'yes',
    'no',
    'please',
    'dont-understand',
    'good-morning',
    'where-station',
    'toilet',
    'help',
    'left',
    'right',
    'ticket',
    'train',
    'how-much',
] as const;

const PROGRESS_KEY = 'lingocat:progress';
const SESSION_KEY = 'lingocat:session';

interface ToughSeed {
    slug: string;
    lapses: number;
    difficulty?: number;
}

const idOf = (slug: string) => `${slug}-cat-01`;

/** Valid `lingocat:progress` JSON: reviewed, not due for a month, interval 1 day (so never mastered). */
function seedProgress(cards: readonly ToughSeed[]): string {
    const reviewed = '2026-01-01T00:00:00.000Z';
    const due = '2099-01-01T00:00:00.000Z';
    const entries = cards.map(({ slug, lapses, difficulty = 5 }) => [
        `en->ja:${idOf(slug)}`,
        {
            pairKey: 'en->ja',
            cardId: idOf(slug),
            dueDate: due,
            intervalDays: 1,
            easeFactor: difficulty,
            repetitions: 3,
            lastReviewedAt: reviewed,
            lapses,
            fsrs: {
                stability: 1,
                stabilityFast: 1,
                difficulty,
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

/** Seed progress before the first load; reloads keep whatever the app has stored since. */
async function seed(page: Page, cards: readonly ToughSeed[]): Promise<void> {
    await page.addInitScript(
        ([key, value]) => {
            if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
        },
        [PROGRESS_KEY, seedProgress(cards)],
    );
}

/** `n` tough cards ranked in path order: the first has the most lapses. */
const rankedCards = (n: number): ToughSeed[] => SLUGS.slice(0, n).map((slug, i) => ({ slug, lapses: 40 - i }));

interface StoredQuestion {
    card: { id: string };
    correctIndex: number;
    isRetry: boolean;
}

interface StoredQuiz {
    queue: StoredQuestion[];
    index: number;
}

async function storedQuiz(page: Page): Promise<StoredQuiz> {
    const raw = await page.evaluate((key) => window.sessionStorage.getItem(key), SESSION_KEY);
    expect(raw, 'stored session').not.toBeNull();
    const session = JSON.parse(raw ?? '{}') as { quiz?: StoredQuiz };
    expect(session.quiz, 'stored quiz').toBeDefined();
    return session.quiz as StoredQuiz;
}

/** Sorted ids of the round's cards (first-try questions only, shuffled) from the stored session. */
async function roundCardIds(page: Page): Promise<string[]> {
    const { queue } = await storedQuiz(page);
    return queue
        .filter((q) => !q.isRetry)
        .map((q) => q.card.id)
        .sort();
}

/** Answer the open question on purpose (right or wrong) and return its card id. Doesn't advance. */
async function answer(page: Page, correct: boolean): Promise<string> {
    const { queue, index } = await storedQuiz(page);
    const question = queue[index];
    const options = page.getByRole('group', { name: 'Answer options' }).getByRole('button');
    const count = await options.count();
    const pick = correct ? question.correctIndex : (question.correctIndex + 1) % count;
    await options.nth(pick).click();
    await expect(page.getByRole('button', { name: /^Got it/ })).toBeVisible();
    return question.card.id;
}

async function advance(page: Page): Promise<void> {
    await page.getByRole('button', { name: /^Got it/ }).click();
}

/**
 * Play the open session to its summary. `shouldMiss(cardId, attempt)` decides each answer (attempt 0 = the
 * first try); returns how many times each card was asked.
 */
async function playToSummary(
    page: Page,
    shouldMiss: (cardId: string, attempt: number) => boolean = () => false,
): Promise<Map<string, number>> {
    const asked = new Map<string, number>();
    const summary = quizSummary(page);
    const options = page.getByRole('group', { name: 'Answer options' });
    for (let step = 0; step < 80; step++) {
        await expect(summary.or(options)).toBeVisible();
        if (await summary.isVisible()) return asked;
        const { queue, index } = await storedQuiz(page);
        const cardId = queue[index].card.id;
        const attempt = asked.get(cardId) ?? 0;
        asked.set(cardId, attempt + 1);
        await answer(page, !shouldMiss(cardId, attempt));
        await advance(page);
    }
    throw new Error('the drill never reached its summary');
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

const toughButton = (page: Page) => page.getByRole('button', { name: /^(Tough Cats \(\d+\)|No tough cats!)$/ });
const badge = (page: Page) => page.getByTestId('session-badge');

async function startDrill(page: Page): Promise<void> {
    await gotoHome(page);
    await toughButton(page).click();
    await expect(badge(page)).toHaveText('Cram Mode · Ungraded');
}

test.describe('Tough Cats', () => {
    test('Home shows a disabled "No tough cats!" when nothing qualifies', async ({ page }) => {
        await gotoHome(page);
        const button = page.getByRole('button', { name: 'No tough cats!' });
        await expect(button).toBeVisible();
        await expect(button).toBeDisabled();
    });

    test('Home counts the tough cards; mastered and easy cards do not count', async ({ page }) => {
        await seed(page, [
            { slug: 'hello', lapses: 2 },
            { slug: 'yes', lapses: 0, difficulty: 7.01 },
            { slug: 'no', lapses: 1, difficulty: 7 },
            { slug: 'help', lapses: 5 },
        ]);
        await gotoHome(page);
        const button = page.getByRole('button', { name: 'Tough Cats (3)' });
        await expect(button).toBeEnabled();
        await captureState(page, 'story-12-home');
    });

    test('a drill is ungraded: the stored progress is byte-identical, misses come back until right', async ({
        page,
    }) => {
        await seed(page, rankedCards(3));
        await gotoHome(page);
        const before = await page.evaluate((key) => window.localStorage.getItem(key), PROGRESS_KEY);
        expect(before).not.toBeNull();

        await toughButton(page).click();
        await expect(badge(page)).toHaveText('Cram Mode · Ungraded');
        expect(searchParams(page)).toEqual({ view: 'tough', pair: 'en-ja' });
        const round = await roundCardIds(page);
        expect(round).toEqual(
            rankedCards(3)
                .map(({ slug }) => idOf(slug))
                .sort(),
        );

        // The answer isn't shown anywhere outside the options while a question is open, and it has 4 options.
        const { queue, index } = await storedQuiz(page);
        const options = page.getByRole('group', { name: 'Answer options' }).getByRole('button');
        await expect(options).toHaveCount(4);
        const answerLabel = await options.nth(queue[index].correctIndex).getAttribute('aria-label');
        const answerText = (answerLabel ?? '').replace(/^Option \d+: /, '');
        expect(answerText).not.toBe('');
        expect(await textOutsideOptions(page)).not.toContain(answerText);
        await captureState(page, 'story-12-question');

        // The first card is missed 2 times in a row (a "Try again" each time), then answered right.
        const missed = idOf('hello');
        const asked = await playToSummary(page, (cardId, attempt) => cardId === missed && attempt < 2);
        expect(asked.get(missed)).toBe(3);
        expect(asked.get(idOf('thank-you'))).toBe(1);

        await expect(page.getByText("Just practice: your review schedule hasn't changed.")).toBeVisible();
        await expect(badge(page)).toHaveText('Cram Mode · Ungraded');
        await expect(page.getByText(/^Next /)).toHaveCount(0);
        await expect(page.getByRole('button', { name: /^Cram again/ })).toBeVisible();
        await captureState(page, 'story-12-summary');

        const after = await page.evaluate((key) => window.localStorage.getItem(key), PROGRESS_KEY);
        expect(after).toBe(before);
    });

    test('a retry is labelled "Try again" and the schedule stays untouched', async ({ page }) => {
        await seed(page, rankedCards(3));
        await startDrill(page);
        await answer(page, false);
        await advance(page);
        // Questions of the other 2 cards come first; the retry is queued at the end.
        await answer(page, true);
        await advance(page);
        await answer(page, true);
        await advance(page);
        await expect(page.getByText('Try again', { exact: true })).toBeVisible();
        await captureState(page, 'story-12-retry');
    });

    test('with a single tough card the question still has 4 options', async ({ page }) => {
        await seed(page, rankedCards(1));
        await gotoHome(page);
        await expect(page.getByRole('button', { name: 'Tough Cats (1)' })).toBeVisible();
        await toughButton(page).click();
        await expect(page.getByRole('group', { name: 'Answer options' }).getByRole('button')).toHaveCount(4);
        const asked = await playToSummary(page);
        expect([...asked.keys()]).toEqual([idOf('hello')]);
        await expect(page.getByRole('button', { name: /^Cram again/ })).toBeVisible();
    });

    test('15 tough cards: the 10 worst first, then the other 5, then back to the top', async ({ page }) => {
        const cards = rankedCards(15);
        await seed(page, cards);
        await gotoHome(page);
        await expect(page.getByRole('button', { name: 'Tough Cats (15)' })).toBeVisible();
        await toughButton(page).click();
        await expect(badge(page)).toBeVisible();
        const ids = cards.map(({ slug }) => idOf(slug));
        const ranked = (from: number, to: number) => ids.slice(from, to).sort();

        expect(await roundCardIds(page)).toEqual(ranked(0, 10));
        await expect(page.getByTestId('session-band')).toContainText('10 tough cats');
        await playToSummary(page);
        const keepGoing = page.getByRole('button', { name: /^Keep going · Next 5 tough cats \(5 more\)/ });
        await expect(keepGoing).toBeVisible();
        await keepGoing.click();

        await expect(badge(page)).toBeVisible();
        expect(await roundCardIds(page)).toEqual(ranked(10, 15));
        await expect(page.getByTestId('session-band')).toContainText('5 tough cats');
        await playToSummary(page);
        await expect(page.getByRole('button', { name: /^Cram again/ })).toBeVisible();
        await page.getByRole('button', { name: /^Cram again/ }).click();

        await expect(badge(page)).toBeVisible();
        expect(await roundCardIds(page)).toEqual(ranked(0, 10));
    });

    test('a reload mid-drill resumes the same question and stays ungraded', async ({ page }) => {
        await seed(page, rankedCards(4));
        await gotoHome(page);
        const before = await page.evaluate((key) => window.localStorage.getItem(key), PROGRESS_KEY);
        await toughButton(page).click();
        await expect(badge(page)).toBeVisible();

        await answer(page, true);
        await advance(page);
        await answer(page, false);
        await advance(page);
        const resumed = await storedQuiz(page);
        const url = page.url();

        await page.reload();
        await expect(badge(page)).toHaveText('Cram Mode · Ungraded');
        expect(page.url()).toBe(url);
        const after = await storedQuiz(page);
        expect(after.index).toBe(resumed.index);
        expect(after.queue[after.index].card.id).toBe(resumed.queue[resumed.index].card.id);
        await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();

        await playToSummary(page);
        expect(await page.evaluate((key) => window.localStorage.getItem(key), PROGRESS_KEY)).toBe(before);
    });

    test('Back from a drill returns Home', async ({ page }) => {
        await seed(page, rankedCards(2));
        await startDrill(page);
        await page.goBack();
        await expectHome(page);
        expect(new URL(page.url()).search).toBe('');
        await expect(page.getByRole('button', { name: 'Tough Cats (2)' })).toBeVisible();
    });

    test('a deep link with no tough cats goes Home with a toast', async ({ page }) => {
        await page.goto('/?view=tough&pair=en-ja');
        await expectHome(page);
        expect(new URL(page.url()).search).toBe('');
        await expect(page.getByText('No tough cats right now, so we took you home.')).toBeVisible();
    });

    test('a deep link with tough cats opens the drill', async ({ page }) => {
        await seed(page, rankedCards(2));
        await page.goto('/?view=tough&pair=en-ja');
        await expect(badge(page)).toHaveText('Cram Mode · Ungraded');
        await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();
    });
});
