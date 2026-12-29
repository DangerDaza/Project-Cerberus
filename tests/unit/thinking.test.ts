// Thinking: telling it from a reply, asking a Claude model for it only where
// that is allowed, and keeping it with the reply it was done for.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { AnthropicConnector, claudeFields } from "../../src/server/ai/anthropic.ts";
import { useAiOptions, useThinking } from "../../src/server/ai/inforce.ts";
import { OpenAiConnector } from "../../src/server/ai/openai.ts";
import { STANDIN_THOUGHT, standinHeard } from "../../src/server/ai/standin.ts";
import type { AiEvent, AiRequest } from "../../src/server/ai/types.ts";
import { createApp } from "../../src/server/app.ts";
import { NO_AI_OPTIONS, claudeEffort, claudeThinks, type AiOptions } from "../../src/shared/aioptions.ts";
import { THINKING_DEFAULTS, ThoughtSplitter, cleanThinking } from "../../src/shared/thinking.ts";
import type { AppState } from "../../src/shared/types.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";
import { fakeAnthropic, fakeOpenAi, type FakeServer } from "../helpers/fake-ai.ts";

const PRIVATE = "The lamp was never lit, so nobody can put it out.";

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
  useAiOptions({});
  useThinking(THINKING_DEFAULTS);
});

function request(over: Partial<AiRequest> = {}): AiRequest {
  return {
    prompt: { system: [{ label: "Rules", text: "Be brief.", cache: true }], messages: [{ role: "user", parts: [{ label: "Now", text: "Go on." }] }] },
    model: "local-model",
    effort: "medium",
    maxTokens: null,
    signal: new AbortController().signal,
    ...over,
  };
}

const set = (over: Partial<AiOptions>): AiOptions => ({ ...NO_AI_OPTIONS, ...over });

/** The same text cut into pieces of every size up to its own length. */
function everyCut(text: string, start = "<think>", end = "</think>"): { text: string; thinking: string }[] {
  return Array.from({ length: text.length }, (_, i) => {
    const splitter = new ThoughtSplitter(start, end);
    const got = { text: "", thinking: "" };
    const take = (p: { text: string; thinking: string }): void => {
      got.text += p.text;
      got.thinking += p.thinking;
    };
    for (let at = 0; at < text.length; at += i + 1) take(splitter.push(text.slice(at, at + i + 1)));
    take(splitter.finish());
    return got;
  });
}

describe("telling thinking from a reply", () => {
  it("takes it out however the text is cut into pieces", () => {
    for (const got of everyCut("\n<think>It is < dark.</think>\n\nRain. <b>")) expect(got).toEqual({ text: "Rain. <b>", thinking: "It is < dark." });
    for (const got of everyCut("[[hm]]Rain.", "[[", "]]")) expect(got).toEqual({ text: "Rain.", thinking: "hm" });
  });

  it("leaves a reply without any as it is, and marks further on in it", () => {
    for (const text of ["  Rain.", "<thin ice>", "<th", "Rain. <think>no</think> More."]) {
      for (const got of everyCut(text)) expect(got).toEqual({ text, thinking: "" });
    }
  });

  it("counts thinking that was cut short as thinking, never as the reply", () => {
    for (const got of everyCut("<think>It is dark. </thi")) expect(got).toEqual({ text: "", thinking: "It is dark. </thi" });
  });

  it("reads whatever was stored, and gives an empty mark its usual one", () => {
    expect(cleanThinking(null)).toEqual(THINKING_DEFAULTS);
    expect(cleanThinking({ show: "yes", open: true, start: "  ", end: "x".repeat(200) })).toEqual({ ...THINKING_DEFAULTS, open: true });
    expect(cleanThinking({ start: " [ ", end: "]" })).toMatchObject({ start: "[", end: "]" });
  });
});

