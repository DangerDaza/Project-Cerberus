// The server keeps the line being written, so that it follows you from one
// device to the next.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { KeptDraft, PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { draftOf, dropDraft, keepDraft } from "../../src/server/drafts.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: Hono;

beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

const HOST = { host: "localhost:42070" };

async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
  const res = await api.request(`http://localhost${path}`, {
    method,
    headers: { ...HOST, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}

const storyPath = (storyId: number): string => `/api/worlds/${t.world.id}/stories/${storyId}`;

describe("the line the server keeps", () => {
  it("is nothing, numbered 0, until something is kept", async () => {
    const storyId = await startStory(t);
    expect(draftOf(t.world, storyId)).toEqual({ text: "", note: "", rev: 0 });
    expect(t.play.getState(t.world, storyId).draft).toEqual({ text: "", note: "", rev: 0 });
  });

  it("counts up with every change, and not for the same words again", async () => {
    const storyId = await startStory(t);
    expect(keepDraft(t.world, storyId, { text: "I open", note: "" })).toEqual({ text: "I open", note: "", rev: 1 });
    expect(keepDraft(t.world, storyId, { text: "I open the door", note: "slowly" })).toEqual({ text: "I open the door", note: "slowly", rev: 2 });
    expect(keepDraft(t.world, storyId, { text: "I open the door", note: "slowly" }).rev).toBe(2);
    expect(draftOf(t.world, storyId)).toEqual({ text: "I open the door", note: "slowly", rev: 2 });
  });

  it("keeps counting after the line is emptied", async () => {
    const storyId = await startStory(t);
    keepDraft(t.world, storyId, { text: "I open", note: "" });
    expect(dropDraft(t.world, storyId)).toEqual({ text: "", note: "", rev: 2 });
    // Nothing kept, and asked to drop again: nothing changes.
    expect(dropDraft(t.world, storyId).rev).toBe(2);
    expect(keepDraft(t.world, storyId, { text: "I wait", note: "" }).rev).toBe(3);
  });

  it("is kept apart for each story", async () => {
    const first = await startStory(t);
    const second = await startStory(t);
    keepDraft(t.world, first, { text: "in the first", note: "" });
    expect(draftOf(t.world, second)).toEqual({ text: "", note: "", rev: 0 });
    expect(draftOf(t.world, first).text).toBe("in the first");
  });

  it("reads something unreadable as nothing kept", async () => {
    const storyId = await startStory(t);
    t.world.setMeta(`draft:${storyId}`, "{not json");
    expect(draftOf(t.world, storyId)).toEqual({ text: "", note: "", rev: 0 });
    t.world.setMeta(`draft:${storyId}`, JSON.stringify({ text: 4, note: null, rev: "x" }));
    expect(draftOf(t.world, storyId)).toEqual({ text: "", note: "", rev: 0 });
  });
});

describe("the line and the story", () => {
  it("comes with the story to every screen that fetches it", async () => {
    const storyId = await startStory(t);
    const put = await call<KeptDraft>("PUT", `${storyPath(storyId)}/draft`, { text: "I open the door", note: "slowly" });
    expect(put.status).toBe(200);
    expect(put.json).toEqual({ text: "I open the door", note: "slowly", rev: 1 });
    const story = await call<PlayState>("GET", storyPath(storyId));
    expect(story.json.draft).toEqual({ text: "I open the door", note: "slowly", rev: 1 });
  });

  it("is dropped when a line is sent, from whichever device", async () => {
    const storyId = await startStory(t);
    await call("PUT", `${storyPath(storyId)}/draft`, { text: "I open the door", note: "" });
    const sent = await call<PlayState>("POST", `${storyPath(storyId)}/send`, { text: "I open the door.", note: "" });
    expect(sent.status).toBe(200);
    expect(sent.json.draft).toEqual({ text: "", note: "", rev: 2 });
    await t.play.settled(t.world, storyId);
    expect(t.play.getState(t.world, storyId).draft).toEqual({ text: "", note: "", rev: 2 });
  });

  it("stays when a line could not be sent", async () => {
    const storyId = await startStory(t);
    await call("PUT", `${storyPath(storyId)}/draft`, { text: "", note: "" });
    keepDraft(t.world, storyId, { text: "I open the door", note: "" });
    // Nothing to send is refused, and what was being written is still kept.
    const refused = await call<{ error: string }>("POST", `${storyPath(storyId)}/send`, { text: "  ", note: "" });
    expect(refused.status).toBe(400);
    expect(draftOf(t.world, storyId).text).toBe("I open the door");
  });

  it("takes as much as a sent line takes, and no more", async () => {
    const storyId = await startStory(t);
    const most = await call<KeptDraft>("PUT", `${storyPath(storyId)}/draft`, { text: "x".repeat(20_000), note: "y".repeat(4000) });
    expect(most.status).toBe(200);
    expect(most.json.text).toHaveLength(20_000);
    const over = await call<{ error: string }>("PUT", `${storyPath(storyId)}/draft`, { text: "x".repeat(20_001), note: "" });
    expect(over.status).toBe(400);
    expect(draftOf(t.world, storyId).rev).toBe(1);
  });

  it("is refused for a story that is not there", async () => {
    const refused = await call<{ error: string }>("PUT", `${storyPath(999)}/draft`, { text: "I wait", note: "" });
    expect(refused.status).toBe(404);
    expect(refused.json.error).toBe("That story doesn't exist in this world.");
  });

  it("is left alone by Undo and by another version", async () => {
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "I ask about the dog.", note: "" });
    await t.play.settled(t.world, storyId);
    keepDraft(t.world, storyId, { text: "And then", note: "" });
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(draftOf(t.world, storyId).text).toBe("And then");
    t.play.undo(t.world, storyId);
    expect(draftOf(t.world, storyId).text).toBe("And then");
  });
});
