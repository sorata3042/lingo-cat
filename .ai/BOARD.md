# LingoCat Product Backlog & Story Board

Welcome to the story board for **LingoCat**. This board drives development across the team and automated agents (such as `.claude/skills/run-story`).

Story numbers are permanent IDs, assigned when a story is created and never reused or changed (a dropped story is marked dropped, not deleted). Stories stay in sequential ID order, and list order does **not** set priority: each upcoming story carries an explicit `Priority` (`P0` highest through `P3`; within a tier, an explicit `(#n)` rank breaks ties first, then lowest Story ID), which `run-story` reads when no story number is given.

LingoCat is a personal project with no public launch planned. The owner is learning Japanese first, then Spanish and Vietnamese, then Korean, so priorities follow what helps one Japanese learner. The owner writes the Japanese content.

This file lists open work only. Shipped Stories, with their acceptance criteria and Tasks, are in [`SHIPPED.md`](SHIPPED.md).

---

## Upcoming Stories

- [ ] **Story 09: Spanish & Vietnamese for Travel and Cafe**
  - **Priority**: P2 (#3)
  - **User Goal**: As a learner moving on from Japanese to Spanish and Vietnamese, I want the Travel and Cafe levels in both languages so that every current level is playable in those pairs, not only Greetings.
  - **Acceptance Criteria**:
    - Spanish (`es`) and Vietnamese (`vi`) phrases added to `content/translations/{es,vi}/travel.json` and `cafe.json` (their localized `title` values already exist).
    - `src/data/cards.test.ts` requires `es` and `vi` phrases for every concept of the three original levels (`greetings`, `travel`, `cafe`). Levels added later may lag and show "Coming soon".
    - Zero romaji; no `readingText`/`readingDistractors` for `es`/`vi` (the existing test already enforces this).
    - Korean moved to Story 23.
  - **Edge Cases**:
    - Vietnamese diacritics render without vertical clipping in stacked answer buttons (`AnswerOptions.tsx`) and in the level path's phrase preview at 360px.
    - Vietnamese register stays consistent across levels (e.g. avoid mixing a distant `Tôi` with deferential `Vâng`; prefer natural standalone forms over word-for-word ones such as `Làm ơn` for "Please").

- [ ] **Story 19: Active-Recall "Phrase Builder" Mini-Game (Word/Syllable Tiles)**
  - **Priority**: P2 (#2)
  - **User Goal**: As a learner whose cards have progressed past initial recognition, I want a phrase-building challenge where I tap scrambled tiles to construct the target phrase from memory. This strengthens true recall across all five scripts without forcing me to install or switch five phone keyboards.
  - **Acceptance Criteria**:
    - Add a 4th `QuizMode` (`'tiles'`) in `src/lib/quiz.ts`. Tokens are words for `en`/`es`/`vi`; for `ja` (no spaces, no tokenizer) they come from an optional hand-written split in the translation file, separate from the per-kanji `segments` of Story 26, which split by reading rather than by word. Add 2–3 plausible distractor tiles.
    - `buildQuiz` introduces `'tiles'` only for cards already in `review` schedule status, so brand-new cards still start with 4-choice recognition. `buildQuiz` and `createSessionView` (`LingoCatApp.tsx`) don't receive progress today; pass it in (Story 29 may have done this already).
    - Learners tap tiles (or press number/Backspace keys) to move chips between the bank and answer tray, then submit to check exact match and grade via FSRS.
    - `QuizQuestion` (`correctIndex`), `isQuizQuestion` and `refreshQuizState` in `sessionState.ts` accept and validate `'tiles'` payloads across reloads.
    - The Cat Paw hint is not offered on `'tiles'` questions.
  - **Edge Cases**:
    - Phrases with fewer than 2 tokens (`はい`, `Hello`, `Sí`) skip `'tiles'` and fall back to `'match'` or `'meaning'`. Only 10 of the 24 current English phrases have two or more words, so this mode pays off once more multi-word content exists.
    - Duplicate tokens in one phrase (e.g., repeated particles) track tile identity by chip index rather than string value so tapping one chip doesn't remove both.
    - A Japanese tile bank never shows the reading aid while the question is unanswered.

- [ ] **Story 21: Guest JSON Backup & Scoped Pair Reset**
  - **Priority**: P3
  - **User Goal**: As a guest learner who prefers not to sign in, I want to export and import my progress as a JSON file and reset a single language pair without wiping my other languages.
  - **Acceptance Criteria**:
    - Replace the all-or-nothing `"Reset progress"` footer action in `LingoCatApp.tsx` with a choice to reset **current pair only** (`${source}->${target}:*`) or **all pairs**.
    - Signed-in pair resets need a per-pair reset counter (or equivalent) in `user_state`, `merge_progress`, `syncMeta.ts` and `npm run db:verify` cases. A plain selective delete is not enough: `fullSync` (`syncEngine.ts`) only drops local copies when the account-wide `resetEpoch` changes, so an offline device would upload the deleted pair again.
    - Add `"Export progress (.json)"` and `"Import progress"` actions in a compact Data/Settings menu, validating imported entries with `isUserPairProgress` (`src/lib/storage.ts`) plus known card ids and non-negative counts, and merging them non-destructively with `mergeProgress` (`src/lib/sync/merge.ts`). Imported entries must reach the sync engine as local changes when signed in.
    - Account deletion is dropped (personal project).
  - **Edge Cases**:
    - Importing a corrupt, oversized, or wrong-schema JSON file rejects cleanly with an inline error banner and leaves existing `localStorage` untouched.
    - Resetting only `en->ja` while signed in never erases `en->es` on another device.

- [ ] **Story 22: Engineering Housekeeping & Storage Error Notices**
  - **Priority**: P3
  - **User Goal**: As the maintainer, I want generated database types and visible storage/sync errors so failures never fail silently, and I want leftover template files and minor content-rule debt cleaned up.
  - **Acceptance Criteria**:
    - Replace the hand-written `Database` type in `src/lib/sync/supabaseClient.ts` with types generated from the local stack (`npx supabase gen types typescript --local`) plus a check, run in CI's `db` job (the `check` job has no Docker), that keeps it in sync with `supabase/migrations/`. Keep `merge_progress`'s `entries` typed as `UserPairProgress[]` at the call site (generated types say `Json`).
    - Surface terminal sync/storage errors (`LC413` 20k row cap, `QuotaExceededError` in `writeJson` in `storage.ts`, `sessionState.ts` writes) via `Toast` or `AccountMenu` status text instead of swallowing them; the account menu shows "error" today but not why.
    - Enforce the 4–12 card level size rule inside `src/data/content.ts` (if intended as a hard invariant) or document flexible sizing cleanly; remove unused `create-next-app` SVGs in `public/` (`file`, `globe`, `next`, `vercel`, `window`) and placeholder comments in `next.config.ts`.
    - Custom SMTP is out of scope while there is no public launch (the default mailer's limits are documented in `.ai/ARCHITECTURE.md`).
  - **Edge Cases**:
    - `localStorage` full during a quiz review: app warns the user with a toast before leaving the session rather than silently dropping the review.
    - Generated DB types match strict TypeScript checks without requiring a running Docker daemon during `npm run build` / `check` CI job.

- [ ] **Story 23: Korean Launch**
  - **Priority**: P3
  - **User Goal**: As a learner adding Korean after Japanese, Spanish and Vietnamese, I want Korean phrases for every original level so that pairs with Korean stop being empty.
  - **Acceptance Criteria**:
    - `content/translations/ko/greetings.json`, `travel.json` and `cafe.json` with natural conversational Hangul and localized Korean level `title` values.
    - Because Hangul is self-phonetic, Korean entries omit `readingText` and `readingDistractors`, so `readingAid()` returns `null` and Reading Recognition falls back to Phrase-to-Meaning.
    - `cards.test.ts` requires `ko` phrases for the three original levels. Zero romaji anywhere.
  - **Edge Cases**:
    - Korean phrases keep a consistent polite register (`해요체`) across levels.
    - Swapping `ko->ja` to `ja->ko` shows furigana when learning `ja`, hides the reading toggle when learning `ko`, and keeps the two pair schedules independent.

- [ ] **Story 24: Active-Pair Indicators**
  - **Priority**: P3
  - **User Goal**: As a learner studying more than one language, I want the language switcher to show which pairs I've started or have cards due in, so switching feels effortless.
  - **Acceptance Criteria**:
    - Show started pairs with their due/learned counts, e.g. as a quick-jump row of chips above or inside the switcher. Native `<select>` options can only carry plain text (like today's ` (soon)` suffix), not dots or styling.
    - Counts render only once the store is hydrated (`ready` in `LingoCatApp.tsx`), so prerendered HTML never differs from the client.
  - **Edge Cases**:
    - Pairs with zero progress show no chip, so a new learner sees a clean Home screen.
    - If Story 27 redesigns Home first, build this into the new layout.

- [ ] **Story 27: Course Path as a Skill Tree**
  - **Priority**: P1 (#5)
  - **User Goal**: As a learner opening the app, I want the course path to look and work like the old Duolingo skill tree (owner's reference: rows of round level icons with progress rings, a popover to start, checkpoints between sections), so my next step is obvious and progress feels rewarding. The Learn, quiz, summary and vocabulary screens stay as they are.
  - **Observed today** (phone, 390×844): the first Learn button starts 714px down, below the language picker, two stat tiles, the review and Tough Cats buttons and the Furigana toggle. When nothing is due the top is mostly empty states ("0 Due", a greyed-out "Nothing due right now", "No tough cats!"), and each level card has three similar-weight buttons.
  - **Acceptance Criteria**:
    - First Task: a mockup in `.ai/mockups/` (phone and desktop, light and dark) that the owner approves before any app code.
    - Levels show as round icons in rows of 1–2, zig-zagging down the page, under section headers from Story 31 (e.g. "Beginner 1 · ≈ JLPT N5"), with a checkpoint node after each section.
    - Each level icon is the level's Fluent Emoji (Story 31's `icon` field) inside a coloured circle, with a progress ring (cards learned) and a badge (cards mastered, or a trophy when all are mastered). Locked levels are greyed with a lock; "Coming soon" levels are dimmed with their badge.
    - Tapping a level opens an anchored popover: title, "6/8 learned · 2 mastered · 3 due", a green primary button (**Learn**, or **Quiz** once every card is learned) and a secondary **Vocabulary** button. A locked level shows a key button to test out (Story 31). For levels over 8 cards, Learn takes the next 5 unlearned cards (deferred from Story 17).
    - A compact top bar replaces the language card and stat tiles: the pair as native names (no flags, since a language isn't a country), tapping it opens the switcher, plus due and mastered counts. Until Story 30 ships, the Review and Tough Cats buttons stay above the path.
    - Icons: keep Lucide (ISC) for controls; add Microsoft Fluent Emoji (MIT) for level, checkpoint and lock art. Ship only the emoji used, imported through the bundler so they land in `/_next/static/` (cached by the service worker, no CDN, CSP unchanged), and add the MIT notice in a third-party notices file.
    - Update `CLAUDE.md` (the "Continuous Vertical Level Path" section, the three per-level buttons, the icon line) and `.ai/ARCHITECTURE.md`.
  - **Edge Cases**:
    - Keyboard: every level icon is focusable in path order, `Enter` opens its popover, `Esc` closes it and returns focus to the icon.
    - Touch sizes (44×44px), safe areas, dark mode, reduced motion and `tests/e2e/responsive.spec.ts` rules still hold at 360px with long level titles (Vietnamese) and two icons per row; `/` stays static.
    - The popover never covers the icon it belongs to, and closes when a session starts or the pair changes.

- [ ] **Story 29: "Think, Then Reveal" Recall Mode**
  - **Priority**: P2 (#1)
  - **User Goal**: As a learner whose cards have passed the learning stage, I want to recall the Japanese myself before seeing it, then grade how well I knew it, so that "Mastered" means I can produce the phrase, not just pick it out of four options. Today all three games are multiple choice, and a card is Mastered after about three correct picks over ~10 days.
  - **Acceptance Criteria**:
    - Add a `QuizMode` `'recall'` in `src/lib/quiz.ts`. The prompt shows the cat photo and the source phrase only. **Show answer** (`Space`/`Enter`) reveals the target phrase, its reading (respecting the reading toggle) and the translation.
    - After revealing, four grade buttons **Again / Hard / Good / Easy** (keys `1`–`4`) each show the interval they would schedule (e.g. "in 3 days"), from a pure preview function in `srs.ts`. This is the first use of `Grade.Easy`.
    - Only cards in `review` schedule status get `'recall'`, in Review sessions (default: always, for those cards). New and learning cards, level quizzes and Tough Cats keep the multiple-choice games. `buildQuiz` and `createSessionView` (`LingoCatApp.tsx`) don't receive progress today; pass it in (Story 19 reuses this).
    - Stats: `Again` counts as a miss and queues an ungraded "Second chance" (as a multiple-choice question); `Hard`/`Good`/`Easy` count as correct on the first try. Newly mastered and the celebration work as for other modes.
    - The Cat Paw hint is not offered on `'recall'`. Undo (Story 28) applies to the grade press, returning to the revealed state.
    - `sessionState.ts` persists and validates `'recall'` questions and whether the answer is revealed, so a reload resumes in the same state.
    - Update `CLAUDE.md` (the list of mini-games, keyboard shortcuts) and `.ai/ARCHITECTURE.md`.
  - **Edge Cases**:
    - Nothing on screen gives the answer away before **Show answer**: no target text, reading or answer options, and no speaker button if Story 18 has shipped.
    - Grade buttons meet the touch-size rule (44×44px) at 360px and don't wrap into an ambiguous order; their colours read in dark mode.
    - Pressing `1`–`4` before revealing does nothing.

- [ ] **Story 30: Bottom Tab Bar & "My Cats" Words Tab**
  - **Priority**: P1 (#6)
  - **User Goal**: As a learner, I want a bottom tab bar with a separate tab for reviewing and for seeing how strong every card is (owner's reference: Memrise's "My words", with a growth icon and ring per word, learned/started tabs and sorting), searchable, so the path stays clean and I can find and check any word.
  - **Acceptance Criteria**:
    - A bottom tab bar on Home with **Path** and **My Cats** and **Settings** (theme, sound effects, furigana, account and reset, which today sit in the footer and band). It is hidden during Learn and quiz sessions, which keep their bottom progress bar. The tab lives in the URL (`/?tab=…`) via `history.pushState` and the `sessionUrl.ts` codec, so Back works and `/` stays static.
    - **My Cats** header: counts of mastered and started cards for the pair, the review button (**Review All Due (N)** or **Review next 10 (N due)**) and **Tough Cats (N)**, all moved here from the path page.
    - A segmented control **Mastered / Started**, and a list of the pair's cards: a strength ring showing the chance of recalling the card now (FSRS retrievability, as a pure function in `srs.ts`), a stage icon for New, Learning, Review or Mastered (`getCardStage`; Fluent Emoji picked by the owner, e.g. a cat growing up), the target phrase (with reading per the toggle), the translation, and a tough mark for Tough Cats cards. Tapping a card opens `CardInspector`, including its practice question.
    - Sort by most recently reviewed, weakest first, due soonest, or A–Z.
    - Search across all levels of the pair, matching the target text, the reading and the source text, case- and accent-insensitive (`cafe` finds `café`, `ca phe` finds `cà phê`), with hiragana and katakana matching each other (`こーひー` finds `コーヒー`). No romaji matching (zero-romaji rule). `/` focuses the field. The matching function is pure, in `src/lib/`, with unit tests.
    - Update `CLAUDE.md` and `.ai/ARCHITECTURE.md` (views, URL parameters, where Review and Tough Cats live).
  - **Edge Cases**:
    - A pair with nothing started shows a short empty state pointing to the Path tab; a search with no results shows "No cats found".
    - The tab bar uses the safe-area bottom inset and meets touch sizes; the responsive walk covers both tabs and the search state.
    - The list stays fast with 500+ cards (filtering an in-memory list, no per-keystroke recomputation of every strength).
    - Strength rings refresh as time passes (the app's clock), without reordering the list while the learner is reading it.

- [ ] **Story 32: Keep Mature Schedules When an Unsynced Device Reviews First**
  - **Priority**: P1 (#1)
  - **User Goal**: As a learner with more than one device, I want a quiz or test-out on a device that hasn't pulled my account yet to never replace the schedules I've built up, so that well-known cards don't come back as new ones. Fix this before the next release to Production, where sync runs.
  - **Acceptance Criteria**:
    - New merge rule: a copy reviewed twice or more beats a copy with exactly one review, whatever their dates. The full order becomes: reviewed twice or more, then reviewed once, then introduced only; within a group the newer `lastReviewedAt` wins, then more `repetitions`. `repetitions` counts every review and never goes down, so a first review next to a longer history was made without knowing about it.
    - `pickWinner` (`merge.ts`) and SQL `merge_progress` (a new migration) change together. In SQL both the `distinct on … order by` for duplicate entries and the `on conflict … where` follow the new order.
    - `mergeRuleCases.ts` covers one review against two or more in both directions, with the single review newer. Today's cases "the newer review wins" and "an older review loses" pair 1 with 5 repetitions, so they are updated to match.
    - A sync engine test: a signed-in device passes a test-out before its first pull, the account holds mature copies of the same cards, and after the sync both sides hold the mature copies. The cards the account didn't have are still uploaded.
    - `npm run db:reset` and `npm run db:verify` pass locally. The owner approves the migration, applies it to prod and runs `npm run db:verify:prod`.
    - The merge rule in `CLAUDE.md` and `.ai/ARCHITECTURE.md`, and the comment on `passTestOut`, describe the new rule. The debt entry in `.ai/ARCHITECTURE.md` is reduced to what remains.
  - **Edge Cases**:
    - Accepted loss: a wrong answer in that first review on the unsynced device is dropped too, so the card keeps its mature schedule until its next review.
    - Not covered: two or more reviews of a card on a device before it syncs still win by date.
    - Progress resets use the epoch, not this rule: a first review after a reset is still accepted.
    - Undo keeps working: the replacement grade has the same `repetitions` as the undone one and a newer date.
    - An app version still using the old rule must not loop or show an error against the new SQL, and the new app must not against the old SQL.

- [ ] **Story 33: No Undo After a Miss in Test-Outs**
  - **Priority**: P2 (#4)
  - **User Goal**: As a learner testing out of a level, I want the result to reflect what I knew, so that I don't skip cards I haven't learned. Today a missed question shows the right answer, and Undo then lets me pick it and still count it as right on the first try.
  - **Acceptance Criteria**:
    - In a test-out (level or section), a wrong answer offers no Undo: the link is hidden, and `Z` and `Ctrl`/`Cmd`+`Z` do nothing.
    - Undo is unchanged in level quizzes, Reviews, checkpoints and Tough Cats.
    - The Undo test in `story-31-path.spec.ts` ("undoing a miss on the last question…") is replaced by one asserting that a miss can't be undone and that the summary counts it.
    - The Undo rules in `CLAUDE.md` and `.ai/ARCHITECTURE.md` mention the exception.
  - **Edge Cases**:
    - Reloading after a miss doesn't bring Undo back.
    - Accepted: a slip of the finger counts as a miss. Failing saves nothing, and "Try again" restarts the test-out at once.
    - Hiding the link doesn't shift the "Got it" button or the answers.

- [ ] **Story 34: One-Click Production Migrations**
  - **Priority**: P3
  - **User Goal**: As the owner, I want to apply new migrations to prod from GitHub with one approval, so that I don't forget the step, get the order wrong or need the prod database URL on my machine. Today it is done by hand after merge, and nothing checks that prod matches `supabase/migrations/`.
  - **Acceptance Criteria**:
    - A new workflow, `.github/workflows/migrate-prod.yml`, runs only when started by hand (`workflow_dispatch`), never on a push or a pull request.
    - A first job, without the prod URL, runs the migrations and `npm run db:verify` against a throwaway local database, as CI's `db` job does. Prod is not touched if it fails.
    - The prod job uses a GitHub `production` environment that requires the owner's approval. The approval page or the job before it shows the commit and the migration files in it.
    - After approval, the job lists prod's recorded migrations, does a dry run, applies the missing ones with `supabase db push`, then runs `npm run db:verify:prod`. Any failure stops the job and shows as a failed run.
    - The prod database URL is a secret of the `production` environment only, not a repository secret, and never appears in the logs. TLS to prod stays verified for `db:verify:prod`.
    - With nothing to apply, the run succeeds and still runs `db:verify:prod`, so it doubles as a check that prod is in order.
    - `CLAUDE.md`, `README.md` and `.ai/ARCHITECTURE.md` describe the new flow: merge into `dev`, run the workflow on `dev`, then merge `dev` into `main`. The manual commands stay as the fallback.
  - **Edge Cases**:
    - GitHub only offers a `workflow_dispatch` workflow once its file is on the default branch, so it can first be used for the release after the one that adds it.
    - Required approval on an environment depends on the GitHub plan and whether the repo is public. Check this first; if it isn't available, stop and ask the owner rather than dropping the approval.
    - The environment only accepts runs from `dev` and `main`, so another branch can't reach the secret.
    - Migrations that were run in the SQL editor aren't in prod's history, so `db push` would run them again. The owner repairs the history once before the first run (see `README.md`).
    - GitHub's runners have no IPv6, so the URL must be one that is reachable over IPv4.
    - Two runs can't overlap (a `concurrency` group that never cancels a run in progress).
    - A migration must work with the app version already live, because prod gets it before the new app.
  - **Owner setup** (not for an agent): create the `production` environment with its approval and branch rules, add the secret, and repair the migration history if needed.

## Owner-driven & On Hold

These Stories have no checkbox, so `run-story` never picks them on its own. Each lists what has to happen before it moves up to Upcoming Stories (with a `- [ ]` and a priority).

- **Story 18: Tap-to-Listen Pronunciation (Web Speech API)**
  - **On hold until**: the owner decides whether to relax the "no spoken audio" rule in `CLAUDE.md`. A quick test of the built-in Japanese voices on the owner's own devices is the cheapest way to decide.
  - **User Goal**: As a learner studying tonal or unfamiliar scripts like Vietnamese, Japanese, or Korean, I want to tap a speaker button on a phrase to hear how it sounds. Using built-in browser speech keeps the app fast and zero-backend while staying quiet unless I ask to listen.
  - **Acceptance Criteria**:
    - Add a pure helper (`src/lib/speech.ts`) wrapping `window.speechSynthesis` with language-tag mapping (`en-US`, `ja-JP`, `es-ES`, `ko-KR`, `vi-VN`) and voice-availability detection that also listens for `voiceschanged` (voice lists can arrive after first load).
    - Render a compact speaker icon button (plus optional `A` hotkey) on Learn cards, quiz feedback after answering, and in `CardInspector`. Not inside gallery rows, which are already buttons. Hidden when the browser/OS has no voice for the language.
    - Never speaks the target phrase while a Reading Recognition or Cat-to-Phrase question is unanswered, since that would give the answer away.
    - Never auto-plays unprompted; playback only fires on explicit click/key press and cancels any prior queued utterance before speaking.
    - Update `CLAUDE.md`'s Audio note to document optional user-triggered `speechSynthesis` playback with zero external audio dependencies.
  - **Edge Cases**:
    - Calling `speechSynthesis` during SSR or on headless browsers where the API is missing degrades silently with zero console errors.
    - Exiting a session (`Esc` / Back) or advancing to the next card calls `speechSynthesis.cancel()` so audio doesn't bleed across cards.
    - Vietnamese voices are patchy on desktop browsers; the button simply stays hidden there.

- **Story 20: Japanese Syllabus Expansion (Owner-Authored)**
  - **Owner-driven**: the owner writes the phrases from their own study. Agents may review drafts (readings, naturalness, distractors) and run the photo tooling, but don't author phrases.
  - **User Goal**: As a learner who has finished the opening 24 cards, I want more everyday Japanese so the app keeps giving me reviews. Correct on-time answers schedule a card 10 minutes, then 10 days, then 43 days out, so a card is "Mastered" after about 10 days and 24 cards run dry quickly.
  - **Acceptance Criteria**:
    - Fill the three existing levels up to 12 cards each (12 more cards), then add new levels in `content/levels.json` and `content/levels/*.json` (4–12 concepts each). Each new concept needs English, Japanese and a photo picked with `npm run catapi -- curate`. Other languages may lag ("Coming soon").
    - Japanese phrases with kanji need per-kanji `segments` (Story 26; `cards.test.ts` checks this).
    - Put each new level in a section and give it an icon (Story 31).
    - `npm run build` and `npm test` pass. At the current ~35KB average, about 115 photos fit the 4MB limit.
  - **Edge Cases**:
    - Existing `cardId` keys (`<slug>-cat-01`) never change, so current progress keeps working.

## Parked Ideas

Not Stories yet; promote one by giving it the next free number.

- **Ungraded "Quiz again"**: repeating a level quiz counts as reviews, but the effect is small (eight correct answers two minutes apart gave a 14-day wait and never reached Mastered).
- **Daily pace for new cards**: e.g. 5 new cards a day, respected by a "Continue" action, while each level's Learn still works any time. Progress doesn't record when a card was introduced, so this needs that first.
- **"I already know this"**: an explicit action in Learn or the inspector that grades a card `Easy`, so known words don't take 10 days to master. Story 29 adds the `Easy` grade for review cards; this would extend it to new ones.
- **Interface in the learner's language**: buttons and prompts are English only; only worth it if someone who doesn't read English uses the app.
- **Rejected**: switching photos to WebP or caching photos on demand (the 24 photos total 0.84MB, and on-demand caching would weaken offline use), push review reminders (needs a server), typed answers, user-submitted photos, grammar notes.
