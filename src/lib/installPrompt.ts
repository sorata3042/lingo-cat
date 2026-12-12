/**
 * Install-app affordance state. Chromium fires `beforeinstallprompt` once the app is installable; iOS Safari never
 * does, so there the pill opens instructions instead. Hidden whenever the app already runs standalone.
 *
 * The store takes a window-like object so tests can drive it with fakes. The browser singleton starts listening when
 * this module is evaluated on the client (the event can fire before React mounts) and is hidden on the server.
 */

/** `beforeinstallprompt` isn't in TypeScript's DOM lib. */
export interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
    readonly userChoice?: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export type InstallKind = 'none' | 'prompt' | 'ios';

export interface InstallSnapshot {
    kind: InstallKind;
}

interface MediaQueryLike {
    readonly matches: boolean;
    addEventListener(type: 'change', listener: () => void): void;
    removeEventListener(type: 'change', listener: () => void): void;
}

export interface InstallWindowLike {
    addEventListener(type: string, listener: (event: Event) => void): void;
    removeEventListener(type: string, listener: (event: Event) => void): void;
    matchMedia(query: string): MediaQueryLike;
    navigator: {
        userAgent: string;
        platform?: string;
        maxTouchPoints?: number;
        /** iOS Safari only: true when launched from the Home Screen. */
        standalone?: boolean;
    };
}

const STANDALONE_QUERY = '(display-mode: standalone)';

const HIDDEN: InstallSnapshot = { kind: 'none' };
const PROMPT: InstallSnapshot = { kind: 'prompt' };
const IOS: InstallSnapshot = { kind: 'ios' };

/** iPhone/iPad/iPod, or iPadOS in desktop mode (reports as a Mac but has a touch screen). */
export function isIos(nav: InstallWindowLike['navigator']): boolean {
    if (/iPhone|iPad|iPod/.test(nav.userAgent)) return true;
    return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1;
}

export class InstallPromptStore {
    private snapshot: InstallSnapshot = HIDDEN;
    private deferred: BeforeInstallPromptEvent | null = null;
    private installed = false;
    private readonly listeners = new Set<() => void>();
    private readonly standalone: MediaQueryLike;

    constructor(private readonly win: InstallWindowLike) {
        this.standalone = win.matchMedia(STANDALONE_QUERY);
        win.addEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
        win.addEventListener('appinstalled', this.onInstalled);
        this.standalone.addEventListener('change', this.refresh);
        this.refresh();
    }

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    getSnapshot = (): InstallSnapshot => this.snapshot;

    getServerSnapshot = (): InstallSnapshot => HIDDEN;

    /** Show the browser's install dialog. The event is single-use, so the pill goes away whatever the outcome. */
    install = async (): Promise<void> => {
        const event = this.deferred;
        if (!event) return;
        this.deferred = null;
        this.refresh();
        try {
            await event.prompt();
        } catch {
            // The prompt can reject (e.g. no user activation); the pill stays hidden.
        }
    };

    dispose(): void {
        this.win.removeEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
        this.win.removeEventListener('appinstalled', this.onInstalled);
        this.standalone.removeEventListener('change', this.refresh);
        this.listeners.clear();
    }

    private onBeforeInstallPrompt = (event: Event): void => {
        event.preventDefault();
        this.deferred = event as BeforeInstallPromptEvent;
        this.refresh();
    };

    private onInstalled = (): void => {
        this.installed = true;
        this.deferred = null;
        this.refresh();
    };

    private isStandalone(): boolean {
        return this.standalone.matches || this.win.navigator.standalone === true;
    }

    private refresh = (): void => {
        let next = HIDDEN;
        if (!this.installed && !this.isStandalone()) {
            if (this.deferred) next = PROMPT;
            else if (isIos(this.win.navigator)) next = IOS;
        }
        if (next === this.snapshot) return;
        this.snapshot = next;
        for (const listener of [...this.listeners]) listener();
    };
}

let browserStore: InstallPromptStore | null = null;

/** The browser's store; created (and listening) as soon as this module loads on the client. */
export function getInstallPromptStore(): InstallPromptStore | null {
    return browserStore;
}

if (typeof window !== 'undefined') {
    browserStore = new InstallPromptStore(window as unknown as InstallWindowLike);
}
