'use client';

import { CircleAlert, CloudCheck, CloudOff, LogIn, LogOut, RefreshCw, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { useAccount } from '@/hooks/useAccount';
import type { SyncStatus } from '@/lib/sync/syncEngine';

import { SignInDialog } from './SignInDialog';

const STATUS: Record<SyncStatus, { icon: LucideIcon; label: string; spin?: boolean }> = {
    'signed-out': { icon: CloudOff, label: 'Not syncing' },
    syncing: { icon: RefreshCw, label: 'Syncing…', spin: true },
    synced: { icon: CloudCheck, label: 'Synced' },
    offline: { icon: CloudOff, label: 'Offline – will sync when you reconnect' },
    error: { icon: CircleAlert, label: 'Sync failed – try again' },
};

const BAND_BUTTON =
    'inline-flex h-10 items-center gap-2 rounded-md bg-white/15 px-3 text-sm font-semibold text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40';

function formatTime(epochMs: number): string {
    return new Date(epochMs).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** Sign-in button, or the signed-in user's sync status and menu. Renders nothing without Supabase. */
export function AccountMenu() {
    const { configured, ready, user, sync, account } = useAccount();
    const [dialogOpen, setDialogOpen] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const menuId = useId();
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!menuOpen) return;
        const onPointerDown = (event: PointerEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) setMenuOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setMenuOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [menuOpen]);

    if (!configured || !ready) return null;

    if (!user) {
        return (
            <>
                <button type="button" onClick={() => setDialogOpen(true)} title="Sign in" className={BAND_BUTTON}>
                    <LogIn size={18} aria-hidden />
                    {/* Icon-only on phones so the band's controls fit beside the title; still named "Sign in". */}
                    <span className="sr-only sm:not-sr-only">Sign in</span>
                </button>
                <SignInDialog open={dialogOpen} onClose={() => setDialogOpen(false)} account={account} />
            </>
        );
    }

    const status = STATUS[sync.status];
    const StatusIcon = status.icon;
    const initial = (user.email ?? '?').charAt(0).toUpperCase();

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-controls={menuId}
                aria-label={`Account: ${user.email ?? 'signed in'}. ${status.label}`}
                title={status.label}
                className={BAND_BUTTON}
            >
                <StatusIcon size={18} className={status.spin ? 'animate-spin' : undefined} aria-hidden />
                <span
                    aria-hidden
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-sm font-extrabold text-blue-700"
                >
                    {initial}
                </span>
            </button>

            {menuOpen && (
                <div
                    id={menuId}
                    className="absolute top-full right-0 z-20 mt-2 w-64 rounded-md bg-surface p-2 text-ink shadow-xl ring-1 ring-ink/10 dark:shadow-black/40 dark:ring-white/10"
                >
                    <div className="border-b border-ink/10 px-3 pt-1 pb-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-ink/50 dark:text-ink/70">
                            Signed in as
                        </p>
                        <p className="truncate font-semibold" title={user.email ?? undefined}>
                            {user.email ?? 'Your account'}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-ink/60" aria-live="polite">
                            <StatusIcon size={14} className={status.spin ? 'animate-spin' : undefined} aria-hidden />
                            {sync.status === 'synced' && sync.lastSyncedAt !== null
                                ? `Synced at ${formatTime(sync.lastSyncedAt)}`
                                : status.label}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={account.syncNow}
                        disabled={sync.status === 'syncing'}
                        className="mt-1 flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold transition hover:bg-blue-50 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:opacity-50"
                    >
                        <RefreshCw size={16} aria-hidden />
                        Sync now
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setMenuOpen(false);
                            void account.signOut();
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-semibold transition hover:bg-blue-50 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                    >
                        <LogOut size={16} aria-hidden />
                        Sign out
                    </button>
                    <p className="px-3 pt-1 pb-1 text-xs text-ink/50 dark:text-ink/70">
                        Signing out keeps this device&apos;s progress here.
                    </p>
                </div>
            )}
        </div>
    );
}
