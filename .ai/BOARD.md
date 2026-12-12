# LingoCat Product Backlog & Story Board

Welcome to the story board for **LingoCat**. This board drives development across the team and automated agents (such as `.claude/skills/run-story`).

Story numbers are permanent IDs, assigned when a story is created and never reused or changed (a dropped story is marked dropped, not deleted). Stories stay in sequential ID order, and list order does **not** set priority: each upcoming story carries an explicit `Priority` (`P0` highest through `P3`; within a tier, an explicit `(#n)` rank breaks ties first, then lowest Story ID), which `run-story` reads when no story number is given.

This file lists open work only. Shipped Stories, with their acceptance criteria and Tasks, are in [`SHIPPED.md`](SHIPPED.md).

---

## Upcoming Stories

- [ ] **Story 08: Quiz Hint System ("Cat Paw") & FSRS "Hard" Grade Integration**
  - **Priority**: P1
  - **User Goal**: As a learner struggling to recall a phrase during a quiz, I want to use a "Cat Paw" hint to eliminate half the choices so that I can narrow down the answer without giving up on the card. The system will record my answer as `Hard` in FSRS so I review it sooner without treating a partial recall as a full lapse.
  - **Acceptance Criteria**:
    - A "Cat Paw" hint button (icon + `H` hotkey) appears in the quiz UI across all three game modes (`match`, `reading`, and `meaning`) on first-try (graded) questions, and is hidden on ungraded `"Second chance"` (`isRetry`) retries.
    - Activating the hint eliminates/disables two randomly chosen incorrect options in every mode (leaving 1 distractor and the correct answer), disabling both click and number hotkeys `1`–`4` for those eliminated options; in Phrase-to-Meaning (`meaning`), the two eliminated cat image tiles are visually dimmed.
    - Answering correctly after using a hint invokes `gradeAnswer(true, true)` (`src/lib/srs.ts`), grading the card as FSRS `Grade.Hard` instead of `Good`.
    - Answering incorrectly after using a hint still invokes `gradeAnswer(false, true)`, grading the card as FSRS `Grade.Again` (recording a lapse if learned and queuing an ungraded retry).
    - Post-answer feedback displays a distinct `"Claw-sisted! (Marked as Hard)"` tag alongside the calculated next review interval.
    - `QuizProgressState` (`src/lib/sessionState.ts`) persists the active question's `hintUsed` flag and eliminated option indices so reloading mid-question preserves the 50/50 state and `Hard` grading penalty.
  - **Edge Cases**:
    - Calling the hint repeatedly in the same turn (via click or `H`) is a no-op once activated.
    - Using a hint on a brand-new card (repetition 0) calculates a valid FSRS `Hard` interval without `NaN` or negative values.
    - If a level/pair has fewer than 4 total options (e.g., a partial translation set), the hint eliminates at most `Math.max(0, options.length - 2)` distractors so the correct answer and at least one distractor remain.
    - Screen readers announce the hint reduction via an `aria-live="polite"` region without stealing keyboard focus from remaining active answer buttons.

- [ ] **Story 09: Complete 5-Language Matrix (Korean Launch & ES/VI Expansion)**
  - **Priority**: P1
  - **User Goal**: As a multi-language learner, I want complete vocabulary sets for Korean, Spanish, and Vietnamese across all levels so that I can study any pairwise combination of the 5 supported languages. I want authentic conversational phrases with native scripts and localized level titles without encountering "Coming soon" placeholders.
  - **Acceptance Criteria**:
    - Korean (`ko`) translation files added for `content/translations/ko/greetings.json`, `cafe.json`, and `travel.json` using natural conversational Hangul and localized Korean level `title` values.
    - Strict Zero-Romaji policy upheld across all new content (native scripts only; no romanized transcriptions anywhere in JSON, schema, or UI).
    - Because Hangul is self-phonetic, Korean entries omit `readingText` and `readingDistractors` so `readingAid()` returns `null` and `supportsReadingQuiz` cleanly falls back to `match` and `meaning` games.
    - Complete Spanish (`es`) and Vietnamese (`vi`) translations (phrases and localized level `title` values) added for `cafe.json` and `travel.json`.
    - All 20 bidirectional pairwise permutations (`5 × 4 = 20`) have full playable cards across Greetings, Travel, and Cafe with zero "Coming soon" levels or empty pairs.
    - `npm run build` and `npm test` (`content.test.ts` and `cards.test.ts`) pass with zero `ContentError` validations.
  - **Edge Cases**:
    - Vietnamese diacritics and tones render cleanly across all viewport sizes without vertical glyph clipping in stacked answer buttons (`QuizSession.tsx`).
    - Korean phrases maintain a consistent polite conversational register (`해요체`) across all levels to avoid jarring tone shifts.
    - Swapping source and target (`ko->ja` to `ja->ko`) resolves Japanese furigana when learning `ja`, hides the reading toggle when learning `ko`/`es`/`vi`/`en`, and preserves independent pair schedules.

