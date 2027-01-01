# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# LingoCat (Visual Mnemonic Language Learning App)

## Project Overview
**LingoCat** is a fast, responsive web application inspired by Memrise's *CatSpanish* that pairs humorous cat visuals with spaced-repetition active recall mini-games.

- **Bidirectional Multi-Language Architecture:** Users can select any **Source Language ("I speak")** and **Target Language ("I'm learning")** pair (e.g., `EN → JA`, `VI → JA`, `JA → KO`, `VI → ES`) across **English (`en`)**, **Japanese (`ja`)**, **Spanish (`es`)**, **Korean (`ko`)**, and **Vietnamese (`vi`)**.
- **Strict Rule — Zero Romaji:** Never include romaji anywhere in the schema, UI, or seed data. Only use native scripts and script-specific reading aids (such as Japanese hiragana furigana). Abbreviations that Japanese itself writes in capitals (RPGゲーム, Tシャツ; up to 3 letters) are native writing: keep them in `text`, with a kana reading.
- **Next.js version:** see `AGENTS.md`. This Next.js has breaking changes from older versions, so read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code. `next dev` re-adds that block to `AGENTS.md`; commit it rather than reverting it.

---

## Commands
```bash
npm run dev                  # dev server on http://localhost:3000 (guest-only unless .env.development.local exists)
npm run build                # production build; also validates content/ (ContentError fails the build)
npm run lint                 # ESLint (next core-web-vitals + typescript)
npx tsc --noEmit             # type check
npm test                     # Vitest, once (src/**/*.test.ts and scripts/**/*.test.ts, node environment)
npx vitest run src/lib/quiz.test.ts        # single test file
npx vitest run -t "name of the test"       # tests matching a name
npm run test:e2e             # Playwright E2E (tests/e2e/, desktop + mobile Chromium) against next build + next start on :3100, guest-only; fails if :3100 is busy (PW_REUSE_SERVER=1 reuses it)
npm run format               # Prettier write (format:check to verify)
npm run photos -- curate     # cat photo curation UI on http://localhost:4321 (needs THECATAPI_KEY in .env.local)
npm run photos -- download   # after curating: write public/cats/<id>.jpg (≤ 120KB) + sources.json; [--force] [--only <slug>]
npm run icons                # render the PWA icons (public/icons/, src/app/apple-icon.png) from the photo scripts/pwa-icons/cat.jpg
npm run db:start             # local Supabase stack (Docker must be running); applies supabase/migrations in order
npm run db:stop              # stop the local stack
npm run db:reset             # supabase db reset: wipe the local DB and re-apply supabase/migrations in order
npm run db:env               # write .env.development.local from the running local stack (untouched if it's down)
npm run db:verify            # check sync SQL (merge_progress etc.) against local Postgres in a rolled-back transaction
npm run db:verify:prod       # same against prod (.env.prod.local; verified TLS with supabase/prod-ca-2021.crt)
```
- `photos`, `icons`, `db:env` and `db:verify`/`db:verify:prod` run `.mts` files directly with Node (needs Node ≥ 22.18), so code they import (e.g. `src/data/content.ts`) must use explicit `.ts` import extensions and only `node:` runtime imports, or relative ones that follow the same rules (e.g. `./levelIcons.ts`).
- npm scripts must stay cross-platform (npm runs them in `cmd.exe` on Windows): no `VAR=value cmd`, `source` or `export`; load env files with `node --env-file`/`--env-file-if-exists` or inside the `.mts` script.
- **Local sync work:** `npm run db:start` then `npm run db:env`; `npm run dev` then signs in and syncs against the local stack only (API `http://127.0.0.1:54321`, Postgres `postgresql://postgres:postgres@127.0.0.1:54322/postgres`, major version 17 like prod via `supabase/config.toml`). Sign in by magic link, opened from Mailpit `http://127.0.0.1:54324`; Google isn't configured locally (its button shows the provider error). The `supabase` CLI is a devDependency (npm scripts or `npx supabase`). Without `.env.development.local`, `npm run dev` stays guest-only.
- **Env files:** `.env.development.local` = local stack (written by `db:env` only); `.env.prod.local` = prod values from `vercel env pull .env.prod.local`, read only by `db:verify:prod` (Next.js never loads it); `.env.local` = `THECATAPI_KEY` only. Never `vercel env pull .env.development.local`: it points local dev at prod again.
- **Release flow:** feature branch → PR into `dev` → `dev` deploys as a guest-only Vercel Preview (alias `lingo-cat-git-dev-sorata3042.vercel.app`) → PR `dev` → `main` → Production `lingo-cat.vercel.app` (sign-in + sync). Vercel Hobby has no custom environments, so dev = Preview on the `dev` branch.
- **Commits:** Conventional Commits, `<type>(<area>): <imperative summary>` in ≤ 72 chars, e.g. `fix(inspector): hide the answer while a practice question is open`.
  - `type`: `feat` (user-visible feature), `fix`, `test`, `docs`, `refactor`, `chore` (tooling, harness, config).
  - `area`: the part of the code that changed (`inspector`, `quiz`, `sync`, `images`, `header`, `e2e`, `harness`, `board`, …), never `story` or a Story number.
  - Body: why (what was wrong, or what the learner gets), not a replay of the diff. Footers: `Story: NN` for Story work (so `git log --grep "Story: 11"` finds it) and `Refs: #<pr>` when it belongs to a PR.
  - Keep unrelated changes in separate commits (app code vs harness vs board).
  - Merges: squash-merge feature/Story PRs into `dev` (the PR title, in the same format, becomes the commit); use a regular merge commit for `dev` → `main`.
