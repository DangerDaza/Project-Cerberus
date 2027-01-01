// How people get on: three numbers a side, moved by code after each scene.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { levelOf, speedOf, type Side } from "../../src/shared/between.ts";
import { agoWords, betweenLines, betweenView, buildBetweenPrompt, buildMannersPrompt, draftManners, numbersOf, pairsOf, readBetween, readManners, setBetween, setGrudge, setManners, setNumbers, startFrom, stepFor, turnOf } from "../../src/server/rules/between.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { addBond } from "../../src/server/links/bonds.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const S = (name: string) => speedOf(name)!;

describe("a score becomes a step", () => {
  it("is never more than one up, and a betrayal is three down", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(turnOf)).toEqual([-3, -1, -1, -0.5, 0, 0, 0.5, 1, 1, 1]);
  });

  it("goes by the slider, but a betrayal is as bad however slow things go", () => {
    expect(stepFor(9, 0.5, [], [], false)).toEqual({ knows: 0.5, trust: 0.5, liking: 0.5 });
    expect(stepFor(1, 0.5, [], [], false)).toMatchObject({ trust: -3, liking: -3 });
    expect(stepFor(null, 1, [], [], false)).toMatchObject({ knows: 1 });
  });

  it("is made faster or slower by tags, gains and drops apart", () => {
    expect(stepFor(9, 1, [S("Lonely")], [], false)).toEqual({ knows: 1, trust: 1, liking: 3 });
    expect(stepFor(9, 1, [S("paranoid")], [], false)).toMatchObject({ trust: 0.5, liking: 1 });
    expect(stepFor(2, 1, [S("Suspicious")], [], false)).toMatchObject({ trust: -2, liking: -1 });
    expect(stepFor(1, 1, [S("Forgiving")], [], false)).toMatchObject({ trust: -1.5, liking: -1.5 });
    expect(stepFor(9, 1, [S("Smitten")], [], false)).toMatchObject({ liking: 2, trust: 1 });
    expect(stepFor(6, 1, [], [S("Secretive")], false)).toMatchObject({ knows: 0.5 });
    // Nothing about a liar changes until they are caught.
    expect(stepFor(9, 1, [], [S("Liar")], false)).toMatchObject({ trust: 1 });
    expect(stepFor(5, 1, [], [S("Liar")], true)).toMatchObject({ trust: -2, liking: 0 });
    expect(speedOf("Proud")).toBeUndefined();
  });

  it("names three levels", () => {
    expect([1, 3, 3.9, 4, 7.9, 8, 10].map(levelOf)).toEqual(["stranger", "stranger", "stranger", "familiar", "familiar", "close", "close"]);
  });
});

describe("where a pair begins", () => {
  it("is a stranger in the middle, unless something ties them", () => {
    expect(startFrom([])).toEqual({ knows: 1, trust: 5, liking: 5 });
    expect(startFrom([{ kind: "family", out: true }])).toEqual({ knows: 9, trust: 7, liking: 7 });
    expect(startFrom([{ kind: "family", out: true }, { kind: "distrusts", out: true }])).toEqual({ knows: 9, trust: 2, liking: 7 });
  });

  it("depends on whose side it is", () => {
    expect(startFrom([{ kind: "loves", out: true }])).toMatchObject({ liking: 9 });
    expect(startFrom([{ kind: "loves", out: false }])).toMatchObject({ liking: 5 });
  });
});

