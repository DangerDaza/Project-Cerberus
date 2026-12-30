// The class's own choices on a sheet that is saved, between levels: a Fighting Style, Metamagic, the forms of Wild
// Shape, Hunter's Prey and the like. A place that is still open is filled at any time; an answer that is saved changes
// only when the rule book lets it (src/shared/rulebook-pick-swap.ts), which each question says in a line. A change
// goes into the boxes of the sheet, worked out as going up a level is, and Save is the sheet's own.

import { useEffect, useMemo, useState } from "react";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import { grownChoices, withPicks } from "../../shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, type MakerBook } from "../../shared/rulebook-maker.ts";
import { featsBeside } from "../../shared/rulebook-feats.ts";
import { askedFor, canUntick, type PickHold } from "../../shared/rulebook-pick-swap.ts";
import { classPicks, pickState, type ClassPick, type PickId, type Picks } from "../../shared/rulebook-picks.ts";
import type { Sheet } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { Notice } from "../ui.tsx";
import { ClassPicks } from "./ClassPicks.tsx";
import { useBookWithFeats } from "./worldFeats.ts";

/** The weapons whose mastery they use have a list of their own on the sheet; a world played Light keeps only what is no fight's. */
const here = (full: boolean) => (p: Pick<ClassPick, "id">): boolean => p.id !== "masteries" && (full || p.id === "order" || p.id === "lore-skills");

export function ChoicesOnSheet({
  sheet,
  cls,
  background,
  species,
  full,
  hold,
  onChange,
}: {
  /** The sheet as the boxes hold it, or null while one of them holds no number. */
  sheet: Sheet | null;
  cls: ClassEntry;
  background: BackgroundEntry | null;
  species: SpeciesEntry | null;
  full: boolean;
  /** What of the saved answers may change now. Left out for someone made anew, and where nothing is held. */
  hold?: PickHold | undefined;
  /** Other answers: the whole sheet, with what they take off and put on. */
  onChange: (sheet: Sheet) => void;
}) {
  const character = sheet?.character;
  const choices = character?.choices ?? null;
  const [loaded, setBook] = useState<MakerBook | null>(null);
  const book = useBookWithFeats(loaded);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // Which questions the class asks at this level is known without the rule book's lists; their options are not.
  const names = useMemo(() => {
    if (!character || !choices) return [];
    const list = classPicks({ cls: cls.id, level: character.level, sub: choices.subclass === true, picks: choices.picks, proficient: () => true, skills: [], ...(character.own ? { own: character.own } : {}) }, { weapons: [], spells: [] });
    return [...new Set(list.filter(here(full)).map((p) => p.feature))];
  }, [character, choices, cls.id, full]);
  useEffect(() => {
    if (!open || book) return;
    let gone = false;
    Promise.all([api.rulebookEntries("armor"), api.rulebookEntries("weapon"), api.rulebookEntries("spell")])
      .then(([armor, weapons, spells]) => {
        if (!gone)
          setBook({
            armor: armor.filter((e): e is ArmorEntry => e.kind === "armor"),
            weapons: weapons.filter((e): e is WeaponEntry => e.kind === "weapon"),
            spells: spells.filter((e): e is SpellEntry => e.kind === "spell"),
          });
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [open, book]);
  const asks = useMemo(() => {
    if (!book || !character || !choices) return [];
    const from = grownChoices(choices, makerPlan(cls, character.level, background, species, book));
    return makeCharacter(cls, character.level, background, species, from, book, { full, had: featsBeside(character), ...(character.own ? { own: character.own } : {}) }).picks.filter(here(full));
  }, [book, character, choices, cls, background, species, full]);
  if (!sheet || !character || !choices || names.length === 0) return null;
  const still = book ? pickState(asks, choices.picks).open : [];
  const held = hold
    ? {
        stays: (id: PickId, option: string): boolean => !canUntick(hold, "now", choices.picks, id, option) || askedFor(id, choices.picks, option),
        says: (id: PickId): string | undefined => hold.says[id],
      }
    : undefined;
  return (
    <details className="sheet-gives sheet-born" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-sheet-choices>
      <summary>
        <span className="field-label">Choices of the class</span>
        <span className="fine" data-choices-sum>
          {names.join(", ")}
        </span>
      </summary>
      {error && <Notice>{error}</Notice>}
      {!book && !error && <p className="muted">Opening the rule book...</p>}
      {book && (
        <div className="maker-step">
          <p className="maker-sum muted" data-choices-says>
            {hold
              ? "A place that is still open is filled at any time. What is saved changes when the rule book lets it, as each says below."
              : "Nothing of these is saved yet, so each can still be changed."}
            {still.length > 0 ? ` Still to choose: ${still.join(" ")}` : ""}
          </p>
          <ClassPicks picks={asks} answers={choices.picks} weapons={book.weapons} held={held} onChange={(picks: Picks) => onChange(withPicks(sheet, { cls, background, species, book }, picks, full))} />
        </div>
      )}
    </details>
  );
}
