// The spells a world has beside the ones the rule book prints (docs/rulebook.md R200).
//
// Like a subclass (rulebook-subclass.ts) and a background (rulebook-background.ts) a spell is data and nothing else,
// brought in from a file and read here, piece by piece, into exactly the shape below. `does` is made of the pieces the
// book's own spells are played with: a roll, an area, what it leaves on somebody. A piece the app does not know is
// refused, and nothing in a file is ever run. The app ships none.

import type { Ability } from "./rulebook.ts";
import { CONDITION_KEYS, DAMAGE_TYPES, type DamageType } from "./rulebook-full.ts";
import { CREATURE_KINDS, type CreatureKind } from "./rulebook-kind.ts";
import { GIVEN_IDS, UNTILS } from "./rulebook-lasting.ts";
import type { Leaves } from "./rulebook-leaves.ts";
import type { OnHit } from "./rulebook-on-hit.ts";
import { ABILITIES } from "./rulebook-play.ts";
import type { SpellLeaves } from "./rulebook-spell-leaves.ts";
import type { SpellEffect } from "./rulebook-spells.ts";
import { Bad, bad, idAt, known, listAt, maybe, objectAt, oneOf, several, whole, words, type Raw } from "./rulebook-subclass.ts";
import type { SpellArea } from "./rulebook-zone.ts";

/** What a file says it is, and the version of the shape. A later version is refused by name. */
export const SPELL_FILE = "cerberus-spell";
export const SPELL_FORMAT = 1;
export const SPELLS_MOST = 200;
/** The most a file may weigh, in letters. */
export const SPELL_FILE_MOST = 60_000;

const SCHOOLS = ["Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation"] as const;
const CLASSES = ["Bard", "Cleric", "Druid", "Paladin", "Ranger", "Sorcerer", "Warlock", "Wizard"] as const;
const SIDES = [4, 6, 8, 10, 12, 20] as const;

/** Dice, and how many more of them each spell slot level above the spell's own brings. */
export interface GrownDice {
  count: number;
  sides: number;
  more?: number;
}

export interface OwnEffect extends Omit<SpellEffect, "when" | "sure"> {
  /** The dice are of this size instead for a target that is missing any of its Hit Points. */
  hurtSides?: number;
  /** Damage of the type written here is of the type chosen with the casting. */
  chosen?: DamageType;
}

/** One form a summoned spirit can take. */
export interface CalledForm {
  name: string;
  /** More Armor Class, Hit Points and feet than the spirit has in its other forms. */
  ac?: number;
  hp?: number;
  speed?: number;
  resist?: DamageType[];
  immune?: DamageType[];
  proof?: string[];
  attacks: { name: string; reach: "melee" | "ranged"; span: string; dice: { count: number; sides: number }; plus: number; kind: DamageType; rider?: string }[];
  /** What else it does, in words: for whoever plays it. */
  yours?: string;
}
/** A spirit the spell calls: its numbers go by the spell slot. */
export interface Called {
  name: string;
  kind: CreatureKind;
  size: "small" | "medium" | "large";
  scores: Record<Ability, number>;
  /** Added to the spell slot's level. */
  ac: number;
  /** At the spell's own level, and more for each level above it. */
  hp: number;
  hpMore: number;
  speed: number;
  /** What it is called by: "form", "mood". */
  what: string;
  forms: CalledForm[];
}

export interface OwnDoes {
  /** What it rolls as it is cast. */
  effect?: OwnEffect;
  /** The most creatures one casting is for, and whether each slot level brings one more. */
  most?: number;
  more?: true;
  /**
   * It is cast as a blow lands. `orMiss`: or as it misses. `instead`: its damage takes the place of the blow's own.
   * `burst`: its saving throw is for everybody within this many feet of whoever was struck, too. `atMost`: it asks
   * its saving throw only of somebody with this many Hit Points or fewer after the blow.
   */
  onHit?: OnHit & { orMiss?: true; instead?: true; burst?: number; atMost?: number };
  area?: SpellArea;
  leaves?: SpellLeaves;
  /** What it leaves from a spell slot of this level up, in place of `leaves`. */
  bySlot?: { from: number; leaves: readonly Leaves[] }[];
  /** What is chosen with the casting. Where `kinds` of what it leaves says "chosen", it is that damage type. */
  choice?: { what: string; options: string[] };
  /** Feet a failed saving throw drives somebody away, and feet a hit draws them near. */
  pushes?: number;
  pulls?: number;
  /** Nobody larger than Large is drawn. */
  pullsLarge?: true;
  /** Its area is Heavily Obscured; `dark`: by magical Darkness. */
  hides?: "fog" | "dark";
  /** What its area is called in a sentence: "the arrows". */
  areaName?: string;
  /** It is cast at somebody its caster has to see. */
  sees?: true;
  kinds?: { only?: CreatureKind[]; never?: CreatureKind[] };
  /** Whoever succeeds on its saving throw without a roll: any kind but these, and somebody its caster's side is fighting. */
  safe?: { but?: CreatureKind[]; foes?: true };
  /** Done again on a later turn while it lasts: what that takes, and what it does. `same`: only to whom it was cast at. */
  again?: { costs: "bonus" | "magic" | "free"; effect?: OwnEffect; same?: true; attacks?: number };
  /** Attacks the casting itself gives the turn. */
  attacks?: number;
  /** Temporary Hit Points: the caster's, or shared evenly among whoever it is cast on. */
  temp?: { amount: number; more?: number; shared?: true };
  /** Hit Point Dice of the caster's own that are spent to regain Hit Points. */
  dice?: { count: number; more?: number };
  /** Its caster is somewhere else after it, up to so many feet away. */
  jumps?: number;
  calls?: Called;
  /** What the form says the app keeps of it, in place of words of the app's own. */
  keeps?: string;
}

