# LingoCat Architecture

Cat-photo flashcards with FSRS spaced repetition for any pair of `en`, `ja`, `es`, `ko`, `vi`. Installable as an app and
fully usable offline (service worker + `localStorage`), with optional account sync through Supabase. Rules and conventions are in `CLAUDE.md`; this file is
a map of what exists today (2026-12-29). Update it when the schema, routes or user flows change.

## 1. Tech stack & folder structure

- Next.js 16.4 App Router with `cacheComponents` and `partialPrefetching`, React 19.3, strict TypeScript. Read
  `node_modules/next/dist/docs/` before writing Next.js code (see `AGENTS.md`).
- Tailwind CSS v4 (Turbopack loader), `lucide-react` icons, Nunito font.
- `ts-fsrs` for scheduling; `@supabase/supabase-js` for auth and sync; Vitest; ESLint; Prettier (4 spaces).
- Deployed on Vercel. The only backend is the optional Supabase project; development uses a local Supabase stack
  (`supabase` CLI devDependency, Docker), and GitHub Actions runs CI (see "Environments" below).

```
content/                 syllabus as JSON: levels.json (sections and their levels), levels/<id>.json (English), translations/<lang>/<id>.json,
                         schema/ (JSON Schemas for editor autocomplete)
src/app/page.tsx         the only page, `/`: a static server component that passes concepts to the client app
src/app/layout.tsx       fonts, metadata, the pre-paint theme script (THEME_INIT_SCRIPT) + ThemeColorMeta/ThemeSync, `viewport-fit=cover`,
                         service worker registration
src/app/manifest.ts      `/manifest.webmanifest`; icons in public/icons/ and src/app/apple-icon.png
src/app/sw.js/route.ts   `/sw.js`: src/service-worker/sw.js with a per-build version in front, prerendered at build
src/service-worker/      sw.js, the service worker (plain JS), tested as-is by sw.test.ts with fake caches/fetch
src/components/          LingoCatApp (view switcher), AppHeader, LanguageSwitcher, StatsBar, SectionSelector, LevelPath, NodePopover,
                         LearnSession, QuizSession, SessionHeader, PhraseDisplay, ReadingToggle, CatImage,
                         AccountMenu, SignInDialog, Kbd, Toast, ThemeSwitcher, ThemeSync (theme applier + theme-color meta),
                         VocabularyGallery (per-level card dialog) + CardInspector (card details, StagePill, practice),
                         InstallPill, ServiceWorkerRegistration, SessionStatsGrid + PawCelebration (quiz summary),
                         SoundToggle
src/assets/fluent-emoji/ level icons (Microsoft Fluent Emoji, MIT: THIRD_PARTY_NOTICES.md), bundled into /_next/static/
src/assets/path-art/     checkpoint, lock and trophy art for the skill tree (Fluent Emoji)
src/data/                content.ts (load + validate), cards.ts (server-only SECTIONS/LEVELS/CONCEPTS), levelIcons.ts
                         (icon names), languages.ts
src/hooks/               useLingoCat, useAccount (both useSyncExternalStore), useHotkeys, useSessionHistory,
                         useInstallPrompt, useSessionFeedback (sounds of a session)
src/lib/                 pure logic: srs.ts, quiz.ts, pair.ts, path.ts (sections, unlock rules, checkpoint
                         and test-out sampling), sessionUrl.ts (URL codec), sessionState.ts
                         (persisted session); storage.ts + store.ts (client state); theme.ts (theme resolve/apply + pre-paint script);
                         catApi.ts + catImages.ts (TheCatAPI photo lookup, 'use cache'); installPrompt.ts (install
                         pill state); sessionStats.ts (summary metrics, celebration rule);
                         soundEffects.ts (Web Audio `SoundPlayer`, no audio files)
src/lib/sync/            merge.ts (pure) + mergeRuleCases.ts, syncEngine.ts, account.ts (auth + engine),
                         remote.ts/supabaseRemote.ts, syncMeta.ts, supabaseClient.ts (hand-written Database type)
src/types/card.ts        all shared data types
supabase/migrations/     SQL schema, applied in timestamp order (account_sync, harden_sync_writes, prefer_longer_history)
supabase/config.toml     local Supabase stack (`npm run db:start`): Postgres 17 like prod, Auth site/redirect
                         `http://localhost:3000` (+ `127.0.0.1:3000` redirects), Google off;
                         prod-ca-2021.crt (prod TLS root CA)
public/cats/             committed pre-sized photos <concept id>.jpg (<= 120KB each) + sources.json (concept id ->
                         photo id each file came from), written by `npm run photos -- download` or an Unsplash import
