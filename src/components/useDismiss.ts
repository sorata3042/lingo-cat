import { useEffect, useEffectEvent, type RefObject } from 'react';

/** Closes a disclosure on `Esc`, or a press or focus outside its container; `Esc` asks for focus back on the trigger. */
export function useDismiss(
    open: boolean,
    containerRef: RefObject<HTMLElement | null>,
    onDismiss: (restoreFocus: boolean) => void,
): void {
    const dismiss = useEffectEvent(onDismiss);

    useEffect(() => {
        if (!open) return;
        const onOutside = (event: Event) => {
            if (!containerRef.current?.contains(event.target as Node)) dismiss(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.preventDefault();
            dismiss(true);
        };
        document.addEventListener('pointerdown', onOutside);
        document.addEventListener('focusin', onOutside);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onOutside);
            document.removeEventListener('focusin', onOutside);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open, containerRef]);
}
