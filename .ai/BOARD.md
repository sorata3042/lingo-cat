# LingoCat Product Backlog & Story Board

Welcome to the prioritized vertical-slice board for **LingoCat**. This board drives development across the team and automated agents (such as `.claude/skills/run-story`).

Story numbers are permanent IDs, assigned when a story is created and never reused or changed (a dropped story is marked dropped, not deleted). Order in this list is priority: `run-story` takes the first unchecked story unless given a number.

---

## 1. Shipped Epics & Foundation

- [x] **Story 01: Home View, Multi-Pair Selection & Level Path**
  - **User Goal**: As a language learner, I want to select any source and target language pair and view my learning roadmap so that I can see my progress across themed levels and know what to study next.
  - **Delivered**:
    - Dual language pickers ("I speak", "I'm learning") with a 1-click swap button.
    - Continuous vertical level path showing progress bars, card count badges, and disabled/coming-soon states for incomplete pairs.
    - Real-time stats bar showing "Due" and "Mastered" card counts.
    - Global "Review All Due" action at the top of the path.
    - Visual homage to CatSpanish: textured blue header band, Nunito typography, and responsive card containers.

- [x] **Story 02: Learn Mode & Sequential Card Introduction**
  - **User Goal**: As a learner starting a new level, I want to step through vocabulary cards with large cat photos, native script, reading aids, and translations so that I can establish initial visual mnemonics.
  - **Delivered**:
    - Focused sequential card carousel with forward/backward navigation (`←`, `→`, and green "Got it" / `Enter`).
    - Cat photo frame straddling the blue header band with zero layout shift.
    - Reading aid display (hiragana furigana for Japanese) with global toggle (`F`).
    - Automatic initialization of card progress in the local repository upon view.
    - Celebration transition screen ("Level N learned!") prompting the user to take the quiz.

- [x] **Story 03: FSRS Spaced Repetition Quiz Engine & Mini-Games**
  - **User Goal**: As an active learner, I want interactive recall quizzes that test me in different directions so that I can commit vocabulary to long-term memory through spaced repetition.
  - **Delivered**:
    - Three mini-game archetypes: **Cat-to-Phrase**, **Reading Recognition** (lookalike kana distractors, strictly zero romaji), and **Phrase-to-Meaning** (2x2 photo grid).
    - `ts-fsrs` scheduling engine mapping correct answers to `Good` and incorrect answers to `Again`.
    - Full-width stacked blue answer buttons with keyboard hotkeys `1`–`4`.
    - Instant color-coded feedback ("Purr-fect!" / "Not quite") with green advance button.
    - Summary screen with "Quiz again" and return-to-home actions.

- [x] **Story 04: Offline-First Repository & Reactive Local Storage**
  - **User Goal**: As a daily commuter, I want my study progress and settings saved locally on my device so that I can practice anytime without internet access.
  - **Delivered**:
    - `LocalStorageRepository` managing `lingocat:progress` (keyed by `${sourceLang}->${targetLang}:${cardId}`) and `lingocat:settings`.
    - `LingoCatStore` external store integrated via React 19 `useSyncExternalStore`.
    - Cross-tab synchronization via `window.addEventListener('storage')`.
    - Zero hydration mismatch: SSR/prerender snapshot reports `hydrated: false`.
    - 60-second background clock tick to keep due cards accurate in real time.

- [x] **Story 05: Supabase Account Sync & Pure Merge Engine**
  - **User Goal**: As a learner with multiple devices, I want my flashcard progress to sync automatically when signed in so that I never lose my study history.
  - **Delivered**:
    - Optional Supabase Auth (Google OAuth & Email Magic Link via PKCE) keeping `/` fully static.
    - Background `SyncEngine` observing local store changes with debounced push (2s).
    - Deterministic three-way merge rule (`src/lib/sync/merge.ts` mirrored by Postgres RPC `merge_progress`): reviewed beats introduced, newer `lastReviewedAt` wins, higher repetitions tie-break.
    - Row-level security (RLS) with security-definer RPCs, 20,000 row user quota, and verification tests.
    - Automatic sync on network reconnect and tab visibility (>15s elapsed).

