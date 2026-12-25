import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import {
  AnthropicConnector,
  claudeFields,
} from "../../src/server/ai/anthropic.ts";
import { aiOptions, useAiOptions } from "../../src/server/ai/inforce.ts";
import { OpenAiConnector, optionFields } from "../../src/server/ai/openai.ts";
import type { AiRequest } from "../../src/server/ai/types.ts";
import { createApp } from "../../src/server/app.ts";
import {
  AI_JOBS,
  NO_AI_OPTIONS,
  claudeTakes,
  cleanAiOptions,
  hasAiOptions,
  offeredOnly,
  openAiTakes,
  readExtra,
  type AiOptions,
} from "../../src/shared/aioptions.ts";
import type { AiSwitches } from "../../src/shared/types.ts";
import {
  fakeAnthropic,
  fakeOpenAi,
  type FakeServer,
} from "../helpers/fake-ai.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

// The switches of the AI services themselves: which are offered for which
// model, what is sent, and that nothing is sent until it is set.

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
  useAiOptions({});
});

const set = (over: Partial<AiOptions>): AiOptions => ({
  ...NO_AI_OPTIONS,
  ...over,
});

function request(over: Partial<AiRequest> = {}): AiRequest {
  return {
    prompt: {
      system: [{ label: "Rules", text: "Be brief.", cache: true }],
      messages: [{ role: "user", parts: [{ label: "Now", text: "Go on." }] }],
    },
    model: "local-model",
    effort: "medium",
    maxTokens: null,
    signal: new AbortController().signal,
    ...over,
  };
}

