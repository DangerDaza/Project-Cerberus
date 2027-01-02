// An ooze comes apart in two (docs/rulebook.md R233): an Ochre Jelly and a Black Pudding, by what sets it off, how the
// Hit Points are divided, where the other half stands and when it acts.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isOnlyEnemy } from "../../src/shared/enemies.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { squaresApart } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { retortsOf } from "../../src/shared/rulebook-retorts.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { comesApartAt, dueToSplit, type HarmLine, type Splits } from "../../src/shared/rulebook-split.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { sizedSheet } from "../../src/server/rulebook/grapple.ts";
import { experienceView } from "../../src/server/rulebook/levels.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };

describe("what the book says", () => {
  const printed = (creature: string): string => plain(book.entry(entry(creature).id)!.statBlock!.sections.find((s) => s.title === "Reactions")!.entries.find((e) => plain(e.name) === "Split")!.text);

  it("an Ochre Jelly and a Black Pudding have a Split, and nobody else", () => {
    expect(book.ofKind("creature").filter((c) => retortsOf(beast(c.name)).some((r) => r.does.is === "splits")).map((c) => c.name).sort()).toEqual(["Black Pudding", "Ochre Jelly"]);
    expect(printed("Ochre Jelly")).toBe(
      "Trigger: While the jelly is Large or Medium and has 10+ Hit Points, it becomes Bloodied or is subjected to Lightning or Slashing damage. Response: The jelly splits into two new Ochre Jellies. Each new jelly is one size smaller than the original jelly and acts on its Initiative. The original jelly's Hit Points are divided evenly between the new jellies (round down).",
    );
    for (const name of ["Ochre Jelly", "Black Pudding"]) expect(retortsOf(beast(name))).toMatchObject([{ name: "Split", does: { is: "splits", sizes: ["large", "medium"], least: 10, kinds: ["Lightning", "Slashing"] } }]);
  });
});

