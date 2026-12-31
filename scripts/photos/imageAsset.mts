export const CAT_IMAGE_DIR = 'public/cats';
export const SOURCES_FILE = 'sources.json';
export const MAX_IMAGE_BYTES = 120 * 1024;
export const MAX_IMAGE_WIDTH = 800;
export const JPEG_QUALITIES: readonly number[] = [78, 72, 66, 60, 54, 48];

export const imageFileName = (conceptId: string) => `${conceptId}.jpg`;

const slugOf = (conceptId: string) => conceptId.replace(/-cat-\d+$/, '');

export interface PlanConcept {
    id: string;
    photo?: { source?: string; id: string } | null;
}

export type FetchReason = 'missing' | 'photo-changed' | 'forced';
export type SkipReason = 'up-to-date' | 'no-photo' | 'needs-import';

export type PlanEntry<C extends PlanConcept> =
    | { action: 'fetch'; concept: C; photoId: string; reason: FetchReason }
    | { action: 'skip'; concept: C; reason: SkipReason };

export interface PlanOptions {
    force?: boolean;
    only?: string;
}

export type SourcesManifest = Record<string, string>;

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
        if (concept.photo?.source === 'unsplash') {
            const imported = existingFiles.has(imageFileName(concept.id)) && manifest[concept.id] === photoId;
            return { action: 'skip', concept, reason: imported ? 'up-to-date' : 'needs-import' };
        }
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

export function serializeManifest(manifest: Readonly<SourcesManifest>): string {
    const sorted = Object.fromEntries(
        Object.keys(manifest)
            .sort()
            .map((key) => [key, manifest[key]]),
    );
    return `${JSON.stringify(sorted, null, 4)}\n`;
}
