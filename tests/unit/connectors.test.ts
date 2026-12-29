import { afterEach, describe, expect, it } from "vitest";
import { AnthropicConnector, normalizeAnthropicBaseUrl } from "../../src/server/ai/anthropic.ts";
import { makeConnector } from "../../src/server/ai/connect.ts";
import { normalizeOpenAiBaseUrl, OpenAiConnector } from "../../src/server/ai/openai.ts";
import { estimateCostUsd } from "../../src/server/ai/pricing.ts";
import { AiError, calledOf, type AiEvent, type AiRequest } from "../../src/server/ai/types.ts";
import { fakeAnthropic, fakeOpenAi, type FakeServer } from "../helpers/fake-ai.ts";

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

function request(over: Partial<AiRequest> = {}): AiRequest {
  return {
    prompt: {
      system: [
        { label: "Rules", text: "You are the narrator." },
        { label: "World", text: "A wet street.", cache: true },
      ],
      messages: [
        { role: "user", parts: [{ label: "Scene", text: "<scene>Kitchen</scene>" }] },
        { role: "assistant", parts: [{ label: "Narrator", text: "Rain." }] },
        {
          role: "user",
          parts: [
            { label: "Player", text: "I listen.", cache: true },
            { label: "For this reply only", text: "<director>Short.</director>" },
          ],
        },
      ],
    },
    model: "claude-opus-5-6",
    effort: "medium",
    maxTokens: null,
    signal: new AbortController().signal,
    ...over,
  };
}

async function failureOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (err) {
    if (err instanceof AiError) return err.failure;
    throw err;
  }
  throw new Error("Expected the call to fail");
}

const ROLL = { name: "roll", description: "Rolls.", takes: { type: "object", properties: { ability: { type: "string" } } } };

