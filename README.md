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
- **Stats bar:** cards due for review, mastered cards (for the active pair) and your daily streak.
- **Offline-first:** everything is saved in your browser's `localStorage` (`lingocat:progress`, `lingocat:settings`,
  `lingocat:activity`). There are no accounts and no backend.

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

Then open [http://localhost:3000](http://localhost:3000).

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

`npm run catapi` runs TypeScript (`.mts`) directly with Node, so it needs Node 22.18 or newer.

## Tech stack

- [Next.js 16](https://nextjs.org) App Router with Cache Components, React 19, strict TypeScript
- Tailwind CSS v4 and [lucide-react](https://lucide.dev) icons
- [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) for scheduling
- Vitest for unit tests, Prettier for formatting (4-space indents, single quotes)

## Project structure

```
content/              syllabus as JSON (see "Content" below)
scripts/catapi*       local cat photo curation tool (TheCatAPI)
src/
  app/                Next.js routes (page.tsx loads the content on the server)
  components/         UI: LingoCatApp, LanguageSwitcher, LevelPath, LearnSession, QuizSession, …
  data/               content loader and validation (content.ts), server-only cards.ts, languages.ts
  hooks/              useLingoCat (app state), useHotkeys
  lib/                pure logic: srs.ts (FSRS), quiz.ts, pair.ts, stats.ts; storage.ts and store.ts
                      (localStorage); catApi.ts and catImages.ts (photo lookup)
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

## Deploy

LingoCat deploys to [Vercel](https://vercel.com) as a plain Next.js app. Import the repo and keep the defaults. There
is no backend, and production needs no environment variables: `THECATAPI_KEY` is only for local curation, and photo
lookups by id work without a key. `next.config.ts` includes `content/**/*.json` in the deployment and allows images
from `cdn2.thecatapi.com`.
