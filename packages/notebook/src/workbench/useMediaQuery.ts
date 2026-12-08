/** Whether a CSS media query matches, following changes. */

import { useCallback, useSyncExternalStore } from "react";

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const list = matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    [query],
  );
  const read = () => matchMedia(query).matches;
  return useSyncExternalStore(subscribe, read, () => false);
}

/** Side panels sit beside the document from this width up. */
export const WIDE = "(min-width: 1024px)";
/** Below this width the application bar folds its search into a button. */
export const NARROW = "(max-width: 639px)";
