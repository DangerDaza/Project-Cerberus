// Subclasses made up for the tests. They stand for nothing in any book.
import type { OwnSubclass } from "../../src/shared/rulebook-subclass.ts";

const lantern = { count: 1, sides: { steps: [[3, 6], [9, 8]] as [number, number][] } };
const cost = { id: "sparks", by: 1 };

/** A Fighter of the marshes who spends sparks: one of nearly everything a subclass can hold. */
export const reedCaptain: OwnSubclass = {
  id: "reed-captain",
  name: "Reed Captain",
  cls: "fighter",
  about: "A captain of the ferries.",
  spare: { id: "sparks", name: "Last Ember", from: 13, sides: 4 },
  features: [
    {
      level: 3,
      name: "Ferry Craft",
      does: "Sparks, and what they are spent on.",
      yours: "Where the ferry lands is for the table to say.",
      counts: [{ id: "sparks", name: "Sparks", max: { steps: [[3, 3], [9, 4]] }, unit: "die", back: "short" }],
      states: [{ id: "tide", name: "High Tide", ends: ["fight", "short", "long"], resist: ["Cold"], speed: 10, ac: 1 }],
      picks: [
        {
          id: "knack",
          says: "What they learned on the water.",
          count: { steps: [[3, 2], [9, 3]] },
          options: [
            { id: "hook", name: "Boathook", does: "Pulls someone down." },
            { id: "true", name: "True Aim", does: "Turns a miss." },
            { id: "wake", name: "Wake", does: "Catches a second." },
          ],
        },
      ],
      gives: { skills: { count: 1, from: ["nature", "survival"] }, tools: { count: 1 }, hp: { level: 1 }, speed: 5, initiative: 1, resist: ["Poison"] },
      hits: [
        { id: "hook", name: "Boathook", pick: "knack:hook", when: "hit", group: "knack", cost, roll: lantern, large: true, says: "Extra damage, and a Strength save or they go down.", save: { ability: "str", dc: ["str", "dex"], fail: "is pulled off their feet", pass: "keeps their feet" }, gives: [{ what: "prone", to: "target", until: "fight" }] },
        { id: "true-aim", name: "True Aim", pick: "knack:true", when: "miss", group: "knack", cost, roll: lantern, says: "Added to a roll that missed." },
        { id: "wake", name: "Wake", pick: "knack:wake", when: "hit", reach: "melee", group: "knack", cost, roll: lantern, second: true, says: "The swing goes on into somebody else." },
        { id: "answer", name: "Answer", when: "riposte", cost, roll: lantern, says: "A blow at whoever just missed them." },
        { id: "splash", name: "Splash", when: "hit", once: true, from: 5, kinds: ["Cold", "Acid"], roll: { count: 1, sides: 6 }, says: "Once a turn, wet and cold." },
      ],
      uses: [
        { id: "fend", name: "Fend", takes: "reaction", answers: "melee", cost, roll: { ...lantern, plus: { mod: ["str", "dex"] } }, does: "less", says: "Less damage from a melee blow.", line: "{who} fends the blow off." },
        { id: "cheer", name: "Cheer", takes: "bonus", who: "other", cost, roll: { ...lantern, plus: { level: 0.5 } }, does: "temp", says: "Temporary Hit Points for a friend.", line: "{who} cheers {target} on." },
        { id: "order", name: "Order", takes: "attack", who: "other", orders: true, cost, roll: lantern, says: "A friend strikes at once.", line: "{who} calls to {target}: strike {enemy}!" },
        { id: "brace", name: "Brace", takes: "bonus", cost, roll: lantern, gives: [{ what: "ac", to: "self", until: "start", amount: "roll" }], turn: { disengage: true }, says: "Harder to hit.", line: "{who} braces." },
        { id: "feign", name: "Feign", takes: "bonus", who: "other", cost, roll: lantern, gives: [{ what: "feinted", to: "target", until: "turn", dice: true }], says: "An opening.", line: "{who} feigns at {target}." },
        { id: "tide", name: "High Tide", takes: "bonus", starts: "tide", says: "The water rises.", line: "{who} lets the tide in." },
        { id: "ebb", name: "Low Tide", takes: "free", on: "tide", stops: "tide", says: "The water falls.", line: "{who} lets the tide out." },
        { id: "spit", name: "Spit", takes: "magic", who: "many", from: 7, roll: { count: 2, sides: 6 }, does: "harm", kinds: ["Acid"], save: { ability: "dex", dc: ["con"], fail: "is caught", pass: "ducks", half: true }, says: "Marsh water at several people.", line: "{who} spits at {target}." },
        { id: "gauge", name: "Gauge", takes: "bonus", who: "other", tells: true, says: "What someone can stand.", line: "{who} looks {target} over." },
        { id: "wade", name: "Wade", takes: "free", turn: { feet: 25 }, says: "Through the shallows.", line: "{who} wades." },
        { id: "kindle", name: "Kindle", takes: "free", from: 7, cost: { id: "second-wind", by: 1 }, back: { id: "sparks", by: 1 }, says: "Breath for a spark.", line: "{who} kindles a spark." },
      ],
      checks: [
        { id: "watch", name: "Watch", cost, skills: ["stealth"], initiative: true, roll: lantern, says: "Added to Stealth or Initiative." },
      ],
    },
    { level: 9, name: "Three Oars", does: "Three attacks.", gives: { attacks: 3, saves: ["wis"] } },
  ],
};

