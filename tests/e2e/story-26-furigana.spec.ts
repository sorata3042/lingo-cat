import type { Locator, Page } from '@playwright/test';

import {
    captureState,
    expect,
    expectHome,
    forceNextRandom,
    gotoHome,
    LEVEL_2,
    LEVEL_3,
    openLaterLevels,
    levelCard,
    quizSummary,
    test,
} from './fixtures';

/** Story 26: each kanji's own reading sits right above that kanji, and flipping the toggle moves nothing. */

type Pairs = [kanji: string, reading: string][];

/** Phrases with kanji of each level, in teaching order, with the reading each kanji must carry. */
const CAFE: Record<string, Pairs> = {
    お水をください: [['水', 'みず']],
    '美味しい！': [['美味', 'おい']],
    お腹が空きました: [
        ['腹', 'なか'],
        ['空', 'す'],
    ],
    お会計お願いします: [
        ['会', 'かい'],
        ['計', 'けい'],
        ['願', 'ねが'],
    ],
    辛い: [['辛', 'から']],
    おいしい魚: [['魚', 'さかな']],
};

const TRAVEL: Record<string, Pairs> = {
    駅はどこですか: [['駅', 'えき']],
    お手洗い: [
        ['手', 'て'],
        ['洗', 'あら'],
    ],
    '助けて！': [['助', 'たす']],
    左: [['左', 'ひだり']],
    右: [['右', 'みぎ']],
    切符: [
        ['切', 'きっ'],
        ['符', 'ぷ'],
    ],
    電車: [
        ['電', 'でん'],
        ['車', 'しゃ'],
    ],
};

/** Whole readings of the Level 3 phrases: none may show outside the options of an open Reading Recognition question. */
const CAFE_READINGS = [
    'おみずをください',
    'おいしい！',
    'おなかがすきました',
    'おかいけいおねがいします',
    'からい',
    'おいしいさかな',
];

test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openLaterLevels(page); // Level 3 has the furigana under test.
});

/** The kanji/reading pairs of every phrase with furigana in `scope`, by phrase. */
async function rubyPairs(scope: Locator): Promise<Record<string, Pairs>> {
    return scope.evaluate((root) => {
        const found: Record<string, [string, string][]> = {};
        for (const phrase of Array.from(root.querySelectorAll<HTMLElement>('[data-phrase]'))) {
            found[phrase.dataset.phrase ?? ''] = Array.from(phrase.querySelectorAll('ruby'), (ruby) => [
                ruby.firstChild?.textContent ?? '',
                ruby.querySelector('rt')?.textContent ?? '',
            ]);
        }
        return found;
    });
}

/**
 * What's wrong with the furigana drawn in `scope`: a reading that isn't centred right above its own kanji, has gaps
 * between its kana (おい spread over 美味 would read as 美=お, 味=い), is under 11px, is cut off by a clipping ancestor or the screen, or overlaps other text.
 */
