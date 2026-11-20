'use client';

import { MailCheck, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import type { AccountStore } from '@/lib/sync/account';

interface SignInDialogProps {
    open: boolean;
    onClose: () => void;
    account: AccountStore;
}

type Step = { kind: 'choose' } | { kind: 'sending' } | { kind: 'sent'; email: string };

const PRIMARY =
    'inline-flex w-full items-center justify-center gap-2 rounded-md border-b-4 border-blue-800 bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-wait disabled:opacity-70';
const SECONDARY =
    'inline-flex w-full items-center justify-center gap-2 rounded-md border-2 border-ink/15 bg-white px-4 py-2.5 font-semibold text-ink transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-wait disabled:opacity-70';

/** Modal sign-in: Google, or an emailed magic link. Native <dialog> handles focus trapping and Esc. */
export function SignInDialog({ open, onClose, account }: SignInDialogProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const emailId = useId();
    const [step, setStep] = useState<Step>({ kind: 'choose' });
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
    }, [open]);

    const reset = () => {
        setStep({ kind: 'choose' });
        setError(null);
    };

    const sendLink = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const email = String(new FormData(event.currentTarget).get('email') ?? '').trim();
        if (!email) return;
        setError(null);
        setStep({ kind: 'sending' });
        const result = await account.signInWithEmail(email);
        if (result.error) {
            setError(result.error);
            setStep({ kind: 'choose' });
        } else {
            setStep({ kind: 'sent', email });
        }
    };

    const google = async () => {
        setError(null);
        setStep({ kind: 'sending' });
        const result = await account.signInWithGoogle();
        // On success the browser navigates to Google; only failures come back here.
        if (result.error) {
            setError(result.error);
            setStep({ kind: 'choose' });
        }
    };

    const busy = step.kind === 'sending';

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            onClose={() => {
                reset();
                onClose();
            }}
            // Keep app shortcuts (F, 1–4) from firing behind the dialog.
            onKeyDown={(event) => event.stopPropagation()}
            onClick={(event) => {
                if (event.target === event.currentTarget) event.currentTarget.close();
            }}
            className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-md bg-white p-0 text-ink shadow-2xl backdrop:bg-ink/50"
        >
            <div className="flex flex-col gap-5 p-6">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h2 id={titleId} className="text-xl font-extrabold">
                            Sync your progress
                        </h2>
                        <p className="mt-1 text-sm text-ink/65">
                            Sign in to keep your cards and reviews on all your devices.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => dialogRef.current?.close()}
                        aria-label="Close"
                        className="-mt-1 -mr-2 rounded-md p-2 text-ink/50 transition hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                    >
                        <X size={20} aria-hidden />
                    </button>
                </div>

                {step.kind === 'sent' ? (
                    <div
                        className="flex flex-col items-center gap-3 rounded-md bg-blue-50 p-5 text-center"
                        role="status"
                    >
                        <MailCheck size={32} className="text-blue-600" aria-hidden />
                        <p className="font-semibold">Check your email</p>
                        <p className="text-sm text-ink/70">
                            We sent a sign-in link to <span className="font-semibold break-all">{step.email}</span>.
                            Open it on this device to finish signing in.
                        </p>
                        <button
                            type="button"
                            onClick={reset}
                            className="text-sm font-semibold text-blue-700 hover:underline"
                        >
                            Use a different email
                        </button>
                    </div>
                ) : (
                    <>
                        <button type="button" onClick={google} disabled={busy} className={SECONDARY}>
                            Continue with Google
                        </button>

                        <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-ink/40">
                            <span className="h-px flex-1 bg-ink/10" />
                            or
                            <span className="h-px flex-1 bg-ink/10" />
                        </div>

                        <form onSubmit={sendLink} className="flex flex-col gap-3">
                            <label htmlFor={emailId} className="text-sm font-semibold">
                                Email
                            </label>
                            <input
                                id={emailId}
                                name="email"
                                type="email"
                                required
                                autoComplete="email"
                                placeholder="you@example.com"
                                className="w-full rounded-md border-2 border-ink/10 px-3 py-2.5 text-base transition hover:border-blue-300 focus-visible:border-blue-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                            />
                            <button type="submit" disabled={busy} className={PRIMARY}>
                                {busy ? 'Sending…' : 'Email me a sign-in link'}
                            </button>
                        </form>

                        {error && (
                            <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
                                {error}
                            </p>
                        )}

                        <p className="text-xs text-ink/55">
                            No account needed to keep learning on this device. Signing in adds what you&apos;ve learned
                            here to your account.
                        </p>
                    </>
                )}
            </div>
        </dialog>
    );
}
