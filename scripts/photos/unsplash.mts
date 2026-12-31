const ID_LENGTH = 11;
const DOWNLOAD_NAME = new RegExp(
    `^(.+)-([A-Za-z0-9_-]{${ID_LENGTH}})-unsplash(?: ?\\(\\d+\\))?\\.(?:jpe?g|png|webp|avif)$`,
    'i',
);

/** Reads the photographer and photo id from the name unsplash.com gives a download: `<photographer>-<id>-unsplash.jpg`. */
export function parseUnsplashFileName(name: string): { id: string; by: string } | null {
    const match = DOWNLOAD_NAME.exec(name);
    if (!match) return null;
    const by = match[1]
        .split('-')
        .filter(Boolean)
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join(' ');
    return by ? { id: match[2], by } : null;
}
