// What each spell does, in the book's own first paragraph: said beside its name
// wherever a spell is picked, before it is picked.

import { useEffect, useState } from "react";
import { ownSpellsNow } from "../../shared/rulebook-own-now.ts";
import { api } from "../api.ts";

/** The book does not change while the app is open, so it is asked once; the world's own are looked up each time. */
let known: Promise<ReadonlyMap<string, string>> | null = null;

const NONE: ReadonlyMap<string, string> = new Map();

/** Each spell's first paragraph by its name. Empty until the book has answered, and where it can't. */
export function useSpellWords(): ReadonlyMap<string, string> {
  const [words, setWords] = useState(NONE);
  useEffect(() => {
    let gone = false;
    known ??= api.rulebookSpells().then((list) => new Map(list.map((s) => [s.name, s.about])));
    known.then(
      (all) => {
        if (!gone) setWords(ownSpellsNow().length > 0 ? new Map([...all, ...ownSpellsNow().map((s) => [s.name, s.about] as const)]) : all);
      },
      () => {
        // Asked again the next time a list of spells opens. The names can be picked without it.
        known = null;
      },
    );
    return () => {
      gone = true;
    };
  }, []);
  return words;
}
