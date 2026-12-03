'use client';

import { ArrowLeftRight, ChevronDown } from 'lucide-react';
import { useId } from 'react';

import { isLanguageCode, LANGUAGES } from '@/data/languages';
import type { LanguagePair } from '@/lib/pair';
import type { LanguageCode } from '@/types/card';

interface LanguageSwitcherProps {
    pair: LanguagePair;
    onChangeSource: (lang: LanguageCode) => void;
    onChangeTarget: (lang: LanguageCode) => void;
    onSwap: () => void;
    /** Whether any cards exist for a pair, used to flag "coming soon" courses. */
    isPairAvailable: (pair: LanguagePair) => boolean;
}

interface LanguageSelectProps {
    label: string;
    value: LanguageCode;
    onChange: (lang: LanguageCode) => void;
    optionSuffix?: (lang: LanguageCode) => string;
}

function LanguageSelect({ label, value, onChange, optionSuffix }: LanguageSelectProps) {
    const id = useId();
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <label
                htmlFor={id}
                className="px-1 text-[11px] font-bold uppercase tracking-wider text-ink/50 dark:text-ink/70"
            >
                {label}
            </label>
            <div className="relative">
                <select
                    id={id}
                    value={value}
                    onChange={(event) => {
                        const next = event.target.value;
                        if (isLanguageCode(next)) onChange(next);
                    }}
                    className="w-full appearance-none truncate rounded-md border-2 border-ink/10 bg-surface py-2.5 pr-9 pl-3 text-sm font-semibold text-ink shadow-sm transition hover:border-blue-300 focus-visible:border-blue-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 sm:text-base pointer-coarse:text-base"
                >
                    {LANGUAGES.map((language) => (
                        <option key={language.code} value={language.code}>
                            {language.nativeName}
                            {optionSuffix?.(language.code) ?? ''}
                        </option>
                    ))}
                </select>
                <ChevronDown
                    size={18}
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink/40 dark:text-ink/60"
                />
            </div>
        </div>
    );
}

/** "I speak [ ] ⇄ I'm learning [ ]" language-pair picker. */
export function LanguageSwitcher({
    pair,
    onChangeSource,
    onChangeTarget,
    onSwap,
    isPairAvailable,
}: LanguageSwitcherProps) {
    return (
        <section
            aria-label="Language pair"
            className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 rounded-md bg-surface p-3 shadow-lg dark:shadow-black/40 dark:ring-1 dark:ring-white/10 sm:gap-3 sm:p-4"
        >
            <LanguageSelect label="I speak" value={pair.source} onChange={onChangeSource} />
            <button
                type="button"
                onClick={onSwap}
                aria-label="Swap languages"
                title="Swap languages"
                className="mb-0.5 inline-flex h-11 w-11 items-center justify-center rounded-md border-b-4 border-blue-800 bg-blue-600 text-white transition hover:bg-blue-700 active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
            >
                <ArrowLeftRight size={20} aria-hidden />
            </button>
            <LanguageSelect
                label="I'm learning"
                value={pair.target}
                onChange={onChangeTarget}
                optionSuffix={(lang) =>
                    lang !== pair.source && !isPairAvailable({ source: pair.source, target: lang }) ? ' (soon)' : ''
                }
            />
        </section>
    );
}
