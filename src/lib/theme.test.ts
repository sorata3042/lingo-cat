import { describe, expect, it } from 'vitest';

import {
    applyResolvedTheme,
    DARK_MEDIA_QUERY,
    isThemeSetting,
    nextTheme,
    resolveTheme,
    SETTINGS_STORAGE_KEY,
    THEME_COLORS,
    THEME_INIT_SCRIPT,
    THEME_SETTINGS,
} from './theme';

// ---------------------------------------------------------------------------
// Hand-written DOM fakes (tests run in Node without jsdom)
// ---------------------------------------------------------------------------

class FakeClassList {
    readonly names = new Set<string>();
    add(name: string): void {
        this.names.add(name);
    }
    remove(name: string): void {
        this.names.delete(name);
    }
    toggle(name: string, force?: boolean): boolean {
        const on = force ?? !this.names.has(name);
        if (on) this.names.add(name);
        else this.names.delete(name);
        return on;
    }
    contains(name: string): boolean {
        return this.names.has(name);
    }
}

class FakeMeta {
    readonly attributes = new Map<string, string>();
    setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }
}

class FakeDocument {
    readonly documentElement = { classList: new FakeClassList(), style: { colorScheme: '' } };
    readonly selectors: string[] = [];
    constructor(readonly meta: FakeMeta | null = new FakeMeta()) {}
    querySelector(selector: string): FakeMeta | null {
        this.selectors.push(selector);
        return selector === 'meta[name="theme-color"]' ? this.meta : null;
    }
    asDocument(): Document {
        return this as unknown as Document;
    }
    get isDark(): boolean {
        return this.documentElement.classList.contains('dark');
    }
}

interface FakeWindowOptions {
    /** Raw `lingocat:settings` value (undefined = missing key). */
    stored?: string;
    /** OS prefers dark; `undefined` removes `matchMedia` entirely. */
    prefersDark?: boolean;
    getItemThrows?: boolean;
    localStorageGetterThrows?: boolean;
    matchMediaThrows?: boolean;
}

function fakeWindow(options: FakeWindowOptions): object {
    const localStorage = {
        getItem(key: string): string | null {
            if (options.getItemThrows) throw new Error('SecurityError');
            return key === SETTINGS_STORAGE_KEY && options.stored !== undefined ? options.stored : null;
        },
    };
    const win: Record<string, unknown> = {};
    Object.defineProperty(win, 'localStorage', {
        get() {
            if (options.localStorageGetterThrows) throw new Error('SecurityError');
            return localStorage;
        },
    });
    if (options.prefersDark !== undefined || options.matchMediaThrows) {
        win.matchMedia = (query: string) => {
            if (options.matchMediaThrows) throw new Error('not supported');
            return { matches: query === DARK_MEDIA_QUERY && options.prefersDark === true };
        };
    }
    return win;
}

function runInitScript(options: FakeWindowOptions, doc: FakeDocument = new FakeDocument()): FakeDocument {
    const run = new Function('window', 'document', THEME_INIT_SCRIPT) as (win: object, doc: FakeDocument) => void;
    run(fakeWindow(options), doc);
    return doc;
}

function settingsJson(theme: unknown): string {
    return JSON.stringify({ showReading: true, sourceLang: 'en', targetLang: 'ja', theme });
}

