/**
 * LingoCat syllabus, loaded from `content/` (see src/data/content.ts):
 *
 * - content/levels.json lists the difficulty sections and the level ids in each, in
 *   path order; content/levels/<id>.json holds the English title, icon and concepts
 *   (any number per level).
 * - content/translations/<lang>/<id>.json holds each other language's phrases, and
 *   an optional sections.json next to them its section titles.
 *   A card id is `<slug>-cat-01`.
 *
 * Zero romaji: Japanese uses native script plus a hiragana `readingText`.
 * Kana-only phrases keep `readingText` equal to `text`; the UI hides the
 * duplicate and the reading quiz only uses phrases whose reading differs.
 *
 * Images: pick a TheCatAPI `photo` with `npm run catapi -- curate`, then run
 * `npm run catapi -- download` to write public/cats/<concept id>.jpg (+ sources.json)
 * and commit it; cards.test.ts fails without it. At runtime a missing file falls
 * back to that photo (resolved in src/lib/catImages.ts), then a cat placeholder.
 *
 * Server-only (reads the file system): client components get concepts as props.
 */
import type { ConceptCard, LevelInfo, SectionInfo } from '@/types/card';

import { loadContent } from './content.ts';

const content = loadContent();

export const SECTIONS: readonly SectionInfo[] = content.sections;
export const LEVELS: readonly LevelInfo[] = content.levels;
export const CONCEPTS: readonly ConceptCard[] = content.concepts;
