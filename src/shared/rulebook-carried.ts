// What somebody carries and can use with a button, in a fight or out of one (docs/rulebook.md R220): the rule book's
// potions of healing, a vial of Antitoxin, a Healer's Kit, the flasks that are thrown, the Net and Basic Poison; and
// first aid with bare hands, for whoever lies dying.
//
// Each is one more thing in the list of what somebody can use (src/shared/rulebook-classes.ts), there for as long as
// it is in their pack, so the turn, the saving throws, the damage and Undo are the same as for anything else there.
// What is used up leaves their belongings with the same line, and comes back with it when the line is taken back.

import type { ActionDef, Ask, ClassState, UseNow, UsePerson } from "./rulebook-classes.ts";
import { BONDS, SLIP_ID, UNTIE_ID, bondAsks, bondLeaves, tiesCame, tiesSays, undoAsks, wayAsks, type Bond } from "./rulebook-bonds.ts";
import { aKind } from "./rulebook-kind.ts";
import { BURNS } from "./rulebook-fire.ts";
import { thingKey, type Thing } from "./rulebook-goods.ts";
import { FEET_TO_PICK } from "./rulebook-drops.ts";
import { LAMPS, TINDERBOX, glowWords, lampIn, lampLine, lampNamed, type Held, type LampNow, type LampTurn } from "./rulebook-lamps.ts";
import type { AreaAt } from "./rulebook-map.ts";
import { abilityModifier, type CreatureSize } from "./rulebook-play.ts";
import { LAID, LIGHT_OIL_ID, OIL_FIRE, TRAP, spillOf } from "./rulebook-spills.ts";

/** What these are listed under, in place of a class feature. */
export const CARRIED = "Carried";
/** How an id of theirs begins. */
export const CARRIED_ID = "carried-";

// ---- what there is --------------------------------------------------------------------------------

/** The book's potions that heal, and what each is rolled with. magic-items/magic-items-a-z/potions-of-healing has the four of them in its table. */
export interface Potion {
  /** One of them, as the book writes it, however it stands in the pack ("3 healing potions"). */
  name: string;
  /** How many d4s, and what is added. */
  count: number;
  plus: number;
}
export const POTIONS: Readonly<Record<string, Potion>> = Object.fromEntries(
  (
    [
      ["Potion of Healing", 2, 2, "Healing Potion"],
      ["Potion of Greater Healing", 4, 4, "Potion of Healing (greater)", "Greater Healing Potion"],
      ["Potion of Superior Healing", 8, 8, "Potion of Healing (superior)", "Superior Healing Potion"],
      ["Potion of Supreme Healing", 10, 20, "Potion of Healing (supreme)", "Supreme Healing Potion"],
    ] as const
  ).flatMap(([name, count, plus, ...also]) => [name, ...also].map((n): [string, Potion] => [thingKey(n), { name, count, plus }])),
);

/** A thing that is thrown in place of one attack, at somebody who makes a Dexterity saving throw. */
interface Flask {
  name: string;
  /** Other words for the same thing in somebody's belongings. */
  also?: readonly string[];
  /** How far it is thrown, in feet. */
  feet: number;
  /** "one creature or object you can see": an Oil flask does not ask for it. */
  sees: boolean;
  says: string;
}

/**
 * equipment/adventuring-gear: each is thrown "When you take the Attack action, you can replace one of your attacks",
 * and its target "must succeed on a Dexterity saving throw (DC 8 plus your Dexterity modifier and Proficiency Bonus)".
 */
export const FLASKS: readonly Flask[] = [
  { name: "Acid", also: ["Vial of Acid", "Flask of Acid", "Acid Vial", "Acid Flask"], feet: 20, sees: true, says: "2d6 Acid damage" },
  { name: "Alchemist's Fire", also: ["Flask of Alchemist's Fire", "Vial of Alchemist's Fire", "Alchemist's Fire Flask"], feet: 20, sees: true, says: "1d4 Fire damage, and they are on fire until somebody puts it out" },
  { name: "Holy Water", also: ["Flask of Holy Water", "Vial of Holy Water", "Holy Water Flask"], feet: 20, sees: true, says: "2d8 Radiant damage to a Fiend or an Undead, and nothing to anybody else" },
  { name: "Oil", also: ["Flask of Oil", "Oil Flask"], feet: 20, sees: false, says: "covered in oil for a minute, and the next Fire damage they take does 5 more" },
  { name: "Net", also: ["Throwing Net"], feet: 15, sees: true, says: "Restrained until they get out of it" },
];

