// What a class lets somebody do is held to how far the book says it reaches, and a Paladin's aura is measured, in a
// fight on a map (docs/rulebook.md R221). Each distance is held against its own sentence in the rule book, then played.

import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AURA, AURA_CLEAR, AURA_MEASURED } from "../../src/shared/rulebook-aura.ts";
import { actionsOf, useAction, type ActionView, type Ask, type ClassState, type UseNow } from "../../src/shared/rulebook-classes.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import { inReach, reachSaid, type Reach, type Reaches } from "../../src/shared/rulebook-reach.ts";
import { ownReach } from "../../src/shared/rulebook-subplay.ts";
import { justNow } from "../../src/shared/rulebook-takes.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { aurasNow } from "../../src/server/rulebook/aura.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { setGoods } from "../../src/server/rulebook/goods.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { mendersNow } from "../../src/server/rulebook/menders.ts";
import { feetNow } from "../../src/server/rulebook/react.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = readdirSync("rulebooks/srd-5.2.1/sections")
  .map((f) => readFileSync(`rulebooks/srd-5.2.1/sections/${f}`, "utf8"))
  .join("\n")
  .replace(/\u2019/g, "'")
  .replace(/\*/g, "");

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 16, cha: 16 };
const who = (cls: string, level: number, more: Partial<ClassState> = {}): ClassState => ({ cls, level, sub: true, scores: SCORES, proficiency: 3, ...more });

/** One sentence of the book for each use that is held to a distance. */
const SAID: [string, number, Reach, string][] = [
  ["bardic-inspiration", 1, { feet: 60 }, "As a Bonus Action, you can inspire another creature within 60 feet of yourself who can see or hear you."],
  ["divine-spark-heal", 2, { feet: 30, sees: true }, "you point your Holy Symbol at another creature you can see within 30 feet of yourself and focus divine energy at it"],
  ["divine-spark-harm", 2, { feet: 30, sees: true }, "you point your Holy Symbol at another creature you can see within 30 feet of yourself and focus divine energy at it"],
  ["turn-undead", 2, { feet: 30 }, "Each Undead of your choice within 30 feet of you must make a Wisdom saving throw."],
  ["preserve-life", 3, { feet: 30 }, "Choose Bloodied creatures within 30 feet of yourself (which can include you), and divide those Hit Points among them."],
  ["potent-vitality", 14, { feet: 60 }, "you can give vitality to yourself or another creature within 60 feet of yourself"],
  ["lands-aid", 3, { feet: 70 }, "choose a point within 60 feet of yourself. Vitality-giving flowers and life-draining thorns appear for a moment in a 10-foot-radius Sphere centered on that point."],
  ["lay-on-hands", 1, { feet: 5, touch: true }, "As a Bonus Action, you can touch a creature (which could be yourself) and draw power from the pool of healing"],
  ["lay-on-hands-poison", 1, { feet: 5, touch: true }, "As a Bonus Action, you can touch a creature (which could be yourself) and draw power from the pool of healing"],
  ["restoring-touch", 14, { feet: 5, touch: true }, "When you use Lay On Hands on a creature, you can also remove one or more of the following conditions from the creature"],
  ["abjure-foes", 9, { feet: 60, sees: true }, "you can target a number of creatures equal to your Charisma modifier (minimum of one creature) that you can see within 60 feet of yourself."],
  ["intimidating-presence", 14, { feet: 30, around: true }, "each creature of your choice in a 30-foot Emanation originating from you must make a Wisdom saving throw"],
  ["superior-hunters-prey", 11, { feet: 30, sees: true }, "you can also deal that spell's extra damage to a different creature that you can see within 30 feet of the first creature."],
];
const CLS: Record<string, string> = { "bardic-inspiration": "bard", "lands-aid": "druid", "abjure-foes": "paladin", "intimidating-presence": "barbarian", "superior-hunters-prey": "ranger" };
const clsOf = (id: string): string => CLS[id] ?? (/hands|restoring/.test(id) ? "paladin" : "cleric");

