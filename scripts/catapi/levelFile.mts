/**
 * Pure edits for content/levels/<level-id>.json: set one concept's `photo`
 * (validated, with an optional curator `note`) and keep everything else.
 */
import type { CatPhoto } from '../../src/types/card.ts';

const PHOTO_ID = /^[A-Za-z0-9_-]+$/;

const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Validate a photo and return only the fields a level file stores. */
export function cleanPhoto(photo: CatPhoto): CatPhoto {
    if (!PHOTO_ID.test(photo.id)) throw new Error(`Invalid photo id "${photo.id}"`);
    return { source: 'thecatapi', id: photo.id };
}

/**
 * Return the level file `json` with concept `slug`'s `photo` replaced (or
 * added after its other fields) and an optional one-line `note`. Throws unless
 * the slug appears exactly once. Prettier formats the result.
 */
export function setPhoto(json: string, slug: string, photo: CatPhoto, note = ''): string {
    const level: unknown = JSON.parse(json.trimStart());
    if (!isObject(level) || !Array.isArray(level.concepts)) {
        throw new Error('A level file must be a JSON object with a concepts array');
    }
    const matches = level.concepts.filter((c: unknown) => isObject(c) && c.slug === slug);
    if (matches.length !== 1) {
        throw new Error(`Expected one concept "${slug}" in the level file, found ${matches.length}`);
    }

    const comment = oneLine(note);
    const stored = { ...cleanPhoto(photo), ...(comment ? { note: comment } : {}) };
    const concepts = level.concepts.map((c: unknown) => {
        if (c !== matches[0] || !isObject(c)) return c;
        const rest = { ...c };
        delete rest.photo;
        return { ...rest, photo: stored };
    });
    return `${JSON.stringify({ ...level, concepts }, null, 4)}\n`;
}