/** A Rogue with a few spells of a Wizard's. */
export const inkThief: OwnSubclass = {
  id: "ink-thief",
  name: "Ink Thief",
  cls: "rogue",
  about: "",
  casting: { list: "wizard", ability: "int", cantrips: 2, spells: { steps: [[3, 3], [4, 4]] }, with: ["Mage Hand"] },
  features: [{ level: 3, name: "Stolen Pages", does: "Spells.", gives: { spells: [[3, ["Fog Cloud"]]] } }],
};

/** A Barbarian of the high pastures: what begins with a Rage, comes back with one, and is done for somebody else. */
export const stormHerder: OwnSubclass = {
  id: "storm-herder",
  name: "Storm Herder",
  cls: "barbarian",
  about: "",
  features: [
    {
      level: 3,
      name: "Weather Sense",
      does: "The weather comes with the Rage.",
      counts: [
        { id: "crooks", name: "Crooks", max: 4, unit: "die", back: "long" },
        { id: "gale", name: "Gale", max: 1, unit: "use", back: "state", with: "rage" },
        { id: "calm", name: "Calm", max: 1, unit: "use", back: "long" },
      ],
      states: [
        { id: "fog", name: "Fog", ends: [], with: "rage", resist: ["Cold", "Fire"] },
        { id: "wind", name: "Wind", ends: [], with: "rage", beside: "allies" },
        { id: "wall", name: "Wall", ends: [], with: "rage", beside: "guards" },
      ],
      leans: [
        { kind: "save", against: ["frightened"], better: true },
        { kind: "check", skills: ["survival"], plus: { mod: ["wis"], least: 1 } },
        { kind: "save", on: "rage", holds: true, abilities: ["con"], floor: 11 },
      ],
      whiles: [{ on: "rage", from: 6, speed: 10 }],
      uses: [
        { id: "shelter", name: "Shelter", takes: "free", auto: "rage", roll: { count: 0, sides: 6, plus: { level: 1 } }, does: "temp", says: "Shelter with the Rage.", line: "{who} is sheltered by the storm." },
        { id: "fog", name: "Fog", takes: "free", on: "rage", not: ["fog", "wind", "wall"], starts: "fog", says: "Fog.", line: "{who} calls the fog." },
        { id: "wind", name: "Wind", takes: "free", on: "rage", not: ["fog", "wind", "wall"], starts: "wind", says: "Wind.", line: "{who} calls the wind." },
        { id: "wall", name: "Wall", takes: "free", on: "rage", not: ["fog", "wind", "wall"], starts: "wall", says: "A wall of rain.", line: "{who} calls the rain." },
        { id: "mend", name: "Mend", takes: "bonus", cost: { id: "crooks", by: 1, most: 4 }, roll: { count: 1, sides: 12 }, does: "heal", says: "Hit Points back.", line: "{who} mends." },
        { id: "gust", name: "Gust", takes: "free", on: "rage", mine: true, once: true, who: "other", roll: { count: 2, sides: 6 }, does: "temp", says: "Shelter for a friend.", line: "{who} shelters {target}." },
        { id: "stubborn", name: "Stubborn", takes: "free", on: "rage", cost: { id: "gale", by: 1 }, again: 2, says: "A failed saving throw again.", line: "{who} will not have it." },
        { id: "calm", name: "Calm", takes: "bonus", cost: { id: "calm", by: 1, or: { id: "rage", by: 1 } }, turn: { disengage: true }, says: "A quiet moment.", line: "{who} is calm." },
        { id: "shield", name: "Shield Another", takes: "reaction", who: "other", answers: "any", roll: { count: 1, sides: 6 }, does: "less", says: "Less damage for somebody else.", line: "{who} shields {target}." },
        { id: "hold-up", name: "Hold Up", takes: "reaction", who: "other", answers: "any", from: 6, roll: { count: 0, sides: 6, plus: { level: 1 } }, does: "stand", says: "Somebody else does not fall.", line: "{who} holds {target} up." },
        { id: "leap", name: "Leap", takes: "free", on: "rage", fresh: true, once: true, away: "self", says: "Somewhere else as the Rage begins.", line: "{who} is gone with the lightning." },
        { id: "snatch", name: "Snatch", takes: "reaction", on: "rage", who: "other", save: { ability: "str", dc: ["str"], fail: "is dragged over", pass: "holds on" }, away: "drawn", says: "The wind brings somebody to them.", line: "The wind takes hold of {target}." },
        { id: "rally", name: "Rally", takes: "bonus", who: "many", gives: [{ what: "bold", to: "target", until: "start" }, { what: "steeled", to: "target", until: "start" }, { what: "sworn", to: "target", until: "fight" }], says: "Everybody named fights better.", line: "{who} calls out to {target}." },
      ],
      hits: [
        { id: "thunder", name: "Thunder", on: "rage", when: "hit", mine: true, once: true, start: true, kinds: ["Thunder", "Cold"], roll: { count: 1, sides: 6, plus: { level: 0.5 } }, says: "The first hit of a turn." },
        { id: "shove", name: "Shove", when: "hit", reach: "melee", props: ["Heavy"], large: true, gives: [{ what: "prone", to: "target", until: "fight" }], says: "A Heavy weapon knocks them down." },
        { id: "blast", name: "Blast", when: "hit", away: "target", line: "{target} is blown away from {who}.", says: "The wind drives them off." },
      ],
    },
  ],
};