public/icons/            PWA icons (192, 512, maskable 512), written by `npm run icons`
scripts/                 photos.mts + photos/ (photo curation UI, `download`, pure imageAsset.mts); verify-sync-db.mts (`db:verify`,
                         `db:verify:prod`); local-env.mts (`db:env`) + localEnv.ts (pure helpers, e.g. isLocalHost);
                         pwa-icons.mts + pwa-icons/cat.jpg (`npm run icons`: crops and brightens the owner's cat
                         photo into every app icon with sharp)
tests/e2e/               Playwright specs (home, learn/quiz flow, session URL/history); fixtures.ts fails any
                         spec on a pageerror or console error. playwright.config.ts runs them on desktop +
                         mobile Chromium against `next build` + `next start -p 3100` (guest-only), with service
                         workers blocked except in story-13-offline.spec.ts
.github/workflows/ci.yml CI on PRs and pushes to main/dev: `check` (lint, tsc, tests, format), `e2e` (Playwright) and `db`
                         (local Supabase with Postgres + Auth only, then `npm run db:verify`)
docs/superpowers/        design spec + plan for the CatSpanish look (implemented)
.claude/                 project agents (implementer, code-reviewer, ui-verifier), run-story skill,
                         format-on-edit hook
```

### Environments

| Environment | Where                                                                     | Supabase                                                                             |
| ----------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Local       | `npm run dev` on `http://localhost:3000`                                  | Local Docker stack via `.env.development.local` (`db:env`), or guest-only without it |
| dev         | Vercel Preview of branch `dev`: `lingo-cat-git-dev-sorata3042.vercel.app` | None: Preview has no Supabase env vars, so guest-only                                |
| Production  | `lingo-cat.vercel.app` (branch `main`)                                    | The prod project (Vercel Marketplace store, Production target)                       |

- Release flow: feature branch → PR into `dev` → PR `dev` → `main`. Vercel Hobby has no custom environments, so
  "dev" is the Preview of the `dev` branch. CI gates both PRs.
- Migration flow: new file in `supabase/migrations/` → `npm run db:reset` + `npm run db:verify` locally (CI's
  `db` job repeats it) → merge → apply to prod (`npx supabase db push --remote=<prod db url>`; without `--remote` it targets
  the local stack) → `npm run db:verify:prod`. The SQL editor doesn't record files in prod's migration history, so
  before the first `db push` check `npx supabase migration list --remote=<prod db url>`; if the two existing
  migrations show no remote version, run
  `npx supabase migration repair --status applied 20261120000000 20261121000000 --remote=<prod db url>` (and repair any
  later file run in the SQL editor), or `db push` re-applies them and fails. `db:verify` refuses non-local URLs and `db:verify:prod` (`--prod`)
  local ones.
- Env files: `.env.development.local` (local stack, from `db:env`), `.env.prod.local` (prod values from
  `vercel env pull .env.prod.local`, read only by `db:verify:prod`), `.env.local` (`THECATAPI_KEY` only).
- Local sign-in is by magic link, read in Mailpit `http://127.0.0.1:54324`; Google isn't configured locally.
  `db:verify` uses no TLS for localhost and verified TLS (`supabase/prod-ca-2021.crt`) for every other host.

#### Vercel env vars
- The Marketplace Supabase store `lingo-cat-db` owns them, connected with
  `vercel integration resource connect lingo-cat-db lingo-cat -e production -e development`. A (re)connect adds every
  store var to each target, so afterwards `vercel env rm` the extras from both.
- **Production:** only the `NEXT_PUBLIC_SUPABASE_*` vars. **Preview:** none (guest-only `dev` Preview).
  **Development:** those plus `POSTGRES_URL_NON_POOLING`, so `vercel env pull .env.prod.local` feeds
  `db:verify:prod` without pulling server secrets to disk.
- Never keep the service-role/secret key, JWT secret or other `POSTGRES_*` in Production/Preview.
- Prod Supabase Auth redirect URLs: only `https://lingo-cat.vercel.app/**` (localhost is served by the local stack's
  `supabase/config.toml`); exact origins only, no `*.vercel.app` wildcards.

### Runtime data flow

1. At build time, `src/data/content.ts` reads `content/` and throws a `ContentError` naming the file if it is
   invalid, including a text repeated within one language and reading distractors on a phrase with no reading aid.
   `page.tsx` passes the concepts to `LingoCatApp`, plus TheCatAPI photo URLs from
   `getCatImageFallbacks` (`'use cache'`: `cacheLife('max')` when every lookup succeeds, `'minutes'` otherwise).
   Cards show the committed `public/cats/<id>.jpg`; that TheCatAPI URL (loaded straight from `cdn2.thecatapi.com`)
   and then a placeholder are only fallbacks. `images.unoptimized` is on globally, so Vercel Image Optimization is
   never used, and `/cats/*` is served with `Cache-Control: public, max-age=604800, stale-while-revalidate=2592000`.
