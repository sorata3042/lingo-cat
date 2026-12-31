import { getLanguage, isLanguageCode } from '@/data/languages';
import type { ConceptCard, SectionInfo } from '@/types/card';

import { buildPairSyllabus, hasPairCards, type LanguagePair } from './pair';

export type SessionRoute =
    | { view: 'home' }
    | { view: 'learn' | 'quiz' | 'testout'; levelId: string; pair: LanguagePair }
    | { view: 'review' | 'tough'; pair: LanguagePair }
    | { view: 'testout' | 'checkpoint'; sectionId: string; pair: LanguagePair };

export type SessionRouteResult = { ok: true; route: SessionRoute } | { ok: false; reason: string };

const INVALID_LINK = "That lesson link isn't valid, so we took you home.";
const INVALID_PAIR = "That link's language pair isn't valid, so we took you home.";
const MISSING_LEVEL = "That lesson link doesn't say which level to open, so we took you home.";
const UNKNOWN_LEVEL = "That level doesn't exist, so we took you home.";
const MISSING_SECTION = "That lesson link doesn't say which section to open, so we took you home.";
const UNKNOWN_SECTION = "That section doesn't exist, so we took you home.";

const SESSION_VIEWS = ['learn', 'quiz', 'review', 'tough', 'testout', 'checkpoint'] as const;
type SessionView = (typeof SESSION_VIEWS)[number];

const isSessionView = (value: string): value is SessionView => (SESSION_VIEWS as readonly string[]).includes(value);

const pairName = (pair: LanguagePair) =>
    `${getLanguage(pair.source).nativeName} → ${getLanguage(pair.target).nativeName}`;

export function formatPairParam(pair: LanguagePair): string {
    return `${pair.source}-${pair.target}`;
}

export function parsePairParam(value: string | null): LanguagePair | null {
    if (value === null) return null;
    const parts = value.split('-');
    if (parts.length !== 2) return null;
    const [source, target] = parts;
    if (!isLanguageCode(source) || !isLanguageCode(target) || source === target) return null;
    return { source, target };
}

export function parseSessionUrl(
    search: string,
    concepts: readonly ConceptCard[],
    sections: readonly SectionInfo[],
): SessionRouteResult {
    const params = new URLSearchParams(search);
    const view = params.get('view');
    if (view === null || view === 'home') return { ok: true, route: { view: 'home' } };
    if (!isSessionView(view)) return { ok: false, reason: INVALID_LINK };

    const pair = parsePairParam(params.get('pair'));
    if (!pair) return { ok: false, reason: INVALID_PAIR };
    if (!hasPairCards(concepts, pair)) {
        return { ok: false, reason: `There are no lessons for ${pairName(pair)} yet, so we took you home.` };
    }
    if (view === 'review' || view === 'tough') return { ok: true, route: { view, pair } };

    const playable = new Set(buildPairSyllabus(concepts, pair).levels.map((level) => level.id));

    if (view === 'testout' && params.has('level') === params.has('section')) {
        return { ok: false, reason: INVALID_LINK };
    }
    if (view === 'checkpoint' || (view === 'testout' && params.has('section'))) {
        const sectionId = params.get('section');
        if (!sectionId) return { ok: false, reason: MISSING_SECTION };
        const section = sections.find(({ id }) => id === sectionId);
        if (!section) return { ok: false, reason: UNKNOWN_SECTION };
        if (!section.levels.some((level) => playable.has(level.id))) {
            return {
                ok: false,
                reason: `That section isn't available for ${pairName(pair)} yet, so we took you home.`,
            };
        }
        return { ok: true, route: { view, sectionId, pair } };
    }

    const levelId = params.get('level');
    if (!levelId) return { ok: false, reason: MISSING_LEVEL };
    if (!concepts.some((concept) => concept.levelId === levelId)) return { ok: false, reason: UNKNOWN_LEVEL };
    if (!playable.has(levelId)) {
        return { ok: false, reason: `That level isn't available for ${pairName(pair)} yet, so we took you home.` };
    }
    return { ok: true, route: { view, levelId, pair } };
}

export function sessionUrl(route: SessionRoute): string {
    if (route.view === 'home') return '/';
    const params = new URLSearchParams({ view: route.view });
    if ('levelId' in route) params.set('level', route.levelId);
    if ('sectionId' in route) params.set('section', route.sectionId);
    params.set('pair', formatPairParam(route.pair));
    return `/?${params.toString()}`;
}
