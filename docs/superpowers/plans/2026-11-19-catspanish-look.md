# CatSpanish Look Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle LingoCat's Learn and Quiz screens to the CatSpanish layout (blue band, square framed photo, stacked
blue answers, green "Got it", bottom progress bar) and carry its colors and font to the home screen.

**Architecture:** Pure presentation change in `src/components/` + `src/app/`. `SessionHeader` becomes the blue band
plus a fixed bottom progress bar; `CatImage` gains a square framed variant; Learn/Quiz rearrange around them. No
changes to `src/lib/`, data, storage or hotkeys.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind CSS v4, `next/font/google`, lucide-react.

**Spec:** `docs/superpowers/specs/2026-11-19-catspanish-look-design.md`

## Global Constraints

- Blue (`blue-*`) stays the accent; green (`green-500`/`green-600`) only for "Got it" buttons.
- App font: Nunito via `next/font/google` (`variable: '--font-nunito'`), replacing Geist Sans; keep Geist Mono for
  `Kbd`; keep `--font-jp` / `--font-kr` stacks unchanged.
- No meme captions, chunky ink outlines or hard offset shadows. Photo frame = white padding + soft shadow.
- Phrase text is rendered as authored (no `uppercase` / `lowercase` transforms).
- Keyboard unchanged: `1`–`4` answer, `Enter` advance, `F` reading, `Esc` exit, `←`/`→` in Learn.
- Zero `any`, zero romaji, Prettier (4 spaces, single quotes, 120 cols).
- Work on branch `catspanish-look`. `README.md` has the user's staged changes: **never stage or commit it**; commit
  with explicit paths (`git commit -m "…" -- <paths>`), which commits only those paths.
- Verification per task (no component test harness exists; `npm test` is already broken for unrelated reasons):
  `npx tsc --noEmit` (no output), `npm run lint` (no errors), `npm run format:check` (passes), and the screenshot
  script from Task 1 against `npm run build && npm run start -- -p 3123`.

## Review Focus

- Full-bleed band on desktop with a vertical scrollbar → no horizontal page scroll (`scrollWidth <= innerWidth`).
  Checked by `check.cjs` in Task 1, every page.
- Fixed bottom progress bar covering the last answer button / "Got it" on a 390×700 phone → session content gets
  bottom padding; checked by `check.cjs` asserting the last button's bottom ≤ the bar's top after scrolling to end.
- Reading Recognition with Furigana ON must not reveal the answer: the prompt shows no reading text. `check.cjs`
  asserts the prompt region contains none of the option texts.
- Long phrases (`¿Dónde está la estación?`, `お会計お願いします` with furigana) wrap inside stacked buttons and under
  the photo without overflow; covered by the 390px screenshots of level 2/3 in Task 4.
- Missing local image + no TheCatAPI photo → placeholder still renders square inside the frame (Task 2 screenshot of
  a card with its photo blocked via `page.route`).

---

### Task 1: Branch, theme foundation and screenshot harness

**Files:**
- Modify: `src/app/layout.tsx` (fonts), `src/app/globals.css` (tokens, band texture)
- Create (scratchpad, not repo): `<scratchpad>/check.cjs`

**Interfaces:**
- Produces: CSS utility `band-texture` (subtle diagonal stripe overlay for blue bands); `--font-sans` now Nunito;
  body background white (`#ffffff`), `--color-cream` kept for compatibility.
- Produces: `check.cjs` — Playwright (Edge channel, `PW_PATH` env to the cached `playwright` module) that, for
  viewports 1100×1400 and 390×700 and pairs `en->ja` (furigana on) and `vi->es`, screenshots home, Learn (cards 1–2),
  each quiz mode before/after answering, and the summary; and runs the Review Focus assertions, printing
  `FAIL: <reason>` lines and exiting non-zero on any failure.