describe("what sets it off", () => {
  const does: Splits = { is: "splits", sizes: ["large", "medium"], least: 10, kinds: ["Lightning", "Slashing"] };
  const up = (hp: number) => ({ hp, temp: 0, state: "up" as const, successes: 0, failures: 0 }) as never;
  const stood = (before: number, after: number) => ({ before: up(before), after: up(after), max: 52 });
  const harm = (kind: string, amount = 5) => ({ type: "damage", personId: 1, who: "It", amount, kind, taken: amount }) as never;

  it("damage of the two kinds, by whatever way it comes, and being brought to half", () => {
    const at = (l: HarmLine): boolean => comesApartAt(l, 1, does);
    expect(at({ attack: { targetId: 1, hit: true, damage: [{ kind: "Fire" }, { kind: "Slashing" }] } })).toBe(true);
    expect(at({ attack: { targetId: 1, hit: false, damage: [{ kind: "Slashing" }] } })).toBe(false);
    expect(at({ attack: { targetId: 2, hit: true, damage: [{ kind: "Slashing" }] } })).toBe(false);
    expect(at({ attack: { targetId: 1, hit: true, damage: [{ kind: "Fire" }] }, stood: stood(40, 27) })).toBe(false);
    expect(at({ attack: { targetId: 1, hit: true, damage: [{ kind: "Fire" }] }, stood: stood(40, 26) })).toBe(true);
    // Bloodied already, it does not become it again.
    expect(at({ attack: { targetId: 1, hit: true, damage: [{ kind: "Fire" }] }, stood: stood(26, 20) })).toBe(false);
    // Nothing is left that could be divided.
    expect(at({ attack: { targetId: 1, hit: true, damage: [{ kind: "Fire" }] }, stood: stood(40, 9) })).toBe(false);
    expect(at({ book: harm("Lightning"), stood: stood(52, 52) })).toBe(true);
    expect(at({ cast: { results: [{ targetId: 2, damage: [{ kind: "Lightning" }] }, { targetId: 1, damage: [{ kind: "Cold" }] }] } })).toBe(false);
    expect(at({ cast: { results: [{ targetId: 1, damage: [{ kind: "Lightning" }] }] } })).toBe(true);
    expect(at({ use: { personId: 3, name: "Breath Weapon", results: [{ book: harm("Lightning"), stood: stood(52, 52) }] } })).toBe(true);
  });

  it("it is taken at once or not at all", () => {
    const slash: HarmLine = { attack: { targetId: 1, hit: true, damage: [{ kind: "Slashing" }] } };
    expect(dueToSplit([slash], 1, does, "Split")).toBe(true);
    expect(dueToSplit([slash, { use: { personId: 1, name: "Split" } }], 1, does, "Split")).toBe(false);
    expect(dueToSplit([slash, { use: { personId: 1, name: "Split" } }, slash], 1, does, "Split")).toBe(true);
    expect(dueToSplit([slash, { fight: { type: "turn" } }], 1, does, "Split")).toBe(false);
    expect(dueToSplit([slash, { fight: { type: "join" } }], 1, does, "Split")).toBe(true);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Fire Bolt", "Lightning Bolt", "Moonbeam"]);
    f.sheet("sam", { attacks: [blow("Axe"), blow("Club", 4, "Bludgeoning")] });
  });
  afterEach(() => f.done());

  const ooze = (name = "Ochre Jelly", more: Record<string, unknown> = {}): Record<string, unknown> => {
    const c = beast(name);
    return { ...c, vitals: { ...c.vitals!, initiative: 0, ...more } };
  };
  const order = (): string[] => fightNow(f.t.world, f.storyId)!.fighters.map((x) => x.name);
  const id = (name: string): number => f.t.world.listPeople().find((p) => p.name === name)!.id;
  const size = (who: number) => sizedSheet(f.t.world, f.storyId, who).size;
  const HALF = "Walter Brask 2";

  it("a blade that does it no harm has it come apart, with half of its Hit Points each, and the other acts after it", async () => {
    f.sheet("walter", ooze());
    await f.begin();
    f.hit(f.sam, f.walter, "Axe");
    const other = id(HALF);
    expect([f.hp(f.walter), f.hp(other)]).toEqual([26, 26]);
    expect([size(f.walter), size(other)]).toEqual(["medium", "medium"]);
    expect(order()).toEqual(["Sam Calloway", "Sarah", "Walter Brask", HALF]);
    expect(f.lines().slice(-3).map((l) => l.text)).toEqual([
      expect.stringContaining("Sam Calloway against Walter Brask, with Axe"),
      `Reaction. Walter Brask uses Split. It comes apart in two, each of them smaller than it was: Walter Brask and ${HALF}.`,
      `${HALF} joins the fight.`,
    ]);
    expect(f.left(f.walter).reaction).toBe(false);
    expect(f.left(other).reaction).toBe(true);
    expect(fightNow(f.t.world, f.storyId)!.fighters.at(-1)).toMatchObject({ side: "against", after: f.walter, half: true });
    // It is an enemy out of a fight, and nobody to be found among the people of the world.
    expect(isOnlyEnemy(f.t.world.getPerson(other)!)).toBe(true);
    f.until(f.walter);
    f.next();
    expect(fightNow(f.t.world, f.storyId)!.turn).toBe(other);
  });

  it("taken back, both are one again, and the next split makes nobody new", async () => {
    f.sheet("walter", ooze());
    await f.begin();
    const before = f.lines().length;
    f.hit(f.sam, f.walter, "Axe");
    const people = f.t.world.listPeople().length;
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(f.lines().length).toBe(before);
    expect([f.hp(f.walter), size(f.walter), order().length]).toEqual([52, "large", 3]);
    f.hit(f.sam, f.walter, "Axe");
    expect(f.t.world.listPeople().length).toBe(people);
    expect([f.hp(f.walter), f.hp(id(HALF)), order().length]).toEqual([26, 26, 4]);
  });

  it("any harm that brings it to half does, and one that does not leaves it whole", async () => {
    f.sheet("walter", ooze());
    await f.begin();
    f.hit(f.sam, f.walter, "Club");
    expect(order().length).toBe(3);
    f.takeBack();
    f.dies(7);
    f.cast("Fire Bolt", [f.walter]);
    // 4d10: 28 of its 52, and the 24 that are left are divided.
    expect([f.hp(f.walter), f.hp(id(HALF))]).toEqual([12, 12]);
  });

  it("under 10 Hit Points it stays as it is, and so it does once it is Small", async () => {
    f.sheet("walter", ooze("Ochre Jelly", { hpMax: 9 }));
    await f.begin();
    f.hit(f.sam, f.walter, "Axe");
    expect(order().length).toBe(3);
    f.takeBack();
    f.sheet("walter", { ...ooze(), size: "small" });
    f.hit(f.sam, f.walter, "Axe");
    expect([f.hp(f.walter), order().length]).toEqual([52, 3]);
  });

  it("it has one Reaction a round: the next blade waits for its turn, and then a half comes apart again, in the same Initiative", async () => {
    f.sheet("walter", ooze());
    f.sheet("sarah", { attacks: [blow("Axe")] });
    await f.begin();
    f.hit(f.sam, f.walter, "Axe");
    f.until(f.sarah);
    f.hit(f.sarah, f.walter, "Axe");
    expect(order().length).toBe(4);
    f.until(f.walter);
    expect(order().length).toBe(4);
    f.until(f.sam);
    f.hit(f.sam, id(HALF), "Axe");
    expect(order()).toEqual(["Sam Calloway", "Sarah", "Walter Brask", HALF, "Walter Brask 3"]);
    const third = id("Walter Brask 3");
    expect([f.hp(id(HALF)), f.hp(third), size(id(HALF)), size(third)]).toEqual([13, 13, "small", "small"]);
    f.until(f.sarah);
    f.hit(f.sarah, third, "Axe");
    expect(order().length).toBe(5);
  });

  it("Lightning it is immune to has it come apart, whoever else the spell is for", async () => {
    f.sheet("walter", ooze("Black Pudding"));
    await f.begin();
    f.cast("Lightning Bolt", [f.walter]);
    expect([f.hp(f.walter), f.hp(id(HALF))]).toEqual([34, 34]);
  });

  it("an area that burns it as its turn goes by has it come apart as a blow would, with nobody pressing anything", async () => {
    f.sheet("walter", ooze());
    await f.begin();
    f.dies(10);
    f.d20s(1);
    f.cast("Moonbeam", [f.walter]);
    expect([f.hp(f.walter), order().length]).toEqual([32, 3]);
    f.until(f.walter);
    f.next();
    expect([f.hp(f.walter), f.hp(id(HALF))]).toEqual([6, 6]);
    f.until(f.sam);
  });

  it("on a map the two stand on the squares it was on, each on one", async () => {
    f.sheet("walter", ooze());
    await f.begin("open");
    const before = standOf(boardNow(f.t.world, f.storyId)!, f.walter)!;
    expect(before.size).toBe("large");
    f.put(f.sam, before.x - 1, before.y);
    f.hit(f.sam, f.walter, "Axe");
    const now = [f.walter, id(HALF)].map((x) => standOf(boardNow(f.t.world, f.storyId)!, x)!);
    expect(now.map((s) => s.size)).toEqual(["medium", "medium"]);
    expect(now[0]).toMatchObject({ x: before.x, y: before.y });
    expect(now.every((s) => s.x - before.x <= 1 && s.y - before.y <= 1 && s.x >= before.x && s.y >= before.y)).toBe(true);
    expect([now[0]!.x, now[0]!.y]).not.toEqual([now[1]!.x, now[1]!.y]);
  });

  it("whoever struck it from the far side has one of them beside them still", async () => {
    f.sheet("walter", ooze());
    await f.begin("open");
    const before = standOf(boardNow(f.t.world, f.storyId)!, f.walter)!;
    for (const [dx, dy] of [[2, 2], [2, 0], [0, 2]] as const) {
      f.until(f.sam);
      f.put(f.sam, before.x + dx, before.y + dy);
      f.hit(f.sam, f.walter, "Axe");
      const board = boardNow(f.t.world, f.storyId)!;
      expect(Math.min(...[f.walter, id(HALF)].map((x) => squaresApart(standOf(board, x)!, standOf(board, f.sam)!)))).toBe(1);
      f.t.play.takeBackInFight(f.t.world, f.storyId);
      expect(order()).toHaveLength(3);
    }
  });

  it("the half it was stays smaller when the fight is over, and only the whole is worth experience", async () => {
    f.sheet("walter", ooze("Ochre Jelly", { hpMax: 20 }));
    await f.begin();
    f.hit(f.sam, f.walter, "Axe");
    f.dies(7);
    for (const who of [id(HALF), f.walter]) {
      f.until(f.sarah);
      f.until(f.sam);
      f.cast("Fire Bolt", [who]);
    }
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect([f.hp(f.walter), f.hp(id(HALF))]).toEqual([0, 0]);
    expect(size(f.walter)).toBe("medium");
    expect(experienceView(f.t.world, f.storyId)!.foes.map((x) => [x.name, x.xp])).toEqual([["Walter Brask", 450]]);
  });

  it("on the player's side it is asked first, and the other half fights beside them", async () => {
    f.sheet("sarah", ooze());
    f.sheet("walter", { attacks: [blow("Axe")] });
    await f.begin();
    f.until(f.walter);
    f.hit(f.walter, f.sarah, "Axe");
    const offer = answersNow(f.t.world, f.storyId)!;
    expect(offer.answers.map((a) => [a.id, a.would])).toEqual([["split", "Sarah comes apart in two, each one size smaller and with half the Hit Points."]]);
    expect(order().length).toBe(3);
    answerHit(f.t.world, f.storyId, { messageId: offer.messageId, answer: "split", personId: f.sarah }, quiet);
    expect([f.hp(f.sarah), f.hp(id("Sarah 2"))]).toEqual([26, 26]);
    expect(fightNow(f.t.world, f.storyId)!.fighters.find((x) => x.name === "Sarah 2")).toMatchObject({ side: "with", after: f.sarah });
  });

  it("none of it is pressed by hand, and where enemies fight plainly they stay whole", async () => {
    f.sheet("walter", ooze());
    await f.begin();
    expect(() => useFeature(f.t.world, f.storyId, { personId: f.walter, action: "act:Split" }, quiet)).toThrow();
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    f.hit(f.sam, f.walter, "Axe");
    expect(order().length).toBe(3);
  });
});
