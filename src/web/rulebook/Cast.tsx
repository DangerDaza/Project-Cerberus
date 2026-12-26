// Playing by the rule book, the Full way: spells. The panel on the play
// screen that casts one, the line a casting leaves in the story, and the
// spellcasting part of a person's sheet. The app spends the slot and does the
// rolling; this only asks for it and says what will be rolled beforehand.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { damageNumbers } from "../../shared/rulebook-attack.ts";
import { eventNumbers } from "../../shared/rulebook-full.ts";
import { ABILITIES, ABILITY_NAME, signed, type RulebookPlay } from "../../shared/rulebook-play.ts";
import type { Ability, SpellEntry } from "../../shared/rulebook.ts";
import {
  CASTER_LEVEL_MAX,
  PER_DAY_MOST,
  SLOTS_MOST,
  SLOT_LEVELS,
  SPELLS_MOST,
  castCost,
  effectDice,
  effectWords,
  heldNumbers,
  type CastRequest,
  type Casting,
  type SheetSpell,
  type SpellView,
} from "../../shared/rulebook-spells.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { api } from "../api.ts";
import { Button, Field } from "../ui.tsx";

// ---- the Cast panel under the line you write on --------------------------------------

const levelName = (level: number): string => (level === 0 ? "Cantrips" : `Level ${level}`);

function payWords(s: SpellView): string {
  if (s.how === "cantrip") return "A cantrip: it costs no spell slot.";
  if (s.how === "will") return "Cast at will: it costs no spell slot.";
  if (s.how === "day") return s.left > 0 ? `Cast by the day: ${s.left} left today. It costs no spell slot.` : "Cast by the day, and none are left today.";
  return "";
}

