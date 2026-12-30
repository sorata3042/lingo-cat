import { test as base, expect, type Locator, type Page } from '@playwright/test';

import { createProgress } from '../../src/lib/srs';

/**
 * Every spec fails on an uncaught page exception or an unexpected console error (hydration mismatches,
 * CSP violations, React errors, and 404s such as a missing `public/cats/` photo). Only network-level
 * failures a spec causes on purpose are allowed: requests it aborts with `page.route` (`net::ERR_FAILED`)
 * and requests made while offline (`net::ERR_INTERNET_DISCONNECTED`), e.g. photos never fetched before: the
 * service worker that precaches `/cats/*` is blocked in every spec but story-13-offline (playwright.config.ts).
 */
const ALLOWED_CONSOLE_ERRORS = [/^Failed to load resource: net::ERR_(FAILED|INTERNET_DISCONNECTED)$/];

export const test = base.extend<{ pageErrors: string[] }>({
    pageErrors: [
        async ({ page }, use) => {
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
            page.on('console', (message) => {
                if (message.type() !== 'error') return;
                const text = message.text();
                if (!ALLOWED_CONSOLE_ERRORS.some((pattern) => pattern.test(text))) errors.push(`console: ${text}`);
            });
            await use(errors);
            expect(errors, 'runtime errors on the page').toEqual([]);
        },
        { auto: true },
    ],
});

export { expect };

/**
 * Screenshot the viewport (what the learner sees) in an active, mid-use state, e.g. a question waiting for
 * its answer, to `test-results/states/<project>/<name>.png` for the ui-verifier's visual purpose check.
 * Playwright clears `test-results/` at the start of every run, so the folder only holds the latest run.
 */
export async function captureState(page: Page, name: string): Promise<void> {
    const { project } = test.info();
    // Let finite animations (e.g. a question's pop-in) finish first: `animations: 'disabled'` alone can miss one
    // that has only just started, leaving the shot half-faded. The shot shows what the learner settles on.
    await page.evaluate(() =>
        Promise.all(
            document
                .getAnimations()
                .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
                .map((animation) => animation.finished.catch(() => undefined)),
        ),
    );
    await page.screenshot({ path: `${project.outputDir}/states/${project.name}/${name}.png`, animations: 'disabled' });
}

export const LEVEL_1 = 'Level 1: Cat Greetings & Basics';
export const LEVEL_2 = 'Level 2: Lost Cat Travel';
export const LEVEL_3 = 'Level 3: Hungry Cat Cafe';

/** Open `/` and wait until the client has hydrated (stats read from localStorage replace the "–" placeholders). */
export async function gotoHome(page: Page): Promise<void> {
    await page.goto('/');
    await expectHome(page);
}

