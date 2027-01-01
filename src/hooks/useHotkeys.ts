'use client';

import { useEffect, useEffectEvent } from 'react';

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

function isPressable(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest('button, a[href]') !== null;
}

function bindingName(event: KeyboardEvent): string | null {
    if (event.altKey) return null;
    if (!event.ctrlKey && !event.metaKey) return normalizeKey(event);
    return event.shiftKey ? null : `Mod+${normalizeKey(event)}`;
}

export function useHotkeys(bindings: HotkeyMap, enabled = true): void {
    const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
        if (event.defaultPrevented || isTypingTarget(event.target)) return;
        const name = bindingName(event);
        if (name === 'Space' && isPressable(event.target)) return;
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
