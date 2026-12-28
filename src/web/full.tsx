// The whole screen on a phone: one word at the top of every page that takes
// the browser's own bars away, and gives them back.
//
// A phone's browser keeps its address and buttons on the screen while you
// play. A page may ask for them to go, but only as the answer to a press, so
// this is a word to press and never something Cerberus does by itself. The
// phone's own Back gesture brings them back too.

import { useSyncExternalStore } from "react";

/** The word is for a finger, in a browser that can do it, where there are bars to take away: an installed Cerberus has none. */
export function canFill(has: { enabled: boolean; finger: boolean; installed: boolean }): boolean {
  return has.enabled && has.finger && !has.installed;
}

function offered(): boolean {
  if (typeof window === "undefined") return false;
  const is = (query: string): boolean => window.matchMedia(query).matches;
  return canFill({
    enabled: document.fullscreenEnabled === true,
    finger: is("(pointer: coarse)"),
    installed: is("(display-mode: standalone)"),
  });
}

/** Chrome can say how much of the screen the keyboard covers. Not every browser has this. */
interface Keyboard extends EventTarget {
  overlaysContent: boolean;
  readonly boundingRect: DOMRect;
}
const keyboard = (): Keyboard | undefined => (navigator as Navigator & { virtualKeyboard?: Keyboard }).virtualKeyboard;

const isFull = (): boolean => document.fullscreenElement === document.documentElement;

/**
 * With the bars gone, Android lays the keyboard over the page and tells the
 * page nothing, so the line being written on would be under it. Where the
 * browser can say how tall the keyboard is, the page is asked to end above
 * it (`data-full` in styles.css), only while the whole screen is used.
 */
function follow(): void {
  const full = isFull();
  document.documentElement.toggleAttribute("data-full", full);
  const keys = keyboard();
  if (keys) keys.overlaysContent = full;
}

/** Keep the box being written in on the part of the screen the keyboard leaves. */
function keepInSight(): void {
  if (!isFull()) return;
  const at = document.activeElement;
  if (at instanceof HTMLElement && at.matches("input, textarea, select")) window.requestAnimationFrame(() => at.scrollIntoView({ block: "nearest" }));
}

function listen(hear: () => void): () => void {
  document.addEventListener("fullscreenchange", hear);
  return () => document.removeEventListener("fullscreenchange", hear);
}

/** Called once, as the page starts. */
export function watchFull(): void {
  document.addEventListener("fullscreenchange", follow);
  const keys = keyboard();
  // Only as the keyboard comes up. As it goes away, the page stays wherever the reader has scrolled to.
  let was = 0;
  keys?.addEventListener("geometrychange", () => {
    const tall = keys.boundingRect.height;
    if (tall > was) keepInSight();
    was = tall;
  });
}

export function FullWord() {
  const full = useSyncExternalStore(listen, isFull);
  if (!full && !offered()) return null;
  return (
    <button
      type="button"
      className="full-word"
      onClick={() => {
        // A browser may refuse. Then nothing changes, and the word still offers it.
        void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined);
      }}
    >
      {full ? "Leave full screen" : "Full screen"}
    </button>
  );
}
