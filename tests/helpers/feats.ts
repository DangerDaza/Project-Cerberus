// Feats a world could have of its own. All of them are made up.

import type { OwnFeat } from "../../src/shared/rulebook-own-feat.ts";

/** An Origin feat: two skills or so to choose, and a little more Speed. */
export const kiteRunner: OwnFeat = {
  id: "kite-runner",
  name: "Kite Runner",
  kind: "origin",
  does: "Proficiency in two skills from a short list, and 5 more feet of Speed.",
  features: [{ level: 1, name: "Kite Runner", does: "Two skills, and 5 more feet of Speed.", gives: { skills: { count: 2, from: ["acrobatics", "athletics", "nature", "survival"] }, speed: 5 } }],
};

/** A general feat that raises one of two scores and goes by the one it raised. */
export const gongStriker: OwnFeat = {
  id: "gong-striker",
  name: "Gong Striker",
  kind: "general",
  does: "Strength or Wisdom goes up by 1. As a Bonus Action a clang hurts someone, unless they make a saving throw.",
  least: { among: ["str", "wis"], score: 13 },
  raises: ["str", "wis"],
  features: [
    {
      level: 1,
      name: "Gong Striker",
      does: "A Bonus Action: someone near makes a Constitution saving throw or takes 1d8 Thunder damage. As often as the Proficiency Bonus, back with a Long Rest.",
      counts: [{ id: "feat-gongs", name: "Gongs", max: { proficiency: 1 }, unit: "use", back: "long" }],
      uses: [
        {
          id: "feat-gong",
          name: "Strike the Gong",
          takes: "bonus",
          who: "other",
          says: "someone near makes a Constitution saving throw or takes 1d8 Thunder damage.",
          line: "{who} strikes a gong at {target}.",
          cost: { id: "feat-gongs", by: 1 },
          roll: { count: 1, sides: 8 },
          does: "harm",
          kinds: ["Thunder"],
          save: { ability: "con", dc: ["raised"], fail: "reels from the clang", pass: "covers their ears" },
        },
      ],
    },
  ],
};

/** One that asks for training with Medium armor and gives that with Heavy. */
export const plateWearer: OwnFeat = {
  id: "plate-wearer",
  name: "Plate Wearer",
  kind: "general",
  does: "Constitution goes up by 1, and they are trained with Heavy armor.",
  needs: "medium",
  raises: ["con"],
  features: [{ level: 1, name: "Plate Wearer", does: "Trained with Heavy armor.", gives: { armor: ["heavy"] } }],
};

/** A Fighting Style. */
export const stoneStance: OwnFeat = {
  id: "stone-stance",
  name: "Stone Stance",
  kind: "style",
  does: "Two more Hit Points for each two levels, and a hit with a two-handed swing can leave its mark once a turn.",
  features: [{ level: 1, name: "Stone Stance", does: "More Hit Points.", gives: { hp: { level: 1 } } }],
};

/** A boon that goes by its raised score, for every way the book's own boons are written. */
export const boonOfTheTide: OwnFeat = {
  id: "boon-of-the-tide",
  name: "Boon of the Tide",
  kind: "boon",
  does: "Any score goes up by 1, to 30 at most. A 20 on the die deals that much more, and Cold damage passes Resistance by.",
  raises: ["str", "dex", "con", "int", "wis", "cha"],
  features: [{ level: 1, name: "Boon of the Tide", does: "Cold damage passes Resistance by, and a 20 on the die deals the raised score more.", gives: { fury: "raised", pierces: ["Cold"] } }],
};

/** One used on several at once, two at most, whoever does it among them. */
export const drumCaller: OwnFeat = {
  id: "drum-caller",
  name: "Drum Caller",
  kind: "origin",
  does: "Once a rest, two people at most gain Temporary Hit Points.",
  features: [
    {
      level: 1,
      name: "Drum Caller",
      does: "Two people at most gain 5 Temporary Hit Points.",
      counts: [{ id: "feat-drum", name: "Drum Caller", max: 1, unit: "use", back: "short" }],
      uses: [{ id: "feat-drum-call", name: "Drum Call", takes: "free", who: "many", upTo: 2, cost: { id: "feat-drum", by: 1 }, roll: { count: 0, sides: 6, plus: 5 }, does: "temp", says: "two people at most gain 5 Temporary Hit Points.", line: "{who} beats a drum." }],
    },
  ],
};

