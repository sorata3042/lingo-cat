import { Fragment } from 'react';

import type { PhraseSegment } from '@/types/card';

interface PhraseTextProps {
    text: string;
    /** Per-kanji readings (`readingSegments`), or nothing for a phrase without them. */
    segments?: readonly PhraseSegment[] | null;
    showReading: boolean;
}

/**
 * A phrase with each kanji's reading right above it (`<ruby>`), or plain `text` when it has no segments. With the
 * reading toggle off no reading is in the DOM. The surrounding element must use a line height that holds the
 * readings in both toggle states, so that flipping the toggle moves nothing. The room needed depends on the main font:
 * Nunito and Meiryo need about 2.8 at 16px, 2.5 at 18px and 2.35 from 24px up.
 */
export function PhraseText({ text, segments, showReading }: PhraseTextProps) {
    if (!segments) return text;

    return (
        <span data-phrase={text}>
            {segments.map((segment, i) =>
                showReading && segment.reading ? (
                    <ruby key={i}>
                        {segment.text}
                        <rt>{segment.reading}</rt>
                    </ruby>
                ) : (
                    <Fragment key={i}>{segment.text}</Fragment>
                ),
            )}
        </span>
    );
}