const people = (...names: string[]) => names.map((name, i) => ({ personId: i + 1, name, hp: 10, max: 40, down: false, dead: false }));
const nowFor = (more: Partial<UseNow> = {}): UseNow =>
  ({ who: "Sam", personId: 1, left: { "channel-divinity": 2, "bardic-inspiration": 3, "lay-on-hands": 30, "wild-shape": 2, "abjure-foes": 1, "intimidating-presence": 1, focus: 5, "breath-weapon": 2, "holy-nimbus": 1 }, on: [], slots: [], people: people("Sam", "Sarah", "Walter"), lastHit: 0, ...more }) as UseNow;
/** A map that says only how far off everyone is, and keeps what it was asked. */
const map = (feet: Record<number, number>, asked: Reach[] = []): Reaches => ({
  far: (id, r) => {
    asked.push(r);
    return (feet[id] ?? 0) > r.feet ? `${id} is ${feet[id]} feet away.` : "";
  },
  caught: () => null,
});

describe("what the book says", () => {
  it.each(SAID)("%s from level %i", (id, level, reach, says) => {
    expect(book).toContain(says);
    const asked: Reach[] = [];
    const s = who(clsOf(id), level, { picks: { strikes: ["potent"], order: ["thaumaturge"], blessed: ["potent"] } });
    const view = actionsOf(s, nowFor({ reaches: map({}, asked) })).find((a) => a.id === id);
    // Improved Blessed Strikes is for whoever chose Potent Spellcasting, whose pick has a name of its own.
    if (!view) return expect(id).toBe("potent-vitality");
    expect(asked).toContainEqual(reach);
  });

  it("a blow turned away goes 5 feet, or 60 when it came from afar", () => {
    expect(book).toContain("choose a creature you can see within 5 feet of yourself if the attack was a melee attack or a creature you can see within 60 feet of yourself that isn't behind Total Cover if the attack was a ranged attack.");
    const struck = (how: "melee" | "ranged") => justNow([{ fight: { type: "start", turn: 2, round: 1, fighters: [] } as never }, { attack: { personId: 2, targetId: 1, hit: true, how }, answered: "Deflect Attacks" }], 1, () => undefined);
    expect(struck("melee")).toMatchObject({ deflected: true, turned: "melee" });
    expect(struck("ranged")).toMatchObject({ deflected: true, turned: "ranged" });
    for (const [how, feet] of [["melee", 5], ["ranged", 60]] as const) {
      const asked: Reach[] = [];
      actionsOf(who("monk", 5), nowFor({ reaches: map({}, asked), just: struck(how) }));
      expect(asked).toContainEqual({ feet, sees: true });
    }
  });

  it("a touch is a reach of 5 feet, and a Countercharm is heard 30 feet off", () => {
    expect(book).toContain("A creature has a reach of 5 feet unless a rule says otherwise.");
    expect(book).toContain("If you or a creature within 30 feet of you fails a saving throw");
  });
});

