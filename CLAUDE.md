# CLAUDE.md — LingoCat (Visual Mnemonic Language Learning App)

## Project Overview
Build **LingoCat**, a fast, responsive web application inspired by Memrise's *CatSpanish* that pairs humorous cat visuals with spaced-repetition active recall mini-games.

- **Bidirectional Multi-Language Architecture:** Users can select any **Source Language ("I speak")** and **Target Language ("I'm learning")** pair (e.g., `EN → JA`, `VI → JA`, `JA → KO`, `VI → ES`) across **English (`en`)**, **Japanese (`ja`)**, **Spanish (`es`)**, **Korean (`ko`)**, and **Vietnamese (`vi`)**.
- **Strict Rule — Zero Romaji:** Never include romaji anywhere in the schema, UI, or seed data. Only use native scripts and script-specific reading aids (such as Japanese hiragana furigana).

---

## Tech Stack (Zero-DevOps / Fast-Ship)
- **Framework:** Next.js 16 (App Router) with strict **TypeScript**
- **Styling:** Tailwind CSS v4 + `lucide-react` icons (clean, playful, mobile-first card UI). **Blue** is the accent color (`blue-*` utilities); the header shows the "LingoCat" text title only (no logo badge).
  - **CatSpanish homage:** a textured blue band (`blue-600`) at the top of every screen (the Learn/quiz photo frame, or the home language-switcher card, straddles its bottom edge), stacked full-width blue answer buttons, green for the Enter/advance button ("Got it", "Take the Quiz", "Quiz again") and correct answers, a thin yellow-on-blue progress bar fixed at the bottom of sessions, and the Nunito font.
- **Formatting:** Prettier (`.prettierrc.json`): **4-space indents**, single quotes, semicolons, trailing commas, 120-char lines. Run `npm run format` / `npm run format:check`.
- **Spaced Repetition (SRS):** `ts-fsrs` persisted in `localStorage` via a clean repository abstraction (`src/lib/storage.ts`), keyed per language pair (`${sourceLang}->${targetLang}:${cardId}`).
  - Unversioned storage keys: `lingocat:progress`, `lingocat:settings` (`showReading`, `sourceLang`, `targetLang`), `lingocat:sync` (sync bookkeeping: `userId`, `resetEpoch`, `resetPending`). No legacy migrations and no automatic clearing of other keys.
- **Account Sync (optional):** Supabase (Auth + Postgres with RLS), provisioned via the Vercel Marketplace; env `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (none set → guest-only, no account UI). Sign-in with Google or email magic link (PKCE, client-side only: no API routes or server cookies, so `/` stays static). localStorage stays the source the UI reads; `src/lib/sync/syncEngine.ts` pulls/merges/pushes in the background. Progress syncs; settings stay per device.
  - Merge rule (`src/lib/sync/merge.ts`, mirrored by SQL `merge_progress` — keep them identical): reviewed (`repetitions > 0`) beats introduced-only, then newer `lastReviewedAt`, then more `repetitions`. Cases live in `src/lib/sync/mergeRuleCases.ts`, run by `merge.test.ts` and against SQL by `npm run db:verify`.
  - Resets use a counter, never clocks: `user_state.reset_epoch` increments on reset; a device whose last-synced epoch is older drops its local copy, and `merge_progress(entries, expected_epoch)` rejects stale pushes (SQLSTATE `LC409` → `StaleEpochError`). A reset made while signed in is persisted (`resetPending`) and sent before any other sync step.
  - Local progress belongs to the account in `lingocat:sync` `userId`: signing in to a different account replaces local progress and never uploads it; a never-synced device adopts its guest progress into the first account. Sign-out tries `flushNow` (bounded wait) first. Failures retry with exponential backoff.
  - Schema lives in `supabase/migrations/` (timestamped files, applied in order); update the hand-written `Database` type in `src/lib/sync/supabaseClient.ts` with any schema change, and run `npm run db:verify`.
  - Clients may only `select` their own rows; every write goes through `merge_progress`/`reset_progress` (`security definer`, `search_path = ''`, every statement pinned to `auth.uid()`, max 20000 progress rows per user → SQLSTATE `LC413`). Never add insert/update/delete policies or grants.
  - Vercel env vars: only `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Production/Preview (plus `POSTGRES_URL_NON_POOLING` in Development for `db:verify`). Never keep the service-role/secret key, JWT secret or `POSTGRES_*` there. Supabase Auth redirect URLs: exact origins only, no `*.vercel.app` wildcards.
  - Security headers (CSP etc.) live in `next.config.ts`; add any new browser-side origin to its CSP.
