import { describe, expect, it, vi } from 'vitest';

import {
    encodeWithinBudget,
    imageFileName,
    JPEG_QUALITIES,
    MAX_IMAGE_BYTES,
    parseManifest,
    planDownloads,
    pruneManifest,
    serializeManifest,
    type PlanConcept,
    type PlanEntry,
} from './imageAsset.mts';

const HELLO: PlanConcept = { id: 'hello-cat-01', photo: { id: 'abc' } };
const THANKS: PlanConcept = { id: 'thank-you-cat-01', photo: { id: 'def' } };
const NO: PlanConcept = { id: 'no-cat-01', photo: null };
const YES: PlanConcept = { id: 'yes-cat-01' };

const files = (...ids: string[]) => new Set(ids.map(imageFileName));
const summary = (plan: PlanEntry<PlanConcept>[]) => plan.map((e) => [e.concept.id, e.action, e.reason]);

describe('planDownloads', () => {
    it('fetches missing files and skips matching ones', () => {
        const plan = planDownloads([HELLO, THANKS], { 'hello-cat-01': 'abc' }, files('hello-cat-01'));
        expect(summary(plan)).toEqual([
            ['hello-cat-01', 'skip', 'up-to-date'],
            ['thank-you-cat-01', 'fetch', 'missing'],
        ]);
        expect(plan[1]).toMatchObject({ action: 'fetch', photoId: 'def' });
    });

    it('refetches when the curated photo differs from the manifest or has no entry', () => {
        const plan = planDownloads(
            [HELLO, THANKS],
            { 'hello-cat-01': 'old' },
            files('hello-cat-01', 'thank-you-cat-01'),
        );
        expect(summary(plan)).toEqual([
            ['hello-cat-01', 'fetch', 'photo-changed'],
            ['thank-you-cat-01', 'fetch', 'photo-changed'],
        ]);
    });

    it('skips concepts without a photo, even when forced', () => {
        for (const force of [false, true]) {
            expect(summary(planDownloads([NO, YES], {}, files(), { force }))).toEqual([
                ['no-cat-01', 'skip', 'no-photo'],
                ['yes-cat-01', 'skip', 'no-photo'],
            ]);
        }
    });

    it('fetches every photo when forced', () => {
        const manifest = { 'hello-cat-01': 'abc', 'thank-you-cat-01': 'def' };
        const plan = planDownloads([HELLO, THANKS], manifest, files('hello-cat-01', 'thank-you-cat-01'), {
            force: true,
        });
        expect(summary(plan)).toEqual([
            ['hello-cat-01', 'fetch', 'forced'],
            ['thank-you-cat-01', 'fetch', 'forced'],
        ]);
    });

    it('restricts the plan to one slug with --only', () => {
        const manifest = { 'thank-you-cat-01': 'def' };
        const existing = files('thank-you-cat-01');
        const concepts = [HELLO, THANKS, NO];
        expect(summary(planDownloads(concepts, manifest, existing, { only: 'thank-you' }))).toEqual([
            ['thank-you-cat-01', 'skip', 'up-to-date'],
        ]);
        expect(summary(planDownloads(concepts, manifest, existing, { only: 'thank-you', force: true }))).toEqual([
            ['thank-you-cat-01', 'fetch', 'forced'],
        ]);
        expect(summary(planDownloads(concepts, manifest, existing, { only: 'no' }))).toEqual([
            ['no-cat-01', 'skip', 'no-photo'],
        ]);
    });

    it('rejects an unknown --only slug', () => {
        expect(() => planDownloads([HELLO], {}, files(), { only: 'nope' })).toThrow('Unknown concept slug "nope"');
        expect(() => planDownloads([HELLO], {}, files(), { only: 'hello-cat-01' })).toThrow('Unknown concept slug');
    });
});

describe('planDownloads with an Unsplash photo', () => {
    const concept = { id: 'cat-cat-01', photo: { source: 'unsplash', id: 'NodtnCsLdTE' } };
    const file = new Set(['cat-cat-01.jpg']);

    it('never fetches it, even when forced', () => {
        const manifest = { 'cat-cat-01': 'NodtnCsLdTE' };
        expect(planDownloads([concept], manifest, file, { force: true })).toEqual([
            { action: 'skip', concept, reason: 'up-to-date' },
        ]);
    });

    it('asks for an import when our copy is missing or of another photo', () => {
        const needsImport = [{ action: 'skip', concept, reason: 'needs-import' }];
        expect(planDownloads([concept], { 'cat-cat-01': 'NodtnCsLdTE' }, new Set())).toEqual(needsImport);
        expect(planDownloads([concept], { 'cat-cat-01': 'other' }, file)).toEqual(needsImport);
    });
});

