// A held spell's time in a fight (docs/rulebook.md R204): ten rounds are a minute, and the turn in which a spell's
// time is up ends it, for its caster as well as for whoever it was on. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock, SpellEntry } from "../../src/shared/rulebook.ts";
import { heldFor, roundsHeld, timeIsUp, timeUpLine } from "../../src/shared/rulebook-minute.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { bookSpell, srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { standingNow } from "../../src/server/rulebook/full.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spell = (name: string): SpellEntry => bookSpell(name) ?? fail(`no spell ${name}`);

describe("what the book says", () => {
  it("a held spell lasts no longer than its words have it, and a round is about six seconds", () => {
    expect(words("rules-glossary/rules-definitions/concentration")).toContain("If the effect has a maximum duration, the effect's description specifies how long the creator can concentrate on it: up to 1 minute, 1 hour, or some other duration.");
    expect(words("spells/casting-spells/duration")).toContain('a Duration entry might say "1 minute," meaning the spell ends after 1 minute has passed.');
    expect(words("playing-the-game/combat/the-order-of-combat")).toContain("A round represents about 6 seconds in the game world.");
  });
});

describe("how long a spell is held, in rounds", () => {
  it("as its heading has it, ten rounds to the minute", () => {
    expect(heldFor(spell("Bless"), 1)).toEqual({ words: "1 minute", rounds: 10 });
    expect(heldFor(spell("Shield of Faith"), 1)).toEqual({ words: "10 minutes", rounds: 100 });
    expect(heldFor(spell("Invisibility"), 2)).toEqual({ words: "1 hour", rounds: 600 });
    expect(heldFor(spell("Tsunami"), 8)).toEqual({ words: "6 rounds", rounds: 6 });
    expect(heldFor(spell("Magic Missile"), 1)).toBeNull();
  });

  it("longer from a higher slot where the book says so, and twice as long with Extended Spell", () => {
    expect(heldFor(spell("Bestow Curse"), 3)).toEqual({ words: "1 minute", rounds: 10 });
    expect(heldFor(spell("Bestow Curse"), 4)).toEqual({ words: "10 minutes", rounds: 100 });
    expect(heldFor(spell("Bless"), 1, true)).toEqual({ words: "2 minutes", rounds: 20 });
  });
});

describe("how many rounds it has been held", () => {
  const ann = 1;
  const bo = 2;
  const pup = 3;
  const start = { fight: { type: "start", turn: ann, fighters: [{ personId: ann }, { personId: bo }, { personId: pup, of: bo }] } };
  const turn = (who: number, round: number) => ({ fight: { type: "turn", turn: who, round } });
  const end = { fight: { type: "end" } };
  const cast = (personId: number, more: Record<string, unknown> = {}) => ({ cast: { personId, concentration: true, how: "slot", ...more } });
  const held = (...lines: Parameters<typeof roundsHeld>[0][number][]) => roundsHeld(lines);

  it("from the round it was cast in", () => {
    expect(held(start, turn(bo, 1), turn(ann, 2), cast(ann), turn(bo, 2), turn(ann, 3)).by.get(ann)).toBe(1);
    // Rolling again what it still does is no casting, and neither is a spell nobody concentrates on.
    expect(held(start, cast(ann), turn(ann, 4), cast(ann, { how: "again" }), cast(ann, { concentration: false }), turn(ann, 5)).by.get(ann)).toBe(4);
    expect(held(start, cast(ann), turn(ann, 4), cast(ann), turn(ann, 5)).by.get(ann)).toBe(1);
  });

  it("cast before a fight, its time begins with the fight", () => {
    expect(held(cast(ann), start).by.get(ann)).toBe(0);
    expect(held(cast(ann), start, turn(ann, 11)).by.get(ann)).toBe(10);
    // The rounds of two fights of one scene are counted together.
    expect(held(start, turn(ann, 3), cast(ann), turn(bo, 5), end, start).by.get(ann)).toBe(3);
    expect(held(start, turn(ann, 5), end, cast(ann), start, turn(ann, 2)).by.get(ann)).toBe(1);
  });

  it("whose turn it is, with the companion that acts in it", () => {
    expect(held(start).turn).toEqual([ann]);
    expect(held(start, turn(bo, 1)).turn).toEqual([bo, pup]);
    expect(held(start, turn(bo, 1), cast(bo)).turn).toEqual([]);
  });

  it("is up as its caster's turn comes round, and a round later when theirs does not come", () => {
    expect(timeIsUp(9, 10, true)).toBe(false);
    expect(timeIsUp(10, 10, false)).toBe(false);
    expect(timeIsUp(10, 10, true)).toBe(true);
    expect(timeIsUp(11, 10, false)).toBe(true);
  });
});

