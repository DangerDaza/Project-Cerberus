// The prompt log, and what happens to a reply on its way into the story: an
// echo cut from its beginning, and a runaway stopped.

import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keepRequests } from "../../src/server/ai/connect.ts";
import { createApp } from "../../src/server/app.ts";
import { PromptLog } from "../../src/server/promptlog.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import type { LoggedRequest, LogView } from "../../src/shared/promptlog.ts";
import type { AppState, StreamEvent } from "../../src/shared/types.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let log: PromptLog;
let on = true;
beforeEach(() => {
  t = makeTestApp();
  on = true;
  log = new PromptLog(join(t.dir, "prompt-log"), () => on);
  keepRequests((as, req, name, came) => log.add(as, req, name, came));
});
afterEach(async () => {
  keepRequests(null);
  await log.settled();
  t.cleanup();
});

const model = (name: string): void => t.app.setNarrator({ ...t.app.getNarrator(), model: name });
async function say(storyId: number, text: string, note = ""): Promise<StreamEvent[]> {
  const heard: StreamEvent[] = [];
  const stop = t.play.subscribe(t.world, storyId, (e) => heard.push(e));
  t.play.send(t.world, storyId, { text, note });
  await t.play.settled(t.world, storyId);
  stop();
  return heard;
}
const lastReply = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
async function everything(): Promise<LoggedRequest[]> {
  const lines = await log.list();
  return Promise.all(lines.map(async (l) => (await log.get(l.id))!));
}

describe("a reply on its way into the story", () => {
  it("loses an opening that hands the player's words back, and the log keeps what was cut", async () => {
    t.connect({});
    const storyId = await startStory(t);
    model("stand-in-echoes");
    const heard = await say(storyId, "I want to paint the kitchen yellow.");
    const text = lastReply(storyId).text;
    expect(text).not.toContain("paint the kitchen yellow?");
    expect(text).toContain("I had not thought of that.");
    // Nobody saw it on the way either, and the pieces make up the reply that was saved.
    const shown = heard.filter((e) => e.type === "delta").map((e) => e.text).join("");
    expect(shown).toBe(text);
    const reply = (await everything()).find((r) => r.job === "reply")!;
    expect(reply.cut).toEqual(["I want to paint the kitchen yellow?"]);
    expect(reply.answer).toContain("I want to paint the kitchen yellow?");
    const view = await t.play.promptAsSent(t.world, storyId, lastReply(storyId).id, lastReply(storyId).variant!.id, log);
    expect(view.cut).toEqual(reply.cut);
  });

  it("cuts it in a world that had once switched that off: the cut has no switch any more", async () => {
    t.connect({});
    const storyId = await startStory(t);
    t.app.setSetting("job.narrator", { ...t.app.getNarrator(), model: "stand-in-echoes", cutEchoes: false });
    await say(storyId, "I want to paint the kitchen yellow.");
    expect(lastReply(storyId).text).not.toContain("paint the kitchen yellow?");
  });

  it("is stopped when it runs far past the length asked for, and ends on a whole sentence", async () => {
    t.connect({});
    const storyId = await startStory(t);
    model("stand-in-rambles");
    await say(storyId, "I wait.");
    const last = lastReply(storyId);
    expect(last.text.split(/\s+/).length).toBeLessThanOrEqual(662);
    expect(last.text.split(/\s+/).length).toBeGreaterThan(600);
    expect(last.text).toMatch(/\.$/);
    expect(last.variant).toMatchObject({ status: "done", failure: { kind: "cut_off" } });
  });

  it("is asked for as a range, also by settings saved before there was one", async () => {
    t.connect({});
    t.app.setSetting("job.narrator", { ...t.app.getNarrator(), minWords: undefined, maxWords: undefined, replyLength: "long" });
    expect(t.app.getNarrator()).toMatchObject({ minWords: 250, maxWords: 450 });
    await startStory(t);
    const reply = (await everything()).find((r) => r.job === "reply")!;
    expect(reply.messages.at(-1)!.parts.at(-1)!.text).toContain("Write 250 to 450 words, in about 6 paragraphs.");
  });
});