2. On the client, `LingoCatStore` (`src/lib/store.ts`) wraps a `LingoCatRepository`
   (`LocalStorageRepository`). The UI reads from it through `useLingoCat`. During prerender the snapshot reports
   `hydrated: false`, so prerendering never reads storage or the clock. Once mounted, the store reloads on the
   `storage` event (other tabs) and ticks its clock every 60 s so due counts stay current.
3. `LingoCatApp` keeps the current view (`home`, `learn` or `quiz`) and mirrors sessions in the URL with the
   native History API (see "Session URLs & history" below). Each session takes its pair from its URL and builds its
   own syllabus, so a settings change from another tab can't mix schedules.
4. When Supabase env vars are set, `AccountStore` (`src/lib/sync/account.ts`) creates a `SyncEngine`. The engine
   sees the store only through `SyncTarget`: `onLocalChange` schedules a push 2 s later (debounced), and
   `applyRemote` writes merged progress back. It syncs on sign-in, on page load, when the device comes back
   online, and when the tab becomes visible if the last sync was over 15 s ago. Failures retry with exponential
   backoff capped at 5 minutes.

### Service worker & offline (Stories 13 and 36)
- `ServiceWorkerRegistration` registers `/sw.js` after `load`, in production only. Installing fetches `/`, finds its JS and
  CSS URLs in the HTML (plus the fonts in the CSS) and stores them, all or nothing, in one cache per build,
  `lingocat-<SW_VERSION>`.
- **Photos** have their own cache, `lingocat-photos`, shared by all builds. `LingoCatApp` posts a `keep-photos` message with
  the photos of the section on screen and of every section with progress in the current pair (so due reviews work
  offline); the worker stores the missing ones in the background. Any other photo is stored when first seen. So one online
  visit to Home is enough to open the app and use that section offline.
- A new build asks the server about each stored photo with its `ETag` and only downloads changed ones; once active, it
  deletes photos the app no longer uses. If the browser has no room for the app shell, the photos are given up first.
- **Stable URL, changing bytes:** the cached shell is what registers the worker, so a hashed file name would tie an old
  shell to its old worker forever. `SW_VERSION` (`next.config.ts`: `VERCEL_DEPLOYMENT_ID`, else a build timestamp) changes
  the bytes in every build, which is how browsers notice an update.
- **Updates never interrupt:** a new version waits until every LingoCat tab is closed, then deletes the older caches.
  There is no `skipWaiting` and no reload, so learners see a release one launch late.
- **Fetch rules:** navigations to `/` (any `?view=…`) get the cached shell first; `/_next/static/**` and `/cats/*.jpg` are
  cache-first. Navigations carrying an auth parameter (`code`, `error`, `error_code`, `error_description`, `token_hash`,
  `access_token`) always go to the network. Other origins (Supabase, TheCatAPI) and non-GET requests are never touched.
- Outside production `/sw.js` is a kill switch that clears `lingocat-*` caches and unregisters, so a worker left by
  `next start` on :3000 can't keep serving an old build to `next dev`.

## 2. Core data models

### Content (`src/types/card.ts`)
- `ConceptCard`: `id` (`<slug>-cat-01`), `level`, `levelTitle`, `imageUrl` (`/cats/<id>.jpg`), `photo`
  (`{ source: 'thecatapi', id, note? }` or `{ source: 'unsplash', id, by, note? }`, imported by hand in the curate UI), and `translations: Partial<Record<LanguageCode, LocalizedPhrase>>`.
- `ConceptCard.levelId` is the level's id from `content/levels.json` (for example `cafe`), used in session URLs.
- `LocalizedPhrase`: `text` (native script), `readingText` (hiragana only, never romaji), `readingDistractors`,
  and optional `segments` (Story 26): the phrase in order as `{ text, reading? }`, one per reading unit, e.g.
  `お` + `水`/`みず` + `をください`. `content.ts` rejects segments whose texts don't join to `text` or whose readings don't
  join to `readingText`, kanji without a reading, and hiragana or punctuation under a reading. `cards.test.ts` requires
  segments on every Japanese phrase with kanji.
  Optional `tiles` (Story 19) are a Japanese phrase's words for Phrase Builder, which `segments` (split by reading) can't
  give. `content.ts` rejects fewer than 2, an empty one, or texts that don't join to `text`. Phrases with more than one
  natural word order have none.
