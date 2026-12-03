import { test as base, expect, type Page } from '@playwright/test';

/**
 * Every spec fails on an uncaught page exception or an unexpected console error (hydration mismatches,
 * CSP violations, React errors, and 404s such as a missing `public/cats/` photo). Only network-level
 * failures a spec causes on purpose are allowed: requests it aborts with `page.route` (`net::ERR_FAILED`)
 * and, in the offline spec, photos never fetched before going offline (`net::ERR_INTERNET_DISCONNECTED`;
 * nothing precaches `/cats/*` until a service worker does).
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
    // Finite animations (e.g. a pop-in) jump to their end state, so the shot shows what the learner settles on.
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
