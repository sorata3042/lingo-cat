# lingo-cat
Language learning app using SRS &amp; meme cat images

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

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

Topics (the UI's **Topic** dropdown, or `--category <id>`) map to TheCatAPI's `category_ids`: 1 hats, 2 space,
4 sunglasses, 5 boxes, 7 ties, 14 sinks, 15 clothes. TheCatAPI currently ignores this filter (`/v1/categories` is
empty and images carry no categories), so results stay random; the UI says so until the API returns topics again.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