- `SectionInfo` (Story 31): `id`, `title` (by "I speak" language), `examLabels` (by learned language, always starting with
  "≈ ": the owner's estimate, not an official level) and `levels` (`{ id, icon }` in path order). Every level is in
  exactly one section; icons are names from `levelIcons.ts`.
- `LevelInfo`: `id`, `level`, `title`, `icon`, `conceptIds`. Levels hold 4–12 concepts (checked in `cards.test.ts`).
- `PairCard` (`src/lib/pair.ts`): one concept resolved to its source and target phrases for the active pair.
  `readingAid(phrase)` returns the reading only when it differs from the text, so kana-only words have none.
  `readingSegments(phrase)` returns the segments of such a phrase, or null. `phraseTiles(phrase, lang)` returns `tiles`
  for `ja`, the space-separated words for other languages, or null under 2. Tiles show no place cue: Japanese ones lose
  `、。！？`; others lose sentence punctuation, `(glosses)` and sentence-start capitals (English names, days and months
  keep theirs; other languages have no such list yet). English phrases with a comma, or of 3+ words with a movable time
  expression, have none, as two orders read right.

### Progress (client)
- `UserPairProgress`, keyed in `ProgressMap` as `${pairKey}:${cardId}` (for example `en->ja:hello-cat-01`).
  `fsrs: SerializedFsrsCard` drives scheduling. `dueDate`, `intervalDays`, `repetitions`, `lastReviewedAt` and
  `lapses` are derived from it, and `easeFactor` stores FSRS difficulty.
- A card is mastered when FSRS has it in `review` status with an interval of at least 21 days
  (`MASTERED_INTERVAL_DAYS`).
- A card is tough (`isTough` in `srs.ts`) when `lapses >= 2` or its difficulty is above 7, and it isn't mastered.
  `lapses` never decreases and difficulty barely does, so mastering a card is what takes it off the list.
- `localStorage` keys: `lingocat:progress`, `lingocat:settings` (`sourceLang`, `targetLang`, `showReading`, `theme`, `soundEffects`) and
  `lingocat:sync` (`userId`, `resetEpoch`, `resetPending`). `sessionStorage` key: `lingocat:session` (active
  Learn/Quiz session, per tab).

### Session URLs & history (Story 07)
- URL forms: `/?view=learn&level=<levelId>&pair=en-ja`, `/?view=quiz&level=<levelId>&pair=en-ja`,
  `/?view=review&pair=en-ja` (Review All Due), `/?view=tough&pair=en-ja` (Tough Cats),
  `/?view=testout&level=<levelId>&pair=en-ja` or `/?view=testout&section=<sectionId>&pair=en-ja` (test-outs),
  `/?view=checkpoint&section=<sectionId>&pair=en-ja`; Home is `/`. `src/lib/sessionUrl.ts` parses and validates them
  (`ConceptCard.levelId` and `PairLevel.id` carry level ids to the client) and returns a toast-ready reason for
  invalid links.
- Only native `history.pushState`/`replaceState` and `popstate` (`src/hooks/useSessionHistory.ts`), never
  `useSearchParams` or router push, so `/` stays static. Next's patched methods add `__NA` to our entries, so its
  popstate handler doesn't reload. The URL is resolved in a layout effect once `hydrated` is true, and again on
  every `popstate`. Until then the app renders the prerendered Home shell (from the server snapshot).
- Entries we create carry `{ lingocatSession: id, fromHome: true }`. Starting a session from Home pushes. A fresh
  deep link replaces its entry with `/` and pushes the session on top, so Back always lands on Home.
  Learn → Quiz, Quiz again and the next Review or Tough Cats round replace. Card or question changes don't touch history. Exit calls `history.back()`.
- `sessionStorage` `lingocat:session` (`src/lib/sessionState.ts`, per tab, never synced) holds the active
  session: id, url, pairKey, kind, status (`active`/`done`) and the Learn index or the quiz queue, index,
  selected answer (or recall grade), whether a recall answer is shown (`revealed`), the chips placed in a tiles question (`tray`, bank indexes; `selected`
  marks it checked, and right or wrong is always worked out from it), results, the used hint (`hint.eliminated`) and the grade given (`graded`: the card
  before it, and its review time), all but the queue, index and results only while their question is current.
  - It is written in the same handler that grades, so a reload never re-grades.
  - A restored quiz is re-bound to current content (`refreshQuizState`). Stale or tampered data goes Home silently.
  - A quiz that reaches its summary is marked `done`. A `done`, missing or mismatched session on reload or
    Forward goes Home instead of resurrecting.

### Database (Supabase Postgres, RLS on)
| Table               | Columns                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `public.progress`   | PK (`user_id`, `pair_key`, `card_id`); `data jsonb` (the whole `UserPairProgress`), `repetitions`, `last_reviewed_at`, `updated_at` |
| `public.user_state` | PK `user_id`; `reset_epoch int`                                                            |

- `user_id` references `auth.users` with `on delete cascade`.
- Signed-in clients may only `select` their own rows. All writes go through two `security definer` RPCs:
  - `merge_progress(entries jsonb, expected_epoch int)` upserts entries using the same rule as `merge.ts`.
    It raises `LC409` when the epoch is stale (`StaleEpochError` on the client) and `LC413` above 20000 rows
    per user.
  - `reset_progress()` deletes the user's rows and increments `reset_epoch`.
- Merge rule: a copy reviewed twice or more beats one reviewed once, which beats an introduced-only one, whatever their
  dates. Within a group the newer `lastReviewedAt` wins, then the one with more `repetitions`. So a first review on a
  device that hasn't pulled the account yet never replaces a longer history. The cases live in
  `src/lib/sync/mergeRuleCases.ts` and are tested in both TypeScript (`merge.test.ts`) and SQL (`npm run db:verify`).

## 3. User flows already built

All of these run on the single `/` route; `LingoCatApp` switches between the `home`, `learn` and `quiz` views.

- **Session URLs:** Learn, level Quiz, Review All Due and Tough Cats show in the address bar. Reloading resumes the same card or
  question, Back returns Home without a page load, and bad links go Home with a toast.

- **Pick a language pair:** a button in the home band shows the pair and opens a panel with the "I speak" and "I'm learning"
  dropdowns and a swap button. Targets with no cards for the source show "(soon)"; levels with no cards show "Coming soon".
  A pair with no cards at all shows an empty state that suggests other targets.
- **Sections, unlock order & checkpoints (Story 31):** `buildPairPath` groups the pair's levels by section.
  `getOpenPath` derives what is open from progress alone, per pair, so synced progress opens levels at once and no table
  was added: the first playable level, any level with progress, and a level whose previous playable level is fully
  learned. Until progress has loaded everything shows open. `closedRouteReason` turns away links to locked levels.
- **Test-out (Story 31):** a locked level's **Test out** (or a locked checkpoint's, for up to 15 untracked cards of the
  whole section) is an ungraded quiz without hints or re-asks (`testOut` prop of `QuizSession`). Opening the summary with
  at least 80% right on the first try calls `store.passTestOut`: right answers get one `Good` review, the section's or
  level's other untracked cards are introduced, and cards with progress keep their schedule. Otherwise nothing is written.