export interface OwnSpell {
  id: string;
  name: string;
  level: number;
  school: string;
  classes: string[];
  castingTime: string;
  ritual: boolean;
  range: string;
  components: { verbal: boolean; somatic: boolean; material: string };
  duration: string;
  concentration: boolean;
  about: string;
  /** What a higher spell slot, or a higher level for a cantrip, brings. */
  higher: string;
  does?: OwnDoes;
  /** What of it the app leaves to whoever plays. */
  yours: string;
}

// ---- reading -----------------------------------------------------------------------------------------

const yes = (raw: unknown, where: string): true => (raw === true ? true : bad(where, "only true goes here."));
const num = (low: number, high: number) => (raw: unknown, where: string): number => whole(raw, where, low, high);
const text = (most: number) => (raw: unknown, where: string): string => words(raw, where, most);
const among = <T extends string>(list: readonly T[]) => (raw: unknown, where: string): T => oneOf(raw, list, where);
const some = <T extends string>(list: readonly T[]) => (raw: unknown, where: string): T[] => several(raw, list, where);
type Fields = Record<string, (raw: unknown, where: string) => unknown>;
/** An object of these fields: the first ones have to be there, the rest may be. */
function shape<T extends object>(must: Fields, may: Fields = {}): (raw: unknown, where: string) => T {
  return (raw, where) => {
    const r = known(objectAt(raw, where), where, [...Object.keys(must), ...Object.keys(may)]);
    const out: Raw = {};
    for (const [k, read] of Object.entries(must)) out[k] = r[k] === undefined ? bad(where, `"${k}" is missing.`) : read(r[k], `${where}, ${k}`);
    return { ...out, ...maybe<Raw>(r, where, may) } as T;
  };
}
const kind = among(DAMAGE_TYPES);
const sides = (raw: unknown, where: string): number => (SIDES.some((s) => s === raw) ? (raw as number) : bad(where, "a die has 4, 6, 8, 10, 12 or 20 sides."));
const count = num(1, 20);
const ability = among(ABILITIES);

const spellDice = shape<OwnEffect["damage"][number]>({ count: num(0, 20), sides, kind }, { plus: num(0, 50), mod: yes });
const effectAt = (raw: unknown, where: string): OwnEffect => {
  const r = shape<Partial<OwnEffect> & { cantrip?: GrownDice }>(
    {},
    {
      attack: among(["melee", "ranged"] as const),
      save: ability,
      half: yes,
      damage: (x, w) => listAt(x, w, 3, spellDice).map((d) => ({ ...d, plus: d.plus ?? 0, mod: d.mod === true })),
      heal: shape({ count: num(0, 20), sides }, { plus: num(0, 50), mod: yes }),
      perSlot: shape({ count, sides }, { all: yes }),
      cantrip: shape({ count, sides }),
      hurtSides: sides,
      chosen: kind,
    },
  )(raw, where);
  if (r.attack && r.save) bad(where, "a spell asks an attack roll or a saving throw, and not both at once.");
  if (!r.attack && !r.save && !(r.damage ?? []).length && !r.heal) bad(where, "it rolls nothing.");
  const heal = r.heal ? { ...r.heal, plus: r.heal.plus ?? 0, mod: r.heal.mod === true, kind: "" } : null;
  return {
    attack: r.attack ?? null,
    save: r.save ?? null,
    half: r.half === true,
    damage: r.damage ?? [],
    heal: heal as OwnEffect["heal"],
    perSlot: r.perSlot ? { count: r.perSlot.count, sides: r.perSlot.sides, plus: 0, kind: "", all: r.perSlot.all === true } : null,
    cantrip: r.cantrip ?? null,
    ...(r.hurtSides ? { hurtSides: r.hurtSides } : {}),
    ...(r.chosen ? { chosen: r.chosen } : {}),
  };
};