export const ANTITOXIN = "Antitoxin";
export const HEALERS_KIT = "Healer's Kit";
/** "A Healer's Kit has ten uses." */
export const KIT_USES = 10;
export const BASIC_POISON = "Basic Poison";
export const FIRST_AID = "First aid";
export const FIRST_AID_ID = `${CARRIED_ID}first-aid`;
/** "a successful DC 10 Wisdom (Medicine) check" */
export const FIRST_AID_DC = 10;
/** equipment/adventuring-gear/net-1-gp: "an action to make a DC 10 Strength (Athletics) check". */
export const NET = "Net";
export const NET_DC = 10;
/** What the next Fire damage does more to whoever is covered in oil. */
export const OIL = "Oil";
export const OIL_BURNS = 5;
/** "up to three pieces of ammunition" */
export const COATED_SHOTS = 3;

const NAMES: Readonly<Record<string, readonly string[]>> = {
  [ANTITOXIN]: ["Vial of Antitoxin", "Antitoxin Vial"],
  [HEALERS_KIT]: ["Healers Kit", "Healer Kit"],
  [BASIC_POISON]: ["Poison, Basic", "Vial of Basic Poison", "Basic Poison Vial"],
};
const same = (t: Thing, name: string, also: readonly string[] = NAMES[name] ?? []): boolean => t.count > 0 && [name, ...also].some((n) => thingKey(n) === thingKey(t.name.replace(/\u2019/g, "'")));
const find = (things: readonly Thing[], name: string, also?: readonly string[]): Thing | undefined => things.find((t) => same(t, name, also));

/** The flask of that name among their things, or the net, by whichever of its names it is there. */
export const flaskIn = (things: readonly Thing[], name: string): Thing | undefined => find(things, name, FLASKS.find((f) => f.name === name)?.also);
/** The healer's kit among their things. */
export const kitIn = (things: readonly Thing[]): Thing | undefined => find(things, HEALERS_KIT);

/** Whether any of these is in a pack at all: where none is, the server asks nothing more of the map or of who sees whom. */
export const usable = (things: readonly Thing[]): boolean =>
  things.some((t) => t.count > 0 && POTIONS[thingKey(t.name)] !== undefined) || [ANTITOXIN, HEALERS_KIT, BASIC_POISON].some((n) => find(things, n)) || FLASKS.some((f) => find(things, f.name, f.also)) || spillable(things) || binding(things);

/** Whether there is anything among them to tie somebody up with (src/shared/rulebook-bonds.ts). */
export const binding = (things: readonly Thing[]): boolean => BONDS.some((b) => find(things, b.name, b.also));

/** Whether there is anything among them that is laid on the ground (src/shared/rulebook-spills.ts). */
export const spillable = (things: readonly Thing[]): boolean => LAID.some((s) => find(things, s.thing ?? s.name, s.also));

// ---- what the server tells of the moment ------------------------------------------------------------

/** How somebody stands to whoever would use one of these. */
export interface CarriedAt {
  personId: number;
  /** Why they are out of reach of a hand, of a throw of 15 feet and of one of 20 feet, in words. Left out where they are in reach. */
  hand?: string;
  net?: string;
  flask?: string;
  /** Why they cannot be seen. */
  unseen?: string;
  size: CreatureSize;
  /** They lie dying at 0 Hit Points, or were left unconscious at 1 by a blow that spared them. */
  lies?: "dying" | "out";
  /** They fight on the other side. */
  against?: true;
  /** They have the Grappled, Incapacitated or Restrained condition: whoever does can be tied up. */
  held?: true;
  /** What they are tied up with, by its name. */
  bound?: readonly string[];
}

/** What `UseNow` says of all this: nothing where there is neither anything to use nor anybody to help. */
export interface Carrying {
  things: readonly Thing[];
  /** How often each thing that wears out was used. */
  kits: Readonly<Record<string, number>>;
  at: readonly CarriedAt[];
  /** The weapons of theirs that cut or pierce, by the attack's name. `flies`: it fires ammunition. */
  blades: readonly { attack: string; weapon: string; flies: boolean }[];
  /** Where each thing that is laid on the ground goes when nobody says, by its name, or why nothing can be laid. */
  lays?: { why: string; at: Readonly<Record<string, AreaAt>> };
  /** Oil that lies on the ground and does not burn yet: what of it is within 5 feet of them, and whether something burns within their reach to light it from (docs/rulebook.md R271). */
  oils?: { near: readonly { by: number; source: string }[]; flame: boolean };
  /** What they are tied up with themself, by its name. */
  bound?: readonly string[];
  /** Their torches and lanterns that burn, whether something burns within their reach to light another from, and whether they have a hand for it (docs/rulebook.md R245). */
  lamps?: { lit: readonly LampNow[]; flame: boolean; hand: boolean };
  /** The weapons they let go of, and whether each lies within their reach (docs/rulebook.md R280). */
  fallen?: readonly { weapon: string; near: boolean }[];
  /**
   * They take the Utilize action as a Bonus Action, and have that left: a Thief's Fast Hands
   * (classes/rogue/rogue-subclass-thief/level-3-fast-hands).
   */
  quick?: true;
}

