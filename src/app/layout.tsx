import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Nunito } from 'next/font/google';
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
};

export const viewport: Viewport = {
    themeColor: '#2563eb',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
    return (
        <html lang="en" className={`${nunito.variable} ${geistMono.variable} h-full antialiased`}>
            <body className="min-h-full flex flex-col overflow-x-clip">{children}</body>
        </html>
    );
}