async function rubyProblems(scope: Locator): Promise<string[]> {
    return scope.evaluate(async (root) => {
        // A pop-in still running would scale every box.
        await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
        const rectOf = (node: Node): DOMRect => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return range.getBoundingClientRect();
        };
        /** Where each character of a text node after the first starts, relative to `from`. */
        const starts = (node: Node, from: number): number[] =>
            Array.from(node.textContent ?? '', (_, i) => {
                const range = document.createRange();
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                return range.getBoundingClientRect().left - from;
            }).slice(1);
        /**
         * How far any kana of a reading is from where it belongs when they sit together, centred over the kanji. A
         * range over the first or last kana includes the free space beside it, so the plain layout of the same text
         * is the reference, and the boundaries between kana are what's compared.
         */
        const spread = (rt: Element, kana: Node, box: DOMRect): number => {
            const plain = document.createElement('span');
            plain.textContent = kana.textContent;
            plain.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap';
            plain.style.font = getComputedStyle(rt).font;
            document.body.append(plain);
            const own = plain.getBoundingClientRect();
            const together = starts(plain.firstChild ?? plain, own.left);
            plain.remove();
            const side = (box.width - own.width) / 2;
            return Math.max(0, ...starts(kana, box.left).map((x, i) => Math.abs(x - side - together[i])));
        };
        const texts: Text[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!(node instanceof Text) || !node.data.trim() || node.parentElement?.closest('.sr-only')) continue;
            texts.push(node);
        }

        const problems: string[] = [];
        for (const ruby of Array.from(root.querySelectorAll('ruby'))) {
            const rt = ruby.querySelector('rt');
            const kanji = ruby.firstChild;
            const kana = rt?.firstChild;
            if (!rt || !kanji || !kana) {
                problems.push(`${ruby.textContent}: no reading`);
                continue;
            }
            ruby.scrollIntoView({ block: 'center' });
            const base = rectOf(kanji);
            const top = rectOf(kana);
            const name = `${kanji.textContent}/${kana.textContent}`;

            const offset = (top.left + top.right) / 2 - (base.left + base.right) / 2;
            if (Math.abs(offset) > 2) problems.push(`${name}: off centre by ${offset.toFixed(1)}px`);
            // Font boxes are taller than their glyphs, so the two may share a little leading.
            if (top.top >= base.top || top.bottom > base.top + base.height * 0.3) {
                problems.push(`${name}: not above (reading ${top.top}-${top.bottom}, kanji from ${base.top})`);
            }
            const size = parseFloat(getComputedStyle(rt).fontSize);
            if (size < 11) problems.push(`${name}: ${size}px`);
            const strayed = spread(rt, kana, top);
            if (strayed > 1) problems.push(`${name}: kana spread out by ${strayed.toFixed(1)}px`);
            // Kana are drawn inside the em box; a font's own box (what a range measures) is taller than that.
            const glyphTop = (top.top + top.bottom - size) / 2;

            if (top.left < 0 || top.right > document.documentElement.clientWidth) {
                problems.push(`${name}: off screen`);
            }
            for (let el = rt.parentElement; el && el !== document.body; el = el.parentElement) {
                const style = getComputedStyle(el);
                if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
                const box = el.getBoundingClientRect();
                if (
                    glyphTop < box.top - 0.5 ||
                    glyphTop + size > box.bottom + 0.5 ||
                    top.left < box.left - 0.5 ||
                    top.right > box.right + 0.5
                ) {
                    problems.push(`${name}: clipped by ${el.tagName.toLowerCase()}.${el.className}`.slice(0, 160));
                }
            }

            for (const other of texts) {
                if (other === kana || other === kanji) continue;
                const box = rectOf(other);
                // Compare roughly the inked parts: the middle of each font box.
                const overlapX = Math.min(top.right, box.right) - Math.max(top.left, box.left);
                const overlapY =
                    Math.min(top.bottom - top.height * 0.15, box.bottom - box.height * 0.2) -
                    Math.max(top.top + top.height * 0.15, box.top + box.height * 0.2);
                if (overlapX > 1 && overlapY > 1) problems.push(`${name}: overlaps "${other.data.trim()}"`);
            }
        }
        window.scrollTo(0, 0);
        return problems;
    });
}

/** Where every phrase and its characters sit in `scope`, how tall each block is and how tall `scope`'s content is. */
async function phraseLayout(scope: Locator) {
    return scope.evaluate(async (root) => {
        await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
        const origin = root.getBoundingClientRect().top;
        return {
            height: root.scrollHeight,
            phrases: Array.from(root.querySelectorAll<HTMLElement>('[data-phrase]'), (phrase) => {
                const block = phrase.parentElement?.getBoundingClientRect();
                // The first text node is always base text, so this is where the phrase's characters are drawn.
                const first = document.createTreeWalker(phrase, NodeFilter.SHOW_TEXT).nextNode();
                const range = document.createRange();
                if (first) range.selectNodeContents(first);
                return {
                    text: phrase.dataset.phrase,
                    top: Math.round((block?.top ?? 0) - origin),
                    height: Math.round(block?.height ?? 0),
                    baseline: Math.round(range.getBoundingClientRect().bottom - origin),
                };
            }),
        };
    });
}

