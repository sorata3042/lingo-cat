'use client';

import { ChevronDown } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { getLanguage } from '@/data/languages';
import type { OpenPath, PairSection } from '@/lib/path';
import { getPairProgress } from '@/lib/srs';
import type { LanguageCode, PairKey, ProgressMap } from '@/types/card';

import { LevelIcon } from './LevelIcon';
import { useDismiss } from './useDismiss';

interface SectionSelectorProps {
    sections: readonly PairSection[];
    shown: PairSection;
    open: OpenPath | null;
    progress: ProgressMap;
    pairKey: PairKey;
    targetLang: LanguageCode;
    onSelect: (sectionId: string) => void;
}

const unitRange = ({ firstUnit, lastUnit }: PairSection) =>
    firstUnit === lastUnit ? `Unit ${firstUnit}` : `Units ${firstUnit}–${lastUnit}`;

function SectionLabel({ section, targetLang }: { section: PairSection; targetLang: LanguageCode }) {
    return (
        <span className="min-w-0">
            <span className="block text-lg font-extrabold text-ink">{section.title}</span>
            <span className="block text-sm font-semibold text-ink/70">
                {unitRange(section)}
                {section.examLabel && ` · ${getLanguage(targetLang).name} ${section.examLabel}`}
            </span>
        </span>
    );
}

export function SectionSelector({
    sections,
    shown,
    open,
    progress,
    pairKey,
    targetLang,
    onSelect,
}: SectionSelectorProps) {
    const [expanded, setExpanded] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const listId = useId();

    const close = (restoreFocus: boolean) => {
        setExpanded(false);
        if (restoreFocus) buttonRef.current?.focus();
    };
    useDismiss(expanded, containerRef, close);

    const learnedUnits = (section: PairSection) =>
        section.levels.filter((level) =>
            level.cards.every((card) => getPairProgress(progress, pairKey, card.id) !== undefined),
        ).length;

    return (
        // The ::before strip hides content scrolling past under a notch or status bar.
        <div className="sticky top-[var(--safe-top)] z-20 bg-canvas py-2 before:absolute before:inset-x-0 before:bottom-full before:h-[var(--safe-top)] before:bg-canvas">
            <div ref={containerRef} className="relative">
                <button
                    ref={buttonRef}
                    type="button"
                    onClick={() => setExpanded((current) => !current)}
                    aria-expanded={expanded}
                    aria-controls={listId}
                    className="flex min-h-15 w-full items-center justify-between gap-3 rounded-xl border-2 border-ink/10 bg-surface px-4 py-2 text-left transition hover:border-blue-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-400/40"
                >
                    <SectionLabel section={shown} targetLang={targetLang} />
                    <ChevronDown size={18} aria-hidden className="shrink-0" />
                </button>

                {expanded && (
                    <ul
                        id={listId}
                        aria-label="Sections"
                        className="absolute inset-x-0 top-full mt-2 max-h-[60dvh] overflow-y-auto rounded-xl bg-surface p-2 shadow-xl ring-1 ring-ink/10 dark:shadow-black/40 dark:ring-white/10"
                    >
                        {sections.map((section) => {
                            const comingSoon = section.levels.length === 0;
                            const locked = open !== null && !section.levels.some(({ id }) => open.levelIds.has(id));
                            return (
                                <li key={section.id}>
                                    <button
                                        type="button"
                                        aria-current={section.id === shown.id ? 'true' : undefined}
                                        onClick={() => {
                                            onSelect(section.id);
                                            close(true);
                                        }}
                                        className="flex min-h-15 w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 aria-[current]:bg-blue-500/15 dark:hover:bg-white/10"
                                    >
                                        <SectionLabel section={section} targetLang={targetLang} />
                                        {comingSoon ? (
                                            <span className="shrink-0 text-sm font-bold text-violet-700 dark:text-violet-300">
                                                Coming soon
                                            </span>
                                        ) : locked ? (
                                            <>
                                                <LevelIcon icon="locked" className="h-6 w-6 shrink-0 grayscale" />
                                                <span className="sr-only">Locked</span>
                                            </>
                                        ) : (
                                            <span className="shrink-0 text-sm font-bold text-blue-600 dark:text-blue-400">
                                                {learnedUnits(section)} learned
                                            </span>
                                        )}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>
    );
}
