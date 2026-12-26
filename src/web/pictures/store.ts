// How pictures stand (set up or not, the ways to draw, what is chosen),
// asked for once and shared by every part of the page that needs to know.

import { useEffect, useSyncExternalStore } from "react";
import type { DrawState, PicturesView } from "../../shared/pictures.ts";
import { pictureApi } from "./api.ts";

let view: PicturesView | null = null;
let asked = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Takes what the server just answered as how pictures stand now. */
export function setPictures(next: PicturesView): void {
  view = next;
  for (const listener of listeners) listener();
}

/** How pictures stand, or null while that is still on its way. */
export function usePictures(): PicturesView | null {
  const now = useSyncExternalStore(subscribe, () => view);
  useEffect(() => {
    if (asked) return;
    asked = true;
    pictureApi
      .view()
      .then(setPictures)
      .catch(() => {
        // Not answered, perhaps not signed in yet. The next screen that wants to know asks again.
        asked = false;
      });
  }, []);
  return now;
}

/** Where a picture on its way is, in a few words. */
export function whereWords(state: DrawState, ahead: number): string {
  if (state === "words") return "Describing the picture…";
  if (state === "drawing") return "Drawing…";
  return ahead > 0 ? `Waiting for ComfyUI, ${ahead} ahead…` : "Waiting for ComfyUI…";
}