- [ ] **Story 12: "Tough Cats" Targeted Leech & Lapses Drill**
  - **Priority**: P2
  - **User Goal**: As a dedicated student, I want a specialized "Tough Cats" practice mode that gathers my most frequently forgotten cards so that I can specifically drill difficult vocabulary. I want to practice these weak items on demand as ungraded cramming without disrupting my scheduled FSRS spaced repetition dates.
  - **Acceptance Criteria**:
    - A `"Tough Cats"` action chip/button appears on the Home view (`StatsBar` / action row in `LingoCatApp.tsx`) showing the count of active-pair cards with `lapses >= 2 || easeFactor > 7.0`.
    - Integrates with `sessionUrl.ts` and `useSessionHistory.ts` (`/?view=tough&pair=en-ja`) so browser Back, reload restore (`sessionState.ts`), and `pairKey` locking work identically to `Review All Due`.
    - Launches a quiz session over the tough cards with a visible `"Cram Mode · Ungraded"` badge in `SessionHeader`, running ungraded (does not call `onGrade` / mutate FSRS `dueDate`, `intervalDays`, or `lapses`).
    - Cards missed during the cram drill are re-queued (`isRetry`) until answered correctly within the session; cards leave the Tough Cats list naturally once subsequent scheduled FSRS reviews improve their difficulty/stability.
    - When zero cards qualify, the button renders a calm disabled `"No tough cats!"` state.
  - **Edge Cases**:
    - Fewer than 4 tough cards qualify: `buildQuiz` borrows distractors from the full active-pair `pool` so 4-option multiple-choice games stay valid.
    - More than 10 cards qualify: the drill prioritizes highest `lapses` / `easeFactor` first and caps each round at 10 cards to avoid fatigue.
    - Deep-linking directly to `/?view=tough&pair=en-ja` when zero tough cards exist routes cleanly to Home with an informative toast (matching `view=review` behavior).

- [ ] **Story 13: Installable Progressive Web App (PWA) & Offline Shell**
  - **Priority**: P3
  - **User Goal**: As a daily mobile learner, I want to install LingoCat to my phone's home screen as a standalone app with its own icon and splash screen. I want to launch it with one tap and practice seamlessly with instant cold-boot loading even when disconnected.
  - **Acceptance Criteria**:
    - Web App Manifest (`src/app/manifest.ts` or `public/manifest.webmanifest`) configured with `display: "standalone"`, `theme_color: "#2563eb"`, `background_color: "#ffffff"`, app name `"LingoCat"`, and custom cat icons (192px, 512px, maskable).
    - Service worker caches the static `/` shell, JS/CSS chunks, local fonts, and `/cats/*` local cat images for instant offline cold boots while keeping `/` statically prerendered (`cacheComponents: true`).
    - Service worker explicitly bypasses Supabase network origins (`*.supabase.co`) and auth PKCE callback query parameters (`?code=...`) so `SyncEngine` and sign-in redirects are never served stale cache entries.
    - Standalone layout honors mobile safe-area insets (`env(safe-area-inset-top)` / `env(safe-area-inset-bottom)`), including above the fixed bottom session progress bar.
    - Subtle in-app `"Install App"` pill appears on Chromium browsers when `beforeinstallprompt` fires, and stays hidden when already installed (`display-mode: standalone`).
  - **Edge Cases**:
    - Background service-worker updates stage silently and never force-reload the page mid-Learn or mid-Quiz session.
    - iOS Safari (no `beforeinstallprompt`): tapping an install helper or instructions popover shows concise `"Tap Share → Add to Home Screen"` guidance.
    - Local Supabase dev / guest-only `dev` Preview work normally without service-worker cross-origin CSP violations (`next.config.ts`).