/**
 * With the toggle off no reading is in the DOM and nothing has moved; ends with the toggle back on. Captures the
 * off state as `offState` if given.
 */
async function expectStableToggle(page: Page, scope: Locator, offState?: string): Promise<void> {
    const on = await phraseLayout(scope);
    expect(on.phrases.length).toBeGreaterThan(0);
    const readings = await scope.locator('rt').count();
    expect(readings).toBeGreaterThan(0);

    await page.keyboard.press('f');
    await expect(page.locator('rt')).toHaveCount(0);
    expect(await phraseLayout(scope)).toEqual(on);
    if (offState) await captureState(page, offState);

    await page.keyboard.press('f');
    await expect(scope.locator('rt')).toHaveCount(readings);
}

async function expectFurigana(
    page: Page,
    scope: Locator,
    expected: Record<string, Pairs>,
    offState?: string,
): Promise<void> {
    expect(await rubyPairs(scope)).toEqual(expected);
    expect(await rubyProblems(scope)).toEqual([]);
    await expectStableToggle(page, scope, offState);
}

/** Start with `theme` saved in the settings. */
async function setTheme(page: Page, theme: string): Promise<void> {
    await page.addInitScript(
        (value) => window.localStorage.setItem('lingocat:settings', value),
        JSON.stringify({ theme }),
    );
}

/** The open quiz question, read from the stored session. */
async function storedQuestion(page: Page): Promise<{ correctIndex: number; optionCount: number }> {
    return page.evaluate(() => {
        const session = JSON.parse(window.sessionStorage.getItem('lingocat:session') ?? '{}') as {
            quiz: { index: number; queue: { correctIndex: number; options: unknown[] }[] };
        };
        const question = session.quiz.queue[session.quiz.index];
        return { correctIndex: question.correctIndex, optionCount: question.options.length };
    });
}

/** Text of the page with the answer options left out. */
async function textOutsideOptions(page: Page): Promise<string> {
    return page.locator('body').evaluate((body) => {
        const copy = body.cloneNode(true) as HTMLElement;
        copy.querySelectorAll('[aria-label="Answer options"], script').forEach((el) => el.remove());
        return copy.textContent ?? '';
    });
}

/**
 * Make Nunito the main font of Japanese text, with the system's Japanese font as its fallback: what devices without
 * any font of `--font-jp` get (CI's Linux, probably Android). Its taller font box needs more room for furigana.
 */
async function useNunitoFirst(page: Page): Promise<void> {
    await page.addStyleTag({ content: '.font-jp { font-family: var(--font-nunito), sans-serif !important; }' });
}

