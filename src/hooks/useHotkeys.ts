'use client';

import { useEffect, useEffectEvent } from 'react';

/**
 * Key names as used in the bindings map: single characters are lowercased
 * ("r", "1"), plus "Space", "Enter", "Escape", "ArrowLeft", "ArrowRight".
 * "Mod+z" means Ctrl or Cmd with that key, without Shift or Alt. Plain bindings never
 * fire with Ctrl, Cmd or Alt held.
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

/** The name the event is bound under, or null for a modifier combination that can't be bound. */
function bindingName(event: KeyboardEvent): string | null {
    if (event.altKey) return null;
    if (!event.ctrlKey && !event.metaKey) return normalizeKey(event);
    return event.shiftKey ? null : `Mod+${normalizeKey(event)}`;
}

/**
 * Global keyboard shortcuts. Handled keys call `preventDefault()` so that,
 * e.g., Enter on a focused button doesn't also "click" it, and Space doesn't
 * scroll the page.
 */
export function useHotkeys(bindings: HotkeyMap, enabled = true): void {
    const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
        if (event.defaultPrevented || isTypingTarget(event.target)) return;
        const name = bindingName(event);
        const handler = name === null ? undefined : bindings[name];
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
