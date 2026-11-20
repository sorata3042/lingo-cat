import type { ComponentProps } from 'react';

import { AccountMenu } from './AccountMenu';
import { LanguageSwitcher } from './LanguageSwitcher';

type AppHeaderProps = ComponentProps<typeof LanguageSwitcher>;

/** Blue band with the LingoCat title; the language-pair switcher card straddles its bottom edge. */
export function AppHeader(props: AppHeaderProps) {
    return (
        <header className="flex flex-col">
            {/* Negative margins, not a transform: a transform would trap the account dropdown under the switcher card. */}
            <div
                data-testid="home-band"
                className="band-texture mx-[calc(50%-50vw)] w-screen bg-blue-600 pt-8 pb-16 text-white sm:pt-10 sm:pb-20"
            >
                <div className="mx-auto flex w-full max-w-3xl items-start justify-between gap-4 px-4 sm:px-6">
                    <div>
                        <h1 className="text-3xl font-extrabold tracking-tight text-white">LingoCat</h1>
                        <p className="text-sm text-white/90">Learn phrases the purr-fect way</p>
                    </div>
                    <AccountMenu />
                </div>
            </div>

            <div className="relative -mt-10 sm:-mt-12">
                <LanguageSwitcher {...props} />
            </div>
        </header>
    );
}
