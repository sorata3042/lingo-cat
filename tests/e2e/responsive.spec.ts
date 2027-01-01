import type { Locator, Page } from '@playwright/test';

import {
    captureState,
    expect,
    expectHome,
    checkButton,
    finishQuiz,
    forceNextRandom,
    gotoHome,
    gradeGroup,
    gradeRecall,
    LEVEL_1,
    LEVEL_2,
    LEVEL_3,
    openLaterLevelsNow,
    overflowingElements,
    quizSummary,
    showAnswerButton,
    test,
    startLearn,
    startQuiz,
    storedTiles,
    openVocabulary,
    openUnit,
    openLanguages,
    placeTiles,
    unitCardIds,
    introduceCardsNow,
    testOutUnit,
    openCheckpoint,
    BEGINNER_1_UNITS,
} from './fixtures';

/**
 * Layout matrix: walks the main views and their mid-use states at standard screen sizes and checks each for
 * sideways scrolling and overflowing elements. On touch screens (`(pointer: coarse)`: the mobile project) it also
 * checks for small tap targets and for inputs small enough to make iOS zoom in; controls enlarge themselves with
 * Tailwind's `pointer-coarse:` variants, so mouse layouts keep their compact sizes. Every state is captured with `captureState` (`responsive-<size>-<state>`) for the
 * ui-verifier's screenshot review. New views and interactive states belong in this walk too.
 *
 * The desktop project (mouse) runs every size; the mobile project (touch, phone pixel ratio) only phone and tablet.
 */
const VIEWPORTS = [
    { name: 'phone', width: 360, height: 800, mobile: true },
    { name: 'tablet', width: 768, height: 1024, mobile: true },
    { name: 'laptop', width: 1280, height: 800, mobile: false },
    { name: 'wide', width: 1920, height: 1080, mobile: false },
] as const;

type Viewport = (typeof VIEWPORTS)[number];

const MIN_TARGET = 44;
/** iOS Safari zooms into inputs and selects whose text is smaller than this. */
const MIN_INPUT_FONT = 16;

const LEVEL_1_TITLE = 'Cat Greetings & Basics';

const ALL_CARD_IDS = [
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
    'water-please',
    'coffee',
    'delicious',
    'hungry',
    'check-please',
    'menu',
    'spicy',
    'delicious-fish',
].map((slug) => `${slug}-cat-01`);