- **Checkpoint (Story 31):** after a section's levels, open once all its playable ones are learned: a graded quiz over up
  to 15 cards spread across them. Passing it isn't recorded, and it doesn't block the next section.
- **Skill tree (Story 27):** Home shows one section at a time. `SectionSelector` (sticky) lists every section and defaults to
  `getCurrentSectionId` (the last section with progress); the learner's choice is component state, reset on a pair change.
  Under it are **Review All Due (N)** (or **Review next 10 (N due)**) and **Tough Cats (N)**, each hidden at 0, then
  `LevelPath`: round icons in rows of 1 and 2, each opening a `NodePopover` under it with **Learn (n)** (or **Quiz** once all
  cards are learned) and **Vocabulary**. When every unit of the section is learned, a button leads to the next section.
- **Unit numbers (Story 27):** the UI calls a level a unit. Numbers run on across sections of any
  size, so adding a unit renumbers the ones after it; progress and URLs use ids and are unaffected.
- **Learn:** steps through a level's cards (photo, target phrase, optional furigana, translation). Viewing a card
  creates its progress entry. Levels over 8 cards go in batches of 5 unlearned cards (`pickLearnCards`); the batch is saved
  as `cardIds` in the session, so a reload resumes it. The last card leads to "Unit N learned!" with **Take the Quiz**, or to
  **Learn next (n)** while cards remain.
- **Quiz:** a level quiz or a review of all due cards. It mixes three games: Cat-to-Phrase; Reading Recognition
  (only for cards whose reading differs from the text); and Phrase-to-Meaning. A correct answer grades the card
  FSRS `Good` and a wrong one `Again`. A level quiz ends with "Quiz again".
- **Recall, "Think, Then Reveal" (Story 29):** in Review sessions, cards in `review` schedule status (`getRecallCardIds`, passed to
  `buildQuiz` by `createSessionView`) become `'recall'` questions: `QuizQuestion` is a union by `mode`, and this member has no
  options. `RecallCard` shows **Show answer**, then the phrase and Again/Hard/Good/Easy with the interval each schedules.
  `previewDueDates` shares its scheduler step with `reviewProgress`, so the two agree; in every mode a review is never timed before the card's last one (`reviewTime`), since the scheduler throws on negative elapsed time. `selected` holds the grade's index in
  `GRADES`. After the reveal focus goes to the grade group, never to a grade, so the revealing key press can't grade; a reveal
  within 400 ms of an advance, or a grade within 400 ms of a reveal, is ignored as a double press. `Again`
  queues an ungraded Cat-to-Phrase "Second chance" (`buildRetry`). Other sessions and cards keep the three games.
