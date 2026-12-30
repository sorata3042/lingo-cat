import { describe, expect, it } from 'vitest';

import type { ConceptCard, LanguageCode, LocalizedPhrase, SectionInfo } from '@/types/card';

import type { LanguagePair } from './pair';
import { formatPairParam, parsePairParam, parseSessionUrl, sessionUrl, type SessionRoute } from './sessionUrl';

function concept(
    slug: string,
    level: number,
    levelId: string,
    translations: Partial<Record<LanguageCode, LocalizedPhrase>>,
): ConceptCard {
    const id = `${slug}-cat-01`;
    return { id, level, levelId, levelTitle: { en: levelId }, imageUrl: `/cats/${id}.jpg`, translations };
}

// en-ja plays greetings + cafe; vi-ja plays greetings only; ko-ja plays nothing.
const CONCEPTS: ConceptCard[] = [
    concept('hello', 1, 'greetings', {
        en: { text: 'Hello' },
        ja: { text: 'こんにちは' },
        vi: { text: 'Xin chào' },
    }),
    concept('yes', 1, 'greetings', { en: { text: 'Yes' }, ja: { text: 'はい' } }),
    concept('coffee', 2, 'cafe', { en: { text: 'Coffee' }, ja: { text: 'コーヒー' } }),
];

const SECTIONS: SectionInfo[] = [
    { id: 'beginner-1', title: { en: 'One' }, examLabels: {}, levels: [{ id: 'greetings', icon: 'waving-hand' }] },
    { id: 'beginner-2', title: { en: 'Two' }, examLabels: {}, levels: [{ id: 'cafe', icon: 'hot-beverage' }] },
];

const enJa: LanguagePair = { source: 'en', target: 'ja' };
const viJa: LanguagePair = { source: 'vi', target: 'ja' };
const jaEn: LanguagePair = { source: 'ja', target: 'en' };
const jaVi: LanguagePair = { source: 'ja', target: 'vi' };

const parse = (search: string) => parseSessionUrl(search, CONCEPTS, SECTIONS);
const rejected = (reason: string) => ({ ok: false, reason });

describe('formatPairParam / parsePairParam', () => {
    it('formats a pair as "source-target"', () => {
        expect(formatPairParam(enJa)).toBe('en-ja');
        expect(formatPairParam(viJa)).toBe('vi-ja');
    });

    it('parses a valid pair', () => {
        expect(parsePairParam('en-ja')).toEqual(enJa);
        expect(parsePairParam('vi-es')).toEqual({ source: 'vi', target: 'es' });
    });

    it.each<[string, string | null]>([
        ['missing', null],
        ['empty', ''],
        ['a single language', 'en'],
        ['no separator', 'enja'],
        ['the arrow form', 'en->ja'],
        ['three languages', 'en-ja-ko'],
        ['an unknown language', 'en-fr'],
        ['uppercase codes', 'EN-JA'],
        ['the same language twice', 'ja-ja'],
    ])('rejects %s', (_, value) => {
        expect(parsePairParam(value)).toBeNull();
    });
});

