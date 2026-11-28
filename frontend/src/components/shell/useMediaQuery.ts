import { useSyncExternalStore } from 'react';

/** Below Tailwind's `lg` breakpoint (1024px): phones and tablets. */
export const BELOW_LG = '(max-width: 1023.98px)';

const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/**
 * True while the CSS media query matches, and re-renders when that changes
 * (for example when a tablet is rotated). False where matchMedia doesn't exist.
 */
export const useMediaQuery = (query: string): boolean =>
  useSyncExternalStore(
    (onChange) => {
      if (!hasMatchMedia()) {
        return () => undefined;
      }
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => hasMatchMedia() && window.matchMedia(query).matches,
    () => false
  );
