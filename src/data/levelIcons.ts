/**
 * Icons a level file can name in `icon`: each is a bundled Fluent Emoji at
 * src/assets/fluent-emoji/<icon>.svg. To add one, add its SVG there, its name here
 * and to the `icon` enum in content/schema/level.schema.json.
 *
 * Import-free, so content.ts still loads with plain Node (photos scripts).
 */
export const LEVEL_ICONS = [
    'waving-hand',
    'luggage',
    'hot-beverage',
    'paw-prints',
    'sushi',
    'backpack',
    'school',
    'cityscape',
    'newspaper',
    'evergreen-tree',
    'raised-hand',
    'calendar',
    'input-numbers',
    'money-bag',
] as const;

export type LevelIcon = (typeof LEVEL_ICONS)[number];