- [ ] **Story 14: Session Completion Celebrations, Haptics & Delightful Polish**
  - **Priority**: P3
  - **User Goal**: As a learner finishing a study session, I want delightful visual micro-celebrations and tactile haptic feedback so that every completed level and review milestone feels rewarding. I want clear session summaries showing my accuracy and mastered progress so I feel motivated to keep studying.
  - **Acceptance Criteria**:
    - Completing a level quiz (`>= 1` mastered or 100% first-try) or clearing all due reviews triggers a lightweight CSS/SVG paw-print celebration on the summary screen.
    - Subtle haptic feedback (`navigator.vibrate?.(10)` on correct answer, short double-pulse on session completion) fires on supported mobile browsers.
    - Quiz summary displays clear, calm session metrics: cards reviewed, first-try accuracy percentage, best in-session answer streak (e.g., `"5 in a row"` — no daily streak/guilt counters, consistent with commit `36d189f`), and cards newly graduated to `"Mastered"`.
    - Optional UI sound-effects toggle (`soundEffects: boolean`, defaulting to `false`) added to `AppSettings` (`src/lib/storage.ts`) for soft chime/purr feedback, with `CLAUDE.md` updated to clarify UI sound effects vs. zero spoken audio.
    - JS particle timers/celebration effects check `window.matchMedia('(prefers-reduced-motion: reduce)')` in addition to the existing global `@media (prefers-reduced-motion: reduce)` rule in `src/app/globals.css`.
  - **Edge Cases**:
    - Desktop browsers and iOS Safari (where `navigator.vibrate` is undefined or blocked) fail silently with zero console errors.
    - Fast-advancing (`Enter`) or hitting browser Back from the summary screen immediately cancels any celebration/sound timers without leaked state or Web Audio contexts.

- [ ] **Story 18: Tap-to-Listen Pronunciation (Web Speech API)**
  - **Priority**: P1
  - **User Goal**: As a learner studying tonal or unfamiliar scripts like Vietnamese, Japanese, or Korean, I want to tap a speaker button on a phrase to hear how it sounds. Using built-in browser speech keeps the app fast and zero-backend while staying quiet unless I ask to listen.
  - **Acceptance Criteria**:
    - Add a pure helper (`src/lib/speech.ts`) wrapping `window.speechSynthesis` with language-tag mapping (`en-US`, `ja-JP`, `es-ES`, `ko-KR`, `vi-VN`) and voice-availability detection.
    - Render a compact speaker icon button (plus optional `A` hotkey) inside `PhraseDisplay` on Learn cards, Quiz post-answer feedback (and `meaning` prompts), and the Vocabulary Gallery—hidden automatically when the browser/OS reports no voices or lacks `speechSynthesis`.
    - Never auto-plays unprompted; playback only fires on explicit click/key press and cancels any prior queued utterance before speaking.
    - Update `CLAUDE.md`'s Audio note to document optional user-triggered `speechSynthesis` playback with zero external audio dependencies.
  - **Edge Cases**:
    - Calling `speechSynthesis` during SSR or on headless browsers where the API is missing degrades silently with zero console errors.
    - Exiting a session (`Esc` / Back) or advancing to the next card calls `speechSynthesis.cancel()` so audio doesn't bleed across cards.

- [ ] **Story 19: Active-Recall "Phrase Builder" Mini-Game (Word/Syllable Tiles)**
  - **Priority**: P2
  - **User Goal**: As a learner whose cards have progressed past initial recognition, I want a phrase-building challenge where I tap scrambled tiles to construct the target phrase from memory. This strengthens true recall across all five scripts without forcing me to install or switch five phone keyboards.
  - **Acceptance Criteria**:
    - Add a 4th `QuizMode` (`'tiles'`) in `src/lib/quiz.ts` that splits the target phrase into ordered tokens (words for `en`/`es`/`vi`, morpheme/character chunks for `ja`/`ko`) mixed with 2–3 plausible distractor tiles.
    - `buildQuiz` introduces `'tiles'` only for cards already in `review` schedule status (or when explicitly reviewing due cards) so brand-new Learn cards still start with gentler 4-choice recognition.
    - Learners tap tiles (or press number/Backspace keys) to move chips between the bank and answer tray, then submit to check exact match and grade via FSRS.
    - `sessionState.ts` (`QuizProgressState`) validates and persists `'tiles'` question payloads safely across reloads.
  - **Edge Cases**:
    - Single-word phrases (`はい`, `Hello`, `Sí`): gracefully skip `'tiles'` mode (requiring `>= 2` tokens) and fall back to `'match'` or `'meaning'`.
    - Duplicate tokens in one phrase (e.g., repeated particles) track tile identity by chip index rather than string value so tapping one chip doesn't remove both.

