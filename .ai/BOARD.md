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
    - Add a 4th `QuizMode` (`'tiles'`) in `src/lib/quiz.ts`. Tokens are words for `en`/`es`/`vi`; for `ja` (no spaces, no tokenizer) they come from an optional hand-written split in the translation file, decided alongside Story 26's per-kanji format so the owner fills both in one pass. Add 2–3 plausible distractor tiles.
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
  - **User Goal**: As the maintainer, I want generated database types and visible storage/sync errors so failures never fail silently, and I want leftover template files and minor schema debt cleaned up.
  - **Acceptance Criteria**:
    - Replace the hand-written `Database` type in `src/lib/sync/supabaseClient.ts` with types generated from the local stack (`npx supabase gen types typescript --local`) plus a check, run in CI's `db` job (the `check` job has no Docker), that keeps it in sync with `supabase/migrations/`. Keep `merge_progress`'s `entries` typed as `UserPairProgress[]` at the call site (generated types say `Json`).
    - Surface terminal sync/storage errors (`LC413` 20k row cap, `QuotaExceededError` in `writeJson` in `storage.ts`, `sessionState.ts` writes) via `Toast` or `AccountMenu` status text instead of swallowing them; the account menu shows "error" today but not why.
    - Enforce the 4–12 card level size rule inside `src/data/content.ts` (if intended as a hard invariant) or document flexible sizing cleanly; remove unused `create-next-app` SVGs in `public/` (`file`, `globe`, `next`, `vercel`, `window`) and placeholder comments in `next.config.ts`.
    - Document in `.ai/ARCHITECTURE.md` that Supabase's default mailer only sends to the project's own team members (2 emails/hour), so magic links only reach the owner; others use Google. Custom SMTP is out of scope while there is no public launch.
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

