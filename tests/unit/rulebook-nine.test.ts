// The two Eldritch Invocations the app still left to the player (docs/rulebook.md R93): Lifedrinker, a tick beside an
// attack with the pact weapon that can spend a Hit Point Die, and Gift of the Protectors, a page of names that keeps
// whoever is on it at 1 Hit Point once. Each rule is held against its own sentence in the rule book, then played in
// a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { AttackRoll } from "../../src/shared/rulebook-attack.ts";
import { CLASS_KEYS, CLASS_NOTES, ENDURE, featuresAt, resourcesOf, type ClassState, type UsesView } from "../../src/shared/rulebook-classes.ts";
import { applyEvent, enduredBy, endures, eventLine, eventNumbers, freshStanding, noneEndured, onceEndured, type BookEvent, type Standing } from "../../src/shared/rulebook-full.ts";
import { ONCE_A_TURN, heldTicks } from "../../src/shared/rulebook-hits.ts";
import { PAGE, PAGE_ERASE, PAGE_WRITE, cannotWrite, hasPage, pageNames, pageRoom } from "../../src/shared/rulebook-page.ts";
import { INVOCATIONS } from "../../src/shared/rulebook-picks.ts";
import { hitDiceGone, type RestRoll } from "../../src/shared/rulebook-rest.ts";
import { LIFEDRINKER, LIFEDRINKER_HEAL, LIFEDRINKER_KINDS, hitDiceOf, strikeOf, strikeTicks } from "../../src/shared/rulebook-strikes.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, hitDiceSpentIn, pagesNow, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { restView, takeRest } from "../../src/server/rulebook/rest.ts";
import { turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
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
const invocation = (name: string): string => words(`classes/warlock/eldritch-invocation-options/${name}`);

const SCORES = { str: 10, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const BLADE = "pact-of-the-blade";
const TOME = "pact-of-the-tome";
const PICKS = { invocations: [BLADE, LIFEDRINKER, TOME, PAGE, "thirsting-blade"], "pact-weapon": ["weapon:longsword"], "pact-damage": ["own"] };
const warlock = (level: number, picks: Record<string, string[]> = PICKS): ClassState => ({ cls: "class:warlock", level, sub: false, scores: SCORES, proficiency: 4, picks });
const ids = (s: ClassState, scene: Parameters<typeof strikeTicks>[3]): string[] => strikeTicks(s, [], "melee", scene).map((x) => x.id);

describe("the book's words", () => {
  it("make Lifedrinker a die of damage once a turn with the pact weapon, and a Hit Point Die they can spend", () => {
    const says = invocation("lifedrinker");
    expect(says).toContain("Prerequisite: Level 9+ Warlock, Pact of the Blade Invocation");
    expect(says).toContain(
      "Once per turn when you hit a creature with your pact weapon, you can deal an extra 1d6 Necrotic, Psychic, or Radiant damage (your choice) to the creature, and you can expend one of your Hit Point Dice to roll it and regain a number of Hit Points equal to the roll plus your Constitution modifier (minimum of 1 Hit Point).",
    );
    expect(LIFEDRINKER_KINDS).toEqual(["Necrotic", "Psychic", "Radiant"]);
    expect(ONCE_A_TURN[LIFEDRINKER]).toBe("Lifedrinker");
    const kept = INVOCATIONS.find((i) => i.id === LIFEDRINKER)!;
    expect(kept).toMatchObject({ from: 9, needs: BLADE });
    expect(kept.does).toMatch(/Two ticks beside the attack: the app rolls both, spends the die on a hit and holds it to once a turn\.$/);
  });

  it("make Gift of the Protectors a page of names that leaves one of them at 1 Hit Point, once before a Long Rest", () => {
    const says = invocation("gift-of-the-protectors");
    expect(says).toContain("Prerequisite: Level 9+ Warlock, Pact of the Tome Invocation");
    expect(says).toContain("With your permission, a creature can take an action to write its name on that page, which can contain a number of names equal to your Charisma modifier (minimum of one name).");
    expect(says).toContain("When any creature whose name is on the page is reduced to 0 Hit Points but not killed outright, the creature magically drops to 1 Hit Point instead. Once this magic is triggered, no creature can benefit from it until you finish a Long Rest.");
    expect(says).toContain("As a Magic action, you can erase a name on the page by touching it.");
    // The book it is a page of is gone with its Warlock.
    expect(invocation(TOME)).toContain("The book disappears if you conjure another book with this feature or if you die.");
    const kept = INVOCATIONS.find((i) => i.id === PAGE)!;
    expect(kept).toMatchObject({ from: 9, needs: TOME });
    expect(kept.does).toMatch(/Names are written and erased under Features, as many as their Charisma modifier, and the app answers the blow\.$/);
  });

  it("leave no Warlock feature of any level marked as the player's but the Epic Boon", () => {
    const left = featuresAt("warlock", 20, true).filter((f) => f.ways.includes("yours")).map((f) => f.name);
    expect(left).toEqual(["Epic Boon"]);
    expect(CLASS_NOTES.warlock.own.find((f) => f.name === "Eldritch Invocations")!.ways).toEqual(["choice", "roll", "counted"]);
    // Nothing of levels 1 to 5 is the player's to call in any class.
    expect(CLASS_KEYS.flatMap((key) => featuresAt(key, 5, true).filter((f) => f.ways.includes("yours")))).toEqual([]);
  });
});

describe("Lifedrinker's ticks", () => {
  const scene = { attack: "Longsword", hitDice: 9 };

  it("are offered to a Warlock of level 9 with both invocations, for the pact weapon alone", () => {
    const ticks = strikeTicks(warlock(9), [], "melee", scene);
    expect(ticks.map((x) => x.id)).toEqual([LIFEDRINKER, LIFEDRINKER_HEAL]);
    // The damage costs nothing, so it starts ticked; the Hit Point Die is theirs to decide.
    expect(ticks[0]).toMatchObject({ name: "Lifedrinker", start: true, kinds: ["Necrotic", "Psychic", "Radiant"] });
    expect(ticks[1]).toMatchObject({ name: "Lifedrinker: spend a Hit Point Die", start: false });
    expect(ticks[1]!.says).toMatch(/9 left\.$/);
    expect(ids(warlock(8), scene)).toEqual([]);
    expect(ids(warlock(9), { ...scene, attack: "Dagger" })).toEqual([]);
    expect(ids(warlock(9, { ...PICKS, invocations: [LIFEDRINKER] }), scene)).toEqual([]);
    expect(ids(warlock(9, { ...PICKS, invocations: [BLADE] }), scene)).toEqual([]);
    expect(ids({ ...warlock(9), cls: "class:fighter" }, scene)).toEqual([]);
  });

  it("offer no Hit Point Die when none is left, and offer one where the screen was not told how many", () => {
    expect(ids(warlock(9), { ...scene, hitDice: 0 })).toEqual([LIFEDRINKER]);
    expect(ids(warlock(9), { attack: "Longsword" })).toEqual([LIFEDRINKER, LIFEDRINKER_HEAL]);
    expect(hitDiceOf({ rest: [{ personId: 3, hitDice: { left: 4 } }] }, 3)).toEqual({ hitDice: 4 });
    expect(hitDiceOf({ rest: [{ personId: 3, hitDice: null }] }, 3)).toEqual({ hitDice: 0 });
    expect(hitDiceOf({}, 3)).toEqual({});
  });

  it("add one d6 of the type chosen, and mark the hit as one that drinks only with both ticks", () => {
    const ctx = { how: "melee" as const, kind: "Slashing" as const, targetHurt: false, ...scene };
    const plain = strikeOf(warlock(9), [], [LIFEDRINKER], ctx);
    expect(plain.damage).toEqual([{ count: 1, sides: 6, plus: 0, kind: "Necrotic" }]);
    expect(plain.damageWhy).toEqual(["Lifedrinker: 1d6 Necrotic damage more."]);
    expect(plain.drink).toBeUndefined();
    const both = strikeOf(warlock(9), [], [`${LIFEDRINKER}:Radiant`, LIFEDRINKER_HEAL], ctx);
    expect(both.damage).toEqual([{ count: 1, sides: 6, plus: 0, kind: "Radiant" }]);
    expect(both.drink).toBe(true);
    // A type it does not offer is the first one, and the die alone is nothing.
    expect(strikeOf(warlock(9), [], [`${LIFEDRINKER}:Fire`], ctx).damage[0]).toMatchObject({ kind: "Necrotic" });
    expect(strikeOf(warlock(9), [], [LIFEDRINKER_HEAL], ctx)).toMatchObject({ damage: [], damageWhy: [] });
    expect(strikeOf(warlock(9), [], [LIFEDRINKER_HEAL], ctx).drink).toBeUndefined();
  });

  it("are held to once a turn in a fight, the Hit Point Die going with the damage", () => {
    const at = { fighting: true, mine: true, attacked: true, reckless: false, strength: false };
    expect(heldTicks([`${LIFEDRINKER}:Psychic`, LIFEDRINKER_HEAL], { ...at, used: [] })).toEqual({ ticks: [`${LIFEDRINKER}:Psychic`, LIFEDRINKER_HEAL], why: [] });
    expect(heldTicks([`${LIFEDRINKER}:Psychic`, LIFEDRINKER_HEAL], { ...at, used: [LIFEDRINKER] })).toEqual({ ticks: [], why: ["Lifedrinker was left out: it is once a turn, and this turn has had it."] });
    // Outside a fight there are no turns to hold it to.
    expect(heldTicks([LIFEDRINKER], { ...at, fighting: false, used: [LIFEDRINKER] }).ticks).toEqual([LIFEDRINKER]);
  });

  it("count a Hit Point Die spent outside a rest with those a Short Rest spent, until a Long Rest", () => {
    const rest = (kind: "short" | "long", dice: number[], who = 1): { rest: RestRoll } => ({ rest: { kind, people: [who], results: [{ personId: who, name: "", dice, die: 8, con: 0, diceLeft: 0, diceOf: 0 }] } });
    const drank = (who = 1) => ({ use: { personId: who, hitDice: 1 } });
    expect(hitDiceGone([], 1)).toBe(0);
    expect(hitDiceGone([drank(), rest("short", [3, 4]), drank()], 1)).toBe(4);
    expect(hitDiceGone([drank(2), rest("short", [3], 2)], 1)).toBe(0);
    expect(hitDiceGone([drank(), rest("long", []), drank()], 1)).toBe(1);
    // Somebody else's Long Rest gives theirs back and nobody else's.
    expect(hitDiceGone([drank(), rest("long", [], 2)], 1)).toBe(1);
    // A use that spent none says nothing of it.
    expect(hitDiceGone([{ use: { personId: 1 } }], 1)).toBe(0);
  });
});

describe("the page of names", () => {
  const blow = (taken: number, more: Partial<Extract<BookEvent, { type: "damage" }>> = {}): BookEvent => ({
    type: "damage",
    personId: 1,
    who: "Sarah",
    amount: taken,
    kind: "Slashing",
    taken,
    crit: false,
    knockOut: false,
    max: 20,
    fate: "saves",
    because: [],
    page: { by: 7, who: "Sam Calloway" },
    ...more,
  });
  const at = (hp: number, more: Partial<Standing> = {}): Standing => ({ ...freshStanding(20), hp, ...more });

  it("is a Warlock's of level 9 with both invocations, and holds as many names as their Charisma modifier, at least one", () => {
    expect(hasPage(warlock(9))).toBe(true);
    expect(hasPage(warlock(8))).toBe(false);
    expect(hasPage(warlock(9, { invocations: [PAGE] }))).toBe(false);
    expect(hasPage(warlock(9, { invocations: [TOME] }))).toBe(false);
    expect(hasPage({ ...warlock(9), cls: "class:wizard" })).toBe(false);
    expect(hasPage(null)).toBe(false);
    expect(pageRoom(warlock(9))).toBe(3);
    expect(pageRoom({ scores: { ...SCORES, cha: 8 } })).toBe(1);
    // Its magic is counted: one use, back with a Long Rest. A Warlock without it counts nothing of the kind.
    expect(resourcesOf(warlock(9)).find((r) => r.id === PAGE)).toMatchObject({ name: "Gift of the Protectors", max: 1, back: "long" });
    expect(resourcesOf(warlock(8)).some((r) => r.id === PAGE)).toBe(false);
  });

  it("is read back from the uses that wrote a name and erased one, in the order they were written", () => {
    const wrote = (by: number, who: number) => ({ use: { personId: by, page: { wrote: who } } });
    const erased = (by: number, who: number) => ({ use: { personId: by, page: { erased: who } } });
    expect(pageNames([])).toEqual(new Map());
    expect(pageNames([wrote(7, 1), wrote(7, 2), wrote(9, 1), { use: { personId: 7 } }, {}])).toEqual(new Map([[7, [1, 2]], [9, [1]]]));
    expect(pageNames([wrote(7, 1), wrote(7, 2), erased(7, 1), wrote(7, 3)]).get(7)).toEqual([2, 3]);
    // A name is on a page once.
    expect(pageNames([wrote(7, 1), wrote(7, 1)]).get(7)).toEqual([1]);
    expect(cannotWrite(2, [1], { personId: 1, name: "Sarah" })).toBe("Sarah's name is on the page already.");
    expect(cannotWrite(2, [1, 3], { personId: 2, name: "Walter Brask" })).toBe("The page holds 2 names, and it is full. Erase one first.");
    expect(cannotWrite(1, [3], { personId: 2, name: "Walter Brask" })).toBe("The page holds one name, and it is full. Erase one first.");
    expect(cannotWrite(2, [1], { personId: 2, name: "Walter Brask" })).toBe("");
  });

  it("answers the blow that would bring them to 0 Hit Points, and no blow that kills outright or knocks out", () => {
    expect(endures(at(8), blow(8))).toBe(true);
    expect(applyEvent(at(8), blow(15))).toMatchObject({ hp: 1, state: "up" });
    expect(endures(at(8), blow(7))).toBe(false);
    // Massive Damage kills outright: what is left over is their Hit Point maximum or more.
    expect(endures(at(8), blow(28))).toBe(false);
    expect(endures(at(8), blow(15, { knockOut: true }))).toBe(false);
    expect(endures(at(0, { state: "dying" }), blow(3))).toBe(false);
    // Without the mark the same blow drops them.
    const { page: _none, ...bare } = blow(15) as Extract<BookEvent, { type: "damage" }>;
    expect(applyEvent(at(8), bare)).toMatchObject({ hp: 0, state: "dying" });
  });

  it("is spent before their own Relentless Endurance, which is kept", () => {
    expect(enduredBy(at(8), blow(15))).toBe("page");
    expect(enduredBy(at(8), blow(15, { endure: true }))).toBe("page");
    const { page: _none, ...orc } = blow(15, { endure: true }) as Extract<BookEvent, { type: "damage" }>;
    expect(enduredBy(at(8), orc)).toBe("own");
    expect(enduredBy(at(8), blow(3))).toBeNull();
  });

  it("answers once inside a line that hurts several of the names on it", () => {
    const seen = noneEndured();
    const first = onceEndured(seen, at(8), blow(15));
    expect(first).toHaveProperty("page");
    expect([...seen.pages]).toEqual([7]);
    // The second name on the same page goes without, and falls.
    const second = onceEndured(seen, at(8), blow(15, { personId: 2, who: "Walter Brask" }));
    expect(second).not.toHaveProperty("page");
    expect(applyEvent(at(8), second)).toMatchObject({ hp: 0, state: "dying" });
    // Another Warlock's page is its own magic.
    expect(onceEndured(seen, at(8), blow(15, { personId: 3, page: { by: 9, who: "Dawn Reyes" } }))).toHaveProperty("page");
    // An Orc on a spent page still has what is their own, once.
    const orc = onceEndured(seen, at(8), blow(15, { personId: 4, endure: true }));
    expect(orc).toMatchObject({ endure: true });
    expect(orc).not.toHaveProperty("page");
    expect([...seen.own]).toEqual([4]);
    expect(onceEndured(seen, at(1), blow(15, { personId: 4, endure: true }))).not.toHaveProperty("endure");
    // A blow the page does not answer leaves its magic for the next one of the line.
    const fresh = noneEndured();
    expect(onceEndured(fresh, at(8), blow(3))).toHaveProperty("page");
    expect(fresh.pages.size).toBe(0);
    expect(onceEndured(fresh, at(8), { type: "heal", personId: 1, who: "Sarah", amount: 3, max: 20 })).toMatchObject({ type: "heal" });
  });

  it("says whose book held them, for the narrator and for the player's screen", () => {
    const e = blow(15);
    const stood = { before: at(8), after: applyEvent(at(8), e), max: 20 };
    expect(eventLine(e, stood)).toBe(
      "Sarah takes Slashing damage: a grave hurt. It should have brought Sarah down, and it does not: their name is written in Sam Calloway's Book of Shadows, and its magic holds them at the last of their strength, once until Sam Calloway has had a long rest. Sarah is now Bloodied: badly hurt.",
    );
    expect(eventNumbers(e, stood)).toBe("15 damage. Gift of the Protectors: 1 Hit Point instead of 0, and the page's magic is spent until Sam Calloway finishes a Long Rest. 1 of 20 Hit Points");
    // The Warlock's own name on their own page.
    const own = blow(15, { personId: 7, who: "Sam Calloway" });
    expect(eventLine(own, { before: at(8), after: applyEvent(at(8), own), max: 20 })).toContain("their name is written in their own Book of Shadows, and its magic holds them at the last of their strength, once until they have had a long rest.");
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const lastLine = (storyId: number) => state(storyId).messages.at(-1)!;
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const standing = (storyId: number, who: number): Standing => standingIn(t.world, storyId, who).standing;
  const hurt = (storyId: number, who: number, amount: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, quiet);
  const heal = (storyId: number, who: number, amount: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "heal", personId: who, amount }, quiet);
  const view = (storyId: number): UsesView => usesView(t.world, storyId).find((u) => u.personId === sam())!;
  const left = (storyId: number, id: string): number => view(storyId).counted.find((c) => c.id === id)!.left;
  const diceLeft = (storyId: number): number => restView(t.world, storyId).find((p) => p.personId === sam())!.hitDice!.left;
  const use = (storyId: number, input: Record<string, unknown>): DiceRoll => useFeature(t.world, storyId, { personId: sam(), ...input }, quiet);
  const vitals = (hpMax: number, initiative: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const longsword = { name: "Longsword", reach: "melee" as const, span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" as const }], rider: "Pact weapon, made with their Charisma." };
  const dagger = { name: "Dagger", reach: "melee" as const, span: "reach 5 ft.", bonus: 6, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" as const }], rider: "" };
  /** Sam, a Warlock of level 9 with nine d8 Hit Point Dice and 60 Hit Points; Sarah with 40, who makes Death Saving Throws; Walter with Hit Points to spare. */
  const people = (picks: Record<string, string[]> = PICKS, more: { species?: string } = {}): void => {
    setSheet(t.world, sam(), {
      remade: true,
      scores: SCORES,
      proficiency: 4,
      vitals: vitals(60, 9, { hitDice: { count: 9, die: 8 } }),
      attacks: [longsword, dagger],
      casting: { ability: "cha", level: 9, slots: [], pact: { count: 2, level: 5 }, spells: [{ name: "Eldritch Blast" }, { name: "Hex" }] },
      character: { cls: "class:warlock", level: 9, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks, cantrips: ["Eldritch Blast"], spells: ["Hex"] } },
    } as never);
    setSheet(t.world, sarah(), {
      vitals: vitals(40, 5, { deathSaves: true }),
      attacks: [fists],
      ...(more.species ? { scores: SCORES, proficiency: 2, character: { cls: "class:fighter", level: 1, background: null, species: more.species, choices: null } } : {}),
    } as never);
    setSheet(t.world, walter(), {
      scores: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
      proficiency: 3,
      vitals: vitals(400, 1),
      attacks: [fists],
      casting: { ability: "int", level: 5, slots: [4, 3, 2], spells: [{ name: "Fireball" }] },
    } as never);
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
  const strike = (storyId: number, extras: string[] = [], name = "Longsword"): AttackRoll => {
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: name, extras }, quiet);
    return lastLine(storyId).dice!.attack!;
  };

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  it("deals Lifedrinker's die in the type chosen, and heals with one Hit Point Die on the hit's own line", async () => {
    people();
    const storyId = await calm();
    hurt(storyId, sam(), 20);
    expect(diceLeft(storyId)).toBe(9);
    const made = strike(storyId, [`${LIFEDRINKER}:Psychic`, LIFEDRINKER_HEAL]);
    expect(made.hit).toBe(true);
    // The Longsword's 1d8 + 3 and one d6 of Psychic damage: every die shows a 4.
    expect(made.damage).toEqual([expect.objectContaining({ kind: "Slashing", total: 7 }), expect.objectContaining({ kind: "Psychic", sides: 6, dice: [4], total: 4 })]);
    expect(made.because).toContain("Lifedrinker: 1d6 Psychic damage more.");
    expect(made.because).toContain("Lifedrinker: a Hit Point Die is spent. 1d8: 4 + 2 = 6 Hit Points regained. 8 of 9 Hit Point Dice left.");
    expect(made.extras).toEqual([LIFEDRINKER, LIFEDRINKER_HEAL]);
    expect(hp(storyId, walter())).toBe(400 - 11);
    // The healing is a use of theirs on the same line: one d8 Hit Point Die and their Constitution modifier.
    const line = lastLine(storyId);
    expect(line.dice!.use).toMatchObject({ personId: sam(), action: LIFEDRINKER, hitDice: 1, dice: [4], sides: 8, plus: 2, total: 6 });
    expect(line.dice!.use!.results![0]!.book).toMatchObject({ type: "heal", personId: sam(), amount: 6 });
    expect(line.text).toContain("Sam Calloway draws strength out of the blow. Sam Calloway is healed.");
    expect(hp(storyId, sam())).toBe(46);
    expect(diceLeft(storyId)).toBe(8);
    expect(hitDiceSpentIn(t.world, storyId, sam())).toBe(1);
  });

  it("spends no Hit Point Die on a miss, at their Hit Point maximum, or when it was not asked for", async () => {
    people();
    const storyId = await calm();
    // Unhurt: the damage is dealt, and the die is kept.
    const whole = strike(storyId, [LIFEDRINKER, LIFEDRINKER_HEAL]);
    expect(whole.damage).toHaveLength(2);
    expect(whole.because).toContain("Lifedrinker: Sam Calloway is at their Hit Point maximum, and no Hit Point Die is spent.");
    expect(lastLine(storyId).dice!.use).toBeUndefined();
    expect(diceLeft(storyId)).toBe(9);
    hurt(storyId, sam(), 20);
    bookDice.d20 = () => 2;
    const missed = strike(storyId, [LIFEDRINKER, LIFEDRINKER_HEAL]);
    expect(missed.hit).toBe(false);
    expect(missed.extras).toBeUndefined();
    expect(lastLine(storyId).dice!.use).toBeUndefined();
    bookDice.d20 = () => 10;
    // The damage alone, and no tick at all.
    expect(strike(storyId, [LIFEDRINKER]).damage).toHaveLength(2);
    expect(lastLine(storyId).dice!.use).toBeUndefined();
    expect(strike(storyId).damage).toHaveLength(1);
    // With another weapon it is not theirs to tick.
    expect(strike(storyId, [LIFEDRINKER, LIFEDRINKER_HEAL], "Dagger").damage).toHaveLength(1);
    expect(hp(storyId, sam())).toBe(40);
    expect(diceLeft(storyId)).toBe(9);
  });

  it("has no Hit Point Die to spend once a Short Rest took them all, until a Long Rest", async () => {
    people();
    const storyId = await calm();
    hurt(storyId, sam(), 55);
    // Nine dice of 4 + 2 each bring 5 Hit Points to 59.
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam(), dice: 9 }] }, quiet);
    expect(hp(storyId, sam())).toBe(59);
    expect(diceLeft(storyId)).toBe(0);
    const dry = strike(storyId, [LIFEDRINKER, LIFEDRINKER_HEAL]);
    // The damage is still theirs; the die is not offered, so it is not kept with the line.
    expect(dry.extras).toEqual([LIFEDRINKER]);
    expect(lastLine(storyId).dice!.use).toBeUndefined();
    expect(hp(storyId, sam())).toBe(59);
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(diceLeft(storyId)).toBe(9);
    hurt(storyId, sam(), 10);
    strike(storyId, [LIFEDRINKER, LIFEDRINKER_HEAL]);
    expect(hp(storyId, sam())).toBe(56);
    expect(diceLeft(storyId)).toBe(8);
    // A Short Rest counts the die Lifedrinker spent with its own.
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam(), dice: 1 }] }, quiet);
    expect(diceLeft(storyId)).toBe(7);
  });

  it("is once a turn in a fight: the second hit of the turn has neither the die of damage nor the healing", async () => {
    people();
    const storyId = await brawl();
    hurt(storyId, sam(), 30);
    const first = strike(storyId, [LIFEDRINKER, LIFEDRINKER_HEAL]);
    expect(first.extras).toEqual([LIFEDRINKER, LIFEDRINKER_HEAL]);
    expect(hp(storyId, sam())).toBe(36);
    // Thirsting Blade gives the second attack of the Attack action.
    const second = strike(storyId, [LIFEDRINKER, LIFEDRINKER_HEAL]);
    expect(second.hit).toBe(true);
    expect(second.damage).toHaveLength(1);
    expect(second.extras).toBeUndefined();
    expect(second.because).toContain("Lifedrinker was left out: it is once a turn, and this turn has had it.");
    expect(lastLine(storyId).dice!.use).toBeUndefined();
    expect(hp(storyId, sam())).toBe(36);
    expect(diceLeft(storyId)).toBe(8);
    // Their next turn has it again.
    [1, 2, 3].forEach(() => fightDo(t.world, storyId, { do: "next" }, quiet));
    expect(strike(storyId, [LIFEDRINKER, LIFEDRINKER_HEAL]).extras).toEqual([LIFEDRINKER, LIFEDRINKER_HEAL]);
    expect(diceLeft(storyId)).toBe(7);
  });

  it("writes names on the page up to their Charisma modifier, refuses one twice, and erases one", async () => {
    people();
    const storyId = await calm();
    expect(view(storyId).counted.map((c) => `${c.name} ${c.left}/${c.max}`)).toContain("Gift of the Protectors 1/1");
    const actions = (): UsesView["actions"] => view(storyId).actions.filter((a) => a.id === PAGE_WRITE || a.id === PAGE_ERASE);
    expect(actions().map((a) => `${a.name}: ${a.why}`)).toEqual(["Gift of the Protectors: a name is written: ", "Gift of the Protectors: erase a name: No name is on the page."]);
    expect(actions()[0]!.says).toBe("With the action of whoever writes it: their name goes on the page of the Book of Shadows, which holds 3 names.");
    expect(actions()[1]!.says).toMatch(/^A Magic action: /);
    const wrote = use(storyId, { action: PAGE_WRITE, target: sarah() });
    expect(wrote.use).toMatchObject({ action: PAGE_WRITE, page: { wrote: sarah() } });
    expect(wrote.use!.notes).toEqual(["On the page now: Sarah (1 of 3). The first of them a blow would bring to 0 Hit Points without killing outright drops to 1 instead, once before a Long Rest."]);
    expect(lastLine(storyId).text).toBe("Class feature. Sarah writes their name on a page of Sam Calloway's Book of Shadows.");
    expect(() => use(storyId, { action: PAGE_WRITE, target: sarah() })).toThrow("Sarah's name is on the page already.");
    // With nobody named, it is the Warlock's own name.
    use(storyId, { action: PAGE_WRITE });
    expect(lastLine(storyId).text).toBe("Class feature. Sam Calloway writes their own name on a page of their Book of Shadows.");
    use(storyId, { action: PAGE_WRITE, target: walter() });
    expect(pagesNow(t.world, storyId).get(sam())).toEqual([sarah(), sam(), walter()]);
    expect(actions()[0]!.why).toBe("The page holds 3 names, and it is full. Erase one first.");
    expect(() => use(storyId, { action: PAGE_WRITE, target: sarah() })).toThrow("The page holds 3 names, and it is full. Erase one first.");
    // The form offers the names that are on it.
    expect(actions()[1]!.asks).toEqual([{ kind: "choice", label: "Whose name", options: [sarah(), sam(), walter()].map((id) => ({ id: String(id), name: t.world.getPerson(id)!.name })) }]);
    expect(() => use(storyId, { action: PAGE_ERASE })).toThrow("Say whose name.");
    const erased = use(storyId, { action: PAGE_ERASE, choice: String(walter()) });
    expect(erased.use).toMatchObject({ action: PAGE_ERASE, page: { erased: walter() } });
    expect(lastLine(storyId).text).toBe("Class feature. Sam Calloway touches Walter Brask's name in their Book of Shadows, and it is gone from the page.");
    expect(pagesNow(t.world, storyId).get(sam())).toEqual([sarah(), sam()]);
    // Nothing of it has spent the page's magic.
    expect(left(storyId, PAGE)).toBe(1);
  });

  it("leaves whoever is on the page at 1 Hit Point once, spends the Warlock's magic, and brings it back with their Long Rest", async () => {
    people();
    const storyId = await calm();
    use(storyId, { action: PAGE_WRITE, target: sarah() });
    // A blow that does not drop them carries the mark and spends nothing.
    expect(hurt(storyId, sarah(), 10).book).toMatchObject({ page: { by: sam(), who: "Sam Calloway" } });
    expect(left(storyId, PAGE)).toBe(1);
    const blow = hurt(storyId, sarah(), 45);
    expect(blow.book).toMatchObject({ type: "damage", page: { by: sam(), who: "Sam Calloway" } });
    expect(standing(storyId, sarah())).toMatchObject({ hp: 1, state: "up" });
    expect(left(storyId, PAGE)).toBe(0);
    expect(lastLine(storyId).text).toContain("their name is written in Sam Calloway's Book of Shadows, and its magic holds them at the last of their strength, once until Sam Calloway has had a long rest.");
    // The next one finds it spent: the blow carries no mark, and they fall.
    const next = hurt(storyId, sarah(), 3);
    expect(next.book).not.toHaveProperty("page");
    expect(standing(storyId, sarah())).toMatchObject({ hp: 0, state: "dying" });
    // Sarah's own rests do not bring it back: "until you finish a Long Rest" is the Warlock's.
    heal(storyId, sarah(), 10);
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sarah() }] }, quiet);
    expect(left(storyId, PAGE)).toBe(0);
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(left(storyId, PAGE)).toBe(0);
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(left(storyId, PAGE)).toBe(1);
    // The name is still on the page after the rests.
    hurt(storyId, sarah(), 70);
    expect(standing(storyId, sarah())).toMatchObject({ hp: 1, state: "up" });
  });

  it("answers no blow that kills outright, nobody whose name was erased, and nobody once the Warlock is dead", async () => {
    people();
    const storyId = await calm();
    use(storyId, { action: PAGE_WRITE, target: sarah() });
    use(storyId, { action: PAGE_WRITE, target: walter() });
    // 40 Hit Points and 80 damage: what is left over is their Hit Point maximum.
    hurt(storyId, sarah(), 80);
    expect(standing(storyId, sarah()).state).toBe("dead");
    expect(left(storyId, PAGE)).toBe(1);
    use(storyId, { action: PAGE_ERASE, choice: String(walter()) });
    expect(hurt(storyId, walter(), 5).book).not.toHaveProperty("page");
    use(storyId, { action: PAGE_WRITE, target: walter() });
    expect(hurt(storyId, walter(), 5).book).toHaveProperty("page");
    // "The book disappears ... if you die."
    changeHitPoints(t.world, storyId, { action: "dead", personId: sam() }, quiet);
    expect(hurt(storyId, walter(), 5).book).not.toHaveProperty("page");
  });

  it("answers once for a spell that would drop two of the names on it", async () => {
    people();
    const storyId = await calm();
    use(storyId, { action: PAGE_WRITE });
    use(storyId, { action: PAGE_WRITE, target: sarah() });
    hurt(storyId, sam(), 40);
    hurt(storyId, sarah(), 20);
    // Fireball's 8d6 come to 32, and neither saving throw is made.
    bookDice.d20 = () => 1;
    const cast = castSpell(t.world, storyId, { personId: walter(), spell: "Fireball", targets: [sam(), sarah()] }, quiet).cast!;
    expect(cast.results.map((r) => r.book?.type)).toEqual(["damage", "damage"]);
    expect(cast.results[0]!.book).toMatchObject({ personId: sam(), page: { by: sam() } });
    expect(cast.results[1]!.book).not.toHaveProperty("page");
    expect(standing(storyId, sam())).toMatchObject({ hp: 1, state: "up" });
    expect(standing(storyId, sarah())).toMatchObject({ hp: 0, state: "dying" });
    expect(left(storyId, PAGE)).toBe(0);
  });

  it("keeps an Orc's own Relentless Endurance for the blow after the page's", async () => {
    people(PICKS, { species: "species:orc" });
    const storyId = await calm();
    use(storyId, { action: PAGE_WRITE, target: sarah() });
    const sarahLeft = (): number => usesView(t.world, storyId).find((u) => u.personId === sarah())!.counted.find((c) => c.id === ENDURE)!.left;
    const first = hurt(storyId, sarah(), 45);
    expect(first.book).toMatchObject({ endure: true, page: { by: sam() } });
    expect(standing(storyId, sarah())).toMatchObject({ hp: 1, state: "up" });
    expect(left(storyId, PAGE)).toBe(0);
    expect(sarahLeft()).toBe(1);
    // The page is spent, and what is their own answers the next one.
    const second = hurt(storyId, sarah(), 5);
    expect(second.book).toMatchObject({ endure: true });
    expect(second.book).not.toHaveProperty("page");
    expect(standing(storyId, sarah())).toMatchObject({ hp: 1, state: "up" });
    expect(sarahLeft()).toBe(0);
    // Held at 1 Hit Point from 1 Hit Point: the line still says what held them, not that the blow did nothing.
    expect(lastLine(storyId).text).toContain("Relentless Endurance holds them at the last of their strength");
    expect(lastLine(storyId).text).not.toContain("no worse than before");
  });

  it("takes the action of whoever writes, in their own turn, and the Warlock's Magic action to erase", async () => {
    people();
    const storyId = await brawl();
    // In Sam's turn nobody else has an action to write with.
    expect(() => use(storyId, { action: PAGE_WRITE, target: sarah() })).toThrow("Sarah: They write their name with the action of their own turn.");
    const own = use(storyId, { action: PAGE_WRITE });
    expect(own.spends).toMatchObject({ personId: sam(), costs: ["action"] });
    expect(turnLeftNow(t.world, storyId, sam())!.left.actions).toBe(0);
    expect(() => use(storyId, { action: PAGE_ERASE, choice: String(sam()) })).toThrow("Sam Calloway: Their action is used this turn.");
    // Sarah's turn: the action is hers, though the page is Sam's to open.
    fightDo(t.world, storyId, { do: "next" }, quiet);
    const hers = use(storyId, { action: PAGE_WRITE, target: sarah() });
    expect(hers.spends).toMatchObject({ personId: sarah(), costs: ["action"] });
    expect(turnLeftNow(t.world, storyId, sarah())!.left.actions).toBe(0);
    expect(() => use(storyId, { action: PAGE_WRITE, target: walter() })).toThrow("Walter Brask: They write their name with the action of their own turn.");
    expect(pagesNow(t.world, storyId).get(sam())).toEqual([sam(), sarah()]);
    // Round again to Sam, who erases a name with a Magic action.
    fightDo(t.world, storyId, { do: "next" }, quiet);
    fightDo(t.world, storyId, { do: "next" }, quiet);
    const erased = use(storyId, { action: PAGE_ERASE, choice: String(sarah()) });
    expect(erased.spends).toMatchObject({ personId: sam(), costs: ["magic"] });
    expect(pagesNow(t.world, storyId).get(sam())).toEqual([sam()]);
  });

  it("lets nobody who is down write their name", async () => {
    people();
    const storyId = await calm();
    hurt(storyId, sarah(), 45);
    expect(standing(storyId, sarah()).state).toBe("dying");
    expect(() => use(storyId, { action: PAGE_WRITE, target: sarah() })).toThrow("Sarah is down, and writes nothing.");
    expect(pagesNow(t.world, storyId).get(sam())).toBeUndefined();
  });
});
