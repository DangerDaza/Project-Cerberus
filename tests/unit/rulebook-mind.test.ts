// The spells that rule a mind, and two that work on a body (docs/rulebook.md R162 to R166).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { beastLasts, curseLasts, massLasts, monsterLasts, muddle, personLasts, sizeNow } from "../../src/shared/rulebook-mind.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow } from "../../src/server/rulebook/full.ts";
import { grab, sizedSheet } from "../../src/server/rulebook/grapple.ts";
import { blow, spellFight, spellSays, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
let f: SpellFight;
const order = (targetId: number, word: string, more: Record<string, unknown> = {}) => grab(f.t.world, f.storyId, { personId: f.sam, targetId, does: "order", word, ...more }, quiet);
const texts = () => f.lines().map((l) => l.text).join("\n");
const at = (who: number) => standOf(boardNow(f.t.world, f.storyId)!, who)!;
/** Sam's next turn. */
const round = () => {
  f.until(f.walter);
  f.until(f.sam);
};

beforeEach(() => {
  f = spellFight(["Suggestion", "Mass Suggestion", "Dominate Person", "Dominate Monster", "Compulsion", "Confusion", "Eyebite", "Calm Emotions", "Bestow Curse", "Enlarge/Reduce", "Fire Bolt", "Magic Missile", "Sleep"]);
});
afterEach(() => f.done());

describe("the book's words", () => {
  it("are what the app goes by", () => {
    expect(spellSays("mass-suggestion")).toContain("The duration is longer with a spell slot of level 7 (10 days), 8 (30 days), or 9 (366 days).");
    expect([6, 7, 8, 9].map((s) => massLasts(s)?.minutes)).toEqual([undefined, 14400, 43200, 527040]);
    expect(spellSays("dominate-beast")).toContain("level 5 (up to 10 minutes), 6 (up to 1 hour), or 7+ (up to 8 hours)");
    expect([4, 5, 6, 7, 9].map((s) => beastLasts(s)?.minutes)).toEqual([undefined, 10, 60, 480, 480]);
    expect(spellSays("dominate-person")).toContain("level 6 (up to 10 minutes), 7 (up to 1 hour), or 8+ (up to 8 hours)");
    expect([5, 6, 7, 8, 9].map((s) => personLasts(s)?.minutes)).toEqual([undefined, 10, 60, 480, 480]);
    expect(spellSays("dominate-monster")).toContain("a level 9 spell slot (up to 8 hours)");
    expect([8, 9].map((s) => monsterLasts(s)?.minutes)).toEqual([undefined, 480]);
    expect(spellSays("bestow-curse")).toContain("If you use a level 5+ spell slot, the spell doesn't require Concentration, and the duration becomes 8 hours (level 5–6 slot) or 24 hours (level 7–8 slot).");
    expect([3, 4, 5, 6, 7, 8].map((s) => curseLasts(s))).toEqual([undefined, { minutes: 10 }, { minutes: 480, free: true }, { minutes: 480, free: true }, { minutes: 1440, free: true }, { minutes: 1440, free: true }]);
    expect(curseLasts(9)).toMatchObject({ free: true });
    expect([1, 2, 6, 7, 8, 9, 10].map(muddle)).toEqual(["Wander", "Halt", "Halt", "Lash", "Lash", "", ""]);
    expect(spellSays("compulsion")).toContain("Each Charmed target must use as much of its movement as possible to move in that direction on its next turn");
    expect(spellSays("eyebite")).toContain("can't target a creature again if it has succeeded on a save against this casting of the spell");
    expect(spellSays("enlarge-reduce")).toContain("this can't reduce the damage below 1");
  });
});

describe("Suggestion", () => {
  it("to leave: they run, and are out of the fight", async () => {
    await f.begin();
    f.hit(f.sam, f.walter);
    round();
    expect(() => f.cast("Suggestion", [f.walter])).toThrow(/Say which suggestion/);
    f.cast("Suggestion", [f.walter], { choice: "Leave the fight" });
    expect(f.whats(f.walter)).toEqual(expect.arrayContaining(["charmed", "swayed"]));
    expect(f.holding()).toBe("Suggestion");
    f.until(f.walter);
    expect(f.whats(f.walter)).toContain("commanded");
    f.play();
    if (fightNow(f.t.world, f.storyId)?.turn === f.walter) f.play();
    expect(fightNow(f.t.world, f.storyId)?.fighters.some((x) => x.personId === f.walter) ?? false).toBe(false);
  });
  it("to stand aside: they do nothing, until somebody on the caster's side hurts them", async () => {
    await f.begin();
    f.cast("Suggestion", [f.walter], { choice: "Stand aside" });
    f.until(f.walter);
    const was = f.hp(f.sam) + f.hp(f.sarah);
    f.play();
    expect(f.hp(f.sam) + f.hp(f.sarah)).toBe(was);
    expect(texts()).toContain("stands where they are");
    f.until(f.sam);
    f.hit(f.sam, f.walter);
    expect(f.whats(f.walter)).not.toContain("swayed");
    expect(f.whats(f.walter)).not.toContain("charmed");
  });
  it("Mass Suggestion is held by nobody", async () => {
    await f.begin();
    f.cast("Mass Suggestion", [f.walter], { choice: "Stand aside", slot: 7 });
    expect(f.holding()).toBe("");
    expect(f.held(f.walter).find((g) => g.what === "swayed")?.minutes).toBe(14400);
  });
});

describe("Dominate", () => {
  it("has them fight for the caster, for whom they are told, and an order costs nothing", async () => {
    await f.begin();
    f.cast("Dominate Person", [f.walter]);
    expect(f.whats(f.walter)).toEqual(expect.arrayContaining(["charmed", "ruled"]));
    expect(() => order(f.walter, "dance")).toThrow(/Say what they are to do/);
    order(f.walter, "fight", { at: f.sarah });
    expect(f.last().text).toContain("go for Sarah");
    expect(f.left(f.sam).bonus).toBe(true);
    expect(f.held(f.walter).filter((g) => g.what === "ruled")).toHaveLength(1);
    order(f.walter, "stay");
    expect(f.held(f.walter).find((g) => g.what === "ruled")).toMatchObject({ word: "stay" });
    expect(f.held(f.walter).find((g) => g.what === "ruled")?.foe).toBeUndefined();
    f.until(f.walter);
    const was = f.hp(f.sam) + f.hp(f.sarah);
    f.play();
    expect(f.hp(f.sam) + f.hp(f.sarah)).toBe(was);
    f.until(f.sarah);
    expect(() => order(f.walter, "fight")).toThrow(/not Sam/);
  });
  it("leaves the caster's own side alone while they fight for it", async () => {
    await f.begin();
    f.cast("Dominate Person", [f.walter]);
    f.until(f.walter);
    const was = f.hp(f.sam) + f.hp(f.sarah);
    f.play();
    expect(f.hp(f.sam) + f.hp(f.sarah)).toBe(was);
    expect(fightNow(f.t.world, f.storyId)!.fighters.find((x) => x.personId === f.walter)!.side).toBe("against");
  });
  it("asks for the saving throw again each time they are hurt, and a success ends it", async () => {
    await f.begin();
    f.cast("Dominate Person", [f.walter]);
    f.until(f.sarah);
    f.hit(f.sarah, f.walter);
    expect(f.lines().filter((l) => l.dice.check?.due?.source === "Dominate Person")).toHaveLength(1);
    expect(f.whats(f.walter)).toContain("ruled");
    f.until(f.sam);
    f.until(f.sarah);
    f.d20s(10, 15);
    f.hit(f.sarah, f.walter);
    expect(f.lines().filter((l) => l.dice.check?.due?.source === "Dominate Person")).toHaveLength(2);
    expect(f.whats(f.walter)).not.toContain("ruled");
    expect(f.whats(f.walter)).not.toContain("charmed");
    expect(f.holding()).toBe("");
  });
});

describe("Compulsion", () => {
  it("points for a Bonus Action, moves them as their turn begins, and rolls the saving throw", async () => {
    await f.begin("open");
    f.put(f.sam, 5, 5);
    f.put(f.walter, 7, 5);
    f.cast("Compulsion", [f.walter]);
    order(f.walter, "away");
    expect(f.left(f.sam).bonus).toBe(false);
    expect(() => order(f.walter, "away")).toThrow(/Bonus Action/);
    const from = at(f.walter);
    f.until(f.walter);
    expect(Math.abs(at(f.walter).x - 5) + Math.abs(at(f.walter).y - 5)).toBeGreaterThan(Math.abs(from.x - 5) + Math.abs(from.y - 5));
    expect(f.whats(f.walter)).not.toContain("driven");
    expect(f.whats(f.walter)).toContain("charmed");
    expect(f.lines().filter((l) => l.dice.check?.personId === f.walter)).toHaveLength(1);
    expect(f.left(f.walter).actions).toBe(1);
  });
  it("a success ends it for them", async () => {
    await f.begin();
    f.cast("Compulsion", [f.walter]);
    order(f.walter, "toward");
    f.until(f.sarah);
    f.d20s(15);
    f.until(f.walter);
    expect(f.whats(f.walter)).not.toContain("charmed");
  });
});

describe("Confusion", () => {
  const with10 = async (d: number, map = false) => {
    await f.begin(map ? "open" : undefined);
    if (map) {
      f.put(f.sam, 5, 5);
      f.put(f.sarah, 5, 6);
      f.put(f.walter, 6, 5);
    }
    f.cast("Confusion", [f.walter]);
    expect(f.whats(f.walter)).toEqual(expect.arrayContaining(["confused", "no-reaction"]));
    f.until(f.sarah);
    f.dies(d, 2);
    f.until(f.walter);
  };
  it("2 to 6: they do not move, and take no action", async () => {
    await with10(4);
    expect(f.left(f.walter)).toMatchObject({ actions: 0, bonus: false });
    f.play();
    expect(texts()).toContain("throws a 4 on 1d10");
  });
  it("1: they wander off the way a d4 says", async () => {
    await with10(1, true);
    const was = at(f.walter);
    f.next();
    expect(at(f.walter).x).toBeGreaterThan(was.x);
  });
  it("7 or 8: one blow at whoever is near", async () => {
    await with10(7, true);
    const was = f.hp(f.sam) + f.hp(f.sarah);
    f.play();
    expect(f.lines().filter((l) => l.dice.attack?.personId === f.walter)).toHaveLength(1);
    expect(f.hp(f.sam) + f.hp(f.sarah)).toBeLessThan(was);
  });
  it("9 or 10: the turn is theirs, without a Bonus Action", async () => {
    await with10(9);
    expect(f.left(f.walter)).toMatchObject({ actions: 1, bonus: false, reaction: false });
  });
});

describe("Eyebite", () => {
  it("asleep, until somebody shakes them awake", async () => {
    await f.begin();
    f.cast("Eyebite", [f.sarah], { choice: "Asleep" });
    expect(f.whats(f.sarah)).toContain("unconscious");
    round();
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sarah, does: "wake" }, quiet);
    expect(f.whats(f.sarah)).not.toContain("unconscious");
    expect(f.left(f.sam).actions).toBe(0);
  });
  it("panicked: every turn they run", async () => {
    await f.begin();
    f.cast("Eyebite", [f.walter], { choice: "Panicked" });
    for (let n = 0; n < 2; n++) {
      f.until(f.walter);
      expect(f.held(f.walter).find((g) => g.what === "commanded")).toMatchObject({ word: "Flee" });
      f.play();
      f.until(f.sam);
    }
    expect(texts()).toContain("with the Dash action");
  });
  it("turns on somebody else for a Magic action, and never on whoever withstood it", async () => {
    await f.begin();
    f.d20s(15);
    f.cast("Eyebite", [f.walter], { choice: "Sickened" });
    expect(f.holding()).toBe("Eyebite");
    round();
    expect(() => f.cast("Eyebite", [f.walter], { choice: "Sickened", again: true })).toThrow(/withstood/);
    f.d20s(5);
    f.cast("Eyebite", [f.sarah], { choice: "Sickened", again: true });
    expect(f.whats(f.sarah)).toContain("poisoned");
    expect(f.left(f.sam).actions).toBe(0);
  });
});

