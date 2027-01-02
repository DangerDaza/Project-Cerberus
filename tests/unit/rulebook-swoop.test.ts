// A Roc carries whoever it holds up and drops them (docs/rulebook.md R286), and a fall that ends in deep water.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { heightOf } from "../../src/shared/rulebook-aloft.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "");
const beast = (name: string): Sheet => ((entry) => sheetFromStatBlock(entry, book.entry(entry.id)!.statBlock!).sheet as Sheet)((book.ofKind("creature") as CreatureEntry[]).find((x) => x.name === name)!);
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => {
  f = spellFight(["Fly"]);
});
afterEach(() => f.done());

const high = (id: number): number => heightOf(lastingNow(f.t.world, f.storyId), id);
const swoop = (more: Record<string, unknown> = {}) => useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Swoop`, target: f.sam, ...more }, quiet);
const view = () => usesView(f.t.world, f.storyId).find((p) => p.personId === f.walter)?.actions.find((a) => a.name === "Swoop");
const since = (n: number): string => f.lines().slice(n).map((l) => l.text).join("\n");

/** The Roc, in its turn, with Sam in its talons. */
async function holds(ground?: string): Promise<void> {
  f.sheet("walter", beast("Roc"));
  await f.begin(ground);
  if (ground) {
    f.put(f.walter, 8, 4, "gargantuan");
    f.put(f.sam, 8, 8);
    f.put(f.sarah, 16, 15);
  }
  f.until(f.walter);
  f.d20s(19);
  f.hit(f.walter, f.sam, "Talons");
  expect(lastingNow(f.t.world, f.storyId).filter((g) => g.personId === f.sam && g.by === f.walter).map((g) => g.what).sort()).toEqual(["grappled", "restrained"]);
}

describe("a Roc", () => {
  for (const ground of ["open", undefined]) {
    it(`carries whom it holds up and drops them, ${ground ? "on a map" : "with none"}`, async () => {
      await holds(ground);
      expect(view()).toMatchObject({ why: "", costs: "a Bonus Action", asks: [{ only: [f.sam] }, { kind: "choice" }] });
      const choice = view()!.asks[1] as { options: { id: string; name: string }[] };
      expect(choice.options.map((o) => o.name)).toEqual(["60 feet: a fall of 6d6", "50 feet: a fall of 5d6", "40 feet: a fall of 4d6", "30 feet: a fall of 3d6", "20 feet: a fall of 2d6", "10 feet: a fall of 1d6"]);
      const [was, hp] = [f.lines().length, f.hp(f.sam)];
      swoop({ choice: "40" });
      expect(since(was)).toContain("Walter Brask carries Sam Calloway up to 40 feet above the ground, and lets go.");
      expect(since(was)).toContain("Sam Calloway falls 40 feet.");
      expect(since(was)).not.toContain("Opportunity");
      expect(hp - f.hp(f.sam)).toBe(8);
      expect([high(f.walter), high(f.sam)]).toEqual([40, 0]);
      const on = lastingNow(f.t.world, f.storyId).filter((g) => g.personId === f.sam).map((g) => g.what);
      expect(on).toContain("prone");
      expect(on).not.toContain("grappled");
      expect(on).not.toContain("restrained");
      expect(f.left(f.walter).bonus).toBe(false);
      f.takeBack();
      expect([high(f.walter), f.hp(f.sam)]).toEqual([0, 60]);
    });
  }

  it("has to have hold of somebody, and goes no higher than half its Fly Speed", async () => {
    f.sheet("walter", beast("Roc"));
    await f.begin("open");
    f.until(f.walter);
    expect(view()!.why).toBe("They have hold of nobody.");
    expect(() => swoop()).toThrow("They have hold of nobody.");
    await holds("open");
    expect(() => swoop({ choice: "70" })).toThrow("Say from how high.");
    expect(() => swoop({ choice: "45" })).toThrow("Say from how high.");
  });

  it("leaves whoever has wings in the air", async () => {
    f.sheet("sam", { vitals: { ...vitals(60), fly: { feet: 30 } } });
    await holds("open");
    const hp = f.hp(f.sam);
    swoop({ choice: "60" });
    expect([high(f.sam), f.hp(f.sam)]).toEqual([60, hp]);
  });

  it("strikes first when the app plays it, and then lets go from as high as it gets", async () => {
    await holds("open");
    f.next();
    f.until(f.walter);
    const was = f.lines().length;
    f.d20s(19, 19);
    f.play();
    const said = since(was);
    expect(said).toContain("Sam Calloway falls 60 feet.");
    expect(said.indexOf("with Beak")).toBeGreaterThan(-1);
    expect(said.indexOf("with Beak")).toBeLessThan(said.indexOf("falls 60 feet"));
  });
});

describe("a fall into deep water", () => {
  it("is what the book says", () => {
    expect(plain(JSON.stringify(book.section("rules-glossary/rules-definitions/falling-hazard")!.section))).toContain(
      "A creature that falls into water or another liquid can use its Reaction to make a DC 15 Strength (Athletics) or Dexterity (Acrobatics) check to hit the surface head or feet first. On a successful check, any damage resulting from the fall is halved.",
    );
  });

  const drops = async (d20: number, before?: () => void): Promise<{ said: string; lost: number }> => {
    f.sheet("sam", { vitals: { ...vitals(60), fly: { feet: 60 } } });
    await f.begin("shore");
    f.put(f.sam, 2, 8);
    f.until(f.sam);
    (await import("../../src/server/rulebook/height.ts")).toHeight(f.t.world, f.storyId, { personId: f.sam, feet: 40 }, quiet);
    before?.();
    const [was, hp] = [f.lines().length, f.hp(f.sam)];
    f.d20s(d20);
    f.sheet("sam", { vitals: vitals(60) });
    f.next();
    return { said: since(was), lost: hp - f.hp(f.sam) };
  };

  it("does half to whoever goes in clean, for their Reaction", async () => {
    const { said, lost } = await drops(18);
    expect(said).toContain("Sam Calloway falls 40 feet into the water.");
    expect(said).toContain("They go in clean, for half the damage.");
    expect(lost).toBe(4);
    expect(f.left(f.sam).reaction).toBe(false);
  });

  it("does all of it to whoever does not", async () => {
    const { said, lost } = await drops(2);
    expect(said).toContain("They hit it flat.");
    expect(lost).toBe(8);
  });

  it("asks nothing of whoever is down", async () => {
    const { said } = await drops(18, () => void changeHitPoints(f.t.world, f.storyId, { personId: f.sam, action: "damage", amount: 60, kind: "Force", knockOut: false }, quiet));
    expect(said).not.toContain("They go in clean");
  });
});
