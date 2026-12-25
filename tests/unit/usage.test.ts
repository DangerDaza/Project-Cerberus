// Time and cost: the sums over a story's saved requests, and the page's
// address, played with the stand-in.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { middleOf, RECENT_REPLIES, sent, summariseUsage, type StoryUsage, type UsageRow } from "../../src/shared/usage.ts";
import { createApp } from "../../src/server/app.ts";
import { between, usageRows } from "../../src/server/usage.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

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
    expect(two.all.requests).toBe(two.reply.requests + two.notes.requests + two.scene.requests);
    // Each reply listed has the time its own notes took.
    expect(two.recent.at(-1)!.notesMs).not.toBeNull();

    t.play.undo(t.world, storyId);
    const undone = (await get(at)).json.usage;
    expect(undone.reply.requests).toBe(two.reply.requests);
    expect(usageRows(t.world, storyId).filter((r) => r.job === "reply")).toHaveLength(two.reply.requests);
  });

  it("answers in words for a story that is not there", async () => {
    const missing = await get(`/api/worlds/${t.world.id}/stories/9999/usage`);
    expect(missing.status).toBe(404);
    expect(missing.json.error).toMatch(/doesn't exist/);
  });
});
