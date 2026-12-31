import type { ComponentProps } from 'react';

import { AccountMenu } from './AccountMenu';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';

type AppHeaderProps = ComponentProps<typeof LanguageSwitcher>;

export function AppHeader(props: AppHeaderProps) {
    return (
        <header className="flex flex-col">
            <div
                data-testid="home-band"
                className="band-texture band-bleed-margin w-screen bg-blue-600 pt-[calc(2rem+var(--safe-top))] pb-16 text-white sm:pt-[calc(2.5rem+var(--safe-top))] sm:pb-20 dark:bg-blue-800"
            >
                <div className="mx-auto flex w-full max-w-3xl flex-wrap items-start justify-between gap-x-3 gap-y-3 px-safe sm:gap-x-4">
                    <div className="min-w-0 grow basis-32">
                        <h1 className="text-3xl font-extrabold tracking-tight text-white">LingoCat</h1>
                        <p className="text-sm text-white/90">Learn phrases the purr-fect way</p>
                    </div>
                    <div className="ml-auto flex shrink-0 items-center gap-2">
                        <AccountMenu />
                        <ThemeSwitcher />
                    </div>
                </div>
            </div>

            <div className="relative -mt-10 sm:-mt-12">
                <LanguageSwitcher {...props} />
            </div>
        </header>
    );
}
