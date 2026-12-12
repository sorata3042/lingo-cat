import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Nunito } from 'next/font/google';
import type { ReactNode } from 'react';

import { ServiceWorkerRegistration } from '@/components/ServiceWorkerRegistration';
import { ThemeColorMeta, ThemeSync } from '@/components/ThemeSync';
import { THEME_INIT_SCRIPT } from '@/lib/theme';

import './globals.css';

const nunito = Nunito({
    variable: '--font-nunito',
    weight: ['400', '600', '700', '800'],
    subsets: ['latin', 'latin-ext', 'vietnamese'],
});

const geistMono = Geist_Mono({
    variable: '--font-geist-mono',
    subsets: ['latin'],
});

export const metadata: Metadata = {
    title: 'LingoCat · Learn languages with cats',
    description:
        'Visual mnemonic language learning in any direction across English, Japanese, Spanish, Korean and Vietnamese: humorous cat pictures, spaced repetition, and quick recall mini-games.',
    appleWebApp: { capable: true, title: 'LingoCat', statusBarStyle: 'default' },
};

// `cover` draws under notches and the home indicator and makes `env(safe-area-inset-*)` non-zero.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

// No `viewport.themeColor`: <ThemeColorMeta> renders the only theme-color meta (light #2563eb by default),
// so the pre-paint script and ThemeSync can switch it without React adding a duplicate at hydration.

// Explicit props, not Next's generated global `LayoutProps`: that type lives in git-ignored
// `.next/types`, so `tsc --noEmit` on a fresh checkout (CI) can't find it.
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
    return (
        <html
            lang="en"
            className={`${nunito.variable} ${geistMono.variable} h-full antialiased`}
            suppressHydrationWarning
        >
            <head>
                <ThemeColorMeta />
                {/* Runs before first paint: `.dark`, color-scheme and theme-color from lingocat:settings. */}
                <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
            </head>
            <body className="min-h-full flex flex-col overflow-x-clip">
                <ThemeSync />
                <ServiceWorkerRegistration />
                {children}
            </body>
        </html>
    );
}
