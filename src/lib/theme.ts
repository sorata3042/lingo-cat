/**
 * Theme ("Night Cat" dark mode) logic: pure helpers plus a self-contained
 * pre-paint script string. No React and no `window` access at module load,
 * so the server `RootLayout` can import it to inline the script in `<head>`.
 */

export type ThemeSetting = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

/** Switcher order; `nextTheme` cycles through it. */
export const THEME_SETTINGS: readonly ThemeSetting[] = ['system', 'light', 'dark'];

/** localStorage key of `AppSettings` (shared with `storage.ts` and the pre-paint script). */
export const SETTINGS_STORAGE_KEY = 'lingocat:settings';

export const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

/** Browser `theme-color` per resolved theme, matching the header band (blue-600 / blue-800). */
export const THEME_COLORS: Record<ResolvedTheme, string> = {
    light: '#2563eb',
    dark: '#1e40af',
};

export function isThemeSetting(value: unknown): value is ThemeSetting {
    return typeof value === 'string' && (THEME_SETTINGS as readonly string[]).includes(value);
}

/** system → light → dark → system */
export function nextTheme(setting: ThemeSetting): ThemeSetting {
    const index = THEME_SETTINGS.indexOf(setting);
    return THEME_SETTINGS[(index + 1) % THEME_SETTINGS.length];
}

export function resolveTheme(setting: ThemeSetting, prefersDark: boolean): ResolvedTheme {
    if (setting === 'system') return prefersDark ? 'dark' : 'light';
    return setting;
}

/** Apply a resolved theme: `.dark` class, `color-scheme`, and the existing `theme-color` meta (never creates one). */
export function applyResolvedTheme(doc: Document, theme: ResolvedTheme): void {
    const root = doc.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    const meta = doc.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[theme]);
}

/**
 * Inline `<head>` script that applies the stored theme before first paint.
 * ES5-only and self-contained; mirrors `parseSettings` (invalid → 'system') and
 * `applyResolvedTheme`. Every step is in its own try/catch so blocked storage,
 * corrupt JSON or a missing `matchMedia` falls back to 'system' / light.
 */
export const THEME_INIT_SCRIPT: string = [
    '(function(){',
    "var t='system',d=false;",
    'try{',
    `var s=JSON.parse(window.localStorage.getItem(${JSON.stringify(SETTINGS_STORAGE_KEY)}));`,
    `if(s&&typeof s==='object'&&${JSON.stringify(THEME_SETTINGS)}.indexOf(s.theme)!==-1)t=s.theme;`,
    '}catch(e){}',
    'try{',
    "if(t==='system'){",
    `d=typeof window.matchMedia==='function'&&!!window.matchMedia(${JSON.stringify(DARK_MEDIA_QUERY)}).matches;`,
    "}else{d=t==='dark';}",
    '}catch(e){d=false;}',
    'try{',
    'var r=document.documentElement;',
    "if(d){r.classList.add('dark');}else{r.classList.remove('dark');}",
    "r.style.colorScheme=d?'dark':'light';",
    'var m=document.querySelector(\'meta[name="theme-color"]\');',
    `if(m)m.setAttribute('content',d?${JSON.stringify(THEME_COLORS.dark)}:${JSON.stringify(THEME_COLORS.light)});`,
    '}catch(e){}',
    '})();',
].join('');
