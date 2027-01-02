// A Troll's severed limbs fight on, and a golem goes berserk (docs/rulebook.md R250).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isOnlyEnemy } from "../../src/shared/enemies.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { overlap } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf, traitsOf } from "../../src/shared/rulebook-traits.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { experienceView } from "../../src/server/rulebook/levels.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { countedConditions, setSetting } from "../../src/server/rulebook/light.ts";
import { nearestTo, raves } from "../../src/server/rulebook/raves.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { blow, spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "").replace(/\s+/g, " ");
const creatures = book.ofKind("creature") as CreatureEntry[];
const entry = (name: string): CreatureEntry => creatures.find((x) => x.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const printed = (creature: string, trait: string): string => plain(book.entry(entry(creature).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(trait))!.text);
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Fire Bolt", "Cure Wounds"])));
afterEach(() => f.done());

const order = (): string[] => fightNow(f.t.world, f.storyId)!.fighters.map((x) => x.name);
const turn = (): string => fightNow(f.t.world, f.storyId)!.fighters.find((x) => x.personId === fightNow(f.t.world, f.storyId)!.turn)!.name;
const id = (name: string): number => f.t.world.listPeople().find((p) => p.name === name)!.id;
const harm = (amount: number, kind = "Slashing", who = f.walter): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount, kind }, quiet);
const words = (from = 0): string => f.lines().slice(from).map((l) => l.text).join("\n");
const at = (who: number) => standOf(boardNow(f.t.world, f.storyId)!, who)!;
const tired = (who: number): string[] => countedConditions(f.t.world, f.storyId, who).map((c) => c.name);
const walter = (name: string, more: Partial<Sheet["vitals"]> = {}): void => f.sheet("walter", { ...beast(name), vitals: { ...beast(name).vitals!, initiative: 0, ...more } } as never);