- **Phrase Builder (Story 19):** in Review, the recall-eligible cards that have tiles alternate between `'recall'` and
  `'tiles'`, from a random start (`buildQuiz` draws it only when there is such a card). A tiles question holds `bank`, the
  shuffled chips: the phrase's tiles plus 2–3 distractors from other cards' tiles, same unit first. Distractors are never
  particles, copulas, function or linking words, another form of a word in the phrase (rough stemming), a Japanese synonym
  of one (`JA_SYNONYMS`), or from a card with the same
  source text (`quiz.ts`; `isAllowedBank` applies the same rules to a restored bank). Chips are their bank index, so
  repeated words move one at a time and are interchangeable when checked (`isTrayCorrect`). `TileBuilder` shows the tray,
  the bank (placed chips leave a gap) and **Check**; it reserves the most rows the bank could wrap to (`mostTrayRows`),
  so nothing below it moves. The session is a one-screen grid (`TILES_GRID` in `QuizSession.tsx`) whose two photo rows take
  the height left over (8rem to 16rem, or 18rem from `sm`), with the band (`SessionHeader overlap="grid"`) ending between them.
  Number keycaps sit on a chip's corner, so a chip is as wide in the bank as in the tray, and feedback covers the bank after Check; `Good` or `Again`, Second chance and Undo work as for recall, and
  `Check` and the following advance ignore a double press. No reading aid or hint before the check.
- **Cat Paw hint (Story 08):** on graded first tries in the three multiple-choice games, the band's **Cat Paw hint** button (or `H`) removes two
  random wrong options (`pickEliminatedOptions` in `quiz.ts`; always leaving the answer and one distractor). A correct
  answer is then graded FSRS `Hard` and shows "Claw-sisted! (Marked as Hard)" with the next interval; a wrong one is still
  `Again`. Not offered on retries, in Tough Cats, in test-outs, in the inspector's practice, or when only two options exist.
- **Undo (Story 28):** until the learner advances, **Undo** (`Z`, `Ctrl`/`Cmd`+`Z`) reopens the answered question and takes back its
  result and the re-ask it queued. It never touches the store: the first grade stands until the next answer replaces it with
  `LingoCatStore.replaceReview`, computed from the card as it was before (`graded.before`) and timed strictly later, so it wins the
  merge even if the undone grade was already pushed. If the stored entry is no longer the undone grade (a newer review was synced in, or
  a reset), it is graded normally on top of what is there. A recall question reopens with its answer still shown. Ungraded questions only reset the answer. The exception is a
  miss in a test-out (level or section): it has shown the answer, so it offers no Undo and counts against the pass mark.
- **Review rounds (Story 17):** Review takes at most `REVIEW_BATCH_SIZE` (10) due cards per round, most overdue
  first (`takeReviewBatch` in `srs.ts`). Its summary offers **Keep going · Review next n (N remaining)** while cards
  are still due (counted from the store snapshot), or **All caught up!** with a green **Back to path**. The next
  round replaces the finished history entry, so Back still lands on Home; a reload resumes the stored round.
- **Tough Cats (Story 12):** Home's **Tough Cats (N)** button (hidden at 0) drills the pair's tough
  cards, most lapses then highest difficulty first (`getToughCardIds`), 10 per round. It is cramming: `QuizSession`'s
  `cram` prop shows a "Cram Mode · Ungraded" badge, never calls `onGrade`, and re-asks every miss until it is answered
  right; its results are stored with null dates. Because drilling never changes the ranking, **Keep going** continues
  after the round's last-ranked card (`takeToughBatch`) and **Cram again** starts over from the top, as does Home.
- **Session summary & celebration (Story 14):** every quiz summary shows cards reviewed, first-try accuracy, the best
  in-session run ("5 in a row") and newly mastered cards (`getSessionStats`, first tries only; the mastered
  tile is hidden at 0, in Tough Cats and in test-outs). `onGrade` compares the card before and after grading (`isNewlyMastered`), and the result keeps
  `newlyMastered` in the stored session. `shouldCelebrate` runs once, in the handler that opens the summary: a level quiz
  or checkpoint with a new mastery or a perfect first try, a Review that leaves nothing due, or a passed test-out gets a paw badge and `PawCelebration`
  (a click-through layer that unmounts on its own `animationend`; only the badge with reduced motion).
