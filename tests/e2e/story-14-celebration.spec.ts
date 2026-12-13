import type { Page } from '@playwright/test';

import { captureState, expect, expectHome, gotoHome, LEVEL_1, levelCard, quizSummary, test } from './fixtures';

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
const SETTINGS_KEY = 'lingocat:settings';
const SESSION_KEY = 'lingocat:session';
const DAY = 24 * 60 * 60 * 1000;

const idOf = (slug: string) => `${slug}-cat-01`;

interface Seed {
    slug: string;
    /** Days since the last review (default 3). */
    reviewedDaysAgo?: number;
    /** Days from now until due (negative = overdue; default -2). */
    dueInDays?: number;
    intervalDays?: number;
    stability?: number;
    lapses?: number;
}

/** Valid `lingocat:progress` JSON of reviewed, `review`-state cards. */
function seedProgress(cards: readonly Seed[]): string {
    const now = Date.now();
    const entries = cards.map(
        ({ slug, reviewedDaysAgo = 3, dueInDays = -2, intervalDays = 1, stability = 1, lapses = 0 }) => {
            const reviewed = new Date(now - reviewedDaysAgo * DAY).toISOString();
            const due = new Date(now + dueInDays * DAY).toISOString();
            return [
                `en->ja:${idOf(slug)}`,
                {
                    pairKey: 'en->ja',
                    cardId: idOf(slug),
                    dueDate: due,
                    intervalDays,
                    easeFactor: 5,
                    repetitions: 3,
                    lastReviewedAt: reviewed,
                    lapses,
                    fsrs: {
                        stability,
                        stabilityFast: stability,
                        difficulty: 5,
                        state: 2,
                        scheduleStatus: 'review',
                        learningStep: 0,
                        dueAt: due,
                        lastReviewAt: reviewed,
                    },
                },
            ];
        },
    );
    return JSON.stringify(Object.fromEntries(entries));
}

/** Seed a localStorage value before the first load; reloads keep whatever the app has stored since. */
async function seedStorage(page: Page, key: string, value: string): Promise<void> {
    await page.addInitScript(
        ([k, v]) => {
            if (window.localStorage.getItem(k) === null) window.localStorage.setItem(k, v);
        },
        [key, value],
    );
}

const seedCards = (page: Page, cards: readonly Seed[]) => seedStorage(page, PROGRESS_KEY, seedProgress(cards));
const seedSounds = (page: Page) => seedStorage(page, SETTINGS_KEY, JSON.stringify({ soundEffects: true }));

type TestWindow = Window & {
    __vibrate: unknown[];
    __audio: { created: number; closed: number };
    __pawLayers: number;
};

/** Records every `navigator.vibrate` call (as `window.__vibrate`). */
async function recordVibrate(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const calls: unknown[] = [];
        (window as unknown as TestWindow).__vibrate = calls;
        Object.defineProperty(navigator, 'vibrate', {
            configurable: true,
            value: (pattern: unknown) => {
                calls.push(pattern);
                return true;
            },
        });
    });
}

/** Counts created and closed AudioContexts (as `window.__audio`). */
async function recordAudio(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const w = window as unknown as TestWindow;
        w.__audio = { created: 0, closed: 0 };
        const Original = window.AudioContext;
        class Tracked extends Original {
            constructor(options?: AudioContextOptions) {
                super(options);
                w.__audio.created += 1;
            }
            close(): Promise<void> {
                w.__audio.closed += 1;
                return super.close();
            }
        }
        window.AudioContext = Tracked;
    });
}

/** Counts every paw layer ever added to the page (as `window.__pawLayers`), however briefly it lived. */
async function recordPawLayers(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const w = window as unknown as TestWindow;
        const layer = '[data-testid="paw-celebration"]';
        w.__pawLayers = 0;
        new MutationObserver((mutations) => {
            for (const node of mutations.flatMap((mutation) => Array.from(mutation.addedNodes))) {
                if (!(node instanceof Element)) continue;
                w.__pawLayers += (node.matches(layer) ? 1 : 0) + node.querySelectorAll(layer).length;
            }
        }).observe(document, { childList: true, subtree: true });
    });
}