describe("a Troll's Loathsome Limbs", () => {
  const LIMB = "Troll Limb";
  const cleaver: Attack = { ...blow("Cleaver"), damage: [{ count: 2, sides: 8, plus: 2, kind: "Slashing" }] } as Attack;

  it("is read from its stat block, and nobody else has any", () => {
    expect(printed("Troll", "Loathsome Limbs")).toBe(
      "If the troll ends any turn Bloodied and took 15+ Slashing damage during that turn, one of the troll's limbs is severed, falls into the troll's space, and becomes a Troll Limb. The limb acts immediately after the troll's turn. The troll has 1 Exhaustion level for each missing limb, and it grows replacement limbs the next time it regains Hit Points.",
    );
    expect(creatures.filter((c) => traitOf(beast(c.name), "sheds")).map((c) => c.name)).toEqual(["Troll"]);
    expect(traitOf(beast("Troll"), "sheds")).toMatchObject({ name: "Loathsome Limbs", limit: { is: "day", times: 4 }, does: { is: "sheds", least: 15, kind: "Slashing", into: LIMB } });
  });

  it("falls into its space as the turn ends, acts right after it, and costs it a level of Exhaustion", async () => {
    walter("Troll");
    f.sheet("sam", { attacks: [cleaver] });
    await f.begin("yard");
    f.put(f.sam, 4, 4);
    f.put(f.walter, 5, 4, "large");
    harm(40, "Bludgeoning");
    f.dies(8);
    expect(f.hit(f.sam, f.walter, "Cleaver").book).toMatchObject({ taken: 18, cut: 18 });
    // Not before the turn is over.
    expect(order()).toHaveLength(3);
    f.next();
    expect(order()).toEqual(["Sam Calloway", "Sarah", "Walter Brask", LIMB]);
    expect(words()).toContain(`Loathsome Limbs. One of Walter Brask's limbs is cut off, and goes on by itself: ${LIMB}.`);
    const limb = id(LIMB);
    expect(overlap(at(limb), at(f.walter))).toBe(true);
    expect(at(limb).size).toBe("small");
    expect(f.hp(limb)).toBe(beast(LIMB).vitals!.hpMax);
    expect(fightNow(f.t.world, f.storyId)!.fighters.at(-1)).toMatchObject({ side: "against", after: f.walter });
    expect(isOnlyEnemy(f.t.world.getPerson(limb)!)).toBe(true);
    expect(tired(f.walter)).toEqual(["Exhaustion"]);
    expect(vitalsNow(f.t.world, f.storyId, f.walter).speed).toBe(25);
    expect(turn()).toBe("Sarah");
    f.until(f.walter);
    f.next();
    expect(turn()).toBe(LIMB);
  });

  it("asks for 15 or more of it in the one turn, and for a Troll that is Bloodied then", async () => {
    walter("Troll");
    await f.begin("yard");
    harm(30);
    f.next();
    expect(order()).toHaveLength(3);
    harm(14);
    harm(20, "Fire");
    f.next();
    expect(f.hp(f.walter)).toBe(30);
    expect(order()).toHaveLength(3);
  });

  it("counts what several blows cut in a turn, and what gets through a Resistance", async () => {
    walter("Troll", { resist: ["Slashing"] as never });
    await f.begin("yard");
    harm(50, "Cold");
    harm(20);
    f.next();
    expect(order()).toHaveLength(3);
    harm(16);
    harm(14);
    f.next();
    expect(order()).toHaveLength(4);
  });

  it("grows them again as it next regains Hit Points, and not while fire keeps its wounds open", async () => {
    walter("Troll");
    await f.begin("yard");
    harm(50, "Cold");
    harm(15);
    f.next();
    harm(15);
    harm(1, "Fire");
    f.next();
    expect(order()).toEqual(["Sam Calloway", "Sarah", "Walter Brask", LIMB, `${LIMB} 2`]);
    expect(turn()).toBe("Walter Brask");
    expect(tired(f.walter)).toEqual(["Exhaustion 2"]);
    expect(f.held(f.walter)).toMatchObject([{ what: "limbs", amount: 2 }]);
    f.next();
    f.until(f.walter);
    expect(words()).toContain("Regeneration. Walter Brask's wounds close by themselves. 2 limbs grow on Walter Brask again.");
    expect(tired(f.walter)).toEqual([]);
  });

  it("four a day, and no more", async () => {
    walter("Troll", { hpMax: 400 });
    await f.begin("yard");
    harm(205, "Cold");
    for (let n = 0; n < 5; n++) {
      harm(15);
      f.next();
    }
    expect(order().filter((x) => x.startsWith(LIMB))).toHaveLength(4);
  });

  it("a dead one sheds nothing, and one that only lies there does", async () => {
    walter("Troll");
    await f.begin("yard");
    harm(200);
    f.next();
    expect(order()).toHaveLength(4);
    expect(standingIn(f.t.world, f.storyId, f.walter).standing.state).toBe("stable");
    harm(200);
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "dead" }, quiet);
    f.next();
    expect(order()).toHaveLength(4);
  });

  it("the app plays the limb, and with the Troll dead it is not worth anything of its own", async () => {
    walter("Troll");
    await f.begin("yard");
    f.put(f.sam, 4, 4);
    f.put(f.walter, 5, 4, "large");
    harm(60, "Cold");
    harm(20);
    f.next();
    const limb = id(LIMB);
    expect(at(limb)).toMatchObject({ x: 5, y: 4 });
    f.until(limb);
    const from = f.lines().length;
    f.play();
    expect(words(from)).toContain(`${LIMB} against Sam Calloway, with Rend`);
    expect(JSON.stringify(experienceView(f.t.world, f.storyId))).not.toContain(LIMB);
  });

  it("the turn taken back leaves the limb where it fell, and the blow taken back has it gone; the next one is the same", async () => {
    walter("Troll");
    f.sheet("sam", { attacks: [cleaver] });
    await f.begin("yard");
    f.put(f.sam, 4, 4);
    f.put(f.walter, 5, 4, "large");
    harm(40, "Bludgeoning");
    const before = f.lines().length;
    f.dies(8);
    f.hit(f.sam, f.walter, "Cleaver");
    f.next();
    const people = f.t.world.listPeople().length;
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(turn()).toBe("Sam Calloway");
    expect(order()).toHaveLength(4);
    f.next();
    expect(order()).toHaveLength(4);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(f.lines()).toHaveLength(before);
    expect(order()).toHaveLength(3);
    expect(tired(f.walter)).toEqual([]);
    f.hit(f.sam, f.walter, "Cleaver");
    f.next();
    expect(order()).toHaveLength(4);
    expect(f.t.world.listPeople()).toHaveLength(people);
  });
});

