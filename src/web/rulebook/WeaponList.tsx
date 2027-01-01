// Choosing the weapons whose mastery someone uses, on a page of their own:
// the rule book's weapons as one list, each with its damage, the hands it
// takes, whether it is Light, and what its mastery does. The steps, going up
// a level and the sheet itself all open the same list. Nothing here is saved:
// it changes the form it was opened from.

import { isMulti, partOf, partsOf, withPart } from "../../shared/rulebook-multi.ts";
import { useEffect, useMemo, useState } from "react";
import { masteryCount } from "../../shared/rulebook-classes.ts";
import type { Character } from "../../shared/rulebook-levels.ts";
import { proficientWith } from "../../shared/rulebook-maker.ts";
import { MASTERY_WORDS, classPicks, type ClassPick } from "../../shared/rulebook-picks.ts";
import type { Attack } from "../../shared/rulebook-attack.ts";
import { canTakeOff, type SwapRule } from "../../shared/rulebook-mastery-swap.ts";
import { damageWords, firstKinds, handsWords, isLight, masteriesChosen, otherProperties, weaponGroups, withMasteries, type WeaponFilter } from "../../shared/rulebook-weapon-list.ts";
import type { ClassEntry, WeaponEntry } from "../../shared/rulebook.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Modal, Notice } from "../ui.tsx";
import { Credit } from "./RulebookPage.tsx";

/** One weapon in words: its mastery beside its name, its damage, hands and weight, and what the mastery does. */
function WeaponWords({ weapon }: { weapon: WeaponEntry }) {
  const also = otherProperties(weapon);
  return (
    <>
      <div className="spell-row-head">
        <b className="spell-row-name">{weapon.name}</b> <span className="badge">{weapon.mastery}</span>
      </div>
      <dl className="weapon-facts" data-weapon-facts={weapon.name}>
        <div>
          <dt>Damage</dt>
          <dd>{damageWords(weapon)}</dd>
        </div>
        <div>
          <dt>Hands</dt>
          <dd>{handsWords(weapon)}</dd>
        </div>
        <div>
          <dt>Light</dt>
          <dd>{isLight(weapon) ? "Yes" : "No"}</dd>
        </div>
        {also.length > 0 && (
          <div>
            <dt>Also</dt>
            <dd>{also.join(", ")}</dd>
          </div>
        )}
      </dl>
      <p className="spell-about" data-weapon-about={weapon.name}>
        <b>{weapon.mastery}.</b> {MASTERY_WORDS[weapon.mastery]}
      </p>
    </>
  );
}

interface ChooserProps {
  pick: Omit<ClassPick, "id"> & { id: string };
  mine: readonly string[];
  weapons: readonly WeaponEntry[];
  /** What of the weapons already saved may be changed now. Left out while nothing holds them. */
  swap?: SwapRule;
  onChange: (next: string[]) => void;
  onClose: () => void;
}

