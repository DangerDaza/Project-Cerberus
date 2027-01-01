// Two of the three things an AI is asked in a fight: what those beside the player
// call back, and how it went once it is over. The third, what the player tells
// the narrator, is in tell.ts. What is asked, and how the answer is
// read, is in fightwords.ts.
//
// Both use the narrator's own AI, thinking as little as it can: talk in a
// fight has to come back while the fight is still warm. Neither is told
// anything the player has not been shown.

import { logAs } from "../promptlog.ts";
import { TALK_MOST, type FightTalk } from "../../shared/rulebook-fight.ts";
import { takesHold } from "./proof.ts";
import type { Prompt } from "../ai/types.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { conditionLines, countsAt, listConditions } from "../rules/conditions.ts";
import { useOf } from "../used.ts";
import { fightNow, fightSoFar, outcomeOf, writeEnd, writeTalk } from "./fight.ts";
import type { storyReader } from "./filling.ts";
import { requireFull, standingView } from "./full.ts";
import { buildFoughtPrompt, buildTalkPrompt, plainFought, readFought, readTalk, type FoughtAsk } from "./fightwords.ts";

/** How long each may take before the fight goes on without it. */
const TALK_MS = 40_000;
const TOLD_MS = 60_000;
const LATELY = 10;

/** How someone stands without the rule book's own word for it: "badly hurt", not "Bloodied: badly hurt". */
export const inPlainWords = (words: string): string => words.replace(/^(?:Bloodied|down): /, "");

/** One request to the narrator's AI, or to another one that is said. Null when there is no AI, or it gave nothing. */
export async function ask(app: AppDb, world: WorldDb, storyId: number, prompt: Prompt, maxTokens: number, ms: number, by?: ReturnType<typeof storyReader>): Promise<string | null> {
  const narrator = app.getNarrator();
  const row = by?.row ?? (narrator.connectionId === null ? undefined : app.getConnection(narrator.connectionId));
  if (!row) return null;
  const model = by?.model ?? resolveModel(row, narrator.model);
  const effort = by?.effort ?? narrator.effort;
  const used = useOf({ world, storyId, as: "fights" });
  try {
    const result = await makeConnector(row).stream(
      { prompt, model, effort: effort === "default" ? "default" : "low", maxTokens, signal: AbortSignal.timeout(ms), options: aiOptions(by ? "noteTaker" : "narrator"), ...logAs(world, storyId, "fights") },
      () => {},
    );
    const cost = estimateCostUsd(result.model || model, result.usage);
    if (cost) app.addCost(cost);
    const text = result.problem === "refusal" ? "" : result.text.trim();
    used(text !== "", result.model || model, result.usage);
    return text || null;
  } catch {
    used(false, model, null);
    return null;
  }
}

/** One thing at a time in each story's fight: two answers would each be written from a fight the other has moved. */
const busy = new Set<string>();

export async function alone<T>(world: WorldDb, storyId: number, work: () => Promise<T>): Promise<T> {
  const key = `${world.id}/${storyId}`;
  if (busy.has(key)) throw new UserError("One moment: the last thing said in this fight is still being answered.", 409);
  busy.add(key);
  try {
    return await work();
  } finally {
    busy.delete(key);
  }
}

export const newestLine = (world: WorldDb, storyId: number): number => world.listMessages(storyId).at(-1)?.id ?? 0;