describe("a golem's Berserk", () => {
  const golem = "Flesh Golem";

  it("is read from both their stat blocks", () => {
    expect(printed("Clay Golem", "Berserk")).toBe(
      "Whenever the golem starts its turn Bloodied, roll 1d6. On a 6, the golem goes berserk. On each of its turns while berserk, the golem attacks the nearest creature it can see. If no creature is near enough to move to and attack, the golem attacks an object. Once the golem goes berserk, it continues to be berserk until it is destroyed or it is no longer Bloodied.",
    );
    expect(creatures.filter((c) => traitOf(beast(c.name), "raves")).map((c) => c.name)).toEqual(["Clay Golem", golem]);
    expect(traitsOf(beast(golem)).map((t) => t.does.is)).toContain("raves");
  });

  it("rolls a d6 as each of its turns begins while it is Bloodied, and a 6 does it", async () => {
    walter(golem);
    await f.begin("yard");
    f.until(f.walter);
    expect(words()).not.toContain("Berserk");
    harm(70, "Cold");
    f.next();
    f.dies(5);
    f.until(f.walter);
    expect(words()).toContain("Berserk. Walter Brask is Bloodied and throws a 5 on 1d6. They keep to what they were told.");
    expect(raves(lastingNow(f.t.world, f.storyId), f.walter)).toBe(false);
    f.next();
    f.dies(6);
    f.until(f.walter);
    expect(words()).toContain("throws a 6 on 1d6: berserk.");
    expect(f.held(f.walter)).toMatchObject([{ what: "berserk" }]);
    const from = f.lines().length;
    f.next();
    f.until(f.walter);
    expect(words(from)).not.toContain("1d6");
  });

  it("goes for whoever is nearest, a friend of its own side too, until it is no longer Bloodied", async () => {
    walter(golem);
    await f.begin("open");
    fightNow(f.t.world, f.storyId);
    f.put(f.sam, 2, 2);
    f.put(f.sarah, 8, 8);
    f.put(f.walter, 10, 8);
    harm(70, "Cold");
    f.dies(6);
    f.until(f.walter);
    expect(nearestTo(f.t.world, f.storyId, f.walter)?.personId).toBe(f.sarah);
    // Sent at somebody farther off by hand, it does not go.
    expect(() => f.hit(f.walter, f.sam, "Slam")).toThrow("Walter Brask is berserk, and attacks the nearest creature they can see: Sarah.");
    const from = f.lines().length;
    f.dies(2);
    f.play();
    expect(words(from)).toContain("Walter Brask against Sarah, with Slam");
    expect(words(from)).not.toContain("against Sam Calloway");
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "heal", amount: 60 }, quiet);
    expect(raves(lastingNow(f.t.world, f.storyId), f.walter)).toBe(false);
  });

  it("with nobody near enough it beats at whatever is there, and comes nearer", async () => {
    walter(golem);
    await f.begin("open");
    f.put(f.sam, 0, 0);
    f.put(f.sarah, 1, 0);
    f.put(f.walter, 15, 14);
    harm(70, "Cold");
    f.dies(6);
    f.until(f.walter);
    f.play();
    expect(words()).toContain("Walter Brask is berserk with nobody near enough to get at, and beats at whatever stands there.");
    expect(at(f.walter).x).toBeLessThan(15);
    expect(at(f.walter).x).toBeGreaterThan(7);
  });

  it("does it in a world whose enemies fight plainly as well", async () => {
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    walter(golem);
    await f.begin("open");
    f.put(f.sam, 2, 2);
    f.put(f.sarah, 8, 8);
    f.put(f.walter, 10, 8);
    harm(70, "Cold");
    f.dies(6);
    f.until(f.walter);
    const from = f.lines().length;
    f.dies(2);
    f.play();
    expect(words(from)).toContain("Walter Brask against Sarah, with Slam");
  });
});

it("neither is a button to press", () => {
  expect(traitsOf(beast("Troll")).every((t) => !t.name.startsWith(ACT_ID))).toBe(true);
});
