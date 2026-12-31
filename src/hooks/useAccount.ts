'use client';

import { useSyncExternalStore } from 'react';

import { getAccountStore, type AccountSnapshot, type AccountStore } from '@/lib/sync/account';

export interface UseAccount extends AccountSnapshot {
    account: AccountStore;
}

export function useAccount(): UseAccount {
    const account = getAccountStore();
    const snapshot = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getServerSnapshot);
    return { ...snapshot, account };
}
