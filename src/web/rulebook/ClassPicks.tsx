// The class's own choices, as the steps and going up a level ask them: a
// Fighting Style, the kinds of weapon whose mastery they use, an Order,
// Metamagic, Eldritch Invocations and the like. The rules are in
// src/shared/rulebook-picks.ts; this only draws each question with its
// options and hands back the answers.

import { useState, type ReactNode } from "react";
import { optionWords } from "../../shared/rulebook-pitches.ts";
import type { ClassPick } from "../../shared/rulebook-picks.ts";
import type { SwapRule } from "../../shared/rulebook-mastery-swap.ts";
import type { WeaponEntry } from "../../shared/rulebook.ts";
import { Button, Fold } from "../ui.tsx";
import { WeaponPicks } from "./WeaponList.tsx";

/** Any question asked this way: a class's, or a species' (BornPicks.tsx). */
type Question<Id extends string> = Omit<ClassPick, "id"> & { id: Id; /** What each option does is said beside it, however many there are. */ told?: boolean };
type Answers<Id extends string> = Partial<Record<Id, string[]>>;

/** What the pages that make a character add to each question, so that every option can be read in full before it is chosen. */
export interface PickReading {
  /** What an option is, where there is more to say than its own line. Nothing leaves the line as it is. */
  about?: (question: string, option: string) => string | undefined;
  /** The whole of what the book prints about it, opened under it. Null where its line says it all. */
  read?: (question: string, option: string) => ReactNode;
}

/** A question with more options than this is folded once it is answered. */
const LONG = 8;

export function ClassPicks<Id extends string>({
  picks,
  answers,
  weapons = [],
  swap,
  held,
  reading,
  onChange,
}: {
  picks: readonly Question<Id>[];
  answers: Answers<Id>;
  /** The book's weapons, for the question about their masteries. */
  weapons?: readonly WeaponEntry[];
  /** What of the weapons already saved may be changed now. Left out while someone is being made. */
  swap?: SwapRule;
  /**
   * For someone whose sheet is saved: which of the saved answers has to stay, as the rule book lets a choice change
   * (src/shared/rulebook-pick-swap.ts), and what to say of it under the question. Left out while someone is being made.
   */
  held?: { stays: (pick: Id, option: string) => boolean; says: (pick: Id) => string | undefined } | undefined;
  /** On the pages that make a character: nothing is folded, and each option can be read in full. */
  reading?: PickReading | undefined;
  onChange: (next: Answers<Id>) => void;
}) {
  const set = (id: Id, list: string[]): void => {
    const next: Answers<Id> = { ...answers };
    if (list.length > 0) next[id] = list;
    else delete next[id];
    onChange(next);
  };
  return (
    <>
      {picks.map((pick) => {
        const mine = answers[pick.id] ?? [];
        // Weapons have a list of their own, with what each is and does.
        if (pick.id === "masteries") return <WeaponPicks key={pick.id} pick={pick} mine={mine} weapons={weapons} swap={swap} onChange={(list) => set(pick.id, list)} />;
        const full = mine.length >= pick.count;
        // The saved answers that cannot be taken off now.
        const stuck = held ? mine.filter((x) => held.stays(pick.id, x)) : [];
        const said = held?.says(pick.id);
        const options = pick.options.map((o) => {
          const on = mine.includes(o.id);
          // A question with one answer swaps it for another; one with several stops taking more when it is full. Ticking
          // another would take off an answer that has to stay.
          const blocked = on ? stuck.includes(o.id) : !!o.why || (pick.count > 1 && full) || (pick.count === 1 && stuck.length > 0);
          const does = reading?.about?.(pick.id, o.id) ?? (o.does || optionWords(pick.id, o.id));
          const line = (
            <label key={o.id} className="pick class-pick" data-pick-option={o.id} {...(on && stuck.includes(o.id) ? { "data-pick-stays": "", title: "Saved on their sheet, and it cannot be changed now." } : {})}>
              <input
                type="checkbox"
                checked={on}
                disabled={blocked}
                onChange={(e) => set(pick.id, e.target.checked ? (pick.count === 1 ? [o.id] : [...mine, o.id]) : mine.filter((x) => x !== o.id))}
              />
              <span className="pick-name">
                {reading ? <span className="option-name">{o.name}</span> : o.name}
                {reading ? (
                  <>
                    {o.why && <span className="field-hint">{o.why}</span>}
                    {does && <span className="field-hint option-does">{does}</span>}
                  </>
                ) : (
                  (on || pick.told || pick.options.length <= LONG || o.why) && (o.why || does) && <span className="field-hint">{o.why || does}</span>
                )}
              </span>
            </label>
          );
          if (!reading) return line;
          const whole = reading.read?.(pick.id, o.id);
          return (
            <div key={o.id} className="option">
              {line}
              {whole && <ReadMore name={o.name}>{whole}</ReadMore>}
            </div>
          );
        });
        const named = pick.options.filter((o) => mine.includes(o.id)).map((o) => o.name);
        return (
          <div key={pick.id} className="field class-picks" role="group" aria-label={pick.feature} data-pick={pick.id}>
            <span className="field-label">{pick.feature}</span>
            <span className="field-hint" data-pick-count>
              {pick.says} {reading && pick.says && <br />}
              {mine.length} of {pick.count} chosen{/* On the pages that make a character a longer line here would push down what was just ticked. */ named.length > 0 && !reading ? `: ${named.join(", ")}` : ""}.
            </span>
            {said && (
              <span className="field-hint" data-pick-hold>
                {said}
              </span>
            )}
            {pick.options.length > LONG && !reading ? (
              <Fold className="maker-spells" startsOpen={!full} data-pick-fold>
                <summary>
                  {pick.options.length} to choose from
                </summary>
                <div className="sheet-picks">{options}</div>
              </Fold>
            ) : (
              <div className="sheet-picks">{options}</div>
            )}
          </div>
        );
      })}
    </>
  );
}

/** The whole of what there is to read about an option, a press away. Opening it chooses nothing, and moves nothing above it. */
export function ReadMore({ name, word = "All of it", children }: { name: string; word?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="option-more">
      <Button small look="quiet" aria-expanded={open} aria-label={`${word}: ${name}`} onClick={() => setOpen(!open)} data-read-more={name}>
        {word}
      </Button>
      {open && (
        <div className="option-whole" data-read-whole={name}>
          {children}
        </div>
      )}
    </div>
  );
}
