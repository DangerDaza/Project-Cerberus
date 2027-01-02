// What somebody carries and uses with a button (docs/rulebook.md R220): potions of healing, Antitoxin, a Healer's Kit
// and first aid, what is thrown in place of an attack, and Basic Poison. Each against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { FIRST_AID_DC, KIT_USES, NET_DC, OIL_BURNS, POTIONS, carriedNamed, throwDc } from "../../src/shared/rulebook-carried.ts";
import type { ActionView, UseRequest } from "../../src/shared/rulebook-classes.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "");
const words = (id: string): string =>
  plain(
    (book.section(id)?.section.blocks ?? book.entry(id)!.at.section.blocks)
      .map((b: RuleBlock) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
      .join("\n"),
  );

const SAM = "Sam Calloway";
const SARAH = "Sarah";
const WALTER = "Walter Brask";

describe("what the book says", () => {
  const gear = (id: string): string => words(`equipment/adventuring-gear/${id}`);
  it("the flasks, the net and the poison", () => {
    const thrown = "Dexterity saving throw (DC 8 plus your Dexterity modifier and Proficiency Bonus)";
    for (const id of ["acid-25-gp", "alchemists-fire-50-gp", "holy-water-25-gp", "net-1-gp"]) expect(gear(id)).toContain("When you take the Attack action, you can replace one of your attacks with throwing a");
    expect(gear("oil-1-sp")).toContain("When you take the Attack action, you can replace one of your attacks with throwing an Oil flask.");
    for (const id of ["acid-25-gp", "alchemists-fire-50-gp", "holy-water-25-gp", "net-1-gp", "oil-1-sp"]) expect(gear(id)).toContain(thrown);
    for (const id of ["acid-25-gp", "alchemists-fire-50-gp", "holy-water-25-gp", "oil-1-sp"]) expect(gear(id)).toContain("within 20 feet of yourself");
    expect(gear("acid-25-gp")).toContain("or take 2d6 Acid damage.");
    expect(gear("alchemists-fire-50-gp")).toContain("or take 1d4 Fire damage and start burning");
    expect(gear("holy-water-25-gp")).toContain("or take 2d8 Radiant damage if it is a Fiend or an Undead.");
    expect(gear("oil-1-sp")).toContain(`If the target takes Fire damage before the oil dries (after 1 minute), the target takes an extra ${OIL_BURNS} Fire damage from burning oil.`);
    expect(gear("net-1-gp")).toContain("Target a creature you can see within 15 feet of yourself.");
    expect(gear("net-1-gp")).toContain("The target succeeds automatically if it is Huge or larger.");
    expect(gear("net-1-gp")).toContain(`the target or a creature within 5 feet of it must take an action to make a DC ${NET_DC} Strength (Athletics) check, freeing the Restrained creature on a success.`);
    expect(gear("poison-basic-100-gp")).toContain("As a Bonus Action, you can use a vial of Basic Poison to coat one weapon or up to three pieces of ammunition.");
    expect(gear("poison-basic-100-gp")).toContain("takes an extra 1d4 Poison damage. Once applied, the poison retains potency for 1 minute or until its damage is dealt, whichever comes first.");
    expect(throwDc({ scores: { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2 })).toBe(12);
  });
  it("potions, Antitoxin, the kit and first aid", () => {
    expect(gear("potion-of-healing-50-gp")).toContain("As a Bonus Action, you can drink it or administer it to another creature within 5 feet of yourself.");
    expect(gear("potion-of-healing-50-gp")).toContain("regains 2d4 + 2 Hit Points");
    expect(gear("antitoxin-50-gp")).toContain("As a Bonus Action, you can drink a vial of Antitoxin to gain Advantage on saving throws to avoid or end the Poisoned condition for 1 hour.");
    expect(gear("healers-kit-5-gp")).toContain("A Healer's Kit has ten uses. As a Utilize action, you can expend one of its uses to stabilize an Unconscious creature that has 0 Hit Points");
    expect(KIT_USES).toBe(10);
    expect(words("playing-the-game/damage-and-healing/dropping-to-0-hit-points/stabilizing-a-character")).toContain(
      `You can take the Help action to try to stabilize a creature with 0 Hit Points, which requires a successful DC ${FIRST_AID_DC} Wisdom (Medicine) check.`,
    );
    expect(Object.values(POTIONS)).toContainEqual({ name: "Potion of Supreme Healing", count: 10, plus: 20 });
  });
});

describe("used in a fight", () => {
  let t: TestApp;
  let storyId: number;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 5;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });
  const sam = (): number => personId(t.world, SAM);
  const sarah = (): number => personId(t.world, SARAH);
  const walter = (): number => personId(t.world, WALTER);
  const scores = { str: 14, dex: 14, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (initiative: number, more: Record<string, unknown> = {}) => ({ hpMax: 60, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const sword = { name: "Shortsword", reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };
  const bow = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 9, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };
  const club = { name: "Club", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
  /** Sam is a level 5 Fighter with a pack, Sarah stands with them, and Walter against them. Sam comes first. */
  const begun = async (pack: string, more: { sam?: Record<string, unknown>; walter?: Record<string, unknown> } = {}): Promise<void> => {
    setSheet(t.world, sam(), { scores, proficiency: 3, vitals: vitals(9), attacks: [sword, bow, club], character: { cls: "class:fighter", level: 5 }, ...more.sam } as never);
    setSheet(t.world, sarah(), { scores, vitals: vitals(1), attacks: [club] } as never);
    setSheet(t.world, walter(), { scores: { ...scores, dex: 10 }, vitals: vitals(5), attacks: [club], ...more.walter } as never);
    setGoods(t.world, sam(), pack);
    storyId = await startStory(t, [WALTER, SARAH]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: walter(), side: "against", surprised: false }, { personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }] }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
  };
  const until = (who: number): void => {
    do fightDo(t.world, storyId, { do: "next" }, quiet);
    while (fightNow(t.world, storyId)!.turn !== who);
  };
  const offered = (id: string): ActionView | undefined => usesView(t.world, storyId).find((u) => u.personId === sam())?.actions.find((a) => a.id === id);
  const use = (action: string, more: Partial<UseRequest> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, quiet);
  const has = (who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name.toLowerCase()).sort();
  const on = (who: number, what: Given["what"]): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who && g.what === what);
  const hp = (who: number): number => standingNow(t.world, storyId, who).hp;
  const hurt = (who: number, amount: number, kind = ""): void => void changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount, kind }, quiet);
  const count = (name: string): number => goodsOf(t.world, sam()).things.find((x) => x.name === name)?.count ?? 0;
  const text = (): string => t.world.listMessages(storyId).at(-1)!.text;

  it("a potion is a Bonus Action, drunk or given, and wakes whoever is down", async () => {
    await begun("3 healing potions");
    hurt(sam(), 20);
    expect(offered("carried-potion-of-healing")).toMatchObject({ takes: "bonus", why: "" });
    use("carried-potion-of-healing");
    expect(hp(sam())).toBe(46);
    expect(text()).toContain("Sam Calloway drinks a Potion of Healing.");
    expect(goodsOf(t.world, sam()).things[0]!.count).toBe(2);
    expect(turnLeftNow(t.world, storyId, sam())!.left).toMatchObject({ actions: 1, bonus: false });
    // No second one in the same turn.
    expect(() => use("carried-potion-of-healing")).toThrow(/Bonus Action/);
    hurt(sarah(), 60);
    expect(standingNow(t.world, storyId, sarah()).state).toBe("dying");
    until(sam());
    use("carried-potion-of-healing", { target: sarah() });
    expect(standingNow(t.world, storyId, sarah())).toMatchObject({ state: "up", hp: 6 });
    // Taken back, the potion is in the pack again.
    t.play.undo(t.world, storyId);
    expect(goodsOf(t.world, sam()).things[0]!.count).toBe(2);
  });

  it("nothing is offered to somebody with nothing of the kind, and nothing they do not carry can be used", async () => {
    await begun("Ladder\n10 GP");
    expect(usesView(t.world, storyId).find((u) => u.personId === sam())!.actions.filter((a) => a.id.startsWith("carried-"))).toEqual([]);
    expect(() => use("carried-acid", { target: walter() })).toThrow("They do not carry that");
  });

  it("Acid takes one attack of the Attack action, and the other is still there", async () => {
    await begun("2 vials of Acid");
    const acid = offered("carried-acid")!;
    expect(acid.says).toContain("DC 13");
    expect(acid.asks).toMatchObject([{ kind: "target", first: walter(), self: false }]);
    use("carried-acid", { target: walter() });
    expect(hp(walter())).toBe(56);
    expect(text()).toContain("Walter Brask is splashed with it.");
    expect(turnLeftNow(t.world, storyId, sam())!.left).toMatchObject({ actions: 0, attacks: 1 });
    bookDice.d20 = () => 18;
    use("carried-acid", { target: walter() });
    expect(hp(walter())).toBe(56);
    expect(goodsOf(t.world, sam()).things).toEqual([]);
    expect(turnLeftNow(t.world, storyId, sam())!.left.attacks).toBe(0);
  });

  it("Alchemist's Fire burns on, and oil burns with it", async () => {
    await begun("Alchemist's Fire\nFlask of Oil");
    use("carried-oil", { target: walter() });
    expect(on(walter(), "oiled")).toHaveLength(1);
    expect(hp(walter())).toBe(60);
    use("carried-alchemist-s-fire", { target: walter() });
    // 2 from the flask and 5 from the oil, once.
    expect(hp(walter())).toBe(53);
    expect(on(walter(), "oiled")).toEqual([]);
    expect(on(walter(), "burning")).toHaveLength(1);
    until(walter());
    expect(hp(walter())).toBe(51);
    grab(t.world, storyId, { personId: walter(), targetId: walter(), does: "douse" }, quiet);
    expect(on(walter(), "burning")).toEqual([]);
  });

  it("oil dries after a minute, and no other damage lights it", async () => {
    await begun("Oil");
    use("carried-oil", { target: walter() });
    hurt(walter(), 3, "Cold");
    expect(hp(walter())).toBe(57);
    expect(on(walter(), "oiled")).toHaveLength(1);
    hurt(walter(), 3, "Fire");
    expect(hp(walter())).toBe(49);
    expect(on(walter(), "oiled")).toEqual([]);
    hurt(walter(), 3, "Fire");
    expect(hp(walter())).toBe(46);
  });

  it("Holy Water harms a Fiend or an Undead, and is only water to anybody else", async () => {
    await begun("2 Holy Water", { walter: { kind: "Undead" } });
    use("carried-holy-water", { target: walter() });
    expect(hp(walter())).toBe(56);
    setSheet(t.world, walter(), { scores, vitals: vitals(5), attacks: [club], kind: "Humanoid" } as never);
    use("carried-holy-water", { target: walter() });
    expect(hp(walter())).toBe(56);
    expect(text()).toContain("It is only water to them.");
  });

  it("a net holds whoever fails, until they or somebody beside them pull them out of it", async () => {
    await begun("2 Nets");
    use("carried-net", { target: walter() });
    expect(has(walter())).toEqual(["restrained"]);
    expect(on(walter(), "restrained")[0]!.breaks).toBe(10);
    until(walter());
    bookDice.d20 = () => 3;
    grab(t.world, storyId, { personId: walter(), targetId: walter(), does: "break" }, quiet);
    expect(has(walter())).toEqual(["restrained"]);
    until(walter());
    bookDice.d20 = () => 15;
    grab(t.world, storyId, { personId: walter(), targetId: walter(), does: "break" }, quiet);
    expect(has(walter())).toEqual([]);
  });

  it("in a fight a flask is thrown at somebody who is in it", async () => {
    await begun("2 Acid");
    fightDo(t.world, storyId, { do: "leave", personId: sarah() }, quiet);
    expect(offered("carried-acid")!.asks).toMatchObject([{ only: [walter()] }]);
    expect(() => use("carried-acid", { target: sarah() })).toThrow("Sarah is not in the fight.");
  });

  it("whoever is Huge is no catch for a net", async () => {
    await begun("Net", { walter: { size: "huge" } });
    use("carried-net", { target: walter() });
    expect(has(walter())).toEqual([]);
    expect(text()).toContain("far too big for it");
    expect(count("Net")).toBe(0);
  });

  it("Basic Poison waits on a blade for the hit that deals it", async () => {
    await begun("Vial of Basic Poison");
    expect(offered("carried-basic-poison")!.asks).toMatchObject([{ kind: "choice", options: [{ id: "Shortsword" }, { id: "Shortbow", name: "Shortbow: three pieces of its ammunition" }] }]);
    use("carried-basic-poison", { choice: "Shortsword" });
    bookDice.d20 = () => 1;
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Shortsword" }, quiet);
    expect(on(sam(), "charged")).toHaveLength(1);
    bookDice.d20 = () => 10;
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Shortsword" }, quiet);
    // 2 + 2 from the sword and 2 from the poison.
    expect(hp(walter())).toBe(54);
    expect(on(sam(), "charged")).toEqual([]);
  });

  it("on ammunition it is good for three shots, hit or miss, and for no other weapon", async () => {
    await begun("Basic Poison\n20 Arrows", { sam: { character: { cls: "class:fighter", level: 11 } } });
    use("carried-basic-poison", { choice: "Shortbow" });
    const shoot = (d20: number): void => {
      bookDice.d20 = () => d20;
      attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Shortbow", how: "ranged", input: { crowded: false } }, quiet);
    };
    shoot(1);
    expect(on(sam(), "charged")[0]!.coat).toEqual({ with: "Shortbow", left: 2, flies: true });
    shoot(10);
    expect(hp(walter())).toBe(54);
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Shortsword" }, quiet);
    expect(hp(walter())).toBe(50);
    expect(on(sam(), "charged")[0]!.coat!.left).toBe(1);
    until(sam());
    shoot(10);
    expect(hp(walter())).toBe(44);
    expect(on(sam(), "charged")).toEqual([]);
  });

  it("Antitoxin keeps the poison off for an hour", async () => {
    await begun("Antitoxin");
    use("carried-antitoxin");
    expect(on(sam(), "braced")[0]).toMatchObject({ against: "poisoned", minutes: 60 });
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(on(sam(), "braced")).toHaveLength(1);
  });

  it("first aid is a check the app rolls, and a Healer's Kit needs none", async () => {
    await begun("Healer's Kit");
    expect(offered("carried-first-aid")).toBeUndefined();
    hurt(sarah(), 60);
    expect(offered("carried-first-aid")).toMatchObject({ takes: "action", why: "" });
    bookDice.d20 = () => 4;
    use("carried-first-aid", { target: sarah() });
    expect(standingNow(t.world, storyId, sarah()).state).toBe("dying");
    until(sam());
    use("carried-healer-s-kit", { target: sarah() });
    expect(standingNow(t.world, storyId, sarah()).state).toBe("stable");
    expect(count("Healer's Kit")).toBe(1);
    // Nobody lies dying any longer.
    expect(offered("carried-first-aid")).toBeUndefined();
  });

  it("first aid that comes out well stops the dying", async () => {
    await begun("Rope");
    hurt(sarah(), 60);
    bookDice.d20 = () => 14;
    use("carried-first-aid", { target: sarah() });
    expect(standingNow(t.world, storyId, sarah()).state).toBe("stable");
    expect(turnLeftNow(t.world, storyId, sam())!.left.actions).toBe(0);
  });

  it("told in a fight, it is used as the button would, and costs what the button does", async () => {
    await begun("Flask of Acid\nBasic Poison\n2 Nets");
    await tellInFight(t.app, t.world, storyId, { text: "I throw the acid at Walter Brask." }, quiet);
    expect(hp(walter())).toBe(56);
    expect(turnLeftNow(t.world, storyId, sam())!.left).toMatchObject({ actions: 0, attacks: 1 });
    expect(t.world.listMessages(storyId).some((m) => m.text.startsWith("From the pack. "))).toBe(true);
    const people = [{ personId: sam(), name: SAM }, { personId: walter(), name: WALTER }];
    const read = (deed: Record<string, unknown>) => readTell(JSON.stringify({ says: "Something flies.", does: [deed], uses: "action" }), people);
    expect(read({ do: "throw", who: SAM, with: "Net", target: WALTER })).toMatchObject({ uses: "none", does: [{ do: "use", who: sam(), with: "Net", target: walter() }] });
    expect(read({ do: "use", who: SAM, with: "Basic Poison", target: "the shortsword" })).toMatchObject({ does: [{ do: "use", who: sam(), with: "Basic Poison", on: "the shortsword" }] });
    expect(TELL_RULES).toContain("Acid, Alchemist's Fire, Holy Water, Oil or a Net is thrown at");
    expect(["a vial of acid", "healing potions", "Healer\u2019s Kit", "Flask of Oil", "ladder"].map(carriedNamed)).toEqual(["carried-acid", "carried-potion-of-healing", "carried-healer-s-kit", "carried-oil", undefined]);
  });

  it("the tenth use of a kit is its last", async () => {
    await begun("Healer's Kit");
    for (let n = 0; n < KIT_USES; n++) {
      hurt(sarah(), 60);
      use("carried-healer-s-kit", { target: sarah() });
      changeHitPoints(t.world, storyId, { action: "heal", personId: sarah(), amount: 60 }, quiet);
      until(sam());
    }
    expect(count("Healer's Kit")).toBe(0);
  });
});