describe("in a fight", () => {
  let t: TestApp;
  const { d20, die } = bookDice;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const walter = (): number => personId(t.world, "Walter Brask");
  const plain = { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 };
  const vitals = (initiative: number) => ({ hpMax: 200, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const known = ["Bless", "Haste", "Heroism", "Shield of Faith", "Bane"];
  const casting = { ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: known.map((name) => ({ name, per: 0, asLevel: 0 })) };
  const sorcerer = { character: { cls: "class:sorcerer", level: 5, background: null, species: null, choices: { method: "own", scores: plain, picks: { metamagic: ["extended-spell", "subtle-spell"] } } } };

  const now = (storyId: number) => fightNow(t.world, storyId)!;
  const begin = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    expect(now(storyId).turn).toBe(sam());
  };
  const story = async (sheet: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(9), attacks: [fists], casting, ...sheet } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(1), attacks: [fists] } as never);
    return startStory(t, ["Walter Brask"]);
  };
  /** On to somebody's turn of a round. */
  const to = (storyId: number, who: number, round: number): void => {
    for (let n = 0; n < 60 && !(now(storyId).turn === who && now(storyId).round === round); n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(now(storyId)).toMatchObject({ turn: who, round });
  };
  const cast = (storyId: number, name: string, targets: number[], more: Record<string, unknown> = {}) => castSpell(t.world, storyId, { personId: sam(), spell: name, targets, ...more }, quiet);
  const holding = (storyId: number): string => castingNow(t.world, storyId, sam()).holding;
  const last = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.dice).at(-1)!;
  const whats = (storyId: number, who: number): string[] => lastingNow(t.world, storyId).filter((g) => g.personId === who).map((g) => g.what);

  it("ten rounds after it was cast, as its caster's turn comes round, a spell of one minute ends and is held no more", async () => {
    const storyId = await story();
    begin(storyId);
    to(storyId, sam(), 2);
    cast(storyId, "Bless", [sam()]);
    to(storyId, walter(), 11);
    expect(holding(storyId)).toBe("Bless");
    to(storyId, sam(), 12);
    expect(holding(storyId)).toBe("");
    expect(last(storyId).dice!.stops).toEqual([sam()]);
    expect(last(storyId).text).toContain("Sam Calloway has held Bless for 1 minute, which is as long as it lasts. It ends.");
    expect(timeUpLine("Sam Calloway", "Bless", "1 minute")).toBe("Sam Calloway has held Bless for 1 minute, which is as long as it lasts. It ends.");
    // It is said once.
    to(storyId, sam(), 13);
    expect(last(storyId).dice!.stops).toBeUndefined();
  });

  it("another casting of it begins its time anew", async () => {
    const storyId = await story();
    begin(storyId);
    cast(storyId, "Bless", [sam()]);
    to(storyId, sam(), 10);
    cast(storyId, "Bless", [sam()]);
    to(storyId, sam(), 19);
    expect(holding(storyId)).toBe("Bless");
    to(storyId, sam(), 20);
    expect(holding(storyId)).toBe("");
  });

  it("cast before the fight, its ten rounds begin with the fight", async () => {
    const storyId = await story();
    cast(storyId, "Bless", [sam()]);
    begin(storyId);
    to(storyId, sam(), 10);
    expect(holding(storyId)).toBe("Bless");
    to(storyId, sam(), 11);
    expect(holding(storyId)).toBe("");
  });

  it("a Haste that ran its minute leaves them spent, as it does whenever it ends", async () => {
    const storyId = await story();
    begin(storyId);
    cast(storyId, "Haste", [sam()]);
    to(storyId, sam(), 10);
    expect(whats(storyId, sam())).toContain("hasted");
    to(storyId, sam(), 11);
    expect(holding(storyId)).toBe("");
    expect(whats(storyId, sam())).not.toContain("hasted");
    expect(whats(storyId, sam())).toContain("incapacitated");
  });

  it("a Heroism whose time is up gives nothing more as that turn begins", async () => {
    const storyId = await story();
    begin(storyId);
    cast(storyId, "Heroism", [sam()]);
    const spentOn = () => t.play.getState(t.world, storyId).messages.filter((m) => m.dice?.book?.type === "temp").length;
    to(storyId, sam(), 10);
    expect(standingNow(t.world, storyId, sam()).temp).toBeGreaterThan(0);
    // A blow uses up what they had, so that the next turn would give it again.
    to(storyId, walter(), 10);
    attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, quiet);
    expect(standingNow(t.world, storyId, sam()).temp).toBe(0);
    expect(holding(storyId)).toBe("Heroism");
    const before = spentOn();
    to(storyId, sam(), 11);
    expect(spentOn()).toBe(before);
    expect(holding(storyId)).toBe("");
  });

  it("taken back, the turn is as it was and the spell is held again", async () => {
    const storyId = await story();
    begin(storyId);
    cast(storyId, "Bless", [sam()]);
    to(storyId, sam(), 11);
    expect(holding(storyId)).toBe("");
    t.play.takeBackInFight(t.world, storyId);
    expect(now(storyId).round).toBe(10);
    expect(holding(storyId)).toBe("Bless");
  });

  it("a spell of ten minutes goes on", async () => {
    const storyId = await story();
    begin(storyId);
    cast(storyId, "Shield of Faith", [sam()]);
    to(storyId, sam(), 13);
    expect(holding(storyId)).toBe("Shield of Faith");
  });

  it("Extended Spell makes the minute two: twenty rounds", async () => {
    const storyId = await story(sorcerer);
    begin(storyId);
    cast(storyId, "Haste", [sam()], { meta: ["extended-spell"] });
    to(storyId, sam(), 20);
    expect(holding(storyId)).toBe("Haste");
    expect(whats(storyId, sam())).toContain("hasted");
    to(storyId, sam(), 21);
    expect(holding(storyId)).toBe("");
    expect(whats(storyId, sam())).not.toContain("hasted");
    expect(last(storyId).text).toContain("Sam Calloway has held Haste for 2 minutes, which is as long as it lasts. It ends.");
  });
});
