import { describe, expect, it, vi } from 'vitest';

import { InstallPromptStore, isIos, type InstallWindowLike } from './installPrompt';

const IPHONE_UA =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36';

function makeWindow(nav: Partial<InstallWindowLike['navigator']> = {}, standalone = false) {
    const handlers = new Map<string, Set<(event: Event) => void>>();
    const mediaListeners = new Set<() => void>();
    const media = {
        matches: standalone,
        addEventListener: (_: 'change', l: () => void) => mediaListeners.add(l),
        removeEventListener: (_: 'change', l: () => void) => mediaListeners.delete(l),
    };
    const win: InstallWindowLike = {
        addEventListener: (type, l) => {
            if (!handlers.has(type)) handlers.set(type, new Set());
            handlers.get(type)?.add(l);
        },
        removeEventListener: (type, l) => {
            handlers.get(type)?.delete(l);
        },
        matchMedia: () => media,
        navigator: { userAgent: DESKTOP_UA, ...nav },
    };
    return {
        win,
        emit: (type: string, event: Event) => handlers.get(type)?.forEach((l) => l(event)),
        setStandalone: (value: boolean) => {
            media.matches = value;
            mediaListeners.forEach((l) => l());
        },
        listenerCount: (type: string) => handlers.get(type)?.size ?? 0,
    };
}

function promptEvent(prompt: () => Promise<void> = () => Promise.resolve()) {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    return Object.assign(event, { prompt: vi.fn(prompt) });
}

describe('isIos', () => {
    it('detects iPhone, iPad and iPadOS desktop mode only', () => {
        expect(isIos({ userAgent: IPHONE_UA })).toBe(true);
        expect(isIos({ userAgent: DESKTOP_UA, platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true);
        expect(isIos({ userAgent: DESKTOP_UA, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
        expect(isIos({ userAgent: DESKTOP_UA, platform: 'Win32' })).toBe(false);
    });
});

describe('InstallPromptStore', () => {
    it('is hidden by default and on the server', () => {
        const store = new InstallPromptStore(makeWindow().win);
        expect(store.getSnapshot().kind).toBe('none');
        expect(store.getServerSnapshot().kind).toBe('none');
    });

    it('shows the prompt pill after beforeinstallprompt and prevents the mini-infobar', () => {
        const fake = makeWindow();
        const store = new InstallPromptStore(fake.win);
        const listener = vi.fn();
        store.subscribe(listener);
        const event = promptEvent();
        fake.emit('beforeinstallprompt', event);
        expect(event.defaultPrevented).toBe(true);
        expect(store.getSnapshot().kind).toBe('prompt');
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('keeps snapshots stable while nothing changes', () => {
        const fake = makeWindow();
        const store = new InstallPromptStore(fake.win);
        const first = store.getSnapshot();
        fake.setStandalone(false);
        expect(store.getSnapshot()).toBe(first);
    });

    it('prompts exactly once and then hides', async () => {
        const fake = makeWindow();
        const store = new InstallPromptStore(fake.win);
        const event = promptEvent();
        fake.emit('beforeinstallprompt', event);
        await store.install();
        await store.install();
        expect(event.prompt).toHaveBeenCalledTimes(1);
        expect(store.getSnapshot().kind).toBe('none');
    });

    it('swallows a rejected prompt and stays hidden', async () => {
        const fake = makeWindow();
        const store = new InstallPromptStore(fake.win);
        fake.emit(
            'beforeinstallprompt',
            promptEvent(() => Promise.reject(new Error('no activation'))),
        );
        await expect(store.install()).resolves.toBeUndefined();
        expect(store.getSnapshot().kind).toBe('none');
    });

    it('hides when standalone, including when it changes later', () => {
        const fake = makeWindow({}, true);
        const store = new InstallPromptStore(fake.win);
        fake.emit('beforeinstallprompt', promptEvent());
        expect(store.getSnapshot().kind).toBe('none');
        fake.setStandalone(false);
        expect(store.getSnapshot().kind).toBe('prompt');
        fake.setStandalone(true);
        expect(store.getSnapshot().kind).toBe('none');
    });

    it('hides after appinstalled', () => {
        const fake = makeWindow();
        const store = new InstallPromptStore(fake.win);
        fake.emit('beforeinstallprompt', promptEvent());
        fake.emit('appinstalled', new Event('appinstalled'));
        expect(store.getSnapshot().kind).toBe('none');
    });

    it('shows instructions on iOS Safari, but not when launched from the Home Screen', () => {
        expect(new InstallPromptStore(makeWindow({ userAgent: IPHONE_UA }).win).getSnapshot().kind).toBe('ios');
        const installed = makeWindow({ userAgent: IPHONE_UA, standalone: true });
        expect(new InstallPromptStore(installed.win).getSnapshot().kind).toBe('none');
    });

    it('stops listening after dispose', () => {
        const fake = makeWindow();
        const store = new InstallPromptStore(fake.win);
        store.dispose();
        expect(fake.listenerCount('beforeinstallprompt')).toBe(0);
        expect(fake.listenerCount('appinstalled')).toBe(0);
    });
});