describe("asking a Claude model for its thinking", () => {
  const thinking = (model: string, over: Partial<AiRequest> = {}): unknown => claudeFields({ ...request({ model }), ...over }).fields.thinking;

  it("sends nothing until something is set", () => {
    for (const m of ["claude-opus-5-6", "claude-opus-4-8", "claude-haiku-4-5"]) expect(thinking(m)).toBeUndefined();
  });

  it("asks for a summary only of a model that thinks when left alone", () => {
    expect(thinking("claude-opus-5-6", { showThinking: true })).toEqual({ type: "adaptive", display: "summarized" });
    expect(thinking("claude-fable-5-2", { showThinking: true })).toEqual({ type: "adaptive", display: "summarized" });
    // These would start thinking for being asked, which is a choice of its own.
    expect(thinking("claude-opus-4-8", { showThinking: true })).toBeUndefined();
    expect(thinking("claude-opus-4-8", { showThinking: true, options: set({ thinking: "adaptive" }) })).toEqual({ type: "adaptive", display: "summarized" });
    expect(thinking("claude-opus-4-8", { options: set({ thinking: "adaptive" }) })).toEqual({ type: "adaptive" });
  });

  it("never asks for a summary together with no thinking, and asks for none only where a model allows it", () => {
    expect(thinking("claude-sonnet-5", { showThinking: true, options: set({ thinking: "off" }) })).toEqual({ type: "disabled" });
    expect(thinking("claude-opus-5-6", { options: set({ thinking: "off" }) })).toBeUndefined();
  });

  it("gives an older model a number of tokens, below what the answer may run to", () => {
    const old = (over: Partial<AiRequest>, o: Partial<AiOptions> = {}): unknown => thinking("claude-haiku-4-5", { ...over, options: set({ thinking: "adaptive", ...o }) });
    expect(old({ effort: "low" })).toEqual({ type: "enabled", budget_tokens: 2048 });
    expect(old({ effort: "max" }, { maxTokens: 6000 })).toEqual({ type: "enabled", budget_tokens: 3000 });
    expect(old({ maxTokens: 1000 })).toBeUndefined();
  });

  it("sends no sampling numbers while an older model thinks", () => {
    expect(claudeFields({ ...request({ model: "claude-opus-4-6" }), options: set({ temperature: 0.7 }) }).fields).toEqual({ temperature: 0.7 });
    expect(claudeFields({ ...request({ model: "claude-opus-4-6" }), options: set({ temperature: 0.7, thinking: "adaptive" }) }).fields).toEqual({ thinking: { type: "adaptive" } });
  });

  it("knows which think when left alone, and which efforts an older one takes", () => {
    expect(claudeThinks("claude-opus-5-6")?.unasked).toBe(true);
    expect(claudeThinks("claude-opus-4-8")?.unasked).toBe(false);
    expect(claudeEffort("claude-opus-5-6", "max")).toBe("max");
    expect(claudeEffort("claude-opus-4-6", "xhigh")).toBe("high");
    // It takes none at all, so none is sent.
    expect(claudeEffort("claude-haiku-4-5", "high")).toBeNull();
  });

  it("hands the summary back apart from the reply", async () => {
    server = await fakeAnthropic({ thinking: PRIVATE, text: ["Rain."] });
    const claude = new AnthropicConnector({ name: "Claude", baseUrl: server.url, apiKey: "k", refusalFallback: false, maxRetries: 0 });
    const events: AiEvent[] = [];
    const got = await claude.stream(request({ model: "claude-opus-5-6", showThinking: true }), (e) => events.push(e));
    expect(got).toMatchObject({ text: "Rain.", thinking: PRIVATE });
    expect(events.filter((e) => e.type === "thinking").map((e) => e.text).join("")).toBe(PRIVATE);
    expect(server.requests[0]!.body.thinking).toEqual({ type: "adaptive", display: "summarized" });
  });
});

describe("another AI's thinking", () => {
  const ask = async (text: string[], onEvent: (e: AiEvent) => void = () => {}) => {
    server = await fakeOpenAi({ text });
    return new OpenAiConnector({ name: "Local", baseUrl: `${server.url}/v1`, apiKey: "" }).stream(request(), onEvent);
  };

  it("is kept out of a reply it was written into", async () => {
    const events: AiEvent[] = [];
    const got = await ask(["<thi", "nk>" + PRIVATE.slice(0, 9), PRIVATE.slice(9) + "</think>", "\n\nRain."], (e) => events.push(e));
    expect(got).toMatchObject({ text: "Rain.", thinking: PRIVATE });
    expect(events.filter((e) => e.type === "text").map((e) => e.text).join("")).toBe("Rain.");
  });

  it("goes by the marks that were set", async () => {
    useThinking({ ...THINKING_DEFAULTS, start: "[hm]", end: "[/hm]" });
    expect(await ask(["[hm]" + PRIVATE + "[/hm]Rain."])).toMatchObject({ text: "Rain.", thinking: PRIVATE });
  });
});

