// Time and cost: the sums over a story's saved requests, and the page's
// address, played with the stand-in.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { middleOf, RECENT_REPLIES, sent, summariseUsage, type StoryUsage, type UsageRow } from "../../src/shared/usage.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { between, usageRows } from "../../src/server/usage.ts";
import { keepUse, listUses, USE, useOf } from "../../src/server/used.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const use = (inputTokens: number, cacheReadTokens: number, cacheWriteTokens: number, outputTokens: number) => ({ inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens });

function reply(over: Partial<UsageRow> = {}): UsageRow {
  return { job: "reply", ok: true, usage: use(100, 900, 50, 40), costUsd: 0.01, firstTextMs: 1200, totalMs: 6000, at: "2026-03-03T19:40:00.000Z", variantId: 1, ...over };
}
function notes(over: Partial<UsageRow> = {}): UsageRow {
  return { job: "notes", ok: true, usage: use(300, 500, 0, 110), costUsd: 0.02, firstTextMs: null, totalMs: 9000, at: "2026-03-03T19:40:07.000Z", variantId: 1, ...over };
}

describe("the middle of a set of times", () => {
  it("is the middle one, or halfway between the two in the middle", () => {
    expect(middleOf([])).toBeNull();
    expect(middleOf([7])).toBe(7);
    expect(middleOf([9, 1, 5])).toBe(5);
    expect(middleOf([1, 2, 10, 20])).toBe(6);
  });
});

describe("adding up a story's requests", () => {
  it("has nothing to show for a story nothing was asked in", () => {
    const none = summariseUsage([]);
    expect(none.all).toMatchObject({ requests: 0, failed: 0, costUsd: 0, unpriced: 0, firstText: null, total: null });
    expect(none.reread).toBeNull();
    expect(none.recent).toEqual([]);
  });

  it("adds tokens and cost by who asked, and says how much was re-read", () => {
    const sum = summariseUsage([reply(), reply({ variantId: 2, usage: use(200, 1800, 0, 60), costUsd: 0.03 }), notes(), { ...notes(), job: "scene", usage: use(400, 0, 0, 30), costUsd: 0.05, variantId: null }]);
    expect(sum.reply).toMatchObject({ requests: 2, failed: 0, tokens: use(300, 2700, 50, 100), unpriced: 0 });
    expect(sum.reply.costUsd).toBeCloseTo(0.04);
    expect(sum.notes).toMatchObject({ requests: 1, tokens: use(300, 500, 0, 110) });
    expect(sum.scene).toMatchObject({ requests: 1, tokens: use(400, 0, 0, 30) });
    expect(sum.all.tokens).toEqual(use(1000, 3200, 50, 240));
    expect(sum.all.costUsd).toBeCloseTo(0.11);
    // 3,200 of the 4,250 sent.
    expect(sent(sum.all.tokens)).toBe(4250);
    expect(sum.reread).toBeCloseTo(3200 / 4250);
  });

  it("times only what came back whole, and still counts what a stopped or failed request used", () => {
    const sum = summariseUsage([
      reply({ firstTextMs: 1000, totalMs: 5000 }),
      reply({ variantId: 2, firstTextMs: 3000, totalMs: 9000 }),
      reply({ variantId: 3, firstTextMs: 2000, totalMs: 7000 }),
      reply({ variantId: 4, ok: false, firstTextMs: 400, totalMs: 900, usage: use(100, 0, 0, 5), costUsd: 0.001 }),
      reply({ variantId: 5, ok: false, firstTextMs: null, totalMs: 30000, usage: null, costUsd: null }),
    ]);
    expect(sum.reply.requests).toBe(5);
    expect(sum.reply.failed).toBe(2);
    expect(sum.reply.firstText).toEqual({ middle: 2000, slowest: 3000, count: 3 });
    expect(sum.reply.total).toEqual({ middle: 7000, slowest: 9000, count: 3 });
    expect(sum.reply.tokens.inputTokens).toBe(400);
    // A request that never reached an AI used nothing: it has no price to be missing.
    expect(sum.reply.unpriced).toBe(0);
    expect(sum.recent).toHaveLength(3);
  });

  it("says how many requests used something at a price it does not know", () => {
    const sum = summariseUsage([reply({ costUsd: null }), reply({ variantId: 2 }), notes({ costUsd: null })]);
    expect(sum.all.unpriced).toBe(2);
    expect(sum.all.costUsd).toBeCloseTo(0.01);
  });

  it("lists the newest replies oldest first, each with the time its notes took", () => {
    const rows: UsageRow[] = [];
    for (let i = 1; i <= RECENT_REPLIES + 5; i++) rows.push(reply({ variantId: i, totalMs: 1000 * i, at: `t${i}` }));
    // Notes taken twice from one version: the newest taking is the one that counts.
    rows.push(notes({ variantId: RECENT_REPLIES + 5, totalMs: 4000 }), notes({ variantId: RECENT_REPLIES + 5, totalMs: 8000 }), notes({ variantId: RECENT_REPLIES + 4, ok: false, totalMs: 2000 }));
    const { recent } = summariseUsage(rows);
    expect(recent).toHaveLength(RECENT_REPLIES);
    expect(recent[0]).toMatchObject({ at: "t6", totalMs: 6000, notesMs: null });
    expect(recent.at(-1)).toMatchObject({ at: `t${RECENT_REPLIES + 5}`, notesMs: 8000 });
    // Notes that failed say nothing about how long notes take.
    expect(recent.at(-2)!.notesMs).toBeNull();
  });

  it("is not thrown by what a file might hold: a negative count, a time that is not a number", () => {
    const odd = summariseUsage([reply({ usage: use(-5, Number.NaN, 10, 1.6), firstTextMs: -1, totalMs: Number.POSITIVE_INFINITY, costUsd: -2 })]);
    expect(odd.reply.tokens).toEqual(use(0, 0, 10, 2));
    expect(odd.reply.firstText).toBeNull();
    expect(odd.reply.total).toBeNull();
    expect(odd.reply.costUsd).toBe(0);
    expect(odd.recent).toEqual([]);
  });
});