describe("Calm Emotions", () => {
  it("a friend who is to be calm makes no saving throw, and cannot be Charmed", async () => {
    await f.begin();
    const c = f.cast("Calm Emotions", [f.sarah], { choice: "Calm" });
    expect(c.cast!.results[0]!.save?.success).not.toBe(true);
    expect(f.whats(f.sarah)).toContain("calmed");
  });
  it("indifferent: they leave the caster's side alone, until one of theirs is hurt", async () => {
    await f.begin();
    f.cast("Calm Emotions", [f.walter], { choice: "Indifferent" });
    f.until(f.walter);
    const was = f.hp(f.sam) + f.hp(f.sarah);
    f.play();
    expect(f.hp(f.sam) + f.hp(f.sarah)).toBe(was);
    f.until(f.sam);
    f.hit(f.sam, f.walter);
    expect(f.whats(f.walter)).not.toContain("indifferent");
  });
});

describe("Bestow Curse", () => {
  it("an ability: Disadvantage on its checks and saving throws", async () => {
    await f.begin();
    f.cast("Bestow Curse", [f.walter], { choice: "Strength" });
    const check = rollCheckNow(f.t.world, f.storyId, { personId: f.walter, kind: "check", ability: "str", dc: 10 }, quiet);
    expect(check.check?.mode).toBe("disadvantage");
    const other = rollCheckNow(f.t.world, f.storyId, { personId: f.walter, kind: "check", ability: "dex", dc: 10 }, quiet);
    expect(other.check?.mode).toBe("normal");
  });
  it("lost turns: a failed saving throw leaves them only the Dodge action", async () => {
    await f.begin();
    f.cast("Bestow Curse", [f.walter], { choice: "Lost turns" });
    f.until(f.walter);
    expect(f.whats(f.walter)).toContain("cowed");
    expect(f.left(f.walter).actions).toBe(0);
    expect(() => f.hit(f.walter, f.sam)).toThrow(/guard themselves/);
    f.play();
    f.until(f.sarah);
    f.d20s(15);
    f.until(f.walter);
    expect(f.whats(f.walter)).not.toContain("cowed");
    expect(f.left(f.walter).actions).toBe(1);
  });
  it("deeper wounds: 1d8 more from the caster, by hand and by spell, and from nobody else", async () => {
    await f.begin();
    f.cast("Bestow Curse", [f.walter], { choice: "Deeper wounds", slot: 5 });
    expect(f.holding()).toBe("");
    round();
    expect(f.hit(f.sam, f.walter).attack!.damage.some((d) => d.kind === "Necrotic")).toBe(true);
    f.until(f.sarah);
    expect(f.hit(f.sarah, f.walter).attack!.damage.some((d) => d.kind === "Necrotic")).toBe(false);
    f.until(f.sam);
    const bolt = f.cast("Fire Bolt", [f.walter]).cast!.results[0]!;
    expect(bolt.damage.filter((d) => d.kind === "Necrotic")).toHaveLength(1);
  });
});