for (const { variant, theme, nunitoFirst } of [
    { variant: 'light', theme: 'light', nunitoFirst: false },
    { variant: 'dark', theme: 'dark', nunitoFirst: false },
    { variant: 'nunito', theme: 'light', nunitoFirst: true },
]) {
    test(`Learn shows each reading above its own kanji on every Level 3 card (${variant})`, async ({ page }) => {
        await setTheme(page, theme);
        await gotoHome(page);
        if (nunitoFirst) await useNunitoFirst(page);
        await levelCard(page, LEVEL_3).getByRole('button', { name: 'Learn (8)' }).click();

        const seen: string[] = [];
        for (let card = 0; card < 8; card++) {
            await expect(page.getByTestId('session-progress')).toHaveAttribute('aria-label', `${card} of 8`);
            const article = page.locator('article');
            const phrase = article.locator('[data-phrase]');
            if ((await phrase.count()) > 0) {
                const text = (await phrase.getAttribute('data-phrase')) ?? '';
                seen.push(text);
                const state = `story-26-learn-${seen.length}-${variant}`;
                await expectFurigana(page, article, { [text]: CAFE[text] }, `${state}-off`);
                await captureState(page, state);
            }
            await page.getByRole('button', { name: /^Got it/ }).click();
        }
        expect(seen).toEqual(Object.keys(CAFE));
    });

    test(`the vocabulary gallery and inspector show furigana (${variant})`, async ({ page }) => {
        await setTheme(page, theme);
        await gotoHome(page);
        if (nunitoFirst) await useNunitoFirst(page);

        for (const [name, title, expected] of [
            [LEVEL_2, 'Lost Cat Travel', TRAVEL],
            [LEVEL_3, 'Hungry Cat Cafe', CAFE],
        ] as const) {
            await levelCard(page, name).getByRole('button', { name: 'Vocabulary (8)' }).click();
            const dialog = page.getByRole('dialog', { name: title });
            const list = dialog.getByRole('list', { name: `${title} cards` });
            await expect(list.getByRole('button')).toHaveCount(8);

            const state = `story-26-gallery-${name.slice(6, 7)}-${variant}`;
            await expectFurigana(page, list, expected, `${state}-off`);
            await captureState(page, state);
            await dialog.getByRole('button', { name: 'Close' }).click();
            await expect(dialog).toHaveCount(0);
        }

        await levelCard(page, LEVEL_3).getByRole('button', { name: 'Vocabulary (8)' }).click();
        const dialog = page.getByRole('dialog', { name: 'Hungry Cat Cafe' });
        await dialog.locator('button[data-card-id="check-please-cat-01"]').click();
        const inspector = dialog.getByRole('group', { name: 'Card details' });
        await expectFurigana(page, inspector, { お会計お願いします: CAFE['お会計お願いします'] });
        await captureState(page, `story-26-inspector-${variant}`);

        // An open Reading Recognition practice question gives no reading away.
        await forceNextRandom(page, 0.5);
        await dialog.getByRole('button', { name: 'Practice this card' }).click();
        const question = dialog.getByRole('group', { name: 'Practice question' });
        await expect(question).toContainText('How do you read this?');
        await expect(question).toContainText('お会計お願いします');
        await expect(page.locator('rt')).toHaveCount(0);
        expect(await textOutsideOptions(page)).not.toContain('おかいけいおねがいします');
        await captureState(page, `story-26-practice-reading-${variant}`);
    });

    test(`quiz answers, feedback and summary show furigana, an open reading question none (${variant})`, async ({
        page,
    }) => {
        test.setTimeout(90_000);
        await setTheme(page, theme);
        await gotoHome(page);
        if (nunitoFirst) await useNunitoFirst(page);
        // Fixes the card order, mini-games and options (the right one is always last), so each mini-game shows
        // furigana: コーヒー match (in its options), 美味しい！ reading, お腹が空きました meaning, お会計お願いします match, …
        await page.evaluate(() => {
            Math.random = () => 0;
        });
        await levelCard(page, LEVEL_3).getByRole('button', { name: 'Quiz' }).click();

        const options = page.getByRole('group', { name: 'Answer options' });
        const gotIt = page.getByRole('button', { name: /^Got it/ });
        const checked = new Set<string>();
        let hinted = false;
        for (let step = 0; step < 16; step++) {
            await expect(options.or(quizSummary(page)).first()).toBeVisible();
            if (await quizSummary(page).isVisible()) break;

            const has = async (label: string) => (await page.getByText(label, { exact: true }).count()) > 0;
            const reading = await has('Reading Recognition');
            const meaning = await has('Phrase-to-Meaning Match');
            let hintedHere = false;
            const { correctIndex, optionCount } = await storedQuestion(page);

            if (reading) {
                await expect(page.getByTestId('quiz-prompt')).toBeVisible();
                await expect(page.locator('rt')).toHaveCount(0);
                const outside = await textOutsideOptions(page);
                for (const full of CAFE_READINGS) expect(outside).not.toContain(full);
                if (!checked.has('reading')) await captureState(page, `story-26-quiz-reading-open-${variant}`);
                checked.add('reading');
            } else if (!meaning && (await options.locator('rt').count()) > 0) {
                if (!checked.has('match')) {
                    expect(await rubyProblems(options)).toEqual([]);
                    await expectStableToggle(page, page.locator('section'), `story-26-quiz-match-open-${variant}-off`);
                    await captureState(page, `story-26-quiz-match-open-${variant}`);
                    checked.add('match');
                }
                const hint = page.getByRole('button', { name: /^Cat Paw hint/ });
                if (!hinted && (await hint.count()) > 0) {
                    hinted = true;
                    hintedHere = true;
                    await hint.click();
                    await expect(options.locator('[data-removed]')).toHaveCount(2);
                    expect(await rubyProblems(options)).toEqual([]);
                    await captureState(page, `story-26-quiz-match-hint-${variant}`);
                }
            } else if (meaning && (await page.locator('[data-phrase]').count()) > 0 && !checked.has('meaning')) {
                expect(await rubyProblems(page.locator('body'))).toEqual([]);
                await expectStableToggle(page, page.locator('body'), `story-26-quiz-meaning-open-${variant}-off`);
                await captureState(page, `story-26-quiz-meaning-open-${variant}`);
                checked.add('meaning');
            }

            // Answer wrong, so the feedback shows the phrase (retries add at most one more round).
            const wrong = options.getByRole('button', { disabled: false });
            const correct = options.getByRole('button').nth(correctIndex);
            const wrongIndices: number[] = [];
            for (let i = 0; i < optionCount; i++) {
                const option = options.getByRole('button').nth(i);
                if (i === correctIndex || !(await option.isEnabled())) continue;
                // One with furigana first, so a wrong Cat-to-Phrase answer shows it too.
                if ((await option.locator('rt').count()) > 0) wrongIndices.unshift(i);
                else wrongIndices.push(i);
            }
            const picked = options.getByRole('button').nth(wrongIndices[0]);
            await picked.click();
            await expect(correct).toHaveAttribute('data-correct', 'true');
            await expect(wrong).toHaveCount(0);

            if (!reading && !meaning && !hintedHere && !checked.has('match-answered')) {
                await expect(correct.locator('rt')).not.toHaveCount(0);
                await expect(picked.locator('rt')).not.toHaveCount(0);
                expect(await rubyProblems(options)).toEqual([]);
                await options.evaluate((el) => el.scrollIntoView({ block: 'center' }));
                await expect(picked).toBeInViewport({ ratio: 1 });
                await expect(correct).toBeInViewport({ ratio: 1 });
                await captureState(page, `story-26-quiz-match-answered-${variant}`);
                checked.add('match-answered');
            }

            const feedback = page.getByRole('status').filter({ has: gotIt });
            if ((await feedback.locator('[data-phrase]').count()) > 0) {
                expect(await rubyProblems(page.locator('section'))).toEqual([]);
                await expectStableToggle(page, page.locator('section'));
                if (!checked.has('feedback')) {
                    await gotIt.scrollIntoViewIfNeeded();
                    await captureState(page, `story-26-quiz-feedback-${variant}`);
                }
                checked.add('feedback');
            }
            await gotIt.click();
        }

        await expect(quizSummary(page)).toBeVisible();
        expect([...checked].sort()).toEqual(['feedback', 'match', 'match-answered', 'meaning', 'reading']);

        const results = page.locator('section ul');
        expect(await rubyPairs(results)).toEqual(CAFE);
        expect(await rubyProblems(results)).toEqual([]);
        await expectStableToggle(page, results);
        await results.scrollIntoViewIfNeeded();
        await captureState(page, `story-26-summary-${variant}`);

        await page.getByRole('button', { name: 'Back to path' }).click();
        await expectHome(page);
    });
}