describe("the scene's reader", () => {
  const people = [{ id: 1, name: "Sam Calloway" }, { id: 2, name: "Walter Brask" }, { id: 3, name: "Dawn Reyes" }];

  it("is asked for everyone but the player's own side, those toward the player first", () => {
    const pairs = pairsOf(people, 1, "Dawn laughs. Dawn waits. Walter nods.");
    expect(pairs.map((p) => `${p.from.id}>${p.to.id}`)).toEqual(["3>1", "2>1", "2>3", "3>2"]);
  });

  it("is never told what the score is for, nor any number that stands", () => {
    const p = buildBetweenPrompt({ pairs: pairsOf(people, 1, ""), player: people[0]!, passage: "x" });
    const all = [...p.system, ...p.messages.flatMap((m) => m.parts)].map((x) => x.text).join("\n");
    expect(all).not.toMatch(/trust|liking|familiar|grudge|relationship|tracker/i);
  });

  it("drops what it cannot read", () => {
    const f = readBetween('Here: {"scores":{"1":7,"2":"3","3":11,"4":5.5,"9":4},"wrongs":{"1":""},"last":{"2":" He  left. "}}', 4);
    expect([...f.scores]).toEqual([[0, 7], [1, 3]]);
    expect([...f.last]).toEqual([[1, "He left."]]);
    expect(f.wrongs.size).toBe(0);
    for (const bad of ["", "no", "{", "{}", '{"scores":[1]}', "{a}"]) expect(readBetween(bad, 4).scores.get(1)).toBeUndefined();
    expect(readManners('{"stranger":"a","familiar":"b"}')).toBeNull();
    expect(readManners('{"stranger":"a","familiar":"b","close":"c"}')).toEqual({ stranger: "a", familiar: "b", close: "c" });
    expect(buildMannersPrompt("Name: X").messages[0]!.parts[0]!.text).toBe("Name: X");
  });

  it("says how long ago in words", () => {
    expect([0.5, 5, 24, 24 * 5, 24 * 21, 24 * 90, 24 * 800].map(agoWords)).toEqual(["a moment ago", "earlier the same day", "a day ago", "5 days ago", "about 3 weeks ago", "about 3 months ago", "about 2 years ago"]);
  });
});

