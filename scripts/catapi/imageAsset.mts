/**
 * Pure helpers for `npm run catapi -- download` (scripts/catapi/download.mts):
 * which concepts need their photo (re)downloaded, the JPEG size budget, and the
 * `public/cats/sources.json` provenance manifest (concept id -> TheCatAPI photo id).
 *
 * No runtime imports: src/data/cards.test.ts imports the limits and manifest
 * parser from here, and plain Node runs it from the catapi script.
 */

/** Where concept photos live (served as `/cats/<concept id>.jpg`). */
export const CAT_IMAGE_DIR = 'public/cats';
/** Provenance manifest file name inside CAT_IMAGE_DIR. */
export const SOURCES_FILE = 'sources.json';
/** Per-photo size budget. */
export const MAX_IMAGE_BYTES = 120 * 1024;
/** Photos are resized to fit inside this many pixels per side (never enlarged, never cropped). */
export const MAX_IMAGE_WIDTH = 800;
/** JPEG qualities tried in order until a photo fits MAX_IMAGE_BYTES. */
export const JPEG_QUALITIES: readonly number[] = [78, 72, 66, 60, 54, 48];

/** File name of a concept's photo inside CAT_IMAGE_DIR, e.g. `hello-cat-01.jpg`. */
export const imageFileName = (conceptId: string) => `${conceptId}.jpg`;

/** Concept slug from its id (`hello-cat-01` -> `hello`); same rule as `slugOf` in core.mts. */
const slugOf = (conceptId: string) => conceptId.replace(/-cat-\d+$/, '');

/** The part of a concept the planner needs. */
export interface PlanConcept {
    id: string;
    photo?: { id: string } | null;
}

export type FetchReason = 'missing' | 'photo-changed' | 'forced';
export type SkipReason = 'up-to-date' | 'no-photo';

export type PlanEntry<C extends PlanConcept> =
    | { action: 'fetch'; concept: C; photoId: string; reason: FetchReason }
    | { action: 'skip'; concept: C; reason: SkipReason };

export interface PlanOptions {
    force?: boolean;
    /** Restrict the plan to the concept with this slug. */
    only?: string;
}

/** Concept id -> TheCatAPI photo id the local file was made from. */
export type SourcesManifest = Record<string, string>;

/**
 * Decide, in concept order, which photos to fetch and why. `existingFiles`
 * holds the file names present in CAT_IMAGE_DIR (see `imageFileName`). Throws
 * when `only` matches no concept.
 */
export function planDownloads<C extends PlanConcept>(
    concepts: readonly C[],
    manifest: Readonly<SourcesManifest>,
    existingFiles: ReadonlySet<string>,
    { force = false, only }: PlanOptions = {},
): PlanEntry<C>[] {
    const selected = only === undefined ? concepts : concepts.filter((c) => slugOf(c.id) === only);
    if (only !== undefined && selected.length === 0) throw new Error(`Unknown concept slug "${only}"`);

    return selected.map((concept): PlanEntry<C> => {
        const photoId = concept.photo?.id;
        if (!photoId) return { action: 'skip', concept, reason: 'no-photo' };
        if (force) return { action: 'fetch', concept, photoId, reason: 'forced' };
        if (!existingFiles.has(imageFileName(concept.id))) {
            return { action: 'fetch', concept, photoId, reason: 'missing' };
        }
        if (!Object.hasOwn(manifest, concept.id) || manifest[concept.id] !== photoId) {
            return { action: 'fetch', concept, photoId, reason: 'photo-changed' };
        }
        return { action: 'skip', concept, reason: 'up-to-date' };
    });
}

export interface BudgetOptions {
    qualities: readonly number[];
    maxBytes: number;
}

/**
 * Encode at each quality in turn and return the first result within
 * `maxBytes`. Throws when even the last quality is too large.
 */
export async function encodeWithinBudget<B extends Uint8Array>(
    encode: (quality: number) => Promise<B>,
    { qualities, maxBytes }: BudgetOptions,
): Promise<{ bytes: B; quality: number }> {
    if (qualities.length === 0) throw new Error('No JPEG qualities to try');
    let smallest = Number.POSITIVE_INFINITY;
    for (const quality of qualities) {
        const bytes = await encode(quality);
        if (bytes.byteLength <= maxBytes) return { bytes, quality };
        smallest = Math.min(smallest, bytes.byteLength);
    }
    throw new Error(
        `Image is ${smallest} bytes even at quality ${qualities[qualities.length - 1]}; the budget is ${maxBytes} bytes`,
    );
}

/** Read sources.json; a missing or corrupt file (or non-string values) counts as empty. */
export function parseManifest(text: string | null): SourcesManifest {
    if (text === null) return {};
    let data: unknown;
    try {
        data = JSON.parse(text.trimStart());
    } catch {
        return {};
    }
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return {};
    return Object.fromEntries(
        Object.entries(data).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    );
}

/**
 * Drop manifest entries whose id matches no concept (a removed or renamed
 * slug), so sources.json keeps matching the concept ids. Returns a new
 * manifest and the removed ids, sorted; the input is not modified.
 */
export function pruneManifest(
    manifest: Readonly<SourcesManifest>,
    conceptIds: Iterable<string>,
): { manifest: SourcesManifest; removed: string[] } {
    const known = new Set(conceptIds);
    const kept: [string, string][] = [];
    const removed: string[] = [];
    for (const [id, photoId] of Object.entries(manifest)) {
        if (known.has(id)) kept.push([id, photoId]);
        else removed.push(id);
    }
    return { manifest: Object.fromEntries(kept), removed: removed.sort() };
}

/** sources.json text: keys sorted, 4-space indent, trailing newline. */
export function serializeManifest(manifest: Readonly<SourcesManifest>): string {
    const sorted = Object.fromEntries(
        Object.keys(manifest)
            .sort()
            .map((key) => [key, manifest[key]]),
    );
    return `${JSON.stringify(sorted, null, 4)}\n`;
}