describe("adding up the helpers around a story", () => {
  const tracker = (over: Partial<UsageRow> = {}): UsageRow => ({ job: "tracker", ok: true, usage: use(200, 0, 0, 30), costUsd: 0.001, firstTextMs: null, totalMs: 1500, at: "2026-03-03T19:40:07.000Z", variantId: null, ...over });
  /** What a helper that works in silence used: no time, no version, and no request of its own. */
  const silent = (job: UsageRow["job"], over: Partial<UsageRow> = {}): UsageRow => ({ job, beside: true, ok: true, usage: use(70, 0, 0, 20), costUsd: 0.003, firstTextMs: null, totalMs: null, at: "2026-03-03T19:40:09.000Z", variantId: null, ...over });
  const tokensOf = (u: StoryUsage, line: keyof Pick<StoryUsage, "reply" | "notes" | "scene" | "tracker" | "heads" | "pretend" | "ideas" | "newcomers" | "all">): number => sent(u[line].tokens) + u[line].tokens.outputTokens;

  it("gives each helper a line of its own, with its requests, its tokens and its time", () => {
    const u = summariseUsage([reply(), notes(), tracker(), tracker({ totalMs: 2500 }), tracker({ ok: false, usage: null, costUsd: null, totalMs: 400 }), { ...tracker(), job: "heads", totalMs: 7000 }]);
    expect(u.tracker).toMatchObject({ requests: 3, failed: 1, costUsd: 0.002, total: { middle: 2000, slowest: 2500, count: 2 } });
    expect(u.tracker.tokens).toEqual(use(400, 0, 0, 60));
    expect(u.heads).toMatchObject({ requests: 1, failed: 0, total: { middle: 7000, slowest: 7000, count: 1 } });
    expect(u.pretend.requests + u.ideas.requests + u.newcomers.requests).toBe(0);
    expect(u.all.requests).toBe(6);
    // A helper's time is its own: it is not a reply's and not its notes'.
    expect(u.reply.total).toEqual({ middle: 6000, slowest: 6000, count: 1 });
    expect(u.recent).toEqual([{ at: "2026-03-03T19:40:00.000Z", firstTextMs: 1200, totalMs: 6000, notesMs: 9000 }]);
  });

  it("adds what a silent helper used to the line it works beside, and counts no request and no time for it", () => {
    const plain = summariseUsage([reply(), notes()]);
    const u = summariseUsage([reply(), notes(), silent("notes"), silent("notes", { usage: use(10, 0, 0, 5), costUsd: 0.001 })]);
    expect(u.notes.requests).toBe(plain.notes.requests);
    expect(u.notes.failed).toBe(0);
    expect(u.notes.total).toEqual(plain.notes.total);
    expect(u.notes.tokens).toEqual(use(300 + 70 + 10, 500, 0, 110 + 20 + 5));
    expect(u.notes.costUsd).toBeCloseTo(0.02 + 0.003 + 0.001);
    // Nothing else on the page moves: not the count of requests, not a reply's bar.
    expect(u.all.requests).toBe(plain.all.requests);
    expect(u.recent).toEqual(plain.recent);
    expect(u.reply).toEqual(plain.reply);
    // And the lines still add up to the whole.
    expect(tokensOf(u, "all")).toBe(tokensOf(u, "reply") + tokensOf(u, "notes") + tokensOf(u, "scene"));
  });

  it("never lets a silent helper make a line of its own", () => {
    // Beside a scene's account where no account was written: it joins the notes.
    const noScene = summariseUsage([reply(), notes(), silent("scene")]);
    expect(noScene.scene).toMatchObject({ requests: 0, costUsd: 0, tokens: use(0, 0, 0, 0) });
    expect(noScene.notes.tokens).toEqual(use(300 + 70, 500, 0, 110 + 20));
    expect(noScene.notes.requests).toBe(1);
    // With no notes either, it joins the replies.
    const noNotes = summariseUsage([reply(), silent("scene"), silent("notes")]);
    expect(noNotes.notes).toMatchObject({ requests: 0, tokens: use(0, 0, 0, 0) });
    expect(noNotes.scene).toMatchObject({ requests: 0, tokens: use(0, 0, 0, 0) });
    expect(noNotes.reply.tokens).toEqual(use(100 + 140, 900, 50, 40 + 40));
    expect(noNotes.reply).toMatchObject({ requests: 1, total: { middle: 6000, slowest: 6000, count: 1 } });
    expect(noNotes.recent).toHaveLength(1);
    // With nothing to join it is left out, so a story nothing was asked in still shows nothing.
    const alone = summariseUsage([silent("notes"), silent("scene")]);
    expect(alone.all).toMatchObject({ requests: 0, costUsd: 0, tokens: use(0, 0, 0, 0) });
    expect(alone.reread).toBeNull();
    // A helper with a line of its own is not a home for it.
    const beside = summariseUsage([reply(), tracker(), silent("notes")]);
    expect(beside.tracker.tokens).toEqual(use(200, 0, 0, 30));
    expect(beside.reply.tokens).toEqual(use(100 + 70, 900, 50, 40 + 20));
  });

  it("does not call a silent helper a request with no known price", () => {
    const u = summariseUsage([reply(), notes(), silent("notes", { costUsd: null })]);
    expect(u.notes.unpriced).toBe(0);
    expect(u.all.unpriced).toBe(0);
    // A helper with a line of its own is one.
    expect(summariseUsage([reply(), tracker({ costUsd: null })]).tracker.unpriced).toBe(1);
  });
});

