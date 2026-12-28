// Leaving something half done: Back puts away what lies over a page before it
// leaves the page, and what was typed and not saved is asked about before it
// goes. Every dialog has both by being a Modal (ui.tsx). A form that stands on
// a page, with a Save of its own, asks for them with `useUnsaved`.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { makeLayers, type Layer } from "./layers.ts";

// ---- what lies over the page -------------------------------------------------------

const layers = makeLayers({
  state: () => history.state,
  at: () => globalThis.location?.hash ?? "",
  push: (mark) => history.pushState(mark, ""),
  move: (by) => history.go(by),
  touched: () => navigator.userActivation?.isActive ?? true,
  soon: (then) => void setTimeout(then, 0),
  later: (then) => {
    const timer = setTimeout(then, 400);
    return () => clearTimeout(timer);
  },
});

/** While `many` is not 0, Back is told to `onBack` instead of leaving the page. Once for each of `many`. */
export function useLayers(many: number, onBack: () => void): void {
  const now = useRef(onBack);
  now.current = onBack;
  const mine = useRef<Layer[]>([]);
  useEffect(() => {
    const own = mine.current;
    while (own.length < many) {
      const layer: Layer = { back: () => now.current() };
      own.push(layer);
      layers.open(layer);
    }
    while (own.length > many) layers.shut(own.pop()!);
  }, [many]);
  useEffect(
    () => () => {
      for (const layer of mine.current.splice(0)) layers.shut(layer);
    },
    [],
  );
}

// ---- going to another page ---------------------------------------------------------

/**
 * Goes to a page. From an entry that belongs to a layer the new page takes that
 * entry's place, so that Back from it leads to the page and not to where the layer was.
 */
export function goTo(to: string): void {
  // A layer's entry is being taken off this instant, and the browser would take the new page off instead.
  if (layers.moving()) layers.settled(() => goTo(to));
  else if (layers.depth() > 0) location.replace(to);
  else location.hash = to;
}

// ---- what is not saved -------------------------------------------------------------

type Check = () => boolean;
const checks = new Set<Check>();

/** Whether anything on the screen has been changed and not saved. */
export const anythingUnsaved = (): boolean => [...checks].some((c) => c());

/** Counts `check` among the things that can be unsaved, for as long as the part that calls this is on the screen. */
export function useUnsavedCheck(check: Check): void {
  const now = useRef(check);
  now.current = check;
  useEffect(() => {
    const mine: Check = () => now.current();
    checks.add(mine);
    return () => void checks.delete(mine);
  }, []);
}

let question: { leave: () => void } | null = null;
const listeners = new Set<() => void>();
const tell = (): void => {
  for (const l of listeners) l();
};

/** Asks whether what is not saved may go, and does `leave` on a yes. */
export function askToLeave(leave: () => void): void {
  question = { leave };
  tell();
}

/** The question being asked, for the one place that draws it (App.tsx). */
export function useLeaveQuestion(): { stay: () => void; leave: () => void } | null {
  const asked = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => question,
  );
  if (!asked) return null;
  const done = (): void => {
    question = null;
    tell();
  };
  return {
    stay: done,
    leave: () => {
      done();
      asked.leave();
    },
  };
}

/** Does `leave`, after asking where something would be lost by it. */
export function leaveSafely(leave: () => void): void {
  if (anythingUnsaved()) askToLeave(leave);
  else leave();
}

/**
 * A form on a page: while `unsaved`, Back and every link ask first. A form in a
 * dialog needs nothing: the dialog sees to it.
 */
export function useUnsaved(unsaved: boolean): void {
  useUnsavedCheck(() => unsaved);
  // Back had already taken the form's own entry when it was asked. On a yes it goes on to the page before.
  useLayers(unsaved ? 1 : 0, () => askToLeave(() => layers.settled(() => history.go(-1 - layers.depth()))));
}

/** Watches for Back, for links and for the window being closed. Once, as the app starts. */
export function watchLeaving(): void {
  window.addEventListener("popstate", () => layers.moved());
  for (const press of ["pointerup", "keydown"]) window.addEventListener(press, () => layers.touched(), true);
  document.addEventListener(
    "click",
    (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest("a[href^='#']") : null;
      const to = link?.getAttribute("href");
      if (!to || link!.getAttribute("target") || to === location.hash) return;
      if (!anythingUnsaved() && layers.depth() === 0) return;
      e.preventDefault();
      leaveSafely(() => goTo(to));
    },
    true,
  );
  // The app's own window has no question to show here and would simply not close, so there it is left alone.
  if (!/Electron/i.test(navigator.userAgent))
    window.addEventListener("beforeunload", (e) => {
      if (anythingUnsaved()) e.preventDefault();
    });
}
