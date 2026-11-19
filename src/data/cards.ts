/**
 * LingoCat syllabus, loaded from `content/` (see src/data/content.ts):
 *
 * - content/levels.json lists level ids in path order; content/levels/<id>.json
 *   holds the English title and concepts (any number per level).
 * - content/translations/<lang>/<id>.json holds each other language's phrases.
 *   A card id is `<slug>-cat-01`.
 *
 * Zero romaji: Japanese uses native script plus a hiragana `readingText`.
 * Kana-only phrases keep `readingText` equal to `text`; the UI hides the
 * duplicate and the reading quiz only uses phrases whose reading differs.
 *
 * Images: drop a photo at public/cats/<concept id>.jpg (e.g. hungry-cat-01.jpg);
 * until then the UI shows the concept's hand-picked TheCatAPI `photo` (resolved
 * in src/lib/catImages.ts), or a neutral cat placeholder.
 * Pick photos with `npm run catapi -- curate`.
 *
 * Server-only (reads the file system): client components get concepts as props.
 */
import type { ConceptCard, LevelInfo } from '@/types/card';

import { loadContent } from './content.ts';

const content = loadContent();

export const LEVELS: readonly LevelInfo[] = content.levels;
export const CONCEPTS: readonly ConceptCard[] = content.concepts;
