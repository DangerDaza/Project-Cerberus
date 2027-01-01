// Settles how someone takes it when the one who wronged them turns up again
// (rules/returns.ts), before the reply in which they meet is written.
//
// It is silent in every way. Nothing says that it ran, what was asked is not
// in the prompt log, and a failure only means that the dice decide.

import { makeConnector } from "./ai/connect.ts";
import { aiOptions } from "./ai/inforce.ts";
import { estimateCostUsd } from "./ai/pricing.ts";
import type { AppDb } from "./db/appdb.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { linksJob } from "./links/web.ts";
import { getBetween, meetingAgain, type MetAgain } from "./rules/between.ts";
import { buildReturnPrompt, canPlot, pageOf, readReturn, recordReturn, rollWay, tagsOf, type Way } from "./rules/returns.ts";

/** A reply waits no longer than this for it. */
const WAIT_MS = 20_000;

async function byWhoTheyAre(app: AppDb, world: WorldDb, m: MetAgain): Promise<Way | null> {
  const job = linksJob(app);
  const page = pageOf(world, m.personId);
  if (!job || !page) return null;
  const prompt = buildReturnPrompt({ page, name: world.getPerson(m.personId)!.name, other: world.getPerson(m.toId)!.name, wrong: m.wrong, ago: m.ago, level: m.level });
  const result = await makeConnector(job.row).stream({ prompt, model: job.model, effort: "low", maxTokens: 2000, signal: AbortSignal.timeout(WAIT_MS), options: aiOptions(job.kind) }, () => {});
  const cost = estimateCostUsd(result.model || job.model, result.usage);
  if (cost) app.addCost(cost);
  return result.problem ? null : readReturn(result.text, page);
}

const running = new Map<string, Promise<void>>();

export async function settleMeetings(app: AppDb, world: WorldDb, storyId: number, roll: () => number = Math.random): Promise<void> {
  const key = `${world.id} ${storyId}`;
  const now = running.get(key);
  if (now) return now;
  const run = settle(app, world, storyId, roll).catch(() => {
    // Nothing about getting ready may stop a reply.
  });
  running.set(key, run);
  await run.finally(() => running.delete(key));
}

async function settle(app: AppDb, world: WorldDb, storyId: number, roll: () => number): Promise<void> {
  if (!getBetween(app).on) return;
  const due = (): { sceneId: number; when: string; list: MetAgain[] } | null => {
    const story = world.getStory(storyId);
    const scene = world.currentScene(storyId);
    if (!story || !scene || story.player_id === null) return null;
    const ids = world.listCast(scene.id).flatMap((c) => (c.present && c.personId !== story.player_id ? [c.personId] : []));
    return { sceneId: scene.id, when: scene.storyTime, list: meetingAgain(world, { storyId, clock: scene.storyTime, playerId: story.player_id, ids }) };
  };
  const found = await Promise.all((due()?.list ?? []).map(async (m) => ({ m, way: await byWhoTheyAre(app, world, m).catch(() => null) })));
  if (found.length === 0) return;
  // The story may have moved while that was asked.
  const still = due();
  for (const { m, way } of found) {
    if (!still?.list.some((x) => x.personId === m.personId && x.after === m.after)) continue;
    const plots = canPlot(world, m.personId);
    // Someone who would plot and has another secret already is cold: that is how it looks from outside.
    const picked = way === null ? rollWay(tagsOf(world, m.personId).map((t) => t.name), plots, roll) : way === "plots" && !plots ? "cold" : way;
    recordReturn(world, { personId: m.personId, toId: m.toId, storyId, way: picked, wrong: m.wrong, when: still.when, scene: still.sceneId, after: m.after, grudges: m.grudges });
  }
}
