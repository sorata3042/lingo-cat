'use client';

import { useEffect, useEffectEvent } from 'react';

/**
 * Key names as used in the bindings map: single characters are lowercased
 * ("r", "1"), plus "Space", "Enter", "Escape", "ArrowLeft", "ArrowRight".
 */
export type HotkeyMap = Partial<Record<string, (event: KeyboardEvent) => void>>;

function normalizeKey(event: KeyboardEvent): string {
    if (event.code === 'Space' || event.key === ' ') return 'Space';
    return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return target.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * Global keyboard shortcuts. Handled keys call `preventDefault()` so that,
 * e.g., Enter on a focused button doesn't also "click" it, and Space doesn't
 * scroll the page.
 */
export function useHotkeys(bindings: HotkeyMap, enabled = true): void {
    const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
        if (isTypingTarget(event.target)) return;
        const handler = bindings[normalizeKey(event)];
        if (!handler) return;
        event.preventDefault();
        if (event.repeat) return;
        handler(event);
    });

    useEffect(() => {
        if (!enabled) return;
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [enabled]);
}