describe("the narrator's thinking in the app", () => {
  let t: TestApp;
  let api: Hono;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  afterEach(() => t.cleanup());

  const put = async (body: unknown): Promise<AppState> => {
    const res = await api.request("/api/thinking", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    expect(res.status).toBe(200);
    return (await res.json()) as AppState;
  };
  const newest = (storyId: number): { id: number; variant: number } => {
    const m = t.world.db.get<{ id: number }>("SELECT id FROM messages WHERE story_id = ? AND role = 'narrator' ORDER BY id DESC LIMIT 1", storyId)!;
    return { id: m.id, variant: t.world.db.get<{ id: number }>("SELECT id FROM variants WHERE message_id = ? ORDER BY id DESC LIMIT 1", m.id)!.id };
  };
  const read = async (storyId: number, m: { id: number; variant: number }): Promise<string> => {
    const res = await api.request(`/api/worlds/${t.world.id}/stories/${storyId}/messages/${m.id}/versions/${m.variant}/thinking`);
    expect(res.status).toBe(200);
    return ((await res.json()) as { text: string }).text;
  };

  it("changes only what is sent, the narrator's effort included", async () => {
    expect((await put({})).thinking).toMatchObject({ show: false, open: false, start: "<think>", end: "</think>", kind: "standin" });
    const next = await put({ show: true, effort: "high", ask: "adaptive", sendEffort: true });
    expect(next.thinking).toMatchObject({ show: true, open: false, effort: "high", ask: "adaptive", sendEffort: true });
    expect(next.narrator.effort).toBe("high");
    expect((await put({ start: "[" })).thinking).toMatchObject({ show: true, start: "[", end: "</think>", effort: "high" });
    expect((await put({ start: "" })).thinking.start).toBe("<think>");
    expect((await put({ ask: "", sendEffort: false })).thinking).toMatchObject({ ask: "", sendEffort: false });
    expect(t.app.getAiOptions().narrator).toBeUndefined();
  });

  it("keeps nothing until it is switched on, then keeps it with each version of a reply", async () => {
    const storyId = await startStory(t);
    expect(await read(storyId, newest(storyId))).toBe("");
    await put({ show: true });
    t.play.send(t.world, storyId, { text: "I listen.", note: "" });
    await t.play.settled(t.world, storyId);
    const first = newest(storyId);
    expect(await read(storyId, first)).toBe(STANDIN_THOUGHT);
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    const second = newest(storyId);
    expect(second.id).toBe(first.id);
    expect(second.variant).not.toBe(first.variant);
    expect(await read(storyId, second)).toBe(STANDIN_THOUGHT);
    // It goes no further than the screen.
    t.play.send(t.world, storyId, { text: "I wait.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(standinHeard.length).toBeGreaterThan(0);
    expect(standinHeard.some((h) => h.all.includes(STANDIN_THOUGHT))).toBe(false);
  });

  it("goes with a turn that is taken back", async () => {
    const storyId = await startStory(t);
    await put({ show: true });
    t.play.send(t.world, storyId, { text: "I listen.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(t.world.rules.open.list("thought", { storyId })).toHaveLength(1);
    t.play.undo(t.world, storyId);
    expect(t.world.rules.open.list("thought", { storyId })).toHaveLength(0);
  });

  it("is not kept for a sealed story", async () => {
    const storyId = await startStory(t);
    await put({ show: true });
    t.world.db.run("UPDATE stories SET sealed = 1 WHERE id = ?", storyId);
    t.play.send(t.world, storyId, { text: "I listen.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(t.world.rules.open.list("thought", { storyId })).toHaveLength(0);
  });

  it("is not read out for a reply of another story", async () => {
    const storyId = await startStory(t);
    const m = newest(storyId);
    const res = await api.request(`/api/worlds/${t.world.id}/stories/${storyId + 50}/messages/${m.id}/versions/${m.variant}/thinking`);
    expect(res.status).toBe(404);
  });
});
