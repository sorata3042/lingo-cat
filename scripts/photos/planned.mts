import type { CatPhoto } from '../../src/types/card.ts';

import { cleanPhoto } from './levelFile.mts';

export interface PlannedWord {
    slug: string;
    section: number;
    unit: string;
    word: string;
    reading: string;
    meaning: string;
}

/** Photos waiting in .vocab/, keyed by planned word or, when saved for later, by photo id. */
export type StoredPhotos = Record<string, CatPhoto>;

function parseCsv(csv: string): string[][] {
    const rows: string[][] = [[]];
    for (const [, quoted, plain, end] of csv.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
        rows[rows.length - 1].push(quoted?.replaceAll('""', '"') ?? plain);
        if (end !== ',') rows.push([]);
    }
    return rows.filter((row) => row.some(Boolean));
}

/** Words of the sections after `lastSection`, which have no cards yet, from the owner's private word list. */
export function parsePlannedWords(csv: string, lastSection: number): PlannedWord[] {
    const [header = [], ...rows] = parseCsv(csv.replace(/^\uFEFF/, ''));
    const column = (name: string) => {
        const index = header.indexOf(name);
        if (index === -1) throw new Error(`The word list has no "${name}" column`);
        return index;
    };
    const [section, unit, word, reading, meaning, type] = ['section', 'unit', 'word', 'reading', 'meaning', 'type'].map(
        column,
    );
    return rows
        .filter((row) => row[type] !== 'skip' && Number(row[section]) > lastSection)
        .map((row) => ({
            slug: `planned:${row[word]}:${row[reading]}`,
            section: Number(row[section]),
            unit: row[unit],
            word: row[word],
            reading: row[reading],
            meaning: row[meaning],
        }));
}

export function storePhoto(photos: StoredPhotos, key: string, photo: CatPhoto, note: string): StoredPhotos {
    const comment = note.replace(/\s+/g, ' ').trim();
    return { ...photos, [key]: { ...cleanPhoto(photo), ...(comment ? { note: comment } : {}) } };
}
