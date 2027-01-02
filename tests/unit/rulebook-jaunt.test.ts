// What a stat block does and undoes with a Bonus Action, and holds with nothing (docs/rulebook.md R256): a Phase Spider
// that goes into the Ethereal Plane and comes back to bite, and a Magmin that sets itself ablaze. Each is held against the
// rule book's own sentence, then played by people with names.

import { afterEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { standOf, wayTo, waysOf } from "../../src/shared/rulebook-board.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { veilsOf } from "../../src/shared/rulebook-veils.ts";
import { boardNow, walkOf, walkWay } from "../../src/server/rulebook/board.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { lightWhere } from "../../src/server/rulebook/lit.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const says = (name: string, line: string): string => plain(book.entry(entry(name).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => e.name === line)!.text);
const quiet = { writing: false };
const JAUNT = "Ethereal Jaunt";
const FLAMES = "Ignited Illumination";

describe("what the book says", () => {
  it("of the Phase Spider and the Magmin", () => {
    expect(says("Phase Spider", JAUNT)).toBe("The spider teleports from the Material Plane to the Ethereal Plane or vice versa.");
    expect(veilsOf(beast("Phase Spider"))).toMatchObject([{ name: JAUNT, bonus: true, does: { is: "crosses" } }]);
    expect(says("Magmin", FLAMES)).toBe("The magmin sets itself ablaze or extinguishes its flames. While ablaze, the magmin sheds Bright Light in a 10-foot radius and Dim Light for an additional 10 feet.");
    expect(veilsOf(beast("Magmin"))).toMatchObject([{ name: FLAMES, bonus: true, does: { is: "burns", bright: 10, dim: 10 } }]);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  afterEach(() => f.done());
  const use = (who: number, name: string) => useFeature(f.t.world, f.storyId, { personId: who, action: `${ACT_ID}${name}` }, quiet);
  const walks = (who: number, x: number, y: number): void => {
    const v = walkOf(f.t.world, f.storyId, who)!;
    walkWay(f.t.world, f.storyId, who, wayTo(waysOf(boardNow(f.t.world, f.storyId)!.ground, v, v.feet), v, { x, y })!);
  };
  const at = (who: number) => ((s) => s && [s.x, s.y])(standOf(boardNow(f.t.world, f.storyId)!, who));
  const spider = (): Sheet => ((s) => ({ ...s, vitals: { ...s.vitals!, initiative: 0 } }))(beast("Phase Spider"));
  /** Sam played as the spider, Walter against them, Sarah beside them. */
  const asSpider = async () => {
    f = spellFight([]);
    f.sheet("sam", { ...spider(), casting: undefined });
    f.sheet("sarah", {});
    f.sheet("walter", { attacks: [blow("Club", 4, "Bludgeoning")] });
    await f.begin("open", "sun");
    f.put(f.sam, 5, 5, "large");
    f.put(f.sarah, 12, 12);
    f.put(f.walter, 7, 5);
  };

  it("takes the spider out of everybody's reach, and everybody out of its own", async () => {
    await asSpider();
    expect(usesView(f.t.world, f.storyId).find((u) => u.personId === f.sam)!.actions.find((a) => a.name === JAUNT)).toMatchObject({ takes: "bonus", why: "" });
    use(f.sam, JAUNT);
    expect(f.last().text).toBe(`Special action. Sam Calloway uses ${JAUNT}. Sam Calloway is gone, into the Ethereal Plane.`);
    expect(f.whats(f.sam)).toEqual(["gone"]);
    expect(f.left(f.sam).bonus).toBe(false);
    expect(() => f.hit(f.sam, f.walter, "Bite")).toThrow("Sam Calloway is in the Ethereal Plane, and nothing done there gets here");
  });

  it("walks there through anybody, gives no opening, and comes back beside whoever is in its place", async () => {
    await asSpider();
    use(f.sam, JAUNT);
    const before = f.lines().length;
    walks(f.sam, 7, 5);
    expect(at(f.sam)).toEqual([7, 5]);
    expect(f.lines().slice(before).some((l) => l.dice.attack)).toBe(false);
    f.next();
    f.until(f.walter);
    expect(() => f.hit(f.walter, f.sam, "Club")).toThrow("Sam Calloway is in the Ethereal Plane, and nothing done here gets there");
    f.until(f.sam);
    // Nothing holds it there but its own will: a turn later it is there still.
    expect(f.whats(f.sam)).toEqual(["gone"]);
    use(f.sam, JAUNT);
    expect(f.last().text).toContain("Sam Calloway is back out of the Ethereal Plane.");
    expect(f.whats(f.sam)).toEqual([]);
    const [x, y] = at(f.sam)!;
    expect(x! >= 8 || x! <= 5 || y! >= 6 || y! <= 3).toBe(true);
    f.hit(f.sam, f.walter, "Bite");
    f.takeBack();
  });

  it("is played by the app: it bites and is gone, and comes back to bite", async () => {
    f = spellFight([]);
    f.sheet("sam", { casting: undefined });
    f.sheet("sarah", {});
    f.sheet("walter", { ...spider(), vitals: { ...spider().vitals!, hpMax: 200 } });
    await f.begin("open", "sun");
    f.put(f.sam, 5, 5);
    f.put(f.sarah, 5, 6);
    f.put(f.walter, 7, 5, "large");
    const turn = (): string[] => {
      f.until(f.walter);
      const from = f.lines().length;
      f.play();
      return f.lines().slice(from).filter((l) => l.dice.use?.personId === f.walter || l.dice.attack?.personId === f.walter).map((l) => l.dice.use?.name ?? l.dice.attack!.name);
    };
    expect(turn()).toEqual(["Bite", "Bite", JAUNT]);
    expect(f.whats(f.walter)).toEqual(["gone"]);
    f.until(f.sam);
    expect(() => f.hit(f.sam, f.walter)).toThrow("in the Ethereal Plane");
    expect(turn()).toEqual([JAUNT, "Bite", "Bite"]);
    expect(f.whats(f.walter)).toEqual([]);
    expect(turn()).toEqual(["Bite", "Bite", JAUNT]);
  });

  it("lights a Magmin up, and puts it out", async () => {
    f = spellFight([]);
    const { scores, proficiency, vitals, attacks, acts } = beast("Magmin");
    const magmin = { scores, proficiency, vitals: { ...vitals!, initiative: 0 }, attacks, acts };
    f.sheet("sam", { ...magmin, casting: undefined });
    f.sheet("sarah", {});
    f.sheet("walter", magmin);
    await f.begin("open", "dark");
    f.put(f.sam, 5, 5, "small");
    f.put(f.sarah, 8, 5);
    f.put(f.walter, 16, 14, "small");
    expect(lightWhere(f.t.world, f.storyId, f.sarah)).toBe("dark");
    use(f.sam, FLAMES);
    expect(f.last().text).toContain("Sam Calloway bursts into flame, and it is light around them.");
    expect([lightWhere(f.t.world, f.storyId, f.sam), lightWhere(f.t.world, f.storyId, f.sarah)]).toEqual(["bright", "dim"]);
    f.next();
    // One the app plays does it by itself where it is dark.
    f.until(f.walter);
    f.play();
    expect(f.whats(f.walter)).toEqual(["glows"]);
    f.until(f.sam);
    f.put(f.walter, 16, 14, "small");
    use(f.sam, FLAMES);
    expect(f.last().text).toContain("The flames on Sam Calloway go out.");
    expect(lightWhere(f.t.world, f.storyId, f.sam)).not.toBe("bright");
    // Dead, it gives no light.
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "dead" }, quiet);
    expect(lightWhere(f.t.world, f.storyId, f.walter)).not.toBe("bright");
  });
});