- **Sounds (Story 14):** `useSessionFeedback` chimes on right answers and at the end of a Quiz or Learn session. Sounds are opt-in (**Sound effects** in Home's footer, per device) and synthesized, with
  one `AudioContext` per session, opened on the first sound and closed when the session unmounts or the setting turns off.
- **Vocabulary gallery (Story 11):** each unit's popover has **Vocabulary**, which opens a native `<dialog>`
  (`VocabularyGallery`; a slide-over on phones, a centred panel on `sm+`) listing the level's cards for the pair with
  a thumbnail, phrase, reading aid, translation and stage pill (`getCardStage` in `srs.ts`: New, Learning, Review,
  Mastered). Picking a card swaps in `CardInspector`: full photo, phrases, an inline reading toggle and memory stats
  from `describeCardProgress` (repetitions, lapses, difficulty, next review), or "Not yet introduced" for a card with no
  progress entry. Its **Practice this card** asks one random-mode question (`buildQuestion`) that is ungraded and never
  touches the store, history, the URL or `sessionStorage`. While a question is open the phrases and stats are hidden
  (they'd give the answer away; the photo stays as the cue except in Phrase-to-Meaning, as in the quiz), and answering
  reveals the phrases; "Done" restores the full card. Escape goes from the inspector back to the list, then closes
  the dialog and returns focus to the Vocabulary button; the dialog is Home-only state in `LingoCatApp`, closed when a
  session starts or the pair changes, and adds no URL state.
- **Reading toggle:** shows or hides furigana everywhere (`F`). Hidden when the target has no reading aids.
- **Per-kanji furigana (Story 26):** `PhraseText` renders segments as `<ruby>`/`<rt>`, each reading above its own kanji, in
  `PhraseDisplay`, gallery rows, the quiz summary and Cat-to-Phrase answers (`QuizOption.segments`). Phrases with segments
  always reserve the furigana's height, so the toggle moves nothing; with it off no reading is in the DOM. Phrases with a
  reading but no segments fall back to the whole reading. Reading Recognition prompts and options never use segments.
- **Theme (Story 16):** System / Light / Dark radiogroup in the home band (`ThemeSwitcher`, guest and signed-in).
  An inline script in `RootLayout` reads `lingocat:settings` + `prefers-color-scheme` and sets `.dark`,
  `color-scheme` and the single `theme-color` meta before first paint (no flash, `/` stays static). After
  hydration `ThemeSync` applies changes, follows the OS live while `'system'`, and picks up other tabs via the
  store's `storage` reload. Styling uses the class-based `dark:` variant and flipping tokens in `globals.css`:
  `ink` (text), `canvas` (page) and `surface` (cards).
- **Keyboard:** `1`–`4` answer or grade a recall question, `Space`/`Enter` show its answer, `H` uses the hint, `Z` undoes an answer, `1`–`9` place and `Backspace` takes back a tile (`Enter` checks), `Enter` advances, `←`/`→` move through Learn, `Esc` exits a session.
- **Reset progress:** asks for confirmation first. While signed in it also clears the account through the
  reset epoch; a reset made offline is kept as `resetPending` and sent before any other sync step.
- **Account (optional):** sign in with Google or an emailed link (PKCE, client-only) from the header's account
  menu. A device that has never synced adopts its guest progress into the first account. Signing in to a
  different account replaces local progress. Sign-out waits up to 4 s for unsent changes to upload first.
- **Install (Story 13):** an **Install App** pill at the end of Home's "Your path" row (which always reserves its height).
  `InstallPromptStore` holds Chromium's `beforeinstallprompt` event and the pill opens the browser's dialog; on iOS, which
  has no such event, it opens "Tap Share → Add to Home Screen". Hidden when already installed, and it exists only on Home.
- **Safe areas (Story 13):** `--safe-top/right/bottom/left` in `globals.css` hold the `env(safe-area-inset-*)` values. Blue
  bands and the progress bar bleed to the screen edges (`band-bleed-margin`, `band-bleed-left`) while text and controls stay
  inside (`px-safe`, body padding). With zero insets nothing moves.
  The progress bar sits on the bottom edge and is 60% of the bottom inset tall (at least 8px), so rounded corners don't
  hide early progress and no empty strip shows under it.
- **Photo curation (developer only):** `npm run photos -- curate` writes picked photos into `content/levels/*.json`;
  photos for later sections' words (from `.vocab/worklist.csv`) wait in `.vocab/photos.json` and `.vocab/photos/`;
  `npm run photos -- download` then fetches, resizes (<= 800px, mozjpeg, <= 120KB) and writes `public/cats/` +
  `sources.json` (Story 10), pruning entries and JPEGs of removed concepts. `cards.test.ts` fails CI on a missing, oversized, orphaned or stale photo.

## 4. Known technical debt and unfinished areas

### Content
- Korean (`ko`) has no translation files, so every pair involving Korean is empty.
- Phrase Builder matches exactly: a distractor that is a synonym outside the small Japanese table, or an inflection the rough stemming misses (English
  irregular verbs, Japanese verbs written in kana), isn't a second right answer only because the phrase's own word is
  still expected.
- `es` and `vi` have phrases only for Greetings. Travel and Cafe exist as title-only "Coming soon" files.
- Many TheCatAPI originals are only ~500px wide, so they look soft on high-DPI phones.

### Product
- Chromium may skip a history entry pushed without a user gesture, so after a fresh deep link, pressing Back
  before touching the page can leave the site. Two tabs created by "Duplicate tab" share one session id and can each
  grade the same card once.
- Grading is `Again`, `Good`, or `Hard` after a hint; nothing grades `Easy`.
- Settings (pair, furigana toggle, theme) are per device and never synced, by design.
- Story 13 was checked by hand on an iPhone (installed app, offline), but not on a real Android device; the automated
  tests run in Chromium only.
- Story 14's sounds are only tested with fakes and in Chromium, not by ear or on real phones.
- iOS is expected to give Home Screen apps storage separate from Safari, so a guest's progress doesn't move into the
  installed app (the install popover says so). Magic links open in Safari, where the app's PKCE verifier isn't, so signing
  in inside the installed iOS app needs Google.
- iOS shows no custom splash image: that needs one `apple-touch-startup-image` per device size. Android builds its splash
  from the manifest.
- Opening a section downloads all its cat photos in the background (about 5–9MB each), also on mobile data.
- `/` passes all 1,441 concepts to the client, so its HTML is about 940KB (138KB gzipped; it was about 107KB and 18KB with
  Beginner 1 only). Loading sections on demand would fix it, but must keep the app working offline.
- Every build resolves about 1,400 TheCatAPI fallback URLs in parallel (about 20 s). One failed lookup makes `/`
  revalidate every few minutes and repeat them all.
- `next.config.ts` lists every photo in batched header rules (about 10), because Next limits the length of one `source`.

### Data model
- Two or more reviews of the same card on a device before it has pulled the account's progress can still replace an
  older, more mature schedule: both copies count as reviewed twice or more, so the newer `lastReviewedAt` wins.
- `easeFactor`, `intervalDays` and `lapses` duplicate or rename FSRS state. They are part of
  `UserPairProgress` in `src/types/card.ts` and must stay consistent with `fsrs`.
- The `Database` type in `supabaseClient.ts` is hand-written and must be updated by hand with each migration.
- Concept ids carry a fixed `-cat-01` suffix, and renaming a slug silently resets that card's progress.
- The 4–12 level size is enforced only by a test, not by `content.ts`, so `next build` accepts other sizes.

### Agent workflow
- The `run-story` skill (it replaced `next-story`; `/run-story <n>` runs Story n, otherwise the highest-priority
  unchecked one by its `Priority` field) works from `.ai/BOARD.md` (open Stories 09, 21–24, 30, 34 and 38; Stories 18 and 37 sit
  without checkboxes under "Owner-driven & On Hold" so it never picks them on its own; shipped ones are archived in
  `.ai/SHIPPED.md`). It branches `story/<slug>` from `dev`, runs a contract Task first when Tasks share types,
  then the `implementer` agent per Task, loops its own checks (`tsc`, lint, Vitest, format, + local
  `db:reset`/`db:verify` for sync SQL), then `code-reviewer` (Opus for sync/DB diffs) (+ `ui-verifier` when UI files change) up to 3 times with its round saved
  in git-ignored `.ai/.run-state.json`, stops for approval of any `supabase/migrations/` change, commits, and asks
  before opening a PR into `dev`. `--auto` opens the PR without asking; `/run-story <n> <n> --merge` also merges each
  Story into `dev` once CI is green and starts the next (queue in git-ignored `.ai/.run-queue.json`). Agents live in `.claude/agents/`; the full write-up is `.ai/WORKFLOW.md`.
- `.ai/` and `.claude/` are committed (`.claude/settings.local.json` is ignored by the repo's `.gitignore`).

### Leftovers
- `docs/superpowers/plans/` has unchecked boxes even though that plan has been carried out.

### Infrastructure
- The CSP allows `'unsafe-inline'` scripts, because nonces would make `/` dynamic. `connect-src` is the main
  protection.
- Supabase's built-in mailer only sends to the project's own team members, at 2 emails per hour, so magic links
  only reach the owner; anyone else signs in with Google. Custom SMTP would fix it, but isn't needed while
  LingoCat is a personal project.
- Previews are guest-only only because the Marketplace Supabase store is connected to Production + Development and
  not Preview (set with `vercel integration resource connect … -e production -e development`, not enforced in code;
  a reconnect re-adds every store var, including server-only secrets, to Production until they are
  `vercel env rm`'d again). Previews built before that change (e.g.
  `feature/account-sync`) still have prod values inlined; they stay behind Vercel Authentication or get deleted.
- The Development target still holds prod `NEXT_PUBLIC_SUPABASE_*` + `POSTGRES_URL_NON_POOLING` (the other store
  vars are removed from it), only so
  `vercel env pull .env.prod.local` feeds `db:verify:prod`. Pulling it into `.env.development.local` by habit
  would point local dev at prod again.
- Google OAuth isn't configured on the local stack; local sign-in is magic link only, so the Google flow is only
  tested in Production.
- Migrations reach prod by hand (`supabase db push --remote=…`, or the SQL editor plus `migration repair`) after merge; nothing checks that prod matches
  `supabase/migrations/` except running `npm run db:verify:prod`.
- Branch protection requiring the CI jobs on `main`/`dev` is optional and set in GitHub, not in the repo.
- `@types/node` is `^20`, but local Node is 26 and Vercel has deprecated Node 20. There is no `engines` field.
- `.gitattributes` forces LF on checkout (matching Prettier's `endOfLine: lf`), overriding Git for Windows'
  default `core.autocrlf=true`.
