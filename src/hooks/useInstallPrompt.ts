'use client';

import { useSyncExternalStore } from 'react';

import { getInstallPromptStore, type InstallSnapshot } from '@/lib/installPrompt';

const NONE: InstallSnapshot = { kind: 'none' };
const noopSubscribe = () => () => undefined;

export interface UseInstallPrompt extends InstallSnapshot {
    /** Open the browser's install dialog (kind 'prompt' only). */
    install: () => Promise<void>;
}

const noInstall = () => Promise.resolve();

/** What the install pill should do: nothing, prompt natively, or show iOS "Add to Home Screen" steps. */
export function useInstallPrompt(): UseInstallPrompt {
    const store = getInstallPromptStore();
    const snapshot = useSyncExternalStore(
        store?.subscribe ?? noopSubscribe,
        store?.getSnapshot ?? (() => NONE),
        () => NONE,
    );
    return { ...snapshot, install: store?.install ?? noInstall };
}
