// Backgrounds made up for the tests. They stand for nothing in any book.
import type { OwnBackground } from "../../src/shared/rulebook-background.ts";

const plain = { about: "", abilities: ["str", "con", "cha"], skills: ["history", "survival"], tool: { id: "smiths-tools" }, equipment: { things: ["Spear", "3 Candles"], gold: 7, instead: 40 } } satisfies Omit<OwnBackground, "id" | "name" | "feat">;

/** With a feat of the world's own that holds one of nearly everything a feat can. */
export const lamplighter: OwnBackground = {
  ...plain,
  id: "lamplighter",
  name: "Lamplighter",
  about: "They lit the quay every dusk.",
  tool: { group: "game" },
  feat: {
    name: "Steady Flame",
    about: "Years of patient work.",
    features: [
      {
        level: 1,
        name: "Evening Songs",
        does: "Two instruments, and a song that gives heart.",
        gives: { tools: { count: 2, from: ["lute", "drum", "flute"] }, heartens: { count: { proficiency: 1 }, group: "instrument" }, told: "is let in at every tavern on the quay" },
      },
      { level: 1, name: "Broad Back", does: "More Hit Points, and a faster start.", gives: { hp: { level: 3 }, speed: 5, saves: ["wis"], resist: ["Cold"] } },
      {
        level: 1,
        name: "Ladder Fists",
        does: "A harder blow with the body, and with the pole.",
        gives: { strikes: [{ name: "Unarmed Strike", reach: "melee", span: "reach 5 ft.", mod: ["str"], dice: { count: 1, sides: 6 }, kind: "Bludgeoning" }, { name: "Lamp pole", reach: "melee", span: "reach 10 ft.", mod: ["str"], dice: { count: 1, sides: 4 }, kind: "Bludgeoning" }], rethrows: ["unarmed", "healing"] },
        hits: [{ id: "feat-shove", name: "Shove", when: "hit", with: "unarmed", once: true, says: "They go five feet back.", line: "{target} stumbles back.", away: "target" }],
      },
      {
        level: 1,
        name: "Burn Salve",
        does: "A salve that calls on somebody's own strength.",
        uses: [{ id: "feat-salve", name: "Burn Salve", takes: "action", who: "any", theirs: true, rethrows: true, kit: { thing: "Salve Jar", uses: 2 }, does: "heal", roll: { count: 1, sides: 8, plus: { proficiency: 1 } }, says: "Heals with one of their own Hit Point Dice.", line: "{who} dresses the wounds of {target}." }],
      },
      {
        level: 1,
        name: "Quick Hands",
        does: "Something small, made overnight.",
        counts: [{ id: "feat-made", name: "Quick Hands", max: 1, unit: "use", back: "long" }],
        uses: [{ id: "feat-make", name: "Quick Hands", takes: "free", cost: { id: "feat-made", by: 1 }, makes: [{ tool: "smiths-tools", things: ["Bucket", "Tin Bell"] }, { tool: "lute", things: ["Lute Stand"] }], says: "Makes one small thing.", line: "{who} makes something: {thing}." }],
      },
      {
        level: 1,
        name: "Fortune",
        does: "Luck to spend.",
        counts: [{ id: "feat-luck", name: "Fortune", max: { proficiency: 1 }, unit: "point", back: "long" }],
        states: [{ id: "feat-lucky", name: "Fortune", ends: ["roll"] }],
        aims: [{ on: "feat-lucky" }],
        leans: [{ kind: "check", better: true, on: "feat-lucky" }],
        uses: [{ id: "feat-wish", name: "Fortune", takes: "free", cost: { id: "feat-luck", by: 1 }, starts: "feat-lucky", says: "Advantage on the next roll.", line: "{who} trusts to luck." }],
      },
      { level: 5, name: "Old Hand", does: "Later still, quicker off the mark.", gives: { initiative: 2 } },
    ],
  },
};

export const bellringer: OwnBackground = { ...plain, id: "bellringer", name: "Bellringer", feat: { book: "alert" } };
export const mapInker: OwnBackground = { ...plain, id: "map-inker", name: "Map Inker", feat: { book: "skilled" } };
export const reedWitch: OwnBackground = { ...plain, id: "reed-witch", name: "Reed Witch", feat: { book: "magic-initiate", list: "druid" } };
export const pikeRow: OwnBackground = { ...plain, id: "pike-row", name: "Pike Row", feat: { book: "savage-attacker" } };