describe("who is left to choose from", () => {
  const asks: Ask[] = [{ kind: "target", label: "Who", self: false, others: true, first: 3 }, { kind: "choice", label: "What", options: [] }];
  const me = { personId: 1, who: "them" };
  const far = map({ 2: 20, 3: 40 }).far;

  it("nobody who is too far away, and whoever it is used by where that is allowed", () => {
    const at30 = inReach(asks, nowFor().people, me, { feet: 30 }, far);
    expect(at30).toEqual({ asks: [{ kind: "target", label: "Who", self: false, others: true, only: [2] }, asks[1]], beyond: ["Walter"], why: "" });
    // Everybody is near enough: the questions are as they were.
    expect(inReach(asks, nowFor().people, me, { feet: 60 }, far)).toEqual({ asks, beyond: [], why: "" });
    const share = inReach([{ kind: "share", label: "Each", total: 15 }], nowFor().people, me, { feet: 30 }, far);
    expect(share.asks).toEqual([{ kind: "share", label: "Each", total: 15, only: [1, 2] }]);
  });

  it("nobody at all, and then it says so in place of a question nobody can answer", () => {
    expect(inReach(asks, nowFor().people, me, { feet: 5, touch: true }, far)).toMatchObject({ beyond: ["Sarah", "Walter"], why: "Nobody is near enough to touch." });
    expect(inReach(asks, nowFor().people, me, { feet: 10, sees: true }, far).why).toBe("Nobody is within 10 feet of them where they can see them.");
    // Whoever does it can touch themself.
    expect(inReach([{ kind: "target", label: "Who", self: true, others: true }], nowFor().people, me, { feet: 5, touch: true }, far)).toMatchObject({ beyond: ["Sarah", "Walter"], why: "" });
  });

  it("is asked nothing where there is no map, and refuses whoever is named from too far away", () => {
    const bard = who("bard", 1);
    const plain = actionsOf(bard, nowFor()).find((a) => a.id === "bardic-inspiration")!;
    expect(plain.asks).toEqual([{ kind: "target", label: "Who is inspired", self: false, others: true }]);
    const now = nowFor({ reaches: map({ 3: 65 }) });
    expect(actionsOf(bard, now).find((a) => a.id === "bardic-inspiration")).toMatchObject({ why: "", beyond: ["Walter"], asks: [{ only: [2] }] });
    expect(useAction(bard, now, "bardic-inspiration", { target: 3 }, () => 1)).toEqual({ problem: "3 is 65 feet away." });
    expect(useAction(bard, now, "bardic-inspiration", { target: 2 }, () => 1)).toMatchObject({ action: "bardic-inspiration" });
  });

  it("the mark leaps from whoever was hit, and to somebody else", () => {
    const asked: Reach[] = [];
    const hit = { name: "Bow", targetId: 2, extras: ["mark"] };
    const now = nowFor({ reaches: map({}, asked), fight: { moved: false, covered: false, mine: true, done: { hits: [hit], used: [] } as never } });
    const s = who("ranger", 11);
    expect(useAction(s, now, "superior-hunters-prey", { target: 2 }, () => 3)).toEqual({ problem: "Sarah is who they hit. The mark leaps to a different creature." });
    expect(useAction(s, now, "superior-hunters-prey", { target: 3 }, () => 3)).toMatchObject({ total: 3 });
    expect(asked).toContainEqual({ feet: 30, sees: true, from: 2 });
  });
});

describe("a world's own subclass", () => {
  it("is held to the distance its words say, when that is counted from whoever uses it", () => {
    expect(reachSaid("A creature within 30 feet regains Hit Points.")).toEqual({ feet: 30 });
    expect(reachSaid("Each enemy within 10 feet of them is shaken.")).toEqual({ feet: 10 });
    expect(reachSaid("Someone within 60 feet of you, or within 15 feet.")).toEqual({ feet: 60 });
    expect(reachSaid("A creature they touch is free of it.")).toEqual({ feet: 5, touch: true });
    // From somebody else: how far off the first of them may be it does not say.
    expect(reachSaid("Another creature within 5 feet of the target is hurt too.")).toBeUndefined();
    expect(reachSaid("They shine for 20 feet around.")).toBeUndefined();
  });

  it("or to the number its file gives, and to none for what is used on themself or says 0", () => {
    const says = "A creature within 30 feet.";
    expect(ownReach({ says, who: "other" })).toEqual({ feet: 30 });
    expect(ownReach({ says, who: "many", within: 90 })).toEqual({ feet: 90 });
    expect(ownReach({ says, who: "any", within: 0 })).toBeUndefined();
    expect(ownReach({ says })).toBeUndefined();
  });
});