export function fightOn(world: WorldDb, storyId: number, writing: boolean) {
  requireFull(world);
  if (writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const story = world.getStory(storyId);
  const state = fightNow(world, storyId);
  if (!story || !state) throw new UserError("No fight is on in this story.", 409);
  return { story, state, own: world.getPerson(story.player_id)?.name ?? "The player" };
}

/** The player calls out to those beside them, and one or two of them answer. Nothing is kept when nobody does. */
export async function talkInFight(app: AppDb, world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): Promise<void> {
  const { story, state, own } = fightOn(world, storyId, opts.writing);
  const said = (raw && typeof raw === "object" ? (raw as { text?: unknown }).text : undefined) ?? "";
  const line = typeof said === "string" ? said.replace(/\s+/g, " ").trim().replace(/"/g, "'") : "";
  if (!line) throw new UserError("Say something first.");
  if (line.length > TALK_MOST) throw new UserError(`There is only time for a short line in a fight: ${TALK_MOST} letters at most.`);
  const standing = standingView(world, storyId);
  const words = (id: number): string => inPlainWords(standing.find((s) => s.personId === id)?.words ?? "no longer here");
  const up = (id: number): boolean => standing.find((s) => s.personId === id)?.standing.state === "up";
  const beside = state.fighters
    .filter((f) => f.side === "with" && !f.own && f.of === undefined && up(f.personId))
    .map((f) => ({ f, p: world.getPerson(f.personId) }))
    .map(({ f, p }) => ({ personId: f.personId, name: f.name, who: p?.summary ?? "", voice: p?.voice ?? "", samples: p?.sampleLines ?? "", refuses: p?.refuses ?? "", words: words(f.personId) }));
  if (beside.length === 0) throw new UserError("Nobody beside you can answer.", 409);
  const against = state.fighters.filter((f) => f.side === "against" && up(f.personId)).map((f) => ({ personId: f.personId, name: f.name, words: words(f.personId) }));
  const time = world.currentScene(storyId)?.storyTime ?? "";
  const holds = takesHold(world, storyId);
  const inForce = listConditions(world.rules.open).filter((c) => beside.some((b) => b.personId === c.personId) && countsAt(c, storyId, time) && holds(c));
  const lines = fightSoFar(world, storyId);
  const begun = lines[0]?.roll.fight;

  await alone(world, storyId, async () => {
    const mark = newestLine(world, storyId);
    const query = {
      name: own,
      line,
      why: begun?.type === "start" ? (begun.why ?? "") : "",
      beside,
      against,
      conditions: conditionLines(beside.map((b) => ({ id: b.personId, name: b.name })), inForce, story.player_id).shown,
      lately: lines.slice(-LATELY).map((l) => l.text),
    };
    const answer = await ask(app, world, storyId, buildTalkPrompt(query), 1200, TALK_MS);
    const answers = answer === null ? [] : readTalk(answer, query);
    if (answers.length === 0) throw new UserError("Nobody answered over the noise. Say it again, or fight on.", 502);
    if (newestLine(world, storyId) !== mark || !fightNow(world, storyId)) throw new UserError("The fight moved on before they could answer.", 409);
    const talk: FightTalk = { who: own, you: line, answers };
    writeTalk(world, storyId, talk);
  });
}

const WORDS_MOST = 300;

/** The fight is over: one short telling of it goes into the story and stands for all its lines. When no AI writes one, the app does. */
export async function finishFight(app: AppDb, world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): Promise<void> {
  const { state, own } = fightOn(world, storyId, opts.writing);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const outcome = outcomeOf(r.outcome);
  if (!outcome) throw new UserError("Say how the fight came out.");
  const words = typeof r.words === "string" ? r.words.replace(/\s+/g, " ").trim().slice(0, WORDS_MOST) : "";
  const standing = standingView(world, storyId);
  const lines = fightSoFar(world, storyId);
  const begun = lines[0]?.roll.fight;
  const query: FoughtAsk = {
    name: own,
    outcome,
    words,
    why: begun?.type === "start" ? (begun.why ?? "") : "",
    rounds: state.round,
    people: state.fighters.map((f) => ({ name: f.name, side: f.side, own: f.own, words: inPlainWords(standing.find((s) => s.personId === f.personId)?.words ?? "no longer here") })),
    lines: lines.map((l) => l.text),
    before: (world.listMessages(storyId).filter((m) => m.role === "narrator").at(-1)?.text ?? "").slice(-1200),
  };
  await alone(world, storyId, async () => {
    const mark = newestLine(world, storyId);
    const answer = await ask(app, world, storyId, buildFoughtPrompt(query), 2000, TOLD_MS);
    if (newestLine(world, storyId) !== mark || !fightNow(world, storyId)) throw new UserError("The fight moved on while it was being told. End it again when it is over.", 409);
    writeEnd(world, storyId, outcome, (answer === null ? "" : readFought(answer)) || plainFought(query));
  });
}
