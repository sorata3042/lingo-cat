'use client';

import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';

import { useLingoCat } from '@/hooks/useLingoCat';
import { THEME_SETTINGS, type ThemeSetting } from '@/lib/theme';

const OPTIONS: Record<ThemeSetting, { label: string; icon: LucideIcon }> = {
    system: { label: 'System', icon: Monitor },
    light: { label: 'Light', icon: Sun },
    dark: { label: 'Dark', icon: Moon },
};

const PREV_KEYS = new Set(['ArrowLeft', 'ArrowUp']);
const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown']);

/**
 * System / Light / Dark segmented control for the blue band (ARIA radio group with roving
 * tabindex: arrow keys move focus and select). Until the store has hydrated no option is
 * checked and the buttons are disabled, so the prerendered markup never claims a stored
 * theme it can't know (and hydration matches it).
 */
export function ThemeSwitcher() {
    const { hydrated, settings, store } = useLingoCat();
    const current: ThemeSetting | null = hydrated ? settings.theme : null;
    const buttons = useRef<Partial<Record<ThemeSetting, HTMLButtonElement | null>>>({});

    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, value: ThemeSetting) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const step = PREV_KEYS.has(event.key) ? -1 : NEXT_KEYS.has(event.key) ? 1 : 0;
        if (step === 0) return;
        // Also keeps the arrow keys from scrolling and from app hotkeys (useHotkeys skips prevented events).
        event.preventDefault();
        const index = THEME_SETTINGS.indexOf(value);
        const next = THEME_SETTINGS[(index + step + THEME_SETTINGS.length) % THEME_SETTINGS.length];
        store.setTheme(next);
        buttons.current[next]?.focus();
    };

    return (
        <div
            role="radiogroup"
            aria-label="Theme"
            className="inline-flex h-10 shrink-0 items-center gap-0.5 rounded-md bg-white/15 p-1 pointer-coarse:h-12 pointer-coarse:p-0.5"
        >
            {THEME_SETTINGS.map((value) => {
                const { label, icon: Icon } = OPTIONS[value];
                const checked = current === value;
                // Roving tabindex: the checked option, or the first one while nothing is checked.
                const tabbable = current === null ? value === THEME_SETTINGS[0] : checked;
                return (
                    <button
                        key={value}
                        ref={(node) => {
                            buttons.current[value] = node;
                        }}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        aria-label={label}
                        title={`${label} theme`}
                        tabIndex={tabbable ? 0 : -1}
                        disabled={!hydrated}
                        onClick={() => store.setTheme(value)}
                        onKeyDown={(event) => onKeyDown(event, value)}
                        className={`inline-flex h-8 w-7 items-center sm:w-8 pointer-coarse:h-11 pointer-coarse:w-11 justify-center rounded transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40 ${
                            checked
                                ? 'bg-white text-blue-700 shadow-sm dark:bg-blue-950 dark:text-white'
                                : 'text-white hover:bg-white/20'
                        }`}
                    >
                        <Icon size={16} aria-hidden />
                    </button>
                );
            })}
        </div>
    );
}