- [ ] **Story 25: Japanese Content Checks & Reading Distractor Fix**
  - **Priority**: P1 (#1)
  - **User Goal**: As the owner writing Japanese content by hand, I want the build to catch content mistakes that silently weaken quizzes, so that a growing syllabus stays trustworthy without manual re-checking.
  - **Acceptance Criteria**:
    - Fix `spicy` in `content/translations/ja/cafe.json`: its distractor `つらい` is also a valid reading of `辛い` ("painful"), so a learner can be marked wrong for a correct reading. The owner picks the replacement look-alike.
    - Content validation fails when two concepts in the same language share the same `text`: `assemble` in `quiz.ts` drops options with duplicate text, so such a quiz silently has fewer than 4 options.
    - Content validation fails when a phrase has `readingDistractors` but no reading aid (`readingText` equal to `text`): they are never shown (`readingAid` in `pair.ts` returns `null`). Remove the existing unused ones from the kana-only phrases.
    - `content/schema/translation.schema.json` describes the authoring rules editors should follow: a reading distractor must be a look-alike that is not another valid reading of the text, and a different word (e.g. `わかります` for `分かりません`) is allowed only as a deliberate confusion.
  - **Edge Cases**:
    - Duplicate checks compare per language and across all levels, since distractors are drawn from other levels too.
    - Each `ContentError` names the file and the slug so the owner can fix it straight away.

- [ ] **Story 26: Per-Kanji Furigana**
  - **Priority**: P1 (#2)
  - **User Goal**: As a beginner reading Japanese, I want each kanji's reading shown right above it rather than one hiragana string above the whole phrase, so I learn which kana belong to which kanji. The format should be settled before the syllabus grows, so the owner fills it in as they write.
  - **Acceptance Criteria**:
    - An optional field on Japanese phrases (in `src/types/card.ts`, the translation schema and `content.ts` validation) lists the phrase as ordered segments, each with its text and, for kanji, its reading. Validation fails unless the segments' text joins to exactly `text` and their readings (kana segments count as themselves) join to exactly `readingText`. Zero romaji.
    - `PhraseDisplay` renders `<ruby>`/`<rt>` when the field exists and the reading toggle is on; phrases without it keep today's whole-phrase reading.
    - Reading Recognition still shows no reading in its prompt, and its options are unchanged.
    - All current Japanese phrases containing kanji are filled in; the owner checks every reading.
  - **Edge Cases**:
    - Whole-word readings (e.g. `美味` in `美味しい`) and okurigana (`お手洗い`, `助けて`) are one segment per reading unit, not forced onto single characters.
    - Furigana doesn't clip or overlap on Learn cards, quiz feedback, the summary list or the vocabulary gallery at 360px, and line height stays stable when the toggle flips.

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

- [ ] **Story 28: Undo a Misclicked Answer**
  - **Priority**: P1 (#3)
  - **User Goal**: As a learner who knew the answer but tapped the wrong option (or pressed the wrong number key), I want to undo my answer and choose again, so a slip doesn't reset a card I actually know or skew my session stats.
  - **Acceptance Criteria**:
    - After any answer (right or wrong) and until the learner advances ("Got it" / `Enter`), the feedback area offers a small **Undo** text button, also on `Z` and `Ctrl`/`Cmd`+`Z`. It returns the question to unanswered with the same options in the same order. A Cat Paw hint used before the answer stays used: the same options stay removed and a correct answer is still graded `Hard`.
    - Graded first tries: the next answer is graded normally (`Good`, `Hard` after a hint, `Again`), computed from the card's progress as it was **before** the undone answer, at the new answer time. It replaces the undone grade: the card's progress (repetitions, lapses, difficulty, due date) ends up exactly as if only the second answer had happened. Scheduling stays in `srs.ts` (e.g. reuse `reviewProgress` with the earlier entry) behind a new `LingoCatStore` method.
    - Sync stays correct even if the undone grade was already pushed: the replacing entry has a newer `lastReviewedAt` and `before.repetitions + 1` repetitions, so the merge rule picks it on every device. Add a test showing the replacement beats the undone entry under `pickWinner`. The merge rule and SQL don't change.
    - Session results are replaced, not duplicated: first-try accuracy, best run, newly mastered and the celebration decision count only the final answer. A "Second chance" re-ask queued by the undone wrong answer is removed, and one is queued again only if the new answer is wrong.
    - The card's state from before the answer is saved with the quiz in `sessionStorage` (`sessionState.ts`, validated like the rest), so Undo still works after a reload until the learner advances.
    - Ungraded questions ("Second chance" re-asks, Tough Cats): Undo only resets the answer and any re-ask it queued; it never calls `onGrade`.
    - Add Undo to the keyboard list in `CLAUDE.md` and the Home footer hints.
  - **Edge Cases**:
    - Undo then leaving the session without answering again keeps the first answer's grade (nothing is half-applied).
    - Several undos on the same question always start from the same earlier state, so repeated undos never add repetitions or lapses.
    - A double tap or a key press landing during the undo can't grade twice (the `answeredIndex` guard in `QuizSession.tsx` resets correctly).
    - Undo is gone once the learner advances, on the summary screen, and in the inspector's practice question.
    - The E2E spec asserts the purpose: a wrong tap, Undo, then the right tap leaves the card scheduled as one `Good` review, and the summary shows it as correct on the first try.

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

- [ ] **Story 31: Difficulty Sections, Unlock Order & Checkpoints**
  - **Priority**: P1 (#4)
  - **User Goal**: As a learner, I want the course grouped into difficulty sections with an approximate exam level (JLPT for Japanese, CEFR for Spanish and Vietnamese), levels that open in order, a way to test out of levels I already know, and a checkpoint at the end of each section.
  - **Acceptance Criteria**:
    - Content: `content/levels.json` lists ordered **sections**, each with an id, a neutral English title ("Beginner 1"), optional approximate labels per learned language (e.g. `ja`: "≈ JLPT N5", `es`: "≈ CEFR A1") and its levels in order. Optional translated section titles go in the translation files, like level titles. Each level file gains an `icon` naming a shipped Fluent Emoji. `content.ts` throws a `ContentError` unless every level is in exactly one section and every icon exists. Schemas in `content/schema/` are updated. Level numbers stay positions along the whole path.
    - Labels are approximate and the owner's judgement: the JLPT has published no official word lists since 2010. The UI shows them with "≈".
    - Unlocking is a pure function in `src/lib/` derived from synced progress, so it needs no new tables: level 1 is open; a level opens once every card of the previous playable level (for the pair) has progress; a level with any progress is always open (learners who skipped ahead keep their access). "Coming soon" levels are skipped.
    - Test-out (the key on a locked level): an ungraded quiz over that level's cards. Passing (≥ 80% right on the first try; the owner may tune it) grades each card answered right `Good` and introduces the rest, so the level counts as learned and the next one opens. Failing writes nothing.
    - Checkpoint after each section's last level: open once all its levels are learned; a graded quiz over a sample of up to 15 of the section's cards. While locked, its key tests out of the whole section with the same pass rule.
    - Session links to a locked level (`/?view=learn&level=…`) go Home with a toast, like other bad links.
    - Update `CLAUDE.md` ("All available levels are unlocked immediately", the content section) and `.ai/ARCHITECTURE.md`.
  - **Edge Cases**:
    - Unlocks are per pair: learning `en->ja` doesn't open levels for `vi->ja`.
    - Progress synced from another device opens levels without a reload.
    - A test-out never lowers an existing card's schedule: cards that already have progress keep it.
    - The current three levels form the first section; existing progress keeps all of them open.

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
    - Japanese phrases with kanji follow Story 26's per-kanji format once it exists.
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
