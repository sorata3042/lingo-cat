'use client';

import { useSyncExternalStore } from 'react';

import { getInstallPromptStore, type InstallSnapshot } from '@/lib/installPrompt';

const NONE: InstallSnapshot = { kind: 'none' };
const noopSubscribe = () => () => undefined;

export interface UseInstallPrompt extends InstallSnapshot {
    install: () => Promise<void>;
}

const noInstall = () => Promise.resolve();

export function useInstallPrompt(): UseInstallPrompt {
    const store = getInstallPromptStore();
    const snapshot = useSyncExternalStore(
        store?.subscribe ?? noopSubscribe,
        store?.getSnapshot ?? (() => NONE),
        () => NONE,
    );
    return { ...snapshot, install: store?.install ?? noInstall };
}