const pawLayersMounted = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__pawLayers);
const vibrateCalls = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__vibrate);
const audioCounts = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__audio);

interface StoredQuestion {
    card: { id: string };
    correctIndex: number;
    isRetry: boolean;
}

async function storedQuiz(page: Page): Promise<{ queue: StoredQuestion[]; index: number }> {
    const raw = await page.evaluate((key) => window.sessionStorage.getItem(key), SESSION_KEY);
    expect(raw, 'stored session').not.toBeNull();
    const session = JSON.parse(raw ?? '{}') as { quiz?: { queue: StoredQuestion[]; index: number } };
    expect(session.quiz, 'stored quiz').toBeDefined();
    return session.quiz as { queue: StoredQuestion[]; index: number };
}

/** Answer the open question on purpose (right or wrong); doesn't advance. */
async function answer(page: Page, correct: boolean): Promise<void> {
    const { queue, index } = await storedQuiz(page);
    const question = queue[index];
    const options = page.getByRole('group', { name: 'Answer options' }).getByRole('button');
    const count = await options.count();
    await options.nth(correct ? question.correctIndex : (question.correctIndex + 1) % count).click();
    await expect(page.getByRole('button', { name: /^Got it/ })).toBeVisible();
}

/**
 * Play the open quiz to its summary. `shouldMiss(firstTryNumber, cardId)` decides each first try (numbered from 0);
 * retries are always answered right.
 */
async function playToSummary(page: Page, shouldMiss: (firstTry: number, cardId: string) => boolean = () => false) {
    const summary = quizSummary(page);
    const options = page.getByRole('group', { name: 'Answer options' });
    let firstTry = 0;
    for (let step = 0; step < 80; step++) {
        await expect(summary.or(options)).toBeVisible();
        if (await summary.isVisible()) return;
        const { queue, index } = await storedQuiz(page);
        const question = queue[index];
        const miss = !question.isRetry && shouldMiss(firstTry, question.card.id);
        if (!question.isRetry) firstTry += 1;
        await answer(page, !miss);
        await page.getByRole('button', { name: /^Got it/ }).click();
    }
    throw new Error('the quiz never reached its summary');
}

const pawLayer = (page: Page) => page.getByTestId('paw-celebration');
const badge = (page: Page) => page.getByTestId('celebration-badge');
const stats = (page: Page) => page.getByRole('group', { name: 'Session stats' });

async function startLevelQuiz(page: Page): Promise<void> {
    await gotoHome(page);
    await levelCard(page, LEVEL_1).getByRole('button', { name: 'Quiz' }).click();
    await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();
}

/** Pause the paw layer so it can't end (and unmount) by itself: only the app can remove it from here on. */
async function freezeLayer(page: Page): Promise<void> {
    await expect(pawLayer(page)).toBeVisible();
    await pawLayer(page).evaluate((layer) =>
        layer.getAnimations({ subtree: true }).forEach((animation) => animation.pause()),
    );
    await expect(pawLayer(page)).toBeVisible();
}

/**
 * Freeze the celebration mid-flight and screenshot it (captureState would wait for it to end), then let it end.
 * The layer lives 1.8s, so call this first after reaching the summary.
 */
async function captureCelebration(page: Page, name: string): Promise<void> {
    await expect(pawLayer(page)).toBeVisible();
    await page.evaluate(() => {
        for (const animation of document.getAnimations()) {
            animation.pause();
            animation.currentTime = 900;
        }
    });
    const { project } = test.info();
    await page.screenshot({ path: `${project.outputDir}/states/${project.name}/${name}.png` });
    await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
}

