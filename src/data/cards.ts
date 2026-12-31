import type { ConceptCard, LevelInfo, SectionInfo } from '@/types/card';

import { loadContent } from './content.ts';

const content = loadContent();

export const SECTIONS: readonly SectionInfo[] = content.sections;
export const LEVELS: readonly LevelInfo[] = content.levels;
export const CONCEPTS: readonly ConceptCard[] = content.concepts;
