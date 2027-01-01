import { readFileSync } from 'node:fs';
import path from 'node:path';

import { test as base, expect, type Locator, type Page } from '@playwright/test';

import { phraseTiles } from '../../src/lib/pair';
import { createProgress, MASTERED_INTERVAL_DAYS, TOUGH_MIN_LAPSES } from '../../src/lib/srs';
import type { LanguageCode, LocalizedPhrase, UserPairProgress } from '../../src/types/card';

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

export const LEVEL_1 = 'Unit 1: Cat Greetings & Basics';
export const LEVEL_2 = 'Unit 2: Lost Cat Travel';
export const LEVEL_3 = 'Unit 3: Hungry Cat Cafe';

export async function gotoHome(page: Page): Promise<void> {
    await page.goto('/');
    await expectHome(page);
}

export async function expectHome(page: Page): Promise<void> {
    await expect(page.getByRole('heading', { name: 'Your path' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your stats' })).not.toContainText('–');
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A unit's icon on the path; `name` is "Unit N: title" (its accessible name goes on with the unit's state). */
export function unitButton(page: Page, name: string): Locator {
    return page.getByRole('button', { name: new RegExp(`^${escapeRegExp(name)}, `) });
}

export async function openUnit(page: Page, name: string): Promise<Locator> {
    await unitButton(page, name).click();
    const popover = page.getByRole('dialog', { name: name.replace(/^Unit \d+: /, ''), exact: true });
    await expect(popover).toBeVisible();
    return popover;
}

export async function startLearn(page: Page, name: string): Promise<void> {
    const popover = await openUnit(page, name);
    await popover.getByRole('button', { name: /^Learn \(\d+\)$/ }).click();
}

/** The unit's cards must all be learned (see `introduceCards`): until then its popover offers Learn. */
export async function startQuiz(page: Page, name: string): Promise<void> {
    const popover = await openUnit(page, name);
    await popover.getByRole('button', { name: 'Quiz', exact: true }).click();
}

export async function openVocabulary(page: Page, name: string): Promise<void> {
    const popover = await openUnit(page, name);
    await popover.getByRole('button', { name: 'Vocabulary' }).click();
}

export async function openLanguages(page: Page): Promise<Locator> {
    await page.getByRole('button', { name: /^Change languages/ }).click();
    const panel = page.getByRole('dialog', { name: 'Language pair' });
    await expect(panel).toBeVisible();
    return panel;
}

export async function testOutUnit(page: Page, name: string): Promise<void> {
    const popover = await openUnit(page, name);
    await popover.getByRole('button', { name: 'Test out' }).click();
}

export async function openCheckpoint(page: Page): Promise<Locator> {
    await page.getByRole('button', { name: /^Beginner 1 checkpoint, / }).click();
    const popover = page.getByRole('dialog', { name: 'Beginner 1 checkpoint' });
    await expect(popover).toBeVisible();
    return popover;
}

export function searchParams(page: Page): Record<string, string> {
    return Object.fromEntries(new URL(page.url()).searchParams);
}

export function sessionProgress(page: Page) {
    return page.getByTestId('session-progress');
}

export async function learnLevel(page: Page, name: string): Promise<void> {
    await startLearn(page, name);
    for (let card = 0; card < 8; card++) {
        await expect(sessionProgress(page)).toHaveAttribute('aria-label', `${card} of 8`);
        await page.getByRole('button', { name: /^Got it/ }).click();
    }
    await expect(page.getByRole('heading', { name: /^Unit \d+ learned!$/ })).toBeVisible();
    await page.getByRole('button', { name: 'Back to path' }).click();
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await expectHome(page);
}

export const showAnswerButton = (page: Page) => page.getByRole('button', { name: /^Show answer/ });
export const gradeGroup = (page: Page) => page.getByRole('group', { name: 'How well did you know it?' });

/**
 * Repeats `press` until `done` shows: a recall question ignores a press that follows an advance or a reveal at once, as
 * the second half of a double press. `press` must be harmless once `done` shows.
 */
export async function pressUntil(press: () => Promise<void>, done: Locator): Promise<void> {
    await expect(async () => {
        if (!(await done.isVisible())) await press();
        await expect(done).toBeVisible({ timeout: 150 });
    }).toPass({ timeout: 10_000, intervals: [50] });
}

export async function revealRecall(page: Page): Promise<void> {
    await expect(showAnswerButton(page).or(gradeGroup(page))).toBeVisible();
    await pressUntil(() => showAnswerButton(page).click({ timeout: 1000 }), gradeGroup(page));
}

/** Grades the open recall question, showing its answer first if needed. */
export async function gradeRecall(page: Page, grade: 'Again' | 'Hard' | 'Good' | 'Easy'): Promise<void> {
    await revealRecall(page);
    const button = gradeGroup(page).getByRole('button', { name: new RegExp(`^${grade},`) });
    await pressUntil(() => button.click({ timeout: 1000 }), page.getByRole('button', { name: /^Got it/ }));
}

export const checkButton = (page: Page) => page.getByRole('button', { name: /^Check/ });
export const wordChips = (page: Page) => page.getByRole('group', { name: 'Word chips' });

/** Waits out the moment in which a recall or tiles question ignores the second half of a double press. */
export async function doublePressOver(page: Page): Promise<void> {
    const start = await page.evaluate(() => performance.now());
    await page.waitForFunction((from) => performance.now() - from > 450, start);
}

/** The open tiles question as stored: its chips, and the phrase's tiles in order. */
export async function storedTiles(page: Page): Promise<{ bank: string[]; tiles: readonly string[] }> {
    const raw = await page.evaluate(() => window.sessionStorage.getItem('lingocat:session'));
    const { quiz } = JSON.parse(raw ?? '{}') as {
        quiz: {
            index: number;
            queue: { bank: string[]; card: { target: LocalizedPhrase; targetLang: LanguageCode } }[];
        };
    };
    const { bank, card } = quiz.queue[quiz.index];
    return { bank, tiles: phraseTiles(card.target, card.targetLang) ?? [] };
}

export async function placeTiles(page: Page, tiles: readonly string[]): Promise<void> {
    for (const tile of tiles) {
        await wordChips(page).getByRole('button', { name: tile, exact: true }).first().click();
    }
}

/** Answers the open, untouched tiles question (a miss places only its first tile) and leaves it ready to advance. */
export async function solveTiles(page: Page, correct = true): Promise<void> {
    const { tiles } = await storedTiles(page);
    await placeTiles(page, correct ? tiles : tiles.slice(0, 1));
    await pressUntil(() => checkButton(page).click({ timeout: 1000 }), page.getByRole('button', { name: /^Got it/ }));
    await doublePressOver(page);
}

export async function finishQuiz(page: Page): Promise<void> {
    const summary = quizSummary(page);
    const firstOption = page.getByRole('button', { name: /^Option 1:/ });
    for (let step = 0; step < 40; step++) {
        await expect(summary.or(firstOption).or(showAnswerButton(page)).or(checkButton(page))).toBeVisible();
        if (await summary.isVisible()) return;
        if (await showAnswerButton(page).isVisible()) await gradeRecall(page, 'Good');
        else if (await checkButton(page).isVisible()) await solveTiles(page);
        else await firstOption.click();
        await page.getByRole('button', { name: /^Got it/ }).click();
    }
    await expect(summary).toBeVisible();
}

export function quizSummary(page: Page) {
    return page.getByRole('heading', { name: /Quiz complete!|Flawless, cool cat!/ });
}

/** Forces one draw: code that was handed the stub as its random source gets real draws from then on. */
export async function forceNextRandom(page: Page, value: number): Promise<void> {
    await page.evaluate((next) => {
        const original = Math.random;
        let forced = true;
        Math.random = () => {
            if (!forced) return original();
            forced = false;
            Math.random = original;
            return next;
        };
    }, value);
}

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

const LATER_LEVEL_CARDS = ['how-much-cat-01', 'delicious-fish-cat-01'];

const { sections } = JSON.parse(readFileSync(path.join(process.cwd(), 'content', 'levels.json'), 'utf8')) as {
    sections: { levels: string[] }[];
};
export const SECTION_COUNT = sections.length;
export const BEGINNER_1_UNITS = sections[0].levels;
export const BEGINNER_1 = `Beginner 1 Units 1–${BEGINNER_1_UNITS.length} · Japanese ≈ JLPT N5`;

export function unitCardIds(...levelIds: string[]): string[] {
    return levelIds.flatMap((levelId) => {
        const file = path.join(process.cwd(), 'content', 'levels', `${levelId}.json`);
        const { concepts } = JSON.parse(readFileSync(file, 'utf8')) as { concepts: { slug: string }[] };
        return concepts.map(({ slug }) => `${slug}-cat-01`);
    });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Stored EN → JA progress for overdue cards that were last reviewed 12 days ago. */
export function overdueProgress(
    cardIds: readonly string[],
    { status = 'review', lapses = 0 }: { status?: 'review' | 'learning'; lapses?: number } = {},
): string {
    const reviewed = new Date(Date.now() - 12 * DAY_MS).toISOString();
    const due = new Date(Date.now() - 2 * DAY_MS).toISOString();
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

interface SeedOptions {
    due?: boolean;
    mastered?: readonly string[];
    /** Ids among the cards forgotten often enough to be Tough Cats. */
    lapsed?: readonly string[];
}

/** EN → JA progress for cards met just now; due in a year unless `due`. */
function introducedProgress(cardIds: readonly string[], { due = false, mastered = [], lapsed = [] }: SeedOptions = {}) {
    const now = new Date();
    const offset = (due ? -1 : 365) * 24 * 60 * 60 * 1000;
    const dueAt = new Date(now.getTime() + offset).toISOString();
    return Object.fromEntries(
        cardIds.map((cardId) => {
            const entry = createProgress('en->ja', cardId, now);
            const seeded = {
                ...entry,
                dueDate: dueAt,
                lapses: lapsed.includes(cardId) ? TOUGH_MIN_LAPSES : 0,
                fsrs: { ...entry.fsrs, dueAt },
            };
            if (mastered.includes(cardId)) {
                seeded.intervalDays = MASTERED_INTERVAL_DAYS;
                seeded.fsrs.scheduleStatus = 'review';
            }
            return [`en->ja:${cardId}`, seeded];
        }),
    );
}

/** Seeds progress before the first load; call once, before `gotoHome`. Stored progress is left alone. */
export async function introduceCards(page: Page, cardIds: readonly string[], options?: SeedOptions): Promise<void> {
    await page.addInitScript(
        (value) => {
            if (window.localStorage.getItem('lingocat:progress') === null) {
                window.localStorage.setItem('lingocat:progress', value);
            }
        },
        JSON.stringify(introducedProgress(cardIds, options)),
    );
}

export async function introduceCardsNow(page: Page, cardIds: readonly string[]): Promise<void> {
    await page.evaluate((added) => {
        const stored = JSON.parse(window.localStorage.getItem('lingocat:progress') ?? '{}') as object;
        window.localStorage.setItem('lingocat:progress', JSON.stringify({ ...stored, ...added }));
    }, introducedProgress(cardIds));
    await gotoHome(page);
}

export async function openLaterLevels(page: Page): Promise<void> {
    await introduceCards(page, LATER_LEVEL_CARDS);
}

export async function openLaterLevelsNow(page: Page): Promise<void> {
    await introduceCardsNow(page, LATER_LEVEL_CARDS);
}
