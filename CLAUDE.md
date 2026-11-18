# CLAUDE.md — LingoCat (Visual Mnemonic Language Learning App)

## Project Overview
Build **LingoCat**, a fast, responsive web application inspired by Memrise's *CatSpanish* that pairs humorous cat visuals with spaced-repetition active recall mini-games.

- **Bidirectional Multi-Language Architecture:** Users can select any **Source Language ("I speak")** and **Target Language ("I'm learning")** pair (e.g., `EN → JA`, `VI → JA`, `JA → KO`, `VI → ES`) across **English (`en`)**, **Japanese (`ja`)**, **Spanish (`es`)**, **Korean (`ko`)**, and **Vietnamese (`vi`)**.
- **Strict Rule — Zero Romaji:** Never include romaji anywhere in the schema, UI, or seed data. Only use native scripts and script-specific reading aids (such as Japanese hiragana furigana).

---

## Tech Stack (Zero-DevOps / Fast-Ship)
- **Framework:** Next.js 16 (App Router) with strict **TypeScript**
- **Styling:** Tailwind CSS v4 + `lucide-react` icons (clean, playful, mobile-first card UI). **Blue** is the accent color (`blue-*` utilities); the header shows the "LingoCat" text title only (no logo badge).
- **Formatting:** Prettier (`.prettierrc.json`): **4-space indents**, single quotes, semicolons, trailing commas, 120-char lines. Run `npm run format` / `npm run format:check`.
- **Spaced Repetition (SRS):** `ts-fsrs` persisted in `localStorage` via a clean repository abstraction (`src/lib/storage.ts`), keyed per language pair (`${sourceLang}->${targetLang}:${cardId}`).
  - Unversioned storage keys: `lingocat:progress`, `lingocat:settings` (`showReading`, `sourceLang`, `targetLang`), `lingocat:activity`. No legacy migrations and no automatic clearing of other keys.
- **Audio:** None required (focus strictly on visual mnemonics and reading/meaning recognition).
- **Images:** Static cat images in `/public/cats/` mapped via `imageUrl`. Missing files fall back to the concept's hand-picked, subject-matching [TheCatAPI](https://thecatapi.com) photo (`catImageId` beside the phrase in `src/data/cards.ts`), resolved to its CDN URL via `GET /v1/images/{id}` (`src/lib/catApi.ts` pure client, `src/lib/catImages.ts` cached server lookup), then to a placeholder. The app never searches TheCatAPI: photos are found and bookmarked offline with `npm run catapi` (`scripts/catapi.mts`; `curate` opens a local browser UI to click and approve photos; favourites use `sub_id` `phrase-<slug>`; needs `THECATAPI_KEY` in `.env.local`). Pin a `catImageId` for every new concept.
- **Deployment Target:** Vercel (zero external backend services required).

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
  level: number;                 // Continuous vertical path: 1, 2, 3... (8 concepts per level)
  levelTitle: Partial<Record<LanguageCode, string>>;
  imageUrl: string;
  catImageId?: string | null;    // Hand-picked TheCatAPI image id (e.g., "3dv"), shown when the local image is missing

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
- **Daily Stats Bar:** **Due for Review** count, **Mastered Cards** count (scoped to the active language pair), and **Daily Streak**.
- **Global Reading / Furigana Toggle (`F` shortcut):** Switch to show/hide `readingText` across the app. Labeled "Furigana" for Japanese; hidden when the target language has no reading aids.
- **Continuous Vertical Level Path:** A single vertical progression of bite-sized **8-card levels** (no nested chapters or sub-menus). All available levels are unlocked immediately for easy exploration, showing completion progress bars and two buttons per level: **"Learn (8)"** and **"Quiz"**, plus a top **"Review All Due"** button.

### 2. Visual Mnemonic Discovery ("Learn" Mode)
- Steps through the 8 cards in the selected level one by one.
- Displays the humorous cat photo (no caption), target language `text` (large, crisp font), toggleable `readingText` (furigana/kana), and source language `text` (natural translation). No grammar tips or literal breakdowns.
- No per-card counter text ("Card 1 of 8"); progress is shown by the session header's progress bar.

### 3. Active Recall Quiz Engine ("Test" Mode)
Support 3 visual/reading recognition mini-games (no audio, handwriting, or romaji):
1. **Cat-to-Phrase Match:** Show the cat image + source language prompt; choose the correct target language phrase from 4 options (keyboard shortcuts `1`–`4`).
2. **Reading Recognition (When `readingText` exists, e.g., Japanese Kanji):** Show the target phrase without `readingText`; choose the correct reading from 4 options (using `readingDistractors`). Fallback to **Phrase-to-Meaning Match** if the target language has no `readingText`.
3. **Phrase-to-Meaning Match:** Show the target phrase (respecting the global reading toggle); user selects the matching cat image + source language translation from 4 options.

### 4. Seed Data (`src/data/cards.ts`)
- Include **24 high-utility concepts** organized into **3 continuous levels (8 concepts each)**:
  - **Level 1 (`Cat Greetings & Basics`):** Hello, Thank you, Excuse me, Yes, No, Please, I don't understand, Good morning.
  - **Level 2 (`Lost Cat Travel`):** Where is the station?, Toilet, Help!, Left, Right, Ticket, Train, How much is it?
  - **Level 3 (`Hungry Cat Cafe`):** Water please, Coffee, Delicious!, I'm hungry, Check please, Menu, Spicy, Delicious fish.
- Fully populate **English (`en`)** and **Japanese (`ja`)** for all 24 concepts (with accurate hiragana `readingText` and `readingDistractors`), plus **Vietnamese (`vi`)** and **Spanish (`es`)** translations for Level 1 so bidirectional switching (`EN→JA`, `VI→JA`, `VI→ES`, `JA→EN`) works immediately out of the box.
- Concept ids follow `${slug}-cat-01`; images live at `/public/cats/${id}.jpg` (a placeholder renders until the file exists).
---

## Code Quality & Architecture Rules
- Keep components modular under `src/components/` (`LanguageSwitcher.tsx`, `LevelPath.tsx`, `LearnSession.tsx`, `QuizSession.tsx`).
- Isolate all SRS scheduling logic in `src/lib/srs.ts` with pure, unit-testable functions; keep pair resolution in `src/lib/pair.ts` and quiz generation in `src/lib/quiz.ts` (also pure, with injected randomness).
- Support full keyboard navigation (`1`–`4` for answers, `Enter` to advance, `F` to toggle reading aid, `Esc` to exit a session).
- Format with Prettier (4-space indents) before committing.
- Ensure zero TypeScript `any` types, zero romaji anywhere in the codebase, and clean, mobile-first responsive styling.