export async function expectHome(page: Page): Promise<void> {
    await expect(page.getByRole('heading', { name: 'Your path' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your stats' })).not.toContainText('–');
}

/** The level card on the path whose heading is `name` (e.g. {@link LEVEL_1}). */
export function levelCard(page: Page, name: string) {
    return page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
}

/** Search params of the current URL, so assertions don't depend on parameter order. */
export function searchParams(page: Page): Record<string, string> {
    return Object.fromEntries(new URL(page.url()).searchParams);
}

/** The session's bottom progress bar label, e.g. "3 of 8". */
export function sessionProgress(page: Page) {
    return page.getByTestId('session-progress');
}

/**
 * From Home, step through all 8 en-ja cards of the level whose heading is `name` with "Got it" (Learn
 * introduces them as due right away), then go back to the path and wait until Home is back at `/`.
 */
export async function learnLevel(page: Page, name: string): Promise<void> {
    await levelCard(page, name).getByRole('button', { name: 'Learn (8)' }).click();
    for (let card = 0; card < 8; card++) {
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', `${card} of 8`);
        await page.getByRole('button', { name: /^Got it/ }).click();
    }
    await expect(page.getByRole('heading', { name: /^Level \d+ learned!$/ })).toBeVisible();
    await page.getByRole('button', { name: 'Back to path' }).click();
    // "Back to path" returns via `history.back()`; new sessions are ignored until it lands.
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await expectHome(page);
}

/** Answer every question with option 1 (via click) until the quiz summary shows. Retries are asked once, ungraded. */
export async function finishQuiz(page: Page): Promise<void> {
    const summary = quizSummary(page);
    const firstOption = page.getByRole('button', { name: /^Option 1:/ });
    // At most 2 questions per card (a miss adds one ungraded retry); 40 steps covers any level.
    for (let step = 0; step < 40; step++) {
        await expect(summary.or(firstOption)).toBeVisible();
        if (await summary.isVisible()) return;
        await firstOption.click();
        await page.getByRole('button', { name: /^Got it/ }).click();
    }
    await expect(summary).toBeVisible();
}

export function quizSummary(page: Page) {
    return page.getByRole('heading', { name: /Quiz complete!|Flawless, cool cat!/ });
}

/**
 * Make the page's next `Math.random()` call return `value`, then behave normally again. "Practice this card"
 * draws its mini-game with that first call (0 → match, 0.5 → reading, 0.99 → meaning).
 */
export async function forceNextRandom(page: Page, value: number): Promise<void> {
    await page.evaluate((next) => {
        const original = Math.random;
        Math.random = () => {
            Math.random = original;
            return next;
        };
    }, value);
}

/**
 * Elements in `scope` (and `scope` itself: a dialog, or `body` for a whole view) whose content is wider than their
 * box, or that stick out of the viewport. Waits for running animations first (a wrong answer's wiggle briefly
 * shifts its button sideways). Not counted: full-bleed bands (`w-screen`, clipped by `body`) and the parents
 * they spill out of, visually hidden text (`sr-only`), and deliberate `truncate` ellipses.
 */
export async function overflowingElements(scope: Locator): Promise<string[]> {
    await scope.evaluate((root) =>
        Promise.all(
            root
                .getAnimations({ subtree: true })
                .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
                .map((animation) => animation.finished.catch(() => undefined)),
        ),
    );
    return scope.evaluate((root) => {
        const elements = [root, ...Array.from(root.querySelectorAll('*'))].filter(
            (el): el is HTMLElement => el instanceof HTMLElement && el.getBoundingClientRect().width > 1,
        );
        const viewport = document.documentElement.clientWidth;
        const bands = elements.filter((el) => el.getBoundingClientRect().width >= window.innerWidth - 1);
        const found: string[] = [];
        for (const el of elements) {
            const rect = el.getBoundingClientRect();
            const label = `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 120);
            const spillsBand = bands.some((band) => band !== el && el.contains(band));
            const truncated = getComputedStyle(el).textOverflow === 'ellipsis';
            if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && !spillsBand && !truncated) {
                found.push(`${label} (${el.scrollWidth} > ${el.clientWidth})`);
            }
            if (!bands.includes(el) && (rect.right > viewport + 1 || rect.left < -1)) {
                found.push(`${label} outside the viewport`);
            }
        }
        return found;
    });
}

/** The last card of levels 2 and 3 in en->ja: tracking one card keeps its level open. */
const LATER_LEVEL_CARDS = ['how-much-cat-01', 'delicious-fish-cat-01'];

/** Each of those cards as introduced but not due for a year, so due counts, tough cats and mastery don't move. */
function laterLevelsProgress() {
    const now = new Date();
    const later = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
    return Object.fromEntries(
        LATER_LEVEL_CARDS.map((cardId) => {
            const entry = createProgress('en->ja', cardId, now);
            return [`en->ja:${cardId}`, { ...entry, dueDate: later, fsrs: { ...entry.fsrs, dueAt: later } }];
        }),
    );
}

/**
 * Before the first load of a fresh device: open levels 2 and 3 (en->ja), for specs that are about something else than
 * the unlock order. Each of the two then shows "1/8 learned". Progress already stored is left alone.
 */
export async function openLaterLevels(page: Page): Promise<void> {
    await page.addInitScript((value) => {
        if (window.localStorage.getItem('lingocat:progress') === null) {
            window.localStorage.setItem('lingocat:progress', value);
        }
    }, JSON.stringify(laterLevelsProgress()));
}

/** Like {@link openLaterLevels}, mid-test: add to the stored progress and reload Home. */
export async function openLaterLevelsNow(page: Page): Promise<void> {
    await page.evaluate((later) => {
        const stored = JSON.parse(window.localStorage.getItem('lingocat:progress') ?? '{}') as object;
        window.localStorage.setItem('lingocat:progress', JSON.stringify({ ...stored, ...later }));
    }, laterLevelsProgress());
    await gotoHome(page);
}