- **Audio:** None required (focus strictly on visual mnemonics and reading/meaning recognition).
- **Images:** Static cat images in `/public/cats/` mapped via `imageUrl`. Missing files fall back to the concept's hand-picked `photo` (stored with its English entry in `content/levels/<level-id>.json`), then a placeholder. Photos come from [TheCatAPI](https://thecatapi.com) only (`{ source: 'thecatapi', id }`, resolved via `GET /v1/images/{id}` in `src/lib/catImages.ts`). The app never searches it: photos are picked offline with `npm run catapi -- curate` (`scripts/catapi.mts`; local browser UI that writes picks straight into the level files; key `THECATAPI_KEY` in `.env.local`). Pin a `photo` for every new concept.
- **Deployment Target:** Vercel. The only external backend is the optional Supabase project for account sync; the app must keep working fully without it.

---

## Core Data Schema (`src/types/card.ts`)
Use a concept-centric data model so adding a new language translation automatically unlocks all pairwise combinations without duplicating cards:

```typescript
export type LanguageCode = 'en' | 'ja' | 'es' | 'ko' | 'vi';

export interface LocalizedPhrase {
  text: string;                  // Native script (e.g., "お腹が空きました" | "Tengo hambre" | "Tôi đói bụng")
  readingText?: string | null;   // Script-specific reading aid ONLY (e.g., Hiragana "おなかがすきました" for JA — NO romaji)
  readingDistractors?: string[]; // Look-alike reading options for recognition quizzes
}

export interface ConceptCard {
  id: string;                    // e.g., "hungry-cat-01"
  level: number;                 // Continuous vertical path: 1, 2, 3... (position in content/levels.json)
  levelTitle: Partial<Record<LanguageCode, string>>;
  imageUrl: string;
  photo?: CatPhoto | null;      // Hand-picked photo shown when the local image is missing:
                                 //   { source: 'thecatapi'; id }
                                 //   (+ optional curator `note`, never shown in the app)

  // Keyed by language code — enables ANY source -> target pair
  translations: Partial<Record<LanguageCode, LocalizedPhrase>>;
}

export type PairKey = `${LanguageCode}->${LanguageCode}`;

export interface UserPairProgress {
  pairKey: PairKey;              // e.g., "en->ja" or "vi->ja"
  cardId: string;
  dueDate: string;               // ISO timestamp
  intervalDays: number;
  easeFactor: number;            // Holds FSRS difficulty (FSRS has no SM-2 ease factor)
  repetitions: number;
  lastReviewedAt: string;
  lapses: number;                // Times forgotten after being learned
  fsrs: SerializedFsrsCard;      // Full ts-fsrs state (JSON-safe), source of truth for scheduling
}
```

Pair-specific views are resolved in `src/lib/pair.ts`: `PairCard` bundles a concept's id, level, image, and source/target phrases for the active pair.

---

## Core Features & User Flow

