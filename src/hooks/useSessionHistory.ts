'use client';

import { useEffectEvent, useLayoutEffect } from 'react';

import type { SessionStorageLike } from '@/lib/sessionState';

/**
 * Browser-history helpers for session URLs (`/?view=…`). They use the native
 * `window.history` API, which Next.js integrates into its router, so `/` stays
 * static: no `useSearchParams` or router pushes. Only call them from effects or
 * event handlers, never during render.
 *
 * Entries the app creates carry `{ lingocatSession, fromHome }` as their state
 * data. Only those two fields are passed: Next.js's patched `pushState` and
 * `replaceState` copy its own internals (`__NA`, tree) into the entry.
 *
 * Every session entry sits directly on top of a Home entry (`/`): sessions
 * started from Home push onto it, and a fresh deep link swaps its own entry for
 * Home and pushes the session on top. So Back from a session always lands on
 * Home without leaving the site.
 */

/** Our part of `history.state` on a session entry. */
export interface SessionHistoryEntry {
    /** Id of the persisted session this entry belongs to, or null for entries we didn't create. */
    sessionId: string | null;
    /**
     * True when the entry below is our Home entry, so `history.back()` returns there.
     * Every entry created now has it; false only for unknown or older entries.
     */
    fromHome: boolean;
}

export function readHistoryEntry(): SessionHistoryEntry {
    const state: unknown = window.history.state;
    if (typeof state !== 'object' || state === null) return { sessionId: null, fromHome: false };
    const { lingocatSession, fromHome } = state as { lingocatSession?: unknown; fromHome?: unknown };
    return {
        sessionId: typeof lingocatSession === 'string' && lingocatSession !== '' ? lingocatSession : null,
        fromHome: fromHome === true,
    };
}

/** Add a session entry on top of the current entry, which must be Home (Back returns to it). */
export function pushSessionEntry(sessionId: string, url: string): void {
    window.history.pushState({ lingocatSession: sessionId, fromHome: true }, '', url);
}

/** Swap the current entry for Home, then push a session entry on top, so Back lands on Home. */
export function pushSessionOverHome(sessionId: string, url: string): void {
    replaceWithHome();
    pushSessionEntry(sessionId, url);
}

/** Swap the current entry for a session entry, keeping what lies below it (`fromHome`). */
export function replaceSessionEntry(sessionId: string, url: string, fromHome: boolean): void {
    window.history.replaceState({ lingocatSession: sessionId, fromHome }, '', url);
}

/** Swap the current entry for Home (`/`). */
export function replaceWithHome(): void {
    window.history.replaceState(null, '', '/');
}

/** Random id for a new session (handlers and effects only). */
export function newSessionId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

/** The tab's `sessionStorage`, or null where it is unavailable or blocked. */
export function getSessionStorage(): SessionStorageLike | null {
    try {
        return window.sessionStorage;
    } catch {
        return null;
    }
}

/**
 * Calls `resolve` once `enabled` becomes true (after the store has hydrated) and
 * again on every `popstate` (Back/Forward). `resolve` should read the current
 * location and history state itself, so repeated calls are idempotent.
 *
 * The first call runs in a layout effect, so a session restored from the URL
 * replaces Home in the same frame instead of after one painted Home commit.
 */
export function useSessionHistory(enabled: boolean, resolve: () => void): void {
    const onResolve = useEffectEvent(resolve);

    useLayoutEffect(() => {
        if (!enabled) return;
        onResolve();
        const onPopState = () => onResolve();
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, [enabled]);
}