test.describe('Session celebrations', () => {
    test('a perfect level quiz celebrates, vibrates and the layer removes itself', async ({ page }) => {
        await recordVibrate(page);
        await recordAudio(page);
        await recordPawLayers(page);
        await startLevelQuiz(page);
        await playToSummary(page);

        await captureCelebration(page, 'story-14-celebration');
        await expect(pawLayer(page)).toHaveCount(0);
        expect(await pawLayersMounted(page)).toBe(1);
        // The headline and its static badge outlive the layer.
        await expect(page.getByRole('heading', { name: 'Flawless, cool cat!' })).toBeVisible();
        await expect(badge(page)).toBeVisible();
        await captureState(page, 'story-14-summary-celebrated');

        // 8 right answers, then the double pulse once.
        expect(await vibrateCalls(page)).toEqual([...Array<number>(8).fill(10), [20, 60, 20]]);
        // Sounds are off by default: no audio context at all.
        expect(await audioCounts(page)).toEqual({ created: 0, closed: 0 });
    });

    test('the celebration in dark mode', async ({ page }) => {
        await page.emulateMedia({ colorScheme: 'dark' });
        await startLevelQuiz(page);
        await playToSummary(page);
        await captureCelebration(page, 'story-14-celebration-dark');
        await expect(pawLayer(page)).toHaveCount(0);
        await captureState(page, 'story-14-summary-celebrated-dark');
    });

    test('the paws stay inside the viewport and clear of the headline and the score', async ({ page }) => {
        await startLevelQuiz(page);
        await playToSummary(page);
        await freezeLayer(page);
        for (const [width, height] of [
            [360, 800],
            [412, 839],
            [1280, 720],
            [1920, 1080],
        ]) {
            await page.setViewportSize({ width, height });
            const result = await page.evaluate(() => {
                const textRect = (el: Element) => {
                    const range = document.createRange();
                    range.selectNodeContents(el);
                    return range.getBoundingClientRect();
                };
                const headline = document.querySelector('h2') as HTMLElement;
                const texts = [headline, headline.nextElementSibling as HTMLElement].map((el) => ({
                    label: el.textContent,
                    rect: textRect(el),
                }));
                const paws = Array.from(document.querySelectorAll('[data-testid="paw-celebration"] > svg'));
                const problems: string[] = [];
                // Biggest, settled, still opaque, then fading while it drifts up.
                for (const progress of [0.22, 0.36, 0.72, 0.86]) {
                    paws.forEach((paw, index) => {
                        for (const animation of paw.getAnimations()) {
                            const { delay = 0, duration } = animation.effect?.getTiming() ?? {};
                            animation.currentTime = delay + Number(duration) * progress;
                        }
                        const box = paw.getBoundingClientRect();
                        const at = `paw ${index} at ${progress}`;
                        if (
                            box.left < 0 ||
                            box.top < 0 ||
                            box.right > document.documentElement.clientWidth ||
                            box.bottom > window.innerHeight
                        ) {
                            problems.push(`${at} leaves the viewport`);
                        }
                        for (const { label, rect } of texts) {
                            const apart =
                                box.right <= rect.left ||
                                box.left >= rect.right ||
                                box.bottom <= rect.top ||
                                box.top >= rect.bottom;
                            if (!apart) problems.push(`${at} covers "${label}"`);
                        }
                    });
                }
                return { paws: paws.length, texts: texts.map(({ label }) => label), problems };
            });
            expect(result, `${width}×${height}`).toEqual({
                paws: 14,
                texts: ['Flawless, cool cat!', '8 of 8 correct on the first try'],
                problems: [],
            });
        }
    });

    test('with a top inset the band paws sit below it and clear of the headline and the score', async ({ page }) => {
        await startLevelQuiz(page);
        await playToSummary(page);
        await freezeLayer(page);
        for (const [width, height] of [
            [360, 800],
            [1280, 720],
        ]) {
            await page.setViewportSize({ width, height });
            const result = await page.evaluate(() => {
                document.documentElement.style.setProperty('--safe-top', '59px');
                const textRect = (el: Element) => {
                    const range = document.createRange();
                    range.selectNodeContents(el);
                    return range.getBoundingClientRect();
                };
                const headline = document.querySelector('h2') as HTMLElement;
                const texts = [headline, headline.nextElementSibling as HTMLElement].map((el) => ({
                    label: el.textContent,
                    rect: textRect(el),
                }));
                // The four paws crossing the band are the 5th to 8th of the layer.
                const bandPaws = Array.from(document.querySelectorAll('[data-testid="paw-celebration"] > svg')).slice(
                    4,
                    8,
                );
                const problems: string[] = [];
                for (const progress of [0.22, 0.36, 0.72, 0.86]) {
                    bandPaws.forEach((paw, index) => {
                        for (const animation of paw.getAnimations()) {
                            const { delay = 0, duration } = animation.effect?.getTiming() ?? {};
                            animation.currentTime = delay + Number(duration) * progress;
                        }
                        const box = paw.getBoundingClientRect();
                        const at = `band paw ${index} at ${progress}`;
                        if (box.top < 59) problems.push(`${at} reaches into the inset (top ${box.top})`);
                        for (const { label, rect } of texts) {
                            const apart =
                                box.right <= rect.left ||
                                box.left >= rect.right ||
                                box.bottom <= rect.top ||
                                box.top >= rect.bottom;
                            if (!apart) problems.push(`${at} covers "${label}"`);
                        }
                    });
                }
                document.documentElement.style.removeProperty('--safe-top');
                return { paws: bandPaws.length, problems };
            });
            expect(result, `${width}×${height}`).toEqual({ paws: 4, problems: [] });
        }
    });

    test('an imperfect quiz without a new mastery does not celebrate; only right answers buzz', async ({ page }) => {
        await recordVibrate(page);
        await startLevelQuiz(page);
        await answer(page, true);
        expect(await vibrateCalls(page)).toEqual([10]);
        await page.getByRole('button', { name: /^Got it/ }).click();
        await answer(page, false);
        expect(await vibrateCalls(page)).toEqual([10]);
        await page.getByRole('button', { name: /^Got it/ }).click();
        await playToSummary(page);
        // 7 right first tries plus the missed card's right retry, then the double pulse.
        expect(await vibrateCalls(page)).toEqual([...Array<number>(8).fill(10), [20, 60, 20]]);
        await expect(page.getByRole('heading', { name: 'Quiz complete!' })).toBeVisible();
        await expect(badge(page)).toHaveCount(0);
        await expect(pawLayer(page)).toHaveCount(0);
        await captureState(page, 'story-14-summary-plain');
    });

    test('stats match a scripted run', async ({ page }) => {
        await startLevelQuiz(page);
        await playToSummary(page, (firstTry) => firstTry === 2);
        const group = stats(page);
        await expect(group).toContainText(/8\s*cards reviewed/);
        await expect(group).toContainText(/88%\s*first try/);
        await expect(group).toContainText(/5\s*in a row/);
        await expect(group).toContainText(/0\s*newly mastered/);
        await expect(page.getByText('7 of 8 correct on the first try')).toBeVisible();
    });

    test('a card crossing 21 days is newly mastered and celebrates despite a miss elsewhere', async ({ page }) => {
        await seedCards(page, [{ slug: 'hello', reviewedDaysAgo: 12, dueInDays: -2, intervalDays: 10, stability: 5 }]);
        await startLevelQuiz(page);
        const hello = idOf('hello');
        let missed = false;
        await playToSummary(page, (_n, cardId) => {
            if (cardId === hello || missed) return false;
            missed = true;
            return true;
        });
        await captureCelebration(page, 'story-14-celebration-mastered');
        await expect(pawLayer(page)).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Quiz complete!' })).toBeVisible();
        await expect(badge(page)).toBeVisible();
        await expect(stats(page)).toContainText(/1\s*newly mastered/);
        await expect(page.getByText('Mastered', { exact: true })).toHaveCount(1);
        await captureState(page, 'story-14-summary-mastered');
    });

    test('clearing all due cards celebrates', async ({ page }) => {
        await seedCards(
            page,
            SLUGS.slice(0, 3).map((slug) => ({ slug })),
        );
        await gotoHome(page);
        await page.getByRole('button', { name: 'Review All Due (3)' }).click();
        await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();
        await playToSummary(page);
        await expect(pawLayer(page)).toBeVisible();
        await expect(page.getByText('All caught up!')).toBeVisible();
        await expect(badge(page)).toBeVisible();
        await expect(pawLayer(page)).toHaveCount(0);
        await captureState(page, 'story-14-summary-review-cleared');
    });

    test('a review round with cards still due does not celebrate', async ({ page }) => {
        await seedCards(
            page,
            SLUGS.slice(0, 12).map((slug) => ({ slug })),
        );
        await gotoHome(page);
        await page.getByRole('button', { name: 'Review next 10 (12 due)' }).click();
        await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();
        await playToSummary(page);
        await expect(page.getByRole('button', { name: /^Keep going/ })).toBeVisible();
        await expect(badge(page)).toHaveCount(0);
        await expect(pawLayer(page)).toHaveCount(0);
    });

    test('Tough Cats never celebrates, has no mastered metric, but still buzzes', async ({ page }) => {
        await recordVibrate(page);
        await seedCards(
            page,
            SLUGS.slice(0, 10).map((slug, i) => ({ slug, dueInDays: 30, lapses: 40 - i })),
        );
        await gotoHome(page);
        await page.getByRole('button', { name: /^Tough Cats \(/ }).click();
        await expect(page.getByTestId('session-badge')).toHaveText('Cram Mode · Ungraded');
        await playToSummary(page);
        await expect(badge(page)).toHaveCount(0);
        await expect(pawLayer(page)).toHaveCount(0);
        await expect(stats(page)).toContainText('cards practiced');
        await expect(stats(page)).not.toContainText('newly mastered');
        await expect(page.getByText('Mastered', { exact: true })).toHaveCount(0);
        const calls = await vibrateCalls(page);
        expect(calls.at(-1)).toEqual([20, 60, 20]);
        await captureState(page, 'story-14-summary-cram');
    });

    test('reduced motion keeps the badge but shows no moving paws', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await recordPawLayers(page);
        await startLevelQuiz(page);
        await playToSummary(page);
        await expect(page.getByRole('heading', { name: 'Flawless, cool cat!' })).toBeVisible();
        await expect(badge(page)).toBeVisible();
        // Never mounted at all: reduced motion's 1ms animations would also end (and unmount) a layer at once. The
        // perfect-quiz test proves that the recorder sees a layer.
        expect(await pawLayersMounted(page)).toBe(0);
        await captureState(page, 'story-14-summary-reduced-motion');
    });

    test('reloading on the last answered question still celebrates once', async ({ page }) => {
        await recordVibrate(page);
        await recordPawLayers(page);
        await startLevelQuiz(page);
        for (let question = 0; question < 7; question++) {
            await answer(page, true);
            await page.getByRole('button', { name: /^Got it/ }).click();
        }
        await answer(page, true);

        await page.reload(); // the recorders start over too
        await expect(page.getByRole('button', { name: /^Got it/ })).toBeVisible();
        await page.keyboard.press('Enter');
        await expect(pawLayer(page)).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Flawless, cool cat!' })).toBeVisible();
        await expect(pawLayer(page)).toHaveCount(0);
        expect(await vibrateCalls(page)).toEqual([[20, 60, 20]]);
        expect(await pawLayersMounted(page)).toBe(1);
    });

    test('a missing navigator.vibrate fails silently', async ({ page }) => {
        await page.addInitScript(() => {
            Reflect.deleteProperty(Navigator.prototype, 'vibrate');
        });
        await startLevelQuiz(page);
        expect(await page.evaluate(() => 'vibrate' in navigator)).toBe(false);
        await playToSummary(page);
        await expect(badge(page)).toBeVisible();
        // Runtime errors on the page fail the test through the shared fixture.
    });

    test('Learn buzzes the double pulse only when the last card opens the learned screen', async ({ page }) => {
        await recordVibrate(page);
        await gotoHome(page);
        await levelCard(page, LEVEL_1).getByRole('button', { name: 'Learn (8)' }).click();
        for (let card = 0; card < 7; card++) await page.getByRole('button', { name: /^Got it/ }).click();
        expect(await vibrateCalls(page)).toEqual([]);
        await page.getByRole('button', { name: /^Got it/ }).click();
        await expect(page.getByRole('heading', { name: /learned!$/ })).toBeVisible();
        expect(await vibrateCalls(page)).toEqual([[20, 60, 20]]);
        await page.getByRole('button', { name: 'Back to path' }).click();
        await expectHome(page);
        expect(await vibrateCalls(page)).toEqual([[20, 60, 20]]);
    });
});