describe("the prompt log", () => {
  it("keeps the narrator's request and the note-taker's, as sent and as answered", async () => {
    t.connect({ apiKey: "sk-very-secret-key" });
    const storyId = await startStory(t);
    await say(storyId, "Sarah's car is blue.");
    const all = await everything();
    expect(new Set(all.map((r) => r.job))).toEqual(new Set(["reply", "notes", "tracker", "links", "world links"]));
    expect(all.every((r) => r.ok && r.answer.length === r.came && r.sent > 0)).toBe(true);
    const reply = all.find((r) => r.job === "reply")!;
    expect(reply.answer).toBe(lastReply(storyId).text);
    expect(JSON.stringify(reply.messages)).toContain("Sarah's car is blue.");
    expect(JSON.stringify(all)).not.toContain("sk-very-secret-key");
    expect(existsSync(join(t.dir, "prompt-log"))).toBe(true);
    // A second look at the same folder, as after a restart, finds the same.
    expect(await new PromptLog(join(t.dir, "prompt-log"), () => true).list()).toEqual(await log.list());
  });

  it("holds nothing sealed, and says nowhere that something is missing", async () => {
    t.connect({});
    const storyId = await startStory(t);
    giveCondition(
      t.world,
      { name: "Vengeful", rank: "drive", must: "CANARY-MUST", cant: "CANARY-CANT", endsWhen: "CANARY-ENDS", changes: "", cause: "CANARY-CAUSE", target: "CANARY-TARGET", how: "CANARY-HOW", strength: 2, seen: "sealed" },
      { personId: personId(t.world, "Sarah"), origin: "player", since: "" },
    );
    await say(storyId, "I say good evening.");
    const all = await everything();
    expect(all.length).toBeGreaterThan(4);
    expect(JSON.stringify(all)).not.toContain("CANARY");
    expect(all.find((r) => r.job === "reply")!.messages.at(-1)!.parts.map((p) => p.label)).not.toContain("Tags and conditions");
    // The keeper read for it in silence: no line says that it ran.
    expect(all.filter((r) => r.job === "notes")).toHaveLength(2);
  });

  it("leaves a story out whole that nobody may read yet", async () => {
    t.connect({});
    const storyId = await startStory(t);
    await log.forget();
    t.world.db.run(["Story"], "MATCH (n:Story {id: $storyId}) SET n.sealed = 1", { storyId });
    await say(storyId, "I say good evening.");
    expect(await log.list()).toEqual([]);
  });

  it("logs a failure with what had come, keeps only the newest, and nothing when it is off", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cerberus-log-"));
    const small = new PromptLog(dir, () => on, 2);
    keepRequests((as, req, name, came) => small.add(as, req, name, came));
    t.connect({});
    const storyId = await startStory(t);
    model("stand-in-fails");
    await say(storyId, "Hello.");
    const lines = await small.list();
    expect(lines).toHaveLength(2);
    expect(readdirSync(dir)).toHaveLength(2);
    expect(lines[0]).toMatchObject({ job: "reply", ok: false });
    expect((await small.get(lines[0]!.id))!.problem).not.toBe("");
    on = false;
    await say(storyId, "Hello again.");
    expect(await small.list()).toEqual(lines);
    expect(await small.get("../settings")).toBeNull();
    rmSync(dir, { recursive: true, force: true });
  });

  it("is read, switched off and emptied by its addresses, and goes with a world deleted for good", async () => {
    t.connect({});
    const storyId = await startStory(t);
    const hono = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", promptLog: log });
    const ask = async <T,>(path: string, method = "GET", data?: unknown): Promise<T> =>
      (await (await hono.request(path, { method, headers: { host: "localhost", "content-type": "application/json" }, ...(data ? { body: JSON.stringify(data) } : {}) })).json()) as T;
    const view = await ask<LogView>("/api/prompt-log");
    expect(view.on).toBe(true);
    expect(view.lines.find((l) => l.job === "reply")).toMatchObject({ storyTitle: "A quiet night", storyId });
    expect((await ask<LoggedRequest>(`/api/prompt-log/${view.lines[0]!.id}`)).words).toBe(true);
    expect((await ask<LogView>("/api/prompt-log", "PUT", { on: false })).on).toBe(false);
    const state = await ask<AppState>("/api/narrator", "PUT", { ...t.app.getNarrator(), minWords: 500, maxWords: 150 });
    expect(state.narrator).toMatchObject({ minWords: 150, maxWords: 500 });
    // A deleted story is not on the list, and comes back with it.
    await ask(`/api/worlds/${t.world.id}/stories/${storyId}`, "DELETE");
    expect((await ask<LogView>("/api/prompt-log")).lines.filter((l) => l.storyId !== null)).toEqual([]);
    await ask(`/api/worlds/${t.world.id}/stories/${storyId}/restore`, "POST");
    expect((await ask<LogView>("/api/prompt-log")).lines.length).toBe(view.lines.length);
    await log.forget("another-world");
    expect((await log.list()).length).toBe(view.lines.length);
    expect((await ask<LogView>("/api/prompt-log", "DELETE")).lines).toEqual([]);
    expect(readdirSync(join(t.dir, "prompt-log"))).toEqual([]);
  });
});