describe("Enlarge/Reduce", () => {
  it("larger: a friend rolls nothing, hits for 1d4 more, and is a size up", async () => {
    await f.begin();
    f.cast("Enlarge/Reduce", [f.sarah], { choice: "Enlarge" });
    expect(f.whats(f.sarah)).toContain("enlarged");
    expect(sizedSheet(f.t.world, f.storyId, f.sarah).size).toBe("large");
    f.until(f.sarah);
    const was = f.hp(f.walter);
    f.hit(f.sarah, f.walter);
    expect(was - f.hp(f.walter)).toBe(6);
    expect(rollCheckNow(f.t.world, f.storyId, { personId: f.sarah, kind: "check", ability: "str", dc: 10 }, quiet).check?.mode).toBe("advantage");
  });
  it("smaller: 1d4 less, never below 1", async () => {
    f.sheet("walter", { attacks: [{ ...blow("Fists"), damage: [{ count: 1, sides: 4, plus: 0, kind: "Bludgeoning" }] }] });
    await f.begin();
    f.cast("Enlarge/Reduce", [f.walter], { choice: "Reduce" });
    f.until(f.walter);
    const was = f.hp(f.sam);
    f.hit(f.walter, f.sam);
    // A 2 on the die, and a 2 off it: 1 is left.
    expect(was - f.hp(f.sam)).toBe(1);
    expect(sizeNow([], 1, "tiny")).toBe("tiny");
  });
  it("an enemy who makes the saving throw is spared, and nothing is held", async () => {
    await f.begin();
    f.d20s(15);
    f.cast("Enlarge/Reduce", [f.walter], { choice: "Reduce" });
    expect(f.whats(f.walter)).not.toContain("reduced");
    expect(f.holding()).toBe("");
  });
});
