// What a stat block does as a Bonus Action (docs/rulebook.md R227): a goblin slips away and hides, a spy runs, a
// Basilisk looks at somebody.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf, readAct, readActs, type Act } from "../../src/shared/rulebook-acts.ts";
import { canRun, canSlip } from "../../src/shared/rulebook-board.ts";
import { hideCost, hideDoes } from "../../src/shared/rulebook-hide.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { quickOf, quickWords } from "../../src/shared/rulebook-quick.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { hurryCosts, type Cost } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { walkTo } from "../../src/server/rulebook/board.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { countedConditions } from "../../src/server/rulebook/light.ts";
import { stanceNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/[\u2212\u2013]/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };

/** Every Bonus Action the book prints, by creature. */
const printed = book.ofKind("creature").flatMap((c) =>
  (book.entry(c.id)!.statBlock?.sections ?? []).filter((s) => s.title === "Bonus Actions").flatMap((s) => s.entries.map((e) => ({ creature: c.name, name: plain(e.name), text: plain(e.text) }))),
);
const says = (creature: string, name: string): string => printed.find((p) => p.creature === creature && p.name.startsWith(name))!.text;

describe("what the book says", () => {
  it("who runs, slips away or hides for a Bonus Action is read off the words, and nobody else has it", () => {
    expect(says("Goblin Warrior", "Nimble Escape")).toBe("The goblin takes the Disengage or Hide action.");
    expect(says("Spy", "Cunning Action")).toBe("The spy takes the Dash, Disengage, or Hide action.");
    expect(says("Vampire Familiar", "Deathless Agility")).toBe("The familiar takes the Dash or Disengage action.");
    const kinds = new Map<string, string[]>();
    for (const c of book.ofKind("creature")) {
      const q = quickOf(beast(c.name));
      const key = [q.dash && "dash", q.slips && "slips", q.hides && "hides"].filter(Boolean).join(" ");
      if (key) kinds.set(key, [...(kinds.get(key) ?? []), c.name].sort());
    }
    expect(Object.fromEntries(kinds)).toEqual({
      "slips hides": ["Goblin Boss", "Goblin Minion", "Goblin Warrior", "Panther", "Saber-Toothed Tiger", "Tiger"],
      "dash slips hides": ["Assassin", "Spy"],
      "dash slips": ["Vampire Familiar", "Vampire Spawn"],
    });
    // Two that say something else with the same words: one has to come back first, and one needs the dark.
    expect(says("Clay Golem", "Hasten")).toBe("The golem takes the Dash and Disengage actions.");
    expect(says("Shadow", "Shadow Stealth")).toBe("While in Dim Light or Darkness, the shadow takes the Hide action.");
  });

  it("the narrator is told which of them it is", () => {
    expect(quickWords({ dash: true, slips: true, hides: true })).toBe("Running or slipping away takes only their Bonus Action, and so does hiding.");
    expect(quickWords({ dash: false, slips: true, hides: true })).toBe("Slipping away takes only their Bonus Action, and so does hiding.");
    expect(quickWords({ dash: false, slips: false, hides: true })).toBe("Hiding takes only their Bonus Action.");
    expect(quickWords({ dash: false, slips: false, hides: false })).toBe("");
  });

  it("every one that asks for a saving throw is read but those that swallow somebody or are a called spirit's", () => {
    const asks = printed.filter((p) => /Saving Throw:/.test(p.text));
    const left = asks.filter((p) => !actsOf(beast(p.creature)).some((a) => a.bonus && p.name.startsWith(a.name)));
    expect(asks.length - left.length).toBe(10);
    expect(left.map((p) => `${p.creature}: ${p.name.replace(/ \(.*$/, "")}`).sort()).toEqual(["Behir: Swallow", "Centaur Trooper: Trampling Charge", "Giant Insect: Venomous Spew", "Nalfeshnee: Horror Nimbus", "Otherworldly Steed: Fell Glare", "Purple Worm: Swallow", "Remorhaz: Swallow", "Tarrasque: Swallow"]);
    for (const p of left) expect((sheetFromStatBlock(entry(p.creature), book.entry(entry(p.creature).id)!.statBlock!).fightNotes ?? []).join(" ")).toContain(p.name.replace(/ \(.*$/, ""));
  });

  const each: readonly [string, string, string, Partial<Act>][] = [
    ["Bugbear Stalker", "Quick Grapple", "Dexterity Saving Throw: DC 13, one Medium or smaller creature the bugbear can see within 10 feet. Failure: The target has the Grappled condition (escape DC 13).", { who: { is: "one", feet: 10, sees: true, size: "medium" }, grip: { escape: 13, what: [] } }],
    ["Basilisk", "Petrifying Gaze", "Second Failure: The target has the Petrified condition instead of the Restrained condition.", { limit: { is: "recharge", from: 4 }, yours: "If the basilisk sees its reflection in the Cone, the basilisk must make this save." }],
    ["Gorgon", "Trample", "one creature within 5 feet that has the Prone condition.", { who: { is: "one", feet: 5, with: ["prone"] }, half: true }],
    ["Cloaker", "Moan", "Success: The target is immune to this cloaker's Moan for the next 24 hours.", { immune: true }],
    ["Incubus", "Nightmare", "If the target has 20 Hit Points or fewer, it has the Unconscious condition for 1 hour, until it takes damage, or until a creature within 5 feet of it takes an action to wake it. Otherwise, the target takes 18 (4d8) Psychic damage.", { limit: { is: "recharge", from: 6 }, fells: { hp: 20, leaves: { what: "unconscious", until: "fight", minutes: 60, hurt: true, shakes: true } } }],
    ["Will-o'-Wisp", "Consume Life", "one living creature the wisp can see within 5 feet that has 0 Hit Points. Failure: The target dies, and the wisp regains 10 (3d6) Hit Points.", { who: { is: "one", feet: 5, sees: true, down: true }, fells: { hp: 0, dies: true }, feeds: { count: 3, sides: 6, plus: 0, kind: "" } }],
    ["Pirate Captain", "Captain's Charm", "The target has the Charmed condition until the start of the pirate's next turn.", { leaves: [{ what: "charmed", until: "start" }] }],
  ];
  it.each(each)("%s: %s", (creature, name, sentence, is) => {
    const c = printed.find((p) => plain(p.creature) === creature)!.creature;
    expect(says(c, name)).toContain(sentence);
    expect(actsOf(beast(c)).find((a) => a.name === name)).toMatchObject({ bonus: true, ...is });
  });

  it("the mark goes with the words when a sheet is saved and read again", () => {
    const acts = beast("Basilisk").acts!;
    expect(acts.every((a) => a.bonus)).toBe(true);
    expect(readActs(JSON.parse(JSON.stringify(acts)))).toEqual(acts);
    expect(readAct({ name: acts[0]!.name, text: acts[0]!.text })!.bonus).toBeUndefined();
  });
});

describe("what it costs", () => {
  const v = (hurry: Cost[], more: { sprint?: true; slinks?: true } = {}) => ({ hurry, ...more });

  it("slipping away for a Bonus Action leaves the action for the run, and one Bonus Action pays once", () => {
    expect(hurryCosts(["action"], { slips: true }, false, true)).toEqual(["bonus"]);
    expect(hurryCosts([], { slips: true }, false, true)).toEqual(["bonus"]);
    expect(hurryCosts(["action"], { slips: true, dash: true }, false, true)).toEqual(["bonus", "action"]);
    expect(hurryCosts([], { dash: true }, false, true)).toBeNull();
    // Expeditious Retreat is on a goblin: whichever it is for, the Bonus Action is there once.
    expect(hurryCosts([], { slips: true, dash: true }, true, true)).toBeNull();
    expect(hurryCosts(["action"], { slips: true, dash: true }, true, true)).toEqual(["bonus", "action"]);
    expect([canSlip(v([])), canSlip(v([], { slinks: true })), canSlip(v(["action"]))]).toEqual([false, true, true]);
    expect([canRun(v([], { slinks: true }), true), canRun(v(["action"], { slinks: true }), true), canRun(v(["action"]), true), canRun(v([], { sprint: true, slinks: true }), true)]).toEqual([false, true, false, false]);
  });

  it("hiding takes the Bonus Action while it is there, and the action after it", () => {
    const full = { actions: 1, bonus: true, haste: false };
    expect([hideCost(full, true), hideCost({ ...full, bonus: false }, true), hideCost(full, false), hideCost({ actions: 0, bonus: true, haste: true }, false)]).toEqual(["bonus", "action", "action", "haste"]);
    expect(hideDoes("bonus")).toMatch(/^Their Bonus Action: a Dexterity \(Stealth\) check against 15\./);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => void (f = spellFight([])));
  afterEach(() => f.done());

  /** Walter Brask is the whole creature, on his own turn, with 200 Hit Points. Sam and Sarah are against it. */
  const begun = async (creature: string, more: { walter?: Record<string, unknown>; sam?: Record<string, unknown>; sarah?: Record<string, unknown>; ground?: string } = {}): Promise<void> => {
    const c = beast(creature);
    f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax: 200, initiative: 0 }, ...more.walter });
    if (more.sam) f.sheet("sam", more.sam);
    if (more.sarah) f.sheet("sarah", more.sarah);
    await f.begin(more.ground);
    f.until(f.walter);
  };
  const use = (name: string, at: number | number[] = [], by = f.walter): DiceRoll => useFeature(f.t.world, f.storyId, { personId: by, action: ACT_ID + name, ...(typeof at === "number" ? { target: at } : { targets: at }) }, quiet);
  const view = (name: string) => usesView(f.t.world, f.storyId).find((u) => u.personId === f.walter)!.actions.find((a) => a.id === ACT_ID + name)!;
  const has = (who: number): string[] => countedConditions(f.t.world, f.storyId, who).map((c) => c.name.toLowerCase()).sort();
  const hurt = (who: number, amount: number): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount }, quiet);
  const mine = (who = f.walter): DiceRoll[] => f.lines().map((l) => l.dice).filter((d) => d.attack?.personId === who || d.use?.personId === who || d.spends?.personId === who);
  const hidden = (who: number): boolean => stanceNow(f.t.world, f.storyId).hidden.has(who);

  it("a goblin of the player's slips away for its Bonus Action and still has its action, and runs only for that", async () => {
    f.sheet("sam", { ...beast("Goblin Warrior"), vitals: { ...beast("Goblin Warrior").vitals!, hpMax: 60, initiative: 9 } });
    await f.begin("open");
    f.put(f.walter, 5, 5);
    f.put(f.sam, 6, 5);
    walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 9, y: 5 }, slips: true }, quiet);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
    expect(f.lines().some((l) => l.dice.attack?.personId === f.walter)).toBe(false);
    f.takeBack();
    f.put(f.walter, 1, 1);
    f.put(f.sam, 6, 5);
    walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 14, y: 5 }, dash: true }, quiet);
    expect(f.left(f.sam)).toMatchObject({ bonus: true, actions: 0 });
  });

  it("hides for its Bonus Action behind a wall, and for its action once that is gone", async () => {
    f.sheet("sam", { ...beast("Goblin Warrior"), vitals: { ...beast("Goblin Warrior").vitals!, hpMax: 60, initiative: 9 } });
    await f.begin("yard");
    f.put(f.walter, 9, 8);
    f.put(f.sam, 14, 8);
    f.d20s(3);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sam, does: "hide" }, quiet);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
    expect(hidden(f.sam)).toBe(false);
    f.d20s(15);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sam, does: "hide" }, quiet);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 0 });
    expect(hidden(f.sam)).toBe(true);
  });

  it("whoever has no such thing pays their action for each, as before", async () => {
    await f.begin("yard");
    f.put(f.walter, 9, 8);
    f.put(f.sam, 14, 8);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sam, does: "hide" }, quiet);
    expect(f.left(f.sam)).toMatchObject({ bonus: true, actions: 0 });
  });

  it("a Basilisk's gaze takes its Bonus Action, holds them, and turns them to stone when they fail again", async () => {
    await begun("Basilisk");
    expect(view("Petrifying Gaze")).toMatchObject({ takes: "bonus", why: "" });
    f.d20s(5);
    use("Petrifying Gaze", [f.sam]);
    expect(has(f.sam)).toEqual(["restrained"]);
    expect(f.left(f.walter)).toMatchObject({ bonus: false, actions: 1 });
    expect(f.last().dice.use!.notes.join(" ")).toContain("For the story to tell: If the basilisk sees its reflection in the Cone, the basilisk must make this save.");
    // The bite is theirs still, and the gaze is used up until a d6 brings it back.
    f.hit(f.walter, f.sam, "Bite");
    expect(view("Petrifying Gaze").why).toBe("Petrifying Gaze is used up. As each of their turns begins a d6 is rolled, and a 4 or higher brings it back.");
    f.until(f.sam);
    f.next();
    expect(has(f.sam)).toEqual(["petrified"]);
  });

  it("is no part of a Multiattack, and a second one waits for the next turn", async () => {
    await begun("Bugbear Stalker");
    f.d20s(5);
    use("Quick Grapple", f.sam);
    expect(has(f.sam)).toEqual(["grappled"]);
    expect(f.left(f.walter)).toMatchObject({ bonus: false, actions: 1, attacks: 0 });
    expect(() => use("Quick Grapple", f.sarah)).toThrow("Their Bonus Action is used this turn.");
    f.hit(f.walter, f.sam, "Morningstar");
  });

  it("a trampling is for whoever lies on the ground", async () => {
    await begun("Gorgon");
    expect(() => use("Trample", f.sam)).toThrow("Trample is for somebody who is prone, and Sam Calloway is not.");
    const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives: [{ what: "prone", personId: f.sam, who: "Sam Calloway", by: f.walter, source: "a shove", until: "fight" }] };
    f.t.world.addMessage({ storyId: f.storyId, sceneId: f.t.world.currentScene(f.storyId)!.id, turnId: null, role: "event", kind: "dice", text: "Sam is down.", data });
    f.d20s(5);
    use("Trample", f.sam);
    expect(f.hp(f.sam)).toBe(60 - 9);
  });

  it("whoever withstands a Cloaker's moan is free of it", async () => {
    await begun("Cloaker");
    f.d20s(20, 2);
    use("Moan", [f.sam, f.sarah]);
    expect([has(f.sam), has(f.sarah)]).toEqual([[], ["frightened"]]);
    f.until(f.sam);
    f.until(f.walter);
    expect(() => use("Moan", [f.sam])).toThrow("Sam Calloway has withstood Moan already, and it does nothing to them for a day.");
  });

  it("a nightmare puts whoever is nearly spent to sleep until they are shaken, and hurts anybody else", async () => {
    await begun("Incubus");
    f.d20s(3);
    use("Nightmare", f.sam);
    expect([f.hp(f.sam), has(f.sam)]).toEqual([52, []]);
    f.takeBack();
    f.until(f.walter);
    hurt(f.sam, 42);
    f.d20s(3);
    use("Nightmare", f.sam);
    expect(f.hp(f.sam)).toBe(18);
    expect(has(f.sam)).toContain("unconscious");
    f.until(f.sarah);
    grab(f.t.world, f.storyId, { personId: f.sarah, targetId: f.sam, does: "wake" }, quiet);
    expect(has(f.sam)).not.toContain("unconscious");
  });

  it("a Will-o'-Wisp takes the life of whoever lies there, and nobody else's", async () => {
    await begun("Will-o’-Wisp", {});
    hurt(f.walter, 50);
    expect(() => use("Consume Life", f.sam)).toThrow("Consume Life is for whoever has 0 Hit Points, and Sam Calloway has more.");
    expect(view("Consume Life").why).not.toBe("");
    hurt(f.sam, 60);
    f.d20s(10);
    use("Consume Life", f.sam);
    expect(standingIn(f.t.world, f.storyId, f.sam).standing.state).not.toBe("dead");
    f.takeBack();
    f.until(f.walter);
    hurt(f.walter, 50);
    hurt(f.sam, 60);
    const before = f.hp(f.walter);
    f.d20s(4);
    use("Consume Life", f.sam);
    expect(["dead", "stable"]).toContain(standingIn(f.t.world, f.storyId, f.sam).standing.state);
    expect(f.hp(f.walter)).toBe(before + 6);
  });

  describe("whoever the app plays", () => {
    it("a goblin strikes, and slips away before anybody can strike back", async () => {
      // Sam has half the goblin's feet, so what it gets away from it is away from.
      await begun("Goblin Warrior", { ground: "open", sam: { vitals: vitals(60, { speed: 15, initiative: 9 }) } });
      f.put(f.walter, 5, 5);
      f.put(f.sam, 6, 5);
      f.put(f.sarah, 15, 14);
      f.play();
      const did = mine();
      expect(did[0]!.attack).toBeDefined();
      expect(did.some((d) => d.spends?.costs.includes("bonus"))).toBe(true);
      expect(f.lines().some((l) => l.dice.attack?.personId === f.sam && l.dice.attack.targetId === f.walter)).toBe(false);
    });

    it("drops out of sight behind something near, and comes out of it with Advantage", async () => {
      const bow = beast("Goblin Warrior").attacks!.filter((a) => a.name === "Shortbow");
      await begun("Goblin Warrior", { ground: "yard", walter: { attacks: bow } });
      f.put(f.walter, 10, 9);
      f.put(f.sam, 4, 7);
      f.put(f.sarah, 4, 9);
      f.d20s(15);
      f.play();
      expect(mine().some((d) => d.attack)).toBe(true);
      expect(hidden(f.walter)).toBe(true);
      f.until(f.walter);
      f.play();
      const shot = mine().filter((d) => d.attack).at(-1)!.attack!;
      expect(shot.mode).toBe("advantage");
    });

    it("a spy runs for its Bonus Action and strikes in the same turn", async () => {
      await begun("Spy", { ground: "open", walter: { attacks: [blow("Shortsword", 6, "Piercing")], multiattack: "" } });
      f.put(f.walter, 1, 5);
      f.put(f.sam, 10, 5);
      f.put(f.sarah, 16, 14);
      f.play();
      expect(mine().filter((d) => d.attack)).toHaveLength(1);
      expect(f.lines().some((l) => l.dice.spends?.personId === f.walter && l.dice.spends.dash && l.dice.spends.costs.includes("bonus"))).toBe(true);
    });

    it("a bugbear takes hold of somebody, and strikes them", async () => {
      await begun("Bugbear Stalker");
      f.d20s(8);
      f.play();
      expect(mine().map((d) => d.use?.name ?? "strikes")).toContain("Quick Grapple");
      // "with Advantage if the target is Grappled by the bugbear": its Morningstar is the better of the two now.
      expect(mine().filter((d) => d.attack).map((d) => [d.attack!.name, d.attack!.mode])).toEqual([["Morningstar", "advantage"], ["Morningstar", "advantage"]]);
    });

    it("a wisp bends over whoever fell", async () => {
      await begun("Will-o’-Wisp");
      hurt(f.sam, 60);
      f.d20s(5);
      f.play();
      expect(mine().some((d) => d.use?.name === "Consume Life" && d.use.saves![0]!.targetId === f.sam)).toBe(true);
    });
  });
});