/** One for a class that casts: what follows a spell, castings without a slot, attacks of its own, and blows changed after the roll. */
export const bellRinger: OwnSubclass = {
  id: "bell-ringer",
  name: "Bell Ringer",
  cls: "cleric",
  about: "",
  features: [
    {
      level: 3,
      name: "Tolling",
      does: "The bell answers.",
      counts: [
        { id: "toll", name: "Toll", max: { mod: ["wis"], least: 1 }, unit: "use", back: "long", short: 6 },
        { id: "echo", name: "Echo", max: { level: 2 }, unit: "point", back: "long" },
      ],
      states: [{ id: "peal", name: "Peal", ends: ["fight"] }, { id: "chime", name: "Chime", ends: [], with: "peal", ac: 1 }, { id: "low", name: "Low Note", ends: ["long"], group: "note", bound: true }, { id: "high", name: "High Note", ends: ["long"], group: "note", bound: true }],
      leans: [{ kind: "initiative", better: true }],
      whiles: [{ on: "high", acLeast: 15 }, { on: "chime", burdens: ["Radiant"] }],
      aims: [{ opening: true }],
      gives: {
        spells: [[3, ["Bless", "Guiding Bolt"]]],
        free: [{ spell: "Guiding Bolt", times: 2 }],
        strikes: [{ name: "Bell Note", reach: "ranged", span: "range 60 ft.", mod: ["wis"], dice: { count: { steps: [[3, 1], [10, 2]] }, sides: 8 }, kind: "Thunder", on: "peal" }, { name: "Clapper", reach: "melee", span: "reach 5 ft.", mod: ["wis"], dice: { count: 1, sides: 4 }, kind: "Thunder", bonus: true, on: "peal" }, { name: "Echo", reach: "melee", span: "reach 5 ft.", mod: ["wis"], dice: { count: 1, sides: 4 }, kind: "Thunder", bonus: true, second: "Clapper" }],
        attacks: 2,
        cantrip: true,
      },
      uses: [
        { id: "peal", name: "Peal", takes: "free", starts: "peal", turn: { strikes: 1 }, says: "The bell rings on.", line: "{who} sets the bell ringing." },
        { id: "clang", name: "Clang", takes: "reaction", cost: { id: "toll", by: 1 }, answers: "any", who: "any", does: "again", says: "Disadvantage on the attack.", line: "{who} strikes the bell for {target}." },
        { id: "rim", name: "Rim", takes: "reaction", answers: "any", roll: { count: 0, sides: 6, plus: 4 }, does: "armor", says: "Four more Armor Class against it.", line: "{who} hides behind the bell." },
        { id: "dodge", name: "Dodge the Bell", takes: "reaction", answers: "any", does: "miss", says: "It misses.", line: "{who} is not where they were." },
        { id: "dull", name: "Dull", takes: "reaction", answers: "any", does: "half", says: "Half of it.", line: "The bell takes some of it for {who}." },
        { id: "soak", name: "Soak", takes: "bonus", cost: { id: "echo", by: 1, most: { level: 2 }, points: true }, who: "any", roll: { count: 0, sides: 6, plus: 1 }, does: "heal", says: "A Hit Point for each point.", line: "{who} rings softly for {target}." },
        { id: "ring-on", name: "Ring On", takes: "free", once: true, after: { schools: ["Evocation"], slot: true }, who: "any", roll: { count: 0, sides: 6, plus: 5 }, does: "temp", says: "After an Evocation spell with a slot.", line: "The spell rings on for {target}." },
        { id: "omen", name: "Omen", takes: "free", roll: { count: 1, sides: 6 }, table: [{ to: 3, says: "It is a low note.", starts: "low" }, { to: 6, says: "It is a high note.", starts: "high" }], says: "What the bell foretells.", line: "{who} listens." },
        { id: "clear", name: "Clear", takes: "magic", who: "any", cost: { id: "toll", by: 1, and: { id: "echo", by: 2 } }, lifts: { what: ["frightened", "stunned"] }, says: "One of them ends.", line: "{who} rings {target} awake." },
        { id: "wake", name: "Wake", takes: "magic", who: "other", roll: { count: 1, sides: 8, plus: 2 }, does: "raise", says: "The dead wake.", line: "{who} rings {target} back." },
        { id: "help", name: "Help Along", takes: "reaction", who: "any", mends: "spent", cost: { id: "echo", by: 1 }, roll: { count: 1, sides: 6 }, says: "Somebody's failed check.", line: "{who} hums for {target}." },
        { id: "stare", name: "Stare", takes: "free", once: true, answers: "any", does: "miss", foe: { save: { ability: "cha", dc: ["wis"], fail: "falters", pass: "does not falter" } }, says: "Whoever hit them falters.", line: "{who} stares back." },
        { id: "return", name: "Return", takes: "reaction", answers: "any", does: "half", foe: { back: "Psychic" }, says: "Half of it, and as much back.", line: "{who} rings it back." },
        { id: "recall", name: "Recall", takes: "free", mends: "kept", cost: { id: "echo", by: 1 }, roll: { count: 1, sides: 8 }, says: "A failed check again.", line: "{who} hears the bell again." },
        { id: "daze", name: "Daze", takes: "magic", who: "other", save: { ability: "wis", dc: ["wis"], fail: "is dazed", pass: "shakes it off" }, gives: [{ what: "frightened", to: "target", until: "minute", repeats: true }, { what: "exposed", to: "target", until: "minute", hurt: true }], says: "A minute of ringing ears.", line: "The bell rings in {target}'s ears." },
        { id: "chime", name: "Chime", takes: "free", on: "peal", starts: "chime", says: "A lighter bell.", line: "{who} adds a chime." },
        { id: "peal-end", name: "Hush", takes: "free", stops: "peal", says: "The bell is still.", line: "{who} stills the bell." },
        { id: "after-toll", name: "Aftertone", takes: "free", follows: "clang", who: "any", roll: { count: 1, sides: 6, times: 2 }, does: "temp", says: "After the Clang.", line: "The tone stays with {target}." },
        { id: "low", name: "Low Bell", takes: "free", below: 6, says: "Until something better comes.", line: "{who} rings the low bell." },
      ],
      hits: [{ id: "first", name: "First Stroke", when: "hit", opening: true, once: true, roll: { count: 0, sides: 6, plus: { level: 1 } }, says: "In the first round." },
        { id: "ringing", name: "Ringing", when: "hit", as: true, kinds: ["Thunder", "Radiant"], gives: [{ what: "cursed", to: "target", until: "end" }], says: "The blow is sound." }],
    },
  ],
};

