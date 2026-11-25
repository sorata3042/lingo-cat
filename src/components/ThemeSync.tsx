'use client';

import { useEffect, useState, type ReactElement } from 'react';

import { useLingoCat } from '@/hooks/useLingoCat';
import { applyResolvedTheme, DARK_MEDIA_QUERY, resolveTheme, THEME_COLORS } from '@/lib/theme';

/**
 * The page's only `<meta name="theme-color">` (instead of `viewport.themeColor`).
 *
 * React hoists `<meta>` and, at hydration, claims the server node by its `content`. The
 * pre-paint script may already have switched that content to the dark color, so a fixed
 * light value would make React append a second meta. The first client render therefore
 * reads the color the script left on `<html>`; the server renders the light default.
 * The props never change afterwards, so `applyResolvedTheme`'s direct updates stick.
 */
export function ThemeColorMeta(): ReactElement {
    const [content] = useState<string>(() =>
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
            ? THEME_COLORS.dark
            : THEME_COLORS.light,
    );
    return <meta name="theme-color" content={content} />;
}

/**
 * Keeps `<html>` (`.dark`, `color-scheme`) and the `theme-color` meta in sync with the
 * stored theme once the store has hydrated. Before that it does nothing: the server
 * snapshot's default `'system'` would otherwise undo a stored Dark that the pre-paint
 * script in `RootLayout` already applied. Cross-tab changes arrive through the store's
 * `storage` reload; OS appearance changes through the media query while `'system'`.
 */
export function ThemeSync(): null {
    const { hydrated, settings } = useLingoCat();
    const setting = settings.theme;

    useEffect(() => {
        if (!hydrated) return;
        const media = typeof window.matchMedia === 'function' ? window.matchMedia(DARK_MEDIA_QUERY) : null;
        const apply = (): void => applyResolvedTheme(document, resolveTheme(setting, media?.matches ?? false));
        apply();
        if (setting !== 'system' || media === null) return;
        media.addEventListener('change', apply);
        return () => media.removeEventListener('change', apply);
    }, [hydrated, setting]);

    return null;
}
