import { getLanguage } from '@/data/languages';
import { readingAid, readingSegments } from '@/lib/pair';
import type { LanguageCode, LocalizedPhrase } from '@/types/card';

import { PhraseText } from './PhraseText';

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

/**
 * Target-language phrase with its reading aid when enabled: above each kanji when the phrase has segments,
 * otherwise one line above the whole phrase.
 */
export function PhraseDisplay({
    phrase,
    lang,
    showReading,
    size = 'lg',
    tone = 'blue',
    translation,
}: PhraseDisplayProps) {
    const segments = readingSegments(phrase);
    const reading = showReading && !segments ? readingAid(phrase) : null;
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
                className={`${font} font-bold ${segments ? 'text-balance leading-[2.4]' : 'leading-tight tracking-wide'} ${onBlue ? 'text-white' : 'text-blue-600 dark:text-blue-400'} ${
                    size === 'lg' ? 'text-4xl sm:text-5xl' : 'text-2xl sm:text-3xl'
                }`}
            >
                <PhraseText text={phrase.text} segments={segments} showReading={showReading} />
            </p>
            {translation && (
                <p lang={translation.lang} className={`${getLanguage(translation.lang).fontClass} text-lg text-ink/70`}>
                    {translation.text}
                </p>
            )}
        </div>
    );
}