/** A Rogue who does more to someone with a Sneak Attack, and most of all in the first round. */
export const alleyFox: OwnSubclass = {
  id: "alley-fox",
  name: "Alley Fox",
  cls: "rogue",
  about: "",
  features: [
    {
      level: 3,
      name: "Teeth",
      does: "Quick and unkind.",
      counts: [{ id: "tricks", name: "Tricks", max: 3, unit: "use", back: "long" }],
      whiles: [{ on: "opening", speed: 15 }, { on: "invisible", burdens: "spells" }],
      gives: { steady: true, strikes: [{ name: "Fox Tooth", reach: "melee", span: "reach 5 ft.", mod: ["dex"], dice: { count: 1, sides: 6 }, kind: "Piercing", mastery: "Vex" }] },
      hits: [
        { id: "pounce", name: "Pounce", when: "hit", opening: true, ticks: ["sneak-attack"], start: true, double: true, save: { ability: "con", dc: ["dex"], fail: "takes it badly", pass: "rolls with it" }, says: "Twice the damage in the first round." },
        { id: "nip", name: "Nip", when: "hit", names: ["Fox Tooth"], once: true, group: "bite", roll: { count: 1, sides: 6 }, says: "Only with the tooth." },
        { id: "bite", name: "Bite", when: "hit", once: true, group: "bite", attacks: 1, roll: { count: 1, sides: 6 }, says: "And another attack." },
      ],
      uses: [
        { id: "sting", name: "Sting", takes: "free", follows: "cunning-strike-save-trip", who: "other", roll: { count: 1, sides: 6 }, does: "harm", kinds: ["Poison"], pierces: true, says: "It gets through.", line: "It stings {target}." },
      ],
    },
  ],
};