test.describe('Sound effects', () => {
    test('with sounds on, an audio context is made and closed when leaving the summary with Enter', async ({
        page,
    }) => {
        await seedSounds(page);
        await recordAudio(page);
        await startLevelQuiz(page);
        await playToSummary(page);
        await freezeLayer(page);
        const before = await audioCounts(page);
        expect(before.created).toBeGreaterThanOrEqual(1);
        expect(before.closed).toBeLessThan(before.created);

        await page.keyboard.press('Enter'); // "Quiz again" remounts the session
        await expect(page.getByRole('group', { name: 'Answer options' })).toBeVisible();
        await expect(pawLayer(page)).toHaveCount(0);
        await expect.poll(async () => (await audioCounts(page)).closed).toBe(before.created);
    });

    test('browser Back from the summary removes the layer and closes the audio context', async ({ page }) => {
        await seedSounds(page);
        await recordAudio(page);
        await startLevelQuiz(page);
        await playToSummary(page);
        await freezeLayer(page);
        const before = await audioCounts(page);
        expect(before.created).toBeGreaterThanOrEqual(1);

        await page.goBack();
        await expectHome(page);
        await expect(pawLayer(page)).toHaveCount(0);
        await expect.poll(async () => (await audioCounts(page)).closed).toBeGreaterThanOrEqual(before.created);
        const after = await audioCounts(page);
        expect(after.closed).toBe(after.created);
    });

    test('leaving mid-quiz with Esc closes the audio context', async ({ page }) => {
        await seedSounds(page);
        await recordAudio(page);
        await startLevelQuiz(page);
        await answer(page, true);
        expect(await audioCounts(page)).toEqual({ created: 1, closed: 0 });

        await page.keyboard.press('Escape');
        await expectHome(page);
        await expect.poll(() => audioCounts(page)).toEqual({ created: 1, closed: 1 });
    });

    test('turning sounds off in another tab closes the audio context of an open quiz', async ({ page, context }) => {
        await seedSounds(page);
        await recordAudio(page);
        await startLevelQuiz(page);
        await answer(page, true);
        expect(await audioCounts(page)).toEqual({ created: 1, closed: 0 });

        const otherTab = await context.newPage();
        await gotoHome(otherTab);
        const toggle = otherTab.getByRole('switch', { name: 'Sound effects' });
        await expect(toggle).toHaveAttribute('aria-checked', 'true');
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-checked', 'false');

        await expect.poll(() => audioCounts(page)).toEqual({ created: 1, closed: 1 });
        // The quiz goes on, silently.
        await page.getByRole('button', { name: /^Got it/ }).click();
        await answer(page, true);
        expect(await audioCounts(page)).toEqual({ created: 1, closed: 1 });
    });

    test('the Home switch persists across a reload, stays usable during the reset confirmation', async ({ page }) => {
        await gotoHome(page);
        const toggle = page.getByRole('switch', { name: 'Sound effects' });
        await toggle.scrollIntoViewIfNeeded();
        await expect(toggle).toHaveAttribute('aria-checked', 'false');
        await captureState(page, 'story-14-footer-off');

        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-checked', 'true');
        await page.reload();
        await expectHome(page);
        await expect(page.getByRole('switch', { name: 'Sound effects' })).toHaveAttribute('aria-checked', 'true');

        await page.getByRole('button', { name: 'Reset progress' }).click();
        await expect(page.getByText('Erase progress for all pairs?')).toBeVisible();
        const open = page.getByRole('switch', { name: 'Sound effects' });
        await open.scrollIntoViewIfNeeded();
        await expect(open).toBeEnabled();
        await captureState(page, 'story-14-footer-confirm');
        await open.click();
        await expect(open).toHaveAttribute('aria-checked', 'false');
    });
});
