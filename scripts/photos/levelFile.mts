import type { CatPhoto } from '../../src/types/card.ts';

const PHOTO_ID = /^[A-Za-z0-9_-]+$/;

const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export function cleanPhoto(photo: CatPhoto): CatPhoto {
    if (!PHOTO_ID.test(photo.id)) throw new Error(`Invalid photo id "${photo.id}"`);
    if (photo.source === 'unsplash') return { source: 'unsplash', id: photo.id, by: oneLine(photo.by) };
    return { source: 'thecatapi', id: photo.id };
}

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