const grown = { count, sides, kind };
const hurtsAt = shape<NonNullable<NonNullable<Leaves["enters"]>["hurts"]>>(grown, { more: num(1, 5), half: yes, and: kind });
const conditionAt = among([...CONDITION_KEYS, "any"]);
const leafAt = (raw: unknown, where: string): Leaves =>
  shape<Leaves>(
    { what: among(GIVEN_IDS), until: among(UNTILS) },
    {
      amount: (x, w) => (x === "half" || x === "all" ? x : whole(x, w, -200, 200)),
      amountMore: num(1, 20),
      dice: shape({ count, sides }),
      again: (x, w) => (x === true ? true : ability(x, w)),
      hurt: yes,
      allies: yes,
      bound: yes,
      shows: yes,
      fades: among(["any", "others"] as const),
      loose: yes,
      minutes: num(1, 1440),
      word: text(40),
      kinds: (x, w) => listAt(x, w, DAMAGE_TYPES.length, among([...DAMAGE_TYPES, "chosen"])),
      against: conditionAt,
      ability,
      breaks: yes,
      near: num(5, 300),
      rides: yes,
      with: among(GIVEN_IDS),
      starts: shape(grown, { more: num(1, 5), save: ability }),
      enters: (x, w) => {
        const e = shape<Omit<NonNullable<Leaves["enters"]>, "leaves"> & { leaves?: Leaves[] }>(
          {},
          { ability, leaves: (y, v) => listAt(y, v, 6, leafAt), when: among(["end"] as const), hurts: hurtsAt, once: yes, begins: yes, drops: yes, pushes: num(5, 60), times: num(1, 20), timesMore: num(1, 5) },
        )(x, w);
        if (!e.ability && (!e.hurts || (e.leaves ?? []).length > 0)) bad(w, "with no saving throw an area only deals damage.");
        return { ...e, ability: e.ability ?? "", leaves: e.leaves ?? [] };
      },
      out: num(1, 200),
      outMore: num(5, 40),
      flat: yes,
      around: yes,
      foes: yes,
    },
  )(raw, where);
const leavesList = (raw: unknown, where: string): Leaves[] => listAt(raw, where, 12, leafAt);

const callsAt = shape<Called>(
  {
    name: text(40),
    kind: among(CREATURE_KINDS),
    size: among(["small", "medium", "large"] as const),
    scores: shape(Object.fromEntries(ABILITIES.map((a) => [a, num(1, 30)]))),
    ac: num(5, 20),
    hp: num(1, 300),
    hpMore: num(0, 50),
    speed: num(0, 200),
    what: text(20),
    forms: (x, w) =>
      listAt(
        x,
        w,
        8,
        shape<CalledForm>(
          { name: text(40), attacks: (y, v) => listAt(y, v, 3, shape({ name: text(40), reach: among(["melee", "ranged"] as const), span: text(40), dice: shape({ count, sides }), plus: num(0, 20), kind }, { rider: text(300) })) },
          { ac: num(1, 5), hp: num(-100, 100), speed: num(-30, 100), resist: some(DAMAGE_TYPES), immune: some(DAMAGE_TYPES), proof: some(CONDITION_KEYS), yours: text(600) },
        ),
      ),
  },
);

