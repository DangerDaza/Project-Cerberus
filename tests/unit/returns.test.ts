// Someone the player's character wronged, met again after a long time.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { settleMeetings } from "../../src/server/meetings.ts";
import { betweenView, setBetween } from "../../src/server/rules/between.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { coverOut, listCovers } from "../../src/server/rules/covers.ts";
import { listKnives } from "../../src/server/rules/knife.ts";
import { allReturned, buildReturnPrompt, readReturn, rollWay, WAYS, wayLine } from "../../src/server/rules/returns.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("how they take it", () => {
  it("is one of six by dice, each as likely as the next", () => {
    expect(WAYS.map((_, i) => rollWay([], true, () => (i + 0.5) / 6))).toEqual([...WAYS]);
    expect(rollWay([], true, () => 0.999999)).toBe("hurt");
  });

  it("is tilted by tags, and never plots when it can't", () => {
    const many = (tags: string[], plots = true): Record<string, number> => {
      const n: Record<string, number> = {};
      for (let i = 0; i < 600; i++) {
        const w = rollWay(tags, plots, () => i / 600);
        n[w] = (n[w] ?? 0) + 1;
      }
      return n;
    };
    expect(many(["Vengeful"]).forgiven).toBeUndefined();
    expect(many(["Vengeful"]).plots).toBeGreaterThan(100);
    expect(many(["forgiving"]).plots).toBeUndefined();
    expect(many(["Forgiving"]).forgiven).toBeGreaterThan(300);
    expect(many([], false).plots).toBeUndefined();
    expect(many(["Vengeful", "Cunning"], false).plots).toBeUndefined();
  });

  it("tells the narrator the same for a friend and for one who only seems to be", () => {
    expect(wayLine("plots", "A", "B", "x.")).toBe(wayLine("forgiven", "A", "B", "x."));
    expect(new Set(WAYS.map((w) => wayLine(w, "A", "B", "x."))).size).toBe(5);
  });

  it("is taken from an answer only when it rests on words that are written", () => {
    const page = "Who: She never lets a debt go unpaid.";
    expect(readReturn('{"way":5,"words":"never lets a debt go unpaid"}', page)).toBe("wants");
    for (const bad of ['{"way":5,"words":"she is vengeful"}', '{"way":0,"words":""}', '{"way":9,"words":"never lets a debt"}', "no", "{}"]) expect(readReturn(bad, page)).toBeNull();
    expect(buildReturnPrompt({ page: "", name: "A", other: "B", wrong: "x.", ago: "long ago", level: "close" }).messages[0]!.parts[0]!.text).toContain("Nothing is written about them.");
  });
});

describe("in a story", () => {
  let t: TestApp;
  const walter = (): number => personId(t.world, "Walter Brask");
  const sent = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.all;
  const betray = async (): Promise<number> => {
    const storyId = await startStory(t, ["Walter Brask"]);
    t.play.send(t.world, storyId, { text: "I sell him out. The scene went 1.", note: "" });
    await t.play.settled(t.world, storyId);
    return storyId;
  };
  const begin = async (storyId: number, storyTime: string): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place: "The street", storyTime, weather: "" }, castIds: [walter()] });
    await t.play.settled(t.world, storyId);
  };
  const say = async (storyId: number, roll = 0): Promise<void> => {
    await settleMeetings(t.app, t.world, storyId, () => roll);
    await t.play.prepare(t.world, storyId, { action: "send", text: "Morning.", note: "" });
    t.play.send(t.world, storyId, { text: "Morning.", note: "" });
    await t.play.settled(t.world, storyId);
  };
  const page = (notes: string): void => {
    const p = t.world.getPerson(walter())!;
    t.world.updatePerson(p.id, { ...p, notes });
  };

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
  });
  afterEach(() => t.cleanup());

  it("goes by who they are, once, and stays through the scenes after it", async () => {
    page("Takes a wrong in way 4, whoever did it.");
    const storyId = await betray();
    await begin(storyId, "2028-03-05T08:00");
    await say(storyId);
    expect(allReturned(t.world)).toEqual([{ personId: walter(), way: "cold" }]);
    expect(sent()).toContain("Walter Brask is done with Sam Calloway over this");
    expect(sent()).not.toMatch(/has not forgiven|is short with|is guarded with|It is long ago/);
    await begin(storyId, "2028-03-06T08:00");
    await say(storyId);
    expect(allReturned(t.world)).toHaveLength(1);
    expect(sent()).toContain("is done with Sam Calloway over this");
    // A month apart again is a meeting again.
    await begin(storyId, "2028-06-06T08:00");
    await say(storyId);
    expect(allReturned(t.world)).toHaveLength(2);
  });

  it("is not asked about a fresh wrong, nor with the numbers switched off", async () => {
    const storyId = await betray();
    await begin(storyId, "2026-03-05T08:00");
    await say(storyId);
    expect(allReturned(t.world)).toEqual([]);
    setBetween(t.app, { on: false });
    await begin(storyId, "2028-03-05T08:00");
    await say(storyId);
    expect(allReturned(t.world)).toEqual([]);
  });

  it("is rolled when the page doesn't say, and taken back with the scene", async () => {
    const storyId = await betray();
    await begin(storyId, "2028-03-05T08:00");
    await say(storyId, 0.99);
    expect(allReturned(t.world)).toMatchObject([{ way: "hurt" }]);
    // The scene began with that line, and goes with it.
    t.play.undo(t.world, storyId);
    expect(allReturned(t.world)).toEqual([]);
  });

  it("gives a plotter a secret that no screen shows, and it goes with Undo", async () => {
    page("Takes a wrong in way 3, whoever did it.");
    giveCondition(t.world, { name: "Vengeful", rank: "always", must: "", cant: "", endsWhen: "", changes: "Pays back every wrong.", cause: "", target: "", how: "", strength: 2, seen: "open" }, { origin: "player", personId: walter(), since: "" });
    const storyId = await betray();
    await begin(storyId, "2028-03-05T08:00");
    await say(storyId);
    expect(allReturned(t.world)).toMatchObject([{ way: "plots" }]);
    const knife = listKnives(t.world.rules.all)[0]!;
    expect(knife.personId).toBe(walter());
    expect(sent()).toContain("says that this is behind them");
    expect(sent()).not.toMatch(/making them pay|is making|revenge|pretend/i);
    // Nothing through the open door, on their page, or in what the prompt log kept.
    expect(listCovers(t.world.rules.open, { personId: walter(), includeOut: true })).toEqual([]);
    expect(JSON.stringify(betweenView(t.app, t.world, walter()))).not.toMatch(/plot|pay for it|return/i);
    expect(JSON.stringify(t.world.rules.open.list("between_return"))).toBe("[]");
    // Once it is out there is nothing left to pretend.
    coverOut(t.world.rules.all, knife.coverId, { how: "hand" } as never);
    await say(storyId);
    expect(sent()).not.toContain("says that this is behind them");
    for (let i = 0; i < 2; i++) t.play.undo(t.world, storyId);
    expect(allReturned(t.world)).toEqual([]);
    expect(listKnives(t.world.rules.all)).toEqual([]);
  });
});
