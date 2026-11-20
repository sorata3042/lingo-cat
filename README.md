# LingoCat

Learn phrases with funny cat photos and spaced repetition. Each card pairs a cat photo with a phrase, and
[FSRS](https://github.com/open-spaced-repetition/ts-fsrs) decides when you see it again. Pick any language you speak
and any language you're learning from English, 日本語, Español, 한국어 and Tiếng Việt. Phrases are always in their own
script. There is no romaji: Japanese uses hiragana furigana as its reading aid.

## Features

- **Language pair switcher:** "I speak" → "I'm learning" dropdowns with a swap button. Progress is kept separately
  for each pair.
- **Level path:** one vertical list of levels, all unlocked. Each level has **Learn** and **Quiz**, and a **Review
  All Due** button at the top runs every card that is due.
- **Learn mode:** steps through a level's cards: cat photo, target phrase, optional reading aid, translation.
- **Quiz mode:** three recognition games: _Cat-to-Phrase_ (pick the target phrase), _Reading Recognition_ (pick the
  correct furigana, for languages with a reading aid) and _Phrase-to-Meaning_ (pick the matching cat and
  translation).
- **Stats bar:** cards due for review and mastered cards (for the active pair).
- **Offline-first:** everything is saved in your browser's `localStorage` (`lingocat:progress`, `lingocat:settings`,
  plus `lingocat:sync` once you sign in), so no account is needed.
- **Sync across devices (optional):** sign in with Google or an emailed link to keep your progress on all your
  devices. Signing in merges this device's progress into your account (see [Account sync](#account-sync)).

### Keyboard shortcuts

| Key       | Action                               |
| --------- | ------------------------------------ |
| `1` – `4` | Choose a quiz answer                 |
| `Enter`   | Next card / continue                 |
| `F`       | Show or hide furigana / reading aids |
| `Esc`     | Leave the current session            |

### Content status

24 concepts in 3 levels of 8: _Cat Greetings & Basics_, _Lost Cat Travel_, _Hungry Cat Cafe_.

| Language   | Greetings | Travel | Cafe |
| ---------- | :-------: | :----: | :--: |
| English    |     ✓     |   ✓    |  ✓   |
| 日本語     |     ✓     |   ✓    |  ✓   |
| Español    |     ✓     |   —    |  —   |
| Tiếng Việt |     ✓     |   —    |  —   |
| 한국어     |     —     |   —    |  —   |

Cards that are missing a translation are hidden for that pair. A level with no cards for the pair is shown as
"Coming soon".

## Getting started

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). Without Supabase env vars the app runs in guest mode (no
**Sign in** button). To work on sync locally, pull them with `vercel env pull .env.development.local` (not
`.env.local`, which would overwrite `THECATAPI_KEY`).

| Script                 | What it does                                   |
| ---------------------- | ---------------------------------------------- |
| `npm run dev`          | Start the dev server                           |
| `npm run build`        | Production build (also validates `content/`)   |
| `npm start`            | Serve the production build                     |
| `npm run lint`         | ESLint                                         |
| `npm test`             | Run the Vitest suite once                      |
| `npm run test:watch`   | Run Vitest in watch mode                       |
| `npm run format`       | Format everything with Prettier                |
| `npm run format:check` | Check formatting without writing               |
| `npm run catapi -- …`  | Cat photo curation tools (see _Cat photos_)    |
| `npm run db:verify`    | Check the sync SQL against the database        |

`npm run catapi` and `npm run db:verify` run TypeScript (`.mts`) directly with Node, so they need Node 22.18 or
newer.

## Tech stack