const doesAt = (raw: unknown, where: string): OwnDoes => {
  const d = shape<OwnDoes>(
    {},
    {
      effect: effectAt,
      most: num(1, 12),
      more: yes,
      onHit: shape(
        { with: among(["melee", "weapon", "ranged"] as const) },
        { dice: shape({ count, sides, kind }), orMiss: yes, instead: yes, burst: num(5, 30), atMost: num(1, 200), flat: yes },
      ),
      area: shape(
        { shape: among(["sphere", "cylinder", "square", "cone", "line", "cube", "emanation"] as const), feet: num(5, 120) },
        { wide: num(5, 30), self: yes, choose: yes, grows: shape({ by: num(5, 40), above: num(1, 9) }), stays: among(["rough", "plain"] as const) },
      ),
      leaves: (x, w) => {
        const l = shape<SpellLeaves>(
          { on: among(["fail", "hit", "target", "self"] as const), leaves: leavesList },
          { named: yes, fought: yes, says: text(700), saved: leavesList, endsSaved: yes, area: yes, stands: leavesList, steers: yes },
        )(x, w);
        return l;
      },
      bySlot: (x, w) => listAt(x, w, 4, shape({ from: num(2, 9), leaves: leavesList })),
      choice: shape({ what: text(40), options: (x, w) => listAt(x, w, 13, text(40)) }),
      pushes: num(5, 60),
      pulls: num(5, 60),
      pullsLarge: yes,
      hides: among(["fog", "dark"] as const),
      areaName: text(40),
      sees: yes,
      kinds: shape({}, { only: some(CREATURE_KINDS), never: some(CREATURE_KINDS) }),
      safe: shape({}, { but: some(CREATURE_KINDS), foes: yes }),
      again: shape({ costs: among(["bonus", "magic", "free"] as const) }, { effect: effectAt, same: yes, attacks: num(1, 4) }),
      attacks: num(1, 4),
      temp: shape({ amount: num(1, 200) }, { more: num(1, 20), shared: yes }),
      dice: shape({ count: num(1, 10) }, { more: num(1, 5) }),
      jumps: num(5, 500),
      calls: callsAt,
      keeps: text(900),
    },
  )(raw, where);
  if (d.onHit && d.effect?.attack) bad(where, "a spell that goes with a hit rolls no attack of its own.");
  if (d.effect?.chosen && !d.choice?.options.every((o) => (DAMAGE_TYPES as readonly string[]).includes(o))) bad(where, "a damage type that is chosen is one of the options.");
  if (d.leaves?.on === "hit" && !d.effect?.attack) bad(where, "what a hit leaves needs an attack roll.");
  if (d.leaves?.on === "fail" && !d.effect?.save) bad(where, "what a failed saving throw leaves needs a saving throw.");
  if (d.leaves?.area && !d.area) bad(where, "an area that stays has a size.");
  return d;
};

/** Reads one spell. Says in plain words what is wrong with it, and where. */
export function readOwnSpell(raw: unknown): { spell?: OwnSpell; error?: string } {
  try {
    const r = objectAt(raw, "The spell");
    const name = words(r.name, "The spell's name", 60);
    known(r, name, ["id", "name", "level", "school", "classes", "castingTime", "ritual", "range", "components", "duration", "concentration", "about", "higher", "does", "yours"]);
    const c = known(objectAt(r.components, name), name, ["verbal", "somatic", "material"]);
    return {
      spell: {
        id: idAt(r.id, name),
        name,
        level: whole(r.level, name, 0, 9),
        school: oneOf(r.school, SCHOOLS, name),
        classes: several(r.classes, CLASSES, name),
        castingTime: words(r.castingTime, name, 200),
        ritual: r.ritual === true,
        range: words(r.range, name, 60),
        components: { verbal: c.verbal === true, somatic: c.somatic === true, material: words(c.material ?? "", name, 200, true) },
        duration: words(r.duration, name, 80),
        concentration: r.concentration === true,
        about: words(r.about, name, 2500),
        higher: words(r.higher ?? "", name, 600, true),
        ...(r.does === undefined ? {} : { does: doesAt(r.does, `${name}, what it does`) }),
        yours: words(r.yours ?? "", name, 900, true),
      },
    };
  } catch (e) {
    if (e instanceof Bad) return { error: e.message };
    throw e;
  }
}

/** Reads the text of a file. */
export function readOwnSpellFile(file: string): { spell?: OwnSpell; error?: string } {
  if (file.length > SPELL_FILE_MOST) return { error: "That file is too large to be a spell." };
  let raw: unknown;
  try {
    raw = JSON.parse(file.replace(/^\uFEFF/, ""));
  } catch {
    return { error: 'That file could not be read. A spell file is made by Cerberus, with "Save as a file".' };
  }
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Raw) : {};
  if (r.kind !== SPELL_FILE) return { error: "That file is not a Cerberus spell." };
  if (typeof r.format !== "number" || r.format < 1) return { error: "That file does not say which form it has." };
  if (r.format > SPELL_FORMAT) return { error: "That file was made by a newer Cerberus. Update this one, then bring it in again." };
  return readOwnSpell(r.spell);
}

/** As it is written into a file: read again it is the same spell. */
export function ownSpellFile(spell: OwnSpell): string {
  // What reading fills in where a file left it out goes out again as it was: `null` and `false` are not written.
  const bare = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(bare) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).flatMap(([k, v]) => (v === null || v === false || v === "" || (k === "plus" && v === 0) || (k === "leaves" && Array.isArray(v) && v.length === 0 && "ability" in x) ? [] : [[k, bare(v)]]))) : x;
  return `${JSON.stringify({ kind: SPELL_FILE, format: SPELL_FORMAT, spell: bare(spell) }, null, 2)}\n`;
}
export const ownSpellFileName = (spell: Pick<OwnSpell, "id">): string => `${spell.id}.cerberus-spell.json`;
