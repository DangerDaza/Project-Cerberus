// What is begun and not saved yet is not lost by a press too many: the
// answers of the pages that make a character are kept for as long as the app
// is open, and a phone's own Back goes to the page before instead of leaving.

import { useState } from "react";
import { useLayers } from "../leaving.tsx";

const begun = new Map<number, unknown>();

/** Keeps where someone being made stands, by who they are, until it is saved or begun again. */
export const keepBegun = (person: number, at: unknown): void => void begun.set(person, at);
export const begunOf = <T,>(person: number): T | undefined => begun.get(person) as T | undefined;
export const forgetBegun = (person: number): void => void begun.delete(person);

/**
 * Lets Back show the page before. Closing them from the first page is the
 * dialog's own Back (ui.tsx). Answers what to call when the player goes to
 * another page.
 */
export function usePagesBack(page: string, onPage: (page: string) => void): (to: string) => void {
  const [before, setBefore] = useState<string[]>([]);
  useLayers(before.length, () => {
    const last = before.at(-1);
    if (last === undefined) return;
    setBefore(before.slice(0, -1));
    onPage(last);
  });
  return () => setBefore([...before, page]);
}
