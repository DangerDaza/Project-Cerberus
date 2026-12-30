// The feats a world has of its own, for whatever asks about a feat inside a sheet: the pages that make a character, going
// up a level, and the questions of a species. The sheet hands them down once.

import { createContext, useContext, useMemo } from "react";
import type { MakerBook } from "../../shared/rulebook-maker.ts";
import type { OwnFeat } from "../../shared/rulebook-own-feat.ts";

export const WorldFeats = createContext<readonly OwnFeat[]>([]);
export const useWorldFeats = (): readonly OwnFeat[] => useContext(WorldFeats);

/** The rule book's lists with the world's own feats beside them. */
export function useBookWithFeats(book: MakerBook | null): MakerBook | null {
  const feats = useWorldFeats();
  return useMemo(() => (book && feats.length > 0 ? { ...book, feats } : book), [book, feats]);
}