/** A Paladin who swears against one at a time, and answers whoever strikes. */
export const gateWarden: OwnSubclass = {
  id: "gate-warden",
  name: "Gate Warden",
  cls: "paladin",
  about: "",
  features: [
    {
      level: 3,
      name: "The Gate",
      does: "Nobody passes.",
      gives: { warcast: { attacks: 1, most: 1 }, spells: [[3, ["Hunter's Mark"]]] },
      uses: [
        { id: "name", name: "Name", takes: "free", who: "other", gives: [{ what: "sworn", to: "target", until: "minute", alone: true }], says: "One at a time.", line: "{who} names {target}." },
        { id: "name-on", name: "Name the Next", takes: "free", who: "other", passes: "sworn", gives: [{ what: "sworn", to: "target", until: "minute", alone: true }], says: "It goes on.", line: "{who} names {target} next." },
        { id: "bread", name: "Bread", takes: "free", who: "many", share: true, roll: { count: 0, sides: 6, plus: 10 }, does: "heal", says: "Ten Hit Points between them.", line: "{who} breaks bread with {target}." },
        { id: "wine", name: "Wine", takes: "free", who: "many", share: true, roll: { count: 1, sides: 6, plus: 3 }, does: "temp", says: "Shared evenly.", line: "{who} pours for {target}." },
        { id: "haste", name: "Quick Word", takes: "free", turn: { quick: true }, says: "The next spell is quick.", line: "{who} speaks fast." },
        { id: "bar", name: "Bar the Way", takes: "reaction", who: "any", answers: "any", roll: { count: 0, sides: 6, plus: 5 }, does: "armor", says: "Five more Armor Class.", line: "{who} bars the way." },
      ],
      hits: [
        { id: "bar-back", name: "Bar and Strike", when: "answer", follows: "bar", says: "After a blow that missed for it." },
        { id: "grudge", name: "Grudge", when: "answer", reach: "melee", marks: "sworn", says: "Whoever was named has just attacked." },
        { id: "surely", name: "Surely", when: "miss", sure: true, once: true, says: "It hits." },
        { id: "stay", name: "Stay", when: "hit", flees: true, start: true, gives: [{ what: "speed", to: "target", until: "turn", amount: -200 }], says: "They get no farther." },
      ],
    },
  ],
};

