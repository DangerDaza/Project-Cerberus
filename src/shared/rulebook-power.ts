// Spells that go by how many Hit Points somebody has, or give all of them back (docs/rulebook.md R155): Power Word Kill,
// Power Word Stun, Power Word Heal, Mass Heal, Heal and Divine Word. Each says for itself what it does to one of those
// it is cast at; the casting (src/server/rulebook/cast.ts) asks, and writes what comes of it into its own line.
//
// "Has 100 Hit Points or fewer" is what they have as the spell reaches them. Temporary Hit Points are no Hit Points.

import type { GivenCondition } from "./rulebook-lasting.ts";
import type { Leaves } from "./rulebook-leaves.ts";
import type { CreatureKind } from "./rulebook-kind.ts";
import type { SpellEffect } from "./rulebook-spells.ts";

export const POWER_KILL = "Power Word Kill";
export const POWER_STUN = "Power Word Stun";
export const POWER_HEAL = "Power Word Heal";
export const MASS_HEAL = "Mass Heal";
export const DIVINE_WORD = "Divine Word";

/** One of those the spell is cast at, as it reaches them. */
export interface PowerOn {
  hp: number;
  max: number;
  /** Their saving throw against it, where it asks for one. */
  saved?: boolean;
  kind?: CreatureKind;
  /** For Mass Heal: what is left of the Hit Points it restores. */
  pool: number;
}

/** What it does to them. */
export interface PowerDoes {
  dies?: true;
  /** They take the spell's damage, with no roll of theirs. */
  hurts?: true;
  heals?: number;
  /** The conditions it ends on them, those they have. */
  ends?: readonly GivenCondition[];
  /** They are gone from here. */
  gone?: true;
}

const FROM_AFAR: readonly CreatureKind[] = ["Celestial", "Elemental", "Fey", "Fiend"];

const POWERS: Readonly<Record<string, (on: PowerOn) => PowerDoes>> = {
  // spells/spell-descriptions/power-word-kill: "If the target has 100 Hit Points or fewer, it dies. Otherwise, it takes
  // 12d12 Psychic damage."
  [POWER_KILL]: (on) => (on.hp <= 100 ? { dies: true } : { hurts: true }),
  // spells/spell-descriptions/power-word-heal: "The target regains all its Hit Points. If the creature has the Charmed,
  // Frightened, Paralyzed, Poisoned, or Stunned condition, the condition ends."
  [POWER_HEAL]: (on) => ({ heals: on.max - on.hp, ends: ["charmed", "frightened", "paralyzed", "poisoned", "stunned"] }),
  // spells/spell-descriptions/mass-heal: "You restore up to 700 Hit Points, divided as you choose among any number of
  // creatures that you can see within range. Creatures healed by this spell also have the Blinded, Deafened, and
  // Poisoned conditions removed from them."
  [MASS_HEAL]: (on) => (on.pool > 0 ? { heals: Math.min(on.pool, on.max - on.hp), ends: ["blinded", "deafened", "poisoned"] } : {}),
  // spells/spell-descriptions/heal: "This spell also ends the Blinded, Deafened, and Poisoned conditions on the target."
  Heal: () => ({ ends: ["blinded", "deafened", "poisoned"] }),
  // spells/spell-descriptions/divine-word: "On a failed save, a target that has 50 Hit Points or fewer suffers an effect
  // based on its current Hit Points". "Regardless of its Hit Points, a Celestial, an Elemental, a Fey, or a Fiend target
  // that fails its save is forced back to its plane of origin".
  [DIVINE_WORD]: (on) => (on.saved !== false ? {} : on.hp <= 20 ? { dies: true } : on.kind && FROM_AFAR.includes(on.kind) ? { gone: true } : {}),
};

/** What a spell of this name does to one of those it is cast at; nothing for a spell that is none of these. */
export const powerOf = (name: string): ((on: PowerOn) => PowerDoes) | undefined => POWERS[name];

/** The Hit Points Mass Heal has to give in all. */
export const MASS_HEAL_POOL = 700;

/** Those that are for one creature, who has to be named. */
export const POWER_ONE: ReadonlySet<string> = new Set([POWER_KILL, POWER_STUN, POWER_HEAL, "Heal"]);

/** "it takes 12d12 Psychic damage": thrown for nobody who dies of the word. */
export const KILL_EFFECT: SpellEffect = {
  attack: null,
  save: null,
  half: false,
  when: "cast",
  damage: [{ count: 12, sides: 12, plus: 0, kind: "Psychic", mod: false }],
  heal: null,
  perSlot: null,
  cantrip: null,
};

/** Power Word Stun: "If the target has 150 Hit Points or fewer, it has the Stunned condition. Otherwise, its Speed is 0 until the start of your next turn." */
export const stunLeaves = (hp: number): readonly Leaves[] => (hp <= 150 ? [{ what: "stunned", until: "fight", again: "con" }] : [{ what: "speed", until: "start", amount: "all" }]);

/** The Divine Word Effects table, for whoever is left alive by it. */
export const wordLeaves = (hp: number): readonly Leaves[] => {
  if (hp <= 20 || hp > 50) return [];
  // "The target has the Blinded, Deafened, and Stunned conditions for 1 hour."
  if (hp <= 30) return (["blinded", "deafened", "stunned"] as const).map((what) => ({ what, until: "fight" as const, minutes: 60 }));
  // "The target has the Blinded and Deafened conditions for 10 minutes."
  if (hp <= 40) return (["blinded", "deafened"] as const).map((what) => ({ what, until: "fight" as const, minutes: 10 }));
  // "The target has the Deafened condition for 1 minute."
  return [{ what: "deafened", until: "minute" }];
};

/** What the form says the app does with each. */
export const POWER_KEEPS: Readonly<Record<string, string>> = {
  [POWER_KILL]: "Whoever has 100 Hit Points or fewer dies, with no roll at all. Anybody with more takes 12d12 Psychic damage.",
  [POWER_STUN]: "Whoever has 150 Hit Points or fewer is Stunned, with no roll as it is cast, and the app rolls a Constitution saving throw to end it as each of their turns ends. Anybody with more has a Speed of 0 until the caster's next turn begins.",
  [POWER_HEAL]: "They have all their Hit Points back, and are Charmed, Frightened, Paralyzed, Poisoned and Stunned no longer: a card of that name is taken off them, and so is what a line of the fight left on them.",
  [MASS_HEAL]: "The app gives each of those named all the Hit Points they lack, in the order they are named, until 700 are given. Whoever it heals is Blinded, Deafened and Poisoned no longer.",
  Heal: "Whoever it is cast on is Blinded, Deafened and Poisoned no longer: a card of that name is taken off them, and so is what a line of the fight left on them.",
  [DIVINE_WORD]:
    "On a failed saving throw it goes by the Hit Points they have: at 20 or fewer they die; at 21 to 30 they are Blinded, Deafened and Stunned for an hour; at 31 to 40 Blinded and Deafened for 10 minutes; at 41 to 50 Deafened for a minute. A Celestial, an Elemental, a Fey or a Fiend who fails is forced back to its own plane whatever Hit Points it has, and is out of the fight.",
};

/** The sentence a casting's line says of what it ended. */
export const freedSays = (who: string, names: readonly string[]): string => `${who} is no longer ${names.length <= 1 ? names[0] : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`}.`;
/** And of whoever is forced back to where they came from. */
export const goneSays = (who: string): string => `${who} is forced back to the plane they came from, and is gone from here.`;
