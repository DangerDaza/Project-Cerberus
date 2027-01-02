// What the biggest monsters answer with (docs/rulebook.md R253): a Mummy Lord gone in a whirl of sand, a Shield Guardian
// that steps in for whoever wears its amulet, a Chain Devil's stare, a Nalfeshnee's pursuit, a Shrieker Fungus's shriek, and
// a Marilith's Parry in every turn.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { retortsOf } from "../../src/shared/rulebook-retorts.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf } from "../../src/shared/rulebook-traits.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { boardNow, walkOf, walkWay } from "../../src/server/rulebook/board.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { setGoods } from "../../src/server/rulebook/goods.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { standOf, wayTo, waysOf } from "../../src/shared/rulebook-board.ts";
import { feetApart } from "../../src/shared/rulebook-map.ts";
import { startStory } from "../helpers/app.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const creatures = book.ofKind("creature") as CreatureEntry[];
const entry = (name: string): CreatureEntry => creatures.find((x) => x.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const printed = (creature: string, name: string): string => plain(book.entry(entry(creature).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(name))!.text);
const does = (creature: string, name: string) => retortsOf(beast(creature)).find((x) => x.name === name)!.does;
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Fire Bolt", "Magic Missile", "Fireball"])));
afterEach(() => f.done());

const walter = (name: string, more: Partial<Sheet["vitals"]> = {}): void => f.sheet("walter", { ...beast(name), vitals: { ...beast(name).vitals!, initiative: 0, ...more } } as never);
const swords = (): void => {
  f.sheet("sam", { attacks: [blow("Longsword", 6)], vitals: vitals(60) });
  f.sheet("sarah", { attacks: [blow("Longsword", 6)], vitals: vitals(60) });
};
const at = (who: number) => standOf(boardNow(f.t.world, f.storyId)!, who)!;
const between = (a: number, b: number): number => feetApart(at(a), at(b));
const walk = (who: number, x: number, y: number): void => {
  const board = boardNow(f.t.world, f.storyId)!;
  const v = walkOf(f.t.world, f.storyId, who)!;
  walkWay(f.t.world, f.storyId, who, wayTo(waysOf(board.ground, v, v.feet), v, { x, y })!);
};
const texts = (from = 0): string => f.lines().slice(from).map((l) => l.text).join("\n");

describe("what the book says of them", () => {
  it("is read from each stat block", () => {
    expect(printed("Mummy Lord", "Whirlwind of Sand")).toContain("The mummy adds 2 to its AC against the attack, possibly causing the attack to miss, and the mummy teleports up to 60 feet to an unoccupied space it can see.");
    expect(does("Mummy Lord", "Whirlwind of Sand")).toEqual({ is: "whirls", guard: 2, feet: 60, near: 5 });
    expect(printed("Shield Guardian", "Protection")).toContain("The wearer gains a +5 bonus to AC, including against the triggering attack and possibly causing it to miss, until the start of the guardian's next turn.");
    expect(does("Shield Guardian", "Protection")).toEqual({ is: "shields", plus: 5, feet: 5 });
    expect(printed("Shield Guardian", "Bound")).toContain("If the guardian is within 60 feet of the amulet's wearer, half of any damage the wearer takes (round up) is transferred to the guardian.");
    expect(traitOf(beast("Shield Guardian"), "bound")!.does).toEqual({ is: "bound", feet: 60 });
    expect(printed("Chain Devil", "Unnerving Gaze")).toContain("A creature the devil can see starts its turn within 30 feet of the devil and can see the devil.");
    expect(does("Chain Devil", "Unnerving Gaze")).toMatchObject({ is: "stares", feet: 30 });
    expect(printed("Nalfeshnee", "Pursuit")).toContain("The nalfeshnee uses Teleport, but its destination space must be within 10 feet of the triggering creature.");
    expect(does("Nalfeshnee", "Pursuit")).toEqual({ is: "follows", feet: 120, near: 10 });
    expect(printed("Shrieker Fungus", "Shriek")).toContain("The shrieker emits a shriek audible within 300 feet of itself for 1 minute or until the shrieker dies.");
    expect(does("Shrieker Fungus", "Shriek")).toEqual({ is: "shrieks", feet: 30, heard: 300 });
    expect(printed("Marilith", "Reactive")).toBe("The marilith can take one Reaction on every turn of combat.");
    expect(traitOf(beast("Marilith"), "reactive")).toBeDefined();
  });
});

describe("a Mummy Lord's Whirlwind of Sand", () => {
  const begins = async (): Promise<void> => {
    swords();
    walter("Mummy Lord", { ac: 15 });
    await f.begin("open", "sun");
    f.put(f.walter, 9, 8);
    f.put(f.sam, 10, 8);
    f.put(f.sarah, 15, 12);
  };

  it("turns a blow that only just hit, and has it come out where it blinds whoever is near", async () => {
    await begins();
    const roll = f.hit(f.sam, f.walter, "Longsword");
    // 10 and 5 against 15, and then against 17.
    expect(roll.attack).toMatchObject({ hit: false, ac: 17 });
    expect(texts()).toContain("Reaction. Walter Brask uses Whirlwind of Sand. Sand whirls up around Walter Brask.");
    expect(f.last().text).toMatch(/^Walter Brask is gone in a whirl of sand, and stands \d+ feet from there\. (Sam Calloway|Sarah) cannot see for it until Walter Brask's next turn is over\.$/);
    const blinded = [f.sam, f.sarah].filter((x) => f.whats(x).includes("blinded"));
    expect(blinded.length).toBeGreaterThan(0);
    for (const x of blinded) expect(between(f.walter, x)).toBe(5);
    f.until(f.walter);
    expect(f.whats(blinded[0]!)).toContain("blinded");
    f.next();
    expect(f.whats(blinded[0]!)).not.toContain("blinded");
  });

  it("comes once a round, and not from a blow it does not live through", async () => {
    await begins();
    f.hit(f.sam, f.walter, "Longsword");
    // Its Legendary Actions come between the two turns.
    f.until(f.sarah);
    const n = f.lines().length;
    f.put(f.sarah, at(f.walter).x + 1, at(f.walter).y + 1);
    f.d20s(19);
    f.hit(f.sarah, f.walter, "Longsword");
    expect(texts(n)).not.toContain("Whirlwind of Sand");
    f.until(f.walter);
    f.next();
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: f.hp(f.walter) - 1, kind: "Force" }, quiet);
    f.put(f.sam, at(f.walter).x + 1, at(f.walter).y);
    const m = f.lines().length;
    f.hit(f.sam, f.walter, "Longsword");
    expect(texts(m)).not.toContain("Whirlwind of Sand");
    expect(f.hp(f.walter)).toBe(0);
  });

  it("turns a spell's attack roll as well, and nothing that is no attack roll", async () => {
    await begins();
    f.put(f.sam, 3, 8);
    f.d20s(9);
    walter("Mummy Lord", { ac: 12 });
    const roll = f.cast("Fire Bolt", [f.walter]);
    expect(roll.cast!.results[0]!.attack).toMatchObject({ hit: false, ac: 14 });
    expect(f.last().text).toContain("is gone in a whirl of sand");
    f.until(f.walter);
    f.next();
    const n = f.lines().length;
    f.cast("Magic Missile", [f.walter, f.walter, f.walter]);
    expect(texts(n)).not.toContain("Whirlwind of Sand");
  });

  it("is taken back with the blow it answered", async () => {
    await begins();
    const was = at(f.walter);
    const n = f.lines().length;
    f.hit(f.sam, f.walter, "Longsword");
    expect(linesToTakeBack(f.t.world, f.storyId)).toBe(f.lines().length - n);
    f.takeBack();
    expect(f.lines()).toHaveLength(n);
    expect(at(f.walter)).toMatchObject({ x: was.x, y: was.y });
  });
});