describe("which switches a Claude model is offered", () => {
  it("no longer offers the sampling numbers on the newer models, and says why", () => {
    for (const model of [
      "claude-opus-5-6",
      "claude-fable-5-2",
      "claude-mythos-5-2",
      "claude-sonnet-5-6",
      "claude-sonnet-5",
      "claude-haiku-5-5",
      "claude-opus-4-8",
      "claude-opus-4-7",
      "anthropic.claude-opus-5-5",
    ]) {
      const t = claudeTakes(model, "medium");
      expect(t.temperature.ok, model).toBe(false);
      expect(t.topP.ok, model).toBe(false);
      expect(t.topK.ok, model).toBe(false);
      expect(t.temperature.note).toMatch(/removed/);
    }
  });

  it("still offers them on the older ones", () => {
    for (const model of [
      "claude-opus-4-6",
      "claude-sonnet-4-6",
      "claude-haiku-4-5",
      "claude-opus-4-5",
    ]) {
      expect(claudeTakes(model, "medium").temperature.ok, model).toBe(true);
    }
  });

  it("offers asking for no thinking only where the model takes it", () => {
    const refused = (model: string, effort: AiRequest["effort"] = "medium") =>
      claudeTakes(model, effort).thinking.note.startsWith(
        "Asking for none is not offered",
      );
    for (const model of [
      "claude-opus-5-6",
      "claude-opus-5-5",
      "claude-sonnet-5-6",
      "claude-sonnet-5-5",
      "claude-fable-5-2",
      "claude-fable-5",
    ])
      expect(refused(model), model).toBe(true);
    for (const model of [
      "claude-opus-5",
      "claude-opus-4-8",
      "claude-sonnet-5",
      "claude-haiku-5-5",
      "claude-opus-4-6",
    ])
      expect(refused(model), model).toBe(false);
    // Opus 5 and Haiku 5.5 take it only up to high effort.
    expect(refused("claude-opus-5", "xhigh")).toBe(true);
    expect(refused("claude-haiku-5-5", "max")).toBe(true);
    expect(refused("claude-opus-4-8", "max")).toBe(false);
  });

  it("offers fast mode on the two models that have it, and marks it as costing more", () => {
    expect(claudeTakes("claude-opus-5-5", "medium").speed).toMatchObject({
      ok: true,
      dearer: true,
    });
    expect(claudeTakes("claude-fable-5-2", "medium").speed.ok).toBe(true);
    expect(claudeTakes("claude-opus-5-6", "medium").speed.ok).toBe(false);
    expect(claudeTakes("claude-opus-5", "medium").speed.ok).toBe(false);
  });

  it("offers everything of Claude's for a model it doesn't know, with a caution", () => {
    const t = claudeTakes("my-proxy-model", "medium");
    expect(t.temperature).toMatchObject({ ok: true });
    expect(t.temperature.note).toMatch(/doesn't know this model/);
    expect(t.speed.ok).toBe(true);
    expect(t.minP.ok).toBe(false);
  });

  it("gives every switch an answer, for both kinds of service", () => {
    for (const takes of [
      claudeTakes("claude-opus-5-6", "medium"),
      openAiTakes(),
    ]) {
      for (const key of Object.keys(NO_AI_OPTIONS)) {
        const offered = takes[key as keyof AiOptions];
        expect(typeof offered.ok, key).toBe("boolean");
        if (!offered.ok) expect(offered.note.length, key).toBeGreaterThan(0);
      }
    }
  });
});

describe("the settings as they are kept", () => {
  it("leave out anything out of range or malformed", () => {
    const o = cleanAiOptions({
      temperature: 9,
      topP: 0.9,
      topK: 40.4,
      maxTokens: "many",
      stop: ["END", 5, "", "x".repeat(200)],
      thinking: "sometimes",
      speed: "fast",
      cacheTtl: "1h",
      sendEffort: "yes",
      extra: "{not json",
    });
    expect(o).toEqual(
      set({
        topP: 0.9,
        topK: 40,
        stop: ["END"],
        speed: "fast",
        cacheTtl: "1h",
      }),
    );
    expect(hasAiOptions(cleanAiOptions({}))).toBe(false);
    expect(hasAiOptions(cleanAiOptions(null))).toBe(false);
  });

  it("take further fields only as one JSON object that leaves the app's own fields alone", () => {
    expect(readExtra("").problem).toBe("");
    expect(readExtra('{"mirostat": 2}')).toEqual({
      fields: { mirostat: 2 },
      problem: "",
    });
    expect(readExtra("[1]").problem).toMatch(/one JSON object/);
    expect(readExtra("mirostat=2").problem).toMatch(/not JSON/);
    expect(readExtra('{"model": "other", "stream": false}').problem).toMatch(
      /"model", "stream"/,
    );
  });

  it("drop what a service or model does not take before anything is sent", () => {
    const all = set({
      temperature: 0.7,
      minP: 0.05,
      thinking: "off",
      speed: "fast",
      sendEffort: true,
      stop: ["END"],
    });
    expect(offeredOnly(all, claudeTakes("claude-opus-5-6", "medium"))).toEqual(
      set({ stop: ["END"] }),
    );
    expect(offeredOnly(all, claudeTakes("claude-opus-4-6", "medium"))).toEqual(
      set({ temperature: 0.7, thinking: "off", stop: ["END"] }),
    );
    expect(offeredOnly(all, openAiTakes())).toEqual(
      set({ temperature: 0.7, minP: 0.05, sendEffort: true, stop: ["END"] }),
    );
  });
});

describe("what a connector sends", () => {
  const everything = set({
    maxTokens: 900,
    temperature: 0.7,
    topP: 0.9,
    topK: 40,
    minP: 0.05,
    repeatPenalty: 1.1,
    frequencyPenalty: 0.2,
    presencePenalty: 0.1,
    seed: 7,
    stop: ["END"],
    thinking: "off",
    speed: "fast",
    cacheTtl: "1h",
    sendEffort: true,
    extra: '{"mirostat": 2}',
  });

  it("is nothing new when nothing is set", async () => {
    server = await fakeOpenAi({ text: ["ok"] });
    await new OpenAiConnector({
      name: "Local",
      baseUrl: server.url,
      apiKey: "",
    }).stream(request(), () => {});
    expect(Object.keys(server.requests[0]!.body).sort()).toEqual([
      "messages",
      "model",
      "stream",
      "stream_options",
    ]);
    expect(optionFields(undefined, "medium")).toEqual({});
    expect(
      claudeFields({ model: "claude-opus-5-6", effort: "medium" }),
    ).toEqual({ fields: {}, maxTokens: null, hour: false });
  });

  it("to another AI: every number under the service's own name, the effort when asked, and further fields last", async () => {
    server = await fakeOpenAi({ text: ["ok"] });
    await new OpenAiConnector({
      name: "Local",
      baseUrl: server.url,
      apiKey: "",
    }).stream(request({ options: everything, maxTokens: 2000 }), () => {});
    expect(server.requests[0]!.body).toMatchObject({
      max_tokens: 900,
      temperature: 0.7,
      top_p: 0.9,
      top_k: 40,
      min_p: 0.05,
      repeat_penalty: 1.1,
      frequency_penalty: 0.2,
      presence_penalty: 0.1,
      seed: 7,
      stop: ["END"],
      reasoning_effort: "medium",
      mirostat: 2,
    });
    for (const claudes of ["thinking", "speed", "cache_control"])
      expect(server.requests[0]!.body[claudes]).toBeUndefined();
  });

  it("to another AI: a world's preset wins over the job's own number", async () => {
    server = await fakeOpenAi({ text: ["ok"] });
    await new OpenAiConnector({
      name: "Local",
      baseUrl: server.url,
      apiKey: "",
    }).stream(
      request({
        options: set({ temperature: 0.7, topP: 0.9 }),
        sampling: {
          temperature: 1.1,
          topP: null,
          topK: null,
          minP: null,
          repeatPenalty: null,
        },
      }),
      () => {},
    );
    expect(server.requests[0]!.body).toMatchObject({
      temperature: 1.1,
      top_p: 0.9,
    });
  });

  it("to a newer Claude: only what the model takes, so a request is not refused for a dropped setting", async () => {
    server = await fakeAnthropic({ text: ["ok"] });
    await new AnthropicConnector({
      name: "Proxy",
      baseUrl: `${server.url}/v1`,
      apiKey: "",
      refusalFallback: false,
      maxRetries: 0,
    }).stream(
      request({ model: "claude-opus-5-6", options: everything }),
      () => {},
    );
    const body = server.requests[0]!.body;
    expect(body).toMatchObject({
      max_tokens: 900,
      stop_sequences: ["END"],
      mirostat: 2,
      output_config: { effort: "medium" },
    });
    for (const gone of [
      "temperature",
      "top_p",
      "top_k",
      "thinking",
      "speed",
      "min_p",
      "seed",
      "reasoning_effort",
    ])
      expect(body[gone], gone).toBeUndefined();
    expect(
      (body.system as { cache_control?: unknown }[])[0]!.cache_control,
    ).toEqual({ type: "ephemeral", ttl: "1h" });
  });

  it("to an older Claude: the sampling numbers and no thinking, as set", async () => {
    server = await fakeAnthropic({ text: ["ok"] });
    await new AnthropicConnector({
      name: "Proxy",
      baseUrl: `${server.url}/v1`,
      apiKey: "",
      refusalFallback: false,
      maxRetries: 0,
    }).stream(
      request({ model: "claude-opus-4-6", options: everything }),
      () => {},
    );
    expect(server.requests[0]!.body).toMatchObject({
      temperature: 0.7,
      top_p: 0.9,
      top_k: 40,
      thinking: { type: "disabled" },
    });
    expect(server.requests[0]!.body.speed).toBeUndefined();
  });

  it("to Claude Opus 5.5: fast mode when asked", () => {
    expect(
      claudeFields({
        model: "claude-opus-5-5",
        effort: "medium",
        options: set({ speed: "fast" }),
      }).fields,
    ).toEqual({ speed: "fast" });
  });

  it("keeps the five-minute cache unless the hour is asked for", async () => {
    server = await fakeAnthropic({ text: ["ok"] });
    await new AnthropicConnector({
      name: "Proxy",
      baseUrl: `${server.url}/v1`,
      apiKey: "",
      refusalFallback: false,
      maxRetries: 0,
    }).stream(
      request({ model: "claude-opus-5-6", options: set({ maxTokens: 900 }) }),
      () => {},
    );
    expect(
      (server.requests[0]!.body.system as { cache_control?: unknown }[])[0]!
        .cache_control,
    ).toEqual({ type: "ephemeral" });
  });
});

describe("in Settings", () => {
  let t: TestApp;
  let api: Hono;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({
      app: t.app,
      worlds: t.worlds,
      play: t.play,
      version: "test",
    });
  });
  afterEach(() => t.cleanup());

  type Answer = { jobs: AiSwitches[]; error?: string };
  async function call(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; json: Answer }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: {
        host: "localhost:42070",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as Answer };
  }
  const of = (a: Answer, id: string): AiSwitches =>
    a.jobs.find((j) => j.id === id)!;

  it("lists every job with nothing set, its connection and model, and what is offered", async () => {
    const got = await call("GET", "/api/ai-switches");
    expect(got.status).toBe(200);
    expect(got.json.jobs.map((j) => j.id)).toEqual(AI_JOBS.map((j) => j.id));
    expect(got.json.jobs.every((j) => !j.changed)).toBe(true);
    const narrator = of(got.json, "narrator");
    expect(narrator.connection).not.toBeNull();
    expect(narrator.takes.extra).toBeDefined();
  });

  it("keeps one job's switches, puts them in force for that job alone, and restores them", async () => {
    const saved = await call(
      "PUT",
      "/api/ai-switches/narrator",
      set({ maxTokens: 1200, stop: ["END"], extra: '{"mirostat": 2}' }),
    );
    expect(saved.status).toBe(200);
    expect(of(saved.json, "narrator")).toMatchObject({
      changed: true,
      options: { maxTokens: 1200, stop: ["END"], extra: '{"mirostat": 2}' },
    });
    expect(aiOptions("narrator")).toMatchObject({ maxTokens: 1200 });
    expect(aiOptions("noteTaker")).toBeUndefined();

    await call("PUT", "/api/ai-switches/evil", set({ seed: 3 }));
    const back = await call("DELETE", "/api/ai-switches/narrator");
    expect(of(back.json, "narrator").changed).toBe(false);
    expect(of(back.json, "evil").changed).toBe(true);
    expect(aiOptions("narrator")).toBeUndefined();

    const all = await call("DELETE", "/api/ai-switches");
    expect(all.json.jobs.every((j) => !j.changed)).toBe(true);
    expect(aiOptions("evil")).toBeUndefined();
  });

  it("is still in force when the app starts again, and never in anything that doesn't start the app", async () => {
    await call("PUT", "/api/ai-switches/noteTaker", set({ seed: 11 }));
    useAiOptions({});
    // A test tool borrows the settings but never puts them in force.
    expect(t.app.getAiOptions().noteTaker).toMatchObject({ seed: 11 });
    expect(aiOptions("noteTaker")).toBeUndefined();
    createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    expect(aiOptions("noteTaker")).toMatchObject({ seed: 11 });
  });

  it("refuses further fields that are not JSON, a job that doesn't exist, and saves nothing then", async () => {
    const bad = await call(
      "PUT",
      "/api/ai-switches/narrator",
      set({ extra: "mirostat=2" }),
    );
    expect(bad.status).toBe(400);
    expect(bad.json.error).toMatch(/not JSON/);
    expect(
      (
        await call(
          "PUT",
          "/api/ai-switches/narrator",
          set({ extra: '{"messages": []}' }),
        )
      ).status,
    ).toBe(400);
    expect(
      (await call("PUT", "/api/ai-switches/nobody", set({ seed: 1 }))).status,
    ).toBe(404);
    expect(
      (await call("GET", "/api/ai-switches")).json.jobs.every(
        (j) => !j.changed,
      ),
    ).toBe(true);
  });

  it("a story still plays with switches set for the narrator and the note-taker", async () => {
    await call(
      "PUT",
      "/api/ai-switches/narrator",
      set({ maxTokens: 1200, stop: ["THE END"] }),
    );
    await call("PUT", "/api/ai-switches/noteTaker", set({ seed: 4 }));
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "I hang up my coat.", note: "" });
    await t.play.settled(t.world, storyId);
    const replies = t.play
      .getState(t.world, storyId)
      .messages.filter((m) => m.role === "narrator");
    expect(replies).toHaveLength(2);
    expect(replies.every((m) => m.variant?.status === "done")).toBe(true);
  });
});
