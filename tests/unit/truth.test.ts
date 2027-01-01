// The truth file: a mystery thought up with its answer first, checked by a second request, kept from every screen until it is out.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { exposedOf } from "../../src/server/rules/exposed.ts";
import { madeTrue, recordEvent, recordResult } from "../../src/server/rules/heads.ts";
import { inStory, mysteryAsk, mysteryView, readMystery, readMysteryCheck, setTruth, truthLines } from "../../src/server/rules/truth.ts";
import { listCovers } from "../../src/server/rules/covers.ts";
import { MysteryMaker } from "../../src/server/truthmaking.ts";
import { listUses } from "../../src/server/used.ts";
import type { AppState } from "../../src/shared/types.ts";
import type { TruthNow } from "../../src/shared/truth.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

const SECRET = "to pay a debt";
let t: TestApp;
let storyId: number;
let maker: MysteryMaker;
beforeEach(async () => {
  t = makeTestApp();
  t.connect({});
  storyId = await startStory(t);
  setTruth(t.app, true);
  maker = new MysteryMaker(t.app);
});
afterEach(() => t.cleanup());

const say = async (text: string): Promise<void> => {
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
};

describe("thinking one up", () => {
  it("settles the answer and shows only the question", async () => {
    await maker.begin(t.world, storyId, "", false);
    expect(maker.now(t.world, storyId)).toEqual({ mystery: { question: "Who emptied the blue tin?", found: [], answer: null, solved: false }, making: false, failed: "" });
    const [cover] = listCovers(t.world.rules.all).filter((c) => c.sealed);
    expect(cover).toMatchObject({ matter: "the blue tin", truth: expect.stringContaining(SECRET) as string });
    expect(cover!.clues).toHaveLength(4);
    // Nothing a screen asks for has it.
    const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "0.0.test" });
    const at = `/api/worlds/${t.world.id}`;
    for (const path of [at, `${at}/stories/${storyId}`, `${at}/stories/${storyId}/mystery`, "/api/promptlog"]) expect(await (await api.request(path)).text()).not.toContain(SECRET);
    // Written and checked, each counted.
    expect(listUses(t.world, storyId).filter((u) => u.body.job === "mystery")).toHaveLength(2);
  });

  it("sends a plan that the second reader says is broken back with its faults, and lets small ones pass", async () => {
    const back: string[] = [];
    maker.onRefused = (plan, why) => back.push(`${plan.includes("Nobody knows why")} ${why.join()}`);
    await maker.begin(t.world, storyId, "one that falls apart", false);
    expect(back).toEqual(["true It never says why."]);
    expect(mysteryView(t.world, storyId)).not.toBeNull();
    expect(listUses(t.world, storyId).filter((u) => u.body.job === "mystery")).toHaveLength(4);
  });

  it("gives up after three that can't be read, and says nothing of them", async () => {
    t.connect({ model: "stand-in-unreadable-notes" });
    await maker.begin(t.world, storyId, "", false);
    expect(maker.now(t.world, storyId)).toMatchObject({ mystery: null, making: false, failed: expect.stringContaining("none of them held") as string });
  });

  it("is refused while it is off, and the narrator is told nothing", async () => {
    await maker.begin(t.world, storyId, "", false);
    setTruth(t.app, false);
    expect(() => maker.begin(t.world, storyId, "", false)).toThrow("switched off");
    const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "0.0.test" });
    expect(((await (await api.request("/api/state")).json()) as AppState).truth).toBe(false);
  });
});

describe("a plan", () => {
  const plan = (change: object = {}): string => {
    const ask = mysteryAsk(t.world, storyId, false, "");
    const where = ask.places[0]!.name;
    const clue = (what: string, more: object = {}) => ({ what, where, innocent: "It is an old one.", comes: false, proof: false, ...more });
    return JSON.stringify({ question: "Who emptied the tin?", person: ask.free[0]!.name, matter: "the tin", truth: "They did.", because: "", story: "Not me.", admits: "", does: "They leave.", clues: [clue("a", { comes: true }), clue("b"), clue("c"), clue("d", { proof: true, innocent: "" })], ...change });
  };
  const why = (change: object): string => {
    const got = readMystery(plan(change), mysteryAsk(t.world, storyId, false, ""));
    return "why" in got ? got.why : "";
  };
  it("is held to what code can check", () => {
    const ask = mysteryAsk(t.world, storyId, false, "");
    expect(why({})).toBe("");
    expect(why({ person: ask.playerName })).toContain("not on the list");
    expect(why({ clues: [] })).toContain("four clues");
    // Nobody would see that the end of an answer was cut off.
    expect(why({ truth: "He took it. ".repeat(80) })).toContain('"truth" is too long');
    expect(why({ question: `Did ${ask.free[0]!.name} do it?` })).toContain("named the person");
    expect(why({ does: "They are about to leave." })).toContain("Write it as done");
    const clues = (JSON.parse(plan()) as { clues: { where: string; proof: boolean; innocent: string }[] }).clues;
    expect(why({ clues: clues.map((c, i) => (i === 1 ? { ...c, where: "Atlantis" } : c)) })).toContain("Atlantis");
    expect(why({ clues: clues.map((c) => ({ ...c, proof: false, innocent: "Old." })) })).toContain("exactly one clue that settles it");
  });
  it("has passed only when the check says so in a form that can be read", () => {
    expect(readMysteryCheck('{"fails":[]}')).toEqual({ breaks: [], small: [] });
    expect(readMysteryCheck('ok {"fails":[{"question":2,"why":"Nobody would."},{"question":7,"weight":"small","why":"A loan."}]}')).toEqual({ breaks: ["Nobody would."], small: ["A loan."] });
    expect(readMysteryCheck("It looks fine.")).toBeNull();
  });
});

