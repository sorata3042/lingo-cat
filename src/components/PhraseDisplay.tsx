import { getLanguage } from '@/data/languages';
import { readingAid } from '@/lib/pair';
import type { LanguageCode, LocalizedPhrase } from '@/types/card';

interface PhraseDisplayProps {
    phrase: LocalizedPhrase;
    lang: LanguageCode;
    showReading: boolean;
    size?: 'md' | 'lg';
    /** `responsive` centers on mobile and left-aligns from the `md` breakpoint. */
    align?: 'center' | 'left' | 'responsive';
}

const ALIGNMENTS = {
    center: 'items-center text-center',
    left: 'items-start text-left',
    responsive: 'items-center text-center md:items-start md:text-left',
} as const;

/** Target-language phrase with its reading aid above it (furigana-style) when enabled. */
export function PhraseDisplay({ phrase, lang, showReading, size = 'lg', align = 'center' }: PhraseDisplayProps) {
    const reading = showReading ? readingAid(phrase) : null;
    const font = getLanguage(lang).fontClass;

    return (
        <div className={`flex flex-col gap-1 ${ALIGNMENTS[align]}`}>
            {reading && (
                <p lang={lang} className={`${font} text-base text-blue-600 sm:text-lg`}>
                    {reading}
                </p>
            )}
            <p
                lang={lang}
                className={`${font} font-bold leading-tight tracking-wide text-ink ${
                    size === 'lg' ? 'text-4xl sm:text-5xl' : 'text-2xl sm:text-3xl'
                }`}
            >
                {phrase.text}
            </p>
        </div>
    );
}
