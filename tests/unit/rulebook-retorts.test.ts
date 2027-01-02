// The Reactions of whoever is struck at in a fight, when that is an enemy (docs/rulebook.md R230): a Bandit Captain
// parries, a Pirate Captain strikes back, and an enemy with a class uses what that class has. And a Parry on the
// player's own side, which is offered as any other answer is.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, readActs } from "../../src/shared/rulebook-acts.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { readRetort, retortsOf, type Retort } from "../../src/shared/rulebook-retorts.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { inspired } from "../../src/server/rulebook/dice.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/[\u2212\u2013]/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };

describe("what the book says", () => {
  const printed = book.ofKind("creature").flatMap((c) =>
    (book.entry(c.id)!.statBlock?.sections ?? []).filter((s) => s.title === "Reactions").flatMap((s) => s.entries.map((e) => ({ creature: c.name, name: plain(e.name), text: plain(e.text) }))),
  );

  it("is read for every creature that turns a blow aside with a weapon, and for no other", () => {
    const all = book.ofKind("creature").flatMap((c) => retortsOf(beast(c.name)).flatMap((r) => (r.does.is === "parries" ? [`${c.name}: ${r.name} ${r.does.guard}`] : []))).sort();
    expect(all).toEqual(["Bandit Captain: Parry 2", "Erinyes: Parry 4", "Gladiator: Parry 3", "Knight: Parry 2", "Marilith: Parry 5", "Noble: Parry 2", "Pirate Captain: Riposte 3", "Warrior Veteran: Parry 2"]);
    expect(printed.filter((p) => p.name === "Parry" || p.name === "Riposte")).toHaveLength(all.length);
  });

  const each: readonly [string, string, string, Partial<Retort>][] = [
    ["Knight", "Parry", "Trigger: The knight is hit by a melee attack roll while holding a weapon. Response: The knight adds 2 to its AC against that attack, possibly causing it to miss.", { does: { is: "parries", guard: 2 } }],
    ["Pirate Captain", "Riposte", "Trigger: The pirate is hit by a melee attack roll while holding a weapon. Response: The pirate adds 3 to its AC against that attack, possibly causing it to miss. On a miss, the pirate makes one Rapier attack against the triggering creature if within range.", { does: { is: "parries", guard: 3, blow: "Rapier" } }],
  ];
  it.each(each)("%s: %s", (creature, name, sentence, is) => {
    expect(printed.find((p) => p.creature === creature && p.name === name)!.text).toBe(sentence);
    expect(retortsOf(beast(creature))).toEqual([expect.objectContaining({ name, ...is })]);
  });

  it("is kept on a sheet with its words, and is none without the mark of a Reaction", () => {
    const acts = beast("Knight").acts!;
    expect(readActs(JSON.parse(JSON.stringify(acts)))).toEqual(acts);
    const { reaction: _gone, ...act } = acts.find((a) => a.name === "Parry")!;
    expect(readRetort(act)).toBeUndefined();
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => void (f = spellFight(["Fire Bolt"])));
  afterEach(() => f.done());

  const as = (creature: string, more: Record<string, unknown> = {}): Record<string, unknown> => {
    const c = beast(creature);
    return { ...c, vitals: { ...c.vitals!, ac: 12, hpMax: 60, initiative: 0, ...more } };
  };
  const names = (): string[] => f.lines().map((l) => l.dice).flatMap((d) => (d.use ? [d.use.name] : d.attack ? [`${d.attack.who}: ${d.attack.hit ? "hit" : "miss"}`] : d.cast ? [d.cast.spell] : []));
  const view = (name: string, who: number) => usesView(f.t.world, f.storyId).find((u) => u.personId === who)!.actions.find((a) => a.id === ACT_ID + name)!;

  it("a captain turns a blow that its blade can turn, on the same dice, and has one Reaction for it", async () => {
    f.sheet("walter", as("Bandit Captain"));
    await f.begin();
    // 8 and 5 are 13 against 12: with 2 more it misses.
    f.d20s(8);
    const roll = f.hit(f.sam, f.walter);
    expect(roll.attack).toMatchObject({ hit: false, ac: 14, dice: [8] });
    expect(roll.attack!.because.join(" ")).toContain("Parry: 2 more Armor Class against this attack.");
    expect(names()).toEqual(["Parry", "Sam Calloway: miss"]);
    expect(f.hp(f.walter)).toBe(60);
    expect(f.left(f.walter).reaction).toBe(false);
    // The next one lands.
    f.until(f.sarah);
    expect(f.hit(f.sarah, f.walter).attack!.hit).toBe(true);
    expect(f.hp(f.walter)).toBeLessThan(60);
  });

  it("keeps its Reaction where the blow would land all the same, for a 20, and for a shot", async () => {
    f.sheet("walter", as("Bandit Captain"));
    f.sheet("sam", { attacks: [blow("Fists", 4, "Bludgeoning"), blow("Bow", 6, "Piercing", "ranged")] });
    await f.begin();
    f.d20s(9);
    expect(f.hit(f.sam, f.walter).attack).toMatchObject({ hit: true, ac: 12 });
    expect(f.left(f.walter).reaction).toBe(true);
    f.until(f.sarah);
    f.d20s(20);
    expect(f.hit(f.sarah, f.walter).attack!.hit).toBe(true);
    f.until(f.sam);
    f.d20s(8);
    expect(f.hit(f.sam, f.walter, "Bow").attack!.hit).toBe(true);
    expect(f.left(f.walter).reaction).toBe(true);
    expect(names()).not.toContain("Parry");
  });

  it("is taken back with the blow it turned, and the Reaction is there again", async () => {
    f.sheet("walter", as("Bandit Captain"));
    await f.begin();
    f.d20s(8);
    f.hit(f.sam, f.walter);
    f.takeBack();
    expect(names()).toEqual([]);
    expect(f.left(f.walter).reaction).toBe(true);
    expect(f.left(f.sam).actions).toBe(1);
  });

  it("is never pressed among the features, which say what it waits for", async () => {
    f.sheet("walter", as("Bandit Captain"));
    await f.begin();
    expect(view("Parry", f.walter)).toMatchObject({ takes: "reaction", costs: "a Reaction" });
    expect(view("Parry", f.walter).why).not.toBe("");
    expect(() => useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Parry` }, quiet)).toThrow("It answers a blow");
  });

  it("a pirate strikes back once the blow has missed for it", async () => {
    f.sheet("walter", as("Pirate Captain"));
    await f.begin();
    f.d20s(9, 15);
    const before = f.hp(f.sam);
    expect(f.hit(f.sam, f.walter).attack).toMatchObject({ hit: false, ac: 15 });
    expect(names()).toEqual(["Riposte", "Sam Calloway: miss", "Walter Brask: hit"]);
    expect(f.last().dice.attack).toMatchObject({ name: "Rapier", targetId: f.sam });
    expect(f.hp(f.sam)).toBeLessThan(before);
    // It cost the pirate nothing of the turn that is to come, and all of it goes back together.
    expect(f.left(f.walter)).toMatchObject({ reaction: false });
    f.takeBack();
    expect(names()).toEqual([]);
    expect(f.hp(f.sam)).toBe(before);
  });

  it("an enemy with a class uses what it has: a Rogue halves a blow", async () => {
    const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
    const rogue = { cls: "class:rogue", level: 5, species: null, background: null, choices: { method: "own", scores, subclass: false } };
    f.sheet("walter", { character: rogue, attacks: [blow("Shortsword", 6, "Piercing")] });
    f.sheet("sam", { attacks: [blow("Greatsword", 12)] });
    f.dies(8);
    await f.begin();
    const roll = f.hit(f.sam, f.walter, "Greatsword");
    expect(names()).toEqual(["Uncanny Dodge", "Sam Calloway: hit"]);
    expect((roll.book as { amount: number }).amount).toBe(Math.floor((8 + (roll.attack!.damage[0]!.plus ?? 0)) / 2));
  });

  it("an enemy casts Shield at a blow it turns, and holds the spell for one it does not", async () => {
    f.sheet("walter", { casting: { ability: "int", level: 5, slots: [1, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Shield", per: null }] } });
    await f.begin();
    f.d20s(13);
    expect(f.hit(f.sam, f.walter).attack!.hit).toBe(true);
    expect(names()).toEqual(["Sam Calloway: hit"]);
    f.until(f.sarah);
    f.d20s(10);
    expect(f.hit(f.sarah, f.walter).attack).toMatchObject({ hit: false, ac: 17 });
    expect(names().slice(-2)).toEqual(["Shield", "Sarah: miss"]);
  });

  it("an enemy that was hurt strikes back with a spell, the blow stands, and both are taken back together", async () => {
    f.sheet("walter", { casting: { ability: "int", level: 5, slots: [1, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Hellish Rebuke", per: null }] } });
    await f.begin();
    f.dies(3);
    expect(f.hit(f.sam, f.walter).attack!.hit).toBe(true);
    expect(names()).toEqual(["Sam Calloway: hit", "Hellish Rebuke"]);
    expect(f.last().dice.cast!.results[0]).toMatchObject({ targetId: f.sam });
    // 2d10 Fire, and the 10 on the d20 fails the saving throw.
    expect(f.hp(f.sam)).toBe(54);
    f.takeBack();
    expect(names()).toEqual([]);
    expect([f.hp(f.sam), f.hp(f.walter)]).toEqual([60, 200]);
  });

  it("whoever it brings down answers nothing, and a blow that did no damage is not worth a Reaction", async () => {
    const casting = { ability: "int", level: 5, slots: [1, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Hellish Rebuke", per: null }] };
    f.sheet("walter", { casting, vitals: vitals(1) });
    await f.begin();
    f.hit(f.sam, f.walter);
    expect(names()).toEqual(["Sam Calloway: hit"]);
  });

  it("a die thrown again with Heroic Inspiration meets the blade as well, and stays spent", async () => {
    f.sheet("walter", as("Bandit Captain"));
    const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
    f.sheet("sam", { character: { cls: "class:rogue", level: 1, species: "species:human", background: null, choices: { method: "own", scores, subclass: false } } });
    await f.begin();
    expect(inspired(f.t.world, f.storyId, f.sam)).toBe(true);
    f.d20s(2, 8);
    expect(f.hit(f.sam, f.walter).attack!.hit).toBe(false);
    expect(names()).toEqual(["Sam Calloway: miss"]);
    const [mine] = inspireView(f.t.world, f.storyId);
    throwAgain(f.t.world, f.storyId, { messageId: mine!.messageId, at: mine!.dice.find((d) => d.sides === 20)!.at }, quiet);
    expect(names()).toEqual(["Parry", "Sam Calloway: miss"]);
    expect(f.last().dice.attack).toMatchObject({ ac: 14, dice: [8] });
    expect(f.last().dice.inspired).toMatchObject({ personId: f.sam, was: 2, now: 8 });
    // The Parry is the captain's own line, and says nothing of Sam's Inspiration.
    expect(f.lines().find((l) => l.dice.use?.name === "Parry")!.dice.inspired).toBeUndefined();
    expect(inspired(f.t.world, f.storyId, f.sam)).toBe(false);
  });

  it("a blow that was turned is over: its die is not thrown again", async () => {
    f.sheet("walter", as("Bandit Captain"));
    const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
    f.sheet("sam", { character: { cls: "class:rogue", level: 1, species: "species:human", background: null, choices: { method: "own", scores, subclass: false } } });
    await f.begin();
    f.d20s(8);
    expect(f.hit(f.sam, f.walter).attack).toMatchObject({ hit: false, ac: 14 });
    expect(inspired(f.t.world, f.storyId, f.sam)).toBe(true);
    expect(inspireView(f.t.world, f.storyId)).toEqual([]);
  });

  it("a blow as somebody leaves their reach is turned as well", async () => {
    f.sheet("walter", as("Bandit Captain"));
    await f.begin();
    f.until(f.walter);
    f.d20s(8);
    attackWith(f.t.world, f.storyId, { personId: f.sam, targetId: f.walter, attack: "Fists" }, { writing: false, chance: "An Opportunity Attack, as Walter Brask leaves their reach." });
    expect(names()).toEqual(["Parry", "Sam Calloway: miss"]);
    expect(f.hp(f.walter)).toBe(60);
  });

  it("nobody answers in a world where enemies fight plainly", async () => {
    f.sheet("walter", as("Bandit Captain"));
    await f.begin();
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    f.d20s(8);
    expect(f.hit(f.sam, f.walter).attack!.hit).toBe(true);
    expect(f.left(f.walter).reaction).toBe(true);
  });

  it("on the player's side it is offered, says what it would come to, and turns the blow", async () => {
    f.sheet("sam", as("Knight"));
    f.sheet("walter", { attacks: [blow("Axe", 8)] });
    await f.begin();
    f.until(f.walter);
    f.d20s(8);
    f.hit(f.walter, f.sam, "Axe");
    const offer = answersNow(f.t.world, f.storyId)!;
    expect(offer.answers).toEqual([{ id: "parry", personId: f.sam, who: "Sam Calloway", name: "Parry", would: "It would miss: 13 against Armor Class 14." }]);
    const roll = answerHit(f.t.world, f.storyId, { answer: "parry", personId: f.sam }, quiet) as DiceRoll;
    expect(roll.attack).toMatchObject({ hit: false, ac: 14 });
    expect(f.hp(f.sam)).toBe(60);
  });
});