describe("how people get on, in a story", () => {
  let t: TestApp;
  const id = (name: string): number => personId(t.world, name);
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const end = async (storyId: number, storyTime: string, cast = ["Walter Brask"]): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place: "The street", storyTime, weather: "" }, castIds: cast.map(id) });
    await t.play.settled(t.world, storyId);
    await say(storyId, "I look up.");
  };
  const side = (from: string, to: string): Side | undefined => betweenView(t.app, t.world, id(from)).sides.find((s) => s.toId === id(to));
  const sent = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.all;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
  });
  afterEach(() => t.cleanup());

  it("moves once for each scene, keeps every step, and takes them back with Undo", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I help him up. The scene went 9.");
    const before = numbersOf(t.world, id("Walter Brask"), id("Sam Calloway"));
    await end(storyId, "2026-03-05T08:00");
    const s = side("Walter Brask", "Sam Calloway")!;
    expect(s.steps).toHaveLength(1);
    expect(s.now.trust).toBe(before.trust + 1);
    expect(s.now.liking).toBe(before.liking + 1);
    expect(s.steps[0]).toMatchObject({ score: 9, scene: 1, byHand: false, after: s.now });
    expect(s.last).toMatchObject({ text: expect.stringContaining("shared a table") });
    // Nobody keeps numbers for how the player's own character feels.
    expect(side("Sam Calloway", "Walter Brask")?.steps ?? []).toHaveLength(0);
    expect(sent()).toContain("<between>");
    expect(sent()).toMatch(/The last time they met, .+: \(Stand-in\) They shared a table/);
    expect(sent().split("<between>")[1]!.split("</between>")[0]).not.toMatch(/\b(?:trust|liking|familiarity)\b|\d+(?:\.\d+)? of 10/i);

    // The line after it, and then the end of the scene itself.
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(side("Walter Brask", "Sam Calloway")?.steps ?? []).toHaveLength(0);
  });

  it("keeps a betrayal as a grudge that time does not touch, until it is let go", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sell him out. The scene went 1.");
    await end(storyId, "2028-03-05T08:00");
    const s = side("Walter Brask", "Sam Calloway")!;
    expect(s.now.trust).toBe(s.start.trust - 3);
    expect(s.grudges).toMatchObject([{ text: "(Stand-in) They were sold out for forty crowns.", over: false }]);
    expect(sent()).toContain("has not forgotten this, and has not forgiven it: (Stand-in) They were sold out");
    expect(sent()).not.toContain("is short with Sam Calloway");
    // Two years on it is held, not fought over again.
    expect(sent()).toContain("the anger of that day is over");
    setGrudge(t.world, s.grudges[0]!.id, true);
    await say(storyId, "I wait.");
    expect(sent()).not.toMatch(/has not forgiven|has not forgotten/);
  });

  it("keeps its anger while it is fresh", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sell him out. The scene went 1.");
    await end(storyId, "2026-03-05T08:00");
    expect(sent()).toContain("has not forgiven Sam Calloway, and time does not change it");
  });

  it("lets a grudge fade for someone who forgives", async () => {
    giveCondition(t.world, { name: "Forgiving", rank: "always", must: "", cant: "", endsWhen: "", changes: "Lets it go", cause: "", target: "", how: "", strength: 2, seen: "open" }, { origin: "player", personId: id("Walter Brask"), since: "" });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sell him out. The scene went 1.");
    await end(storyId, "2028-03-05T08:00");
    expect(side("Walter Brask", "Sam Calloway")!.now.trust).toBe(side("Walter Brask", "Sam Calloway")!.start.trust - 1.5);
    expect(sent()).not.toContain("has not forgiven");
    expect(betweenView(t.app, t.world, id("Walter Brask")).speeds).toEqual(["Forgiving: Drops are cut in half, and grudges fade."]);
  });

  it("still counts the scene when the AI gives nothing that can be read, and nothing at all when switched off", async () => {
    setBetween(t.app, { on: false });
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit. The scene went 9.");
    await end(storyId, "2026-03-05T08:00");
    expect(standinHeard.some((h) => h.job === "How a scene went")).toBe(false);
    expect(side("Walter Brask", "Sam Calloway")?.steps ?? []).toHaveLength(0);
    expect(sent()).not.toContain("<between>");
    setBetween(t.app, { on: true, step: 99 });
    expect(betweenView(t.app, t.world, id("Walter Brask")).on).toBe(true);
    // The scene that was not read still brought them closer.
    expect(side("Walter Brask", "Sam Calloway")!.now.knows).toBeGreaterThan(1);
  });

  it("sends the version that fits, and only for those the reply is about", async () => {
    setManners(t.world, id("Walter Brask"), { stranger: "Calls the other traveller.", familiar: "Uses their name", close: "Has a nickname for them." });
    const storyId = await startStory(t, ["Walter Brask", "Dawn Reyes"]);
    const lines = (focus: string[]): string => betweenLines(t.world, { storyId, clock: "2026-03-03T19:40", playerId: id("Sam Calloway"), focus: focus.map(id) });
    for (const [knows, words] of [[1, "Calls the other traveller."], [4, "Uses their name."], [8, "Has a nickname for them."]] as const) {
      setNumbers(t.world, id("Walter Brask"), id("Sam Calloway"), { knows });
      expect(lines(["Walter Brask"])).toContain(words);
    }
    setNumbers(t.world, id("Walter Brask"), id("Dawn Reyes"), { trust: 1, liking: 9 });
    expect(lines(["Walter Brask"])).not.toContain("Dawn Reyes");
    expect(lines(["Walter Brask", "Dawn Reyes"])).toContain("Walter Brask is guarded with Dawn Reyes and double-checks what they say. Walter Brask goes out of their way for Dawn Reyes.");
    expect(() => setNumbers(t.world, id("Walter Brask"), id("Sam Calloway"), { trust: 11 })).toThrow("from 1 to 10");
  });

  it("begins from a tie, and leaves the tie's own word on trust out once there are numbers", async () => {
    addBond(t.world, { type: "TIE", kind: "distrusts", from: id("Walter Brask"), to: id("Sam Calloway"), origin: "hand" } as never);
    expect(numbersOf(t.world, id("Walter Brask"), id("Sam Calloway")).trust).toBe(2);
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I wait.");
    expect(sent()).toContain("Walter Brask does not trust Sam Calloway");
    setNumbers(t.world, id("Walter Brask"), id("Sam Calloway"), { trust: 6 });
    await say(storyId, "I wait.");
    expect(sent()).not.toContain("Walter Brask does not trust Sam Calloway");
  });

  it("does not count a feeling that grew in the first scene twice: once as how they began, once as its score", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sell him out. The scene went 1.");
    const runId = t.world.memory.runsOfTurn(t.world.listTurns(storyId).at(-1)!.id).at(-1)!;
    for (const kind of ["distrusts", "friend"]) addBond(t.world, { type: "TIE", kind, from: id("Walter Brask"), to: id("Sam Calloway"), origin: "notes", runId, storyId } as never);
    await end(storyId, "2026-03-05T08:00");
    const s = side("Walter Brask", "Sam Calloway")!;
    // That they were friends is how they began. That he trusts them no more is what the scene did.
    expect(s.start).toMatchObject({ trust: 7, liking: 7 });
    expect(s.now).toMatchObject({ trust: 4, liking: 4 });
  });

  it("writes the three versions from their page, and saves nothing by itself", async () => {
    const got = await draftManners(t.app, t.world, id("Walter Brask"));
    expect(got.stranger).toContain("Walter Brask calls the other friend");
    expect(betweenView(t.app, t.world, id("Walter Brask")).manners.stranger).toBe("");
  });
});
