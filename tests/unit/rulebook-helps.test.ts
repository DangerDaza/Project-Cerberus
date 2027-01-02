// What the app's own fighters do about what goes on by itself (docs/rulebook.md R264): a fire, a wound that bleeds, a
// sleep that shaking ends, a Troll that gets up again, a spell that holds a friend, and a place where it hurts to be.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { stopWorth } from "../../src/shared/rulebook-choose.ts";
import { BURNS } from "../../src/shared/rulebook-fire.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import { feetApart } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { startStory } from "../helpers/app.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
const book = srd();
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const printed = (name: string, line: string): string => book.entry(entry(name).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => e.name.startsWith(line))!.text.replace(/\u2019/g, "'").replace(/\*/g, "");

let f: SpellFight;
beforeEach(() => void (f = spellFight([])));
afterEach(() => f.done());

const at = (who: number) => standOf(boardNow(f.t.world, f.storyId)!, who)!;
const hurt = (who: number, amount: number, kind = ""): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount, kind }, quiet);
/** Puts something on somebody, as a line of the fight's would. */
const gives = (...list: Partial<Given>[]): void => {
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives: list.map((g) => ({ by: f.walter, source: "a blow", until: "fight", who: "", ...g }) as Given) };
  f.t.world.addMessage({ storyId: f.storyId, sceneId: f.t.world.currentScene(f.storyId)!.id, turnId: null, role: "event", kind: "dice", text: "Something happens.", data });
};
const burns = (who: number): void => gives({ what: "burning", personId: who, source: "Burning", starts: { ...BURNS } });
const bleeds = (who: number): void => gives({ what: "bleeding", personId: who, source: "Infernal wound", until: "minute", starts: { count: 3, sides: 6, kind: "" }, stanch: 12 });
const has = (who: number, what: string): boolean => lastingNow(f.t.world, f.storyId).some((g) => g.personId === who && g.what === what);
/** The turn of whoever's it is, played by the app, and the lines of it. */
const plays = (): { text: string; dice: DiceRoll }[] => {
  const before = f.lines().length;
  f.play();
  return f.lines().slice(before);
};
const why = (lines: { dice: DiceRoll }[]): string[] => lines.flatMap((l) => (l.dice.tell?.thinks ? [l.dice.tell.says] : []));
const did = (lines: { dice: DiceRoll }[], what: string): boolean => lines.some((l) => l.dice.use?.action === what);