- [ ] **Story 20: Syllabus Expansion (Levels 4–8) & Active-Pair Indicators**
  - **Priority**: P2
  - **User Goal**: As a learner who has finished the opening 24 cards, I want more everyday levels like food, numbers, cat moods, and shopping so I can keep building real vocabulary over weeks. I also want `LanguageSwitcher` to highlight pairs where I already have progress or due cards so switching languages feels effortless.
  - **Acceptance Criteria**:
    - Author 4–5 new themed levels in `content/levels.json` and `content/levels/*.json` (4–12 concepts each, with curated `photo` picks via `npm run catapi -- curate`) plus complete translations across all 5 languages (`en`, `ja`, `es`, `ko`, `vi`).
    - Update `LanguageSwitcher` (`src/components/LanguageSwitcher.tsx`) to display active-pair indicators (e.g., subtle dot or `"N due"` / `"M learned"` hint in dropdown options or a quick-jump row of started pairs above the selector).
    - `npm run build` and `npm test` validate all new levels and keep total concepts well below the 20,000-row sync ceiling.
  - **Edge Cases**:
    - Pairs with zero progress hide quick-jump chips so brand-new users still see a clean, uncluttered Home screen.
    - Adding new levels preserves existing users' `cardId` keys (`<slug>-cat-01`) with zero migration impact on existing `greetings`, `travel`, and `cafe` progress.

- [ ] **Story 21: Guest JSON Backup, Scoped Pair Reset & Account Deletion**
  - **Priority**: P3
  - **User Goal**: As a guest learner who prefers not to sign in, I want to export and import my progress as a JSON file and reset a single language pair without wiping my other languages. As a signed-in user, I also want a self-service option to delete my cloud account and data.
  - **Acceptance Criteria**:
    - Replace the all-or-nothing `"Reset progress"` footer action in `LingoCatApp.tsx` with a choice to reset **current pair only** (`${source}->${target}:*`) or **all pairs** (with matching epoch/delete handling when signed in).
    - Add `"Export progress (.json)"` and `"Import progress"` actions in a compact Data/Settings menu (accessible in guest mode and `dev` preview), validating imported payloads with `isUserPairProgress` (`src/lib/storage.ts`) and merging them non-destructively with `mergeProgress` (`src/lib/sync/merge.ts`).
    - For signed-in users, add a `"Delete account"` flow in `AccountMenu` (with explicit confirmation) backed by a Supabase RPC / Edge check that deletes the user's progress rows and auth record cleanly and clears local sync metadata.
  - **Edge Cases**:
    - Importing a corrupt, oversized, or wrong-schema JSON file rejects cleanly with an inline error banner and leaves existing `localStorage` untouched.
    - Resetting only `en->ja` while signed in deletes only `pair_key = 'en->ja'` remotely (or increments a per-pair epoch / selective delete RPC) without erasing `en->es` on another device.

- [ ] **Story 22: Production Launch Ops & Engineering Housekeeping**
  - **Priority**: P3
  - **User Goal**: As the maintainer preparing LingoCat for wider public use, I want custom email delivery, generated database types, and visible sync-error notices so magic-link sign-ins don't hit rate limits and failures never fail silently. I also want leftover template files and minor schema debt cleaned up.
  - **Acceptance Criteria**:
    - Replace the hand-written `Database` type in `src/lib/sync/supabaseClient.ts` with types generated from the local stack (`npx supabase gen types typescript --local`) plus an npm script or check keeping it synced with `supabase/migrations/`.
    - Surface terminal sync/storage errors (`LC413` 20k row cap, `QuotaExceededError` in `LocalStorageRepository`) via `Toast` or `AccountMenu` status text instead of swallowing them silently.
    - Enforce the 4–12 card level size rule inside `src/data/content.ts` (if intended as a hard invariant) or document flexible sizing cleanly; remove unused `create-next-app` SVGs in `public/` (`file`, `globe`, `next`, `vercel`, `window`) and placeholder comments in `next.config.ts`.
    - Document/verify production custom SMTP setup (Resend/Postmark in Supabase Auth) as a manual owner step so magic links exceed the built-in hourly limit.
  - **Edge Cases**:
    - `localStorage` full during a quiz review: app warns the user with a toast before leaving the session rather than silently dropping the review.
    - Generated DB types match strict TypeScript checks without requiring a running Docker daemon during `npm run build` / `check` CI job.
