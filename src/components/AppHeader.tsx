import type { ComponentProps } from 'react';

import { AccountMenu } from './AccountMenu';
import { LanguageSwitcher } from './LanguageSwitcher';
import { StatsBar } from './StatsBar';
import { ThemeSwitcher } from './ThemeSwitcher';

type AppHeaderProps = ComponentProps<typeof LanguageSwitcher> & {
    /** Null for a pair with no cards. */
    stats: ComponentProps<typeof StatsBar> | null;
};

export function AppHeader({ stats, ...switcher }: AppHeaderProps) {
    return (
        <header
            data-testid="home-band"
            className="band-texture band-bleed-margin relative z-30 w-screen bg-blue-600 pt-[calc(0.625rem+var(--safe-top))] pb-3 text-white dark:bg-blue-800"
        >
            <div className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-safe [grid-template-areas:'brand_tools_tools'_'pair_pair_stats'] sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-5 sm:[grid-template-areas:'brand_pair_stats_tools']">
                <h1 className="text-2xl font-extrabold tracking-tight text-white [grid-area:brand]">LingoCat</h1>
                <div className="min-w-0 justify-self-start [grid-area:pair]">
                    <LanguageSwitcher {...switcher} />
                </div>
                <div className="justify-self-end [grid-area:stats]">{stats && <StatsBar {...stats} />}</div>
                <div className="flex items-center gap-2 justify-self-end [grid-area:tools]">
                    <AccountMenu />
                    <ThemeSwitcher />
                </div>
            </div>
        </header>
    );
}