/** A Wizard of the tide tables: a ward that spells fill, dice known beforehand, a slot that comes back, and spells cast another way. */
export const tideClerk: OwnSubclass = {
  id: "tide-clerk",
  name: "Tide Clerk",
  cls: "wizard",
  about: "Writes down what the water will do.",
  features: [
    {
      level: 3,
      name: "Sea Wall",
      does: "A wall that spells raise.",
      counts: [
        { id: "wall", name: "Sea Wall", max: { sum: [{ level: 2 }, { mod: ["int"] }] }, unit: "point", back: "long", empty: true },
        { id: "table", name: "Tide Table", max: 1, unit: "use", back: "long" },
      ],
      states: [{ id: "raised", name: "Wall raised", ends: ["long"] }],
      gives: {
        spells: [[3, ["Misty Step", "See Invisibility"]]],
        ward: { count: "wall", state: "raised", school: "Abjuration", each: 2 },
        casts: [
          { spell: "Misty Step", takes: "reaction", hurt: true },
          { spell: "Misty Step", takes: "free", free: true, after: { schools: ["Enchantment"], slot: true, action: true } },
          { spell: "Minor Illusion", takes: "bonus" },
          { spell: "See Invisibility", takes: "usual", free: true, on: "raised" },
        ],
      },
      uses: [
        { id: "break", name: "Break on the wall", takes: "free", answers: "any", who: "any", cost: { id: "wall", by: 1, most: { sum: [{ level: 2 }, { mod: ["int"] }] }, points: true, fit: true }, roll: { count: 0, sides: 6, plus: 1 }, does: "less", says: "The wall takes it.", line: "The wall stands before {target}." },
        { id: "mend", name: "Mend the wall", takes: "bonus", on: "raised", cost: { id: "slot", by: 1 }, back: { id: "wall", by: 2, slot: true }, says: "A spell slot for the wall.", line: "{who} mends the wall." },
        { id: "read", name: "Read the table", takes: "free", cost: { id: "table", by: 1 }, keeps: true, roll: { count: 2, sides: 20 }, says: "Two dice are thrown and kept.", line: "{who} reads the tide table." },
        { id: "as-written", name: "As written", takes: "free", once: true, who: "any", draws: { from: "read" }, gives: [{ what: "foretold", to: "target", until: "turn", amount: "roll" }], says: "A kept die is somebody's next.", line: "It was written of {target}." },
        { id: "ebb-back", name: "Ebb", takes: "free", once: true, after: { schools: ["Divination", "Enchantment"], slot: true }, slotBack: 5, says: "A lower slot comes back.", line: "{who} draws breath." },
        { id: "splash", name: "Splash", takes: "free", once: true, group: "step", after: { spells: ["Misty Step"] }, roll: { count: 1, sides: 10 }, does: "temp", says: "Temporary Hit Points.", line: "Water runs off {who}." },
        { id: "vanish", name: "Vanish", takes: "free", once: true, group: "step", after: { spells: ["Misty Step"] }, gives: [{ what: "invisible", to: "self", until: "start", shows: true }], says: "Unseen until they strike.", line: "{who} is gone." },
      ],
    },
    { level: 14, name: "Oilskin", does: "Spells run off.", gives: { spellproof: true }, leans: [{ kind: "save", spells: true, better: true }] },
  ],
};

/** A Sorcerer of the weather: a table of what may happen, spells for points, and rolls made plain. */
export const weatherVane: OwnSubclass = {
  id: "weather-vane",
  name: "Weather Vane",
  cls: "sorcerer",
  about: "Turns as the wind does.",
  features: [
    {
      level: 3,
      name: "Fickle Wind",
      does: "The wind helps, and then does as it likes.",
      counts: [
        { id: "gust", name: "Gust", max: 1, unit: "use", back: "long" },
        { id: "calm", name: "Calm", max: { mod: ["cha"], least: 1 }, unit: "use", back: "long" },
        { id: "sails", name: "Sails", max: 5, unit: "die", back: "long", empty: true },
      ],
      states: [
        { id: "gust", name: "Gust at their back", ends: ["roll", "long"] },
        { id: "becalmed", name: "Becalmed", ends: ["fight", "long"] },
        { id: "soaked", name: "Soaked", ends: ["fight", "long"], vulnerable: ["Lightning"] },
      ],
      leans: [
        { kind: "check", on: "gust", better: true },
        { kind: "save", on: "gust", better: true },
        { kind: "attack", on: "becalmed", floor: 10 },
      ],
      aims: [{ on: "gust" }],
      whiles: [{ on: "becalmed", plain: true }],
      gives: { spells: [[3, ["Hold Person"]]], points: { id: "sorcery-points", spells: ["Hold Person"] }, turns: "Psychic", spellPlus: { kinds: ["Fire"], plus: { mod: ["cha"] } } },
      uses: [
        { id: "gust", name: "Gust", takes: "free", cost: { id: "gust", by: 1 }, starts: "gust", says: "Advantage on the next roll.", line: "The wind is with {who}." },
        { id: "becalm", name: "Becalm", takes: "bonus", starts: "becalmed", says: "No swings of luck.", line: "The wind drops around {who}." },
        { id: "still-air", name: "Still air", takes: "reaction", who: "any", cost: { id: "calm", by: 1 }, gives: [{ what: "evened", to: "target", until: "turn" }], says: "Someone's next roll is plain.", line: "The air is still around {target}." },
        { id: "trim", name: "Trim the sails", takes: "magic", cost: { id: "sorcery-points", by: 1, most: 5 }, back: { id: "sails", by: 1, each: true, anew: true }, says: "One to five dice.", line: "{who} trims the sails." },
        { id: "vane", name: "Turn the vane", takes: "free", after: { slot: true }, once: true, keeps: true, roll: { count: 2, sides: 20 }, says: "Two winds, of which they take one.", line: "The vane turns." },
        { id: "wind", name: "Take a wind", takes: "free", draws: { from: "vane", all: true }, table: [{ to: 10, says: "Rain falls on {who}.", starts: "soaked" }, { to: 20, says: "The sky clears." }], says: "One of the two happens.", line: "The wind settles." },
        { id: "name-wind", name: "Name the wind", takes: "free", from: 6, chooses: true, table: [{ to: 10, says: "Rain falls on {who}.", starts: "soaked" }, { to: 19, says: "The sky clears." }, { to: 20, says: "A storm.", never: true }], says: "They say what happens.", line: "{who} names a wind." },
        { id: "chill", name: "Chill", takes: "bonus", who: "other", gives: [{ what: "jinxed", to: "target", until: "fight", ability: "pick", alone: true }, { what: "awed", to: "target", until: "fight" }], says: "Worse at one kind of saving throw.", line: "{target} shivers." },
        { id: "second-breath", name: "Second Breath", takes: "free", who: "any", does: "rouse", says: "Someone down stands again.", line: "Air fills {target} again." },
        { id: "backwash", name: "Backwash", takes: "free", once: true, answers: "any", foe: { back: "Psychic", kinds: ["Psychic"] }, says: "Psychic damage goes back.", line: "It washes back." },
      ],
    },
  ],
};

