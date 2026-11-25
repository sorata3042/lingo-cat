import { getLanguage } from '@/data/languages';
import { readingAid } from '@/lib/pair';
import type { LanguageCode, LocalizedPhrase } from '@/types/card';

interface PhraseDisplayProps {
    phrase: LocalizedPhrase;
    lang: LanguageCode;
    showReading: boolean;
    size?: 'md' | 'lg';
    /** `onBlue` renders white text for use on the session band. */
    tone?: 'blue' | 'onBlue';
    /** Source-language translation shown smaller below the phrase. */
    translation?: { text: string; lang: LanguageCode };
}

/** Target-language phrase with its reading aid above it (furigana-style) when enabled. */
export function PhraseDisplay({
    phrase,
    lang,
    showReading,
    size = 'lg',
    tone = 'blue',
    translation,
}: PhraseDisplayProps) {
    const reading = showReading ? readingAid(phrase) : null;
    const font = getLanguage(lang).fontClass;
    const onBlue = tone === 'onBlue';

    return (
        <div className={`flex flex-col items-center gap-1 text-center`}>
            {reading && (
                <p
                    lang={lang}
                    className={`${font} text-base sm:text-lg ${onBlue ? 'text-white/90' : 'text-blue-600 dark:text-blue-400'}`}
                >
                    {reading}
                </p>
            )}
            <p
                lang={lang}
                className={`${font} font-bold leading-tight tracking-wide ${onBlue ? 'text-white' : 'text-blue-600 dark:text-blue-400'} ${
                    size === 'lg' ? 'text-4xl sm:text-5xl' : 'text-2xl sm:text-3xl'
                }`}
            >
                {phrase.text}
            </p>
            {translation && (
                <p lang={translation.lang} className={`${getLanguage(translation.lang).fontClass} text-lg text-ink/70`}>
                    {translation.text}
                </p>
            )}
        </div>
    );
}