describe("a Shield Guardian and whoever wears its amulet", () => {
  const begins = async (apart = false): Promise<void> => {
    f.sheet("sarah", { ...beast("Shield Guardian"), vitals: { ...beast("Shield Guardian").vitals!, initiative: 5 } });
    f.sheet("walter", { attacks: [blow("Longsword", 6)] });
    await f.begin("open", "sun");
    f.put(f.walter, 9, 8);
    f.put(f.sam, 10, 8);
    f.put(f.sarah, apart ? 14 : 11, 8, "large");
  };
  const harm = (amount: number, kind = "Fire"): void => void changeHitPoints(f.t.world, f.storyId, { personId: f.sam, action: "damage", amount, kind }, quiet);

  it("takes half of what its wearer takes, rounded up", async () => {
    await begins();
    const [mine, its] = [f.hp(f.sam), f.hp(f.sarah)];
    harm(11);
    expect(f.hp(f.sam)).toBe(mine - 5);
    expect(f.hp(f.sarah)).toBe(its - 6);
    expect(f.last().text).toContain("Sarah");
    expect(f.last().dice.book).toMatchObject({ type: "damage", personId: f.sarah, amount: 6, from: "Bound", because: ["Half of what Sam Calloway takes goes to Sarah."] });
    harm(1);
    expect(f.hp(f.sam)).toBe(mine - 5);
    expect(f.hp(f.sarah)).toBe(its - 7);
  });

  it("takes none of it for anybody else, nor once it is dead", async () => {
    f.sheet("walter", { attacks: [blow("Longsword", 6)] });
    await begins();
    const its = f.hp(f.sarah);
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 10, kind: "Fire" }, quiet);
    expect(f.hp(f.sarah)).toBe(its);
    changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "dead" }, quiet);
    const mine = f.hp(f.sam);
    harm(10);
    expect(f.hp(f.sam)).toBe(mine - 10);
  });

  it("is whoever's carries the amulet, before whoever casts spells", async () => {
    await f.story();
    setGoods(f.t.world, f.sarah, "Shield Guardian's amulet");
    f.sheet("walter", { ...beast("Shield Guardian"), vitals: { ...beast("Shield Guardian").vitals!, initiative: 0 } });
    await f.begin("open", "sun");
    // Walter guards nobody: the only one who has the amulet is on the other side.
    const its = f.hp(f.walter);
    changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "damage", amount: 10, kind: "Fire" }, quiet);
    expect(f.hp(f.walter)).toBe(its);
  });

  it("steps in by itself where the app plays it, and is taken back with the blow", async () => {
    f.story = async () => (f.storyId = await startStory(f.t, ["Sam Calloway", "Sarah", "Walter Brask", "Callum Reyes"]));
    await f.story();
    swords();
    f.sheet("walter", { casting: { ability: "int", level: 3, slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Fire Bolt", per: 0, asLevel: 0 }] } });
    await f.begin("open", "sun");
    const callum = f.t.world.listPeople().find((p) => p.name === "Callum Reyes")!.id;
    setSheet(f.t.world, callum, { ...beast("Shield Guardian"), vitals: { ...beast("Shield Guardian").vitals!, initiative: 0 } });
    fightDo(f.t.world, f.storyId, { do: "join", fighter: { personId: callum, side: "against", surprised: false } }, quiet);
    f.put(f.walter, 9, 8);
    f.put(callum, 7, 8, "large");
    f.put(f.sam, 10, 8);
    f.put(f.sarah, 9, 9);
    const n = f.lines().length;
    const roll = f.hit(f.sam, f.walter, "Longsword");
    expect(roll.attack).toMatchObject({ hit: false, ac: 17 });
    expect(texts(n)).toContain("Reaction. Callum Reyes uses Protection. Callum Reyes steps in for Walter Brask.");
    f.takeBack();
    expect(f.lines()).toHaveLength(n);
    f.d20s(18);
    const its = f.hp(callum);
    const was = f.hp(f.walter);
    f.hit(f.sam, f.walter, "Longsword");
    expect([was - f.hp(f.walter), its - f.hp(callum)]).toEqual([2, 2]);
    f.takeBack();
    expect(f.lines()).toHaveLength(n);
    expect([f.hp(f.walter), f.hp(callum)]).toEqual([was, its]);
  });

  it("is asked about by the fight, and gives 5 more Armor Class until its next turn", async () => {
    await begins();
    f.until(f.walter);
    f.d20s(10);
    f.hit(f.walter, f.sam, "Longsword");
    const offer = f.t.play.getState(f.t.world, f.storyId).rulebook!.answer!;
    expect(offer.answers).toEqual([expect.objectContaining({ id: "protection", personId: f.sarah, at: f.sam, would: expect.stringContaining("Sam Calloway would have 5 more Armor Class until its next turn.") })]);
  });
});

describe("a Chain Devil's Unnerving Gaze", () => {
  const begins = async (): Promise<void> => {
    swords();
    walter("Chain Devil");
    await f.begin("open", "sun");
    f.put(f.walter, 9, 8);
    f.put(f.sam, 12, 8);
    f.put(f.sarah, 13, 10);
    f.until(f.walter);
  };

  it("has whoever begins a turn near it Frightened for as long as the turn lasts, once a round", async () => {
    await begins();
    f.d20s(2);
    const n = f.lines().length;
    f.next();
    expect(texts(n)).toContain("Unnerving Gaze. Walter Brask looks Sam Calloway in the eye as their turn begins.");
    expect(f.whats(f.sam)).toContain("frightened");
    f.next();
    expect(f.whats(f.sam)).not.toContain("frightened");
    // Its Reaction is spent.
    expect(f.whats(f.sarah)).not.toContain("frightened");
  });

  it("leaves whoever does not give way alone from then on", async () => {
    await begins();
    f.d20s(19);
    f.next();
    expect(f.whats(f.sam)).not.toContain("frightened");
    f.until(f.walter);
    const n = f.lines().length;
    f.d20s(2);
    f.next();
    expect(texts(n)).not.toContain("looks Sam Calloway in the eye");
    f.next();
    expect(texts(n)).toContain("looks Sarah in the eye");
  });

  it("is not for whoever is farther off, nor where enemies fight plainly", async () => {
    await begins();
    f.put(f.sam, 16, 8);
    f.d20s(2);
    f.next();
    expect(f.whats(f.sam)).not.toContain("frightened");
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    f.next();
    expect(f.whats(f.sarah)).not.toContain("frightened");
  });
});

describe("a Nalfeshnee's Pursuit", () => {
  const begins = async (): Promise<void> => {
    swords();
    walter("Nalfeshnee");
    await f.begin("open", "sun");
    f.put(f.walter, 3, 3, "large");
    f.put(f.sam, 8, 8);
    f.put(f.sarah, 16, 14);
  };

  it("has it beside whoever ends their move out of its reach", async () => {
    await begins();
    walk(f.sam, 10, 10);
    expect(texts()).toMatch(/Reaction\. Walter Brask uses Pursuit\. Walter Brask is gone, and stands 5 feet from Sam Calloway\./);
    expect(between(f.walter, f.sam)).toBe(5);
    const stood = at(f.walter);
    f.next();
    walk(f.sarah, 14, 14);
    // Once a round, and it is taken back with the walk.
    expect(at(f.walter)).toMatchObject({ x: stood.x, y: stood.y });
  });

  it("stays where there is somebody to strike at, and is taken back with the walk", async () => {
    await begins();
    f.put(f.sarah, 5, 5);
    walk(f.sam, 10, 10);
    expect(texts()).not.toContain("Pursuit");
    f.put(f.sarah, 16, 14);
    const n = f.lines().length;
    walk(f.sam, 11, 10);
    expect(texts(n)).toContain("Pursuit");
    f.takeBack();
    expect(f.lines()).toHaveLength(n);
    expect(at(f.walter)).toMatchObject({ x: 3, y: 3 });
  });
});

describe("a Shrieker Fungus's Shriek", () => {
  it("comes once, as somebody walks near it, and never for somebody farther off", async () => {
    swords();
    walter("Shrieker Fungus");
    await f.begin("open", "sun");
    f.put(f.walter, 9, 8);
    f.put(f.sam, 1, 8);
    f.put(f.sarah, 17, 8);
    walk(f.sam, 2, 8);
    expect(texts()).not.toContain("Shriek.");
    walk(f.sam, 4, 8);
    expect(f.last().text).toBe("Reaction. Walter Brask uses Shriek. It shrieks as Sam Calloway comes near, and goes on for a minute. It is heard 300 feet away.");
    const n = f.lines().length;
    f.until(f.walter);
    f.next();
    walk(f.sam, 5, 8);
    expect(texts(n)).not.toContain("Shriek.");
  });
});

describe("a Marilith's Reactive", () => {
  it("turns a blow aside in every turn, and once in each", async () => {
    swords();
    f.sheet("sam", { attacks: [blow("Longsword", 6), blow("Dagger", 4)], vitals: vitals(60) });
    walter("Marilith", { ac: 15 });
    await f.begin("open", "sun");
    f.put(f.walter, 9, 8, "large");
    f.put(f.sam, 11, 8);
    f.put(f.sarah, 8, 8);
    expect(f.hit(f.sam, f.walter, "Longsword").attack!.hit).toBe(false);
    expect(f.left(f.walter).reaction).toBe(false);
    f.next();
    expect(f.left(f.walter).reaction).toBe(true);
    expect(f.hit(f.sarah, f.walter, "Longsword").attack!.hit).toBe(false);
    expect(texts().match(/uses Parry/g)).toHaveLength(2);
    expect(fightNow(f.t.world, f.storyId)!.round).toBe(1);
  });
});