export function CastForm({ book, onCast, onClose }: { book: RulebookPlay; onCast: (input: CastRequest) => Promise<boolean>; onClose: () => void }) {
  const casters = (book.casting ?? []).filter((c) => (book.standing ?? []).find((s) => s.personId === c.personId)?.standing.state === "up");
  const fight = book.fight ?? null;
  const [casterId, setCasterId] = useState((casters.find((c) => c.personId === fight?.turn) ?? casters[0])?.personId ?? 0);
  const caster = casters.find((c) => c.personId === casterId) ?? casters[0];
  const [picked, setPicked] = useState("");
  const spell = caster?.spells.find((s) => s.name === picked) ?? caster?.spells[0];
  const [slot, setSlot] = useState(0);
  const [targets, setTargets] = useState<number[]>([]);
  const [ritual, setRitual] = useState(false);
  // A spell a feature lets them cast without a spell slot is cast that way first, unless they would rather spend one.
  const [withSlot, setWithSlot] = useState(false);
  const [plain, setPlain] = useState(false);
  const [again, setAgain] = useState(false);
  const [over, setOver] = useState(false);
  const [edge, setEdge] = useState<"none" | "advantage" | "disadvantage">("none");
  const [working, setWorking] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!caster) {
    return (
      <form ref={ref} className="popover form cast-form" aria-label="Cast" onSubmit={(e) => e.preventDefault()}>
        <p className="muted">Nobody here who is on their feet has spellcasting on their sheet. A class that casts spells brings it: a sheet opens from the person's own page, under People.</p>
        <div className="row">
          <Button onClick={onClose}>Close</Button>
        </div>
      </form>
    );
  }

  const people = (book.standing ?? []).filter((s) => s.standing.state !== "dead");
  const freeLeft = spell && spell.how === "slot" ? (spell.free ?? 0) : 0;
  const free = freeLeft > 0 && !withSlot && !again && !(ritual && spell?.ritual);
  const bySlot = !!spell && spell.how === "slot" && !(ritual && spell.ritual) && !again && !free;
  const open = caster.slots.filter((s) => s.left > 0 && spell && s.level >= spell.level);
  const levels = [...new Set(open.map((s) => s.level))].sort((a, b) => a - b);
  const slotLevel = bySlot ? (levels.includes(slot) ? slot : (levels[0] ?? 0)) : spell ? spell.asLevel || spell.level : 0;
  // A saving throw the spell asks for later is not made at the casting: it waits for "It is already cast".
  const later = !!spell?.effect && spell.effect.when !== "cast" && !again;
  const effect = spell && !plain && !later ? spell.effect : null;
  const dice = effect && spell ? effectDice(effect, { above: spell.level > 0 ? Math.max(0, slotLevel - spell.level) : 0, casterLevel: caster.level, modifier: caster.modifier }) : { damage: [], heal: null };
  const will = effectWords(effect, dice, { dc: caster.dc, bonus: caster.bonus });
  const aimed = targets.filter((t) => people.some((p) => p.personId === t) && !(effect?.attack && t === caster.personId));
  const spent = bySlot && levels.length === 0;
  const noneLeft = !!spell && spell.how === "day" && spell.left <= 0 && !again;
  const ready = !!spell && !spent && !noneLeft && (!effect || aimed.length > 0);
  // An Evoker's Overchannel, from Wizard level 14: for a spell that deals damage, cast with a spell slot of level 1 to 5.
  const mayOver = caster.overchannel !== undefined && bySlot && slotLevel >= 1 && slotLevel <= 5 && dice.damage.length > 0;
  const overNow = mayOver && over;

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (!spell || !ready || !caster) return;
    setWorking(true);
    void onCast({
      personId: caster.personId,
      spell: spell.name,
      slot: bySlot ? slotLevel : 0,
      targets: aimed,
      ritual: ritual && spell.ritual && spell.how === "slot" && !again,
      free,
      plain,
      again: again && !plain,
      advantage: edge === "advantage",
      disadvantage: edge === "disadvantage",
      ...(overNow ? { overchannel: true } : {}),
    }).then((ok) => {
      setWorking(false);
      if (ok) {
        setAgain(false);
        setOver(false);
      }
    });
  }

  const byLevel = [...new Set(caster.spells.map((s) => s.level))];
  return (
    <form ref={ref} className="popover form cast-form" aria-label="Cast" onSubmit={submit}>
      <div className="form-two">
        <Field label="Who casts">
          <select
            value={caster.personId}
            onChange={(e) => {
              setCasterId(Number(e.target.value));
              setPicked("");
            }}
          >
            {casters.map((c) => (
              <option key={c.personId} value={c.personId}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Which spell">
          <select value={spell?.name ?? ""} onChange={(e) => setPicked(e.target.value)}>
            {byLevel.map((level) => (
              <optgroup key={level} label={levelName(level)}>
                {caster.spells
                  .filter((s) => s.level === level)
                  .map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </Field>
      </div>
      <p className="fine cast-slots" data-cast-slots>
        Spell save DC {caster.dc}, {signed(caster.bonus)} to hit with a spell.{" "}
        {caster.slots.length > 0 ? `Spell slots left: ${caster.slots.map((s) => `${s.left} of ${s.of} at level ${s.level}${s.pact ? " (Pact Magic)" : ""}`).join(", ")}.` : "No spell slots."}
        {caster.holding && <span data-cast-holding> Concentrating on {caster.holding}.</span>}
      </p>
      {!spell ? (
        <p className="muted">{caster.name} has no spells on their sheet yet. They are chosen on their sheet, which opens from their own page under People.</p>
      ) : (
        <>
          <p className="fine" data-cast-meta>
            {spell.meta} <a href={`#/rulebook/${spell.section.split("/").map(encodeURIComponent).join("/")}`}>Read it in the rule book</a>
          </p>
          <div className="form-two">
            {bySlot ? (
              <Field label="Spell slot" hint={spent ? `No spell slot of level ${spell.level} or higher is left.` : undefined}>
                <select value={slotLevel} onChange={(e) => setSlot(Number(e.target.value))} disabled={spent}>
                  {spent && <option value={0}>None left</option>}
                  {levels.map((level) => (
                    <option key={level} value={level}>
                      Level {level}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <p className="fine cast-pay" data-cast-pay>
                {again
                  ? "Cast before: nothing more is spent."
                  : ritual && spell.ritual
                    ? "Cast as a Ritual: it takes 10 minutes longer and costs no spell slot."
                    : free
                      ? `Cast without a spell slot: ${freeLeft === 1 ? "once more" : `${freeLeft} more times`} before a Long Rest.`
                      : payWords(spell)}
              </p>
            )}
            {effect && (
              <Field label="How the moment leans" hint={effect.attack ? "For the spell attack." : "For the saving throws."}>
                <select value={edge} onChange={(e) => setEdge(e.target.value as typeof edge)}>
                  <option value="none">Neither way</option>
                  <option value="advantage">Advantage</option>
                  <option value="disadvantage">Disadvantage</option>
                </select>
              </Field>
            )}
          </div>
          <div className="cast-targets" role="group" aria-label="Cast at">
            <span className="field-label">Cast at</span>
            <div className="row hp-ticks">
              {people.map((p) => (
                <label className="check" key={p.personId}>
                  <input
                    type="checkbox"
                    checked={targets.includes(p.personId)}
                    disabled={!!effect?.attack && p.personId === caster.personId}
                    onChange={(e) => setTargets(e.target.checked ? [...targets, p.personId] : targets.filter((t) => t !== p.personId))}
                  />
                  <span>{p.name}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="row hp-ticks">
            {spell.ritual && spell.how === "slot" && (
              <label className="check">
                <input type="checkbox" checked={ritual} onChange={(e) => setRitual(e.target.checked)} disabled={again} />
                <span>As a Ritual</span>
              </label>
            )}
            {freeLeft > 0 && (
              <label className="check">
                <input type="checkbox" checked={withSlot} onChange={(e) => setWithSlot(e.target.checked)} disabled={again} data-cast-with-slot />
                <span>Spend a spell slot instead</span>
              </label>
            )}
            {spell.effect && (
              <label className="check">
                <input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
                <span>Only cast it: roll nothing</span>
              </label>
            )}
            {spell.effect && (
              <label className="check">
                <input type="checkbox" checked={again && !plain} onChange={(e) => setAgain(e.target.checked)} disabled={plain} />
                <span>It is already cast: only roll it again</span>
              </label>
            )}
            {mayOver && (
              <label className="check">
                <input type="checkbox" checked={over} onChange={(e) => setOver(e.target.checked)} data-cast-overchannel />
                <span>
                  Overchannel
                  <span className="field-hint">
                    Every damage die counts as its highest number.{" "}
                    {(caster.overchannel ?? 0) === 0
                      ? "The first time since a Long Rest costs them nothing."
                      : `Used ${caster.overchannel === 1 ? "once" : `${caster.overchannel} times`} since a Long Rest: it costs them ${(caster.overchannel ?? 0) + 1}d12 Necrotic damage for each level of the slot.`}
                  </span>
                </span>
              </label>
            )}
          </div>
          <p className="check-plan" data-cast-plan>
            {will ? <b>{will} </b> : <b>The app casts it and rolls nothing. </b>}
            <span className="fine">
              {will
                ? "Anything else the spell does is in its own words, which the narrator is given."
                : later && !plain
                  ? `Its saving throw comes ${spell.effect?.when === "end" ? "when the spell ends" : "later, in the moment the spell names"}: tick "It is already cast" then. What the spell does is in its own words, which the narrator is given.`
                  : "What the spell does is in its own words, which the narrator is given. Deal any damage from Hit Points."}{" "}
            </span>
            {spell.concentration && !again && !(spell.freeFrom > 0 && slotLevel >= spell.freeFrom) && (
              <span className="fine">
                It needs Concentration{caster.holding && caster.holding !== spell.name ? `, so ${caster.holding} ends` : ""}.{" "}
              </span>
            )}
          </p>
        </>
      )}
      <div className="row">
        <Button look="primary" type="submit" disabled={working || !ready}>
          {again && !plain ? "Roll it again" : "Cast it"}
        </Button>
        {caster.holding && (
          <Button
            disabled={working}
            onClick={() => {
              setWorking(true);
              void onCast({ personId: caster.personId, spell: "", stop: true }).then(() => setWorking(false));
            }}
          >
            Stop concentrating
          </Button>
        )}
        <Button onClick={onClose}>Close</Button>
      </div>
    </form>
  );
}

// ---- in the story --------------------------------------------------------------------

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

/** The line a casting left in the story: the words the narrator read, and the numbers for the player. */
export function CastLine({ roll, text }: { roll: DiceRoll; text: string }) {
  const c = roll.cast;
  if (!c) {
    return (
      <>
        {text}
        <HeldNote roll={roll} />
      </>
    );
  }
  const numbers: string[] = [castCost(c)];
  if (c.rolled.length > 0) numbers.push(`${c.results.some((r) => r.book?.type === "heal") ? "Healing" : "Damage, rolled once"}: ${damageNumbers(c.rolled)}.`);
  for (const r of c.results) {
    if (r.attack?.hit && r.damage.length > 0) numbers.push(`Damage to ${r.target}: ${damageNumbers(r.damage)}.`);
    if (r.book && r.stood) numbers.push(`${eventNumbers(r.book, r.stood)}.`);
    if (r.held && r.held.dice.length > 0) numbers.push(heldNumbers(r.held));
  }
  // What the casting did to the caster themselves: a Life Cleric's Blessed Healer, the price of an Evoker's Overchannel.
  if (roll.book && roll.stood) numbers.push(`${eventNumbers(roll.book, roll.stood)}.`);
  if (roll.held && roll.held.dice.length > 0) numbers.push(heldNumbers(roll.held));
  const because = [
    ...c.results.flatMap((r) => [...(r.attack?.because ?? []), ...(r.save?.because ?? []), ...(r.more ? [r.more] : [])].map((line) => `${r.target}: ${line}`)),
    ...(c.own ?? []),
    ...(roll.book?.type === "damage" ? roll.book.because : []),
  ];
  return (
    <>
      {text}
      <span className="fine book-numbers"> {numbers.join(" ")}</span>
      {because.length > 0 && <span className="fine book-because"> {because.join(" ")}</span>}
    </>
  );
}

// ---- the spellcasting on a sheet -----------------------------------------------------

const PER_NAME = (per: number): string => (per === 0 ? "With a spell slot" : per === -1 ? "At will" : `${per} a day`);

/**
 * The spellcasting part of a sheet: the ability they cast with, their spell
 * slots, and their spells. `null` is a sheet of someone who casts nothing.
 */
export function SheetCasting({ casting, onChange }: { casting: Casting | null; onChange: (next: Casting | null) => void }) {
  const [all, setAll] = useState<SpellEntry[] | null>(null);
  const [name, setName] = useState("");
  const [per, setPer] = useState(0);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!casting || all) return;
    let gone = false;
    api
      .rulebookEntries("spell")
      .then((list) => {
        if (!gone) setAll(list as SpellEntry[]);
      })
      .catch(() => {
        if (!gone) setAll([]);
      });
    return () => {
      gone = true;
    };
  }, [casting, all]);

  if (!casting) {
    return (
      <div className="sheet-casting" role="group" aria-label="Spellcasting" data-sheet-casting>
        <span className="field-label">Spellcasting</span>
        <span className="field-hint">They cast no spells.</span>
        <div className="row">
          <Button small onClick={() => onChange({ ability: "int", level: 1, slots: Array.from({ length: SLOT_LEVELS }, () => 0), pact: null, dc: null, attack: null, spells: [] })}>
            They cast spells
          </Button>
        </div>
      </div>
    );
  }

  const set = (part: Partial<Casting>): void => onChange({ ...casting, ...part });
  const levelOf = (spellName: string): number | undefined => all?.find((e) => e.name.toLowerCase() === spellName.toLowerCase())?.level;
  const key = (text: string): string => text.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'");
  function add(): void {
    const wanted = key(name);
    if (wanted === "") return;
    const entry = all?.find((e) => key(e.name) === wanted);
    if (!entry) return setProblem(`"${name.trim()}" is not a spell of the rule book.`);
    if (casting!.spells.some((s) => key(s.name) === wanted)) return setProblem(`${entry.name} is on the sheet already.`);
    if (casting!.spells.length >= SPELLS_MOST) return setProblem(`A sheet holds at most ${SPELLS_MOST} spells.`);
    const spell: SheetSpell = { name: entry.name, per: entry.level === 0 ? 0 : per, asLevel: 0 };
    set({ spells: [...casting!.spells, spell] });
    setName("");
    setProblem("");
  }
  const sorted = [...casting.spells].sort((a, b) => (levelOf(a.name) ?? 0) - (levelOf(b.name) ?? 0) || a.name.localeCompare(b.name));

  return (
    <div className="sheet-casting" role="group" aria-label="Spellcasting" data-sheet-casting>
      <span className="field-label">Spellcasting</span>
      <span className="field-hint">
        The spell save DC is 8 plus the modifier of this ability plus the Proficiency Bonus, and a spell attack adds the same two. Spell slots come back with a Long Rest.
      </span>
      <div className="form-two">
        <Field label="Spellcasting ability">
          <select value={casting.ability} onChange={(e) => set({ ability: e.target.value as Ability })}>
            {ABILITIES.map((a) => (
              <option key={a} value={a}>
                {ABILITY_NAME[a]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Level as a caster" hint="A cantrip's damage grows at levels 5, 11 and 17.">
          <input type="number" value={casting.level} min={1} max={CASTER_LEVEL_MAX} step={1} onChange={(e) => set({ level: Math.min(CASTER_LEVEL_MAX, Math.max(1, Math.round(Number(e.target.value)) || 1)) })} />
        </Field>
      </div>
      <div className="sheet-slots" role="group" aria-label="Spell slots">
        <span className="field-label">Spell slots, by level</span>
        <div className="row">
          {casting.slots.map((n, i) => (
            <label key={i} className="sheet-slot">
              <span className="fine">{i + 1}</span>
              <input
                type="number"
                aria-label={`Level ${i + 1} spell slots`}
                value={n}
                min={0}
                max={SLOTS_MOST}
                step={1}
                onChange={(e) => set({ slots: casting.slots.map((x, at) => (at === i ? Math.min(SLOTS_MOST, Math.max(0, Math.round(Number(e.target.value)) || 0)) : x)) })}
              />
            </label>
          ))}
        </div>
      </div>
      <div className="form-two">
        <Field label="Pact Magic slots" hint="A Warlock's: all of one level, back with a Short Rest. 0 for none.">
          <input
            type="number"
            value={casting.pact?.count ?? 0}
            min={0}
            max={SLOTS_MOST}
            step={1}
            onChange={(e) => {
              const count = Math.min(SLOTS_MOST, Math.max(0, Math.round(Number(e.target.value)) || 0));
              set({ pact: count > 0 ? { count, level: casting.pact?.level ?? 1 } : null });
            }}
          />
        </Field>
        <Field label="Their level">
          <input
            type="number"
            value={casting.pact?.level ?? 1}
            min={1}
            max={SLOT_LEVELS}
            step={1}
            disabled={!casting.pact}
            onChange={(e) => casting.pact && set({ pact: { count: casting.pact.count, level: Math.min(SLOT_LEVELS, Math.max(1, Math.round(Number(e.target.value)) || 1)) } })}
          />
        </Field>
      </div>
      {(casting.dc !== null || casting.attack !== null) && (
        <p className="fine" data-casting-printed>
          Taken from a stat block as printed:{casting.dc !== null ? ` spell save DC ${casting.dc}` : ""}
          {casting.dc !== null && casting.attack !== null ? "," : ""}
          {casting.attack !== null ? ` ${signed(casting.attack)} to hit with a spell` : ""}. These stand in place of the sums.{" "}
          <Button small look="quiet" onClick={() => set({ dc: null, attack: null })}>
            Work them out instead
          </Button>
        </p>
      )}
      <ul className="sheet-spells" aria-label="Spells">
        {sorted.map((s) => (
          <li key={s.name} className="sheet-spell" data-spell={s.name}>
            <span>
              <b>{s.name}</b>{" "}
              <span className="fine">
                {levelOf(s.name) === 0 ? "Cantrip" : levelOf(s.name) !== undefined ? `Level ${levelOf(s.name)}` : ""}
                {levelOf(s.name) !== 0 ? `. ${PER_NAME(s.per)}${s.asLevel ? `, as a level ${s.asLevel} spell` : ""}${s.free ? `, and ${s.free === 1 ? "once" : `${s.free} times`} before a Long Rest without one` : ""}` : ""}.
              </span>
            </span>
            <Button small look="quiet" aria-label={`Take ${s.name} off the sheet`} onClick={() => set({ spells: casting.spells.filter((x) => x.name !== s.name) })}>
              Take off
            </Button>
          </li>
        ))}
        {sorted.length === 0 && <li className="muted">No spells yet.</li>}
      </ul>
      <div className="form-two">
        <Field label="Add a spell" hint={problem || "One of the rule book's 339, by its name."}>
          <input
            list="sheet-spell-names"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setProblem("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder="Fireball"
          />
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
      <datalist id="sheet-spell-names">
        {(all ?? []).map((e) => (
          <option key={e.id} value={e.name} />
        ))}
      </datalist>
      <div className="row">
        <Button small onClick={add} disabled={name.trim() === ""}>
          Add the spell
        </Button>
        <Button small look="quiet" onClick={() => onChange(null)}>
          They cast no spells
        </Button>
      </div>
    </div>
  );
}