/** What goes by an attack as it was made: its damage type, a Critical Hit, its own dice, the weapon's properties. */
export const nettleHand: OwnFeat = {
  id: "nettle-hand",
  name: "Nettle Hand",
  kind: "general",
  does: "Slashing hits throw a low die again and slow. A Critical Hit adds a die and leaves someone maimed. After one, or after someone falls, there is an attack as a Bonus Action.",
  features: [
    {
      level: 1,
      name: "Nettle Hand",
      does: "Slashing hits sting.",
      hits: [
        { id: "feat-redo", name: "Second Sting", says: "a low die is thrown again.", when: "hit", deals: ["Slashing"], once: true, start: true, redo: true },
        { id: "feat-slow", name: "Slow Sting", says: "someone no more than a size larger is 10 feet slower.", when: "hit", deals: ["Slashing"], near: true, start: true, gives: [{ what: "speed", to: "target", until: "start", amount: -10 }] },
        { id: "feat-deep", name: "Deep Sting", says: "a Critical Hit adds one of the weapon's dice, and they are worse at attacks.", when: "hit", crit: true, die: true, start: true, gives: [{ what: "maimed", to: "target", until: "start" }] },
        { id: "feat-lone", name: "Lone Blade", says: "2 more damage with a weapon in one hand.", when: "hit", with: "weapon", reach: "melee", lacks: ["Two-Handed"], start: true, roll: { count: 0, sides: 6, plus: 2 } },
      ],
      uses: [{ id: "feat-after", name: "After It", takes: "bonus", fells: true, mine: true, says: "one attack more.", line: "{who} swings again.", turn: { attacks: 1 } }],
    },
  ],
};

/** Shots nothing gets in the way of, and a crossbow that needs no loading. */
export const farShooter: OwnFeat = {
  id: "far-shooter",
  name: "Far Shooter",
  kind: "general",
  does: "Cover, long range and an enemy beside them make no difference to their shots.",
  features: [{ level: 1, name: "Far Shooter", does: "Nothing gets in the way.", gives: { shots: { for: "weapons", close: true, far: true, cover: true }, loads: true, adds: true } }],
};
export const farCaster: OwnFeat = {
  id: "far-caster",
  name: "Far Caster",
  kind: "general",
  does: "Cover makes no difference to the attack rolls of their spells, and those reach 60 feet farther.",
  features: [{ level: 1, name: "Far Caster", does: "Spells reach farther.", gives: { shots: { for: "spells", close: true, cover: true, reach: 60 } } }],
};

/** What armor gives someone who is used to it. */
export const barrelBack: OwnFeat = {
  id: "barrel-back",
  name: "Barrel Back",
  kind: "general",
  does: "Blows do less in Heavy armor, and 3 of the Dexterity modifier counts in Medium armor.",
  features: [{ level: 1, name: "Barrel Back", does: "Armor sits well.", gives: { soaks: { proficiency: 1 }, lighter: true } }],
};

export const ownFeatsAll: OwnFeat[] = [boonOfTheTide, drumCaller, gongStriker, kiteRunner, plateWearer, stoneStance];
/** Those that go by a blow or a shot, and by armor. */
export const blowFeats: OwnFeat[] = [barrelBack, farCaster, farShooter, nettleHand];

/** Those that ask something besides a skill or a tool. */
const plain = (id: string, name: string, more: Partial<OwnFeat>, gives: Record<string, unknown>): OwnFeat => ({ id, name, kind: "general", does: `${name}, a feat that asks.`, ...more, features: [{ level: 1, name, does: `${name}.`, gives }] });
export const askingFeats: OwnFeat[] = [
  plain("clock-mender", "Clock Mender", {}, { skills: { count: 1, from: ["history", "nature"], deepen: true } }),
  plain("knot-tier", "Knot Tier", {}, { skills: { count: 1 }, expert: { count: 1 } }),
  plain("iron-nerve", "Iron Nerve", { raises: ["str", "dex", "con", "int", "wis", "cha"], lacking: true }, { saves: ["raised"] }),
  plain("well-listener", "Well Listener", { raises: ["int", "wis"] }, { taught: { by: "raised", spells: [["Detect Thoughts", 1]] }, learns: { by: "raised", count: { proficiency: 1 }, level: 1, schools: ["Divination"], free: 1 } }),
  plain("frost-friend", "Frost Friend", { again: true }, { types: { count: 1, from: ["Cold", "Fire"], does: "spells" } }),
  plain("lime-coat", "Lime Coat", {}, { types: { count: 2, from: ["Acid", "Cold", "Fire"], does: "resist", anew: true } }),
  plain("stave-hand", "Stave Hand", {}, { masters: 1, martial: true }),
  { id: "boon-of-the-almanac", name: "Boon of the Almanac", kind: "boon", does: "Every skill, and Expertise in one.", raises: ["int"], features: [{ level: 1, name: "Boon of the Almanac", does: "Every skill.", gives: { every: true, expert: { count: 1 } } }] },
  { id: "gate-keeper", name: "Gate Keeper", kind: "general", does: "Behind a Shield a blow is turned.", features: [{ level: 1, name: "Gate Keeper", does: "A Bonus Action behind a Shield.", uses: [{ id: "feat-gate", name: "Close the Gate", takes: "bonus", shielded: true, says: "a Shield is set.", line: "{who} sets their shield.", gives: [{ what: "ac", to: "self", until: "start", amount: 1 }] }] }] },
  { id: "burr-coat", name: "Burr Coat", kind: "general", does: "Hard to shake off, and hard to catch.", features: [{ level: 1, name: "Burr Coat", does: "Advantage on Death Saving Throws, on hiding in a fight; Disadvantage for whoever keeps a spell or strikes as they go.", gives: { dogged: true, breaks: true, fleet: true }, leans: [{ kind: "check", skills: ["stealth"], fights: true, better: true }] }] },
];