// ---- using them -----------------------------------------------------------------------------------

/** What a pair of manacles is put on. */
const LOOSE = "wrists";
const FIXED = "fixed";
const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const left = (n: number): string => (n <= 0 ? "That was the last one." : `${n} left.`);
const sum = (dice: readonly number[]): number => dice.reduce((a, b) => a + b, 0);
const thrown = (roll: (sides: number) => number, count: number, sides: number): number[] => Array.from({ length: count }, () => roll(sides));
const words = (dice: readonly number[], sides: number, plus = 0): string => `${dice.length}d${sides}${plus ? ` + ${plus}` : ""}: ${dice.join(" + ")}${plus ? ` + ${plus}` : ""}${dice.length > 1 || plus ? ` = ${sum(dice) + plus}` : ""}`;
/** "DC 8 plus your Dexterity modifier and Proficiency Bonus" */
export const throwDc = (s: Pick<ClassState, "scores" | "proficiency">): number => 8 + abilityModifier(s.scores.dex) + s.proficiency;

/** What the button for a carried thing is called: "carried-acid". */
export const carriedId = (name: string): string => idOf(name);
/** The use that takes a weapon up again where it lies. */
export const pickId = (weapon: string): string => idOf(`pick up ${weapon}`);
const idOf = (name: string): string => `${CARRIED_ID}${name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-+|-+$/g, "")}`;

/** Which of these a name means, however it is written ("a vial of acid", "healing potion"): the id its button has. */
export function carriedNamed(name: string): string | undefined {
  const t: Thing = { name, count: 1 };
  const potion = POTIONS[thingKey(name)];
  const known = potion?.name ?? FLASKS.find((f) => same(t, f.name, f.also))?.name ?? [ANTITOXIN, HEALERS_KIT, BASIC_POISON].find((n) => same(t, n)) ?? LAID.find((s) => same(t, s.name, s.thing ? [] : s.also))?.name ?? BONDS.find((b) => same(t, b.name, b.also))?.name ?? lampNamed(name)?.name;
  // A tinderbox by itself is for what lies on the ground: a torch or a lantern is lit by its own name.
  if (known === undefined && same(t, TINDERBOX)) return LIGHT_OIL_ID;
  return known === undefined ? undefined : idOf(known);
}

