// What a class keeps off someone (docs/rulebook.md R94): a raging Berserker cannot be Charmed or Frightened, a Land
// Druid cannot be Poisoned, a Paladin in their own aura cannot be Frightened (or Charmed, with the Oath of
// Devotion), and a Monk ends one of the three on themself as their turn ends. Each rule is held against its own
// sentence in the rule book, then played in a story.

import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { CLASS_NOTES, usableStill, type ActionView } from "../../src/shared/rulebook-classes.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { AURA_OF_COURAGE_LEVEL, AURA_OF_DEVOTION_LEVEL, MINDLESS_RAGE_LEVEL, NATURES_WARD_LEVEL, RESTORES, SELF_RESTORATION, SELF_RESTORATION_LEVEL, classProof, ragesMindless, refusal, restorable, restoresSelf } from "../../src/shared/rulebook-proof.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import { ridersOf } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { allConditions, bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { cardRefused, proofOf } from "../../src/server/rulebook/proof.ts";
import { isOn, vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { endCondition, giveCondition, listConditions } from "../../src/server/rules/conditions.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string =>
  blocksOf(id)
    .map((b) => ("text" in b ? b.text : ""))
    .join(" ")
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-")
    .replace(/\*/g, "");

const of = (cls: string, level: number, sub = true) => ({ cls: `class:${cls}`, level, sub });
const keys = (cls: string, level: number, on: string[] = [], helpless = false, sub = true): string[] => classProof(of(cls, level, sub), on, helpless).map((p) => `${p.key}: ${p.by}`);

describe("the book's words", () => {
  it("give a raging Berserker Immunity to two conditions, and end both as the Rage is entered", () => {
    expect(words("classes/barbarian/barbarian-subclass-path-of-the-berserker/level-6-mindless-rage")).toBe(
      "You have Immunity to the Charmed and Frightened conditions while your Rage is active. If you're Charmed or Frightened when you enter your Rage, the condition ends on you.",
    );
    expect(MINDLESS_RAGE_LEVEL).toBe(6);
  });

  it("make a Land Druid immune to the Poisoned condition", () => {
    expect(words("classes/druid/druid-subclass-circle-of-the-land/level-10-natures-ward")).toContain("You are immune to the Poisoned condition");
    expect(NATURES_WARD_LEVEL).toBe(10);
  });

  it("give a Paladin in their aura Immunity to Frightened, and to Charmed with the Oath of Devotion, while the aura is up", () => {
    expect(words("classes/paladin/paladin-class-features/level-10-aura-of-courage")).toContain("You and your allies have Immunity to the Frightened condition while in your Aura of Protection.");
    expect(words("classes/paladin/paladin-subclass-oath-of-devotion/level-7-aura-of-devotion")).toContain("You and your allies have Immunity to the Charmed condition while in your Aura of Protection.");
    expect(words("classes/paladin/paladin-class-features/level-6-aura-of-protection")).toContain("The aura is inactive while you have the Incapacitated condition.");
    expect([AURA_OF_COURAGE_LEVEL, AURA_OF_DEVOTION_LEVEL]).toEqual([10, 7]);
  });

  it("let a Monk remove one of three conditions as each of their turns ends", () => {
    expect(words("classes/monk/monk-class-features/level-10-self-restoration")).toContain("you can remove one of the following conditions from yourself at the end of each of your turns: Charmed, Frightened, or Poisoned.");
    expect(RESTORES).toEqual(["charmed", "frightened", "poisoned"]);
    expect(SELF_RESTORATION_LEVEL).toBe(10);
  });
});

describe("who is proof against what", () => {
  it("is a Berserker of level 6 while they rage, and no other Barbarian", () => {
    expect(keys("barbarian", 6, ["rage"])).toEqual(["charmed: Mindless Rage", "frightened: Mindless Rage"]);
    expect(keys("barbarian", 6)).toEqual([]);
    expect(keys("barbarian", 5, ["rage"])).toEqual([]);
    expect(keys("barbarian", 20, ["rage"], false, false)).toEqual([]);
    // Being unable to act ends a Rage; it does not make the Rage that is on any less mindless.
    expect(keys("barbarian", 6, ["rage"], true)).toHaveLength(2);
    expect(ragesMindless(of("barbarian", 6))).toBe(true);
    expect(ragesMindless(of("fighter", 6))).toBe(false);
    expect(ragesMindless(null)).toBe(false);
  });

  it("is a Land Druid of level 10 always, and a Paladin while their aura is up", () => {
    expect(keys("druid", 10)).toEqual(["poisoned: Nature's Ward"]);
    expect(keys("druid", 10, [], true)).toEqual(["poisoned: Nature's Ward"]);
    expect(keys("druid", 9)).toEqual([]);
    expect(keys("druid", 10, [], false, false)).toEqual([]);
    expect(keys("paladin", 10, [], false, false)).toEqual(["frightened: Aura of Courage"]);
    expect(keys("paladin", 7)).toEqual(["charmed: Aura of Devotion"]);
    expect(keys("paladin", 7, [], false, false)).toEqual([]);
    expect(keys("paladin", 10)).toEqual(["frightened: Aura of Courage", "charmed: Aura of Devotion"]);
    expect(keys("paladin", 6)).toEqual([]);
    // "The aura is inactive while you have the Incapacitated condition."
    expect(keys("paladin", 20, [], true)).toEqual([]);
    expect(classProof(null, ["rage"], false)).toEqual([]);
    expect(keys("monk", 20, ["rage"])).toEqual([]);
  });

  it("says why a card is not given, in words", () => {
    const [charmed] = classProof(of("barbarian", 6), ["rage"], false);
    expect(refusal("Sam Calloway", "Charmed", charmed!)).toBe("Sam Calloway cannot be Charmed while they rage: Mindless Rage.");
    expect(refusal("Sam Calloway", "Poisoned", classProof(of("druid", 10), [], false)[0]!)).toBe("Sam Calloway cannot be Poisoned: Nature's Ward.");
    expect(refusal("Sam Calloway", "Frightened", classProof(of("paladin", 10), [], false)[0]!)).toBe("Sam Calloway cannot be Frightened while their Aura of Protection is up: Aura of Courage.");
    // Each of them is the book's Immunity, their own.
    expect(classProof(of("paladin", 10), [], false).every((p) => p.own)).toBe(true);
  });

  it("is a Monk of level 10 for Self-Restoration, which takes the three in the book's order", () => {
    expect(restoresSelf(of("monk", 10, false))).toBe(true);
    expect(restoresSelf(of("monk", 9))).toBe(false);
    expect(restoresSelf(of("rogue", 20))).toBe(false);
    expect(restorable(["poisoned", "prone", "charmed"])).toEqual(["charmed", "poisoned"]);
    expect(restorable(["stunned"])).toEqual([]);
  });

  it("is written in the notes of each class, a Paladin's allies among them (docs/rulebook.md R95)", () => {
    const note = (cls: keyof typeof CLASS_NOTES, name: string) => [...CLASS_NOTES[cls].own, ...CLASS_NOTES[cls].sub.features].find((f) => f.name === name) ?? fail(`no note ${name}`);
    expect(note("barbarian", "Mindless Rage").ways).toEqual(["roll"]);
    expect(note("druid", "Nature's Ward").ways).toEqual(["sheet", "roll"]);
    expect(note("monk", "Self-Restoration").ways).toEqual(["turn", "story"]);
    for (const name of ["Aura of Courage", "Aura of Devotion"]) {
      expect(note("paladin", name).ways).toEqual(["roll"]);
      expect(note("paladin", name).does).toMatch(/Nor can the allies who stand in their aura: /);
    }
  });
});

describe("in a story", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  let die: (sides: number) => number;
  const quiet = { writing: false };
  const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 14 };
  type Who = "Sam Calloway" | "Sarah";
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const lastLine = (storyId: number) => state(storyId).messages.at(-1)!;
  const sentText = (storyId: number): string => {
    const last = state(storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    return JSON.stringify(t.play.promptView(t.world, storyId, last.id, last.variant!.id));
  };
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const SPELLS = ["Fear", "Hypnotic Pattern", "Ray of Sickness"];
  /**
   * One of the two is of a class and level, with the book's subclass or without. The other casts the spells that
   * frighten, charm and poison. Sarah is the one for a card: the app gives a character the player plays no card of
   * the mind, so theirs come from a line of a fight. Walter has his fists.
   */
  const people = (cls: string, level: number, subclass = true, who: Who = "Sarah"): void => {
    const of = { scores: SCORES, proficiency: 3, attacks: [fists], character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores: SCORES, subclass } } };
    const caster = { scores: SCORES, proficiency: 3, attacks: [fists], casting: { ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) } };
    setSheet(t.world, sam(), { ...(who === "Sam Calloway" ? of : caster), vitals: vitals(60, 9) } as never);
    setSheet(t.world, sarah(), { ...(who === "Sarah" ? of : caster), vitals: vitals(60, 5) } as never);
    setSheet(t.world, walter(), { vitals: vitals(400, 1), attacks: [fists] } as never);
  };
  const calm = (): Promise<number> => startStory(t, ["Sarah", "Walter Brask"]);
  /** Sam and Sarah against Walter, with Sam's turn first. */
  const brawl = async (): Promise<number> => {
    const storyId = await calm();
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const use = (storyId: number, who: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: who, action, ...more }, quiet);
  const cast = (storyId: number, by: number, spell: string, targets: number[]): DiceRoll => castSpell(t.world, storyId, { personId: by, spell, targets }, quiet);
  const action = (storyId: number, who: number, id: string): ActionView | undefined => usesView(t.world, storyId).find((u) => u.personId === who)?.actions.find((a) => a.id === id);
  const cardOf = (name: string): ConditionInput => ({ ...(BOOK_CONDITIONS.find((c) => c.name === name) ?? fail(`no condition ${name}`)), cause: "", target: "", how: "", strength: 1, seen: "open" });
  /** A card put on someone past the door a player's hand goes through: as an older version left it, or another story. */
  const leave = (name: string, who: number): void => void giveCondition(t.world, cardOf(name), { personId: who, origin: "player", since: "" });
  /** A card taken off again. */
  const take = (name: string, who: number): void => {
    for (const card of listConditions(t.world.rules.open, { personId: who }).filter((c) => c.name === name)) endCondition(t.world.rules.open, card.id, { reason: "", quote: "", until: "", origin: "player" });
  };
  /** A card given by hand, as the screen gives it: whether it was given, and what was said when it was not. */
  const give = async (name: string, who: number, storyId: number | null): Promise<{ status: number; error: string }> => {
    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/people/${who}/conditions`, {
      method: "POST",
      headers: { host: "localhost:42070", "content-type": "application/json" },
      body: JSON.stringify({ ...cardOf(name), storyId }),
    });
    return { status: res.status, error: ((await res.json()) as { error?: string }).error ?? "" };
  };
  const given = async (name: string, who: number, storyId: number | null): Promise<boolean> => (await give(name, who, storyId)).status < 300;
  const counted = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name).sort();
  const all = (storyId: number, who: number): string[] => allConditions(t.world, storyId, who).map((c) => c.name).sort();
  const cards = (who: number): string[] => listConditions(t.world.rules.open, { personId: who }).map((c) => c.name).sort();
  const wisdom = (storyId: number, who: number) => rollCheckNow(t.world, storyId, { personId: who, kind: "check", ability: "wis", dc: 10 }, quiet).check!;
  const FEAR = "Willingly move closer to what frightens them";

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
    die = bookDice.die;
    // A 2 on the die fails every saving throw here.
    bookDice.d20 = () => 2;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  it("ends Charmed and Frightened on a Berserker as they enter a Rage, and says so without naming either", async () => {
    people("barbarian", 6);
    const storyId = await calm();
    for (const name of ["Frightened", "Charmed"]) expect(await given(name, sarah(), storyId)).toBe(true);
    expect(counted(storyId, sarah())).toEqual(["Charmed", "Frightened"]);
    const raged = use(storyId, sarah(), "rage");
    expect(lastLine(storyId).text).toBe("Class feature. Sarah enters a Rage, and the charm on them is broken and their fear is gone.");
    expect(raged.use!.notes).toContain("Mindless Rage: while it lasts they cannot be Charmed or Frightened. Neither card is given them, and neither counts.");
    expect(raged.use!.notes).toContain("The Frightened card is taken off Sarah.");
    expect(raged.use!.notes).toContain("The Charmed card is taken off Sarah.");
    // The cards are ended, not waiting: the Rage over, they are not back.
    expect(cards(sarah())).toEqual([]);
    use(storyId, sarah(), "rage-end");
    expect(counted(storyId, sarah())).toEqual([]);
    // Being Poisoned is no business of a Rage: the next one leaves that card where it is.
    expect(await given("Poisoned", sarah(), storyId)).toBe(true);
    use(storyId, sarah(), "rage");
    expect(lastLine(storyId).text).toBe("Class feature. Sarah enters a Rage.");
    expect(counted(storyId, sarah())).toEqual(["Poisoned"]);
  });

  it("gives a raging Berserker neither card, counts neither for a roll, and does not tell the narrator either", async () => {
    people("barbarian", 6);
    const storyId = await calm();
    use(storyId, sarah(), "rage");
    expect(lastLine(storyId).text).toBe("Class feature. Sarah enters a Rage.");
    expect(await give("Frightened", sarah(), storyId)).toEqual({ status: 409, error: "Sarah cannot be Frightened while they rage: Mindless Rage." });
    expect(await give("Charmed", sarah(), storyId)).toEqual({ status: 409, error: "Sarah cannot be Charmed while they rage: Mindless Rage." });
    expect(cardRefused(t.world, storyId, sarah(), "Frightened")).toBe("Sarah cannot be Frightened while they rage: Mindless Rage.");
    // Any other card is given as ever, and so is the same card to somebody else.
    expect(await given("Prone", sarah(), storyId)).toBe(true);
    expect(await given("Frightened", walter(), storyId)).toBe(true);
    expect(cardRefused(t.world, storyId, sarah(), "Vengeful")).toBe("");
    take("Prone", sarah());

    // A card that is on them all the same does not take hold while they rage.
    leave("Frightened", sarah());
    expect(all(storyId, sarah())).toEqual(["Frightened"]);
    expect(counted(storyId, sarah())).toEqual([]);
    expect(proofOf(t.world, storyId, sarah()).map((p) => p.key)).toEqual(["charmed", "frightened"]);
    const calmly = wisdom(storyId, sarah());
    expect(calmly.mode).toBe("normal");
    expect(calmly.because.join(" ")).not.toContain("Frightened");
    // The narrator is told Walter's fear and not Sarah's.
    await say(storyId, "I roar and stand my ground.");
    expect(sentText(storyId).split(FEAR).length - 1).toBe(1);

    // The Rage over, the card that waited takes hold: it was never ended.
    use(storyId, sarah(), "rage-end");
    expect(isOn(t.world, storyId, sarah(), "rage")).toBe(false);
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
    expect(wisdom(storyId, sarah()).mode).toBe("disadvantage");
    await say(storyId, "I breathe out.");
    expect(sentText(storyId).split(FEAR).length - 1).toBe(2);
  });

  it("leaves a Barbarian without Mindless Rage as they were: level 5, or another path", async () => {
    people("barbarian", 5);
    const storyId = await calm();
    leave("Frightened", sarah());
    use(storyId, sarah(), "rage");
    expect(lastLine(storyId).text).toBe("Class feature. Sarah enters a Rage.");
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
    expect(await given("Charmed", sarah(), storyId)).toBe(true);
    people("barbarian", 9, false);
    expect(proofOf(t.world, storyId, sarah())).toEqual([]);
  });

  it("gives a Land Druid of level 10 no Poisoned card, their own character too, and counts none they have", async () => {
    people("druid", 9, true, "Sam Calloway");
    const storyId = await calm();
    expect(await given("Poisoned", sam(), storyId)).toBe(true);
    expect(counted(storyId, sam())).toEqual(["Poisoned"]);
    // A level on, the card they carried does not take hold, and no new one is given: in a story or outside one.
    people("druid", 10, true, "Sam Calloway");
    expect(counted(storyId, sam())).toEqual([]);
    expect(await give("Poisoned", sam(), storyId)).toEqual({ status: 409, error: "Sam Calloway cannot be Poisoned: Nature's Ward." });
    expect(await give("Poisoned", sam(), null)).toEqual({ status: 409, error: "Sam Calloway cannot be Poisoned: Nature's Ward." });
    expect(await given("Prone", sam(), storyId)).toBe(true);
    // Another circle has no such ward.
    people("druid", 10, false, "Sam Calloway");
    expect(counted(storyId, sam())).toEqual(["Poisoned", "Prone"]);
  });

  it("gives a Paladin of level 10 no Frightened card while their aura is up, and none of Charmed with the Oath of Devotion", async () => {
    people("paladin", 10);
    const storyId = await calm();
    expect(await give("Frightened", sarah(), storyId)).toEqual({ status: 409, error: "Sarah cannot be Frightened while their Aura of Protection is up: Aura of Courage." });
    expect(await give("Charmed", sarah(), storyId)).toEqual({ status: 409, error: "Sarah cannot be Charmed while their Aura of Protection is up: Aura of Devotion." });
    // Another oath has the courage and not the devotion; a Paladin of level 9 with the Oath of Devotion the other way round.
    people("paladin", 10, false);
    expect(await given("Charmed", sarah(), storyId)).toBe(true);
    expect((await give("Frightened", sarah(), storyId)).status).toBe(409);
    people("paladin", 9);
    expect(counted(storyId, sarah())).toEqual([]);
    expect(proofOf(t.world, storyId, sarah()).map((p) => p.by)).toEqual(["Aura of Devotion"]);
    expect(await given("Frightened", sarah(), storyId)).toBe(true);
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
  });

  it("puts a Paladin's aura out while they are Incapacitated or down, and a card takes hold until it is up again", async () => {
    people("paladin", 10, false);
    const storyId = await calm();
    leave("Frightened", sarah());
    expect(counted(storyId, sarah())).toEqual([]);
    // Stunned is one of the conditions that carry the Incapacitated condition with them.
    expect(await given("Stunned", sarah(), storyId)).toBe(true);
    expect(counted(storyId, sarah())).toEqual(["Frightened", "Stunned"]);
    take("Stunned", sarah());
    expect(counted(storyId, sarah())).toEqual([]);
    // At 0 Hit Points the aura is out as well, and a card can be given them.
    changeHitPoints(t.world, storyId, { action: "damage", personId: sarah(), amount: 70 }, quiet);
    expect(standingIn(t.world, storyId, sarah()).standing.state).toBe("dying");
    expect(counted(storyId, sarah())).toContain("Frightened");
    expect(cardRefused(t.world, storyId, sarah(), "Frightened")).toBe("");
    changeHitPoints(t.world, storyId, { action: "heal", personId: sarah(), amount: 10 }, quiet);
    expect(counted(storyId, sarah())).not.toContain("Frightened");
  });

  it("changes nothing in a world that is not played Full", async () => {
    people("druid", 10, true, "Sam Calloway");
    const storyId = await calm();
    setSetting(t.world, { mode: "light" });
    expect(await given("Poisoned", sam(), storyId)).toBe(true);
    expect(counted(storyId, sam())).toEqual(["Poisoned"]);
    expect(cardRefused(t.world, storyId, sam(), "Poisoned")).toBe("");
    expect(proofOf(t.world, storyId, sam())).toEqual([]);
  });

  it("lets no spell frighten or charm the player's own raging Berserker: nothing of it takes hold, then or after", async () => {
    people("barbarian", 6, true, "Sam Calloway");
    const storyId = await brawl();
    use(storyId, sam(), "rage");
    next(storyId);
    // Sarah's turn. "While Charmed, the creature has the Incapacitated condition and a Speed of 0."
    const made = cast(storyId, sarah(), "Hypnotic Pattern", [sam(), walter()]);
    expect(made.cast!.results.map((r) => r.save!.success)).toEqual([false, false]);
    expect(made.cast!.own).toContain("Sam Calloway cannot be Charmed while they rage: Mindless Rage.");
    expect(made.gives!.map((g) => [g.who, g.what])).toEqual([
      ["Walter Brask", "charmed"],
      ["Walter Brask", "incapacitated"],
      ["Walter Brask", "speed"],
    ]);
    expect(all(storyId, sam())).toEqual([]);
    expect(vitalsNow(t.world, storyId, sam()).speed).toBe(30);
    expect(all(storyId, walter())).toEqual(["Charmed", "Incapacitated"]);
    // It was never theirs, so the end of the Rage brings nothing back.
    next(storyId);
    next(storyId);
    use(storyId, sam(), "rage-end");
    expect(isOn(t.world, storyId, sam(), "rage")).toBe(false);
    expect(all(storyId, sam())).toEqual([]);
  });

  it("ends the fear a spell left on the player's own Berserker as they enter a Rage", async () => {
    people("barbarian", 6, true, "Sam Calloway");
    const storyId = await brawl();
    next(storyId);
    const made = cast(storyId, sarah(), "Fear", [sam()]);
    expect(made.cast!.own ?? []).toEqual([]);
    expect(all(storyId, sam())).toEqual(["Frightened"]);
    next(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    const raged = use(storyId, sam(), "rage");
    expect(lastLine(storyId).text).toBe("Class feature. Sam Calloway enters a Rage, and their fear is gone.");
    expect(raged.lifts).toContainEqual({ personId: sam(), what: "frightened" });
    expect(all(storyId, sam())).toEqual([]);
  });

  it("lets no spell poison the player's own Land Druid, or frighten their Paladin", async () => {
    people("druid", 10, true, "Sam Calloway");
    const storyId = await brawl();
    next(storyId);
    // A 15 on the die hits.
    bookDice.d20 = () => 15;
    const ray = cast(storyId, sarah(), "Ray of Sickness", [sam()]);
    expect(ray.cast!.results[0]!.attack!.hit).toBe(true);
    expect(ray.cast!.own).toContain("Sam Calloway cannot be Poisoned: Nature's Ward.");
    expect(ray.gives ?? []).toEqual([]);
    expect(all(storyId, sam())).toEqual([]);
    // Round the table to Sarah again, with Sam a Paladin of level 10 by then.
    bookDice.d20 = () => 2;
    people("paladin", 10, false, "Sam Calloway");
    next(storyId);
    next(storyId);
    next(storyId);
    const fear = cast(storyId, sarah(), "Fear", [sam(), walter()]);
    expect(fear.cast!.own).toContain("Sam Calloway cannot be Frightened while their Aura of Protection is up: Aura of Courage.");
    expect([...new Set(fear.gives!.map((g) => g.who))]).toEqual(["Walter Brask"]);
    expect(all(storyId, sam())).toEqual([]);
  });

  it("lets a Monk of level 10 end one of the three under Features, the one they choose", async () => {
    people("monk", 10);
    const storyId = await calm();
    expect(action(storyId, sarah(), SELF_RESTORATION)!.why).toBe("They are not Charmed, Frightened or Poisoned.");
    leave("Frightened", sarah());
    leave("Poisoned", sarah());
    expect(action(storyId, sarah(), SELF_RESTORATION)!.why).toBe("");
    expect(action(storyId, sarah(), SELF_RESTORATION)!.asks).toEqual([{ kind: "choice", label: "Which ends", options: [{ id: "frightened", name: "Frightened" }, { id: "poisoned", name: "Poisoned" }] }]);
    expect(() => use(storyId, sarah(), SELF_RESTORATION, { choice: "charmed" })).toThrow("Say which ends: Charmed, Frightened, Poisoned.");
    const used = use(storyId, sarah(), SELF_RESTORATION, { choice: "poisoned" });
    expect(lastLine(storyId).text).toBe("Class feature. Sarah gathers their will and drives the poison out of their blood (Self-Restoration).");
    expect(used.use!.notes).toEqual(["The Poisoned card is taken off Sarah."]);
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
    // Outside a fight there are no turns to hold it to. Any other card is none of its business.
    leave("Prone", sarah());
    use(storyId, sarah(), SELF_RESTORATION, { choice: "frightened" });
    expect(lastLine(storyId).text).toBe("Class feature. Sarah gathers their will and masters their fear (Self-Restoration).");
    expect(counted(storyId, sarah())).toEqual(["Prone"]);
    expect(action(storyId, sarah(), SELF_RESTORATION)!.why).toBe("They are not Charmed, Frightened or Poisoned.");
    // A level short, there is nothing to press.
    people("monk", 9);
    expect(action(storyId, sarah(), SELF_RESTORATION)).toBeUndefined();
  });

  it("ends one for a Monk by itself as each of their turns ends in a fight, in the book's order", async () => {
    people("monk", 10);
    const storyId = await brawl();
    // Two cards, and the fear a spell of Sam's leaves on her: a person carries no more than two cards at a time.
    for (const name of ["Poisoned", "Charmed"]) leave(name, sarah());
    cast(storyId, sam(), "Fear", [sarah()]);
    expect(counted(storyId, sarah())).toEqual(["Charmed", "Frightened", "Poisoned"]);
    const willed = () => state(storyId).messages.filter((m) => m.dice?.use?.action === SELF_RESTORATION);
    // Sam's turn ends: it is not hers.
    next(storyId);
    expect(willed()).toHaveLength(0);
    // Her own: the charm goes first.
    next(storyId);
    expect(willed()).toHaveLength(1);
    expect(willed()[0]!.text).toBe("Class feature. Sarah gathers their will and breaks the charm on them (Self-Restoration).");
    expect(counted(storyId, sarah())).toEqual(["Frightened", "Poisoned"]);
    // Round the table: her next turn takes the fear, the one after the poison, and then nothing is left to end.
    [1, 2, 3].forEach(() => next(storyId));
    expect(willed().at(-1)!.text).toBe("Class feature. Sarah gathers their will and masters their fear (Self-Restoration).");
    expect(counted(storyId, sarah())).toEqual(["Poisoned"]);
    [1, 2, 3].forEach(() => next(storyId));
    expect(counted(storyId, sarah())).toEqual([]);
    [1, 2, 3].forEach(() => next(storyId));
    expect(willed()).toHaveLength(3);
  });

  it("holds a Monk to one a turn in a fight: chosen under Features in their own turn, the turn's end takes no second", async () => {
    people("monk", 10);
    const storyId = await brawl();
    leave("Frightened", sarah());
    leave("Poisoned", sarah());
    // In Sam's turn it is not hers to use.
    expect(action(storyId, sarah(), SELF_RESTORATION)!.why).toBe("It is theirs as their own turn ends.");
    expect(() => use(storyId, sarah(), SELF_RESTORATION, { choice: "frightened" })).toThrow("It is theirs as their own turn ends.");
    next(storyId);
    const used = use(storyId, sarah(), SELF_RESTORATION, { choice: "poisoned" });
    // It takes nothing of the turn.
    expect(used.spends?.costs ?? []).toEqual([]);
    expect(action(storyId, sarah(), SELF_RESTORATION)!.why).toBe("This turn has had it.");
    expect(() => use(storyId, sarah(), SELF_RESTORATION, { choice: "frightened" })).toThrow("This turn has had it.");
    next(storyId);
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
  });

  it("frees a Monk from a spell that holds them by a charm: what rides on the charm goes with it", async () => {
    expect(ridersOf("Hypnotic Pattern", "charmed")).toEqual(["incapacitated", "speed"]);
    expect(ridersOf("Fear", "frightened")).toEqual(["panicked"]);
    // Being kept from acting does not stop what takes no action.
    expect(usableStill(SELF_RESTORATION)).toBe(true);
    expect(usableStill("rage")).toBe(false);
    people("monk", 10);
    const storyId = await brawl();
    cast(storyId, sam(), "Hypnotic Pattern", [sarah()]);
    expect(all(storyId, sarah())).toEqual(["Charmed", "Incapacitated"]);
    expect(vitalsNow(t.world, storyId, sarah()).speed).toBe(0);
    next(storyId);
    // Her turn ends with her will.
    next(storyId);
    expect(all(storyId, sarah())).toEqual([]);
    expect(vitalsNow(t.world, storyId, sarah()).speed).toBe(30);
  });

  it("does nothing for a Monk who is down, or one of level 9", async () => {
    people("monk", 10);
    const storyId = await brawl();
    leave("Poisoned", sarah());
    changeHitPoints(t.world, storyId, { action: "damage", personId: sarah(), amount: 70 }, quiet);
    expect(standingIn(t.world, storyId, sarah()).standing.state).toBe("dying");
    next(storyId);
    next(storyId);
    expect(state(storyId).messages.some((m) => m.dice?.use?.action === SELF_RESTORATION)).toBe(false);
    expect(cards(sarah())).toContain("Poisoned");
    changeHitPoints(t.world, storyId, { action: "heal", personId: sarah(), amount: 30 }, quiet);
    people("monk", 9);
    [1, 2, 3].forEach(() => next(storyId));
    expect(state(storyId).messages.some((m) => m.dice?.use?.action === SELF_RESTORATION)).toBe(false);
    expect(cards(sarah())).toContain("Poisoned");
  });
});