- **CI** (`.github/workflows/ci.yml`, on PRs and pushes to `main`/`dev`): job `check` (Node 26: `npm ci`, lint, `tsc --noEmit`, `npm test`, `format:check`), job `db` (local Supabase with only Postgres + Auth, then `npm run db:verify`), and job `e2e` (Chromium, then `npm run test:e2e`, split over 6 parallel runners with `--shard`; uploads the Playwright report on failure).
- **Migration flow:** add a timestamped file to `supabase/migrations/` → `npm run db:reset` + `npm run db:verify` locally (CI's `db` job runs the same) → merge → apply to prod (SQL editor or `npx supabase db push --remote=<prod db url>`; plain `db push` targets the local stack) → `npm run db:verify:prod`. `db:verify` refuses non-local URLs and `db:verify:prod` local ones; if `db:verify` refuses a stale prod `.env.development.local`, rerun `npm run db:env`.
- **Vitest on Windows:** if every file fails with "no tests" / "failed to find the runner", the shell started in a lowercase `c:\` folder (VS Code does this). Run `cd "$PWD" && npm test` in Git Bash, which restores the uppercase drive letter.
- `@/` aliases `src/` in both Next and Vitest.

## Runtime Architecture (big picture)
- **Static `/` with Cache Components** (`cacheComponents: true`): `src/app/page.tsx` is a server component that reads `CONCEPTS` (server-only, from `content/`) and the `'use cache'` photo fallbacks (`getCatImageFallbacks` in `src/lib/catImages.ts`), then renders the client `LingoCatApp`. Keep `/` static: no request-time APIs, cookies, nonces or API routes (the one route handler, `/sw.js`, is prerendered at build time).
- **Service worker** (`src/service-worker/sw.js`, served at `/sw.js`, production only): precaches the app shell per build, so it opens offline. Photos live in one cache shared by all builds (`lingocat-photos`): the page asks for those of every opened section (`getOpenedPhotos` in `path.ts`, `offlinePhotos.ts`), and any other photo is stored when first seen. Keep its URL stable, never add `skipWaiting` or a reload (updates wait until all tabs are closed), and keep auth redirects (`?code=…`) and other origins on the network. A new same-origin asset path outside `/_next/static/` and `/cats/*.jpg` isn't cached until you add it there. Playwright blocks service workers (they would bypass `page.route` mocks); only `story-13-offline.spec.ts` turns them on.
- **Client state:** `src/lib/store.ts` (`LingoCatStore`) holds an in-memory snapshot of the `LingoCatRepository` (`LocalStorageRepository` in `storage.ts`), exposed through `useSyncExternalStore` in `useLingoCat`. Its server snapshot is `hydrated: false`, so prerender never touches localStorage or the clock. SRS math (`srs.ts`), pair resolution (`pair.ts`), the path's unlock rules (`path.ts`) and quiz generation (`quiz.ts`) are pure functions the store and components call.
- **Sync wiring:** `src/lib/sync/account.ts` (`AccountStore`, via `useAccount`) owns the Supabase Auth session and creates a `SyncEngine` around the app store only when Supabase is configured. The engine sees the store only through the narrow `SyncTarget` interface: `onLocalChange` (progress entries or a reset) schedules debounced pushes, and `applyRemote` writes merged progress back into the store.
- **Views:** `/` is the only route. `LingoCatApp` (`src/components/LingoCatApp.tsx`) switches between `home`, `learn` and `quiz` views. Sessions are mirrored in the URL (`/?view=learn|quiz&level=<levelId>&pair=en-ja`, `/?view=review|tough&pair=en-ja`, `/?view=testout&level=<levelId>|section=<sectionId>&pair=en-ja`, `/?view=checkpoint&section=<sectionId>&pair=en-ja`) with native `history.pushState`/`replaceState` + `popstate` only (never `useSearchParams`/router push, so `/` stays static), read after hydration (`src/hooks/useSessionHistory.ts`, codec in `src/lib/sessionUrl.ts`). In-session progress lives in `sessionStorage` `lingocat:session` (`src/lib/sessionState.ts`), so a reload resumes the same card. Sessions capture their pair from the URL, never from settings, so a pair change mid-session (e.g. from another tab) can't mix schedules.
- **Architecture map:** `.ai/ARCHITECTURE.md` describes what exists today: folders, data flow, DB tables, built flows and known debt. Update it when the schema, routes or user flows change.

---

## Tech Stack (Zero-DevOps / Fast-Ship)
- **Framework:** Next.js 16 (App Router) with strict **TypeScript**
- **Styling:** Tailwind CSS v4 + `lucide-react` icons for controls and Microsoft Fluent Emoji (MIT, bundled SVGs in `src/assets/`, see `THIRD_PARTY_NOTICES.md`) for level, checkpoint and lock art (clean, playful, mobile-first card UI). **Blue** is the accent color (`blue-*` utilities); the header shows the "LingoCat" text title only (no logo badge).
  - **CatSpanish homage:** a textured blue band (`blue-600`) at the top of every screen (in Learn and quizzes the photo frame straddles its bottom edge; on Home it is a compact bar), stacked full-width blue answer buttons, green for the Enter/advance button ("Got it", "Take the Quiz", "Quiz again") and correct answers, a thin yellow-on-blue progress bar fixed at the bottom of sessions, and the Nunito font.
  - **Touch sizes:** on touch screens every control is at least 44×44px and inputs/selects use 16px text (iOS zooms into smaller ones). Grow them with `pointer-coarse:` variants so mouse layouts stay compact. `tests/e2e/responsive.spec.ts` checks this, plus overflow, for each view at 360×800, 768×1024, 1280×800 and 1920×1080; add new views and dialogs to its walk.
  - **Safe areas:** the page runs under notches and home indicators (`viewport-fit=cover`). Anything fixed, full-bleed or full-height must use the `--safe-*` variables and utilities in `globals.css` (`px-safe`, `band-bleed-margin`, `band-bleed-left`).
- **Formatting:** Prettier (`.prettierrc.json`): **4-space indents**, single quotes, semicolons, trailing commas, 120-char lines. Run `npm run format` / `npm run format:check`.
- **Spaced Repetition (SRS):** `ts-fsrs` persisted in `localStorage` via a clean repository abstraction (`src/lib/storage.ts`), keyed per language pair (`${sourceLang}->${targetLang}:${cardId}`).
  - Unversioned storage keys: `lingocat:progress`, `lingocat:settings` (`showReading`, `soundEffects`, `sourceLang`, `targetLang`, `theme`), `lingocat:sync` (sync bookkeeping: `userId`, `resetEpoch`, `resetPending`). No legacy migrations and no automatic clearing of other keys.
- **Account Sync (optional):** Supabase (Auth + Postgres with RLS), provisioned via the Vercel Marketplace; env `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (none set → guest-only, no account UI). Sign-in with Google or email magic link (PKCE, client-side only: no API routes or server cookies, so `/` stays static). localStorage stays the source the UI reads; `src/lib/sync/syncEngine.ts` pulls/merges/pushes in the background. Progress syncs; settings stay per device.
  - Merge rule (`src/lib/sync/merge.ts`, mirrored by SQL `merge_progress` — keep them identical): reviewed twice or more (`repetitions >= 2`) beats reviewed once, which beats introduced-only, whatever the dates; then newer `lastReviewedAt`, then more `repetitions`. Cases live in `src/lib/sync/mergeRuleCases.ts`, run by `merge.test.ts` and against SQL by `npm run db:verify`.
  - Resets use a counter, never clocks: `user_state.reset_epoch` increments on reset; a device whose last-synced epoch is older drops its local copy, and `merge_progress(entries, expected_epoch)` rejects stale pushes (SQLSTATE `LC409` → `StaleEpochError`). A reset made while signed in is persisted (`resetPending`) and sent before any other sync step.
  - Local progress belongs to the account in `lingocat:sync` `userId`: signing in to a different account replaces local progress and never uploads it; a never-synced device adopts its guest progress into the first account. Sign-out tries `flushNow` (bounded wait) first. Failures retry with exponential backoff.
  - Schema lives in `supabase/migrations/` (timestamped files, applied in order); update the hand-written `Database` type in `src/lib/sync/supabaseClient.ts` with any schema change, and follow the migration flow under Commands (`db:reset` + `db:verify` locally, `db:verify:prod` after applying to prod).
  - Clients may only `select` their own rows; every write goes through `merge_progress`/`reset_progress` (`security definer`, `search_path = ''`, every statement pinned to `auth.uid()`, max 20000 progress rows per user → SQLSTATE `LC413`). Never add insert/update/delete policies or grants.
  - Vercel env vars: Production gets only the `NEXT_PUBLIC_SUPABASE_*` vars and Preview gets none. Never keep the service-role/secret key, JWT secret or any `POSTGRES_*` in Production/Preview. Supabase Auth redirect URLs are exact origins only, no `*.vercel.app` wildcards. Before touching env vars or the Marketplace store connection, read "Vercel env vars" in `.ai/ARCHITECTURE.md` (a reconnect re-adds every secret).
  - Security headers (CSP etc.) live in `next.config.ts`; add any new browser-side origin to its CSP.
- **Audio:** No spoken audio, recordings or audio quizzes (focus strictly on visual mnemonics and reading/meaning recognition). The only sound is opt-in UI feedback: soft chimes/purr synthesized with Web Audio (`src/lib/soundEffects.ts`, off by default, `soundEffects` setting, switch in the Home footer, no audio files), played only from answer/advance handlers (`useSessionFeedback`). No vibration.
- **Images:** Committed, pre-sized JPEGs in `/public/cats/<id>.jpg` (≤ 120KB each, ≤ 50KB on average) mapped via `imageUrl`, made from each concept's hand-picked `photo` (stored with its English entry in `content/levels/<level-id>.json`) by `npm run photos -- download`, which also writes `public/cats/sources.json` (concept id → photo id). Served as static files with `images: { unoptimized: true }` (no Vercel Image Optimization) and `/cats/*` `Cache-Control: public, max-age=604800, stale-while-revalidate=2592000`. Missing or broken files fall back to the photo straight from `cdn2.thecatapi.com` (unoptimized), then a placeholder. Photos come from [TheCatAPI](https://thecatapi.com) (`{ source: 'thecatapi', id }`, resolved via `GET /v1/images/{id}` in `src/lib/catImages.ts`) or [Unsplash](https://unsplash.com) (`{ source: 'unsplash', id, by }`, no fallback). Unsplash photos are downloaded by hand from its website and dropped into the curate UI, which writes the JPEG at once: never use its API (its guidelines forbid keeping our own copies), scrape it or use Unsplash+ photos. The app never searches it: photos are picked offline with `npm run photos -- curate` (`scripts/photos.mts`; local browser UI that writes picks straight into the level files; key `THECATAPI_KEY` in `.env.local`). `src/data/cards.test.ts` fails on a missing JPEG, a file over 120KB, an average over 50KB, orphan files in `public/cats/`, or a `sources.json` mismatch with `photo.id`. Every new concept needs a `photo`; after pinning a TheCatAPI one, run `npm run photos -- download`.
- **Deployment Target:** Vercel. The only external backend is the optional Supabase project for account sync; the app must keep working fully without it.

---

## Core Data Schema (`src/types/card.ts`)
The types live in `src/types/card.ts`; read them there. What must stay true:
- **Concept-centric:** one `ConceptCard` per idea, with `translations` keyed by `LanguageCode`, so adding a language unlocks every pair without duplicating cards.
- `LocalizedPhrase.readingText` is a native-script reading aid only (hiragana for Japanese), never romaji; `readingDistractors` are its look-alike quiz options. `segments` splits a phrase so each kanji's reading shows above it (`PhraseText.tsx`).
- Progress (`UserPairProgress`) is per pair and card. Its `fsrs` field is the source of truth for scheduling; the other scheduling fields are derived from it, and `easeFactor` holds FSRS difficulty.

Pair-specific views are resolved in `src/lib/pair.ts`: `PairCard` bundles a concept's id, level, image, and source/target phrases for the active pair.

---

## Core Features & User Flow

### 1. Language Bar & Skill Tree (`LingoCatApp.tsx` home view: `AppHeader`, `LanguageSwitcher`, `StatsBar`, `SectionSelector`, `LevelPath`, `NodePopover`)
- **Language Pair Switcher:** a button in the compact top band shows the pair as native names (`English → 日本語`, never flags) and opens a panel with two dropdowns (`I speak` → `I'm learning`) and **Swap**. Options show each language's **native name only** (English, 日本語, Español, 한국어, Tiếng Việt); target options with no cards for the current source get a `(soon)` suffix. Picking the same language on both sides swaps the pair.
- **Dynamic Pair Filtering:** Filter levels/cards cleanly to concepts that have translations available for both `sourceLang` and `targetLang`. Levels with no cards for the pair appear dimmed at the end of their section, before its checkpoint, with a `"Coming soon"` badge; a pair with no cards at all shows an empty state with the badge and suggested target languages.
- **Stats Bar:** due and mastered counts in the top band (scoped to the active language pair). No daily streak.
- **Global Reading / Furigana Toggle (`F` shortcut):** Switch to show/hide `readingText` across the app. It sits in the Home footer. Labeled "Furigana" for Japanese; hidden when the target language has no reading aids.
- **Units and sections:** the UI calls a level a **unit** ("Unit 2"; code, content and URLs keep `level`). A unit covers one subject (fruit with fruit). Numbers run on across sections, and a section holds any number of units. Home shows **one section at a time**: its sticky header ("Beginner 1", "Units 1–3 · Japanese ≈ JLPT N5"; the exam label belongs to the learned language and is approximate, always with "≈") is a selector listing every section with its progress or a lock. Locked sections can be opened to test out of their units. It opens on the last section with progress.
- **Review buttons** sit under the section selector, each hidden at 0: **"Review All Due (N)"** (or **"Review next 10 (N due)"** when more than 10 are due) and **"Tough Cats (N)"**.
- **Skill tree:** round Fluent Emoji icons in rows of 1 and 2, with a progress ring (learned) and a badge (mastered count, or a trophy when all are). No connecting lines and no "Next" tag. Locked units are fully grey, lock included. Tapping an icon opens a popover under it: "6/8 learned · 2 mastered · 3 due", a green **"Learn (n)"**, or **"Quiz"** once every card is learned, and **"Vocabulary"**. For units over 8 cards, Learn takes the next 5 unlearned cards (`pickLearnCards`).
- **Unlock order** (`src/lib/path.ts`, pure, derived from progress per pair, nothing extra stored): the pair's first playable level is open; a level opens once every card of the previous playable level has progress; a level with any progress is always open. "Coming soon" levels are skipped. A locked level offers **"Test out"** and **"Vocabulary"** only, and links to it go Home with a toast.
- **Test-out** (`testOut` prop in `QuizSession.tsx`): an **ungraded** quiz over the locked level's cards, or up to 15 cards of a section. No hint, no re-asks. Nothing is written until the summary opens: at least 80% right on the first try calls `store.passTestOut` once (right answers graded `Good`, every other card of the level or section introduced; cards that already have progress are never touched); failing or leaving writes nothing.
- **Checkpoint** after each section: opens once all its playable levels are learned; a graded quiz over up to 15 of the section's cards. While locked it offers to test out of the whole section. It never blocks the next section.

### 2. Visual Mnemonic Discovery ("Learn" Mode)
- Steps through the selected level's cards for the active pair one by one (levels hold 4–12 concepts).
- Displays the humorous cat photo (no caption; only a small source credit above it, `photoCredit.ts`, also on quiz prompts and in the vocabulary card view), target language `text` (large, crisp font), toggleable `readingText` (furigana/kana), and source language `text` (natural translation). No grammar tips or literal breakdowns.
- Navigation: the green "Got it" button advances (on the last card it shows the "Unit N learned!" screen with a green "Take the Quiz" (`Enter`) button, or "Learn next (n)" while the unit has unlearned cards, and a "Back to path" link); "Back" is a small text link; `←`/`→` also work.
- No per-card counter text ("Card 1 of 8"); progress is shown by the session header's progress bar.

### 3. Active Recall Quiz Engine ("Test" Mode)
Support 3 visual/reading recognition mini-games (no audio, handwriting, or romaji):
1. **Cat-to-Phrase Match:** Show the cat image + source language prompt; choose the correct target language phrase from 4 options (keyboard shortcuts `1`–`4`).
2. **Reading Recognition (When `readingText` exists, e.g., Japanese Kanji):** Show the target phrase without `readingText`; choose the correct reading from 4 options (using `readingDistractors`). Fallback to **Phrase-to-Meaning Match** if the target language has no `readingText`.
3. **Phrase-to-Meaning Match:** Show the target phrase (respecting the global reading toggle); user selects the matching cat image + source language translation from 4 options.

**Undo** (`Z` or `Ctrl`/`Cmd`+`Z`): until the learner advances, a small link under "Got it" reopens the answered question (same options, a used hint stays used), except after a miss in a test-out, which is final. On a graded first try the next answer replaces the first grade (`replaceReview`, computed from the card as it was before); leaving without answering again keeps it. Retries, Tough Cats and test-outs never grade.

**Cat Paw hint** (`H`): on graded first tries only, removes two random wrong options; a correct answer is then graded `Hard`. Never offer it on ungraded questions (retries, Tough Cats, test-outs, inspector practice), and never let it hint at which remaining option is right.

**Quiz summary:** shows cards reviewed, first-try %, best in-session run and, when above 0, newly mastered (first tries only, never retries). A paw celebration plays for a level quiz or checkpoint with at least one new mastery or a perfect first try, a Review that clears all due, or a passed test-out; decided once when the summary opens, never for Tough Cats; respects reduced motion.

**Tough Cats** (`/?view=tough`) drills the pair's hardest unmastered cards with the same mini-games. It is **ungraded**: it must never call `onGrade` or change the review schedule (`cram` prop in `QuizSession.tsx`, card picking in `srs.ts`).

### 4. Content (`content/`)
- Content is JSON, not code, with **English as the required baseline**: `content/levels.json` lists ordered `sections`, each `{ id, title, examLabels?, levels }` with its level ids in path order (levels are numbered 1, 2, 3… across all sections; every level in exactly one section; exam labels keyed by learned language and starting with `≈ `); `content/levels/<level-id>.json` holds the English title, an `icon` (a Fluent Emoji listed in `src/data/levelIcons.ts` with its SVG in `src/assets/fluent-emoji/`) and concepts in teaching order (`{ slug, text, photo }`, any number per level, tests keep 4–12, slugs unique across levels); `content/translations/<lang>/<level-id>.json` (`ja`, `es`, `ko`, `vi`) holds that language's optional `title` and `phrases` keyed by slug. A missing phrase just hides the card for that language; title-only files (`"phrases": {}`) give "Coming soon" levels a translated title. Optional `content/translations/<lang>/sections.json` (`{ titles: { <section-id>: … } }`) translates section titles. JSON Schemas in `content/schema/` give editor autocomplete.
- `src/data/content.ts` loads and validates it (pure `buildContent` + fs `loadContent`; runtime imports limited to `node:` and the import-free `./levelIcons.ts` so the photos scripts run it with plain Node). Invalid content throws a `ContentError` naming the file, failing tests and `next build`. Every concept file must be in exactly one level.
- `src/data/cards.ts` exports `SECTIONS`, `LEVELS` and `CONCEPTS` and is **server-only**: `src/app/page.tsx` passes `sections` and `concepts` to the client `LingoCatApp` as props. `next.config.ts` traces `content/**/*.json` for Vercel.
- The syllabus is whatever `content/` holds. Every concept needs English and Japanese, with accurate hiragana `readingText`, `readingDistractors` and per-kanji `segments` (okurigana in its own segment) where the text has kanji; other languages can lag (gaps are listed in `.ai/ARCHITECTURE.md`). The build fails if a `text` repeats within a language across all levels, or if `readingDistractors` are given where the reading does not differ from the text.
- Words come from the owner's school lessons plus JLPT N5 (Story 20): agents draft and pick photos, the owner approves words and Japanese and may replace any photo (never overwrite the owner's pick). Sources and drafts live in git-ignored `.vocab/`; never commit them. A word a photo can't show is taught in a short phrase with at most one new word (no written mnemonics), and a word may return later in a new phrase.
- Concept ids follow `${slug}-cat-01` (slug = concept file name; progress is keyed by id, so renaming a file resets its progress); images live at `/public/cats/${id}.jpg` (written by `npm run photos -- download`, required by `cards.test.ts`; at runtime a missing file falls back to the TheCatAPI photo, then a placeholder).
---

## Code Quality & Architecture Rules
- Keep components modular under `src/components/` (`LanguageSwitcher.tsx`, `LevelPath.tsx`, `LearnSession.tsx`, `QuizSession.tsx`).
- Isolate all SRS scheduling logic in `src/lib/srs.ts` with pure, unit-testable functions; keep pair resolution in `src/lib/pair.ts`, unlock and sampling rules in `src/lib/path.ts` and quiz generation in `src/lib/quiz.ts` (also pure, with injected randomness).
- Keep sync in `src/lib/sync/`: pure merge rules in `merge.ts`, backend access only behind the `RemoteSyncApi` interface (`remote.ts`; Supabase implementation in `supabaseRemote.ts`) and persisted bookkeeping behind `SyncMetaStore` (`syncMeta.ts`), so `syncEngine.ts` is tested with in-memory fakes.
- Support full keyboard navigation (`1`–`4` for answers, `H` for a quiz hint, `Z` or `Ctrl`/`Cmd`+`Z` to undo an answer, `Enter` to advance, `F` to toggle reading aid, `Esc` to exit a session).
- Comments are rare: names, types and tests carry the meaning. Write one only for what the code can't say, such as a browser, React, Next.js or Supabase quirk, an upstream bug, a non-obvious regex or a security rule, and keep it short; JSDoc is fine on a public API. Never narrate the code. ESLint fails on commented-out code, `eslint-disable` and comments that start with TODO/FIXME/HACK/XXX, so fix the error (or change `eslint.config.mjs`) and put follow-up work in `.ai/BOARD.md`. Everything else is for review, not lint: run `/review-comments` before committing code.
- Fix root causes: no workarounds, dead code, unused exports or options kept "for later". If only a workaround is possible, say so in the summary.
- Format with Prettier (4-space indents) before committing.
- Ensure zero TypeScript `any` types, zero romaji anywhere in the codebase, and clean, mobile-first responsive styling.
