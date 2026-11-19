import type { ComponentProps } from 'react';

import { LanguageSwitcher } from './LanguageSwitcher';

type AppHeaderProps = ComponentProps<typeof LanguageSwitcher>;

/** Blue band with the LingoCat title; the language-pair switcher card straddles its bottom edge. */
export function AppHeader(props: AppHeaderProps) {
    return (
        <header className="flex flex-col">
            <div
                data-testid="home-band"
                className="band-texture relative left-1/2 w-screen -translate-x-1/2 bg-blue-600 px-4 pt-8 pb-16 text-white sm:px-6 sm:pt-10 sm:pb-20"
            >
                <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
                    <h1 className="text-3xl font-extrabold tracking-tight text-white">LingoCat</h1>
                    <p className="text-sm text-white/90">Learn phrases the purr-fect way</p>
                </div>
            </div>

            <div className="relative -mt-10 sm:-mt-12">
                <LanguageSwitcher {...props} />
            </div>
        </header>
    );
}
