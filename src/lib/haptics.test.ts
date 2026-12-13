import { describe, expect, it, vi } from 'vitest';

import { vibrateComplete, vibrateCorrect } from './haptics';

describe('haptics', () => {
    it('vibrates 10ms on a correct answer', () => {
        const vibrate = vi.fn(() => true);
        vibrateCorrect({ vibrate });
        expect(vibrate).toHaveBeenCalledWith(10);
    });

    it('double-pulses on completion', () => {
        const vibrate = vi.fn(() => true);
        vibrateComplete({ vibrate });
        expect(vibrate).toHaveBeenCalledWith([20, 60, 20]);
    });

    it('does nothing when vibrate is missing or there is no navigator', () => {
        expect(() => vibrateCorrect({})).not.toThrow();
        expect(() => vibrateComplete(undefined)).not.toThrow();
    });

    it('does not throw when vibrate throws or returns false', () => {
        expect(() =>
            vibrateCorrect({
                vibrate: () => {
                    throw new Error('blocked');
                },
            }),
        ).not.toThrow();
        const vibrate = vi.fn(() => false);
        expect(() => vibrateComplete({ vibrate })).not.toThrow();
        expect(vibrate).toHaveBeenCalledTimes(1);
    });

    it('skips the call before any user activation', () => {
        const vibrate = vi.fn(() => true);
        vibrateCorrect({ vibrate, userActivation: { hasBeenActive: false } });
        expect(vibrate).not.toHaveBeenCalled();
        vibrateCorrect({ vibrate, userActivation: { hasBeenActive: true } });
        expect(vibrate).toHaveBeenCalledTimes(1);
    });

    it('falls back to the global navigator, which is absent under node', () => {
        expect(() => vibrateCorrect()).not.toThrow();
        const vibrate = vi.fn(() => true);
        vi.stubGlobal('navigator', { vibrate });
        vibrateCorrect();
        vi.unstubAllGlobals();
        expect(vibrate).toHaveBeenCalledWith(10);
    });
});