describe("Claude connection", () => {
  const claude = (url: string, over: Partial<ConstructorParameters<typeof AnthropicConnector>[0]> = {}) =>
    new AnthropicConnector({ name: "My proxy", baseUrl: url, apiKey: "", refusalFallback: false, maxRetries: 0, ...over });

  it("accepts a proxy address with or without /v1 on the end", () => {
    expect(normalizeAnthropicBaseUrl("http://localhost:42068/v1/")).toBe("http://localhost:42068");
    expect(normalizeAnthropicBaseUrl("http://localhost:42068")).toBe("http://localhost:42068");
    expect(normalizeAnthropicBaseUrl("  ")).toBe("");
  });

  it("sends the prompt in Claude's format, with the cache marks and effort, and nothing Claude rejects", async () => {
    server = await fakeAnthropic({ text: ["The pipes ", "tick."], thinking: true });
    const events: AiEvent[] = [];
    const result = await claude(`${server.url}/v1`).stream(request(), (e) => events.push(e));

    expect(result.text).toBe("The pipes tick.");
    expect(result.problem).toBeNull();
    expect(events.filter((e) => e.type === "text").map((e) => e.text)).toEqual(["The pipes ", "tick."]);

    const sent = server.requests[0]!;
    expect(sent.url).toBe("/v1/messages");
    // A proxy holds the real sign-in; it only needs the field to be filled.
    // Both spellings of the key header are sent, because proxies differ on which they read.
    expect(sent.headers["x-api-key"]).toBe("cerberus");
    expect(sent.headers.authorization).toBe("Bearer cerberus");
    const body = sent.body;
    expect(body.model).toBe("claude-opus-5-6");
    expect(body.stream).toBe(true);
    expect(body.output_config).toEqual({ effort: "medium" });
    expect(body.system).toEqual([
      { type: "text", text: "You are the narrator." },
      { type: "text", text: "A wet street.", cache_control: { type: "ephemeral" } },
    ]);
    const messages = body.messages as { role: string; content: { text: string; cache_control?: unknown }[] }[];
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(messages[2]!.content[0]).toEqual({ type: "text", text: "I listen.", cache_control: { type: "ephemeral" } });
    expect(messages[2]!.content[1]).toEqual({ type: "text", text: "<director>Short.</director>" });
    // Current Claude models reject all of these.
    for (const banned of ["temperature", "top_p", "top_k", "thinking", "betas", "fallbacks"]) {
      expect(body).not.toHaveProperty(banned);
    }
    expect(JSON.stringify(body)).not.toContain("ttl");
  });

  it("leaves effort out when it is set to the model's own default", async () => {
    server = await fakeAnthropic({ text: ["ok"] });
    await claude(server.url).stream(request({ effort: "default" }), () => {});
    expect(server.requests[0]!.body).not.toHaveProperty("output_config");
  });

  it("uses the player's key when there is one", async () => {
    server = await fakeAnthropic({ text: ["ok"] });
    await claude(server.url, { apiKey: "sk-test-123" }).stream(request(), () => {});
    expect(server.requests[0]!.headers["x-api-key"]).toBe("sk-test-123");
    expect(server.requests[0]!.headers.authorization).toBe("Bearer sk-test-123");
  });

  it("reads the token counts, including what was re-read from the cache", async () => {
    server = await fakeAnthropic({
      text: ["ok"],
      usage: { input_tokens: 40, output_tokens: 12, cache_read_input_tokens: 9000, cache_creation_input_tokens: 300 },
    });
    const result = await claude(server.url).stream(request(), () => {});
    expect(result.usage).toEqual({ inputTokens: 40, outputTokens: 12, cacheReadTokens: 9000, cacheWriteTokens: 300 });
  });

  it("asks Anthropic to fall back on a declined reply only when that is switched on", async () => {
    server = await fakeAnthropic({ text: ["ok"] });
    await claude(server.url, { refusalFallback: true }).stream(request(), () => {});
    const sent = server.requests[0]!;
    expect(sent.headers["anthropic-beta"]).toContain("server-side-fallback-2026-07-01");
    expect(sent.body.fallbacks).toBe("default");
    // And it is off unless asked for: see the "nothing Claude rejects" test above.
  });

  it("never sends the fallback field to a custom address, even if the saved connection has it on", async () => {
    server = await fakeAnthropic({ text: ["ok"] });
    const saved = { id: 1, name: "My proxy", kind: "anthropic" as const, base_url: server.url, api_key: "", default_model: "", refusal_fallback: 1 };
    await makeConnector(saved).stream(request(), () => {});
    const sent = server.requests[0]!;
    expect(sent.headers["anthropic-beta"]).toBeUndefined();
    expect(sent.body.fallbacks).toBeUndefined();
  });

  it("reports a declined reply instead of pretending it is a story", async () => {
    server = await fakeAnthropic({ text: [], stopReason: "refusal", stopDetails: { type: "refusal", category: "cyber", explanation: "Declined." } });
    const result = await claude(server.url).stream(request(), () => {});
    expect(result.problem).toBe("refusal");
    expect(result.problemDetail).toContain("cyber");
  });

  it("reports a reply that hit the length limit", async () => {
    server = await fakeAnthropic({ text: ["Half a sent"], stopReason: "max_tokens" });
    const result = await claude(server.url).stream(request(), () => {});
    expect(result.problem).toBe("cut_off");
    expect(result.text).toBe("Half a sent");
  });

  const errors: [status: number, type: string, kind: string][] = [
    [401, "authentication_error", "auth"],
    [403, "permission_error", "auth"],
    [404, "not_found_error", "not_found"],
    [429, "rate_limit_error", "rate_limit"],
    [400, "invalid_request_error", "bad_request"],
    [529, "overloaded_error", "overloaded"],
    [500, "api_error", "overloaded"],
  ];
  for (const [status, type, kind] of errors) {
    it(`turns HTTP ${status} into a plain explanation (${kind})`, async () => {
      server = await fakeAnthropic({ error: { status, type, message: `fake ${type}` } });
      const failure = await failureOf(claude(server.url).stream(request(), () => {}));
      expect(failure.kind).toBe(kind);
      expect(failure.raw).toContain(`fake ${type}`);
      expect(failure.title).not.toMatch(/undefined|\[object/);
    });
  }

  it("says the proxy is not running when nothing answers at the address", async () => {
    const failure = await failureOf(claude("http://127.0.0.1:1").stream(request(), () => {}));
    expect(failure.kind).toBe("unreachable");
    expect(failure.detail).toContain("http://127.0.0.1:1");
    expect(failure.tryThis.join(" ")).toMatch(/proxy|running/);
  });

  it("stops when asked", async () => {
    server = await fakeAnthropic({ text: ["ok"] });
    const abort = new AbortController();
    abort.abort();
    const failure = await failureOf(claude(server.url).stream(request({ signal: abort.signal }), () => {}));
    expect(failure.kind).toBe("stopped");
  });
  it("sends what may be called for in Claude's format, reads the call, and leaves tools out where there are none", async () => {
    server = await fakeAnthropic({ text: ["I reach for the lock."], tool: { name: "roll", input: { ability: "Dexterity" } }, stopReason: "tool_use" });
    const result = await claude(server.url).stream(request({ tools: [ROLL] }), () => {});
    expect(result).toMatchObject({ text: "I reach for the lock.", problem: null, called: { name: "roll", input: { ability: "Dexterity" } } });
    expect(server.requests[0]!.body.tools).toEqual([{ name: "roll", description: "Rolls.", input_schema: ROLL.takes }]);
    // The AI decides when: Claude 5 models refuse a request that forces a call.
    expect(server.requests[0]!.body).not.toHaveProperty("tool_choice");
    await claude(server.url).stream(request(), () => {});
    expect(server.requests[1]!.body).not.toHaveProperty("tools");
  });

  it("asks again without tools where something in between refuses them, and remembers", async () => {
    server = await fakeAnthropic((_n, req) => (req.body.tools ? { error: { status: 400, type: "invalid_request_error", message: "tools: not supported here" } } : { text: ["ok"] }));
    expect((await claude(server.url).stream(request({ tools: [ROLL] }), () => {})).text).toBe("ok");
    expect((await claude(server.url).stream(request({ tools: [ROLL] }), () => {})).text).toBe("ok");
    expect(server.requests.map((r) => "tools" in r.body)).toEqual([true, false, false]);
  });
});

describe("other AIs (OpenAI-style)", () => {
  const local = (url: string, apiKey = "") => new OpenAiConnector({ name: "LM Studio", baseUrl: url, apiKey });

  it("adds /v1 to a bare address and leaves a full one alone", () => {
    expect(normalizeOpenAiBaseUrl("http://localhost:11434")).toBe("http://localhost:11434/v1");
    expect(normalizeOpenAiBaseUrl("http://localhost:1234/v1/")).toBe("http://localhost:1234/v1");
    expect(normalizeOpenAiBaseUrl("https://example.test/api/v2")).toBe("https://example.test/api/v2");
  });

  it("sends a plain chat request and streams the answer", async () => {
    server = await fakeOpenAi({
      text: ["The pipes ", "tick."],
      reasoning: true,
      usage: { prompt_tokens: 500, completion_tokens: 8, prompt_tokens_details: { cached_tokens: 400 } },
    });
    const events: AiEvent[] = [];
    const result = await local(server.url, "key-1").stream(request({ model: "local-model-a" }), (e) => events.push(e));
    expect(result.text).toBe("The pipes tick.");
    expect(events[0]).toEqual({ type: "thinking", text: "hm" });
    expect(result.usage).toEqual({ inputTokens: 100, outputTokens: 8, cacheReadTokens: 400, cacheWriteTokens: 0 });

    const sent = server.requests[0]!;
    expect(sent.url).toBe("/v1/chat/completions");
    expect(sent.headers.authorization).toBe("Bearer key-1");
    const messages = sent.body.messages as { role: string; content: string }[];
    expect(messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(messages[0]!.content).toBe("You are the narrator.\n\nA wet street.");
    expect(messages[3]!.content).toBe("I listen.\n\n<director>Short.</director>");
    // Nothing Claude-shaped leaks into a request for another AI.
    expect(JSON.stringify(sent.body)).not.toContain("cache_control");
    expect(sent.body).not.toHaveProperty("output_config");
  });

  it("sends no key header when no key is set, as local models expect", async () => {
    server = await fakeOpenAi({ text: ["ok"] });
    await local(server.url).stream(request(), () => {});
    expect(server.requests[0]!.headers.authorization).toBeUndefined();
  });

  it("tries again without the usage request when an older local server rejects it", async () => {
    server = await fakeOpenAi({ text: ["ok"], rejectStreamOptions: true });
    const result = await local(server.url).stream(request(), () => {});
    expect(result.text).toBe("ok");
    expect(server.requests).toHaveLength(2);
    expect(server.requests[1]!.body).not.toHaveProperty("stream_options");
    expect(result.usage).toBeNull();
  });

  it("sends what may be called for as functions, and puts a call that comes in pieces together", async () => {
    server = await fakeOpenAi({ text: ["I reach."], tool: { name: "roll", input: { ability: "Dexterity", difficulty: "hard" } }, finishReason: "tool_calls" });
    const result = await local(server.url).stream(request({ tools: [ROLL] }), () => {});
    expect(result).toMatchObject({ text: "I reach.", problem: null, called: { name: "roll", input: { ability: "Dexterity", difficulty: "hard" } } });
    expect(server.requests[0]!.body.tools).toEqual([{ type: "function", function: { name: "roll", description: "Rolls.", parameters: ROLL.takes } }]);
  });

  it("gives several calls of one tool as one, and leaves out those of another", () => {
    const a = { name: "spell", input: { name: "Bless" } };
    const b = { name: "spell", input: { name: "Heal" } };
    expect(calledOf([])).toEqual({});
    expect(calledOf([a])).toEqual({ called: a });
    expect(calledOf([a, { name: "roll", input: {} }, b])).toEqual({ called: { ...a, more: [b.input] } });
  });

  it("asks again without tools where the model knows none, and remembers", async () => {
    server = await fakeOpenAi((_n, req) => (req.body.tools ? { error: { status: 400, body: '{"error":{"message":"registry/some-model does not support tools"}}' } } : { text: ["ok"] }));
    expect((await local(server.url).stream(request({ tools: [ROLL] }), () => {})).text).toBe("ok");
    await local(server.url).stream(request({ tools: [ROLL] }), () => {});
    expect(server.requests.map((r) => "tools" in r.body)).toEqual([true, false, false]);
  });

  it("reports a cut-off reply and a filtered one", async () => {
    server = await fakeOpenAi((n) => ({ text: ["Half"], finishReason: n === 1 ? "length" : "content_filter" }));
    expect((await local(server.url).stream(request(), () => {})).problem).toBe("cut_off");
    expect((await local(server.url).stream(request(), () => {})).problem).toBe("refusal");
  });

  const errors: [status: number, kind: string][] = [
    [401, "auth"],
    [404, "not_found"],
    [429, "rate_limit"],
    [400, "bad_request"],
    [503, "overloaded"],
  ];
  for (const [status, kind] of errors) {
    it(`turns HTTP ${status} into a plain explanation (${kind})`, async () => {
      server = await fakeOpenAi({ error: { status, body: '{"error":{"message":"fake failure"}}' } });
      const failure = await failureOf(local(server.url).stream(request(), () => {}));
      expect(failure.kind).toBe(kind);
      expect(failure.raw).toContain("fake failure");
    });
  }

  it("says the local model is not running when nothing answers", async () => {
    const failure = await failureOf(local("http://127.0.0.1:1").stream(request(), () => {}));
    expect(failure.kind).toBe("unreachable");
  });

  it("lists the models a local server offers", async () => {
    server = await fakeOpenAi({});
    expect(await local(server.url).listModels()).toEqual(["local-model-a", "local-model-b"]);
  });
});

describe("cost estimate", () => {
  it("prices a reply from its token counts, with cached re-reads far cheaper", () => {
    const usage = { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 100_000, cacheWriteTokens: 2000 };
    // Opus 5.6: $4 in, $20 out per million; cache write 1.25x; cache read 0.05x.
    const expected = (1000 * 4 + 2000 * 4 * 1.25 + 100_000 * 4 * 0.05 + 500 * 20) / 1_000_000;
    expect(estimateCostUsd("claude-opus-5-6", usage)).toBeCloseTo(expected, 10);
  });

  it("gives no figure for an AI whose price it does not know", () => {
    expect(estimateCostUsd("local-model-a", { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeNull();
    expect(estimateCostUsd("claude-opus-5-6", null)).toBeNull();
  });
});