- [Next.js 16](https://nextjs.org) App Router with Cache Components, React 19, strict TypeScript
- Tailwind CSS v4 and [lucide-react](https://lucide.dev) icons
- [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) for scheduling
- [Supabase](https://supabase.com) (Auth + Postgres with row-level security) for optional account sync, provisioned
  through the Vercel Marketplace
- Vitest for unit tests, Prettier for formatting (4-space indents, single quotes)

## Project structure

```
content/              syllabus as JSON (see "Content" below)
scripts/catapi*       local cat photo curation tool (TheCatAPI)
supabase/migrations/  database schema for account sync (tables, RLS policies, merge functions)
src/
  app/                Next.js routes (page.tsx loads the content on the server)
  components/         UI: LingoCatApp, LanguageSwitcher, LevelPath, LearnSession, QuizSession, AccountMenu, …
  data/               content loader and validation (content.ts), server-only cards.ts, languages.ts
  hooks/              useLingoCat (app state), useAccount (sign-in and sync status), useHotkeys
  lib/                pure logic: srs.ts (FSRS), quiz.ts, pair.ts; storage.ts and store.ts
                      (localStorage); catApi.ts and catImages.ts (photo lookup)
  lib/sync/           account sync: merge.ts (pure conflict rules), syncEngine.ts, Supabase client and auth
  types/card.ts       data model: ConceptCard, LocalizedPhrase, UserPairProgress, …
```

## Content (levels and cards)

All learning content lives in `content/` as JSON, loaded and validated at build time by `src/data/content.ts`.
English is the required baseline; every other language is a set of translation files that mirror the levels:

```
content/
  levels.json                            level ids in path order: ["greetings", "travel", "cafe"]
  levels/<level-id>.json                 English: { title, concepts: [{ slug, text, photo }, ...] }
  translations/<lang>/<level-id>.json    one language: { title, phrases: { <slug>: { text, readingText, ... } } }
  schema/                                JSON Schemas (VS Code autocomplete and validation)
```

- **Add a concept:** add `{ slug, text, photo }` to its level in `levels/<level-id>.json` (kebab-case slug, unique
  across levels; the card id becomes `<slug>-cat-01`), then add its phrase to each language's
  `translations/<lang>/<level-id>.json` as translations arrive. Until then it just isn't shown for that language.
- **Add a language:** create `translations/<lang>/` with a file per level (`ja`, `es`, `ko` or `vi`). A file can
  hold only a `title` and `"phrases": {}`; that level then shows "Coming soon" with a translated title.
- **Add, reorder or resize a level:** add `levels/<level-id>.json` and list its id in `levels.json`. A level's number
  is its position there, and it can hold any number of concepts (the tests keep it between 4 and 12).
- **Move a concept to another level:** move its entry between level files, and its phrase between the matching
  translation files (the loader names each one to move).

Invalid content fails `npm test` and `npm run build` with the file name, e.g. a typo'd field, a slug used twice, a
translation for a slug that isn't in that level, or a level file missing from `levels.json`. Progress is stored by
card id (from the slug only), so moving a concept to another level keeps its progress; renaming a slug resets it.

## Cat photos (TheCatAPI)

Each card shows `public/cats/<concept id>.jpg` when that file exists. Otherwise it shows its hand-picked
[TheCatAPI](https://thecatapi.com) `photo` (`{ source: 'thecatapi', id }`), stored with its English entry in
`content/levels/<level-id>.json` and resolved at build time with `GET /v1/images/{id}` (no key needed) and cached.
If a photo can't be resolved, the card shows a placeholder. The app never searches TheCatAPI.

### Picking photos (local admin script)

Photos are chosen by eye with `scripts/catapi.mts`. Add your key to `.env.local` (git-ignored):

```bash
THECATAPI_KEY=<key from thecatapi.com>
```

The easiest way is the curation UI: `npm run catapi -- curate`, then open http://localhost:4321. Pick a card on the
left, browse photos (Shuffle, ◀ ▶ through the catalog), click one or preview one by id, add an optional note, and
**Approve**. Approving writes `photo` (with the note as `photo.note`) into the concept's entry in
`content/levels/<level-id>.json`, formatted with Prettier.

To browse without the UI, `npm run catapi -- browse --limit 50 --order ASC --page 0` writes a gallery to
`.catapi/browse.html` (click a photo to copy its id, then preview it by id in the curate UI).

## Account sync

Signing in is optional. Signed out, the app works only from `localStorage`. Signed in, the app still reads and writes
`localStorage` first (so it stays instant and works offline), and `src/lib/sync/syncEngine.ts` syncs in the
background: it pulls and merges on sign-in, on page load, when the tab regains focus and when the device comes back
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

1. **Provision:** `vercel integration add supabase` (free plan) connects a Supabase project to the Vercel project and
   adds its env vars. The app uses only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, so
   remove the rest from Production and Preview (`vercel env rm <NAME> production`): the service-role/secret keys,
   the JWT secret and the `POSTGRES_*` connection strings give full database access, and every build would see
   them. Keep `POSTGRES_URL_NON_POOLING` in Development only, for `npm run db:verify`.
2. **Schema:** run each file in `supabase/migrations/` in order in the Supabase SQL editor (or with
   `supabase db push`), then `npm run db:verify` to check the functions and policies (it runs in a transaction that
   is rolled back, and verifies the server certificate against `supabase/prod-ca-2021.crt`, Supabase's public root
   CA). Clients can only read their rows; all writes go through `merge_progress` and `reset_progress`.
3. **Auth URLs** (Supabase dashboard → Authentication → URL Configuration): set **Site URL** to
   `https://lingo-cat.vercel.app` and add only these **Redirect URLs**: `http://localhost:3000/**` and
   `https://lingo-cat.vercel.app/**`. Don't add wildcard `*.vercel.app` patterns: anyone can create a Vercel
   project whose domain matches one, and a matching redirect lets them finish a sign-in link sent to someone else.
   To test sign-in on a preview, add that deployment's exact URL temporarily.
4. **Google sign-in:** in Google Cloud Console create an OAuth client (type _Web application_) with the authorized
   redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then paste its client ID and secret into
   Supabase → Authentication → Sign In / Providers → Google and enable it.
5. **Email links** work out of the box with Supabase's built-in mailer, which is rate-limited (a few emails per hour).
   Add custom SMTP under Authentication → Emails before inviting more people.

## Deploy

LingoCat deploys to [Vercel](https://vercel.com) as a plain Next.js app. Import the repo and keep the defaults. The
only production environment variables are `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
(without them the app is guest-only; see _Supabase setup_). `THECATAPI_KEY` is only for local curation, and photo
lookups by id work without a key. `next.config.ts` includes `content/**/*.json` in the deployment, allows images
from `cdn2.thecatapi.com`, and sets the security headers. Its Content-Security-Policy only lets the browser connect
to the app itself and the Supabase URL, so add any new external origin there.
