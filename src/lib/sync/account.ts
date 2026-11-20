/**
 * Signed-in account state for the client: wires Supabase Auth sessions to the
 * sync engine and re-syncs when the device comes back online or into view.
 * Exposed through `useSyncExternalStore` like `LingoCatStore`.
 */
import type { Session } from '@supabase/supabase-js';

import { getLingoCatStore } from '../store';
import { getSupabase, type LingoCatSupabase } from './supabaseClient';
import { SupabaseRemote } from './supabaseRemote';
import { LocalSyncMetaStore } from './syncMeta';
import { SyncEngine, type SyncState } from './syncEngine';

export interface AccountUser {
    id: string;
    email: string | null;
}

export interface AccountSnapshot {
    /** False when Supabase isn't configured: the app is guest-only and shows no account UI. */
    configured: boolean;
    /** True once the stored session (if any) has been read. */
    ready: boolean;
    user: AccountUser | null;
    sync: SyncState;
}

export interface ActionResult {
    error: string | null;
}

const SERVER_SNAPSHOT: AccountSnapshot = {
    configured: false,
    ready: false,
    user: null,
    sync: { status: 'signed-out', lastSyncedAt: null },
};

/** Coming back to the tab re-syncs, but not more often than this. */
const REFOCUS_SYNC_MS = 15_000;
/** How long sign-out waits for unsent changes to upload (it never blocks longer, e.g. offline). */
const SIGN_OUT_FLUSH_MS = 4_000;

export class AccountStore {
    private snapshot: AccountSnapshot;
    private readonly listeners = new Set<() => void>();
    private cleanup: (() => void) | null = null;

    constructor(
        private readonly supabase: LingoCatSupabase | null,
        private readonly engine: SyncEngine | null,
    ) {
        this.snapshot = {
            configured: supabase !== null,
            ready: supabase === null,
            user: null,
            sync: engine?.getState() ?? SERVER_SNAPSHOT.sync,
        };
    }

    // --- useSyncExternalStore contract ------------------------------------------

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        if (this.listeners.size === 1) this.start();
        return () => {
            this.listeners.delete(listener);
            if (this.listeners.size === 0) this.stop();
        };
    };

    getSnapshot = (): AccountSnapshot => this.snapshot;

    getServerSnapshot = (): AccountSnapshot => SERVER_SNAPSHOT;

    // --- Actions --------------------------------------------------------------------

    /** Email a one-time sign-in link that returns to this page. */
    signInWithEmail = async (email: string): Promise<ActionResult> => {
        if (!this.supabase) return { error: 'Sync is not available.' };
        const { error } = await this.supabase.auth.signInWithOtp({
            email,
            options: { emailRedirectTo: redirectUrl() },
        });
        return { error: error?.message ?? null };
    };

    /** Redirects to Google and back to this page. */
    signInWithGoogle = async (): Promise<ActionResult> => {
        if (!this.supabase) return { error: 'Sync is not available.' };
        const { error } = await this.supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: redirectUrl() },
        });
        return { error: error?.message ?? null };
    };

    /**
     * Sign out on this device only. Unsent changes get one short chance to reach
     * the account first; local progress stays on the device as guest data.
     */
    signOut = async (): Promise<void> => {
        if (!this.supabase) return;
        if (this.engine) {
            const timeout = new Promise<void>((resolve) => setTimeout(resolve, SIGN_OUT_FLUSH_MS));
            await Promise.race([this.engine.flushNow(), timeout]);
        }
        await this.supabase.auth.signOut({ scope: 'local' });
    };

    syncNow = (): void => {
        if (this.snapshot.user) void this.engine?.syncNow();
    };

    // --- Internals ------------------------------------------------------------------

    private onSession = (session: Session | null): void => {
        const user = session ? { id: session.user.id, email: session.user.email ?? null } : null;
        const changedUser = user?.id !== this.snapshot.user?.id;
        this.update({ ready: true, user });
        if (changedUser && this.supabase) {
            void this.engine?.setAccount(user ? { userId: user.id, remote: new SupabaseRemote(this.supabase) } : null);
        }
    };

    private onOnline = (): void => this.syncNow();

    private onVisibility = (): void => {
        if (document.visibilityState !== 'visible') return;
        const last = this.snapshot.sync.lastSyncedAt;
        if (last === null || Date.now() - last > REFOCUS_SYNC_MS) this.syncNow();
    };

    private start(): void {
        const supabase = this.supabase;
        const engine = this.engine;
        if (!supabase || !engine) return;

        const unsubscribeEngine = engine.subscribe(() => this.update({ sync: engine.getState() }));
        const { data } = supabase.auth.onAuthStateChange((_event, session) => {
            // Supabase warns against calling it from inside this callback; defer.
            setTimeout(() => this.onSession(session), 0);
        });
        window.addEventListener('online', this.onOnline);
        document.addEventListener('visibilitychange', this.onVisibility);

        this.cleanup = () => {
            unsubscribeEngine();
            data.subscription.unsubscribe();
            window.removeEventListener('online', this.onOnline);
            document.removeEventListener('visibilitychange', this.onVisibility);
        };
    }

    private stop(): void {
        this.cleanup?.();
        this.cleanup = null;
    }

    private update(patch: Partial<AccountSnapshot>): void {
        this.snapshot = { ...this.snapshot, ...patch };
        for (const listener of this.listeners) listener();
    }
}

function redirectUrl(): string {
    return `${window.location.origin}${window.location.pathname}`;
}

let accountStore: AccountStore | null = null;

/** Lazily-created singleton; only call from client code (effects, handlers, hooks). */
export function getAccountStore(): AccountStore {
    if (accountStore === null) {
        const supabase = getSupabase();
        accountStore = new AccountStore(
            supabase,
            supabase ? new SyncEngine(getLingoCatStore(), new LocalSyncMetaStore()) : null,
        );
    }
    return accountStore;
}