- [ ] **Step 1:** `git switch -c catspanish-look`
- [ ] **Step 2:** Write `check.cjs` (assertions above). Run it against the current build; expected: screenshots
      written, Review Focus checks may fail on bottom-bar assertions only because no bar exists yet (treat "bar not
      found" as skip).
- [ ] **Step 3:** Swap Geist Sans for Nunito (`subsets: ['latin', 'latin-ext', 'vietnamese']`, weights 400/600/700/800),
      body background white, add `@utility band-texture` (repeating-linear-gradient, white at ~6% opacity, 45°).
- [ ] **Step 4:** Verify (Global Constraints commands). Home renders in Nunito on white.
- [ ] **Step 5:** `git commit -m "Switch to Nunito and white background for CatSpanish look" -- src/app docs/superpowers`

### Task 2: Square framed photo

**Files:** Modify `src/components/CatImage.tsx`

**Interfaces:**
- Produces: `CatImage` prop `shape?: 'wide' | 'square'` (default `'wide'`, 4:3 as today) and
  `framed?: boolean` (default `false`). `framed` = white `p-2` padding, `rounded-md`, `shadow-lg shadow-ink/20`, inner
  image `rounded-sm`. Placeholder respects the shape.

- [ ] **Step 1:** Implement props; existing callers unchanged.
- [ ] **Step 2:** Verify; add a temporary `check.cjs` case blocking `**/cats/**` and `cdn2.thecatapi.com/**` via
      `page.route` to screenshot the placeholder in a square frame.
- [ ] **Step 3:** `git commit -m "Add square framed variant to CatImage" -- src/components/CatImage.tsx`

### Task 3: Session band + bottom progress bar

**Files:** Modify `src/components/SessionHeader.tsx`, `src/components/ReadingToggle.tsx`,
`src/components/LingoCatApp.tsx` (session `Shell` variant)

**Interfaces:**
- Produces: `SessionHeader` keeps its props and adds `children?: ReactNode` (rendered centered inside the band, below
  the title row — used by Phrase-to-Meaning) and `overlap?: boolean` (default `true`: band leaves ~5rem of extra
  bottom space for a photo to straddle; consumer pulls the photo up with `-mt-20`).
- Band: full viewport width (`relative left-1/2 w-screen -translate-x-1/2`, with `overflow-x-clip` on `<body>` to
  prevent horizontal scroll), `bg-blue-500 band-texture`, white ✕ / title / `Esc` hint, reading toggle in an
  on-blue variant (`ReadingToggle` prop `tone?: 'light' | 'onBlue'`, default `'light'`).
- Progress bar: `fixed inset-x-0 bottom-0 h-2 bg-blue-700` track, `bg-yellow-400` fill, keeps the existing
  `role="progressbar"` attributes; add `data-testid="session-progress"` for `check.cjs`.
- `LingoCatApp`: session views render in a `Shell` with `pt-0 pb-16` (band sits flush at top; bottom padding clears
  the bar).

- [ ] **Step 1:** Implement band, toggle tone, fixed bar, shell padding.
- [ ] **Step 2:** Verify; `check.cjs` no-horizontal-scroll and bar-overlap checks pass on Learn.
- [ ] **Step 3:** `git commit -m "Turn session header into CatSpanish blue band with bottom progress" -- src/components`

### Task 4: Learn and Quiz layouts

**Files:** Modify `src/components/LearnSession.tsx`, `src/components/QuizSession.tsx`,
`src/components/PhraseDisplay.tsx`

**Interfaces:**
- Consumes: `CatImage` `shape`/`framed` (Task 2); `SessionHeader` `children`/`overlap` (Task 3).
- Produces: `PhraseDisplay` uses `text-blue-600` bold for the phrase and `text-blue-400` for the reading (sizes as
  today); add prop `translation?: { text: string; lang: LanguageCode }` rendered below in `text-ink/60`, `text-lg`.
- Shared button classes (local consts in each file, not a new module):
  - answer: `w-full rounded-md bg-blue-500 px-4 py-3 text-white font-semibold shadow-sm hover:bg-blue-600`,
    border `border-b-4 border-blue-700`; answered states: correct `bg-green-500 border-green-700`, picked-wrong
    `bg-rose-500 border-rose-700 animate-wiggle`, others `opacity-50`.
  - gotIt: `rounded-md bg-green-500 px-8 py-3 text-white font-bold border-b-4 border-green-700 hover:bg-green-600`.

**Learn:** `SessionHeader` (overlap) → square framed photo `w-64 sm:w-72 -mt-20 mx-auto` → `PhraseDisplay` centered
with `translation` = source → green **Got it** (`<Kbd>Enter</Kbd>`, label `Got it` on every card including the last)
→ small text link `← Back` (hidden on card 1). "Level learned" screen: same band, centered copy, green
`Take the Quiz`, text-link `Back to path`.

**Quiz:**
- Cat-to-Phrase: square framed photo (straddling) → `How do you say…` + source text (ink, bold, 2xl) → stacked answers
  (`flex flex-col gap-3 max-w-md mx-auto`), number hint `1`–`4` at the button's left in `text-white/70`.
- Reading Recognition: square framed photo (straddling) → `How do you read this?` + target text (no reading, as
  today) → stacked answers (reading options; furigana toggle has no effect on options).
- Phrase-to-Meaning: `SessionHeader` with `overlap={false}` and `children` = `Which cat means…` + `PhraseDisplay`
  in white (add `PhraseDisplay` prop `tone?: 'blue' | 'onBlue'`) → 2×2 grid of square framed photos with the meaning
  below each in `text-ink font-semibold`; answered states as ring colors (`ring-4 ring-green-500` / `ring-rose-500`).
- After answering: options recolor; below them a centered line `Purr-fect!` (green-600) or `Not quite!` (rose-600),
  then `PhraseDisplay` (size md, with translation) when wrong, then the green **Got it** (`autoFocus`, `Enter`). This
  replaces the current feedback panel; "Second chance" chip stays above the prompt.
- Summary: band with `Quiz complete!` / `Flawless, cool cat!` in white, list on white below, green `Quiz again`,
  text-link `Back to path`.

- [ ] **Step 1:** Learn layout. Verify + screenshots (en→ja cards 1–2, vi→es card 1, 390 and 1100 wide).
- [ ] **Step 2:** `git commit -m "Lay out Learn like CatSpanish" -- src/components`
- [ ] **Step 3:** Quiz layouts, feedback, summary. Verify; all `check.cjs` Review Focus checks pass; screenshots of
      each mode incl. level 2/3 long phrases at 390px.
- [ ] **Step 4:** `git commit -m "Lay out quizzes like CatSpanish" -- src/components`

### Task 5: Home colors/fonts and docs

**Files:** Modify `src/components/AppHeader.tsx`, `LanguageSwitcher.tsx`, `StatsBar.tsx`, `LevelPath.tsx`,
`LingoCatApp.tsx` (review button, empty state, footer), `CLAUDE.md`

**Interfaces:** Consumes `band-texture` (Task 1).

- Home band: full-bleed `bg-blue-500 band-texture` containing the white "LingoCat" title (`text-3xl font-extrabold`,
  no logo), tagline in `text-white/80`, and the language switcher card (white, `rounded-md shadow-lg`) straddling
  the band's bottom edge like the photo.
- Cards (stats, levels): white, `rounded-md`, `shadow-md shadow-ink/10`, no ring. Primary buttons (Learn, Review All
  Due, swap): the `answer` style from Task 4 (blue, `border-b-4 border-blue-700`). Secondary (Quiz): white with
  `border-2 border-blue-500 text-blue-600 rounded-md`. Level node circles stay but use blue shades only
  (`blue-400…blue-700`). Layout of stats and path unchanged.
- `CLAUDE.md`: in the Styling bullet, add one sub-bullet describing the CatSpanish homage (blue band, square framed
  photos straddling it, stacked blue answer buttons, green "Got it", bottom yellow-on-blue progress bar, Nunito).
  Change Learn's wording only where it is now inaccurate (navigation: "Got it" advances).

- [ ] **Step 1:** Implement home styling + CLAUDE.md.
- [ ] **Step 2:** Verify; full `check.cjs` run passes; compare home screenshots at 390 and 1100.
- [ ] **Step 3:** `git commit -m "Carry CatSpanish colors and font to home; document the look" -- src/components CLAUDE.md`
