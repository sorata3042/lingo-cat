/**
 * Session URL codec: pure functions that map the address bar's query string to
 * a session route and back, so a Learn, Quiz, Review or Tough Cats session can be
 * linked, refreshed and navigated with the browser's Back button.
 *
 *   /                                     home
 *   /?view=learn&level=cafe&pair=en-ja    Learn one level
 *   /?view=quiz&level=cafe&pair=en-ja     Quiz one level
 *   /?view=review&pair=en-ja              Review All Due
 *   /?view=tough&pair=en-ja               Tough Cats (ungraded drill)
 *
 * Parsing validates against the concepts the app was given. A link that can't
 * be played (unknown view, bad pair, unknown level, nothing to play for the
 * pair) yields a short friendly reason the app shows as a toast on its way home.
 * No DOM access: callers pass `location.search` in and push the result out.
 */
import { getLanguage, isLanguageCode } from '@/data/languages';
import type { ConceptCard } from '@/types/card';

import { buildPairSyllabus, hasPairCards, type LanguagePair } from './pair';

export type SessionRoute =
    | { view: 'home' }
    | { view: 'learn' | 'quiz'; levelId: string; pair: LanguagePair }
    | { view: 'review' | 'tough'; pair: LanguagePair };

export type SessionRouteResult = { ok: true; route: SessionRoute } | { ok: false; reason: string };

const INVALID_LINK = "That lesson link isn't valid, so we took you home.";
const INVALID_PAIR = "That link's language pair isn't valid, so we took you home.";
const MISSING_LEVEL = "That lesson link doesn't say which level to open, so we took you home.";
const UNKNOWN_LEVEL = "That level doesn't exist, so we took you home.";

/** "English → 日本語", using each language's native name. */
const pairName = (pair: LanguagePair) =>
    `${getLanguage(pair.source).nativeName} → ${getLanguage(pair.target).nativeName}`;

/** URL form of a pair, e.g. "en-ja". */
export function formatPairParam(pair: LanguagePair): string {
    return `${pair.source}-${pair.target}`;
}

/** Parse "en-ja" into a pair; null when missing, malformed, unknown or same-language. */
export function parsePairParam(value: string | null): LanguagePair | null {
    if (value === null) return null;
    const parts = value.split('-');
    if (parts.length !== 2) return null;
    const [source, target] = parts;
    if (!isLanguageCode(source) || !isLanguageCode(target) || source === target) return null;
    return { source, target };
}

/** Route for a query string (`''`, `'?view=…'` or `'view=…'`), validated against `concepts`. */
export function parseSessionUrl(search: string, concepts: readonly ConceptCard[]): SessionRouteResult {
    const params = new URLSearchParams(search);
    const view = params.get('view');
    if (view === null || view === 'home') return { ok: true, route: { view: 'home' } };
    if (view !== 'learn' && view !== 'quiz' && view !== 'review' && view !== 'tough') {
        return { ok: false, reason: INVALID_LINK };
    }

    const pair = parsePairParam(params.get('pair'));
    if (!pair) return { ok: false, reason: INVALID_PAIR };
    if (!hasPairCards(concepts, pair)) {
        return { ok: false, reason: `There are no lessons for ${pairName(pair)} yet, so we took you home.` };
    }
    if (view === 'review' || view === 'tough') return { ok: true, route: { view, pair } };

    const levelId = params.get('level');
    if (!levelId) return { ok: false, reason: MISSING_LEVEL };
    if (!concepts.some((concept) => concept.levelId === levelId)) return { ok: false, reason: UNKNOWN_LEVEL };
    if (!buildPairSyllabus(concepts, pair).levels.some((level) => level.id === levelId)) {
        return { ok: false, reason: `That level isn't available for ${pairName(pair)} yet, so we took you home.` };
    }
    return { ok: true, route: { view, levelId, pair } };
}

/** Address for a route: "/" for home, otherwise "/?view=…[&level=…]&pair=…". */
export function sessionUrl(route: SessionRoute): string {
    if (route.view === 'home') return '/';
    const params = new URLSearchParams({ view: route.view });
    if ('levelId' in route) params.set('level', route.levelId);
    params.set('pair', formatPairParam(route.pair));
    return `/?${params.toString()}`;
}
