// A line of the rule book's in the story: what happened in a few words, and a press for the dice behind it.
// The dice hold the whole line as the narrator reads it, with the numbers that are for the player alone.

import { useId, useState, type ReactNode } from "react";
import { heldNumbers } from "../../shared/rulebook-spells.ts";
import type { DiceRoll } from "../../shared/types.ts";

export function Told({ children, dice }: { children: ReactNode; dice: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="told">
      <div className="told-short">{children}</div>
      <button type="button" className="told-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? "Hide dice" : "Dice"}
      </button>
      <div className="told-dice fine" id={id} hidden={!open}>
        {dice}
      </div>
    </div>
  );
}

/** What became of someone's Concentration, in numbers, after a line that hurt them. */
export function HeldNote({ roll }: { roll: DiceRoll }) {
  const h = roll.held;
  if (!h || h.dice.length === 0) return null;
  return (
    <span className="fine book-numbers" data-held={h.kept ? "kept" : "lost"}>
      {" "}
      {heldNumbers(h)} {h.because.join(" ")}
    </span>
  );
}
