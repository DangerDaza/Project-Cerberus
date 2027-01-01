// Choosing a sheet's spells by hand, on a page of their own: every spell of
// the rule book as one list by spell level, each with what it is and the start
// of what the book says it does, and all of its words on request. A spell too
// high for the person is shown, greyed, and cannot be chosen. Nothing here is
// saved: it changes the sheet's form, and the sheet's own Save keeps it.

import type { ClassKey } from "../../shared/rulebook-classkeys.ts";
import { useEffect, useMemo, useState } from "react";
import type { RuleSectionView, SpellEntry } from "../../shared/rulebook.ts";
import { perName, reachWords, spellClasses, spellGroups, spellKey, spellLevelName, spellReach, tooHigh, type SpellListed } from "../../shared/rulebook-spell-list.ts";
import { PER_DAY_MOST, SLOT_LEVELS, SPELLS_MOST, spellFacts, type Casting, type SheetSpell } from "../../shared/rulebook-spells.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Modal, Notice } from "../ui.tsx";
import { Blocks, Credit } from "./RulebookPage.tsx";

/** The rule book's own words for one spell, asked for when someone wants to read them, with the credit the book asks for. */
export function SpellWords({ spell, onClose }: { spell: SpellEntry; onClose: () => void }) {
  const [view, setView] = useState<RuleSectionView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    api
      .rulebookSection(spell.section)
      .then((v) => {
        if (!gone) setView(v);
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [spell.section]);
  return (
    <div className="spell-words rule-text" data-spell-words={spell.name}>
      <p className="maker-sum">
        <b>{spell.name}</b>{spell.page > 0 ? `, page ${spell.page} of the rule book.` : ", a spell of this world's own."}
      </p>
      {error && <Notice>{error}</Notice>}
      {!view && !error && <p className="muted">Opening the rule book...</p>}
      {view && <Blocks blocks={view.section.blocks} />}
      {view && spell.page > 0 && <Credit />}
      <div className="row">
        <Button small onClick={onClose} data-spell-words-close>
          Close
        </Button>
      </div>
    </div>
  );
}

/**
 * The page a sheet's spells are chosen on. `cls` is the name of the class the
 * sheet was made as, when it has one: its own list is what is shown first.
 */
export function SpellChooser({
  casting,
  cls = "",
  theirs: theirClasses,
  stays,
  onChange,
  onClose,
}: {
  casting: Casting;
  cls?: string;
  /** Of somebody with more than one class: each that casts, and the highest spell level it prepares by itself. */
  theirs?: readonly { key: ClassKey; name: string; top: number }[];
  /** Whether a spell on the sheet has to stay: one saved there that the book does not let them take off now. */
  stays?: (name: string) => boolean;
  onChange: (next: Casting) => void;
  onClose: () => void;
}) {
  const [all, setAll] = useState<SpellListed[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [level, setLevel] = useState(-1);
  // Whose list is shown. Null until someone chooses: then it is the sheet's own class, where the book has a list for it.
  const [whose, setWhose] = useState<string | null>(null);
  const [per, setPer] = useState(0);
  // The one spell whose whole words are open, right under its row.
  const [reading, setReading] = useState("");

  useEffect(() => {
    let gone = false;
    api
      .rulebookSpells()
      .then((list) => {
        if (!gone) setAll(list);
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, []);

  const classes = useMemo(() => spellClasses(all ?? []), [all]);
  const whoseNow = whose ?? (classes.includes(cls) ? cls : "");
  const groups = useMemo(() => spellGroups(all ?? [], { find, cls: whoseNow, level: level < 0 ? undefined : level }), [all, find, whoseNow, level]);
  const shown = groups.reduce((n, g) => n + g.spells.length, 0);
  // "You determine what spells you can prepare for each class individually, as if you were a single-classed member": a
  // slot of a higher level than any of their classes reaches casts a lower spell, and opens none.
  const byClass = per === 0 && theirClasses && theirClasses.length > 0 ? theirClasses : null;
  const top = byClass && Math.max(...byClass.map((c) => c.top));
  const reach = top ?? spellReach(casting, per);
  const reachOf = (s: SpellListed): number => (byClass ? Math.max(0, ...byClass.filter((c) => s.classes.includes(c.name)).map((c) => c.top)) : reach);
  /** The classes of theirs a spell can be prepared as, the one whose list is shown first. */
  const asOf = (s: SpellListed): ClassKey[] => (theirClasses ?? []).filter((c) => s.classes.includes(c.name) && (s.level === 0 || c.top >= s.level)).sort((a, b) => Number(b.name === whoseNow) - Number(a.name === whoseNow)).map((c) => c.key);
  const full = casting.spells.length >= SPELLS_MOST;
  const onSheet = (name: string): SheetSpell | undefined => casting.spells.find((s) => spellKey(s.name) === spellKey(name));
  // A sheet that keeps a Wizard's spellbook: a spell cast with a spell slot is prepared from the book, and from nowhere else.
  const book = casting.spellbook;
  const outside = (spell: SpellListed): boolean => !!book && (!theirClasses || asOf(spell)[0] === "wizard") && per === 0 && spell.level > 0 && !book.some((b) => spellKey(b) === spellKey(spell.name));

  function add(spell: SpellListed): void {
    if (full || onSheet(spell.name) || outside(spell)) return;
    const of = asOf(spell);
    onChange({ ...casting, spells: [...casting.spells, { name: spell.name, per: spell.level === 0 ? 0 : per, asLevel: 0, ...(of.length > 0 ? { of: [of[0]!] } : {}) }] });
  }
  function takeOff(spell: SpellListed): void {
    onChange({ ...casting, spells: casting.spells.filter((s) => spellKey(s.name) !== spellKey(spell.name)) });
  }

  return (
    <Modal
      wide
      title="Choose spells"
      onClose={onClose}
      footer={
        <Button look="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="spell-chooser" data-spell-chooser>
        <p className="muted" data-spell-reach>
          {byClass ? `Each class prepares its own spells, as high as its own level reaches: ${byClass.map((c) => `${c.name} up to level ${c.top}`).join(", ")}.` : reachWords(casting, per)} What is chosen goes onto the sheet's form at once, and the sheet's own Save keeps it.
          {book ? " This sheet keeps a spellbook: a spell cast with a spell slot is prepared from the book, so a spell that is not in it is put in the book first, on the sheet." : ""}
        </p>
        <div className="spell-tools form-two" role="group" aria-label="Which spells are shown">
          <Field label="Find by name">
            <input
              type="search"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              // This page stands inside the sheet's form: Enter here is not Save.
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              placeholder="Fireball"
              autoComplete="off"
            />
          </Field>
          <Field label="Spell level">
            <select value={level} onChange={(e) => setLevel(Number(e.target.value))}>
              <option value={-1}>Every level</option>
              {Array.from({ length: SLOT_LEVELS + 1 }, (_, i) => (
                <option key={i} value={i}>
                  {spellLevelName(i)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Whose spells">
            <select value={whoseNow} onChange={(e) => setWhose(e.target.value)}>
              <option value="">Every class</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cast how often">
            <select value={per} onChange={(e) => setPer(Number(e.target.value))}>
              <option value={0}>With a spell slot</option>
              <option value={-1}>At will</option>
              {Array.from({ length: Math.min(3, PER_DAY_MOST) }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1} a day
                </option>
              ))}
            </select>
          </Field>
        </div>
        {error && <Notice>{error}</Notice>}
        {!all && !error && <p className="muted">Opening the rule book...</p>}
        {all && (
          <p className="fine" data-spell-count aria-live="polite">
            {shown === all.length ? `All ${all.length} spells of the rule book` : `${shown} of the rule book's ${all.length} spells`}, by spell level. {casting.spells.length} on the sheet
            {full ? `, which is as many as a sheet holds` : ""}.
          </p>
        )}
        {all && shown === 0 && <p className="muted">No spell of the rule book fits that. Clear the name, or choose every level and every class.</p>}
        {groups.map((group) => {
          const why = top === null ? tooHigh(group.level, casting, per) : group.level > top ? `Too high for them: none of their classes reaches level ${group.level} spells by itself.` : "";
          return (
            <section key={group.level} className="spell-level" aria-label={spellLevelName(group.level)} data-spell-level={group.level} data-locked={why ? "" : undefined}>
              <h3 className="spell-level-head">
                {spellLevelName(group.level)} <span className="fine">{group.spells.length}</span>
              </h3>
              {why && (
                <p className="fine spell-level-why" data-spell-why>
                  {why} They are here to read.
                </p>
              )}
              <ul className="spell-rows">
                {group.spells.map((s) => {
                  const theirs = onSheet(s.name);
                  const locked = s.level > 0 && s.level > reachOf(s);
                  return (
                    <li key={s.id} className="spell-row" data-spell-row={s.name} data-locked={locked && !theirs ? "" : undefined}>
                      <div className="spell-row-head">
                        <b className="spell-row-name">{s.name}</b>{" "}
                        <span className="fine" data-spell-facts={s.name}>
                          {spellFacts(s)} {s.classes.join(", ")}.
                        </span>
                      </div>
                      <p className="spell-about" data-spell-about={s.name}>
                        {s.about}
                      </p>
                      <div className="row">
                        {theirs ? (
                          <>
                            <span className="badge" data-spell-on>
                              On the sheet{s.level > 0 ? `: ${perName(theirs.per).toLowerCase()}` : ""}
                            </span>
                            <Button
                              small
                              aria-label={`Take ${s.name} off the sheet`}
                              disabled={theirs.per === 0 && !theirs.free && !!stays?.(s.name)}
                              title={theirs.per === 0 && !theirs.free && stays?.(s.name) ? "Saved on their sheet, and it cannot be taken off now." : undefined}
                              onClick={() => takeOff(s)}
                            >
                              Take off
                            </Button>
                          </>
                        ) : locked ? (
                          <span className="badge" data-spell-high>
                            Too high for them
                          </span>
                        ) : outside(s) ? (
                          <span className="badge" data-spell-outside>
                            Not in their spellbook
                          </span>
                        ) : (
                          <Button small aria-label={`Add ${s.name}`} disabled={full} onClick={() => add(s)} data-spell-add={s.name}>
                            Add
                          </Button>
                        )}
                        <Button small look="quiet" aria-label={`All of ${s.name}`} aria-expanded={reading === s.id} onClick={() => setReading(reading === s.id ? "" : s.id)} data-spell-read={s.name}>
                          All of it
                        </Button>
                      </div>
                      {reading === s.id && <SpellWords spell={s} onClose={() => setReading("")} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {all && shown > 0 && <Credit />}
      </div>
    </Modal>
  );
}