describe("in the story", () => {
  it("has the narrator leave everything else as scenery, lists what is found, and is over when the proof is", async () => {
    await maker.begin(t.world, storyId, "", false);
    expect(truthLines(t.world, storyId)).toContain("Who emptied the blue tin?");
    expect(truthLines(t.world, storyId)).not.toContain(SECRET);
    const place = t.world.listPlaces()[0]!.name;
    await say(`We go to ${place}. Sam finds the pawn ticket lies folded in the bread bin.`);
    expect(mysteryView(t.world, storyId)).toMatchObject({ found: [{ what: "A pawn ticket lies folded in the bread bin." }], answer: null });
    await say("Sam finds the signed receipt for the debt is behind the clock.");
    const view = mysteryView(t.world, storyId)!;
    expect(view).toMatchObject({ solved: true, answer: { truth: expect.stringContaining(SECRET) as string } });
    expect(truthLines(t.world, storyId)).toBe("");
    // What they do once it is out is no secret any more.
    const cover = listCovers(t.world.rules.all, { includeOut: true }).find((c) => c.sealed)!;
    expect(exposedOf(t.world, cover.id)?.lines).toEqual([expect.stringContaining("morning bus")]);
    // Undone, it is hidden again.
    t.play.undo(t.world, storyId);
    expect(mysteryView(t.world, storyId)).toMatchObject({ solved: false, answer: null });
  });

  it("is no part of another story in the same world", async () => {
    await maker.begin(t.world, storyId, "", false);
    const covers = listCovers(t.world.rules.all);
    expect(inStory(t.world, storyId, covers)).toHaveLength(covers.length);
    expect(inStory(t.world, storyId + 1, covers)).toHaveLength(covers.length - 1);
  });

  it("is told when asked, and goes with everything about it", async () => {
    await maker.begin(t.world, storyId, "", false);
    const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "0.0.test" });
    const at = `/api/worlds/${t.world.id}/stories/${storyId}/mystery`;
    const told = (await (await api.request(`${at}/tell`, { method: "POST", body: "{}" })).json()) as TruthNow;
    expect(told.mystery).toMatchObject({ solved: false, answer: { truth: expect.stringContaining(SECRET) as string } });
    expect(((await (await api.request(at, { method: "DELETE" })).json()) as TruthNow).mystery).toBeNull();
    expect(listCovers(t.world.rules.all).filter((c) => c.sealed)).toEqual([]);
    expect(t.world.rules.all.list("clue")).toEqual([]);
  });
});

describe("what a head made up", () => {
  it("stays true once the story has shown it", async () => {
    await say("I sit down.");
    const turn = t.world.listTurns(storyId).at(-1)!;
    const runId = t.world.memory.runsOfTurn(turn.id).at(-1)!;
    const add = (text: string, made: boolean): number =>
      recordEvent(t.world, { storyId, turnId: turn.id, runId, head: "chaos", luck: "", sceneId: turn.scene_id, pieces: made ? [] : [{ key: "debt" } as never], ideas: [{ text, piece: made ? 0 : 1, lots: 1, kind: "arrival" } as never], draw: null, chosen: 0 });
    const one = add("The bridge is down.", true);
    add("The mill is on fire.", true);
    const used = add("The debt is called in.", false);
    for (const id of [one, used]) recordResult(t.world.rules.open, { storyId, turnId: turn.id, runId, eventId: id, shown: true, quote: "x" });
    expect(madeTrue(t.world, storyId)).toEqual(["The bridge is down."]);
    expect(truthLines(t.world, storyId)).toContain("- The bridge is down.");
  });
});
