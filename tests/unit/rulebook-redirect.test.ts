// More of what an enemy's stat block does as a blow lands on it (docs/rulebook.md R232): a Goblin Boss has a friend take
// it, a Rust Monster's antennae reach for the blade, a Stone Giant catches the arrow and throws it back.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, readAct } from "../../src/shared/rulebook-acts.ts";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { retortsOf } from "../../src/shared/rulebook-retorts.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { personId, startStory } from "../helpers/app.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/[\u2212\u2013]/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };

describe("what the book says", () => {
  const printed = (creature: string, name: string): string =>
    plain(book.entry(entry(creature).id)!.statBlock!.sections.find((s) => s.title === "Reactions")!.entries.find((e) => plain(e.name).startsWith(name))!.text);

  // The six after these are in rulebook-big-reactions.test.ts.
  it("a Goblin Boss, a Rust Monster and a Stone Giant have one each", () => {
    const all = book.ofKind("creature").flatMap((c) => retortsOf(beast(c.name)).filter((r) => !["parries", "splits", "helps", "whirls", "shields", "stares", "follows", "shrieks", "inks"].includes(r.does.is)).map((r) => `${c.name}: ${r.name}`)).sort();
    expect(all).toEqual(["Goblin Boss: Redirect Attack", "Rust Monster: Reflexive Antennae", "Stone Giant: Deflect Missile"]);
  });

  it("Redirect Attack", () => {
    expect(printed("Goblin Boss", "Redirect Attack")).toBe("Trigger: A creature the goblin can see makes an attack roll against it. Response: The goblin chooses a Small or Medium ally within 5 feet of itself. The goblin and that ally swap places, and the ally becomes the target of the attack instead.");
    expect(retortsOf(beast("Goblin Boss"))[0]).toMatchObject({ name: "Redirect Attack", does: { is: "swaps", feet: 5 } });
  });

  it("Reflexive Antennae", () => {
    expect(printed("Rust Monster", "Reflexive Antennae")).toBe("Trigger: An attack roll hits the rust monster. Response: The rust monster uses Antennae.");
    expect(retortsOf(beast("Rust Monster"))[0]).toMatchObject({ name: "Reflexive Antennae", does: { is: "uses", act: "Antennae" } });
  });

  it("Deflect Missile, and what it does with a missile it has caught", () => {
    expect(printed("Stone Giant", "Deflect Missile")).toBe(
      "Trigger: The giant is hit by a ranged attack roll and takes Bludgeoning, Piercing, or Slashing damage from it. Response: The giant reduces the damage it takes from the attack by 11 (1d10 + 6), and if that damage is reduced to 0, the giant can redirect some of the attack's force. Dexterity Saving Throw: DC 17, one creature the giant can see within 60 feet. Failure: 11 (1d10 + 6) Force damage.",
    );
    const { does, name, limit } = retortsOf(beast("Stone Giant"))[0]!;
    expect([name, limit]).toEqual(["Deflect Missile", { is: "recharge", from: 5 }]);
    expect(does).toMatchObject({ is: "catches", off: { count: 1, sides: 10, plus: 6 } });
    expect(readAct({ name, text: (does as { back: string }).back })).toMatchObject({ ability: "dex", dc: 17, who: { is: "one", feet: 60 }, damage: [{ count: 1, sides: 10, plus: 6, kind: "Force" }] });
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  let callum: number;
  beforeEach(() => {
    f = spellFight(["Fire Bolt", "Scorching Ray"]);
    callum = personId(f.t.world, "Callum Reyes");
  });
  afterEach(() => f.done());

  const as = (creature: string, more: Record<string, unknown> = {}): Record<string, unknown> => {
    const c = beast(creature);
    return { ...c, vitals: { ...c.vitals!, ac: 12, hpMax: 60, initiative: 0, ...more } };
  };
  const names = (): string[] => f.lines().map((l) => l.dice).flatMap((d) => (d.use ? [d.use.name] : d.attack ? [`${d.attack.who}: ${d.attack.hit ? "hit" : "miss"} ${d.attack.target}`] : d.cast ? [`${d.cast.spell} ${d.cast.results.map((r) => r.target).join(", ")}`] : []));
  /** Sam and Sarah against Walter Brask, and Callum Reyes beside him, who has this Armor Class. Sam's turn. */
  const pair = async (ground = "", friend: Record<string, unknown> = {}, callumSide = "against"): Promise<void> => {
    setSheet(f.t.world, callum, { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, attacks: [blow("Knife", 4)], vitals: vitals(40, friend) } as never);
    f.storyId = await startStory(f.t, ["Sarah", "Walter Brask", "Callum Reyes"]);
    const fighters = [f.sam, f.sarah, f.walter, callum].map((personId) => ({ personId, side: personId === f.walter ? "against" : personId === callum ? callumSide : "with", surprised: false }));
    fightDo(f.t.world, f.storyId, { do: "start", ...(ground ? { ground } : {}), fighters }, quiet);
    f.until(f.sam);
  };
  const at = (who: number): [number, number] => ((s) => [s.x, s.y] as [number, number])(standOf(boardNow(f.t.world, f.storyId)!, who)!);

  it("a Goblin Boss has a friend take the blow, on the same roll, and has one Reaction for it", async () => {
    f.sheet("walter", as("Goblin Boss"));
    await pair();
    f.d20s(10);
    const roll = f.hit(f.sam, f.walter);
    expect(names()).toEqual(["Redirect Attack", "Sam Calloway: hit Callum Reyes"]);
    expect(roll.attack).toMatchObject({ target: "Callum Reyes", dice: [10], hit: true });
    expect(roll.attack!.because).toContain("Redirect Attack: it was aimed at Walter Brask, and the roll stands as it was made.");
    expect([f.hp(f.walter), f.hp(callum)]).toEqual([60, 40 - (roll.book as { amount: number }).amount]);
    expect(f.left(f.walter).reaction).toBe(false);
    expect(f.left(f.sam).actions).toBe(0);
    f.takeBack();
    expect(names()).toEqual([]);
    expect([f.hp(callum), f.left(f.walter).reaction, f.left(f.sam).actions]).toEqual([40, true, 1]);
    // The second blow of the round lands on the boss.
    f.hit(f.sam, f.walter);
    f.until(f.sarah);
    expect(f.hit(f.sarah, f.walter).attack!.target).toBe("Walter Brask");
  });

  it("the friend's own armor is what the roll has to reach then", async () => {
    f.sheet("walter", as("Goblin Boss"));
    await pair("", { ac: 18 });
    f.d20s(10);
    expect(f.hit(f.sam, f.walter).attack).toMatchObject({ target: "Callum Reyes", ac: 18, hit: false });
    expect([f.hp(f.walter), f.hp(callum)]).toEqual([60, 40]);
  });

  it("a roll that misses is let by, and so is one where nobody of theirs is beside them", async () => {
    f.sheet("walter", as("Goblin Boss"));
    await pair("open");
    f.put(f.walter, 5, 5);
    f.put(f.sam, 4, 5);
    f.put(f.sarah, 4, 6);
    f.put(callum, 7, 5);
    f.d20s(3, 10);
    expect(f.hit(f.sam, f.walter).attack).toMatchObject({ target: "Walter Brask", hit: false });
    expect(f.left(f.walter).reaction).toBe(true);
    f.until(f.sarah);
    expect(f.hit(f.sarah, f.walter).attack).toMatchObject({ target: "Walter Brask", hit: true });
  });

  it("on a map the two change places, and nobody strikes where nobody's reach is left", async () => {
    f.sheet("walter", as("Goblin Boss"));
    await pair("open");
    f.put(f.walter, 5, 5);
    f.put(f.sam, 4, 5);
    f.put(f.sarah, 1, 1);
    f.put(callum, 5, 4);
    f.hit(f.sam, f.walter);
    expect(names()).toEqual(["Redirect Attack", "Sam Calloway: hit Callum Reyes"]);
    expect([at(f.walter), at(callum)]).toEqual([[5, 4], [5, 5]]);
    f.takeBack();
    expect([at(f.walter), at(callum)]).toEqual([[5, 5], [5, 4]]);
  });

  it("who leaves a reach for it is struck at, for the book counts a Reaction among what does: only to save their life", async () => {
    f.sheet("walter", as("Goblin Boss", { hpMax: 7 }));
    await pair("open");
    f.put(f.walter, 5, 5);
    f.put(f.sam, 4, 5);
    f.put(f.sarah, 4, 6);
    f.put(callum, 6, 5);
    // 4 of the 7: it stands that, and would be struck at for changing places.
    f.hit(f.sam, f.walter);
    expect(names()).toEqual(["Sam Calloway: hit Walter Brask"]);
    expect(f.left(f.walter).reaction).toBe(true);
    f.until(f.sarah);
    f.takeBack();
    f.put(f.sarah, 1, 1);
    f.until(f.walter);
    f.until(f.sam);
    f.d20s(10, 5);
    f.hit(f.sam, f.walter);
    expect(names().slice(-3)).toEqual(["Redirect Attack", "Sam Calloway: miss Walter Brask", "Sam Calloway: hit Callum Reyes"]);
    expect([at(f.walter), at(callum)]).toEqual([[6, 5], [5, 5]]);
    expect([f.left(f.sam).reaction, f.left(f.sam).actions]).toEqual([false, 0]);
  });

  it("struck down as they reach for their friend, they fall where they are, and the friend is not hurt", async () => {
    f.sheet("walter", as("Goblin Boss", { hpMax: 3 }));
    f.sheet("sam", { attacks: [blow("Axe", 12)] });
    f.dies(9);
    await pair("open");
    f.put(f.walter, 5, 5);
    f.put(f.sam, 4, 5);
    f.put(f.sarah, 1, 1);
    f.put(callum, 6, 5);
    const roll = f.hit(f.sam, f.walter, "Axe");
    expect(at(callum)).toEqual([6, 5]);
    expect(f.hp(callum)).toBe(40);
    expect(f.hp(f.walter)).toBe(0);
    expect(roll).toMatchObject({ answered: "Redirect Attack", attack: { hit: false, damage: [] } });
    expect(f.last().text).toBe("Sam Calloway's blow comes down where Walter Brask has fallen already, and does nothing more.");
    expect(f.left(f.sam)).toMatchObject({ actions: 0, reaction: false });
  });

  it("a grip on them is gone once it is out of reach", async () => {
    f.sheet("walter", as("Goblin Boss", { hpMax: 4 }));
    await pair("open");
    f.put(f.walter, 5, 5);
    f.put(f.sam, 1, 1);
    f.put(f.sarah, 4, 5);
    f.put(callum, 6, 5);
    f.until(f.sarah);
    f.d20s(1);
    grab(f.t.world, f.storyId, { personId: f.sarah, targetId: f.walter, does: "grapple" }, quiet);
    expect(f.whats(f.walter)).toContain("grappled");
    f.next();
    f.until(f.sam);
    f.put(f.sam, 5, 6);
    f.d20s(10, 5);
    f.hit(f.sam, f.walter);
    expect(at(f.walter)).toEqual([6, 5]);
    expect(f.whats(f.walter)).not.toContain("grappled");
  });

  it("a Large friend is nobody to change places with", async () => {
    f.sheet("walter", as("Goblin Boss"));
    await pair();
    setSheet(f.t.world, callum, { ...beast("Ogre") } as never);
    expect(f.hit(f.sam, f.walter).attack!.target).toBe("Walter Brask");
  });

  it("the attack roll of a spell goes to the friend too, and of several rays only the one that is turned", async () => {
    f.sheet("walter", as("Goblin Boss"));
    await pair();
    f.cast("Fire Bolt", [f.walter]);
    expect(names()).toEqual(["Redirect Attack", "Fire Bolt Callum Reyes"]);
    expect(f.last().dice.cast!.results[0]!.attack!.because).toContain("Redirect Attack: it was aimed at Walter Brask, and the roll stands as it was made.");
    expect([f.hp(f.walter), f.hp(callum) < 40]).toEqual([60, true]);
    f.takeBack();
    f.d20s(2, 12, 11);
    f.cast("Scorching Ray", [f.walter]);
    expect(f.last().dice.cast!.results.map((r) => [r.target, r.attack!.dice, r.attack!.hit])).toEqual([
      ["Walter Brask", [2], false],
      ["Callum Reyes", [12], true],
      ["Walter Brask", [11], true],
    ]);
  });

  it("on the player's side it is offered for each friend beside them, and the one who is pressed takes the blow", async () => {
    f.sheet("sam", as("Goblin Boss"));
    f.sheet("walter", { attacks: [blow("Axe", 12)] });
    await pair("", {}, "with");
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Axe");
    const offer = answersNow(f.t.world, f.storyId)!;
    expect(offer.answers.map((a) => [a.id, a.at, a.would])).toEqual([
      ["redirect-attack", f.sarah, "Sarah changes places with Sam Calloway and is the target instead, with an Armor Class of 12."],
      ["redirect-attack", callum, "Callum Reyes changes places with Sam Calloway and is the target instead, with an Armor Class of 12."],
    ]);
    expect(() => answerHit(f.t.world, f.storyId, { answer: "redirect-attack", personId: f.sam }, quiet)).toThrow("That is not an answer anybody has to this hit.");
    const roll = answerHit(f.t.world, f.storyId, { answer: "redirect-attack", personId: f.sam, at: callum }, quiet);
    expect(roll.attack!.target).toBe("Callum Reyes");
    expect(f.hp(f.sam)).toBe(60);
  });

  const sword: Attack = blow("Longsword", 8);
  it("a Rust Monster's antennae reach for the blade that hit it, for its Reaction", async () => {
    f.sheet("walter", as("Rust Monster"));
    f.sheet("sam", { attacks: [sword] });
    await f.begin();
    f.d20s(10, 3);
    f.hit(f.sam, f.walter, "Longsword");
    expect(names()).toEqual(["Sam Calloway: hit Walter Brask", "Antennae"]);
    expect(f.last().text).toMatch(/^Reaction\. Walter Brask uses Antennae\./);
    expect(f.whats(f.sam)).toContain("eaten");
    expect(f.left(f.walter)).toMatchObject({ reaction: false });
    f.takeBack();
    expect(names()).toEqual([]);
  });

  it("the saving throw it asks for can be thrown again with Heroic Inspiration, and the Reaction is spent once", async () => {
    f.sheet("walter", as("Rust Monster"));
    const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
    f.sheet("sam", { attacks: [sword], character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores, subclass: false } } });
    await f.begin();
    f.d20s(10, 3);
    f.hit(f.sam, f.walter, "Longsword");
    expect(f.whats(f.sam)).toContain("eaten");
    f.d20s(19);
    const { messageId, dice } = inspireView(f.t.world, f.storyId).find((v) => v.personId === f.sam)!;
    throwAgain(f.t.world, f.storyId, { messageId, at: dice[0]!.at }, quiet);
    expect(names()).toEqual(["Sam Calloway: hit Walter Brask", "Antennae"]);
    expect(f.whats(f.sam)).not.toContain("eaten");
    expect(f.left(f.walter).reaction).toBe(false);
  });

  it("with no metal near it there is nothing to reach for, and it keeps its Reaction", async () => {
    f.sheet("walter", as("Rust Monster"));
    await f.begin();
    f.hit(f.sam, f.walter);
    expect(names()).toEqual(["Sam Calloway: hit Walter Brask"]);
    expect(f.left(f.walter).reaction).toBe(true);
  });

  it("a Stone Giant takes the harm out of an arrow and throws it back, and waits for the die before it can again", async () => {
    f.sheet("walter", as("Stone Giant"));
    f.sheet("sam", { attacks: [blow("Bow", 6, "Piercing", "ranged")] });
    await f.begin();
    f.dies(4);
    f.d20s(12, 5);
    const roll = f.hit(f.sam, f.walter, "Bow");
    expect(names()).toEqual(["Deflect Missile", "Sam Calloway: hit Walter Brask", "Deflect Missile"]);
    expect(roll.attack!.because).toContain("Deflect Missile: 6 comes off the attack's 6 damage, all of it.");
    expect(f.hp(f.walter)).toBe(60);
    expect(f.last().dice.use!.saves![0]).toMatchObject({ targetId: f.sam, dc: 17, success: false });
    expect(f.hp(f.sam)).toBe(50);
    // Used up until a 5 or a 6.
    f.until(f.walter);
    f.until(f.sarah);
    f.until(f.sam);
    f.d20s(12);
    f.hit(f.sam, f.walter, "Bow");
    expect(f.hp(f.walter)).toBe(54);
  });

  it("it takes what it can of a hard shot, and nothing goes back; a blow by hand it does not catch", async () => {
    f.sheet("walter", as("Stone Giant"));
    f.sheet("sam", { attacks: [{ ...blow("Bow", 6, "Piercing", "ranged"), damage: [{ count: 1, sides: 6, plus: 20, kind: "Piercing" }] }, blow("Axe", 12)] });
    f.dies(3);
    await f.begin();
    f.hit(f.sam, f.walter, "Bow");
    expect(names()).toEqual(["Deflect Missile", "Sam Calloway: hit Walter Brask"]);
    expect(f.hp(f.walter)).toBe(60 - (23 - 9));
    f.takeBack();
    f.hit(f.sam, f.walter, "Axe");
    expect(names()).toEqual(["Sam Calloway: hit Walter Brask"]);
  });

  it("none of it is pressed by hand, and where enemies fight plainly they do none of it", async () => {
    f.sheet("walter", as("Goblin Boss"));
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    await pair();
    expect(f.hit(f.sam, f.walter).attack!.target).toBe("Walter Brask");
    const press = (more: Record<string, unknown>): DiceRoll => useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Redirect Attack`, ...more }, quiet);
    expect(() => press({ target: callum })).toThrow("It answers a blow");
    expect(() => press({ target: f.sam, back: true })).toThrow("It answers a blow");
  });
});
