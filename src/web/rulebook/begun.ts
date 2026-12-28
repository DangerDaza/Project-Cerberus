// What is begun and not saved yet is not lost by a press too many: the
// answers of the pages that make a character are kept for as long as the app
// is open, and a phone's own Back goes to the page before instead of leaving.

import { useEffect, useRef } from "react";

const begun = new Map<number, unknown>();

/** Keeps where someone being made stands, by who they are, until it is saved or begun again. */
export const keepBegun = (person: number, at: unknown): void => void begun.set(person, at);
export const begunOf = <T,>(person: number): T | undefined => begun.get(person) as T | undefined;
export const forgetBegun = (person: number): void => void begun.delete(person);

interface Mark {
  create: string;
  /** How many entries of the browser's history are these pages' own, this one with them. */
  depth: number;
}
const markNow = (): Mark | null => {
  const state = history.state as Partial<Mark> | null;
  return typeof state?.create === "string" && typeof state.depth === "number" ? { create: state.create, depth: state.depth } : null;
};

let mounted = 0;

/**
 * Gives each page opened an entry in the browser's history, so that Back shows
 * the page before, and closes the pages from the first of them. Closing them
 * any other way takes those entries away again. Answers what to call when the
 * player goes to another page.
 */
export function usePagesBack(page: string, onPage: (page: string) => void, onLeave: () => void): (to: string) => void {
  const now = useRef({ onPage, onLeave });
  now.current = { onPage, onLeave };
  const first = useRef(page);
  useEffect(() => {
    const where = location.href;
    mounted += 1;
    if (!markNow()) history.pushState({ create: first.current, depth: 1 } satisfies Mark, "");
    const onPop = (): void => {
      if (location.href !== where) return;
      const mark = markNow();
      if (mark) now.current.onPage(mark.create);
      else now.current.onLeave();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      mounted -= 1;
      // A moment later: React opens a part twice while the app is being built, and the second one needs the entry.
      setTimeout(() => {
        const mark = markNow();
        if (mounted === 0 && mark && location.href === where) history.go(-mark.depth);
      }, 0);
    };
  }, []);
  return (to) => history.pushState({ create: to, depth: (markNow()?.depth ?? 0) + 1 } satisfies Mark, "");
}
