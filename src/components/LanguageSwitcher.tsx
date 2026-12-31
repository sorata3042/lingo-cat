'use client';

import { ArrowLeftRight, ChevronDown } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { getLanguage, isLanguageCode, LANGUAGES } from '@/data/languages';
import type { LanguagePair } from '@/lib/pair';
import type { LanguageCode } from '@/types/card';

import { useDismiss } from './useDismiss';

interface LanguageSwitcherProps {
    pair: LanguagePair;
    onChangeSource: (lang: LanguageCode) => void;
    onChangeTarget: (lang: LanguageCode) => void;
    onSwap: () => void;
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

export function LanguageSwitcher({
    pair,
    onChangeSource,
    onChangeTarget,
    onSwap,
    isPairAvailable,
}: LanguageSwitcherProps) {
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const panelId = useId();
    const source = getLanguage(pair.source);
    const target = getLanguage(pair.target);

    useDismiss(open, containerRef, (restoreFocus) => {
        setOpen(false);
        if (restoreFocus) buttonRef.current?.focus();
    });

    return (
        <div ref={containerRef} className="relative min-w-0">
            <button
                ref={buttonRef}
                type="button"
                onClick={() => setOpen((current) => !current)}
                aria-expanded={open}
                aria-controls={panelId}
                aria-label={`Change languages: ${source.nativeName} → ${target.nativeName}`}
                className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-md bg-white/15 px-3 py-1 text-left text-sm font-bold text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40 pointer-coarse:min-h-11"
            >
                <span className="min-w-0">
                    <span lang={source.code} className={`whitespace-nowrap ${source.fontClass}`}>
                        {source.nativeName}
                    </span>{' '}
                    →{' '}
                    <span lang={target.code} className={`whitespace-nowrap ${target.fontClass}`}>
                        {target.nativeName}
                    </span>
                </span>
                <ChevronDown size={18} aria-hidden className="shrink-0" />
            </button>

            {open && (
                <div
                    id={panelId}
                    role="dialog"
                    aria-label="Language pair"
                    className="absolute top-full left-0 z-30 mt-2 flex w-[min(18.75rem,calc(100vw-2rem-var(--safe-left)-var(--safe-right)))] flex-col gap-3 rounded-xl bg-surface p-4 text-ink shadow-xl ring-1 ring-ink/10 dark:shadow-black/40 dark:ring-white/10"
                >
                    <LanguageSelect label="I speak" value={pair.source} onChange={onChangeSource} />
                    <LanguageSelect
                        label="I'm learning"
                        value={pair.target}
                        onChange={onChangeTarget}
                        optionSuffix={(lang) =>
                            lang !== pair.source && !isPairAvailable({ source: pair.source, target: lang })
                                ? ' (soon)'
                                : ''
                        }
                    />
                    <button
                        type="button"
                        onClick={onSwap}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border-2 border-blue-500 bg-surface px-4 text-sm font-bold text-blue-600 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/40"
                    >
                        <ArrowLeftRight size={18} aria-hidden />
                        Swap languages
                    </button>
                </div>
            )}
        </div>
    );
}