/** The page the weapons are chosen on. `pick` says how many, and which their class may choose. */
function WeaponChooser({ pick, mine, weapons, swap, onChange, onClose }: ChooserProps) {
  const [find, setFind] = useState("");
  const [mastery, setMastery] = useState("");
  const [held, setHeld] = useState<NonNullable<WeaponFilter["held"]>>("");
  const [every, setEvery] = useState(false);
  const allowed = useMemo(() => pick.options.map((o) => o.id), [pick]);
  const groups = useMemo(() => weaponGroups(weapons, { find, mastery, held, ...(every ? {} : { among: allowed }) }), [weapons, find, mastery, held, every, allowed]);
  const shown = groups.reduce((n, g) => n + g.weapons.length, 0);
  const full = mine.length >= pick.count;
  const stuck = full && !mine.some((id) => canTakeOff(swap, mine, id));

  return (
    <Modal
      wide
      title="Choose weapon masteries"
      onClose={onClose}
      footer={
        <Button look="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="spell-chooser" data-weapon-chooser>
        <p className="muted" data-weapon-count aria-live="polite">
          {mine.length} of {pick.count} chosen{mine.length > 0 ? `: ${namesOf(mine, weapons)}` : ""}.{" "}
          {full ? (stuck ? "" : "Take one off to choose another.") : "They use the mastery of each weapon chosen here, and of no other."}{swap ? ` ${swap.says}` : ""}
        </p>
        <div className="spell-tools form-two" role="group" aria-label="Which weapons are shown">
          <Field label="Find by name">
            <input
              type="search"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              // This page stands inside the sheet's form: Enter here is not Save.
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              placeholder="Longsword"
              autoComplete="off"
            />
          </Field>
          <Field label="Mastery">
            <select value={mastery} onChange={(e) => setMastery(e.target.value)}>
              <option value="">Every mastery</option>
              {Object.keys(MASTERY_WORDS).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          <Field label="How it is held">
            <select value={held} onChange={(e) => setHeld(e.target.value as typeof held)}>
              <option value="">Any way</option>
              <option value="light">Light</option>
              <option value="one">In one hand</option>
              <option value="two">In two hands</option>
            </select>
          </Field>
          <Field label="Whose weapons">
            <select value={every ? "every" : ""} onChange={(e) => setEvery(e.target.value === "every")}>
              <option value="">The ones their class can choose</option>
              <option value="every">Every weapon</option>
            </select>
          </Field>
        </div>
        {shown === 0 && <p className="muted">No weapon fits that. Clear the name, or choose every mastery and any way of holding it.</p>}
        {groups.map((group) => (
          <section key={group.category} className="spell-level" aria-label={group.category} data-weapon-group={group.category}>
            <h3 className="spell-level-head">
              {group.category} <span className="fine">{group.weapons.length}</span>
            </h3>
            <ul className="spell-rows">
              {group.weapons.map((w) => {
                const on = mine.includes(w.id);
                const locked = !on && !allowed.includes(w.id);
                return (
                  <li key={w.id} className="spell-row" data-weapon-row={w.name} data-locked={locked ? "" : undefined}>
                    <WeaponWords weapon={w} />
                    <div className="row">
                      {on ? (
                        <>
                          <span className="badge" data-weapon-on>
                            Chosen
                          </span>
                          {canTakeOff(swap, mine, w.id) ? (
                            <Button small aria-label={`Take ${w.name} off`} onClick={() => onChange(mine.filter((id) => id !== w.id))}>
                              Take off
                            </Button>
                          ) : (
                            <span className="fine" data-weapon-held>
                              Can be changed after a Long Rest
                            </span>
                          )}
                        </>
                      ) : locked ? (
                        <span className="badge" data-weapon-barred>
                          Not one their class can choose
                        </span>
                      ) : (
                        <Button small aria-label={`Choose ${w.name}`} disabled={full} onClick={() => onChange([...mine, w.id])} data-weapon-add={w.name}>
                          Choose
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {shown > 0 && <Credit />}
      </div>
    </Modal>
  );
}

const namesOf = (ids: readonly string[], weapons: readonly WeaponEntry[]): string => ids.map((id) => weapons.find((w) => w.id === id)?.name ?? id).join(", ");

/** The question itself, wherever it is asked: how many, what each one chosen is, and the way to the list. */
export function WeaponPicks({ pick, mine, weapons, swap, onChange, hint, disabled }: Omit<ChooserProps, "onClose"> & { hint?: string; disabled?: boolean }) {
  const [choosing, setChoosing] = useState(false);
  const chosen = mine.flatMap((id) => weapons.filter((w) => w.id === id));
  return (
    <div className="field class-picks" role="group" aria-label={pick.feature} data-pick={pick.id}>
      <span className="field-label">{pick.feature}</span>
      <span className="field-hint" data-pick-count>
        {pick.says} {mine.length} of {pick.count} chosen.
      </span>
      {chosen.length > 0 && (
        <ul className="spell-rows" data-weapons-chosen>
          {chosen.map((w) => (
            <li key={w.id} className="spell-row" data-weapon-chosen={w.name}>
              <WeaponWords weapon={w} />
            </li>
          ))}
        </ul>
      )}
      {hint && (
        <span className="field-hint" data-weapon-hint>
          {hint}
        </span>
      )}
      {swap && (
        <span className="field-hint" data-weapon-swap>
          {swap.says}
        </span>
      )}
      <div className="row">
        <Button small disabled={disabled} onClick={() => setChoosing(true)} aria-haspopup="dialog" data-weapon-choose>
          Choose weapons
        </Button>
      </div>
      {choosing && <WeaponChooser pick={pick} mine={mine} weapons={weapons} swap={swap} onChange={onChange} onClose={() => setChoosing(false)} />}
    </div>
  );
}

/**
 * Weapon Mastery on the sheet itself, for a class that has it. Choosing here
 * changes the character and what is written on each attack; the sheet's own
 * Save keeps both.
 */
export function SheetMasteries({
  character: whole,
  cls,
  classes,
  attacks,
  rising,
  swap,
  onChange,
}: {
  character: Character;
  /** The class whose mastery it is. */
  cls: ClassEntry;
  /** All of their classes: a weapon they are proficient with by one is one they can choose for another. */
  classes: readonly ClassEntry[];
  attacks: Attack[];
  /** The next level's questions are open, and ask this one too. */
  rising: boolean;
  swap?: SwapRule;
  onChange: (next: { character: Character; attacks: Attack[] }) => void;
}) {
  const [weapons, setWeapons] = useState<WeaponEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const character = partOf(whole, cls.id)!;
  const many = isMulti(whole);
  const count = masteryCount(character.cls, character.level);

  useEffect(() => {
    if (count === 0) return;
    let gone = false;
    api
      .rulebookEntries("weapon")
      .then((found) => {
        if (!gone) setWeapons(found.filter((e): e is WeaponEntry => e.kind === "weapon"));
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [count]);

  const pick = useMemo(
    () =>
      weapons &&
      classPicks(
        { cls: character.cls, level: character.level, sub: character.choices?.subclass === true, picks: character.choices?.picks ?? {}, proficient: (w) => classes.some((c) => proficientWith(c, w)), skills: [] },
        { weapons, spells: [] },
      ).find((p) => p.id === "masteries"),
    [weapons, character, classes],
  );

  if (count === 0) return null;
  if (error) return <Notice>{error}</Notice>;
  if (!weapons || !pick) return <p className="muted">Opening the rule book...</p>;
  const mine = masteriesChosen(character);
  const others = partsOf(whole).flatMap((p) => (p.cls === cls.id ? [] : masteriesChosen(p)));
  const first = firstKinds({ attacks }, count);
  const hint = rising
    ? "The next level's questions are open below, and this is among them: change it there."
    : mine.length === 0 && first.length > 0 && !many
      ? `Until some are chosen, the first weapons under Attacks count: ${first.join(", ")}.`
      : undefined;
  return (
    <div className="sheet-masteries" data-sheet-masteries>
      <WeaponPicks pick={many ? { ...pick, feature: `${pick.feature}, as ${/^[AEIOU]/.test(cls.name) ? "an" : "a"} ${cls.name}` } : pick} mine={mine} weapons={weapons} swap={swap} hint={hint} disabled={rising} onChange={(ids) => {
          const next = withMasteries({ character, attacks }, ids, weapons, others);
          onChange({ ...next, character: withPart(whole, next.character) });
        }} />
    </div>
  );
}