describe("in a fight on a map", () => {
  let t: TestApp;
  let storyId: number;
  let sam: number;
  let sarah: number;
  let walter: number;
  let callum: number;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
  const vitals = (initiative: number, hpMax = 60) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const plain = { scores: { ...SCORES, wis: 10 }, proficiency: 2, attacks: [fists] };

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 9;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
    [sam, sarah, walter, callum] = ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"].map((n) => personId(t.world, n)) as [number, number, number, number];
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  type Places = Partial<Record<"sam" | "sarah" | "walter" | "callum", Square>>;
  const put = (places: Places): void => {
    const ids = { sam, sarah, walter, callum };
    const stands = Object.entries(places).map(([k, at]) => ({ personId: ids[k as keyof Places], size: "medium" as const, ...at }));
    const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands } };
    t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
  };
  /** Sam has a class, with Sarah at their side; Walter and Callum fight them. Sam goes first. */
  const begin = async (cls: string, level: number, places: Places, more: { species?: string; born?: object; ground?: string; also?: { cls: string; level: number }[] } = {}): Promise<void> => {
    setSheet(t.world, sam, {
      scores: SCORES,
      proficiency: 3,
      vitals: vitals(9),
      attacks: [fists],
      character: { cls: `class:${cls}`, level, species: more.species ?? null, background: null, ...(more.born ? { born: more.born } : {}), ...(more.also ? { also: more.also.map((a) => ({ cls: `class:${a.cls}`, level: a.level, choices: { method: "own", scores: SCORES, subclass: true } })), order: [...Array<string>(level).fill(`class:${cls}`), ...more.also.flatMap((a) => Array<string>(a.level).fill(`class:${a.cls}`))] } : {}), choices: { method: "own", scores: SCORES, subclass: true } },
    } as never);
    setSheet(t.world, sarah, { ...plain, vitals: vitals(5) } as never);
    setSheet(t.world, walter, { ...plain, vitals: vitals(3) } as never);
    setSheet(t.world, callum, { ...plain, vitals: vitals(1) } as never);
    storyId = await startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
    fightDo(t.world, storyId, { do: "start", ground: more.ground ?? "open", fighters: [[sam, "with"], [sarah, "with"], [walter, "against"], [callum, "against"]].map(([personId, side]) => ({ personId, side, surprised: false })) } as never, quiet);
    put({ sam: { x: 1, y: 8 }, sarah: { x: 1, y: 9 }, walter: { x: 2, y: 8 }, callum: { x: 2, y: 9 }, ...places });
  };
  const action = (id: string): ActionView => usesView(t.world, storyId).find((u) => u.personId === sam)!.actions.find((a) => a.id === id)!;
  const use = (id: string, more: Record<string, unknown>): DiceRoll => useFeature(t.world, storyId, { personId: sam, action: id, ...more }, quiet);
  const left = (id: string): number => usesView(t.world, storyId).find((u) => u.personId === sam)!.counted.find((c) => c.id === id)!.left;
  const hp = (id: number): number => standingIn(t.world, storyId, id).standing.hp;
  const inAura = (): number[] => aurasNow(t.world, storyId).flatMap((a) => [...a.in]);

  it("Lay On Hands is a touch: it goes to nobody across the field, and nothing of the pool is spent on trying", async () => {
    await begin("paladin", 5, { sarah: { x: 5, y: 8 } });
    expect(action("lay-on-hands")).toMatchObject({ why: "", beyond: ["Sarah"], asks: [{ kind: "target", only: [sam, walter, callum] }, { kind: "amount" }] });
    expect(() => use("lay-on-hands", { target: sarah, amount: 5 })).toThrow("Sarah is 20 feet away, too far to touch. Walk up first.");
    expect(left("lay-on-hands")).toBe(25);
    put({ sarah: { x: 2, y: 7 } });
    expect(action("lay-on-hands").beyond).toBeUndefined();
    use("lay-on-hands", { target: sarah, amount: 5 });
    expect(left("lay-on-hands")).toBe(20);
  });

  it("somebody of two classes reaches by the level in the class a feature is of, and what they carry is offered once", async () => {
    // Level 18 altogether, and a Paladin of level 6: their aura is the 10 feet of that.
    await begin("fighter", 12, { sam: { x: 2, y: 8 }, sarah: { x: 5, y: 8 }, walter: { x: 9, y: 8 }, callum: { x: 9, y: 9 } }, { also: [{ cls: "paladin", level: 6 }] });
    expect(inAura()).toEqual([]);
    expect(action("lay-on-hands").beyond).toEqual(["Sarah", "Walter Brask", "Callum Reyes"]);
    put({ sarah: { x: 4, y: 8 } });
    expect(inAura()).toEqual([sarah]);
    setGoods(t.world, sam, "a Potion of Healing");
    expect(usesView(t.world, storyId).find((u) => u.personId === sam)!.actions.filter((a) => a.name === "Potion of Healing")).toHaveLength(1);
    const potion = usesView(t.world, storyId).find((u) => u.personId === sam)!.actions.find((a) => a.name === "Potion of Healing")!;
    expect(use(potion.id, { target: sam }).use).toMatchObject({ action: potion.id });
    expect(() => use(potion.id, { target: sam })).toThrow("They do not carry that, or nobody needs it now.");
  });

  it("a Bardic Inspiration carries 60 feet and no farther", async () => {
    await begin("bard", 5, { sarah: { x: 14, y: 8 } });
    expect(feetNow(t.world, storyId, sam, sarah)).toBe(65);
    expect(() => use("bardic-inspiration", { target: sarah })).toThrow("Sarah is 65 feet away, and this reaches 60 feet.");
    put({ sarah: { x: 13, y: 8 } });
    expect(use("bardic-inspiration", { target: sarah }).use).toMatchObject({ action: "bardic-inspiration" });
  });

  it("a Divine Spark goes to somebody in sight, within 30 feet, and not past something solid", async () => {
    await begin("cleric", 5, { walter: { x: 8, y: 8 }, callum: { x: 7, y: 9 } });
    expect(action("divine-spark-harm").beyond).toEqual(["Walter Brask"]);
    expect(() => use("divine-spark-harm", { target: walter, choice: "Radiant" })).toThrow("Walter Brask is 35 feet away, and this reaches 30 feet.");
    use("divine-spark-harm", { target: callum, choice: "Radiant" });
    expect(hp(callum)).toBeLessThan(60);
    const card = BOOK_CONDITIONS.find((c) => c.name === "Blinded")!;
    giveCondition(t.world, { ...card, cause: "", target: "", how: "", strength: 1, seen: "open" } as never, { personId: sam, origin: "player", since: "" });
    expect(action("divine-spark-harm").why).toBe("Nobody is within 30 feet of them where they can see them.");
    // What is not held to being seen still reaches them.
    expect(action("preserve-life").beyond).toEqual(["Walter Brask"]);
  });

  it("something solid in between stops what has to be seen, touched or spread around them", async () => {
    // A wall two squares wide stands between them in the yard.
    await begin("cleric", 5, { sam: { x: 10, y: 7 }, sarah: { x: 9, y: 7 }, walter: { x: 13, y: 7 }, callum: { x: 10, y: 9 } }, { ground: "yard" });
    expect(() => use("divine-spark-harm", { target: walter, choice: "Radiant" })).toThrow("Something solid stands between Sam Calloway and Walter Brask.");
    expect(action("divine-spark-harm").beyond).toEqual(["Walter Brask"]);
  });

  it("Preserve Life is shared among those within 30 feet, and refuses a share for anybody farther", async () => {
    await begin("cleric", 5, { sarah: { x: 9, y: 8 } });
    expect(action("preserve-life").asks).toEqual([{ kind: "share", label: "Hit Points for each", total: 25, only: [sam, walter, callum] }]);
    expect(() => use("preserve-life", { share: [{ personId: sarah, amount: 5 }] })).toThrow("Sarah is 40 feet away");
  });

  it("a Dragonborn's breath catches everyone who stands in it, friend or foe, and nobody it cannot reach", async () => {
    expect(book).toContain("Each creature in that area must make a Dexterity saving throw");
    await begin("fighter", 5, { sam: { x: 2, y: 8 }, sarah: { x: 4, y: 8 }, walter: { x: 5, y: 8 }, callum: { x: 2, y: 12 } }, { species: "species:dragonborn", born: { ancestry: "blue" } });
    // Walter and Callum are on two sides of them: no Cone has both.
    expect(() => use("breath-weapon", { choice: "cone", targets: [walter, callum] })).toThrow("It is a 15-foot Cone, and from where Sam Calloway stands none catches Walter Brask and Callum Reyes together.");
    expect(left("breath-weapon")).toBe(3);
    const made = use("breath-weapon", { choice: "line", targets: [walter] });
    // Sarah stands between them, in the Line.
    expect(made.use!.saves!.map((x) => x.targetId).sort()).toEqual([sarah, walter].sort());
    put({ callum: { x: 9, y: 8 } });
    expect(action("breath-weapon").beyond).toEqual(["Callum Reyes"]);
  });

  it("Land's Aid is one Sphere of 10 feet: whoever it heals and whoever it hurts have to fit in it", async () => {
    await begin("druid", 5, { sarah: { x: 6, y: 8 }, walter: { x: 8, y: 8 }, callum: { x: 14, y: 8 } });
    expect(() => use("lands-aid", { target: sarah, targets: [walter, callum] })).toThrow("It is a 10-foot-radius Sphere within 60 feet, and from where Sam Calloway stands none catches Sarah, Walter Brask and Callum Reyes all at once.");
    const made = use("lands-aid", { target: sarah, targets: [walter] });
    expect(made.use!.saves!.map((x) => x.targetId)).toEqual([walter]);
  });

  it("a Paladin's aura is where they stand: an ally has its bonus from the step that takes them in to the one that takes them out", async () => {
    await begin("paladin", 6, { sarah: { x: 4, y: 8 } });
    const save = (id: number): string => rollCheckNow(t.world, storyId, { personId: id, kind: "save", ability: "wis", dc: 10 }, quiet).check!.because.join(" ");
    expect(inAura()).toEqual([]);
    expect(save(sarah)).not.toContain("Aura of Protection");
    put({ sarah: { x: 3, y: 8 } });
    expect(inAura()).toEqual([sarah]);
    expect(save(sarah)).toContain("Aura of Protection (Sam Calloway): +3.");
    // Walter stands as near, and fights them.
    expect(save(walter)).not.toContain("Aura of Protection");
    expect(usesView(t.world, storyId).find((u) => u.personId === sam)!.on).toEqual([{ id: AURA, name: "Aura of Protection", note: "Sarah stands in it" }]);
    for (const id of [AURA, AURA_CLEAR]) expect(action(id).why).toBe(AURA_MEASURED);
    expect(() => use(AURA, { targets: [sarah] })).toThrow(AURA_MEASURED);
  });

  it("the aura reaches 30 feet from level 18, and something solid stops it", async () => {
    await begin("paladin", 18, { sam: { x: 1, y: 8 }, sarah: { x: 7, y: 8 } });
    expect(inAura()).toEqual([sarah]);
    put({ sarah: { x: 8, y: 8 } });
    expect(inAura()).toEqual([]);
  });
  it("a wall between them keeps an ally out of it", async () => {
    await begin("paladin", 18, { sam: { x: 10, y: 7 }, sarah: { x: 13, y: 7 }, walter: { x: 2, y: 2 }, callum: { x: 3, y: 2 } }, { ground: "yard" });
    expect(inAura()).toEqual([]);
    put({ sarah: { x: 11, y: 11 } });
    expect(inAura()).toEqual([sarah]);
  });

  it("what was said of the aura counts where there is no map, and again once the fight is off it", async () => {
    await begin("paladin", 6, { sarah: { x: 9, y: 8 } });
    expect(inAura()).toEqual([]);
    offMap(t.world, storyId);
    use(AURA, { targets: [sarah] });
    expect(inAura()).toEqual([sarah]);
    // Lay On Hands is for whoever the player says, too.
    expect(action("lay-on-hands").beyond).toBeUndefined();
  });

  it("a Countercharm is offered to an ally within 30 feet of the Bard, and to none farther off", async () => {
    await begin("bard", 7, { sarah: { x: 7, y: 8 } });
    const ways = (): string[] => mendersNow(t.world, storyId, sarah).map((m) => m.id);
    expect(ways()).toContain("countercharm");
    put({ sarah: { x: 8, y: 8 } });
    expect(ways()).not.toContain("countercharm");
    expect(mendersNow(t.world, storyId, sam).map((m) => m.id)).toContain("countercharm");
  });

  it("a patron rewards an enemy's fall anywhere by the Warlock's own hand, and within 10 feet by another's", async () => {
    expect(book).toContain("You also gain this benefit if someone else reduces an enemy within 10 feet of you to 0 Hit Points.");
    await begin("warlock", 3, { sarah: { x: 9, y: 8 }, walter: { x: 10, y: 8 } });
    const fall = (by: number, whom: number): void => {
      const up = { hp: 5, max: 60, temp: 0, state: "up", successes: 0, failures: 0, spared: false };
      const data = { label: "", sides: 20, rolled: 15, bonus: 5, total: 20, attack: { dice: [15], mode: "normal", bonus: 5, penalty: 0, ac: 12, personId: by, targetId: whom, hit: true, how: "melee", name: "Fists", damage: [], because: [], extras: [] }, book: { type: "damage", personId: whom, who: "x", amount: 9, taken: 9 }, stood: { before: up, after: { ...up, hp: 0, state: "dead" } } };
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They fall.", data: data as never });
    };
    fall(sarah, walter);
    expect(action("dark-ones-blessing").why).toBe("Walter Brask is 45 feet away, and this reaches 10 feet.");
    fall(sam, walter);
    expect(action("dark-ones-blessing").why).toBe("");
    fall(callum, sarah);
    expect(action("dark-ones-blessing").why).toBe("It is for an enemy who falls, and that was none of theirs.");
    fall(sarah, callum);
    expect(action("dark-ones-blessing").why).toBe("");
  });

  it("somebody of the party who acts by themselves walks up first, and is not stopped by who is too far", async () => {
    await begin("fighter", 3, { sam: { x: 2, y: 2 }, sarah: { x: 2, y: 8 }, walter: { x: 16, y: 14 }, callum: { x: 17, y: 14 } });
    const own = (cls: string, level: number): void =>
      void setSheet(t.world, sarah, { scores: SCORES, proficiency: 2, vitals: vitals(5), attacks: [fists], character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores: SCORES } } } as never);
    const plays = (): string[] => {
      const before = t.world.listMessages(storyId).length;
      fightDo(t.world, storyId, { do: "play" } as never, quiet);
      return t.world.listMessages(storyId).slice(before).map((m) => m.text);
    };
    own("paladin", 3);
    changeHitPoints(t.world, storyId, { personId: sam, action: "damage", amount: 55 }, quiet);
    fightDo(t.world, storyId, { do: "next" } as never, quiet);
    const healed = plays();
    expect(healed.some((l) => l.includes("lays their hands on Sam Calloway"))).toBe(true);

    // A Bard whose only friend is out of earshot keeps the die, and their turn goes on.
    own("bard", 3);
    put({ sam: { x: 1, y: 1 }, sarah: { x: 16, y: 13 }, walter: { x: 16, y: 14 }, callum: { x: 17, y: 14 } });
    for (let n = 0; n < 3; n++) fightDo(t.world, storyId, { do: "next" } as never, quiet);
    const turn = plays();
    expect(turn.some((l) => l.includes("Bardic Inspiration"))).toBe(false);
    expect(turn.some((l) => l.startsWith("Attack roll for Sarah"))).toBe(true);
    expect(usesView(t.world, storyId).find((u) => u.personId === sarah)!.counted.find((c) => c.id === "bardic-inspiration")!.left).toBe(3);
  });

  it("how high up somebody is counts as far as the squares do", async () => {
    await begin("paladin", 6, { sarah: { x: 2, y: 7 } });
    setSheet(t.world, callum, { ...plain, vitals: vitals(1) } as never);
    expect(feetNow(t.world, storyId, sam, sarah)).toBe(5);
    const up: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives: [{ what: "aloft", personId: sarah, who: "Sarah", by: sarah, source: "Levitate", until: "minute", amount: 20 }] } as never;
    t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "Sarah rises.", data: up });
    expect(feetNow(t.world, storyId, sam, sarah)).toBe(20);
    expect(inAura()).toEqual([]);
    expect(() => use("lay-on-hands", { target: sarah, amount: 1 })).toThrow("Sarah is 20 feet away, too far to touch. Walk up first.");
  });
});