/** A Druid of the old wood: bigger Beasts, spells in a Beast's form, and armour the class does not wear. */
export const mossWarden: OwnSubclass = {
  id: "moss-warden",
  name: "Moss Warden",
  cls: "druid",
  about: "",
  features: [
    {
      level: 3,
      name: "Old Growth",
      does: "Bigger beasts.",
      gives: { shapes: { most: { steps: [[3, 1], [6, 2]] }, casts: true }, armor: ["medium"], spells: [[3, ["Cure Wounds"]], [5, ["Moonbeam"]]] },
      uses: [{ id: "sap", name: "Sap", takes: "free", mends: "kept", rolls: ["save", "attack"], who: "any", roll: { count: 1, sides: 4, plus: 1 }, says: "A little more.", line: "The wood helps {target}." }],
    },
  ],
};

/** A Bard at the head of the column: a die somebody holds goes on Armor Class or on a hit, and they fight bare or in mail. */
export const drumMajor: OwnSubclass = {
  id: "drum-major",
  name: "Drum Major",
  cls: "bard",
  about: "",
  features: [
    {
      level: 3,
      name: "Marching Beat",
      does: "The drum helps in a fight.",
      gives: { armor: ["medium", "shield"], unarmored: ["dex", "cha"], strikes: [{ name: "Drumstick", reach: "melee", span: "reach 5 ft.", mod: ["dex"], dice: { count: 1, sides: 6 }, kind: "Bludgeoning", unclad: true }] },
      uses: [
        { id: "guard", name: "Roll Off", takes: "free", who: "other", answers: "any", inspired: true, roll: { count: 1, sides: 6 }, does: "armor", says: "The die goes on their Armor Class.", line: "{target} steps in time." },
        { id: "beat", name: "Down Beat", takes: "free", who: "other", inspired: true, roll: { count: 1, sides: 6 }, does: "harm", kinds: ["Bludgeoning", "Piercing", "Slashing"], says: "The die goes on the damage.", line: "{target} feels the beat." },
        { id: "spin", name: "Spin", takes: "bonus", unclad: true, turn: { disengage: true }, says: "Only with no armour on.", line: "{who} spins away." },
      ],
    },
  ],
};

/** A Warlock whose own feature goes by the ability that was chosen with a spell. */
export const inkWitness: OwnSubclass = {
  id: "ink-witness",
  name: "Ink Witness",
  cls: "warlock",
  about: "",
  features: [
    {
      level: 3,
      name: "Written Down",
      does: "The hex goes deeper.",
      counts: [{ id: "ink", name: "Ink", max: 3, unit: "point", back: "long" }],
      uses: [
        { id: "deeper", name: "Deeper", takes: "free", who: "other", gives: [{ what: "jinxed", to: "target", until: "fight", ability: "pick", alone: true, holds: "Hex" }], says: "Saving throws with that ability are harder.", line: "It is written of {target}." },
        { id: "blot", name: "Blot", takes: "reaction", answers: "any", cost: { id: "ink", by: 1, most: 3, points: true }, roll: { count: 0, sides: 6, plus: 2 }, does: "less", says: "Two off the damage for each point.", line: "{who} blots it out." },
      ],
    },
  ],
};

