export const PATH_HEADING_ID = 'path-heading';

/**
 * Ref for a control that can disappear while focused: focus moves to the path heading instead of `<body>`.
 * Module-level so React only runs the cleanup when the node is removed, which it does before detaching it.
 */
export function keepFocusOnRemoval(node: HTMLElement | null) {
    return () => {
        if (node === null || document.activeElement !== node) return;
        queueMicrotask(() => document.getElementById(PATH_HEADING_ID)?.focus({ preventScroll: true }));
    };
}