describe("the time between two saved moments", () => {
  it("is in milliseconds, and nothing when either cannot be read or they are the wrong way round", () => {
    expect(between("2026-03-03T19:40:00.000Z", "2026-03-03T19:40:07.500Z")).toBe(7500);
    expect(between("2026-03-03T19:40:00.000Z", null)).toBeNull();
    expect(between("not a time", "2026-03-03T19:40:07.500Z")).toBeNull();
    expect(between("2026-03-03T19:40:07.500Z", "2026-03-03T19:40:00.000Z")).toBeNull();
  });
});

describe("a story's time and cost, played", () => {
  let t: TestApp;
  let api: Hono;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  afterEach(() => t.cleanup());

  const get = async (path: string): Promise<{ status: number; json: { usage: StoryUsage; error?: string } }> => {
    const res = await api.request(`http://localhost${path}`, { headers: { host: "localhost:42070" } });
    return { status: res.status, json: (await res.json()) as { usage: StoryUsage; error?: string } };
  };

  it("counts each reply and each taking of notes, and keeps counting a reply that was undone", async () => {
    const storyId = await startStory(t);
    const at = `/api/worlds/${t.world.id}/stories/${storyId}/usage`;
    const start = (await get(at)).json.usage;

    for (const text of ["Sam hangs up his coat.", "Sam puts the kettle on."]) {
      t.play.send(t.world, storyId, { text, note: "" });
      await t.play.settled(t.world, storyId);
    }
    const two = (await get(at)).json.usage;
    expect(two.reply.requests).toBe(start.reply.requests + 2);
    expect(two.reply.failed).toBe(start.reply.failed);
    expect(two.notes.requests).toBe(start.notes.requests + 2);
    expect(two.reply.total?.count).toBe(two.reply.requests);
    expect(two.recent).toHaveLength(two.reply.requests);
    // The stand-in reports what it read and wrote, so there is something to add up.
    expect(sent(two.all.tokens)).toBeGreaterThan(0);
    expect(two.all.tokens.outputTokens).toBeGreaterThan(0);
    // The tracker read each reply too, and keeps what it used.
    expect(two.tracker.requests).toBe(start.tracker.requests + 2);
    expect(two.tracker.failed).toBe(0);
    expect(two.tracker.total?.count).toBe(two.tracker.requests);
    expect(sent(two.tracker.tokens)).toBeGreaterThan(0);
    expect(two.all.requests).toBe(two.reply.requests + two.notes.requests + two.scene.requests + two.tracker.requests + two.links.requests + two.heads.requests);
    expect(two.pretend.requests + two.ideas.requests + two.newcomers.requests).toBe(0);
    // Each reply listed has the time its own notes took.
    expect(two.recent.at(-1)!.notesMs).not.toBeNull();

    t.play.undo(t.world, storyId);
    const undone = (await get(at)).json.usage;
    expect(undone.reply.requests).toBe(two.reply.requests);
    expect(usageRows(t.world, storyId).filter((r) => r.job === "reply")).toHaveLength(two.reply.requests);
  });

  it("keeps counting what a helper used when its reply is undone", async () => {
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "Sam hangs up his coat.", note: "" });
    await t.play.settled(t.world, storyId);
    const before = listUses(t.world, storyId).length;
    expect(before).toBeGreaterThan(0);
    t.play.undo(t.world, storyId);
    expect(listUses(t.world, storyId)).toHaveLength(before);
  });

  it("shows nothing of a helper that works in silence: no line, no request, no time, only what the notes used", async () => {
    const storyId = await startStory(t);
    const at = `/api/worlds/${t.world.id}/stories/${storyId}/usage`;
    const keeperCalls = (): number => standinHeard.filter((h) => h.job === "The keeper's rules").length;
    const say = async (text: string): Promise<void> => {
      t.play.send(t.world, storyId, { text, note: "" });
      await t.play.settled(t.world, storyId);
    };
    // A reply with nothing hidden, for the measure of what the notes alone use.
    await say("I sit down at the table.");
    const plain = (await get(at)).json.usage;
    const asked = keeperCalls();
    const silentBefore = listUses(t.world, storyId).filter((u) => u.body.beside).length;

    // Now someone hides something, so the keeper reads the next reply beside the note-taker.
    t.play.setCovers(
      t.world,
      personId(t.world, "Sarah"),
      [{ matter: "MATTER-ONE where she was on Monday night", truth: "TRUTH-ONE she was somewhere she will not name", because: "", story: "STORY-ONE she worked late and came straight home", admits: "" }],
      "ordinary",
    );
    await say("I ask her where she was.");
    expect(keeperCalls()).toBe(asked + 1);
    const kept = listUses(t.world, storyId).filter((u) => u.body.beside);
    expect(kept).toHaveLength(silentBefore + 1);
    // What is kept names the notes and nothing else, and carries no time.
    expect(kept.at(-1)!.body).toMatchObject({ job: "notes", beside: true, ok: true, ms: null });
    expect(JSON.stringify(kept.at(-1)!.body)).not.toMatch(/keeper/i);

    const u = (await get(at)).json.usage;
    // One more reply, one more taking of notes, one more reading by the tracker and one for the links: and no fifth thing.
    expect(u.reply.requests).toBe(plain.reply.requests + 1);
    expect(u.notes.requests).toBe(plain.notes.requests + 1);
    expect(u.tracker.requests).toBe(plain.tracker.requests + 1);
    expect(u.links.requests).toBe(plain.links.requests + 1);
    expect(u.all.requests).toBe(plain.all.requests + 4);
    expect(u.notes.total?.count).toBe(u.notes.requests);
    // What the keeper used is in the notes' line: more than the note-taker's own requests add up to.
    const own = usageRows(t.world, storyId).filter((r) => r.job === "notes" && !r.beside);
    const ownTokens = own.reduce((n, r) => n + (r.usage ? sent(r.usage) + r.usage.outputTokens : 0), 0);
    expect(sent(u.notes.tokens) + u.notes.tokens.outputTokens).toBeGreaterThan(ownTokens);
    // No key of the answer names a silent helper.
    expect(Object.keys(u).sort()).toEqual(["all", "dungeons", "fights", "heads", "ideas", "links", "mystery", "newcomers", "notes", "opponents", "pictures", "pretend", "recent", "reply", "reread", "rolls", "scene", "tracker"]);
  });

  it("never lets keeping a count stop the work it counts", () => {
    const closed = { rules: { open: { add: () => { throw new Error("the world is closing"); } } } } as unknown as Parameters<typeof keepUse>[0]["world"];
    expect(() => keepUse({ world: closed, storyId: 1, as: "tracker" }, { ok: true, model: "m", usage: use(1, 0, 0, 1), ms: 5 })).not.toThrow();
    // The clock's answer counts once, however often it is given.
    const storyId = t.world.createStory("A", personId(t.world, "Sam Calloway"), "").id;
    const used = useOf({ world: t.world, storyId, as: "ideas" });
    used(true, "m", use(10, 0, 0, 2));
    used(false, "m", null);
    expect(listUses(t.world, storyId).map((x) => x.body)).toEqual([expect.objectContaining({ job: "ideas", ok: true, usage: use(10, 0, 0, 2) })]);
    // A silent helper that used nothing leaves nothing.
    keepUse({ world: t.world, storyId, as: "notes", beside: true }, { ok: false, model: "m", usage: null, ms: 9 });
    expect(t.world.rules.open.list(USE, { storyId })).toHaveLength(1);
  });

  it("counts what the heads' shelved talk used with the heads, in a story from when they had it", async () => {
    const storyId = await startStory(t);
    keepUse({ world: t.world, storyId, as: "headsChat" as "heads" }, { ok: true, model: "m", usage: use(7, 0, 0, 3), ms: 5 });
    expect(usageRows(t.world, storyId).filter((r) => r.usage?.inputTokens === 7).map((r) => r.job)).toEqual(["heads"]);
    expect(() => summariseUsage(usageRows(t.world, storyId))).not.toThrow();
  });

  it("answers in words for a story that is not there", async () => {
    const missing = await get(`/api/worlds/${t.world.id}/stories/9999/usage`);
    expect(missing.status).toBe(404);
    expect(missing.json.error).toMatch(/doesn't exist/);
  });
});
