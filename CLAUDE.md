# CLAUDE.md — LingoCat (Visual Mnemonic Language Learning App)

## Project Overview
Build **LingoCat**, a fast, responsive web application inspired by Memrise's *CatSpanish* that pairs humorous cat visuals with spaced-repetition active recall mini-games.

- **Bidirectional Multi-Language Architecture:** Users can select any **Source Language ("I speak")** and **Target Language ("I'm learning")** pair (e.g., `EN → JA`, `VI → JA`, `JA → KO`, `VI → ES`) across **English (`en`)**, **Japanese (`ja`)**, **Spanish (`es`)**, **Korean (`ko`)**, and **Vietnamese (`vi`)**.
- **Strict Rule — Zero Romaji:** Never include romaji anywhere in the schema, UI, or seed data. Only use native scripts and script-specific reading aids (such as Japanese hiragana furigana).

---

## Tech Stack (Zero-DevOps / Fast-Ship)
- **Framework:** Next.js 14+ (App Router) with strict **TypeScript**
- **Styling:** Tailwind CSS + `lucide-react` icons (clean, playful, mobile-first card UI)
- **Spaced Repetition (SRS):** `ts-fsrs` persisted in `localStorage` via a clean repository abstraction (`src/lib/storage.ts`), keyed per language pair (`${sourceLang}->${targetLang}:${cardId}`).
- **Audio:** None required (focus strictly on visual mnemonics and reading/meaning recognition).
- **Images:** Static cat images in `/public/cats/` (or curated placeholder URLs from `cataas.com` / Unsplash) mapped via `imageUrl`.
- **Deployment Target:** Vercel (zero external backend services required).

---

## Core Data Schema (`src/types/card.ts`)
Use a concept-centric data model so adding a new language translation automatically unlocks all pairwise combinations without duplicating cards:

```typescript
export type LanguageCode = 'en' | 'ja' | 'es' | 'ko' | 'vi';

export interface LocalizedPhrase {
  text: string;                  // Native script (e.g., "お腹が空きました" | "Tengo hambre" | "Tôi đói bụng")
  readingText?: string | null;   // Script-specific reading aid ONLY (e.g., Hiragana "おなかがすきました" for JA — NO romaji)
  literalBreakdown?: string;     // CatSpanish-style word-for-word breakdown
  grammarTip?: string;           // Short, playful Cat Tip explaining grammar or nuance
  readingDistractors?: string[]; // Look-alike reading options for recognition quizzes
}

export interface ConceptCard {
  id: string;                    // e.g., "hungry-cat-01"
  level: number;                 // Continuous vertical path: 1, 2, 3... (8 concepts per level)
  levelTitle: Partial<Record<LanguageCode, string>>;
  imageUrl: string;
  imageCaption: Partial<Record<LanguageCode, string>>;
  
  // Keyed by language code — enables ANY source -> target pair
  translations: Partial<Record<LanguageCode, LocalizedPhrase>>;
}

export interface UserPairProgress {
  pairKey: string;               // e.g., "en->ja" or "vi->ja"
  cardId: string;
  dueDate: string;               // ISO timestamp
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lastReviewedAt: string;
}
```

---

## Core Features & User Flow

### 1. Bidirectional Language Bar & Level Path (`src/app/page.tsx`)
- **Language Pair Switcher:** Top header with two dropdowns (`I speak: [Language]` → `I'm learning: [Language]`) and a **Swap (`⇄`)** button between them.
- **Dynamic Pair Filtering:** Filter levels/cards cleanly to concepts that have translations available for both `sourceLang` and `targetLang` (display a friendly `"Coming soon for this pair"` badge if a language pair has no cards yet).
- **Daily Stats Bar:** **Due for Review** count, **Mastered Cards** count (scoped to the active language pair), and **Daily Streak**.
- **Global Reading / Furigana Toggle (`F` shortcut):** Switch to show/hide `readingText` across the app.
- **Continuous Vertical Level Path:** A single vertical progression of bite-sized **8-card levels** (no nested chapters or sub-menus). All available levels are unlocked immediately for easy exploration, showing completion progress bars and two buttons per level: **"Learn (8)"** and **"Quiz"**, plus a top **"Review All Due"** button.

### 2. Visual Mnemonic Discovery ("Learn" Mode)
- Steps through the 8 cards in the selected level one by one.
- Displays the humorous cat photo, target language `text` (large, crisp font), toggleable `readingText` (furigana/kana), source language `text` (natural translation), plus a sleek collapsible or bottom **"Literal & Cat Tip"** card showing `literalBreakdown` and `grammarTip`.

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
- Fully populate **English (`en`)** and **Japanese (`ja`)** for all 24 concepts (with accurate hiragana `readingText`, `literalBreakdown`, playful `grammarTip`, and `readingDistractors`), plus **Vietnamese (`vi`)** and **Spanish (`es`)** translations for Level 1 so bidirectional switching (`EN→JA`, `VI→JA`, `VI→ES`, `JA→EN`) works immediately out of the box.

---

## Code Quality & Architecture Rules
- Keep components modular under `src/components/` (`LanguageSwitcher.tsx`, `LevelPath.tsx`, `LearnSession.tsx`, `QuizSession.tsx`).
- Isolate all SRS scheduling logic in `src/lib/srs.ts` with pure, unit-testable functions.
- Support full keyboard navigation (`1`–`4` for answers, `Enter` to advance, `F` to toggle reading aid).
- Ensure zero TypeScript `any` types, zero romaji anywhere in the codebase, and clean, mobile-first responsive styling.