function expectApplied(doc: FakeDocument, theme: 'light' | 'dark'): void {
    expect(doc.isDark).toBe(theme === 'dark');
    expect(doc.documentElement.style.colorScheme).toBe(theme);
    expect(doc.meta?.attributes.get('content')).toBe(THEME_COLORS[theme]);
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

describe('theme constants', () => {
    it('match the header band and the settings storage key', () => {
        expect(THEME_SETTINGS).toEqual(['system', 'light', 'dark']);
        expect(THEME_COLORS).toEqual({ light: '#2563eb', dark: '#1e40af' });
        expect(DARK_MEDIA_QUERY).toBe('(prefers-color-scheme: dark)');
        expect(SETTINGS_STORAGE_KEY).toBe('lingocat:settings');
    });
});

describe('isThemeSetting', () => {
    it('accepts exactly the three settings', () => {
        for (const value of THEME_SETTINGS) expect(isThemeSetting(value)).toBe(true);
        for (const value of ['Dark', 'night', '', null, undefined, 1, ['dark'], { theme: 'dark' }]) {
            expect(isThemeSetting(value)).toBe(false);
        }
    });
});

describe('nextTheme', () => {
    it('cycles system → light → dark → system', () => {
        expect(nextTheme('system')).toBe('light');
        expect(nextTheme('light')).toBe('dark');
        expect(nextTheme('dark')).toBe('system');
    });
});

describe('resolveTheme', () => {
    it('follows the OS only for system', () => {
        expect(resolveTheme('system', true)).toBe('dark');
        expect(resolveTheme('system', false)).toBe('light');
        expect(resolveTheme('light', true)).toBe('light');
        expect(resolveTheme('dark', false)).toBe('dark');
    });
});

describe('applyResolvedTheme', () => {
    it('applies dark: class, color-scheme and theme-color', () => {
        const doc = new FakeDocument();
        applyResolvedTheme(doc.asDocument(), 'dark');
        expectApplied(doc, 'dark');
    });

    it('applies light over a previous dark state', () => {
        const doc = new FakeDocument();
        applyResolvedTheme(doc.asDocument(), 'dark');
        applyResolvedTheme(doc.asDocument(), 'light');
        expectApplied(doc, 'light');
    });

    it('does nothing to the meta when none exists', () => {
        const doc = new FakeDocument(null);
        expect(() => applyResolvedTheme(doc.asDocument(), 'dark')).not.toThrow();
        expect(doc.isDark).toBe(true);
        expect(doc.documentElement.style.colorScheme).toBe('dark');
    });
});

// ---------------------------------------------------------------------------
// Pre-paint script
// ---------------------------------------------------------------------------

describe('THEME_INIT_SCRIPT', () => {
    it('is a self-contained ES5 IIFE built from the shared constants', () => {
        expect(THEME_INIT_SCRIPT.startsWith('(function(){')).toBe(true);
        expect(THEME_INIT_SCRIPT.endsWith('})();')).toBe(true);
        for (const modern of ['=>', '`', 'let ', 'const ', 'import', '?.', '??']) {
            expect(THEME_INIT_SCRIPT).not.toContain(modern);
        }
        for (const constant of [SETTINGS_STORAGE_KEY, DARK_MEDIA_QUERY, THEME_COLORS.light, THEME_COLORS.dark]) {
            expect(THEME_INIT_SCRIPT).toContain(constant);
        }
    });

    it('applies a stored dark theme even when the OS prefers light', () => {
        expectApplied(runInitScript({ stored: settingsJson('dark'), prefersDark: false }), 'dark');
    });

    it('applies a stored light theme even when the OS prefers dark', () => {
        const doc = new FakeDocument();
        doc.documentElement.classList.add('dark');
        expectApplied(runInitScript({ stored: settingsJson('light'), prefersDark: true }, doc), 'light');
    });

    it('follows the OS for system', () => {
        expectApplied(runInitScript({ stored: settingsJson('system'), prefersDark: true }), 'dark');
        expectApplied(runInitScript({ stored: settingsJson('system'), prefersDark: false }), 'light');
    });

    it('treats missing settings or a missing theme as system', () => {
        expectApplied(runInitScript({ prefersDark: true }), 'dark');
        expectApplied(runInitScript({ stored: JSON.stringify({ showReading: true }), prefersDark: true }), 'dark');
    });

    it('treats corrupt JSON as system', () => {
        expectApplied(runInitScript({ stored: '{oops', prefersDark: true }), 'dark');
        expectApplied(runInitScript({ stored: 'null', prefersDark: false }), 'light');
    });

    it('treats an invalid theme as system', () => {
        for (const theme of ['night', 'DARK', 1, null, ['dark']]) {
            expectApplied(runInitScript({ stored: settingsJson(theme), prefersDark: false }), 'light');
            expectApplied(runInitScript({ stored: settingsJson(theme), prefersDark: true }), 'dark');
        }
    });

    it('treats blocked storage as system without throwing', () => {
        expectApplied(runInitScript({ getItemThrows: true, prefersDark: true }), 'dark');
        expectApplied(runInitScript({ localStorageGetterThrows: true, prefersDark: true }), 'dark');
        expectApplied(runInitScript({ localStorageGetterThrows: true, prefersDark: false }), 'light');
    });

    it('falls back to light when matchMedia is missing or throws', () => {
        expectApplied(runInitScript({ stored: settingsJson('system') }), 'light');
        expectApplied(runInitScript({ stored: settingsJson('system'), matchMediaThrows: true }), 'light');
        expectApplied(runInitScript({ stored: settingsJson('dark') }), 'dark');
    });

    it('leaves a missing theme-color meta alone', () => {
        const doc = runInitScript({ stored: settingsJson('dark') }, new FakeDocument(null));
        expect(doc.isDark).toBe(true);
        expect(doc.documentElement.style.colorScheme).toBe('dark');
        expect(doc.selectors).toEqual(['meta[name="theme-color"]']);
    });

    it('never throws, even without a usable document', () => {
        const run = () => {
            new Function('window', 'document', THEME_INIT_SCRIPT)({}, {});
        };
        expect(run).not.toThrow();
    });
});
