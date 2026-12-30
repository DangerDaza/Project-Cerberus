// Spells made up for the tests. They stand for nothing in any book.
import { readOwnSpell, type OwnSpell } from "../../src/shared/rulebook-own-spell.ts";

const slugOf = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
/** A spell with what it does, read as a file is. */
export function madeUp(name: string, does: Record<string, unknown> | undefined, more: Record<string, unknown> = {}): OwnSpell {
  const { spell, error } = readOwnSpell({
    id: slugOf(name),
    name,
    level: 1,
    school: "Evocation",
    classes: ["Wizard"],
    castingTime: "Action",
    range: "60 feet",
    components: { verbal: true, somatic: true },
    duration: "Instantaneous",
    about: "Something made up for a test.",
    ...(does ? { does } : {}),
    ...more,
  });
  if (!spell) throw new Error(error);
  return spell;
}
const held = { duration: "Concentration, up to 1 minute", concentration: true };
const quick = { castingTime: "Bonus Action" };
const minute = (what: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ what, until: "minute", ...more });
const dice = (count: number, sides: number, kind: string): Record<string, unknown> => ({ count, sides, kind });

export const OWN: readonly OwnSpell[] = [
  madeUp("Gravel Toss", { effect: { save: "dex", damage: [dice(1, 6, "Bludgeoning")], cantrip: { count: 1, sides: 6 }, hurtSides: 10 }, most: 1 }, { level: 0, higher: "More dice at higher levels." }),
  madeUp("Nettle Coat", { temp: { amount: 4, more: 3 }, leaves: { on: "self", leaves: [{ what: "barbed", until: "fight", minutes: 60, amount: 4, amountMore: 3, kinds: ["Acid"] }] } }, { duration: "1 hour" }),
  madeUp("Soft Edges", { leaves: { on: "self", leaves: [minute("fended", { dice: { count: 1, sides: 4 } })] } }, held),
  madeUp("Pin Prick", { effect: { save: "int" }, most: 1, leaves: { on: "fail", leaves: [{ what: "rattled", until: "end", dice: { count: 1, sides: 4 } }] } }),
  madeUp("Wool Head", { effect: { save: "int" }, leaves: { on: "fail", leaves: [minute("muddled", { dice: { count: 1, sides: 6 }, again: true })] } }),
  madeUp("Tin Halo", { most: 1, effect: { attack: "ranged", damage: [dice(2, 6, "Radiant")] }, again: { costs: "bonus", same: true, effect: { damage: [dice(1, 6, "Radiant")] } } }, held),
  madeUp("Bee Box", { area: { shape: "cube", feet: 5 }, areaName: "the swarm", effect: { damage: [dice(2, 4, "Piercing")], perSlot: { count: 1, sides: 4 } }, leaves: { on: "target", leaves: [], steers: true, stands: [minute("within", { out: 5, flat: true, enters: { when: "end", once: true, hurts: { ...dice(2, 4, "Piercing"), more: 1 } } })] } }, held),
  madeUp("Cellar Night", { area: { shape: "sphere", feet: 20 }, hides: "dark", leaves: { on: "target", area: true, leaves: [minute("within", { out: 40, starts: dice(1, 6, "Cold"), enters: { ability: "dex", when: "end", hurts: dice(1, 6, "Acid") } })] } }, held),
  madeUp("Kettle Storm", { area: { shape: "cylinder", feet: 10 }, effect: { save: "con", half: true, damage: [dice(1, 10, "Fire")] }, leaves: { on: "fail", leaves: [], stands: [minute("within", { out: 10, flat: true, enters: { ability: "con", when: "end", once: true, hurts: { ...dice(1, 10, "Fire"), and: "Cold", half: true } } }), minute("hushed", { rides: true }), minute("deafened", { rides: true })] } }, held),
  madeUp("Three Darts", { area: { shape: "sphere", feet: 30 }, leaves: { on: "target", area: true, leaves: [{ what: "within", until: "fight", out: 30, flat: true, enters: { ability: "dex", when: "end", times: 2, timesMore: 1, hurts: dice(1, 4, "Piercing") } }] } }),
  madeUp("Splinter Shot", { onHit: { with: "ranged", burst: 5 }, effect: { save: "dex", half: true, damage: [dice(1, 10, "Piercing")] } }, quick),
  madeUp("Ringing Blow", { most: 1, onHit: { with: "melee", dice: dice(2, 6, "Thunder") }, effect: { save: "str" }, pushes: 10, leaves: { on: "fail", leaves: [{ what: "prone", until: "their-start" }] } }, quick),
  madeUp("Last Word", { most: 1, onHit: { with: "melee", dice: dice(1, 10, "Force"), atMost: 50, flat: true }, effect: { save: "cha" }, leaves: { on: "fail", endsSaved: true, leaves: [minute("gone"), minute("incapacitated")] } }, { ...quick, ...held }),
  madeUp("Spark Shaft", { onHit: { with: "ranged", orMiss: true, instead: true, burst: 10, dice: dice(4, 8, "Lightning") }, effect: { save: "dex", half: true, damage: [dice(2, 8, "Lightning")] } }, quick),
  madeUp("Copper Edge", { most: 1, choice: { what: "damage type", options: ["Cold", "Fire"] }, leaves: { on: "target", leaves: [{ what: "honed", until: "fight", minutes: 60, amount: 1 }, { what: "charged", until: "fight", minutes: 60, dice: { count: 1, sides: 4 }, kinds: ["chosen"] }] }, bySlot: [{ from: 3, leaves: [{ what: "honed", until: "fight", minutes: 60, amount: 2 }, { what: "charged", until: "fight", minutes: 60, dice: { count: 2, sides: 4 }, kinds: ["chosen"] }] }] }, { duration: "Concentration, up to 1 hour", concentration: true }),
  madeUp("Hearth Ring", { leaves: { on: "target", named: true, leaves: [minute("proofed", { near: 30 }), minute("charged", { word: "strikes", dice: { count: 1, sides: 4 }, kinds: ["Radiant"], near: 30 })] } }, held),
  madeUp("Loud Colours", { effect: { save: "con", half: true, damage: [dice(1, 6, "Thunder"), dice(1, 6, "Radiant")], chosen: "Radiant" }, choice: { what: "damage type", options: ["Radiant", "Necrotic"] } }),
  madeUp("Fishing Line", { most: 1, effect: { attack: "melee", damage: [dice(1, 6, "Piercing")] }, pulls: 10, pullsLarge: true }),
  madeUp("Sweet Talk", { most: 1, effect: { save: "wis" }, safe: { but: ["Humanoid"], foes: true }, leaves: { on: "fail", endsSaved: true, leaves: [minute("charmed", { hurt: true, fades: "any" })] } }, held),
  madeUp("Glare", { most: 1, effect: { save: "wis" }, leaves: { on: "fail", leaves: [minute("goaded", { fades: "others" })] } }, held),
  madeUp("Deep Breath", { dice: { count: 2, more: 1 } }, quick),
  madeUp("Shared Shell", { most: 6, temp: { amount: 21, shared: true } }),
  madeUp("Warm Hands", { most: 1, effect: { heal: { count: 2, sides: 6 } }, again: { costs: "free", effect: { heal: { count: 2, sides: 6 } } } }, held),
  madeUp("Busy Fingers", { attacks: 2, again: { costs: "bonus", attacks: 2 } }, { ...quick, ...held }),
  madeUp("Call the Tin Dog", { calls: { name: "Tin Dog", kind: "Construct", size: "medium", scores: { str: 16, dex: 12, con: 14, int: 4, wis: 10, cha: 6 }, ac: 10, hp: 20, hpMore: 5, speed: 30, what: "mood", forms: [{ name: "Loyal", hp: 10, resist: ["Fire"], proof: ["poisoned"], attacks: [{ name: "Bite", reach: "melee", span: "reach 5 ft.", dice: { count: 1, sides: 8 }, plus: 3, kind: "Piercing" }] }, { name: "Rusty", immune: ["Poison"], attacks: [{ name: "Bite", reach: "melee", span: "reach 5 ft.", dice: { count: 1, sides: 6 }, plus: 3, kind: "Slashing" }] }] } }, { level: 2, duration: "Concentration, up to 1 hour", concentration: true }),
  madeUp("Far Whisper", undefined, { yours: "All of it is talk." }),
];