describe('parseSessionUrl', () => {
    describe('home', () => {
        it.each(['', '?', '?view=home', 'view=home', '?utm_source=mail', '?view=home&level=cafe&pair=xx'])(
            'treats %j as home',
            (search) => {
                expect(parse(search)).toEqual({ ok: true, route: { view: 'home' } });
            },
        );
    });

    describe('accepted sessions', () => {
        it('parses learn and quiz routes, with or without the leading "?"', () => {
            expect(parse('?view=learn&level=cafe&pair=en-ja')).toEqual({
                ok: true,
                route: { view: 'learn', levelId: 'cafe', pair: enJa },
            });
            expect(parse('view=quiz&pair=vi-ja&level=greetings')).toEqual({
                ok: true,
                route: { view: 'quiz', levelId: 'greetings', pair: viJa },
            });
        });

        it('parses a review route and ignores a stray level', () => {
            expect(parse('?view=review&pair=en-ja')).toEqual({ ok: true, route: { view: 'review', pair: enJa } });
            expect(parse('?view=review&pair=vi-ja&level=cafe')).toEqual({
                ok: true,
                route: { view: 'review', pair: viJa },
            });
        });

        it('parses a tough route and ignores a stray level', () => {
            expect(parse('?view=tough&pair=en-ja')).toEqual({ ok: true, route: { view: 'tough', pair: enJa } });
            expect(parse('?view=tough&pair=vi-ja&level=cafe')).toEqual({
                ok: true,
                route: { view: 'tough', pair: viJa },
            });
        });

        it('parses a test-out of a level or of a section', () => {
            expect(parse('?view=testout&level=cafe&pair=en-ja')).toEqual({
                ok: true,
                route: { view: 'testout', levelId: 'cafe', pair: enJa },
            });
            expect(parse('?view=testout&section=beginner-1&pair=vi-ja')).toEqual({
                ok: true,
                route: { view: 'testout', sectionId: 'beginner-1', pair: viJa },
            });
        });

        it('parses a checkpoint route and ignores a stray level', () => {
            const expected = { ok: true, route: { view: 'checkpoint', sectionId: 'beginner-2', pair: enJa } };
            expect(parse('?view=checkpoint&section=beginner-2&pair=en-ja')).toEqual(expected);
            expect(parse('?view=checkpoint&section=beginner-2&level=greetings&pair=en-ja')).toEqual(expected);
        });
    });

    describe('rejected sessions', () => {
        const NO_VI = "isn't available for Tiếng Việt → 日本語 yet";

        it.each([
            ['?view=testout&pair=en-ja', "That lesson link isn't valid"],
            ['?view=testout&level=greetings&section=beginner-1&pair=en-ja', "That lesson link isn't valid"],
            ['?view=testout&level=&pair=en-ja', "That lesson link doesn't say which level to open"],
            ['?view=testout&level=moon&pair=en-ja', "That level doesn't exist"],
            ['?view=testout&level=cafe&pair=vi-ja', `That level ${NO_VI}`],
            ['?view=testout&section=&pair=en-ja', "That lesson link doesn't say which section to open"],
            ['?view=testout&section=moon&pair=en-ja', "That section doesn't exist"],
            ['?view=testout&section=beginner-2&pair=vi-ja', `That section ${NO_VI}`],
            ['?view=testout&level=cafe', "That link's language pair isn't valid"],
            ['?view=checkpoint&pair=en-ja', "That lesson link doesn't say which section to open"],
            ['?view=checkpoint&section=moon&pair=en-ja', "That section doesn't exist"],
            ['?view=checkpoint&section=beginner-2&pair=vi-ja', `That section ${NO_VI}`],
            ['?view=checkpoint&section=beginner-1&pair=ko-ja', 'There are no lessons for 한국어 → 日本語 yet'],
        ])('rejects the test-out or checkpoint link %j', (search, reason) => {
            expect(parse(search)).toEqual(rejected(`${reason}, so we took you home.`));
        });

        it.each([
            '?view=settings&pair=en-ja',
            '?view=&pair=en-ja',
            '?view=LEARN&level=cafe&pair=en-ja',
            '?view=TOUGH&pair=en-ja',
        ])('rejects the unknown view in %j', (search) => {
            expect(parse(search)).toEqual(rejected("That lesson link isn't valid, so we took you home."));
        });

        it.each([
            '?view=learn&level=cafe',
            '?view=quiz&level=cafe&pair=',
            '?view=learn&level=cafe&pair=en',
            '?view=learn&level=cafe&pair=en-fr',
            '?view=learn&level=cafe&pair=ja-ja',
            '?view=review',
            '?view=review&pair=en-ja-ko',
            '?view=tough',
            '?view=tough&pair=en-ja-ko',
        ])('rejects the missing or invalid pair in %j', (search) => {
            expect(parse(search)).toEqual(rejected("That link's language pair isn't valid, so we took you home."));
        });

        it('rejects a pair with no playable cards, naming it in native script', () => {
            const reason = 'There are no lessons for 한국어 → 日本語 yet, so we took you home.';
            expect(parse('?view=learn&level=greetings&pair=ko-ja')).toEqual(rejected(reason));
            expect(parse('?view=review&pair=ko-ja')).toEqual(rejected(reason));
            expect(parse('?view=tough&pair=ko-ja')).toEqual(rejected(reason));
        });

        it.each(['?view=learn&pair=en-ja', '?view=quiz&level=&pair=en-ja'])(
            'rejects the missing level in %j',
            (search) => {
                expect(parse(search)).toEqual(
                    rejected("That lesson link doesn't say which level to open, so we took you home."),
                );
            },
        );

        it('rejects an unknown level id', () => {
            expect(parse('?view=quiz&level=moon&pair=en-ja')).toEqual(
                rejected("That level doesn't exist, so we took you home."),
            );
            expect(parse('?view=learn&level=Cafe&pair=en-ja')).toEqual(
                rejected("That level doesn't exist, so we took you home."),
            );
        });

        it('rejects a level with no cards for the pair', () => {
            expect(parse('?view=learn&level=cafe&pair=vi-ja')).toEqual(
                rejected("That level isn't available for Tiếng Việt → 日本語 yet, so we took you home."),
            );
        });
    });
});

