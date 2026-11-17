import type { LanguageCode } from '@/types/card';

export interface LanguageInfo {
    code: LanguageCode;
    name: string;
    nativeName: string;
    /** What the reading-aid toggle is called when learning this language (e.g. "Furigana"). */
    readingAidLabel: string;
    /** Tailwind font utility that renders this script well ('' = default sans). */
    fontClass: string;
}

export const LANGUAGES: readonly LanguageInfo[] = [
    { code: 'en', name: 'English', nativeName: 'English', readingAidLabel: 'Reading', fontClass: '' },
    { code: 'ja', name: 'Japanese', nativeName: '日本語', readingAidLabel: 'Furigana', fontClass: 'font-jp' },
    { code: 'es', name: 'Spanish', nativeName: 'Español', readingAidLabel: 'Reading', fontClass: '' },
    { code: 'ko', name: 'Korean', nativeName: '한국어', readingAidLabel: 'Reading', fontClass: 'font-kr' },
    { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', readingAidLabel: 'Reading', fontClass: '' },
];

export const LANGUAGE_CODES: readonly LanguageCode[] = LANGUAGES.map((l) => l.code);

export function isLanguageCode(value: unknown): value is LanguageCode {
    return typeof value === 'string' && LANGUAGE_CODES.some((code) => code === value);
}

export function getLanguage(code: LanguageCode): LanguageInfo {
    return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

/** "日本語 · Japanese", or just "English" when both names match. */
export function languageLabel(code: LanguageCode): string {
    const { name, nativeName } = getLanguage(code);
    return name === nativeName ? name : `${nativeName} · ${name}`;
}
