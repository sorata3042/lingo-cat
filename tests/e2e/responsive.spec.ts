import type { Locator, Page } from '@playwright/test';

import {
    captureState,
    expect,
    expectHome,
    finishQuiz,
    forceNextRandom,
    gotoHome,
    LEVEL_1,
    LEVEL_3,
    levelCard,
    openLaterLevelsNow,
    overflowingElements,
    quizSummary,
    test,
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

/** Minimum tap target (Apple HIG 44pt; WCAG 2.5.5). */
const MIN_TARGET = 44;
/** iOS Safari zooms into inputs and selects whose text is smaller than this. */
const MIN_INPUT_FONT = 16;

const LEVEL_1_TITLE = 'Cat Greetings & Basics';

/** All 24 en-ja card ids (content/levels/*.json). */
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

/** `lingocat:progress` JSON with every card overdue and tough (lapses 5 to 28): the longest Home button labels. */
function allToughProgress(): string {
    const reviewed = '2026-01-01T00:00:00.000Z';
    const due = '2026-01-02T00:00:00.000Z';
    const entries = ALL_CARD_IDS.map((cardId, i) => [
        `en->ja:${cardId}`,
        {
            pairKey: 'en->ja',
            cardId,
            dueDate: due,
            intervalDays: 1,
            easeFactor: 5,
            repetitions: 3,
            lastReviewedAt: reviewed,
            lapses: 28 - i,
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

/** `lingocat:progress` JSON with "hello" overdue and strong enough that one right answer takes it past 21 days. */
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

/** Answer the open question right (hint or not) with the correct index kept in the stored session; doesn't advance. */
async function answerStoredQuestionRight(page: Page): Promise<void> {
    const correctIndex = await page.evaluate(() => {
        const session = JSON.parse(window.sessionStorage.getItem('lingocat:session') ?? '{}') as {
            quiz: { index: number; queue: { correctIndex: number }[] };
        };
        return session.quiz.queue[session.quiz.index].correctIndex;
    });
    await page.getByRole('group', { name: 'Answer options' }).getByRole('button').nth(correctIndex).click();
}

/** Answer the open cram question right, using the correct index kept in the stored session, then advance. */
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

/** Interactive elements in `scope` (visible, not visually hidden) smaller than {@link MIN_TARGET} either way. */
async function smallTapTargets(scope: Locator): Promise<string[]> {
    return scope.evaluate((root, min) => {
        const selector =
            'button, a[href], input:not([type="hidden"]), select, textarea, summary, label:has(input), [role="button"], [role="switch"], [role="radio"], [role="tab"]';
        const found: string[] = [];
        for (const el of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            // Skip what isn't drawn, and visually hidden inputs whose <label> is the target.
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

/** Inputs, selects and text areas in `scope` with text smaller than {@link MIN_INPUT_FONT}. */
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

/** Capture the state and check its layout. `scope` is what's interactive: an open modal dialog, else the page. */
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

// The iOS "Add to Home Screen" popover under the install pill, at the sizes iPhones and iPads have.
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
        // The walk covers every view and state, so it outgrows the 30s default on a loaded machine.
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

        // Home with the install pill showing (a Chromium-style install offer).
        await page.evaluate(() => {
            const event = new Event('beforeinstallprompt', { cancelable: true });
            Object.assign(event, { prompt: () => Promise.resolve() });
            window.dispatchEvent(event);
        });
        await expect(page.getByRole('button', { name: 'Install App' })).toBeVisible();
        await checkState(page, viewport, 'home-install', body, touch);

        // Vocabulary gallery → card inspector → Phrase-to-Meaning practice (the tallest practice question).
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Vocabulary (8)' }).click();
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

        // A Learn card.
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();
        await expect(page.getByRole('button', { name: /^Got it/ })).toBeVisible();
        await checkState(page, viewport, 'learn', body, touch);
        await page.keyboard.press('Escape');
        await expectHome(page);

        // Furigana over kanji (Level 3): the gallery rows and a Learn card. Leaving at once introduces no card.
        await openLaterLevelsNow(page);
        await levelCard(page, LEVEL_3).getByRole('button', { name: 'Vocabulary (8)' }).click();
        const cafe = page.getByRole('dialog', { name: 'Hungry Cat Cafe' });
        await expect(cafe.locator('rt').first()).toBeVisible();
        await checkState(page, viewport, 'gallery-furigana', cafe, touch);
        await cafe.getByRole('button', { name: 'Close' }).click();
        await expect(cafe).toHaveCount(0);

        await levelCard(page, LEVEL_3).getByRole('button', { name: 'Learn (8)' }).click();
        await expect(page.locator('article rt')).toHaveText('みず');
        await checkState(page, viewport, 'learn-furigana', body, touch);
        await page.keyboard.press('Escape');
        await expectHome(page);

        // Quiz: modes rotate per question, so a stacked-answer question and the photo grid both come up early.
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
        const firstOption = page.getByRole('button', { name: /^Option 1:/ });
        // Each layout is checked plain, then with a Cat Paw hint used (and, once, the "Claw-sisted!" feedback).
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
                    // The answered state, with "Got it" and Undo.
                    await expect(page.getByRole('button', { name: /^Undo/ })).toBeVisible();
                    await checkState(page, viewport, 'quiz-claw-sisted', body, touch);
                }
            } else {
                // Option 1 may be gone after a hint, so click one that is still enabled.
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

        // Tough Cats: Home with both action buttons at their longest, a cram question and the cram summary.
        await page.evaluate(
            (progress) => window.localStorage.setItem('lingocat:progress', progress),
            allToughProgress(),
        );
        await page.goto('/');
        await expectHome(page);
        await expect(page.getByRole('button', { name: 'Tough Cats (24)' })).toBeEnabled();
        await expect(page.getByRole('button', { name: 'Review next 10 (24 due)' })).toBeEnabled();
        await checkState(page, viewport, 'home-tough', body, touch);

        await page.getByRole('button', { name: 'Tough Cats (24)' }).click();
        await expect(page.getByTestId('session-badge')).toHaveText('Cram Mode · Ungraded');
        await expect(firstOption).toBeVisible();
        await checkState(page, viewport, 'cram-question', body, touch);

        for (let step = 0; step < 10; step++) await answerCramQuestionRight(page);
        await expect(quizSummary(page)).toBeVisible();
        await expect(page.getByRole('button', { name: /^Keep going · Next 10 tough cats \(14 more\)/ })).toBeVisible();
        await checkState(page, viewport, 'cram-summary', body, touch);

        // A celebrated summary: all four stats, the paw badge and a "Mastered" row (checked once the paws are gone).
        await page.evaluate(
            (progress) => window.localStorage.setItem('lingocat:progress', progress),
            masteryCrossingProgress(),
        );
        await page.goto('/');
        await expectHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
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

// The unlock order: the locked path of a fresh device, section and level test-outs, then the open checkpoint.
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
        // Phones show only level 1 above the fold: bring the locked cards into the shot.
        await page.getByRole('button', { name: 'Test out of Level 3' }).scrollIntoViewIfNeeded();
        await checkState(page, viewport, 'path-locked', body, touch);

        await page.getByRole('button', { name: 'Test out of Beginner 1' }).click();
        await expect(page.getByTestId('session-badge')).toHaveText('Test out · 12 of 15 to pass');
        await expect(answers).toBeVisible();
        await checkState(page, viewport, 'section-testout-question', body, touch);
        await page.keyboard.press('Escape');
        await expect.poll(() => new URL(page.url()).search).toBe('');
        await expectHome(page);

        await page.getByRole('button', { name: 'Test out of Level 2' }).click();
        await expect(page.getByTestId('session-badge')).toContainText('Test out');
        await checkState(page, viewport, 'testout-question', body, touch);

        for (let step = 0; step < 8; step++) {
            await page.getByRole('button', { name: /^Option 1:/ }).click();
            await page.getByRole('button', { name: /^Got it/ }).click();
        }
        await expect(page.getByRole('heading', { name: /Not this time|You tested out/ })).toBeVisible();
        await checkState(page, viewport, 'testout-summary', body, touch);

        // Every card learned: the path with its checkpoint open, then a checkpoint question.
        await page.evaluate(
            (progress) => window.localStorage.setItem('lingocat:progress', progress),
            allToughProgress(),
        );
        await page.goto('/');
        await expectHome(page);
        const checkpoint = page.getByRole('button', { name: 'Take checkpoint' });
        await checkpoint.scrollIntoViewIfNeeded();
        await checkState(page, viewport, 'checkpoint-open', body, touch);

        await checkpoint.click();
        await expect(page.getByText('Checkpoint · Beginner 1')).toBeVisible();
        await expect(answers).toBeVisible();
        await checkState(page, viewport, 'checkpoint-question', body, touch);
    });
}