- [x] **Story 06: Sign-Out Bounded Flush & Epoch-Based Reset**
  - **User Goal**: As a user concerned about privacy, I want to safely reset my data or sign out without leaking data between accounts or losing unsent progress.
  - **Delivered**:
    - Bounded flush on sign-out (waiting up to 4s for in-flight progress to upload).
    - Per-user progress isolation (`lingocat:sync` storing `userId`): signing in to a different account clears foreign local state.
    - Epoch-based reset (`user_state.reset_epoch` counter): eliminates clock-skew race conditions.
    - Offline reset persistence (`resetPending`): guarantees offline resets execute remotely before any pull/push.

---

## 2. Prioritized Upcoming Stories

- [x] **Story 07: Session URL Deep-Linking & Browser History Navigation**
  - **User Goal**: As a learner studying on desktop or mobile, I want session states to sync with the browser URL and history stack so that using the back button returns me to the home path instead of exiting the site. I also want page reloads to preserve my active session so an accidental swipe or refresh never forfeits my quiz progress.
  - **Acceptance Criteria**:
    - URL synchronizes with active session state using shallow routing or History API (`/?view=learn&level=cafe&pair=en-ja` or `/?view=quiz&level=cafe&pair=en-ja`).
    - Pressing the browser Back button while inside a Learn or Quiz session navigates back to the Home view (`view=home`) without exiting the domain or reloading the page.
    - Reloading the page during a Learn or Quiz session restores the active session, level, and current card index rather than kicking the user back to Home.
    - Direct navigation to an invalid level id, unknown session mode, or empty language pair cleanly sanitizes and redirects to Home with an informative toast notice.
    - Active session locks its `pairKey` at instantiation, preventing background storage sync from other tabs from switching the active session language mid-quiz.
  - **Edge Cases**:
    - Deep-linking to a quiz before client hydration completes: store must queue navigation until `hydrated: true` without flashing an error.
    - Rapidly tapping browser Back/Forward in quick succession does not trigger duplicate FSRS review submissions or corrupt the card index pointer.
    - User completes the last quiz question and hits Back: app must route to Home rather than resurrecting the completed quiz session.
  - **Design decisions** (supervisor): keep `/` static (no `useSearchParams`/`router.push`; native `window.history.pushState`/`replaceState` + `popstate`, read `window.location` only after `hydrated: true`). URL forms: `/?view=learn&level=<levelId>&pair=en-ja`, `/?view=quiz&level=<levelId>&pair=en-ja`, `/?view=review&pair=en-ja` (Review All Due); home is `/`. In-session progress lives in `sessionStorage` key `lingocat:session` (per tab, never synced). History: home→session = push; card/question changes, Learn→Quiz and Quiz again = replace (Back never steps through cards); exit = `history.back()` when the entry below is our home entry, else replace with `/`. History entries we create carry `{ lingocatSession: <id> }` so a stale/completed entry (Forward after exit or after finishing) goes Home instead of resurrecting.
  - [x] T1: Level ids on the client + pure session URL codec.
    - **Scope:** `src/types/card.ts`, `src/data/content.ts`, `src/data/content.test.ts`, `src/lib/pair.ts`, `src/lib/pair.test.ts`, new `src/lib/sessionUrl.ts`, new `src/lib/sessionUrl.test.ts`, `CLAUDE.md` (schema snippet only).
    - Add `levelId: string` to `ConceptCard` (set by `buildContent`), `id: string` to `PairLevel` and `UpcomingLevel`. `sessionUrl.ts` exports `SessionRoute` (`{view:'home'} | {view:'learn'|'quiz'; levelId; pair} | {view:'review'; pair}`), `parseSessionUrl(search, concepts): {ok:true; route} | {ok:false; reason}` (rejects unknown view, missing/unknown level, malformed/unknown/same-language pair, pair or level with no cards; empty search or `view=home` → home), `sessionUrl(route): string`, `formatPairParam`/`parsePairParam` (`en-ja` ⇄ `LanguagePair`).
    - **Done when:** unit tests cover every accept/reject branch and round-trip `parseSessionUrl(sessionUrl(r))`; `npx tsc --noEmit` and `npm test` pass.
  - [x] T2: Restorable Learn & Quiz sessions + pure persisted-session module.
    - **Scope:** `src/components/LearnSession.tsx`, `src/components/QuizSession.tsx`, new `src/lib/sessionState.ts`, new `src/lib/sessionState.test.ts`.
    - `sessionState.ts` exports `SESSION_STORAGE_KEY = 'lingocat:session'`, `LearnProgressState {index; finished}`, `QuizResult` (moved from QuizSession's `CardResult`), `QuizProgressState {queue; index; selected; results}`, `PersistedSession {id; url; pairKey; kind:'learn'|'quiz'; status:'active'|'done'; learn?; quiz?}`, `loadPersistedSession(storage, validCardIds)` (shape-validates, drops unknown card ids/out-of-range indices → `null`), `savePersistedSession`, `clearPersistedSession` (all try/catch, `storage` injectable / nullable). Both components take `initialState?` and `onStateChange?(state)`; QuizSession calls it synchronously from `choose`/`advance` (same handler that grades) so a reload can never re-grade an answered question; first-try total derived from non-retry questions.
    - **Done when:** tests cover load/save round trip and every rejection; components restore index/selected/results from `initialState`; tsc + tests pass.
  - [x] T3: URL/history wiring, hydration-safe restore and sanitize toast.
    - **Scope:** `src/components/LingoCatApp.tsx`, new `src/components/Toast.tsx`, new `src/hooks/useSessionHistory.ts` (optional helper).
    - After `hydrated`, read the URL: valid session URL → restore from `lingocat:session` when its `id` matches `history.state.lingocatSession` and `url` matches (status `done` → replace `/`); stale `lingocatSession` id without stored state → replace `/`; no id (fresh deep link) → start a new session. Invalid URL → replace `/` + toast (`role="status"`, auto-dismiss). `popstate` re-runs the same resolution. Sessions build their syllabus/reading label from the session's own pair, never from settings. Starting from Home pushes; Learn→Quiz and Quiz again replace; quiz reaching its summary marks the stored session `done`; exit clears it.
    - **Done when:** reload mid-Learn/Quiz restores the same card/question; Back from any session lands on Home without a page reload; bad deep links go Home with a toast; Back→Forward after finishing a quiz shows Home; `npm run build` still reports `/` as static.

- [ ] **Story 08: Quiz Hint System ("Cat Paw") & FSRS "Hard" Grade Integration**
  - **User Goal**: As a learner struggling to recall a phrase during a quiz, I want to use a "Cat Paw" hint to eliminate distractors or peek at a reading aid so that I can challenge myself without failing the card completely. The system will adjust my SRS schedule to `Hard` so I review it sooner without treating the attempt as a total lapse.
  - **Acceptance Criteria**:
    - A visible "Cat Paw" hint button (icon + `H` hotkey) appears in the session shell during Cat-to-Phrase and Reading Recognition quiz games.
    - Activating the hint disables two incorrect distractor buttons in 4-choice questions, leaving one distractor and the correct answer.
    - For Reading Recognition questions, the hint reveals the initial kana/character of the reading aid rather than disabling buttons.
    - For Phrase-to-Meaning questions, the hint dims two incorrect cat image tiles in the 2×2 grid.
    - Answering correctly after using a hint invokes `gradeAnswer(correct: true, usedHint: true)`, which grades the card as FSRS `Rating.Hard` instead of `Good`.
    - Answering incorrectly after using a hint still grades the card as FSRS `Rating.Again` (recording a standard lapse).
    - Post-answer feedback displays a distinct "Claw-sisted! (Marked as Hard)" tag alongside the calculated next review interval.
  - **Edge Cases**:
    - Calling the hint repeatedly in the same turn is a no-op and cannot be pressed twice.
    - Using a hint on a brand new card (repetition 0) calculates a valid FSRS Hard interval (typically 1–2 days) without NaN or negative values.
    - Screen readers announce the hint reduction ("Two incorrect options eliminated") without disrupting keyboard focus on active answer choices.

- [ ] **Story 09: Complete 5-Language Matrix (Korean Launch & ES/VI Expansion)**
  - **User Goal**: As a multi-language learner, I want complete vocabulary sets for Korean, Spanish, and Vietnamese across all levels so that I can study any pairwise combination of the 5 supported languages. I want authentic conversational phrases with native scripts and reading aids without encountering "Coming soon" placeholders.
  - **Acceptance Criteria**:
    - Korean (`ko`) translation files added for `content/translations/ko/greetings.json`, `cafe.json`, and `travel.json` using natural conversational Hangul.
    - Strict Zero-Romaji policy strictly upheld across all Korean content (Hangul only; no romanized transcriptions anywhere in schema or UI).
    - Reading distractors added for Korean where pronunciation or batchim nuances apply, or appropriate lookalike Hangul syllable distractors.
    - Complete Spanish (`es`) and Vietnamese (`vi`) translations for `cafe.json` and `travel.json` with idiomatic phrases and realistic distractors.
    - All 20 bidirectional pairwise permutations (`5 * 4 = 20`) have playable cards across Greetings, Cafe, and Travel.
    - `npm run build` succeeds with zero `ContentError` validations.
  - **Edge Cases**:
    - Vietnamese diacritics and tones render clearly across all viewport sizes without vertical glyph clipping in button labels.
    - Korean phrases maintain a consistent politeness register (`해요체` / informal polite) across all levels to avoid jarring tone shifts.
    - Swapping source and target (`ko->ja` to `ja->ko`) correctly resolves readings and translations in reverse without missing keys.

- [ ] **Story 10: Local Cat Image Asset Pipeline & Zero-Network Bundling**
  - **User Goal**: As an offline learner, I want all cat photo flashcards bundled locally within the application so that the app loads instantly and works reliably without an active internet connection. I never want to see broken image placeholders or suffer network latency while reviewing cards.
  - **Acceptance Criteria**:
    - All 24+ curated cat photos from `content/levels/*.json` are downloaded, optimized (WebP or high-efficiency JPEG, max 120KB each), and committed to `public/cats/<conceptId>.jpg`.
    - `CatImage` component prioritizes local `/cats/<conceptId>.jpg` assets with responsive `next/image` attributes and zero layout shift.
    - Remote TheCatAPI URL fallback remains active strictly as secondary resilience if a local file fails to load.
    - Build script (`npm run build`) verifies that every concept card in `content/` has an accompanying verified image file in `public/cats/`.
    - Total bundle footprint for local images is optimized under 4MB.
  - **Edge Cases**:
    - Disconnecting Wi-Fi / enabling airplane mode allows complete offline study through all levels with 100% photo fidelity.
    - High-DPI (Retina) mobile screens render crisp cat photos without blurriness or distortion.
    - Missing local image falls back silently to TheCatAPI lookup, and if offline, renders the styled SVG cat placeholder without breaking card layout.

- [ ] **Story 11: Cat Vocabulary Gallery & Card Detail Inspector**
  - **User Goal**: As an inquisitive learner, I want to browse an interactive vocabulary gallery for each level so that I can study all cat flashcards at my own pace outside of quizzes. I also want to inspect detailed FSRS memory statistics for each individual card to see how well I know it.
  - **Acceptance Criteria**:
    - A "Vocabulary (n)" button or icon is added to each level header on the Home view path.
    - Clicking opens a responsive modal or slide-over sheet displaying all cards in that level for the active language pair.
    - Each card preview shows the square cat photo, target phrase, reading aid (if enabled), and native translation.
    - Clicking a card reveals the inspector detail: full-size photo, mnemonic curator note, mastery stage badge (`New`, `Learning`, `Review`, `Mastered`), repetitions count, lapses count, ease factor, and next due date.
    - Includes a "Practice Card" micro-action that launches a 1-card instant recall test without altering the global level queue.
    - Respects the global reading aid toggle (`F`), with an inline toggle to preview readings individually.
  - **Edge Cases**:
    - Inspecting an unlearned card displays friendly "Not yet introduced" copy with estimated starting intervals instead of raw uninitialized data.
    - Long translations or multi-line phrases wrap cleanly without overflowing modal boundaries on narrow mobile screens (375px width).
    - Rapidly closing and opening the inspector does not leak event listeners or create duplicate DOM portals.

- [ ] **Story 12: "Tough Cats" Targeted Leech & Lapses Drill**
  - **User Goal**: As a dedicated student, I want a specialized "Tough Cats" practice mode that gathers my most frequently forgotten cards so that I can specifically conquer difficult vocabulary. I want to drill these weak items on demand without disrupting my scheduled FSRS spaced repetition dates.
  - **Acceptance Criteria**:
    - A "Tough Cats" filter badge appears on the Home view stats bar when the active pair has cards with `lapses >= 2` or `difficulty > 7.0`.
    - Clicking "Tough Cats" launches a targeted quiz session composed exclusively of these identified leech cards.
    - A dedicated "Cram Mode" badge is displayed in the session header to indicate this drill is extra practice.
    - Completing a Tough Cats drill updates card stability and advances FSRS state, or provides an option for zero-penalty cramming.
    - If a user has zero tough cards, the button displays a celebratory "No tough cats! (All calm)" state with the action disabled.
  - **Edge Cases**:
    - Fewer than 4 tough cards available: the quiz generator automatically borrows random mastered cards as distractors to keep 4-option questions valid.
    - User has accumulated over 20 lapsed cards: the session caps at a manageable batch size (max 10 cards) to prevent cognitive overload.
    - Answering a tough card correctly consecutive times reduces its leech status and eventually graduates it out of the Tough Cats list.

- [ ] **Story 13: Installable Progressive Web App (PWA) & Offline Shell**
  - **User Goal**: As a daily mobile learner, I want to install LingoCat to my phone's home screen as a standalone app with its own icon and splash screen. I want to launch it with one tap and practice seamlessly with instant cold-boot loading even when disconnected.
  - **Acceptance Criteria**:
    - Web App Manifest (`manifest.webmanifest`) configured with `display: "standalone"`, theme color (`#2563eb`), background color (`#f8fafc`), app name "LingoCat", and maskable/rounded cat icons (192px, 512px).
    - Service worker or static cache configuration caching Next.js client bundles, fonts (Nunito), CSS, and local cat images.
    - Standalone mobile mode hides Safari/Chrome browser URL bars and honors safe-area insets (`env(safe-area-inset-top)` / `bottom`).
    - Subtle in-app "Install App" pill appears for mobile browsers supporting the `beforeinstallprompt` event.
    - Offline fallback banner or indicators only appear when cloud sync fails, keeping the core learning experience quiet and distraction-free.
  - **Edge Cases**:
    - Background application updates: service worker updates quietly in the background without interrupting an active quiz session.
    - iOS Safari does not support `beforeinstallprompt`: provide a simple 2-step visual helper ("Tap Share, then Add to Home Screen") when tapped on iOS.
    - Supabase Auth callback redirects work properly when returning to the standalone PWA window.

- [ ] **Story 14: Session Completion Celebrations, Haptics & Delightful Polish**
  - **User Goal**: As a learner finishing a study session, I want delightful visual micro-celebrations and tactile haptic feedback so that every completed level and review milestone feels rewarding. I want clear session summaries showing what I achieved so I feel motivated to return tomorrow.
  - **Acceptance Criteria**:
    - Completing a level or clearing all due reviews triggers a lightweight cat-themed visual celebration (paw-print bursts or confetti using CSS particles).
    - Subtle haptic feedback (`navigator.vibrate(10)` or short pattern) fires on correct answers and milestone completion on supported mobile devices.
    - Summary screen presents clear session metrics: cards reviewed, accuracy rate, cards newly graduated to "Mastered", and streak/repetition highlights.
    - Audio toggle in user settings offers gentle, tasteful sound effects (purr on correct, soft bell on completion) while defaulting to silent mode.
    - Full respect for user accessibility preferences: `prefers-reduced-motion` suppresses confetti in favor of a calm congratulatory badge.
  - **Edge Cases**:
    - Mobile devices without vibration motor or iOS Safari (where `navigator.vibrate` is unsupported) fail silently without throwing console errors.
    - Fast-advancing through the summary screen cleanly unmounts any active canvas or particle timers without memory leaks.

- [x] **Story 15: Dev Environment (Local Supabase, Guest-Only `dev` Preview & CI Gate)**
  - **User Goal**: As the developer shipping LingoCat, I want an isolated dev environment so that I can test sign-in, sync, resets and migrations without touching real production accounts, and preview the `dev` branch at a stable URL before it reaches `main`. Today local `npm run dev`, `npm run db:verify` and every Preview deploy all use the production Supabase project, and nothing checks code before it ships to Production.
  - **Acceptance Criteria**:
    - `npm run db:start` runs a local Supabase stack (Docker) with every `supabase/migrations/` file applied in order; `npm run db:reset` re-applies them; `npm run db:stop` stops it.
    - `npm run db:env` writes `.env.development.local` with the local `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `POSTGRES_URL_NON_POOLING`, so `npm run dev` signs in and syncs against the local database only. Local magic-link emails are read in the local Mailpit inbox at `http://127.0.0.1:54324` (the developer or a testing subagent opens the link from there).
    - `npm run db:verify` passes against local Postgres (no TLS for `127.0.0.1`/`localhost`); new `npm run db:verify:prod` reads `.env.prod.local` and still verifies prod over TLS with `supabase/prod-ca-2021.crt`.
    - Every new npm script works unchanged on Windows (npm runs scripts in `cmd.exe` there) as well as macOS/Linux: env files load through Node (`node --env-file=.env.prod.local`, as `db:verify` already uses `--env-file-if-exists`) or inside the `.mts` script, never through `VAR=value cmd`, `source`, `export` or other POSIX-only syntax.
    - A long-lived `dev` branch deploys as a Vercel Preview at the stable alias `lingo-cat-git-dev-sorata3042.vercel.app` and is guest-only: no Supabase env vars in the Preview target, no Sign in button, no Supabase origin in the CSP `connect-src`.
    - Production `lingo-cat.vercel.app` keeps sign-in and sync unchanged.
    - `.github/workflows/ci.yml` runs on pull requests and on pushes to `main`/`dev`: a `check` job (Node 26: `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run format:check`) and a `db` job (local Supabase via the devDependency CLI, `npx supabase start`, then `npm run db:verify`).
    - README, CLAUDE.md and `.ai/ARCHITECTURE.md` describe the local stack, the feature → `dev` → `main` release flow and the migration flow (local `db:reset` + `db:verify` → merge → apply to prod → `db:verify:prod`).
  - **Edge Cases**:
    - Pulling env by habit (`vercel env pull .env.development.local`) would point local dev at prod again: docs and CLAUDE.md pull prod values only into `.env.prod.local` (not loaded by Next.js; `.env*` is already git- and vercel-ignored).
    - Docker not running: `db:start` fails with the CLI's own message; `npm run dev` without `.env.development.local` stays guest-only as today.
    - Google OAuth is not configured on the local stack: the Google button reports the provider error locally; magic link is the local sign-in path.
    - Previews built before the change (e.g. `feature/account-sync`) still have prod values inlined; they stay behind Vercel Authentication or get deleted.
    - Local Postgres major version matches prod (`[db] major_version` in `supabase/config.toml`) so migrations behave the same in both.
  - **Design decisions** (planning, 2026-11-25): Vercel Hobby has no custom environments (`accountLimit.total: 0`), so "dev" = Preview on the `dev` branch. Local Supabase via the `supabase` npm devDependency + `supabase init` (`config.toml`: `site_url` and `additional_redirect_urls` = `http://localhost:3000`, Google disabled). Sign-in already redirects to `window.location.origin + pathname` (`src/lib/sync/account.ts`), so no app code changes are needed. `db:env` uses `supabase status -o env --override-name …` (fallback: a `node:`-only `scripts/local-env.mts`). `scripts/verify-sync-db.mts` keeps the verified-CA TLS path for every non-local host. The CI `db` job runs `supabase start -x` without studio/storage/realtime/edge-runtime/logflare/vector/supavisor/postgres-meta/mailpit, keeping Auth so `auth.users`/`auth.uid()` exist. The Supabase env vars are owned by the Marketplace store, so Preview is dropped by editing the store's connected environments (keep Production + Development; Development only feeds `db:verify:prod`), not with `vercel env rm`.
  - **Manual steps (owner, not subagents)**: (1) Vercel → Storage → Supabase store → project `lingo-cat`: connect Production + Development only, then confirm the `NEXT_PUBLIC_SUPABASE_*` targets. (2) Create and push the `dev` branch from `origin/main`. (3) Prod Supabase → Authentication → URL Configuration: remove `http://localhost:3000/**`. (4) Optional: GitHub branch protection on `main`/`dev` requiring both CI jobs; a `lingo-cat-dev.vercel.app` domain assigned to branch `dev`.
  - **Owner-verified criteria** (need manual step 1/2 first; code reviewers don't fail the story on them): the guest-only `dev` Preview at the stable alias, and Production keeping sign-in/sync. Code-side, both hold automatically: `next.config.ts` adds the Supabase origin to `connect-src` only when `NEXT_PUBLIC_SUPABASE_URL` is set, and `AccountStore` shows no account UI without the env vars.
  - **Fixed names** (shared by all tasks): npm scripts `db:start`, `db:stop`, `db:reset`, `db:env`, `db:verify`, `db:verify:prod`; env files `.env.development.local` (local stack, written by `db:env`), `.env.prod.local` (prod values, from `vercel env pull .env.prod.local`; read only by `db:verify:prod`), `.env.local` (`THECATAPI_KEY` only). Mailpit `http://127.0.0.1:54324`, local API `http://127.0.0.1:54321`, local Postgres `postgresql://postgres:postgres@127.0.0.1:54322/postgres`.
  - [x] T1: Local Supabase stack, npm scripts and local-aware `db:verify`.
    - **Scope:** `package.json`, `package-lock.json`, new `supabase/config.toml` (+ whatever `supabase init` adds, e.g. `supabase/.gitignore`), new `scripts/local-env.mts`, new `scripts/localEnv.ts` + `scripts/localEnv.test.ts` (pure helpers), `scripts/verify-sync-db.mts`.
    - Add the `supabase` CLI as a pinned devDependency; `supabase init` (non-interactive), `config.toml`: `[db] major_version = 17` (prod is 17.12), `[auth] site_url = "http://localhost:3000"`, `additional_redirect_urls = ["http://localhost:3000", "http://localhost:3000/**"]`, Google off. Scripts: `db:start` = `supabase start`, `db:stop` = `supabase stop`, `db:reset` = `supabase db reset`, `db:env` = `node scripts/local-env.mts` (reads `supabase status -o json` via `node:child_process`, maps the real key names of the pinned CLI to the 3 vars, writes `.env.development.local` only on success: a failed status leaves any existing file untouched), `db:verify:prod` = `node --env-file=.env.prod.local scripts/verify-sync-db.mts`. `verify-sync-db.mts`: no TLS for `127.0.0.1`/`localhost`/`::1`, verified-CA TLS for every other host (pure `isLocalHost(url)` in `scripts/localEnv.ts`, tested); missing-env message points at `npm run db:env` (local) and `.env.prod.local` (prod).
    - **Done when:** `npm run db:start` applies both migrations, `npm run db:env` writes the 3 vars, `npm run db:verify` passes against local Postgres without TLS, `npm run db:reset` re-applies cleanly, `npm run db:verify:prod` still passes over TLS (run once); unit tests for `isLocalHost` / env mapping pass; no POSIX-only syntax in scripts.
  - [x] T2: CI workflow.
    - **Scope:** new `.github/workflows/ci.yml`.
    - Triggers: `pull_request`, `push` to `main`/`dev`. Job `check` (Node 26, `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run format:check`). Job `db`: `npm ci`, then `npx supabase start -x <exact service names from this CLI's --help>` (the devDependency CLI, so one pinned version) keeping Postgres + Auth, then `npm run db:verify` with `POSTGRES_URL_NON_POOLING` set in the job env. Formatted by Prettier (4-space YAML).
    - **Done when:** `npx prettier --check .github/workflows/ci.yml` passes; the exact `supabase start -x …` command from the workflow starts locally and `db:verify` passes against it.
  - [x] T3: Docs for the local stack and release/migration flow.
    - **Scope:** `README.md`, `CLAUDE.md`, `.ai/ARCHITECTURE.md`.
    - Commands table/sections for the new scripts; local sign-in via Mailpit magic link (Google not configured locally); env file roles (prod values only in `.env.prod.local`, never `vercel env pull .env.development.local`); feature → `dev` → `main` release flow with the guest-only `dev` Preview; migration flow (local `db:reset` + `db:verify` → merge → apply to prod → `db:verify:prod`); CI jobs; Supabase setup section updated (Preview has no Supabase env vars; Development keeps them only for `db:verify:prod`; prod redirect URLs no longer include localhost). ARCHITECTURE.md: folder map (`.github/`, `supabase/config.toml`, scripts), infrastructure section, refresh the stale agent-workflow note (Stories 01–07 shipped).
    - **Done when:** every command and file name in the docs matches the Fixed names above and T1/T2; `npm run format:check` passes.
