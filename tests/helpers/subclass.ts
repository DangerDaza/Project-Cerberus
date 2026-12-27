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