/** Callum Reyes comes in against them as well. */
const joins = (x: number, y: number, sheet: Record<string, unknown> = {}): number => {
  const callum = f.t.world.listPeople().find((p) => p.name === "Callum Reyes")!.id;
  setSheet(f.t.world, callum, { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 3, vitals: vitals(60), attacks: [blow("Spear", 6, "Piercing")], ...sheet });
  fightDo(f.t.world, f.storyId, { do: "join", fighter: { personId: callum, side: "against", surprised: false } }, quiet);
  f.put(callum, x, y);
  return callum;
};
/** A caster's sheet, for Walter. */
const CASTS = (...spells: string[]) => ({ ability: "wis", level: 9, slots: [4, 3, 3, 3, 1, 0, 0, 0, 0], pact: null, dc: 30, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

/** Walter stands against them both, and does little. */
async function begins(sarah: Record<string, unknown> = {}, sam: Record<string, unknown> = {}): Promise<void> {
  f.story = async () => (f.storyId = await startStory(f.t, ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"]));
  f.sheet("walter", { vitals: vitals(200), attacks: [blow("Spear", 6, "Piercing")] });
  f.sheet("sarah", { vitals: vitals(60), attacks: [blow("Spear", 6, "Piercing")], ...sarah });
  f.sheet("sam", { vitals: vitals(60), attacks: [blow("Spear", 6, "Piercing")], ...sam });
  await f.begin("open");
  f.put(f.sam, 4, 9);
  f.put(f.sarah, 5, 9);
  f.put(f.walter, 7, 9);
}

describe("what ending something is worth", () => {
  const w = { hp: 30, max: 60, output: 8, incoming: [] };
  it("is more the longer the fight goes on, and the nearer it brings them to the ground", () => {
    expect(stopWorth(w, 0, 3)).toBe(0);
    expect(stopWorth(w, 2.5, 3)).toBeGreaterThan(stopWorth(w, 2.5, 1));
    expect(stopWorth({ ...w, hp: 4 }, 2.5, 3)).toBeGreaterThan(stopWorth(w, 2.5, 3) * 2);
  });
  it("is what steadying them is, for somebody who is down", () => {
    expect(stopWorth({ ...w, hp: 0 }, 2.5, 1)).toBeGreaterThan(stopWorth(w, 2.5, 3));
  });
});

describe("a fire", () => {
  it("is rolled out by whoever it could bring down", async () => {
    await begins();
    hurt(f.sarah, 54);
    burns(f.sarah);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah has to get the fire out."]);
    expect(did(lines, "douse")).toBe(true);
    expect(has(f.sarah, "burning")).toBe(false);
  });

  it("is left alone by somebody whole, while there is somebody to strike", async () => {
    await begins({ attacks: [blow("Battleaxe", 12, "Slashing")] });
    f.put(f.walter, 6, 9);
    hurt(f.walter, 190);
    burns(f.sarah);
    f.until(f.sarah);
    const lines = plays();
    expect(did(lines, "douse")).toBe(false);
    expect(lines.some((l) => l.dice.attack?.personId === f.sarah)).toBe(true);
  });

  it("is smothered for a friend who lies dying in it, before anything else is done for them", async () => {
    await begins({}, {});
    f.put(f.sam, 4, 12);
    hurt(f.sam, 60);
    burns(f.sam);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah goes to put out the fire on Sam Calloway."]);
    expect(has(f.sam, "burning")).toBe(false);
    expect(feetApart(at(f.sarah), at(f.sam))).toBe(5);
  });

  it("is put out by an enemy too, and by an animal; a thing with no mind burns on", async () => {
    for (const [name, max, lost, puts] of [["Bandit", 60, 57, true], ["Wolf", 12, 6, true], ["Skeleton", 60, 57, false]] as const) {
      await begins();
      f.sheet("walter", { ...beast(name), vitals: { ...beast(name).vitals!, hpMax: max } });
      hurt(f.walter, lost);
      burns(f.walter);
      f.until(f.walter);
      // The fire has had its bite as the turn began.
      expect(standingNow(f.t.world, f.storyId, f.walter).hp, name).toBe(max - lost - 2);
      expect(did(plays(), "douse"), name).toBe(puts);
    }
  });

  it("is nothing to somebody it cannot hurt", async () => {
    await begins({ vitals: vitals(60, { immune: ["Fire"] }) });
    hurt(f.sarah, 54);
    burns(f.sarah);
    f.until(f.sarah);
    expect(did(plays(), "douse")).toBe(false);
  });
});

describe("a wound that bleeds on", () => {
  it("is closed by whoever has it, where they are likely to", async () => {
    await begins({ scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 } });
    hurt(f.sarah, 40);
    bleeds(f.sarah);
    f.until(f.sarah);
    f.d20s(18);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah presses a hand on the wound: it will not stop bleeding by itself."]);
    expect(has(f.sarah, "bleeding")).toBe(false);
  });

  it("and for a friend it may bring down", async () => {
    await begins({ scores: { str: 10, dex: 10, con: 10, int: 10, wis: 18, cha: 10 } });
    hurt(f.sam, 50);
    bleeds(f.sam);
    f.until(f.sarah);
    f.d20s(18);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah goes to close the wound Sam Calloway is bleeding from."]);
    expect(has(f.sam, "bleeding")).toBe(false);
  });
});

describe("a sleep that shaking ends", () => {
  it("is ended for a friend", async () => {
    await begins({}, { attacks: [blow("Battleaxe", 12, "Slashing")] });
    gives({ what: "unconscious", personId: f.sam, source: "Sleep", until: "minute" });
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah goes to shake Sam Calloway awake."]);
    expect(has(f.sam, "unconscious")).toBe(false);
  });
});

describe("a Troll that lies there", () => {
  const TORCH = { name: "Torch", bonus: 3, reach: "melee", span: "", damage: [{ count: 0, sides: 0, plus: 1, kind: "Fire" }], rider: "" };
  const falls = async (sarah: Record<string, unknown>): Promise<void> => {
    f.sheet("walter", { ...beast("Troll"), vitals: { ...beast("Troll").vitals!, initiative: 0 } });
    f.sheet("sarah", { vitals: vitals(60), ...sarah });
    f.sheet("sam", { vitals: vitals(60), attacks: [blow("Spear", 6, "Piercing")] });
    await f.begin("open");
    f.put(f.sam, 4, 9);
    f.put(f.sarah, 5, 9);
    f.put(f.walter, 7, 9, "large");
  };
  it("gets up again by the book, unless it is burned", () => {
    expect(printed("Troll", "Regeneration")).toContain("If the troll takes Acid or Fire damage, this trait doesn't function on the troll's next turn. The troll dies only if it starts its turn with 0 Hit Points and doesn't regenerate.");
  });

  it("is burned where it lies, once they have seen its wounds close", async () => {
    await falls({ attacks: [blow("Battleaxe", 12, "Slashing"), TORCH] });
    f.until(f.walter);
    hurt(f.walter, 30);
    f.next();
    f.until(f.walter);
    f.next();
    f.until(f.sarah);
    hurt(f.walter, 400);
    expect(standingNow(f.t.world, f.storyId, f.walter).state).toBe("stable");
    f.d20s(15);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah sees to it that Walter Brask does not get up again."]);
    expect(lines.some((l) => l.text.includes("with Torch") && l.text.includes("the Acid or Fire damage keeps their wounds open"))).toBe(true);
    expect(standingNow(f.t.world, f.storyId, f.walter).state).toBe("dead");
  });

  it("and is left by somebody who has never seen it", async () => {
    await falls({ attacks: [blow("Battleaxe", 12, "Slashing"), TORCH] });
    f.until(f.sarah);
    hurt(f.walter, 400);
    expect(plays().some((l) => l.text.includes("with Torch"))).toBe(false);
  });
});

describe("an enemy whose spell holds a friend", () => {
  it("is gone for, to break it, before one who stands nearer and is worse hurt", async () => {
    await begins({ attacks: [blow("Battleaxe", 12, "Slashing")] });
    f.sheet("walter", { vitals: vitals(200), attacks: [blow("Spear", 6, "Piercing")], casting: CASTS("Hold Person") });
    f.until(f.walter);
    f.d20s(2);
    f.cast("Hold Person", [f.sam], {}, f.walter);
    expect(has(f.sam, "paralyzed")).toBe(true);
    const callum = joins(6, 9);
    f.until(f.sarah);
    f.d20s(15, 2);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah goes for Walter Brask, to break what holds Sam Calloway."]);
    expect(lines.some((l) => l.dice.attack?.targetId === callum)).toBe(false);
    expect(has(f.sam, "paralyzed")).toBe(false);
  });
});

describe("a place where it hurts to be", () => {
  it("is stepped out of by whoever fights there, without giving anybody an opening", async () => {
    await begins();
    f.sheet("walter", { vitals: vitals(200), attacks: [blow("Spear", 6, "Piercing")], casting: CASTS("Moonbeam") });
    f.put(f.walter, 12, 14);
    const callum = joins(6, 9, { vitals: vitals(200) });
    f.until(f.walter);
    f.cast("Moonbeam", [], { area: { x: 5, y: 9 } }, f.walter);
    f.until(f.sarah);
    expect(has(f.sarah, "within")).toBe(true);
    const lines = plays();
    expect(lines.some((l) => l.dice.attack?.targetId === callum)).toBe(true);
    expect(has(f.sarah, "within")).toBe(false);
    expect(feetApart(at(f.sarah), at(callum))).toBe(5);
    expect(lines.some((l) => l.dice.attack?.personId === callum)).toBe(false);
  });
});