### 1. Bidirectional Language Bar & Level Path (`src/app/page.tsx`)
- **Language Pair Switcher:** Top header with two dropdowns (`I speak: [Language]` → `I'm learning: [Language]`) and a **Swap (`⇄`)** button between them. Options show each language's **native name only** (English, 日本語, Español, 한국어, Tiếng Việt); target options with no cards for the current source get a `(soon)` suffix. Picking the same language on both sides swaps the pair.
- **Dynamic Pair Filtering:** Filter levels/cards cleanly to concepts that have translations available for both `sourceLang` and `targetLang`. Levels with no cards for the pair appear at the end of the path with a `"Coming soon for this pair"` badge; a pair with no cards at all shows an empty state with the badge and suggested target languages.
- **Stats Bar:** **Due for Review** count and **Mastered Cards** count (scoped to the active language pair). No daily streak.
- **Global Reading / Furigana Toggle (`F` shortcut):** Switch to show/hide `readingText` across the app. Labeled "Furigana" for Japanese; hidden when the target language has no reading aids.
- **Continuous Vertical Level Path:** A single vertical progression of bite-sized levels of varying size (no nested chapters or sub-menus). All available levels are unlocked immediately for easy exploration, showing completion progress bars and two buttons per level: **"Learn (n)"** (the level's card count for the pair) and **"Quiz"**, plus a top **"Review All Due"** button.

### 2. Visual Mnemonic Discovery ("Learn" Mode)
- Steps through the 8 cards in the selected level one by one.
- Displays the humorous cat photo (no caption), target language `text` (large, crisp font), toggleable `readingText` (furigana/kana), and source language `text` (natural translation). No grammar tips or literal breakdowns.
- Navigation: the green "Got it" button advances (on the last card it shows the "Level N learned!" screen with a green "Take the Quiz" (`Enter`) button and a "Back to path" link); "Back" is a small text link; `←`/`→` also work.
- No per-card counter text ("Card 1 of 8"); progress is shown by the session header's progress bar.

### 3. Active Recall Quiz Engine ("Test" Mode)
Support 3 visual/reading recognition mini-games (no audio, handwriting, or romaji):
1. **Cat-to-Phrase Match:** Show the cat image + source language prompt; choose the correct target language phrase from 4 options (keyboard shortcuts `1`–`4`).
2. **Reading Recognition (When `readingText` exists, e.g., Japanese Kanji):** Show the target phrase without `readingText`; choose the correct reading from 4 options (using `readingDistractors`). Fallback to **Phrase-to-Meaning Match** if the target language has no `readingText`.
3. **Phrase-to-Meaning Match:** Show the target phrase (respecting the global reading toggle); user selects the matching cat image + source language translation from 4 options.

### 4. Content (`content/`)
- Content is JSON, not code, with **English as the required baseline**: `content/levels.json` lists level ids in path order (level number = position); `content/levels/<level-id>.json` holds the English title and concepts in teaching order (`{ slug, text, photo }`, any number per level, tests keep 4–12, slugs unique across levels); `content/translations/<lang>/<level-id>.json` (`ja`, `es`, `ko`, `vi`) holds that language's optional `title` and `phrases` keyed by slug. A missing phrase just hides the card for that language; title-only files (`"phrases": {}`) give "Coming soon" levels a translated title. JSON Schemas in `content/schema/` give editor autocomplete.
- `src/data/content.ts` loads and validates it (pure `buildContent` + fs `loadContent`; runtime imports limited to `node:` so the catapi scripts run it with plain Node). Invalid content throws a `ContentError` naming the file, failing tests and `next build`. Every concept file must be in exactly one level.
- `src/data/cards.ts` exports `LEVELS` and `CONCEPTS` and is **server-only**: `src/app/page.tsx` passes `concepts` to the client `LingoCatApp` as a prop. `next.config.ts` traces `content/**/*.json` for Vercel.
- Seed syllabus: **24 high-utility concepts** in **3 levels of 8**:
  - **Level 1 (`Cat Greetings & Basics`):** Hello, Thank you, Excuse me, Yes, No, Please, I don't understand, Good morning.
  - **Level 2 (`Lost Cat Travel`):** Where is the station?, Toilet, Help!, Left, Right, Ticket, Train, How much is it?
  - **Level 3 (`Hungry Cat Cafe`):** Water please, Coffee, Delicious!, I'm hungry, Check please, Menu, Spicy, Delicious fish.
- Fully populate **English (`en`)** and **Japanese (`ja`)** for all 24 concepts (with accurate hiragana `readingText` and `readingDistractors`), plus **Vietnamese (`vi`)** and **Spanish (`es`)** translations for Level 1 so bidirectional switching (`EN→JA`, `VI→JA`, `VI→ES`, `JA→EN`) works immediately out of the box.
- Concept ids follow `${slug}-cat-01` (slug = concept file name; progress is keyed by id, so renaming a file resets its progress); images live at `/public/cats/${id}.jpg` (a placeholder renders until the file exists).
---

## Code Quality & Architecture Rules
- Keep components modular under `src/components/` (`LanguageSwitcher.tsx`, `LevelPath.tsx`, `LearnSession.tsx`, `QuizSession.tsx`).
- Isolate all SRS scheduling logic in `src/lib/srs.ts` with pure, unit-testable functions; keep pair resolution in `src/lib/pair.ts` and quiz generation in `src/lib/quiz.ts` (also pure, with injected randomness).
- Keep sync in `src/lib/sync/`: pure merge rules in `merge.ts`, backend access only behind the `RemoteSyncApi` interface (`remote.ts`; Supabase implementation in `supabaseRemote.ts`) and persisted bookkeeping behind `SyncMetaStore` (`syncMeta.ts`), so `syncEngine.ts` is tested with in-memory fakes.
- Support full keyboard navigation (`1`–`4` for answers, `Enter` to advance, `F` to toggle reading aid, `Esc` to exit a session).
- Format with Prettier (4-space indents) before committing.
- Ensure zero TypeScript `any` types, zero romaji anywhere in the codebase, and clean, mobile-first responsive styling.
