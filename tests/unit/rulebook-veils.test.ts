// What is put about somebody and goes where they go (docs/rulebook.md R249): the Darkness spell on something they pick
// up, a Darkmantle's Darkness Aura, and a Will-o'-Wisp's Vanish.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { veilsOf } from "../../src/shared/rulebook-veils.ts";
import { CARRIED, areaCast } from "../../src/shared/rulebook-zone.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { boardNow, walkOf, walkWay } from "../../src/server/rulebook/board.ts";
import { waysOf, wayTo } from "../../src/shared/rulebook-board.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { heldNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { lightWhere } from "../../src/server/rulebook/lit.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { zoneViews } from "../../src/server/rulebook/zones.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/[\u2212\u2013]/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => plain(x.name) === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const says = (creature: string, name: string): string => plain(book.entry(entry(creature).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(name))!.text);
const quiet = { writing: false };
const WISP = "Will-o'-Wisp";

describe("what the book says", () => {
  it("of the Darkness spell on a thing", () => {
    expect(spellSays("darkness")).toContain("Alternatively, you cast the spell on an object that isn't being worn or carried, causing the Darkness to fill a 15-foot Emanation originating from that object.");
    expect(areaCast("Darkness", 2, CARRIED)).toMatchObject({ shape: "emanation", feet: 15, rides: true });
    expect(areaCast("Darkness", 2, "")).toMatchObject({ shape: "sphere", feet: 15 });
    expect(areaCast("Fog Cloud", 1, CARRIED)).toMatchObject({ shape: "sphere", feet: 20 });
  });

  it("of the two monsters, and of no others", () => {
    expect(says("Darkmantle", "Darkness Aura")).toBe(
      "Magical Darkness fills a 15-foot Emanation originating from the darkmantle. This effect lasts while the darkmantle maintains Concentration on it, up to 10 minutes. Darkvision can't penetrate this area, and no light can illuminate it.",
    );
    expect(says(WISP, "Vanish")).toBe(
      "The wisp and its light have the Invisible condition until the wisp's Concentration ends on this effect, which ends early immediately after the wisp makes an attack roll or uses Consume Life.",
    );
    expect(book.ofKind("creature").flatMap((c) => veilsOf(beast(plain(c.name))).map((v) => `${plain(c.name)}: ${v.name}`))).toEqual(["Darkmantle: Darkness Aura", "Magmin: Ignited Illumination", "Phase Spider: Ethereal Jaunt", `${WISP}: Vanish`]);
    expect(veilsOf(beast("Darkmantle"))[0]).toMatchObject({ name: "Darkness Aura", limit: { is: "day", times: 1 }, does: { is: "darkens", feet: 15 } });
    expect(veilsOf(beast(WISP))[0]).toMatchObject({ name: "Vanish", bonus: true, does: { is: "vanishes", spoils: "Consume Life", light: true } });
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  const walks = (who: number, x: number, y: number): void => {
    const v = walkOf(f.t.world, f.storyId, who)!;
    walkWay(f.t.world, f.storyId, who, wayTo(waysOf(boardNow(f.t.world, f.storyId)!.ground, v, v.feet), v, { x, y })!);
  };
  const on = () => lastingNow(f.t.world, f.storyId);
  const inDark = (): number[] => on().filter((g) => g.what === "within").map((g) => g.personId).sort();
  const dark = (): string[] => zoneViews(f.t.world, f.storyId, boardNow(f.t.world, f.storyId)!).flatMap((z) => z.squares);
  const held = (): string[] => heldNow(f.t.world, f.storyId).map((h) => h.spell);
  const uses = (who: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(f.t.world, f.storyId, { personId: who, action: `${ACT_ID}${action}`, ...more }, quiet);
  const why = (who: number, action: string): string => usesView(f.t.world, f.storyId).find((u) => u.personId === who)!.actions.find((a) => a.id === `${ACT_ID}${action}`)!.why;

  beforeEach(() => {
    f = spellFight(["Darkness", "Daylight", "Light"]);
  });
  afterEach(() => f.done());

  describe("the Darkness spell on something they pick up", () => {
    const starts = async (): Promise<void> => {
      f.sheet("sam", { attacks: [blow("Longsword", 6)], vitals: vitals(60) });
      f.sheet("walter", { attacks: [blow("Club", 4)], vitals: vitals(200) });
      await f.begin("open", "bright");
      f.put(f.sam, 4, 8);
      f.put(f.sarah, 14, 2);
      f.put(f.walter, 9, 8);
    };

    it("is around whoever carries it, goes along as they walk, and takes in whoever it comes over", async () => {
      await starts();
      const line = f.cast("Darkness", [], { choice: CARRIED });
      expect(line.cast!.choice).toBe(CARRIED);
      expect(f.last().text).toContain("on something they pick up");
      expect(f.last().text + line.cast!.own!.join(" ")).toContain("It goes along with Sam Calloway.");
      expect(inDark()).toEqual([f.sam]);
      expect(dark()).toContain("4,8");
      expect(dark()).toContain("7,8");
      expect(dark()).not.toContain("8,8");
      expect(lightWhere(f.t.world, f.storyId, f.sam)).toBe("dark");
      walks(f.sam, 6, 8);
      expect(dark()).toContain("9,8");
      expect(dark()).not.toContain("2,8");
      expect(inDark()).toEqual([f.sam, f.walter].sort());
      expect(f.lines().at(-1)!.text).toBe("Walter Brask is in the darkness now.");
      // Neither sees the other: one evens out the other.
      walks(f.sam, 8, 8);
      f.next();
      f.until(f.sam);
      expect(f.hit(f.sam, f.walter, "Longsword").attack!.mode).toBe("normal");
    });

    it("ends with their Concentration, for everybody it is around", async () => {
      await starts();
      f.cast("Darkness", [], { choice: CARRIED });
      walks(f.sam, 7, 8);
      expect(inDark()).toHaveLength(2);
      f.d20s(1);
      changeHitPoints(f.t.world, f.storyId, { personId: f.sam, action: "damage", amount: 10 }, quiet);
      expect(held()).toEqual([]);
      expect(on().filter((g) => g.what === "within" || g.what === "lays")).toEqual([]);
      expect(lightWhere(f.t.world, f.storyId, f.sam)).toBe("bright");
    });

    it("with nothing chosen it stays in the one place, as it did", async () => {
      await starts();
      f.cast("Darkness", [], { area: { x: 5, y: 9 } });
      expect(inDark()).toEqual([f.sam]);
      walks(f.sam, 9, 12);
      expect(inDark()).toEqual([]);
      expect(dark()).toContain("4,8");
    });

    it("puts out the light of a low spell it is carried over", async () => {
      await starts();
      f.sheet("sarah", { casting: { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: [{ name: "Darkness", per: 0, asLevel: 0 }] } });
      f.cast("Light", [f.sam]);
      expect(f.whats(f.sam)).toContain("glows");
      f.until(f.sarah);
      f.put(f.sarah, 8, 8);
      f.cast("Darkness", [], { choice: CARRIED }, f.sarah);
      expect(f.whats(f.sam)).not.toContain("glows");
    });
  });

  describe("a Darkmantle's Darkness Aura", () => {
    const starts = async (more: Record<string, unknown> = {}): Promise<void> => {
      f.sheet("sam", { attacks: [blow("Longsword", 6)], vitals: vitals(60) });
      f.sheet("walter", { ...beast("Darkmantle"), vitals: { ...beast("Darkmantle").vitals!, hpMax: 200, initiative: 0 }, ...more });
      await f.begin("open", "bright");
      f.put(f.sam, 7, 8);
      f.put(f.sarah, 14, 2);
      f.put(f.walter, 8, 8, "small");
    };

    it("is around it, no light gets in, and only it sees there", async () => {
      await starts();
      f.until(f.walter);
      const line = uses(f.walter, "Darkness Aura");
      expect(line.spends?.costs).toEqual(["action"]);
      expect(f.last().text).toBe("Special action. Walter Brask uses Darkness Aura. Darkness spreads from Walter Brask, and goes along with them. Sam Calloway is in the darkness now.");
      expect(held()).toEqual(["Darkness Aura"]);
      expect(inDark()).toEqual([f.sam, f.walter].sort());
      expect(why(f.walter, "Darkness Aura")).toContain("used up until they finish a Long Rest");
      f.until(f.sam);
      expect(f.hit(f.sam, f.walter, "Longsword").attack!.mode).toBe("disadvantage");
      f.until(f.walter);
      expect(f.hit(f.walter, f.sam, "Crush").attack!.mode).toBe("advantage");
    });

    it("is no spell: it puts out none, and no spell's light ends it", async () => {
      await starts();
      f.cast("Light", [f.sam]);
      f.until(f.walter);
      uses(f.walter, "Darkness Aura");
      expect(f.whats(f.sam)).toContain("glows");
      expect(lightWhere(f.t.world, f.storyId, f.sam)).toBe("dark");
      f.until(f.sam);
      f.cast("Daylight", [], { area: { x: 8, y: 8 } });
      expect(held()).toContain("Darkness Aura");
      expect(lightWhere(f.t.world, f.storyId, f.walter)).toBe("dark");
    });

    it("ends when it is hurt and cannot keep its mind on it", async () => {
      await starts();
      f.until(f.walter);
      uses(f.walter, "Darkness Aura");
      f.until(f.sam);
      f.d20s(12, 12, 1);
      f.hit(f.sam, f.walter, "Longsword");
      expect(held()).toEqual([]);
      expect(inDark()).toEqual([]);
    });

    it("the app's own begins with it, and strikes from in there the turn after", async () => {
      await starts();
      f.until(f.walter);
      const mine = (): string[] => f.lines().map((l) => l.dice).flatMap((d) => (d.use?.personId === f.walter && !/^(?:Rise|Come down)$/.test(d.use.name) ? [d.use.name] : d.attack?.personId === f.walter ? [`strikes with ${d.attack.mode}`] : []));
      f.play();
      expect(mine()).toEqual(["Darkness Aura"]);
      f.until(f.walter);
      f.play();
      expect(mine()).toEqual(["Darkness Aura", "strikes with advantage"]);
    });
  });

  describe("a Will-o'-Wisp's Vanish", () => {
    const starts = async (light: "bright" | "dark" = "bright"): Promise<void> => {
      f.sheet("sam", { attacks: [blow("Longsword", 6)], vitals: vitals(60) });
      f.sheet("walter", { ...beast(WISP), vitals: { ...beast(WISP).vitals!, hpMax: 200, initiative: 0 } });
      await f.begin("open", light);
      f.put(f.sam, 7, 8);
      f.put(f.sarah, 14, 2);
      f.put(f.walter, 8, 8, "tiny");
    };

    it("takes it and its light out of sight for a Bonus Action, until it attacks", async () => {
      await starts("dark");
      expect(lightWhere(f.t.world, f.storyId, f.sam)).toBe("bright");
      f.until(f.walter);
      expect(uses(f.walter, "Vanish").spends?.costs).toEqual(["bonus"]);
      expect(f.last().text).toBe("Special action. Walter Brask uses Vanish. Walter Brask is gone from sight, and their light with them.");
      expect(f.whats(f.walter)).toContain("invisible");
      expect(held()).toEqual(["Vanish"]);
      expect(lightWhere(f.t.world, f.storyId, f.sam)).toBe("dark");
      expect(why(f.walter, "Vanish")).toBe("Vanish is about them already.");
      f.d20s(12);
      const shock = f.hit(f.walter, f.sam, "Shock");
      expect(shock.attack!.mode).toBe("advantage");
      expect(f.whats(f.walter)).not.toContain("invisible");
      expect(held()).toEqual([]);
      expect(lightWhere(f.t.world, f.storyId, f.sam)).toBe("bright");
    });

    it("ends with Consume Life too, whatever comes of that", async () => {
      await starts();
      f.until(f.walter);
      uses(f.walter, "Vanish");
      changeHitPoints(f.t.world, f.storyId, { personId: f.sam, action: "damage", amount: 60 }, quiet);
      f.until(f.sarah);
      f.until(f.walter);
      expect(f.whats(f.walter)).toContain("invisible");
      f.d20s(20);
      uses(f.walter, "Consume Life", { target: f.sam });
      expect(f.last().text).toContain("Vanish ends for Walter Brask.");
      expect(f.whats(f.walter)).not.toContain("invisible");
      expect(held()).toEqual([]);
    });

    it("the app's own strikes first and is gone after it", async () => {
      await starts();
      f.until(f.walter);
      f.play();
      const mine = f.lines().map((l) => l.dice).flatMap((d) => (d.use?.personId === f.walter && d.use.name !== "Rise" ? [d.use.name] : d.attack?.personId === f.walter ? ["strikes"] : []));
      expect(mine).toEqual(["strikes", "Vanish"]);
    });
  });
});