describe('sessionUrl', () => {
    it('builds canonical addresses', () => {
        expect(sessionUrl({ view: 'home' })).toBe('/');
        expect(sessionUrl({ view: 'learn', levelId: 'cafe', pair: enJa })).toBe('/?view=learn&level=cafe&pair=en-ja');
        expect(sessionUrl({ view: 'quiz', levelId: 'cafe', pair: enJa })).toBe('/?view=quiz&level=cafe&pair=en-ja');
        expect(sessionUrl({ view: 'review', pair: enJa })).toBe('/?view=review&pair=en-ja');
        expect(sessionUrl({ view: 'tough', pair: enJa })).toBe('/?view=tough&pair=en-ja');
        expect(sessionUrl({ view: 'testout', levelId: 'cafe', pair: enJa })).toBe(
            '/?view=testout&level=cafe&pair=en-ja',
        );
        expect(sessionUrl({ view: 'testout', sectionId: 'beginner-1', pair: enJa })).toBe(
            '/?view=testout&section=beginner-1&pair=en-ja',
        );
        expect(sessionUrl({ view: 'checkpoint', sectionId: 'beginner-1', pair: enJa })).toBe(
            '/?view=checkpoint&section=beginner-1&pair=en-ja',
        );
    });

    it('round-trips every valid route', () => {
        const routes: SessionRoute[] = [
            { view: 'home' },
            { view: 'review', pair: enJa },
            { view: 'review', pair: viJa },
            { view: 'review', pair: jaVi },
            { view: 'tough', pair: enJa },
            { view: 'tough', pair: jaVi },
            ...(['testout', 'checkpoint'] as const).flatMap((view) => [
                { view, sectionId: 'beginner-1', pair: viJa },
                { view, sectionId: 'beginner-2', pair: jaEn },
            ]),
            ...(['learn', 'quiz', 'testout'] as const).flatMap((view) => [
                { view, levelId: 'greetings', pair: enJa },
                { view, levelId: 'cafe', pair: enJa },
                { view, levelId: 'cafe', pair: jaEn },
                { view, levelId: 'greetings', pair: viJa },
            ]),
        ];
        for (const route of routes) {
            const url = sessionUrl(route);
            expect(parse(url.slice(1)), url).toEqual({ ok: true, route });
        }
    });
});
