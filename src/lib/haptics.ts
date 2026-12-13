/** The slice of `Navigator` haptics use (injectable for tests). */
export interface VibrationTarget {
    vibrate?: (pattern: number | number[]) => boolean;
    userActivation?: { hasBeenActive: boolean };
}

function currentNavigator(): VibrationTarget | undefined {
    return typeof navigator === 'undefined' ? undefined : navigator;
}

/** Vibrates silently: no-op without `vibrate`, before any user activation (Chrome logs blocked calls) or on errors. */
function vibrate(pattern: number | number[], target: VibrationTarget | undefined): void {
    if (!target || typeof target.vibrate !== 'function') return;
    if (target.userActivation?.hasBeenActive === false) return;
    try {
        target.vibrate(pattern);
    } catch {
        // Blocked or unsupported: haptics are a nicety.
    }
}

/** A tiny tick for a correct answer. */
export function vibrateCorrect(target: VibrationTarget | undefined = currentNavigator()): void {
    vibrate(10, target);
}

/** A short double pulse for a finished session. */
export function vibrateComplete(target: VibrationTarget | undefined = currentNavigator()): void {
    vibrate([20, 60, 20], target);
}
