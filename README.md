# LingoCat

[![CI](https://github.com/sorata3042/lingo-cat/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sorata3042/lingo-cat/actions/workflows/ci.yml)

**Learn phrases with funny cat photos and spaced repetition.**

**[Try it live → lingo-cat.vercel.app](https://lingo-cat.vercel.app)** (no account needed)

[![A Learn card: a cat drinking from a tap, with お水をください, its furigana, and "Water, please"](docs/lingocat-learn.png)](https://lingo-cat.vercel.app/?view=learn&level=cafe&pair=en-ja)

Each card pairs a cat photo with a phrase, and [FSRS](https://github.com/open-spaced-repetition/ts-fsrs) decides when
you see it again. Pick any language you speak and any language you're learning from English, 日本語, Español, 한국어, and
Tiếng Việt ([what's available so far](#content-status)). Phrases are always in their own script. There is no romaji:
Japanese uses hiragana furigana as its reading aid.

**Built with** TypeScript, Next.js, React 19, Tailwind CSS, Supabase (PostgreSQL and Auth), Vitest, Playwright, GitHub
Actions, and Vercel.

## Engineering highlights

- **Local-first sync:** progress is saved in the browser first, then synced in the background, so a slow or dropped
  connection never blocks a lesson. Failed syncs retry on their own. See [Account sync](#account-sync).
- **One conflict rule, two implementations:** the browser (TypeScript) and the database (SQL) pick the same winner for
  each card, and both are tested against the same [set of cases](src/lib/sync/mergeRuleCases.ts).
- **Resets that don't depend on clocks:** each account counts its resets, and the server refuses uploads from before the
  latest one, so a device that was offline can't bring erased progress back.
- **Full offline support:** a service worker saves a complete, matching copy of each release, plus the photos of every
  section you open. Updates wait until every LingoCat tab is closed, so a new version never interrupts a lesson.
- **Locked-down database:** signed-in users can only read their own rows. Every write goes through a checked database
  function.
- **Checks on every pull request:** linting, type checking, unit tests, sync tests against a real PostgreSQL database,
  and end-to-end tests on desktop and mobile screen sizes.

## How AI was used

I built LingoCat with [Claude Code](https://claude.com/claude-code), and many commits credit it as a co-author. Work
starts as a story with acceptance criteria on a [board](.ai/BOARD.md). Separate agents then implement it, test it, and
review the code.

I make the release decisions. Database migrations, pushes, and pull requests wait for my approval, and CI runs the full
set of checks again. Before changes go to production, I try them myself on the dev deployment and test sign-in on the
[local Supabase stack](#local-supabase-dev-environment). The whole setup is in the repo: see the
[workflow](.ai/WORKFLOW.md).

## Features

- **Language pair switcher:** the pair in the top bar opens "I speak" and "I'm learning" dropdowns with a swap button.
  Progress is kept separately for each pair.
- **Skill tree:** numbered units as round icons with progress rings, in sections with an approximate
  exam level (such as JLPT N5). A unit opens when you've learned the one before it. Tap it for **Learn** (or **Quiz** once
  you've learned it all) and **Vocabulary**. A review button runs the cards that are due, up to 10 at a time.
- **Test out:** already know a locked unit or section? Get at least 80% right on the first try to skip it.
- **Checkpoints:** a mixed quiz at the end of each section, over up to 15 of its cards.
- **Learn mode:** steps through a unit's cards: cat photo, target phrase, optional reading aid, translation.
- **Quiz mode:** three recognition games: _Cat-to-Phrase_ (pick the target phrase), _Reading Recognition_ (pick the
  correct furigana, for languages with a reading aid), and _Phrase-to-Meaning_ (pick the matching cat and
  translation).
- **Recall in review:** for cards you've known for a while, a review asks you to think of the phrase and then reveal it, or
  to build it from scrambled word tiles (_Phrase Builder_).
- **Cat Paw hint:** stuck on a quiz question? Remove two wrong answers. If you then get it right, the card counts as
  `Hard`, so it comes back sooner than a clean answer would.
- **Stats:** due and mastered counts in the top bar (for the active pair).
- **Tough Cats:** an extra drill of your hardest cards, meaning ones you've forgotten at least twice or that FSRS rates
  as difficult. It's ungraded, so practicing never changes your review schedule.
- **Installable app:** add LingoCat to your phone or computer like any other app. After one visit, the whole app, photos
  included, opens and runs without a connection.
- **Offline-first:** everything is saved in your browser's `localStorage` (`lingocat:progress`, `lingocat:settings`,
  plus `lingocat:sync` once you sign in), so no account is needed.
- **Sync across devices (optional):** sign in with Google or an emailed link to keep your progress on all your
  devices. Signing in merges this device's progress into your account (see [Account sync](#account-sync)).

### Keyboard shortcuts

| Key                        | Action                               |
| -------------------------- | ------------------------------------ |
| `1` – `4`                  | Choose a quiz answer, or grade recall |
| `1` – `9`                  | Place a word tile (Phrase Builder)    |
| `Backspace`                | Take back the last tile               |
| `Space` or `Enter`         | Show the answer (recall)             |
| `H`                        | Cat Paw hint (quiz)                  |
| `Z`, or `Ctrl`/`Cmd` + `Z` | Undo a quiz answer                   |
| `Enter`                    | Check tiles / next card / continue   |
| `F`                        | Show or hide furigana / reading aids |
| `Esc`                      | Leave the current session            |

### Content status

1,441 concepts in 164 units, in the sections Beginner 1 to Beginner 8. English and Japanese have every unit; Spanish and Vietnamese have
only the first, _Cat Greetings & Basics_, and Korean has none yet.

Cards that are missing a translation are hidden for that pair. A level with no cards for the pair is shown as
"Coming soon".

## Getting started

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). Without `.env.development.local` the app runs in guest mode
(no **Sign in** button). To work on sign-in and sync, run a local Supabase stack (see
[Local Supabase](#local-supabase-dev-environment)); never point local dev at production.

| Script                   | What it does                                                              |
| ------------------------ | ------------------------------------------------------------------------- |
| `npm run dev`            | Start the dev server                                                      |
| `npm run build`          | Production build (also validates `content/`)                              |
| `npm start`              | Serve the production build                                                |
| `npm run lint`           | ESLint                                                                    |
| `npm test`               | Run the Vitest suite once                                                 |
| `npm run test:watch`     | Run Vitest in watch mode                                                  |
| `npm run test:e2e`       | Playwright E2E tests (`tests/e2e/`) against a production build on :3100  |
| `npm run format`         | Format everything with Prettier                                           |
| `npm run format:check`   | Check formatting without writing                                          |
| `npm run photos -- …`    | Cat photo tools: `curate`, `browse`, `download` (see _Cat photos_)        |
| `npm run db:start`       | Start the local Supabase stack (Docker) and apply `supabase/migrations/`  |
| `npm run db:stop`        | Stop the local Supabase stack                                             |
| `npm run db:reset`       | Wipe the local database and re-apply `supabase/migrations/` in order      |
| `npm run db:env`         | Write `.env.development.local` from the running local stack               |
| `npm run db:verify`      | Check the sync SQL against local Postgres (from `.env.development.local`) |
| `npm run db:verify:prod` | Check the sync SQL against production (from `.env.prod.local`, over TLS)  |

`npm run photos`, `npm run db:env` and `npm run db:verify` / `db:verify:prod` run TypeScript (`.mts`) directly with
Node, so they need Node 22.18 or newer. Every script works the same on Windows, macOS, and Linux.

## Local Supabase (dev environment)

Local development never touches production accounts: sign-in, sync, resets, and migrations run against a local
Supabase stack. You need Docker running (otherwise `npm run db:start` fails with the Supabase CLI's own message). The
`supabase` CLI is a devDependency, so use the npm scripts or `npx supabase …`; no global install is needed.

```bash
npm run db:start   # start the stack and apply every file in supabase/migrations/ in order
npm run db:env     # write .env.development.local with the local URL, publishable key, and Postgres URL
npm run dev        # sign-in and sync now go to the local stack only
```

| Service    | URL                                                       |
| ---------- | --------------------------------------------------------- |
| API / Auth | `http://127.0.0.1:54321`                                  |
| Postgres   | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Mailpit    | `http://127.0.0.1:54324`                                  |

- **Signing in locally:** use the email link. No real email is sent: open the Mailpit inbox at
  `http://127.0.0.1:54324` and click the link there. Google sign-in isn't configured on the local stack, so its
  button shows the provider error.
- **Local database:** `supabase/config.toml` sets Postgres major version 17 to match production, and
  `localhost:3000` as the Auth site (`localhost:3000` and `127.0.0.1:3000` are allowed redirects). `npm run db:reset` wipes the local data and re-applies the
  migrations; `npm run db:verify` checks the sync SQL against it (no TLS for localhost). `npm run db:stop` stops the
  stack.
- **`db:env` and a stopped stack:** if the stack isn't running, `npm run db:env` fails and leaves an existing
  `.env.development.local` untouched. Without that file, `npm run dev` is guest-only.
- **`db:env` replaces the whole file:** it rewrites `.env.development.local` from scratch, so anything you added to
  it by hand is lost. Keep other local variables in another env file.
- **Windows: "ports are not available ... bind: An attempt was made to access a socket in a way forbidden by its
  access permissions":** Hyper-V/WinNAT has reserved a port range covering 54320–54329. Check with
  `netsh interface ipv4 show excludedportrange protocol=tcp`, then in an admin terminal run `net stop winnat` and
  `net start winnat`, and rerun `npm run db:start` and `npm run db:env`. It can come back after a reboot, because
  the reserved ranges are random.

**Env files:**

| File                     | Holds                                                             | Comes from                        |
| ------------------------ | ----------------------------------------------------------------- | --------------------------------- |
| `.env.development.local` | Local stack: `NEXT_PUBLIC_SUPABASE_*`, `POSTGRES_URL_NON_POOLING` | `npm run db:env`                  |
| `.env.prod.local`        | Production values, read only by `npm run db:verify:prod`          | `vercel env pull .env.prod.local` |
| `.env.local`             | `THECATAPI_KEY` only                                              | You (see _Cat photos_)            |

Next.js never loads `.env.prod.local`. Don't run `vercel env pull .env.development.local`: it would point local dev
at production again. All `.env*` files are git- and Vercel-ignored.

## Release flow and CI

1. Work on a feature branch and open a pull request into `dev`.
2. `dev` deploys as a Vercel Preview at the stable branch alias `lingo-cat-git-dev-sorata3042.vercel.app`. It is
   guest-only: Preview has no Supabase env vars, so there is no **Sign in** button and no Supabase origin in the
   CSP. (Vercel Hobby has no custom environments, so "dev" is the Preview of the `dev` branch.)
3. Open a pull request from `dev` into `main`. Merging deploys Production at `lingo-cat.vercel.app`, with sign-in
   and sync.

**CI** (`.github/workflows/ci.yml`) runs on every pull request and on pushes to `main` and `dev`:

- `check` (Node 26): `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run format:check`.
- `db`: starts a local Supabase (only Postgres and Auth) with the `supabase` CLI pinned in `package.json`, then runs `npm run db:verify`.
- `e2e`: installs Chromium, builds the app, and runs `npm run test:e2e` (desktop + mobile). On failure the Playwright report is uploaded as an artifact.

**Database migrations:**

1. Add a timestamped file to `supabase/migrations/` (and update the `Database` type in
   `src/lib/sync/supabaseClient.ts`).
2. `npm run db:reset` and `npm run db:verify` locally. CI's `db` job runs the same check on the pull request.
3. Merge.
4. Apply it to production with `npx supabase db push --remote=<prod POSTGRES_URL_NON_POOLING>`. Plain
   `supabase db push` (no `--remote`) only updates the local stack. `db push` applies every file missing from
   prod's migration history, and files run in the SQL editor are never recorded there. So before the first
   `db push`, run `npx supabase migration list --remote=<prod POSTGRES_URL_NON_POOLING>`; if migrations that prod
   already has show no remote version (e.g. they were run in the SQL editor), record them:
   `npx supabase migration repair --status applied 20261120000000 20261121000000 --remote=<prod POSTGRES_URL_NON_POOLING>`.
   If you ever run a file in the SQL editor instead, record its version the same way, or the next `db push` will
   try to apply it again.
5. `vercel env pull .env.prod.local` (if you don't have it yet), then `npm run db:verify:prod`.

## Tech stack

- [Next.js 16](https://nextjs.org) App Router with Cache Components, React 19, strict TypeScript
- Tailwind CSS v4 and [lucide-react](https://lucide.dev) icons
- [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) for scheduling
- [Supabase](https://supabase.com) (Auth + Postgres with row-level security) for optional account sync, provisioned
  through the Vercel Marketplace
- Vitest for unit tests, Prettier for formatting (4-space indents, single quotes)

## Project structure

```
.github/workflows/    CI (ci.yml: lint, types, tests, formatting, sync SQL against a local Supabase, Playwright E2E)
content/              syllabus as JSON (see "Content" below)
public/cats/          committed cat photos (<concept id>.jpg) and sources.json, from `npm run photos -- download`
scripts/photos*       local cat photo curation and download tool
scripts/              local-env.mts (`npm run db:env`, helpers in localEnv.ts) and verify-sync-db.mts
                      (`npm run db:verify` and `db:verify:prod`)
supabase/config.toml  local Supabase stack (Postgres 17, Auth redirect to localhost:3000)
supabase/migrations/  database schema for account sync (tables, RLS policies, merge functions)
src/
  app/                Next.js routes (page.tsx loads the content on the server)
  components/         UI: LingoCatApp, LanguageSwitcher, LevelPath, LearnSession, QuizSession, AccountMenu, …
  data/               content loader and validation (content.ts), server-only cards.ts, languages.ts
  hooks/              useLingoCat (app state), useAccount (sign-in and sync status), useHotkeys
  lib/                pure logic: srs.ts (FSRS), quiz.ts, pair.ts; storage.ts and store.ts
                      (localStorage); catApi.ts and catImages.ts (photo lookup)
  lib/sync/           account sync: merge.ts (pure conflict rules), syncEngine.ts, Supabase client, and auth
  types/card.ts       data model: ConceptCard, LocalizedPhrase, UserPairProgress, …
```

## Content (levels and cards)

All learning content lives in `content/` as JSON, loaded and validated at build time by `src/data/content.ts`.
English is the required baseline; every other language is a set of translation files that mirror the levels:

```
content/
  levels.json                            sections in path order: [{ id, title, examLabels, levels: [<level-id>, ...] }]
  levels/<level-id>.json                 English: { title, icon, concepts: [{ slug, text, photo }, ...] }
  translations/<lang>/<level-id>.json    one language: { title, phrases: { <slug>: { text, readingText, ... } } }
  translations/<lang>/sections.json      optional: { titles: { <section-id>: ... } }
  schema/                                JSON Schemas (VS Code autocomplete and validation)
```

- **Add a concept:** add `{ slug, text, photo }` to its level in `levels/<level-id>.json` (kebab-case slug, unique
  across levels; the card id becomes `<slug>-cat-01`), then add its phrase to each language's
  `translations/<lang>/<level-id>.json` as translations arrive. Until then it just isn't shown for that language.
  Pick its photo and download it (see [Cat photos](#cat-photos)); `npm test` fails until its JPEG exists.
- **Add a language:** create `translations/<lang>/` with a file per level (`ja`, `es`, `ko`, or `vi`). A file can
  hold only a `title` and `"phrases": {}`; that level then shows "Coming soon" with a translated title.
- **Add, reorder, or resize a level:** add `levels/<level-id>.json` and list its id in one section of
  `levels.json`. Levels are numbered in path order across all sections, and a level can hold any number of concepts (the tests keep it between 4 and 12).
- **Pick a level's icon:** use a name from `src/data/levelIcons.ts`. For a new one, add its Fluent Emoji SVG to
  `src/assets/fluent-emoji/`, then its name to that list and to `schema/level.schema.json`.
- **Move a concept to another level:** move its entry between level files, and its phrase between the matching
  translation files (the loader names each one to move).

Invalid content fails `npm test` and `npm run build` with the file name, e.g. a typo'd field, a slug used twice, a
translation for a slug that isn't in that level, or a level file missing from `levels.json`. Progress is stored by
card id (from the slug only), so moving a concept to another level keeps its progress; renaming a slug resets it.

## Cat photos

Each card shows `public/cats/<concept id>.jpg`, a pre-sized copy of its hand-picked `photo` from
[TheCatAPI](https://thecatapi.com) (`{ source: 'thecatapi', id }`) or [Unsplash](https://unsplash.com)
(`{ source: 'unsplash', id, by }`, `by` being the photographer; stored with its English entry in
`content/levels/<level-id>.json`). The JPEGs and `public/cats/sources.json` are committed and served as plain static
files: Next Image Optimization is off (`images: { unoptimized: true }` in `next.config.ts`), so Vercel Image
Optimization (Hobby: 5K transformations/month) is never used, and `/cats/*` is sent with
`Cache-Control: public, max-age=604800, stale-while-revalidate=2592000`.

If a local file is missing or broken, a TheCatAPI card falls back to its photo straight from `cdn2.thecatapi.com`
(unoptimized; resolved at build time with `GET /v1/images/{id}`, no key needed, and cached), then to a placeholder.
The app never searches TheCatAPI.

### Picking photos (local admin script)

Photos are chosen by eye with `scripts/photos.mts`. Add your key to `.env.local` (git-ignored):

```bash
THECATAPI_KEY=<key from thecatapi.com>
```

The easiest way is the curation UI: `npm run photos -- curate`, then open http://localhost:4321. Pick a card on the
left, browse photos (Shuffle, ◀ ▶ through the catalog), click one or preview one by id, add an optional note, and
**Approve**. Approving writes `photo` (with the note as `photo.note`) into the concept's entry in
`content/levels/<level-id>.json`, formatted with Prettier.

To use an Unsplash photo instead, press **Search Unsplash** (it opens unsplash.com with a search for the card), download a
free photo (not Unsplash+), keep its file name (`<photographer>-<id>-unsplash.jpg`) and drop it on the page. **Approve**
then writes `photo` and the resized JPEG together, so there is no `download` step. We don't use the Unsplash API, because
its guidelines require loading photos from Unsplash's servers, and LingoCat needs its own copies to work offline.

The search box filters the cards by word (English, Japanese or reading), unit or section. If the git-ignored
`.vocab/worklist.csv` exists, words of later sections are listed too. They have no cards yet, so their photos wait in
`.vocab/photos.json` and `.vocab/photos/` until their section is drafted. A chosen photo stays selected while you switch
cards, so you can give it to another word; after saving, you're back on the card you were working on.
**Save for later** keeps a photo that has no word yet, with a note saying what it could be for
(`.vocab/saved-photos.json`).

To browse without the UI, `npm run photos -- browse --limit 50 --order ASC --page 0` writes a gallery to
`.photos/browse.html` (click a photo to copy its id, then preview it by id in the curate UI).

### Downloading photos

After approving a photo, download it into `public/cats/`:

```bash
npm run photos -- download                # missing files and re-picked photos only
npm run photos -- download --only <slug>  # just one concept
npm run photos -- download --force        # re-download every photo
```

It looks up each concept's `photo` on TheCatAPI (no key needed), resizes it to at most 800px wide (`fit: 'inside'`,
no crop), encodes a progressive mozjpeg of at most 120KB (stepping the quality down until it fits), and writes
`public/cats/<concept id>.jpg`, plus `public/cats/sources.json`, which maps each concept id to the TheCatAPI photo id
its file was made from. Without `--force` it only fetches files that are missing or whose `photo.id` changed since the
last download. It prints each file's size and the total, and exits non-zero if any concept failed. Commit the JPEGs
and `sources.json`.

`src/data/cards.test.ts` (run by `npm test` and CI) fails if any concept lacks its JPEG, a file is over 120KB, the
photos average over 50KB, `public/cats/` holds anything other than concept JPEGs and `sources.json`, or
`sources.json` doesn't match a concept's `photo.id`. So for a new or re-picked concept: curate →
`npm run photos -- download` → commit.

## Account sync

Signing in is optional. Signed out, the app works only from `localStorage`. Signed in, the app still reads and writes
`localStorage` first (so it stays instant and works offline), and `src/lib/sync/syncEngine.ts` syncs in the
background: it pulls and merges on sign-in, on page load, when the tab regains focus, and when the device comes back
online, and pushes local changes about 2 seconds after you make them. Failed syncs retry on their own (after 5 s,
then doubling up to 5 minutes).

**Conflicts** are resolved per card (`src/lib/sync/merge.ts`, mirrored by the `merge_progress` SQL function so the
server agrees; `src/lib/sync/mergeRuleCases.ts` holds the cases both are tested against): a reviewed card beats one
only opened in Learn mode, then the more recent review wins, then the one with more reviews. Settings (language pair,
reading toggle) stay per device.

**Reset progress** while signed in clears the account. Resets are counted (a _reset epoch_), not timed, so device
clocks don't matter: a device that last synced before a reset drops its local copy on its next sync, and the server
refuses uploads made against an older epoch, so an offline device can't bring the old progress back. Unsynced reviews
on that device are discarded along with it. A reset made while offline is remembered (`lingocat:sync`) and sent
before anything else, even after a reload.

**Accounts:** signing out keeps this device's progress as guest data, after giving unsent changes a few seconds to
upload. Signing back in to the same account merges anything studied meanwhile. Signing in to a _different_ account
replaces this device's progress with that account's: progress is never copied from one account into another. A
device that has never been signed in uploads its guest progress to the first account that signs in.

### Supabase setup

This is the production project. For local work, use the [local stack](#local-supabase-dev-environment) instead.

1. **Provision:** `vercel integration add supabase` (free plan) connects a Supabase project to the Vercel project and
   adds its env vars. The env vars belong to the Marketplace store (`lingo-cat-db`), and the dashboard can't change
   an existing connection's environments, so connect it to **Production and Development only** (not Preview, so
   every preview, including `dev`, stays guest-only) from the CLI:

    ```bash
    vercel integration resource disconnect lingo-cat-db lingo-cat
    vercel integration resource connect lingo-cat-db lingo-cat -e production -e development
    ```

   A (re)connect adds _every_ store variable to each connected target. Production should hold only the
   `NEXT_PUBLIC_SUPABASE_*` vars: the service-role/secret keys, the JWT secret, and the `POSTGRES_*` connection strings
   give full database access, and every build would see them. So after connecting, run
   `vercel env rm <NAME> production` for each other `SUPABASE_*` and `POSTGRES_*` var, and
   `vercel env rm <NAME> development` for each of them except `POSTGRES_URL_NON_POOLING` (check with
   `vercel env ls`). Development keeps only the `NEXT_PUBLIC_SUPABASE_*` vars and `POSTGRES_URL_NON_POOLING`, so
   `vercel env pull .env.prod.local` feeds `npm run db:verify:prod` without writing the service-role key or JWT
   secret to disk.
2. **Schema:** apply `supabase/migrations/` with
   `npx supabase db push --remote=<prod POSTGRES_URL_NON_POOLING>` (without `--remote` it targets the local stack).
   If you run the files in the Supabase SQL editor instead, record them afterwards with
   `npx supabase migration repair --status applied <version>... --remote=<prod POSTGRES_URL_NON_POOLING>`, or a
   later `db push` will try to apply them again. Then `npm run db:verify:prod` to check the functions and policies (it runs in a transaction
   that is rolled back, and verifies the server certificate against `supabase/prod-ca-2021.crt`, Supabase's public
   root CA). Clients can only read their rows; all writes go through `merge_progress` and `reset_progress`. Later
   schema changes follow the migration flow in [Release flow and CI](#release-flow-and-ci).
3. **Auth URLs** (Supabase dashboard → Authentication → URL Configuration): set **Site URL** to
   `https://lingo-cat.vercel.app` and add only one **Redirect URL**: `https://lingo-cat.vercel.app/**`. Local
   sign-in goes to the local stack (configured in `supabase/config.toml`), so production doesn't need
   `http://localhost:3000/**`. Don't add wildcard `*.vercel.app` patterns: anyone can create a Vercel project whose
   domain matches one, and a matching redirect lets them finish a sign-in link sent to someone else.
4. **Google sign-in:** in Google Cloud Console create an OAuth client (type _Web application_) with the authorized
   redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then paste its client ID and secret into
   Supabase → Authentication → Sign In / Providers → Google and enable it.
5. **Email links** work out of the box with Supabase's built-in mailer, which is rate-limited (a few emails per hour).
   Add custom SMTP under Authentication → Emails before inviting more people.

## Deploy

LingoCat deploys to [Vercel](https://vercel.com) as a plain Next.js app. Import the repo and keep the defaults.
`main` deploys Production (`lingo-cat.vercel.app`) and every other branch a Preview; the `dev` branch's Preview is
the staging step of the [release flow](#release-flow-and-ci). The only production environment variables are
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Preview has none, so previews are guest-only
(see _Supabase setup_). `THECATAPI_KEY` is only for local curation, and photo
lookups by id work without a key. `next.config.ts` includes `content/**/*.json` in the deployment, turns off Image
Optimization (`images: { unoptimized: true }`), and sets the `/cats/*` cache header and the security headers. Its
Content-Security-Policy only lets the browser connect to the app itself and the Supabase URL (its `img-src` also
allows `cdn2.thecatapi.com` for the photo fallback), so add any new external origin there.