describe('encodeWithinBudget', () => {
    const sizedEncoder = () => vi.fn(async (quality: number) => new Uint8Array(quality * 10));

    it('returns the first quality that fits without trying lower ones', async () => {
        const encode = sizedEncoder();
        const result = await encodeWithinBudget(encode, { qualities: [78, 72, 66], maxBytes: 800 });
        expect(result.quality).toBe(78);
        expect(result.bytes.byteLength).toBe(780);
        expect(encode.mock.calls).toEqual([[78]]);
    });

    it('steps quality down until the image fits', async () => {
        const encode = sizedEncoder();
        const result = await encodeWithinBudget(encode, { qualities: [78, 72, 66, 60], maxBytes: 660 });
        expect(result.quality).toBe(66);
        expect(result.bytes.byteLength).toBe(660);
        expect(encode.mock.calls).toEqual([[78], [72], [66]]);
    });

    it('throws when even the lowest quality is over budget', async () => {
        const encode = sizedEncoder();
        await expect(encodeWithinBudget(encode, { qualities: [78, 72], maxBytes: 500 })).rejects.toThrow(
            'Image is 720 bytes even at quality 72; the budget is 500 bytes',
        );
        expect(encode).toHaveBeenCalledTimes(2);
    });

    it('throws when there are no qualities to try', async () => {
        await expect(encodeWithinBudget(sizedEncoder(), { qualities: [], maxBytes: 500 })).rejects.toThrow(
            'No JPEG qualities',
        );
    });

    it('uses a descending default ladder and a 120KB budget', () => {
        expect(MAX_IMAGE_BYTES).toBe(120 * 1024);
        expect([...JPEG_QUALITIES].sort((a, b) => b - a)).toEqual(JPEG_QUALITIES);
        expect(JPEG_QUALITIES[0]).toBe(78);
    });
});

describe('parseManifest', () => {
    it('reads concept id -> photo id pairs', () => {
        expect(parseManifest('{ "hello-cat-01": "abc", "no-cat-01": "x1" }\n')).toEqual({
            'hello-cat-01': 'abc',
            'no-cat-01': 'x1',
        });
    });

    it('treats a missing or corrupt manifest as empty', () => {
        for (const text of [null, '', 'not json', '[1, 2]', '"abc"', '42', 'null']) {
            expect(parseManifest(text)).toEqual({});
        }
    });

    it('drops non-string values', () => {
        expect(parseManifest('{ "a-cat-01": "abc", "b-cat-01": 3, "c-cat-01": null, "d-cat-01": {} }')).toEqual({
            'a-cat-01': 'abc',
        });
    });

    it('keeps a __proto__ key as plain data', () => {
        const manifest = parseManifest('{ "__proto__": "abc" }');
        expect(Object.getPrototypeOf(manifest)).toBe(Object.prototype);
        expect(Object.hasOwn(manifest, '__proto__')).toBe(true);
    });
});

describe('pruneManifest', () => {
    it('drops ids that match no concept and reports them sorted', () => {
        const manifest = { 'zebra-cat-01': 'z', 'hello-cat-01': 'abc', 'old-slug-cat-01': 'x' };
        const result = pruneManifest(manifest, ['hello-cat-01', 'thank-you-cat-01']);
        expect(result.manifest).toEqual({ 'hello-cat-01': 'abc' });
        expect(result.removed).toEqual(['old-slug-cat-01', 'zebra-cat-01']);
    });

    it('returns an equal manifest and no removals when every id is a concept', () => {
        const manifest = { 'hello-cat-01': 'abc', 'thank-you-cat-01': 'def' };
        const result = pruneManifest(manifest, new Set(['hello-cat-01', 'thank-you-cat-01', 'no-cat-01']));
        expect(result).toEqual({ manifest, removed: [] });
    });

    it('does not modify the input manifest', () => {
        const manifest = { 'hello-cat-01': 'abc', 'gone-cat-01': 'x' };
        pruneManifest(manifest, ['hello-cat-01']);
        expect(manifest).toEqual({ 'hello-cat-01': 'abc', 'gone-cat-01': 'x' });
    });

    it('keeps a __proto__ concept id as plain data', () => {
        const result = pruneManifest(parseManifest('{ "__proto__": "abc", "gone-cat-01": "x" }'), ['__proto__']);
        expect(Object.getPrototypeOf(result.manifest)).toBe(Object.prototype);
        expect(Object.hasOwn(result.manifest, '__proto__')).toBe(true);
        expect(result.removed).toEqual(['gone-cat-01']);
    });
});

describe('serializeManifest', () => {
    it('sorts keys, indents with 4 spaces and ends with a newline', () => {
        const text = serializeManifest({ 'b-cat-01': 'y', 'a-cat-01': 'x' });
        expect(text).toBe('{\n    "a-cat-01": "x",\n    "b-cat-01": "y"\n}\n');
    });

    it('round-trips through parseManifest', () => {
        const manifest = { 'hello-cat-01': 'abc', 'thank-you-cat-01': 'def' };
        expect(parseManifest(serializeManifest(manifest))).toEqual(manifest);
    });

    it('writes an empty manifest as {}', () => {
        expect(serializeManifest({})).toBe('{}\n');
    });
});
