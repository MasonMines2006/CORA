import { RefObject, useEffect } from 'react';

/**
 * While `isActive`, makes everything on the page except `dialog` inert: it can't be
 * clicked, focused or read by a screen reader. This is what keeps Tab inside a modal
 * menu or sheet (DESIGN.md section 8).
 *
 * How: walk from the dialog up to <body>, and mark every sibling along the way inert.
 * The dialog's own ancestors are never marked, because inert would cover the dialog too.
 *
 * Call this BEFORE useDialogFocus in a component. React runs effect cleanups in
 * declaration order, so the page is un-inerted before focus goes back to the opener;
 * an inert element can't receive focus.
 */
export const useInertOutside = (isActive: boolean, dialog: RefObject<HTMLElement>) => {
  useEffect(() => {
    const element = dialog.current;
    if (!isActive || !element) {
      return undefined;
    }
    const madeInert: Element[] = [];
    for (let node: Element = element; node.parentElement && node !== document.body; node = node.parentElement) {
      for (const sibling of Array.from(node.parentElement.children)) {
        // Skip ones that were already inert, so cleanup doesn't undo someone else's inert.
        if (sibling !== node && !sibling.hasAttribute('inert')) {
          sibling.setAttribute('inert', '');
          madeInert.push(sibling);
        }
      }
    }
    return () => madeInert.forEach((sibling) => sibling.removeAttribute('inert'));
  }, [isActive, dialog]);
};
