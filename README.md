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

## Cat photos (TheCatAPI)

Each card shows `public/cats/<concept id>.jpg` when that file exists. Otherwise it shows a hand-picked
[TheCatAPI](https://thecatapi.com) photo that matches the phrase: its `catImageId`, stored beside the phrase in
`src/data/cards.ts`. At build time the app resolves each id with `GET /v1/images/{id}` (no key needed) and caches
the result; if TheCatAPI is unreachable, cards show a placeholder. The app never searches TheCatAPI.

### Picking photos (local admin script)

TheCatAPI has no keyword search, so photos are chosen by eye with `scripts/catapi.mts`. It needs a free key from
[thecatapi.com](https://thecatapi.com) in `.env.local` (git-ignored): `THECATAPI_KEY=<your key>`.

The easiest way is the curation UI: `npm run catapi -- curate`, then open http://localhost:4321. Pick a card on the
left, click a candidate photo (Shuffle for random ones, ◀ ▶ to page through the catalog, or preview an id), add an
optional note, and **Approve**. Approving bookmarks the photo under `sub_id` `phrase-<slug>` and writes `catImageId`
(plus the note as a comment) into `src/data/cards.ts`.

The same steps are available as commands:

```bash
npm run catapi -- browse --limit 50 --order ASC --page 0   # gallery at .catapi/browse.html (click to copy an id)
npm run catapi -- favourite water-please adk               # bookmark under sub_id "phrase-water-please"
npm run catapi -- sync                                     # bookmark every catImageId in cards.ts
npm run catapi -- status                                   # compare bookmarks with cards.ts
```

Then set `catImageId` on the concept in `src/data/cards.ts`.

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