function allToughProgress(cardIds: readonly string[] = ALL_CARD_IDS): string {
    const reviewed = '2026-01-01T00:00:00.000Z';
    const due = '2026-01-02T00:00:00.000Z';
    const entries = cardIds.map((cardId, i) => [
        `en->ja:${cardId}`,
        {
            pairKey: 'en->ja',
            cardId,
            dueDate: due,
            intervalDays: 1,
            easeFactor: 5,
            repetitions: 3,
            lastReviewedAt: reviewed,
            lapses: cardIds.length + 4 - i,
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

function masteryCrossingProgress(): string {
    const now = Date.now();
    const reviewed = new Date(now - 12 * 86_400_000).toISOString();
    const due = new Date(now - 2 * 86_400_000).toISOString();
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

async function answerStoredQuestionRight(page: Page): Promise<void> {
    const correctIndex = await page.evaluate(() => {
        const session = JSON.parse(window.sessionStorage.getItem('lingocat:session') ?? '{}') as {
            quiz: { index: number; queue: { correctIndex: number }[] };
        };
        return session.quiz.queue[session.quiz.index].correctIndex;
    });
    await page.getByRole('group', { name: 'Answer options' }).getByRole('button').nth(correctIndex).click();
}

async function answerCramQuestionRight(page: Page): Promise<void> {
    const correctIndex = await page.evaluate(() => {
        const session = JSON.parse(window.sessionStorage.getItem('lingocat:session') ?? '{}') as {
            quiz: { index: number; queue: { correctIndex: number }[] };
        };
        return session.quiz.queue[session.quiz.index].correctIndex;
    });
    await page.getByRole('group', { name: 'Answer options' }).getByRole('button').nth(correctIndex).click();
    await page.getByRole('button', { name: /^Got it/ }).click();
}

async function smallTapTargets(scope: Locator): Promise<string[]> {
    return scope.evaluate((root, min) => {
        const selector =
            'button, a[href], input:not([type="hidden"]), select, textarea, summary, label:has(input), [role="button"], [role="switch"], [role="radio"], [role="tab"]';
        const found: string[] = [];
        for (const el of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            if (rect.width <= 1 || rect.height <= 1 || style.visibility === 'hidden') continue;
            if (el.closest('[inert], [aria-hidden="true"]')) continue;
            if (rect.width >= min && rect.height >= min) continue;
            const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ');
            found.push(
                `${el.tagName.toLowerCase()} "${name.slice(0, 40)}" ${Math.round(rect.width)}×${Math.round(rect.height)}`,
            );
        }
        return found;
    }, MIN_TARGET);
}

async function smallInputText(scope: Locator): Promise<string[]> {
    return scope.evaluate((root, min) => {
        const found: string[] = [];
        for (const el of Array.from(root.querySelectorAll<HTMLElement>('input, select, textarea'))) {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 1 || rect.height <= 1) continue;
            const size = parseFloat(getComputedStyle(el).fontSize);
            if (size < min) {
                found.push(`${el.tagName.toLowerCase()} "${el.getAttribute('aria-label') ?? el.id}" ${size}px`);
            }
        }
        return found;
    }, MIN_INPUT_FONT);
}

async function checkState(
    page: Page,
    viewport: Viewport,
    state: string,
    scope: Locator,
    touch: boolean,
): Promise<void> {
    await captureState(page, `responsive-${viewport.name}-${state}`);
    const where = `${state} at ${viewport.width}×${viewport.height}`;

    const pageOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect.soft(pageOverflow, `${where}: the page scrolls sideways`).toBeLessThanOrEqual(0);
    expect.soft(await overflowingElements(scope), `${where}: overflowing elements`).toEqual([]);

    if (touch) {
        expect.soft(await smallTapTargets(scope), `${where}: tap targets under ${MIN_TARGET}px`).toEqual([]);
        expect.soft(await smallInputText(scope), `${where}: input text under ${MIN_INPUT_FONT}px`).toEqual([]);
    }
}

const IPHONE_UA =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

test.describe('iOS install popover', () => {
    test.use({ userAgent: IPHONE_UA });

    for (const viewport of VIEWPORTS.filter((size) => size.mobile)) {
        test(`layout at ${viewport.name} ${viewport.width}×${viewport.height}`, async ({ page }, testInfo) => {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            const touch = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
            expect(touch, 'pointer: coarse').toBe(testInfo.project.name === 'mobile');

            await gotoHome(page);
            const pill = page.getByRole('button', { name: 'Install App' });
            await pill.click();
            await expect(page.getByText('Tap Share → Add to Home Screen')).toBeVisible();
            await checkState(page, viewport, 'install-popover', page.locator('body'), touch);
        });
    }
});

for (const viewport of VIEWPORTS) {
    test(`layout at ${viewport.name} ${viewport.width}×${viewport.height}`, async ({ page }, testInfo) => {
        test.setTimeout(90_000);
        test.skip(
            testInfo.project.name === 'mobile' && !viewport.mobile,
            'desktop sizes only run in the desktop project',
        );
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        const body = page.locator('body');
        const touch = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
        // The touch checks must never skip silently: the mobile project is the touch one.
        expect(touch, 'pointer: coarse').toBe(testInfo.project.name === 'mobile');

        await gotoHome(page);
        await checkState(page, viewport, 'home', body, touch);

        await openUnit(page, LEVEL_1);
        await checkState(page, viewport, 'unit-popover', body, touch);
        await page.keyboard.press('Escape');

        await page.getByRole('button', { name: /^Beginner 1 Units/ }).click();
        await expect(page.getByRole('list', { name: 'Sections' })).toBeVisible();
        await checkState(page, viewport, 'section-selector', body, touch);
        await page.keyboard.press('Escape');

        // Scoped to the panel: it is meant to be wider than the header button it hangs from.
        const languages = await openLanguages(page);
        await checkState(page, viewport, 'language-panel', languages, touch);
        await page.keyboard.press('Escape');

        await page.evaluate(() => {
            const event = new Event('beforeinstallprompt', { cancelable: true });
            Object.assign(event, { prompt: () => Promise.resolve() });
            window.dispatchEvent(event);
        });
        await expect(page.getByRole('button', { name: 'Install App' })).toBeVisible();
        await checkState(page, viewport, 'home-install', body, touch);

        await openVocabulary(page, LEVEL_1);
        const dialog = page.getByRole('dialog', { name: LEVEL_1_TITLE });
        await expect(dialog.getByRole('list', { name: `${LEVEL_1_TITLE} cards` }).getByRole('button')).toHaveCount(8);
        await checkState(page, viewport, 'gallery', dialog, touch);

        await dialog.getByRole('list').getByRole('button').first().click();
        await expect(dialog.getByRole('region', { name: 'Memory stats' })).toBeVisible();
        await checkState(page, viewport, 'inspector', dialog, touch);

        await forceNextRandom(page, 0.99);
        await dialog.getByRole('button', { name: 'Practice this card' }).click();
        await expect(dialog.getByRole('group', { name: 'Practice question' })).toContainText('What does this mean?');
        await checkState(page, viewport, 'practice-meaning', dialog, touch);

        await dialog.getByRole('button', { name: 'Close' }).click();
        await expect(dialog).toHaveCount(0);

        await startLearn(page, LEVEL_1);
        await expect(page.getByRole('button', { name: /^Got it/ })).toBeVisible();
        await checkState(page, viewport, 'learn', body, touch);
        await page.keyboard.press('Escape');
        await expectHome(page);

        await openLaterLevelsNow(page);
        await openVocabulary(page, LEVEL_3);
        const cafe = page.getByRole('dialog', { name: 'Hungry Cat Cafe' });
        await expect(cafe.locator('rt').first()).toBeVisible();
        await checkState(page, viewport, 'gallery-furigana', cafe, touch);
        await cafe.getByRole('button', { name: 'Close' }).click();
        await expect(cafe).toHaveCount(0);

        await startLearn(page, LEVEL_3);
        await expect(page.locator('article rt')).toHaveText('みず');
        await checkState(page, viewport, 'learn-furigana', body, touch);
        await page.keyboard.press('Escape');
        await expectHome(page);

        await introduceCardsNow(page, unitCardIds('greetings'));
        await startQuiz(page, LEVEL_1);
        const firstOption = page.getByRole('button', { name: /^Option 1:/ });
        const pending = new Set(['quiz-choices', 'quiz-photos', 'quiz-hint-choices', 'quiz-hint-photos']);
        let clawChecked = false;
        for (let question = 0; question < 12 && (pending.size > 0 || !clawChecked); question++) {
            await expect(firstOption).toBeVisible();
            const photos = (await page.getByText('Phrase-to-Meaning Match', { exact: true }).count()) > 0;
            const state = photos ? 'quiz-photos' : 'quiz-choices';
            if (pending.delete(state)) await checkState(page, viewport, state, body, touch);
            const hintState = photos ? 'quiz-hint-photos' : 'quiz-hint-choices';
            if (pending.delete(hintState)) {
                await page.getByRole('button', { name: /^Cat Paw hint/ }).click();
                await expect(
                    page.getByRole('group', { name: 'Answer options' }).getByRole('button', { disabled: false }),
                ).toHaveCount(2);
                await checkState(page, viewport, hintState, body, touch);
                await answerStoredQuestionRight(page);
                await expect(page.getByText('Claw-sisted! (Marked as Hard)')).toBeVisible();
                if (!clawChecked) {
                    clawChecked = true;
                    await expect(page.getByRole('button', { name: /^Undo/ })).toBeVisible();
                    await checkState(page, viewport, 'quiz-claw-sisted', body, touch);
                }
            } else {
                await page
                    .getByRole('group', { name: 'Answer options' })
                    .getByRole('button', { disabled: false })
                    .first()
                    .click();
            }
            await page.getByRole('button', { name: /^Got it/ }).click();
        }
        expect(clawChecked, 'claw-sisted feedback never shown').toBe(true);
        expect(pending, 'quiz states never shown').toEqual(new Set());

        await finishQuiz(page);
        await checkState(page, viewport, 'quiz-summary', body, touch);

        await page.evaluate(
            (progress) => window.localStorage.setItem('lingocat:progress', progress),
            allToughProgress(),
        );
        await page.goto('/');
        await expectHome(page);
        await expect(page.getByRole('button', { name: 'Tough Cats (24)' })).toBeEnabled();
        await expect(page.getByRole('button', { name: 'Review next 10 (24 due)' })).toBeEnabled();
        await checkState(page, viewport, 'home-tough', body, touch);

        // A low draw asks the first card that has tiles as recall.
        await forceNextRandom(page, 0);
        await page.getByRole('button', { name: 'Review next 10 (24 due)' }).click();
        await expect(showAnswerButton(page)).toBeVisible();
        await checkState(page, viewport, 'recall-question', body, touch);
        await showAnswerButton(page).click();
        await expect(gradeGroup(page).getByRole('button')).toHaveCount(4);
        await checkState(page, viewport, 'recall-revealed', body, touch);
        await gradeRecall(page, 'Again');
        await expect(page.getByText('Not quite!')).toBeVisible();
        await checkState(page, viewport, 'recall-graded', body, touch);

        await page.evaluate(
            (progress) => window.localStorage.setItem('lingocat:progress', progress),
            allToughProgress(['strong-point-cat-01']),
        );
        await page.goto('/');
        await expectHome(page);
        await forceNextRandom(page, 0.99);
        await page.getByRole('button', { name: 'Review All Due (1)' }).click();
        await expect(checkButton(page)).toBeVisible();
        await checkState(page, viewport, 'tiles-question', body, touch);
        const { tiles } = await storedTiles(page);
        await placeTiles(page, tiles);
        await checkState(page, viewport, 'tiles-filled', body, touch);
        await checkButton(page).click();
        await expect(page.getByText('Purr-fect!')).toBeVisible();
        await checkState(page, viewport, 'tiles-checked', body, touch);
        await page.evaluate(
            (progress) => window.localStorage.setItem('lingocat:progress', progress),
            allToughProgress(),
        );
        await page.goto('/');
        await expectHome(page);

        await page.getByRole('button', { name: 'Tough Cats (24)' }).click();
        await expect(page.getByTestId('session-badge')).toHaveText('Cram Mode · Ungraded');
        await expect(firstOption).toBeVisible();
        await checkState(page, viewport, 'cram-question', body, touch);

        for (let step = 0; step < 10; step++) await answerCramQuestionRight(page);
        await expect(quizSummary(page)).toBeVisible();
        await expect(page.getByRole('button', { name: /^Keep going · Next 10 tough cats \(14 more\)/ })).toBeVisible();
        await checkState(page, viewport, 'cram-summary', body, touch);

        await page.evaluate(
            (progress) => window.localStorage.setItem('lingocat:progress', progress),
            masteryCrossingProgress(),
        );
        await page.goto('/');
        await expectHome(page);
        await introduceCardsNow(
            page,
            unitCardIds('greetings').filter((id) => id !== 'hello-cat-01'),
        );
        await startQuiz(page, LEVEL_1);
        await expect(firstOption).toBeVisible();
        for (let step = 0; step < 8; step++) await answerCramQuestionRight(page);
        await expect(page.getByRole('heading', { name: 'Flawless, cool cat!' })).toBeVisible();
        await expect(page.getByTestId('celebration-badge')).toBeVisible();
        await expect(page.getByText('Mastered', { exact: true })).toBeVisible();
        await expect(page.getByTestId('paw-celebration')).toHaveCount(0, { timeout: 10_000 });
        await expect(page.getByRole('group', { name: 'Session stats' })).toContainText(/1\s*newly mastered/);
        await checkState(page, viewport, 'celebrated-summary', body, touch);
    });
}

for (const viewport of VIEWPORTS) {
    test(`locked path, test-outs and checkpoint at ${viewport.name} ${viewport.width}×${viewport.height}`, async ({
        page,
    }, testInfo) => {
        test.skip(
            testInfo.project.name === 'mobile' && !viewport.mobile,
            'desktop sizes only run in the desktop project',
        );
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        const body = page.locator('body');
        const touch = testInfo.project.name === 'mobile';
        const answers = page.getByRole('group', { name: 'Answer options' });

        await gotoHome(page);
        await openUnit(page, LEVEL_3);
        await checkState(page, viewport, 'path-locked', body, touch);
        await page.keyboard.press('Escape');

        const locked = await openCheckpoint(page);
        await checkState(page, viewport, 'checkpoint-locked', body, touch);
        await locked.getByRole('button', { name: 'Test out of Beginner 1' }).click();
        await expect(page.getByTestId('session-badge')).toHaveText('Test out · 12 of 15 to pass');
        await expect(answers).toBeVisible();
        await checkState(page, viewport, 'section-testout-question', body, touch);
        await page.keyboard.press('Escape');
        await expect.poll(() => new URL(page.url()).search).toBe('');
        await expectHome(page);

        await testOutUnit(page, LEVEL_2);
        await expect(page.getByTestId('session-badge')).toContainText('Test out');
        await checkState(page, viewport, 'testout-question', body, touch);

        for (let step = 0; step < 8; step++) {
            await page.getByRole('button', { name: /^Option 1:/ }).click();
            await page.getByRole('button', { name: /^Got it/ }).click();
        }
        await expect(page.getByRole('heading', { name: /Not this time|You tested out/ })).toBeVisible();
        await checkState(page, viewport, 'testout-summary', body, touch);

        await page.evaluate(
            (progress) => window.localStorage.setItem('lingocat:progress', progress),
            allToughProgress(unitCardIds(...BEGINNER_1_UNITS)),
        );
        await page.goto('/');
        await expectHome(page);
        const checkpoint = (await openCheckpoint(page)).getByRole('button', { name: 'Take checkpoint' });
        await checkState(page, viewport, 'checkpoint-open', body, touch);

        await checkpoint.click();
        await expect(page.getByText('Checkpoint · Beginner 1')).toBeVisible();
        await expect(answers).toBeVisible();
        await checkState(page, viewport, 'checkpoint-question', body, touch);
    });
}

test('layout of Home with Vietnamese as the source language at phone 360×800', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.addInitScript(() => {
        window.localStorage.setItem('lingocat:settings', JSON.stringify({ sourceLang: 'vi', targetLang: 'ja' }));
    });
    const touch = testInfo.project.name === 'mobile';
    await gotoHome(page);
    await expect(page.getByRole('button', { name: /^Change languages: Tiếng Việt/ })).toBeVisible();
    await checkState(page, VIEWPORTS[0], 'home-vi-ja', page.locator('body'), touch);
});