/** Everything somebody carries that a button uses, and first aid while somebody lies dying, in the shape a class's own uses have. */
export function carriedActions(s: ClassState, now: UseNow): ActionDef[] {
  const c = now.carries;
  if (!c) return [];
  const out: ActionDef[] = [];
  const at = (id: number): CarriedAt | undefined => c.at.find((x) => x.personId === id);
  const named = (id: number | undefined): UsePerson | undefined => now.people.find((p) => p.personId === id);
  /** Those it can be used on from where they stand: on a map the others are not offered. */
  const inReach = (by: (x: CarriedAt) => string | undefined): number[] => c.at.filter((x) => x.personId !== now.personId && by(x) === undefined && !named(x.personId)?.dead).map((x) => x.personId);
  /** Whoever somebody would throw at first: the nearest thing to an enemy the throw reaches. */
  const foe = (ids: readonly number[]): { first?: number } => {
    const first = ids.find((id) => at(id)?.against && !named(id)?.down);
    return first === undefined ? {} : { first };
  };
  const common = { feature: CARRIED, has: () => true };
  /** What the Utilize action takes of their turn. */
  const utilize = { takes: c.quick ? ("bonus" as const) : ("action" as const), price: c.quick ? "a Bonus Action" : "an action" };
  const theirs = c.quick ? "A Bonus Action, by Fast Hands" : "Their action";

  for (const t of c.things) {
    const potion = t.count > 0 ? POTIONS[thingKey(t.name)] : undefined;
    if (!potion) continue;
    const near = inReach((x) => x.hand);
    out.push({
      ...common,
      id: idOf(potion.name),
      name: potion.name,
      takes: "bonus",
      price: "a Bonus Action",
      // magic-items/magic-item-categories/potions: "Drinking a potion or administering it to another creature requires a Bonus Action."
      says: () => `A Bonus Action: whoever drinks it regains ${potion.count}d4 + ${potion.plus} Hit Points. They drink it themself, or give it to somebody within 5 feet, and that wakes someone who is down. They carry ${t.count}.`,
      asks: (): Ask[] => [{ kind: "target", label: "Who drinks it", self: true, others: near.length > 0, only: near }],
      run: ({ input, roll }) => {
        const p = named(input.target ?? now.personId);
        if (!p || p.dead) return { problem: "Say who drinks it: someone in the scene, and alive." };
        const far = p.personId === now.personId ? undefined : at(p.personId)?.hand;
        if (far) return { problem: far };
        const dice = thrown(roll, potion.count, 4);
        const total = sum(dice) + potion.plus;
        return {
          dice,
          sides: 4,
          plus: potion.plus,
          total,
          effects: [{ type: "heal", target: p.personId, amount: total }],
          uses: t.name,
          line: p.personId === now.personId ? `${now.who} drinks a ${potion.name}.` : `${now.who} gives ${p.name} a ${potion.name} to drink.`,
          notes: [`${words(dice, 4, potion.plus)}.`, left(t.count - 1)],
        };
      },
    });
  }

  const toxin = find(c.things, ANTITOXIN);
  if (toxin)
    out.push({
      ...common,
      id: idOf(ANTITOXIN),
      name: ANTITOXIN,
      takes: "bonus",
      price: "a Bonus Action",
      says: () => `A Bonus Action: they drink it, and for an hour they have Advantage on saving throws to avoid or end the Poisoned condition. They carry ${toxin.count}.`,
      run: () => ({
        gives: [{ target: now.personId, leaves: [{ what: "braced", until: "minute", minutes: 60, against: "poisoned" }] }],
        uses: toxin.name,
        line: `${now.who} drinks a vial of antitoxin.`,
        notes: [left(toxin.count - 1)],
      }),
    });

  for (const f of FLASKS) {
    const t = find(c.things, f.name, f.also);
    if (!t) continue;
    const why = (x: CarriedAt): string | undefined => (f.feet === 15 ? x.net : x.flask) ?? (f.sees ? x.unseen : undefined);
    const ids = inReach(why);
    const dc = throwDc(s);
    out.push({
      ...common,
      id: idOf(f.name),
      name: f.name,
      takes: "attack",
      price: "one attack",
      says: () => `It is thrown in place of one attack of the Attack action, at somebody${f.sees ? " they can see" : ""} within ${f.feet} feet. A Dexterity saving throw against DC ${dc}, or ${f.says}. They carry ${t.count}.`,
      asks: (): Ask[] => [{ kind: "target", label: "Who it is thrown at", self: false, others: true, only: ids, ...foe(ids) }],
      blocked: () => (ids.length === 0 ? `Nobody they can throw it at is within ${f.feet} feet.` : ""),
      run: ({ input, roll }) => {
        const p = named(input.target);
        const there = p && at(p.personId);
        if (!p || !there || p.personId === now.personId || p.dead) return { problem: "Say who it is thrown at: someone else in the scene, and alive." };
        const no = why(there);
        if (no) return { problem: no };
        const gone = { uses: t.name };
        const notes = [left(t.count - 1)];
        const ask = { target: p.personId, ability: "dex" as const, dc };
        if (f.name === NET) {
          const line = `${now.who} throws a net over ${p.name}.`;
          // "The target succeeds automatically if it is Huge or larger."
          if (there.size === "huge" || there.size === "gargantuan") return { ...gone, line: `${line} ${p.name} is far too big for it, and it slides off.`, notes };
          return { ...gone, line, notes, saves: [{ ...ask, against: ["restrained"], fail: "is caught in it, and goes nowhere until they are out of it", pass: "gets clear of it", leaves: { fail: [{ what: "restrained", until: "fight", breaks: NET_DC }] } }] };
        }
        if (f.name === OIL) return { ...gone, line: `${now.who} throws a flask of oil at ${p.name}.`, notes, saves: [{ ...ask, fail: "is covered in it", pass: "gets out of its way", leaves: { fail: [{ what: "oiled", until: "minute" }] } }] };
        if (f.name === "Holy Water") {
          const line = `${now.who} throws a flask of holy water at ${p.name}.`;
          // "or take 2d8 Radiant damage if it is a Fiend or an Undead". Of whoever the app does not know it, it asks nothing.
          if (p.kind !== undefined && p.kind !== "Fiend" && p.kind !== "Undead") return { ...gone, line: `${line} It is only water to them.`, notes: [...notes, `${p.name} is ${aKind(p.kind)}: Holy Water harms a Fiend or an Undead.`] };
          const dice = thrown(roll, 2, 8);
          return { ...gone, line, dice, sides: 8, total: sum(dice), notes: [`Radiant damage, ${words(dice, 8)}.`, ...notes], saves: [{ ...ask, fail: "is burned by it", pass: "gets out of its way", damage: { amount: sum(dice), kind: "Radiant", onPass: "none" } }] };
        }
        const fire = f.name !== "Acid";
        const dice = fire ? thrown(roll, BURNS.count, BURNS.sides) : thrown(roll, 2, 6);
        const kind = fire ? ("Fire" as const) : ("Acid" as const);
        return {
          ...gone,
          line: `${now.who} throws a ${fire ? "flask of alchemist's fire" : "vial of acid"} at ${p.name}.`,
          dice,
          sides: fire ? BURNS.sides : 6,
          total: sum(dice),
          notes: [`${kind} damage, ${words(dice, fire ? BURNS.sides : 6)}.`, ...notes],
          saves: [
            {
              ...ask,
              fail: fire ? "is on fire" : "is splashed with it",
              pass: "gets out of its way",
              damage: { amount: sum(dice), kind, onPass: "none" },
              ...(fire ? { leaves: { fail: [{ what: "burning" as const, until: "fight" as const, starts: { ...BURNS } }] } } : {}),
            },
          ],
        };
      },
    });
  }

  // docs/rulebook.md R238: laid on the map, and from then on it asks its saving throw of whoever comes into it.
  for (const s of LAID) {
    const t = find(c.things, s.thing ?? s.name, s.also);
    if (!t) continue;
    const at = c.lays?.at[s.name];
    out.push({
      ...common,
      ...utilize,
      id: idOf(s.name),
      name: s.button ?? s.name,
      says: () => s.plain ? `${theirs}: it covers a ${s.feet}-foot square of level ground within ${s.within} feet of them. ${s.plain} They carry ${t.count}.` :
        `${theirs}: ${s.name === TRAP ? "they set it on a free square" : `it covers a ${s.feet}-foot square`} within ${s.within} feet of them. Whoever comes onto it makes a Dexterity saving throw against DC ${s.dc}, or they ${s.risks}.${s.once ? " It snaps shut once." : " Whoever stands there already makes none for staying."} They carry ${t.count}.`,
      asks: (): Ask[] => (at ? [{ kind: "place", label: "Where it lies", spill: s.name, at }] : []),
      blocked: () => c.lays?.why || (at ? "" : `There is no free ground for it within ${s.within} feet of them.`),
      run: ({ input }) => ({
        lays: { name: s.name, ...(input.place ? { place: input.place } : {}) },
        uses: t.name,
        line: s.laid(now.who),
        notes: [left(t.count - 1)],
      }),
    });
  }

  // docs/rulebook.md R271: what was poured on the ground is lit as a torch is, by anybody beside it.
  const oil = c.oils?.near[0];
  if (c.oils)
    out.push({
      ...common,
      id: LIGHT_OIL_ID,
      name: "Light the oil",
      // equipment/adventuring-gear/tinderbox-5-sp: "Using it to light a Candle, Lamp, Lantern, or Torch—or anything else with exposed fuel—takes a Bonus Action."
      takes: "bonus",
      price: "a Bonus Action",
      says: () => `A Bonus Action: they set light to the oil on the ground within 5 feet of them. From then on ${spillOf(OIL_FIRE)!.plain}.`,
      blocked: () => (oil ? "" : "The oil is out of their reach: it takes somebody within 5 feet of it.") || (find(c.things, TINDERBOX) || c.oils!.flame ? "" : `They have nothing to light it with: a ${TINDERBOX}, or something that burns within 5 feet.`),
      run: () => ({ lights: oil!, line: `${now.who} sets the oil on the ground alight.`, notes: [] }),
    });

  // docs/rulebook.md R270: tied up with a rope, a chain or manacles, and undone again.
  for (const b of BONDS) {
    const t = find(c.things, b.name, b.also);
    if (!t) continue;
    const fits = (x: CarriedAt): boolean => !b.sizes || b.sizes.includes(x.size);
    const ids = inReach((x) => x.hand).filter((id) => at(id)!.held && fits(at(id)!) && !at(id)!.bound?.includes(b.name));
    const sizes = b.sizes ? "Small or Medium, and " : "";
    out.push({
      ...common,
      ...utilize,
      id: idOf(b.name),
      name: b.name,
      says: () =>
        `${theirs}: they bind somebody within 5 feet who is ${sizes}Grappled, Incapacitated or Restrained, with ${wayAsks(b.tie)} against ${b.tie.dc}. ${b.wrists ? "Whoever is in them has Disadvantage on attack rolls, and is Restrained besides when they are fixed to something." : "Whoever is in it is Restrained."} It stays on after the fight. They get out with an action and ${bondAsks(b)}, and somebody else undoes ${b.many ? "them" : "it"} with an action (${undoAsks(b)}). They carry ${t.count}.`,
      asks: (): Ask[] => [
        { kind: "target", label: "Who is bound", self: false, others: true, only: ids, ...(ids.length > 0 ? { first: foe(ids).first ?? ids[0]! } : {}) },
        ...(b.wrists ? [{ kind: "choice" as const, label: "What they are on", options: [{ id: LOOSE, name: "Their wrists alone" }, { id: FIXED, name: "Their wrists, and a chain or hook that is fixed in place" }] }] : []),
      ],
      blocked: () => (ids.length === 0 ? `Nobody within 5 feet ${b.sizes ? "whom they fit " : ""}is Grappled, Incapacitated or Restrained${c.at.some((x) => x.bound?.includes(b.name)) ? ", and not bound already" : ""}.` : ""),
      run: ({ input }) => {
        const p = named(input.target);
        const there = p && at(p.personId);
        if (!p || !there || p.personId === now.personId || p.dead) return { problem: "Say who is bound: someone else in the scene, and alive." };
        if (there.hand) return { problem: there.hand };
        if (!there.held) return { problem: `${p.name} is not Grappled, Incapacitated or Restrained, and nobody who is free to move lets themself be bound.` };
        if (!fits(there)) return { problem: `${capital(b.is)} fit${b.many ? "" : "s"} nobody of ${p.name}'s size: it takes a Small or Medium creature.` };
        if (there.bound?.includes(b.name)) return { problem: `${p.name} is in ${b.is} already.` };
        const fixed = b.wrists === true && input.choice === FIXED;
        return {
          line: tiesSays(b, now.who, p.name, fixed),
          saves: [{ target: now.personId, ability: b.tie.ability, skill: b.tie.skill, dc: b.tie.dc, fail: tiesCame(b, p.name, false), pass: tiesCame(b, p.name, true), binds: { target: p.personId, leaves: bondLeaves(b, fixed), uses: t.name } }],
          notes: [],
        };
      },
    });
  }
  // In a fight its screen has a button for each of these (src/shared/rulebook-breakfree.ts).
  if (!now.fight) {
    const names = (of: readonly string[]): string => of.map((n) => BONDS.find((b) => b.name === n)?.is ?? n).join(" and ");
    const tied = c.at.filter((x) => x.bound !== undefined && x.personId !== now.personId);
    if (tied.length > 0) {
      const near = tied.filter((x) => x.hand === undefined).map((x) => x.personId);
      out.push({
        ...common,
        id: UNTIE_ID,
        name: "Untie somebody",
        takes: "action",
        price: "an action",
        says: () => `They undo what binds somebody within 5 feet: ${tied.map((x) => `${named(x.personId)?.name ?? "somebody"} is in ${names(x.bound!)}`).join(", ")}. A rope or a chain takes no roll. Manacles take the key, which whoever put them on has, or ${undoAsks(BONDS.find((b) => b.lock)!).replace(/^the key, or /, "")}.`,
        asks: (): Ask[] => [{ kind: "target", label: "Who is untied", self: false, others: true, only: near, ...(near[0] === undefined ? {} : { first: near[0] }) }],
        run: () => ({ line: "" }),
      });
    }
    for (const b of BONDS.filter((x) => c.bound?.includes(x.name)).slice(0, 1))
      out.push({
        ...common,
        id: SLIP_ID,
        name: `Get out of ${b.is}`,
        takes: "action",
        price: "an action",
        says: () => `They try to get out: ${bondAsks(b)}, whichever they are likelier to make.`,
        run: () => ({ line: "" }),
      });
  }

  // docs/rulebook.md R280: what they dropped is in their hand again.
  for (const f of c.fallen ?? [])
    out.push({
      ...common,
      id: pickId(f.weapon),
      name: `Pick up the ${f.weapon}`,
      takes: "free",
      price: "nothing",
      says: () => "It lies where they let go of it. Picking it up takes no action, and an attack with it picks it up by itself.",
      blocked: () => (f.near ? "" : `It lies out of their reach: they have to be within ${FEET_TO_PICK} feet of it.`),
      run: () => ({ line: `${now.who} picks up their ${f.weapon}.`, picks: f.weapon, notes: [] }),
    });

  // docs/rulebook.md R245: lit, set down, taken up again and put out.
  for (const l of c.lamps ? LAMPS : []) {
    const burn = c.lamps!;
    const mine = burn.lit.filter((x) => x.name === l.name);
    const held = mine.find((x) => x.held !== "down");
    const stands = mine.find((x) => x.held === "down");
    const t = lampIn(c.things, l);
    const id = idOf(l.name);
    const hand = burn.hand ? "" : "They have no hand free for it.";
    const does = (from: Held | undefined, to: Held | undefined): { lamp: LampTurn; line: string } => {
      const turn: LampTurn = { name: l.name, ...(from ? { from } : {}), ...(to ? { to } : {}) };
      return { lamp: turn, line: lampLine(now.who, l, turn) };
    };
    const shed = glowWords(l.glow, l.cone);
    // The lantern itself stays in the pack as it burns; a torch is gone from it.
    if (t && !held && (!l.oil || t.count > mine.length)) {
      const oil = l.oil ? find(c.things, OIL, FLASKS.find((f) => f.name === OIL)!.also) : undefined;
      out.push({
        ...common,
        id,
        name: l.name,
        // equipment/adventuring-gear/tinderbox-5-sp: "Using it to light a Candle, Lamp, Lantern, or Torch—or anything else with exposed fuel—takes a Bonus Action."
        takes: "bonus",
        price: "a Bonus Action",
        says: () => `A Bonus Action: they light it. ${shed[0]!.toUpperCase()}${shed.slice(1)}, for ${l.minutes > 60 ? `${l.minutes / 60} hours` : "an hour"}. It takes one of their hands until they set it down. They carry ${l.oil ? `${oil?.count ?? 0} flask${oil?.count === 1 ? "" : "s"} of oil for it` : t.count}.`,
        blocked: () => hand || (l.oil && !oil ? "It burns Oil, and they carry none." : "") || (find(c.things, TINDERBOX) || burn.flame ? "" : `They have nothing to light it with: a ${TINDERBOX}, or something that burns within 5 feet.`),
        run: () => ({ ...does(undefined, "up"), uses: oil?.name ?? t.name, notes: [oil ? (oil.count <= 1 ? "That was the last of the oil." : `${oil.count - 1} of oil left.`) : left(t.count - 1)] }),
      });
    }
    if (held && now.fight) {
      out.push({
        ...common,
        id: `${id}-down`,
        name: `Set down ${l.the}`,
        takes: "free",
        price: "nothing",
        says: () => `They set it on the ground where they stand, and it burns on there. It takes no action, and their hand is free again.`,
        run: () => ({ ...does(held.held, "down"), notes: [] }),
      });
    }
    if (held && l.low) {
      const low = held.held === "low";
      out.push({
        ...common,
        id: `${id}-hood`,
        name: `${low ? "Raise" : "Lower"} the hood of ${l.the}`,
        takes: "bonus",
        price: "a Bonus Action",
        says: () => `A Bonus Action: ${low ? `it sheds ${shed} again` : `it sheds no more than ${glowWords(l.low!)}`}.`,
        run: () => ({ ...does(held.held, low ? "up" : "low"), notes: [] }),
      });
    }
    if (!held && stands)
      out.push({
        ...common,
        id: `${id}-up`,
        name: `Take up ${l.the}`,
        takes: "free",
        price: "nothing",
        says: () => `They take it in hand again from where they set it down. It takes no action, and one of their hands.`,
        blocked: () => hand || (stands.near ? "" : "They set it down somewhere else: it is out of their reach."),
        run: () => ({ ...does("down", "up"), notes: [] }),
      });
    const there = held ?? mine.find((x) => x.near);
    if (there)
      out.push({
        ...common,
        ...utilize,
        id: `${id}-out`,
        name: `Put out ${l.the}`,
        says: () => `${theirs}: it gives no more light. ${l.oil ? "The oil in it is used up." : "It is used up."}`,
        run: () => ({ ...does(there.held, undefined), notes: [] }),
      });
  }

  const vial = find(c.things, BASIC_POISON);
  if (vial)
    out.push({
      ...common,
      id: idOf(BASIC_POISON),
      name: BASIC_POISON,
      takes: "bonus",
      price: "a Bonus Action",
      says: () => `A Bonus Action: it goes on one weapon that cuts or pierces, and the next hit with that weapon does 1d4 Poison damage more; or on up to three pieces of ammunition, each good for one shot. It lasts a minute. They carry ${vial.count}.`,
      asks: (): Ask[] => [{ kind: "choice", label: "What it goes on", options: c.blades.map((b) => ({ id: b.attack, name: b.flies ? `${b.attack}: three pieces of its ammunition` : b.attack })) }],
      blocked: () => (!now.fight ? "It keeps its strength for a minute: put it on once the fight has begun." : c.blades.length === 0 ? "They have no weapon that cuts or pierces." : ""),
      run: ({ input }) => {
        const b = c.blades.find((x) => x.attack === input.choice);
        if (!b) return { problem: "Say what it goes on: a weapon that cuts or pierces, or the ammunition of one." };
        return {
          what: b.attack,
          gives: [{ target: now.personId, leaves: [{ what: "charged", until: "minute", word: b.weapon, dice: { count: 1, sides: 4 }, kinds: ["Poison"], coat: { with: b.attack, left: b.flies ? COATED_SHOTS : 1, ...(b.flies ? { flies: true as const } : {}) } }] }],
          uses: vial.name,
          line: `${now.who} coats ${b.flies ? `three pieces of ammunition for the ${b.attack}` : `the ${b.attack}`} with poison.`,
          notes: [left(vial.count - 1)],
        };
      },
    });

  // playing-the-game/damage-and-healing/dropping-to-0-hit-points/stabilizing-a-character: "You can take the Help action to
  // try to stabilize a creature with 0 Hit Points, which requires a successful DC 10 Wisdom (Medicine) check."
  const lying = c.at.filter((x) => x.personId !== now.personId && x.lies !== undefined);
  if (lying.length > 0) {
    const near = (of: readonly CarriedAt[]): number[] => of.filter((x) => x.hand === undefined).map((x) => x.personId);
    const far = (of: readonly CarriedAt[]): string => (near(of).length === 0 ? (of[0]?.hand ?? "") : "");
    const pick = (of: readonly CarriedAt[], input: { target?: number }): { p: UsePerson } | { problem: string } => {
      const p = named(input.target);
      if (!p || !of.some((x) => x.personId === p.personId)) return { problem: "Say who is helped: someone who lies dying." };
      const no = at(p.personId)?.hand;
      return no ? { problem: no } : { p };
    };
    const who = (of: readonly CarriedAt[]) => (): Ask[] => [{ kind: "target", label: "Who is helped", self: false, others: true, only: near(of), ...(near(of)[0] === undefined ? {} : { first: near(of)[0]! }) }];
    out.push({
      ...common,
      id: FIRST_AID_ID,
      name: FIRST_AID,
      takes: "action",
      price: "an action",
      says: () => `Their action, from within 5 feet: a Wisdom (Medicine) check against DC ${FIRST_AID_DC}. When it succeeds, whoever lies there is no longer dying, and stays unconscious; somebody who was only knocked out wakes.`,
      asks: who(lying),
      blocked: () => far(lying),
      run: ({ input }) => {
        const got = pick(lying, input);
        if ("problem" in got) return got;
        return {
          line: `${now.who} kneels by ${got.p.name} and does what they can.`,
          saves: [{ target: now.personId, ability: "wis", skill: "medicine", dc: FIRST_AID_DC, fail: "cannot stop it", pass: "stops the worst of it", aids: got.p.personId }],
        };
      },
    });
    // "to stabilize an Unconscious creature that has 0 Hit Points": one knocked out has 1.
    const dying = lying.filter((x) => x.lies === "dying");
    const kit = find(c.things, HEALERS_KIT);
    const used = (c.kits[HEALERS_KIT] ?? 0) % KIT_USES;
    if (kit && dying.length > 0)
      out.push({
        ...common,
        id: idOf(HEALERS_KIT),
        name: HEALERS_KIT,
        ...utilize,
        says: () => `${theirs}, from within 5 feet: whoever lies there is no longer dying, with no check, and stays unconscious. It takes one of the kit's uses, and ${KIT_USES - used} of ${KIT_USES} are left.`,
        asks: who(dying),
        blocked: () => far(dying),
        run: ({ input }) => {
          const got = pick(dying, input);
          if ("problem" in got) return got;
          return {
            line: `${now.who} binds ${got.p.name}'s wounds with what is in a healer's kit.`,
            effects: [{ type: "aid", target: got.p.personId, amount: 0 }],
            kit: HEALERS_KIT,
            // The kit leaves their belongings under the name it has there.
            ...(used + 1 === KIT_USES ? { uses: kit.name } : {}),
            notes: [used + 1 === KIT_USES ? "That was the last of the kit." : `${KIT_USES - used - 1} of its ${KIT_USES} uses are left.`],
          };
        },
      });
  }
  return out;
}

/** What the oil on somebody does as it catches fire, as the reason beside the damage. */
export const oilSays = (who: string): string => `The oil on ${who} catches fire: ${OIL_BURNS} Fire damage.`;
