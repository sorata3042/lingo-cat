import type { ComponentProps } from 'react';

import { LanguageSwitcher } from './LanguageSwitcher';

type AppHeaderProps = ComponentProps<typeof LanguageSwitcher>;

/** LingoCat title plus the bidirectional "I speak → I'm learning" switcher. */
export function AppHeader(props: AppHeaderProps) {
    return (
        <header className="flex flex-col gap-4">
            <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-ink">
                    Lingo<span className="text-blue-500">Cat</span>
                </h1>
                <p className="text-xs text-ink/60">Learn phrases the purr-fect way</p>
            </div>

            <LanguageSwitcher {...props} />
        </header>
    );
}
