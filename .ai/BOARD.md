# LingoCat Product Backlog & Story Board

Welcome to the story board for **LingoCat**. This board drives development across the team and automated agents (such as `.claude/skills/run-story`).

Story numbers are permanent IDs, assigned when a story is created and never reused or changed (a dropped story is marked dropped, not deleted). Stories stay in sequential ID order, and list order does **not** set priority: each upcoming story carries an explicit `Priority` (`P0` highest through `P3`; within a tier, an explicit `(#n)` rank breaks ties first, then lowest Story ID), which `run-story` reads when no story number is given.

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

---

## 2. Upcoming Stories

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

- [ ] **Story 10: Local Cat Image Asset Pipeline & Zero-Network Bundling**
  - **Priority**: P0 (#2)
  - **User Goal**: As an offline learner, I want all cat photo flashcards bundled locally within the application so that the app loads instantly and works reliably without an active internet connection. I never want to see broken image placeholders or suffer network latency while reviewing cards.
  - **Acceptance Criteria**:
    - Extend `scripts/catapi.mts` with a `download` subcommand (`npm run catapi -- download`) that fetches each concept's curated `photo.id` from TheCatAPI, optimizes/resizes it to a lightweight square/web-friendly JPEG/WebP (target <= 120KB each), and writes it to `public/cats/<conceptId>.jpg`.
    - All 24+ curated cat photos from `content/levels/*.json` are committed under `public/cats/` with total image weight kept under 4MB.
    - `CatImage` (`src/components/CatImage.tsx`) serves local `/cats/*` files directly without `/_next/image` runtime optimization dependency (using `images: { unoptimized: true }` in `next.config.ts` or `unoptimized` for local `/cats/` assets) so offline browsers and Story 13's PWA cache hit `/cats/<id>.jpg` directly.
    - Build/content validation (`src/data/content.ts` or `cards.test.ts`) verifies that every concept in `content/levels/*.json` has its corresponding image file under `public/cats/`, while preserving the `CatImageFallbackContext` fallback chain for resilience.
  - **Edge Cases**:
    - Disconnecting Wi-Fi / enabling airplane mode allows complete offline study through all levels with 100% photo fidelity and zero console errors.
    - High-DPI mobile screens render crisp cat photos with zero layout shift (`aspect-square` / `aspect-[4/3]` containers unchanged).
    - Missing or corrupt local image file still falls back cleanly to the cached TheCatAPI CDN URL, then to the styled SVG cat placeholder.

- [ ] **Story 11: Cat Vocabulary Gallery & Card Detail Inspector**
  - **Priority**: P2
  - **User Goal**: As an inquisitive learner, I want to browse an interactive vocabulary gallery for each level so that I can study all cat flashcards at my own pace outside of quizzes. I also want to inspect detailed FSRS memory statistics for each individual card to see how well I know it.
  - **Acceptance Criteria**:
    - A `"Vocabulary"` action button (with card count) is added to each level card in `LevelPath` (`src/components/LevelPath.tsx`).
    - Clicking opens a responsive modal or slide-over sheet listing all cards in that level for the active language pair (`CatImage`, target phrase, reading aid when enabled, translation, and mastery stage pill).
    - Clicking any card opens a detail view showing the full-size photo, target/source phrases, FSRS stage (`New`, `Learning`, `Review`, `Mastered`), repetitions, lapses, difficulty (`easeFactor`), and formatted next due date (`formatInterval`).
    - Includes a self-contained inline `"Practice this card"` quick-check inside the inspector (ungraded, leaving `window.location` and `lingocat:session` history untouched so it does not conflict with Story 07 routing).
    - Respects the global reading aid toggle (`F`), with an inline reading toggle inside the inspector; `photo.note` remains curator-only per `CLAUDE.md` unless a separate learner-facing `mnemonic` field is explicitly introduced.
  - **Edge Cases**:
    - Inspecting an unlearned card (no `UserPairProgress` entry) shows friendly `"Not yet introduced"` copy instead of raw `0` / `NaN` scheduler fields.
    - Long translations or CJK/Vietnamese scripts wrap cleanly without overflowing modal boundaries on 375px mobile viewports.
    - Pressing `Escape` or tapping outside closes the inspector cleanly, removes listeners, and restores keyboard focus to the triggering element.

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

- [x] **Story 16: Dark Mode ("Night Cat" Theme) & No-FOUC Preference**
  - **Priority**: P0 (#1)
  - **User Goal**: As a learner studying in low light or at night, I want a calm dark mode option (System, Light, or Dark) that keeps LingoCat's blue band and playful card feel without harsh white glare. I want my preference saved on this device and applied before first paint so reloading never flashes a bright screen.
  - **Acceptance Criteria**:
    - Extend `AppSettings` (`src/lib/storage.ts`) with `theme: 'system' | 'light' | 'dark'` (default `'system'`), validated in `parseSettings`, with a `setTheme` / `cycleTheme` action on `LingoCatStore` (`src/lib/store.ts`).
    - Add an accessible 3-state theme switcher (`System` / `Light` / `Dark` with `Monitor` / `Sun` / `Moon` icons) in the home header or footer that works identically in signed-in and guest-only modes.
    - Configure class-based dark styling in `src/app/globals.css` (`@custom-variant dark (&:where(.dark, .dark *));`) and semantic surface/ink tokens so every view (`AppHeader`, `LanguageSwitcher`, `StatsBar`, `LevelPath`, `LearnSession`, `QuizSession`, `SessionHeader`, `PhraseDisplay`, `ReadingToggle`, `AccountMenu`, `SignInDialog`, `Kbd`, `Toast`) adapts cleanly.
    - Preserve LingoCat's visual identity while meeting WCAG AA contrast in dark mode: deep cobalt blue header band (`dark:bg-blue-800` with `band-texture`), calm charcoal-navy page canvas (avoiding pure `#000000`), elevated slate cards with subtle `ring-white/10`, softened `CatImage` `framed` borders (`dark:bg-slate-700` instead of glowing `bg-white`), and stepped-up link/phrase accents (`dark:text-blue-400`, `dark:text-green-400`, `dark:text-rose-400`).
    - Prevent flash of light theme (FOUC) while keeping `/` static (`cacheComponents: true`): add a tiny inline pre-paint `<script>` in `RootLayout` (`src/app/layout.tsx`, with `suppressHydrationWarning` on `<html>`) that reads `lingocat:settings` + `prefers-color-scheme: dark` to set `.dark`, `colorScheme`, and `<meta name="theme-color">` before hydration.
    - Update live when OS appearance changes (while set to `'system'`) or when another tab changes theme (`storage` event).
  - **Edge Cases**:
    - `localStorage` blocked or `lingocat:settings` corrupted: both the inline pre-paint script and `parseSettings` fall back cleanly to `'system'` with zero render errors.
    - Native OS popups (`<select>` in `LanguageSwitcher`) and modal backdrops (`<dialog>` + `::backdrop` in `SignInDialog`) match `color-scheme: dark` so dropdowns and inputs remain legible.
    - Note for `next.config.ts`: `script-src` already permits `'unsafe-inline'`, so the pre-paint `<script>` requires no CSP weakening or dynamic cookies.
  - **Design decisions**: Keep `/` static (no cookies in `RootLayout`); keep `settings` per-device (`lingocat:settings`, never synced). Pair `themeColor` metadata/meta updates with Story 13 (PWA) when manifest icons/colors are added.
  - **Tasks**:
    - [x] T1: Theme setting, store actions & pure theme logic. **Scope:** `src/lib/theme.ts` (new), `src/lib/theme.test.ts` (new), `src/lib/storage.ts`, `src/lib/storage.test.ts`, `src/lib/store.ts`, `src/lib/store.test.ts` (new). `theme.ts` exports the `ThemeSetting` type + guard, `nextTheme` (cycle), pure `resolveTheme(setting, prefersDark)`, the light/dark `theme-color` hex values, and the self-contained pre-paint script string (same storage key and fallback rules as `parseSettings`, all in `try/catch`). **Done when:** Vitest covers missing/corrupt settings → `'system'`, invalid theme → `'system'`, the `sourceLang === targetLang` branch keeps `theme`, `setTheme`/`cycleTheme` persist through `saveSettings`, and the script (run against fakes) sets `.dark`/`colorScheme`/meta correctly, including with blocked storage.
    - [x] T2: Pre-paint script, semantic tokens & runtime theme applier. **Scope:** `src/app/layout.tsx`, `src/app/globals.css`, `src/components/ThemeSync.tsx` (new). Inline script in `RootLayout` + `suppressHydrationWarning` on `<html>`; `@custom-variant dark`; `--color-ink` becomes a flipping variable plus `canvas`/`surface` tokens; dark `color-scheme` and `::backdrop`; `ThemeSync` (mounted in the layout) applies the resolved theme only once `hydrated`, listens to `prefers-color-scheme` while `'system'`, and owns the `theme-color` meta. **Done when:** `npm run build` still reports `/` static, a stored `'dark'` gives `html.dark` before hydration, and there are no console/hydration errors.
    - [x] T3: Theme switcher & home-view dark styling. **Scope:** `src/components/ThemeSwitcher.tsx` (new), `AppHeader.tsx`, `LanguageSwitcher.tsx`, `StatsBar.tsx`, `LevelPath.tsx`, `AccountMenu.tsx`, `SignInDialog.tsx`, `Toast.tsx`, `LingoCatApp.tsx` (all under `src/components/`), `tests/e2e/home.spec.ts`. `role="radiogroup"` System/Light/Dark (`Monitor`/`Sun`/`Moon`) in the home band next to (not inside) `AccountMenu`. **Done when:** E2E shows a stored Dark gives `html.dark` at `domcontentloaded`, the choice persists across reload, `'system'` follows `emulateMedia({ colorScheme })` live, and the switcher works guest-only.
    - [x] T4: Session-view dark styling. **Scope:** `LearnSession.tsx`, `QuizSession.tsx`, `SessionHeader.tsx`, `PhraseDisplay.tsx`, `ReadingToggle.tsx`, `CatImage.tsx`, `Kbd.tsx` (all under `src/components/`), `tests/e2e/session.spec.ts`. `dark:bg-blue-800` session band, `dark:bg-slate-700` framed photo, stepped-up `dark:text-blue-400`/`green-400`/`rose-400` accents. **Done when:** an E2E smoke test runs Learn → Quiz → summary in dark mode with no console errors, and light mode is unchanged.

- [ ] **Story 17: Bite-Sized Session Batching ("Review 10" Rounds)**
  - **Priority**: P0 (#3)
  - **User Goal**: As a returning learner with a backlog of due cards, I want my review sessions split into manageable rounds instead of one giant queue. That way I can finish a quick 2-minute session without burning out and choose whether to keep going for the next batch.
  - **Acceptance Criteria**:
    - `createSessionView` (`src/components/LingoCatApp.tsx`) caps `view=review` sessions at `10` cards per round (taking the most overdue first, as `getDueCardIds` already sorts) and stores an optional `batchSize` preference or default constant.
    - `QuizSession` summary screen shows remaining due count when more cards are still due (e.g., `"Keep going · Review next 10 (24 remaining)"`) as the primary green action before `"Back to path"`.
    - Optional Home toggle or level split lets learners review `"Next 5 unlearned"` inside larger levels (`> 8` cards) instead of stepping through every card at once.
  - **Edge Cases**:
    - Fewer than 10 cards due: button reads `"Review All Due (N)"` and finishes cleanly with `"All caught up!"` on summary.
    - User starts a second batch right after finishing the first: `sessionUrl` / `useSessionHistory` replaces the completed quiz entry rather than stacking duplicate Back history entries.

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