/** A Ranger with a pack of their own: two hounds to choose from, that act in their turn and go by their numbers. */
export const kennelKeeper: OwnSubclass = {
  id: "kennel-keeper",
  name: "Kennel Keeper",
  cls: "ranger",
  about: "",
  features: [
    {
      level: 3,
      name: "The Pack",
      does: "One hound walks with them.",
      counts: [{ id: "whistle", name: "Whistles", max: 1, unit: "use", back: "long" }],
      companions: [
        {
          id: "mastiff",
          name: "Mastiff",
          look: "A broad old dog with a torn ear.",
          size: "medium",
          scores: { str: 15, dex: 12, con: 14, int: 4, wis: 12, cha: 8 },
          hp: { sum: [4, { level: 4 }] },
          ac: { sum: [12, { mod: ["wis"] }] },
          speed: 40,
          die: 8,
          trained: true,
          strikes: [{ name: "Jaws", reach: "melee", span: "reach 5 ft.", mod: ["wis"], dice: { count: 1, sides: 8, plus: 1 }, kind: "Piercing" }],
        },
        {
          id: "lurcher",
          name: "Lurcher",
          look: "All legs and eyes.",
          size: "small",
          scores: { str: 8, dex: 17, con: 12, int: 4, wis: 13, cha: 9 },
          hp: { sum: [2, { level: 3 }] },
          ac: 14,
          speed: 60,
          flyby: true,
          strikes: [{ name: "Nip", reach: "melee", span: "reach 5 ft.", mod: ["wis"], dice: { count: 1, sides: 4 }, kind: "Piercing" }],
        },
      ],
      uses: [
        { id: "call", name: "Whistle", takes: "free", cost: { id: "whistle", by: 1 }, brings: ["mastiff", "lurcher"], says: "A hound comes.", line: "{who} whistles, and the {companion} comes." },
        { id: "wake", name: "Tend the hound", takes: "magic", cost: { id: "slot", by: 1 }, wakes: true, says: "The one that fell stands up.", line: "{who} sits with {companion} until it breathes." },
        { id: "word", name: "A word to the hound", takes: "bonus", mine: true, commands: { acts: ["strike", "dash", "disengage", "dodge", "help"], strikes: { steps: [[3, 1], [11, 2]] } }, says: "It does as it is told.", line: "{who} says a word to {companion}." },
        { id: "point", name: "Point", takes: "attack", mine: true, commands: { acts: ["strike"], strikes: { steps: [[3, 1], [11, 2]] } }, says: "It strikes in their place.", line: "{who} points, and {companion} goes." },
      ],
      hits: [{ id: "drag", name: "Drag down", when: "hit", names: ["Jaws"], once: true, large: true, roll: { count: 1, sides: 6 }, gives: [{ what: "prone", to: "target", until: "their-start" }], says: "It pulls them over.", line: "{target} is dragged down." }],
    },
    {
      level: 7,
      name: "Old Friends",
      does: "It needs telling once.",
      uses: [{ id: "more", name: "And one thing more", takes: "free", mine: true, follows: "word", commands: { acts: ["dash", "disengage", "dodge", "help"], bonus: true }, says: "It does one thing more by itself.", line: "{companion} needs no telling." }],
      hits: [{ id: "scent", name: "On the scent", when: "hit", names: ["Jaws", "Nip"], once: true, start: true, holds: "Hunter's Mark", kinds: ["Force"], roll: { count: 1, sides: 6 }, says: "The mark is on them." }],
    },
  ],
};

/** Something that costs a count and no Reaction, and one that is a Reaction on somebody's behalf. */
export const coinTurner: OwnSubclass = {
  id: "coin-turner",
  name: "Coin Turner",
  cls: "wizard",
  about: "",
  features: [
    {
      level: 3,
      name: "Spare Coins",
      does: "Coins that turn what falls.",
      counts: [{ id: "coins", name: "Spare Coins", max: 3, unit: "point", back: "long" }],
      uses: [
        { id: "turn", name: "Turn a Coin", takes: "free", says: "The attack that has just hit them is rolled with Disadvantage.", line: "A coin turns for {who}.", cost: { id: "coins", by: 1 }, answers: "any", does: "again" },
        { id: "dull", name: "Dull the Blow", takes: "free", says: "Half of the blow.", line: "{who} dulls the blow.", cost: { id: "coins", by: 1 }, answers: "any", does: "half" },
        { id: "step", name: "Step Between", takes: "reaction", says: "A Reaction: 2 more Armor Class for a friend.", line: "{who} steps between.", who: "other", answers: "any", does: "armor", roll: { count: 0, sides: 6, plus: 2 } },
      ],
    },
  ],
};
