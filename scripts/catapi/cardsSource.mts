/**
 * Pure source edits for src/data/cards.ts: set a concept's `catImageId` line
 * (right after its `slug:` line) without disturbing anything else.
 */

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const IMAGE_ID = /^[A-Za-z0-9_-]+$/;

/**
 * Return `source` with the concept `slug`'s `catImageId` set to `imageId`,
 * followed by an optional `// note`. Replaces an existing `catImageId` line or
 * inserts one after the slug line. Throws unless the slug appears exactly once.
 */
export function setCatImageId(source: string, slug: string, imageId: string, note = ''): string {
    if (!SLUG.test(slug)) throw new Error(`Invalid slug "${slug}"`);
    if (!IMAGE_ID.test(imageId)) throw new Error(`Invalid image id "${imageId}"`);

    const slugLine = new RegExp(`^([ \\t]*)slug: '${slug}',(\\r?\\n)`, 'gm');
    const matches = [...source.matchAll(slugLine)];
    if (matches.length !== 1) {
        throw new Error(`Expected one concept with slug "${slug}" in cards.ts, found ${matches.length}`);
    }
    const [match] = matches;
    const [whole, indent, newline] = match;
    const lineEnd = (match.index ?? 0) + whole.length;

    const comment = note.replace(/[\r\n]+/g, ' ').trim();
    const line = `${indent}catImageId: '${imageId}',${comment ? ` // ${comment}` : ''}${newline}`;

    const existing = /^[ \t]*catImageId: [^\r\n]*\r?\n/.exec(source.slice(lineEnd));
    const after = existing ? lineEnd + existing[0].length : lineEnd;
    return source.slice(0, lineEnd) + line + source.slice(after);
}
