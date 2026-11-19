'use client';

import { useSyncExternalStore } from 'react';

import { getLingoCatStore, type LingoCatSnapshot, type LingoCatStore } from '@/lib/store';

export interface UseLingoCat extends LingoCatSnapshot {
    store: LingoCatStore;
}

/** Subscribe to persisted progress and settings. */
export function useLingoCat(): UseLingoCat {
    const store = getLingoCatStore();
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
    return { ...snapshot, store };
}
