// A caster's cantrips and prepared spells, ticked from the class's own list. The pages that make a character and going
// up a level ask it alike.

import { Fragment, useState } from "react";
import type { SpellEntry } from "../../shared/rulebook.ts";
import type { MakerChoices, MakerPlan } from "../../shared/rulebook-maker.ts";
import type { AlwaysSpell } from "../../shared/rulebook-picks.ts";
import { spellFacts } from "../../shared/rulebook-spells.ts";
import { BOOK_RECOMMENDED, bookProblem, bookSize, bookWords, type HasSavant } from "../../shared/rulebook-spellbook.ts";
import { Button } from "../ui.tsx";
import { SpellWords } from "./SpellList.tsx";

/**
 * A caster's cantrips and prepared spells, ticked from the class's own list. Shared by the pages and by going up a level.
 * A Wizard's spellbook is chosen first, and their prepared spells are offered from it alone.
 */
export function SpellPicks({
  spells: asked,
  choices,
  set,
  cantrips: cantripCount,
  always = [],
  level = 1,
  savant = false,
  locked,
  about,
}: {
  spells: NonNullable<MakerPlan["spells"]>;
  choices: Pick<MakerChoices, "cantrips" | "spells" | "spellbook">;
  set: (patch: Partial<MakerChoices>) => void;
  /** How many cantrips they choose, when a choice of the class gives one more than its table. */
  cantrips?: number;
  /** The spells they always have prepared: shown as theirs, and not offered again. */
  always?: readonly AlwaysSpell[];
  /** Their level in the class, for what a Wizard's spellbook holds by then. */
  level?: number;
  /** A Wizard whose subclass adds spells of a school to the book for free, as the book's Evoker does. */
  savant?: HasSavant;
  /** At a new level: whether a spell already saved on the sheet has to stay, as the book lets it change (rulebook-spell-swap.ts). */
  locked?: (name: string) => boolean;
  /** The start of what the book says a spell does, by its id: shown under it before it is chosen. Left out, it is a press away. */
  about?: ReadonlyMap<string, string>;
}) {
  const theirs = (name: string): boolean => always.some((a) => !a.self && a.name.toLowerCase() === name.toLowerCase());
  const spells = { ...asked, cantrips: cantripCount ?? asked.cantrips, list: asked.list.filter((s) => !theirs(s.name)) };
  // The spells whose own words are open, each right under its row. A spell of the book has a row in two lists. Opening
  // one closes no other: only the player closes what they opened.
  const [reading, setReading] = useState<readonly string[]>([]);
  const turn = (key: string): void => setReading((was) => toggle(was, key, !was.includes(key)));
  /** One spell to choose: its box and name, its heading in a line, and the way to what it does. */
  const row = (s: SpellEntry, on: boolean, full: boolean, change: (on: boolean) => void, list: "spell" | "book" = "spell") => {
    const key = `${list}:${s.id}`;
    // One saved on the sheet that cannot be taken off now. Out of the book, it would no longer be prepared either.
    const stays = on && !!locked?.(s.name) && (list === "spell" || choices.spells.includes(s.name));
    return (
      <Fragment key={s.id}>
        <div className="spell-pick">
          <label className="pick" title={stays ? "Saved on their sheet, and it cannot be taken off now." : undefined}>
            <input
              type="checkbox"
              checked={on}
              disabled={(!on && full) || stays}
              onChange={(e) => change(e.target.checked)}
              {...(list === "book" ? { "data-maker-book": s.name } : { "data-maker-spell": s.name })}
              {...(stays ? { "data-spell-stays": "" } : {})}
            />
            <span className="pick-name">{s.name}</span>
          </label>
          <div className="spell-more">
            <span className="fine" data-spell-facts={s.name}>
              {spellFacts(s)}
            </span>{" "}
            <Button small aria-expanded={reading.includes(key)} onClick={() => turn(key)} data-spell-read={s.name}>
              {about ? "All of it" : "What it does"}
            </Button>
          </div>
          {about && (
            <p className="spell-about option-words" data-spell-about={s.name}>
              {about.get(s.id)}
            </p>
          )}
        </div>
        {reading.includes(key) && <SpellWords spell={s} onClose={() => turn(key)} />}
      </Fragment>
    );
  };
  // Which spell levels are unfolded. A long list stays folded until asked for; level 1 starts open. Where each spell
  // is told before it is chosen, all of them do.
  const [unfolded, setUnfolded] = useState<number[]>(about ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [1]);
  const [bookUnfolded, setBookUnfolded] = useState<number[]>(about ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [1]);
  const toggle = <T,>(list: readonly T[], item: T, on: boolean): T[] => (on ? [...list, item] : list.filter((x) => x !== item));
  const cantrips = spells.list.filter((s) => s.level === 0);
  const spellLevels = [...new Set(spells.list.filter((s) => s.level > 0).map((s) => s.level))];
  // A Wizard's spellbook. Choices from before the app kept one start it as the spells they prepared.
  const kept = !!spells.spellbook;
  const inBook = kept ? (choices.spellbook ?? choices.spells) : [];
  // A spell they always have prepared is offered for the book all the same: Spell Mastery and Signature Spells are chosen "in your spellbook".
  const bookList = asked.list.filter((s) => s.level > 0);
  const bookLevels = [...new Set(bookList.map((s) => s.level))];
  const bookEntries = bookList.filter((s) => inBook.includes(s.name));
  const bookFull = (s: SpellEntry): boolean => bookProblem([...bookEntries, s], level, savant) !== "";
  /** What a caster prepares from: the class's list, or for a Wizard the spells of their book. */
  const offered = kept ? bookEntries.filter((s) => !theirs(s.name)) : spells.list.filter((s) => s.level > 0);
  const preparedLevels = kept ? spellLevels.filter((lvl) => offered.some((s) => s.level === lvl)) : spellLevels;
  return (
    <>
      <p className="muted" data-maker-spell-rule>
        Only the class's own spells are offered, and only of a level they have spell slots for.
        {!about && ' Under each is its school, how long it takes to cast, how far it reaches and how long it lasts. "What it does" opens the rule book\'s own words for it.'}
        {kept ? " A Wizard chooses the spells of their spellbook first, and prepares spells from the book." : ""}
      </p>
      {always.length > 0 && (
        <p className="maker-sum" data-maker-always>
          Always prepared, and counted against nothing: {always.map((a) => `${a.name} (${a.from}${a.free > 0 ? `, ${a.free === 1 ? "once" : `${a.free} times`} without a spell slot before a Long Rest` : a.self ? ", on themselves, without a spell slot" : a.per === -1 ? ", without a spell slot" : ""})`).join(", ")}.
        </p>
      )}
      {spells.cantrips > 0 && (
        <div className="field" role="group" aria-label="Cantrips">
          <span className="field-label">Cantrips</span>
          <span className="field-hint" data-maker-cantrips>
            {choices.cantrips.length} of {spells.cantrips} chosen.
          </span>
          <div className={about ? "sheet-picks spells-told" : "sheet-picks"}>
            {cantrips.map((s) => row(s, choices.cantrips.includes(s.name), choices.cantrips.length >= spells.cantrips, (on) => set({ cantrips: toggle(choices.cantrips, s.name, on) })))}
          </div>
        </div>
      )}
      {kept && (
        <div className="field" role="group" aria-label="Spellbook">
          <span className="field-label">Spellbook</span>
          <span className="field-hint" data-maker-spellbook>
            {bookEntries.length} of {bookSize(level, savant)} chosen. The class puts in {bookWords(level, savant)} The rule book recommends {BOOK_RECOMMENDED.slice(0, -1).join(", ")} and{" "}
            {BOOK_RECOMMENDED.at(-1)} to start with. A spell copied into the book in the story is added on the sheet.
          </span>
          {bookLevels.map((lvl) => {
            const here = bookList.filter((s) => s.level === lvl);
            const picked = here.filter((s) => inBook.includes(s.name)).length;
            return (
              <details
                key={lvl}
                className="maker-spells"
                open={bookUnfolded.includes(lvl)}
                onToggle={(e) => {
                  const now = e.currentTarget.open;
                  setBookUnfolded((was) => (now ? [...new Set([...was, lvl])] : was.filter((x) => x !== lvl)));
                }}
                data-maker-book-level={lvl}
              >
                <summary>
                  Level {lvl}
                  <span className="fine"> {picked > 0 ? `${picked} in the book` : `${here.length} to choose from`}</span>
                </summary>
                <div className={about ? "sheet-picks spells-told" : "sheet-picks"}>
                  {here.map((s) =>
                    row(
                      s,
                      inBook.includes(s.name),
                      bookFull(s),
                      // A spell taken out of the book is no longer prepared either.
                      (on) => set({ spellbook: toggle(inBook, s.name, on), ...(on ? {} : { spells: choices.spells.filter((n) => n !== s.name) }) }),
                      "book",
                    ),
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
      <div className="field" role="group" aria-label="Prepared spells">
        <span className="field-label">Prepared spells</span>
        <span className="field-hint" data-maker-prepared>
          {choices.spells.length} of {spells.prepared} chosen, of level 1{spells.maxLevel > 1 ? ` to ${spells.maxLevel}` : ""}
          {kept ? ", from the spellbook" : ""}.{kept && offered.length === 0 ? " Choose the spellbook first: its spells are offered here." : ""}
        </span>
        {preparedLevels.map((lvl) => {
          const here = offered.filter((s) => s.level === lvl);
          const picked = here.filter((s) => choices.spells.includes(s.name)).length;
          return (
            <details
              key={lvl}
              className="maker-spells"
              open={unfolded.includes(lvl)}
              onToggle={(e) => {
                const now = e.currentTarget.open;
                setUnfolded((was) => (now ? [...new Set([...was, lvl])] : was.filter((x) => x !== lvl)));
              }}
              data-maker-spell-level={lvl}
            >
              <summary>
                Level {lvl}
                <span className="fine"> {picked > 0 ? `${picked} chosen` : `${here.length} to choose from`}</span>
              </summary>
              <div className={about ? "sheet-picks spells-told" : "sheet-picks"}>
                {here.map((s) => row(s, choices.spells.includes(s.name), choices.spells.length >= spells.prepared, (on) => set({ spells: toggle(choices.spells, s.name, on) })))}
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}
