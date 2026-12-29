/**
 * Icons a level file can name in `icon`: each is a bundled Fluent Emoji at
 * src/assets/fluent-emoji/<icon>.svg. To add one, add its SVG there, its name here
 * and to the `icon` enum in content/schema/level.schema.json.
 *
 * Import-free, so content.ts still loads with plain Node (catapi scripts).
 */
export const LEVEL_ICONS = ['waving-hand', 'luggage', 'hot-beverage'] as const;

export type LevelIcon = (typeof LEVEL_ICONS)[number];
