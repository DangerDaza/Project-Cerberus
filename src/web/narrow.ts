// Whether the window is as narrow as a phone's. The same width the stylesheet folds at.

import { useSyncExternalStore } from "react";

const NARROW = "(max-width: 760px)";

function listen(hear: () => void): () => void {
  const asked = window.matchMedia(NARROW);
  asked.addEventListener("change", hear);
  return () => asked.removeEventListener("change", hear);
}

export function useNarrow(): boolean {
  return useSyncExternalStore(listen, () => window.matchMedia(NARROW).matches);
}
