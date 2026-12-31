import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

import sharp from 'sharp';

import { CONCEPTS } from '../../src/data/cards.ts';
import type { ConceptCard } from '../../src/types/card.ts';

import { lookupImage } from './core.mts';
import {
    CAT_IMAGE_DIR,
    encodeWithinBudget,
    imageFileName,
    JPEG_QUALITIES,
    MAX_IMAGE_BYTES,
    MAX_IMAGE_WIDTH,
    parseManifest,
    planDownloads,
    pruneManifest,
    serializeManifest,
    SOURCES_FILE,
    type FetchReason,
    type PlanOptions,
    type SourcesManifest,
} from './imageAsset.mts';

const REASON_LABEL: Record<FetchReason, string> = {
    missing: 'missing',
    'photo-changed': 'photo changed',
    forced: 'forced',
};

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function writeAtomic(file: string, data: string | Uint8Array): void {
    const tmp = `${file}.tmp`;
    try {
        writeFileSync(tmp, data);
        renameSync(tmp, file);
    } catch (error) {
        rmSync(tmp, { force: true });
        throw error;
    }
}

function readManifest(file: string): SourcesManifest {
    if (!existsSync(file)) return parseManifest(null);
    const text = readFileSync(file, 'utf8');
    try {
        JSON.parse(text);
    } catch {
        throw new Error(
            `${file} is not valid JSON; fix it (e.g. a merge conflict) or delete it to rebuild from scratch.`,
        );
    }
    return parseManifest(text);
}

function encodeJpeg(input: Uint8Array, quality: number): Promise<Buffer> {
    return sharp(input)
        .rotate()
        .resize({ width: MAX_IMAGE_WIDTH, withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality, mozjpeg: true, progressive: true })
        .toBuffer();
}

async function downloadOne(photoId: string, target: string): Promise<{ size: number; quality: number }> {
    const image = await lookupImage(photoId);
    if (!image) throw new Error(`TheCatAPI has no image "${photoId}"`);
    const response = await fetch(image.url);
    if (!response.ok) throw new Error(`CDN request for "${photoId}" failed: ${response.status}`);
    return encodeTo(target, new Uint8Array(await response.arrayBuffer()));
}

export async function encodeTo(target: string, input: Uint8Array): Promise<{ size: number; quality: number }> {
    const { bytes, quality } = await encodeWithinBudget((q) => encodeJpeg(input, q), {
        qualities: JPEG_QUALITIES,
        maxBytes: MAX_IMAGE_BYTES,
    });
    writeAtomic(target, bytes);
    return { size: bytes.byteLength, quality };
}

export async function importCatImage(conceptId: string, photoId: string, input: Uint8Array): Promise<number> {
    const dir = resolve(CAT_IMAGE_DIR);
    const manifestFile = resolve(dir, SOURCES_FILE);
    const manifest = readManifest(manifestFile);
    const { size } = await encodeTo(resolve(dir, imageFileName(conceptId)), input);
    writeAtomic(manifestFile, serializeManifest({ ...manifest, [conceptId]: photoId }));
    return size;
}

export async function downloadCatImages(
    options: PlanOptions,
    concepts: readonly ConceptCard[] = CONCEPTS,
): Promise<void> {
    const dir = resolve(CAT_IMAGE_DIR);
    const manifestFile = resolve(dir, SOURCES_FILE);
    const original = readManifest(manifestFile);
    const { manifest, removed } = pruneManifest(
        original,
        concepts.map((concept) => concept.id),
    );
    const plan = planDownloads(concepts, manifest, new Set(existsSync(dir) ? readdirSync(dir) : []), options);
    mkdirSync(dir, { recursive: true });

    const width = Math.max(0, ...plan.map((entry) => entry.concept.id.length));
    let failed = 0;
    let written = 0;
    try {
        for (const id of removed) {
            const file = resolve(dir, imageFileName(id));
            console.log(`  ${id}  pruned from ${SOURCES_FILE} (no such concept)`);
            // Never follow an id with path separators out of (or around) the image dir.
            if (dirname(file) !== dir || basename(file) !== imageFileName(id) || !existsSync(file)) continue;
            try {
                rmSync(file);
                console.log(`  ${id}  deleted orphaned ${imageFileName(id)}`);
            } catch (error) {
                // Keep the entry so the next run retries the delete.
                manifest[id] = original[id];
                failed += 1;
                console.error(`  ${id}  FAILED to delete orphaned ${imageFileName(id)}: ${errorMessage(error)}`);
            }
        }

        for (const entry of plan) {
            const { id } = entry.concept;
            const label = id.padEnd(width);
            if (entry.action === 'skip' && entry.reason === 'needs-import') {
                failed += 1;
                console.error(`  ${label}  FAILED: import its Unsplash photo again with \`npm run photos -- curate\``);
                continue;
            }
            if (entry.action === 'skip') {
                console.log(`  ${label}  skip (${entry.reason === 'no-photo' ? 'no photo pinned' : 'up to date'})`);
                continue;
            }
            try {
                const { size, quality } = await downloadOne(entry.photoId, resolve(dir, imageFileName(id)));
                manifest[id] = entry.photoId;
                written += 1;
                console.log(
                    `  ${label}  ${REASON_LABEL[entry.reason]}: ${entry.photoId} -> ${kb(size)} (quality ${quality})`,
                );
            } catch (error) {
                failed += 1;
                console.error(`  ${label}  FAILED (${REASON_LABEL[entry.reason]}): ${errorMessage(error)}`);
            }
        }
    } finally {
        if (written > 0 || removed.length > 0) {
            // Own try/catch so a failed manifest write never masks an error from the loop.
            try {
                writeAtomic(manifestFile, serializeManifest(manifest));
            } catch (error) {
                console.error(`FAILED to write ${SOURCES_FILE}: ${errorMessage(error)}`);
                process.exitCode = 1;
            }
        }
    }

    const images = readdirSync(dir).filter((name) => name.endsWith('.jpg'));
    const total = images.reduce((sum, name) => sum + statSync(resolve(dir, name)).size, 0);
    console.log(`\n${written} written, ${failed} failed. ${images.length} images in ${CAT_IMAGE_DIR}: ${kb(total)}`);
    if (failed > 0) process.exitCode = 1;
}
