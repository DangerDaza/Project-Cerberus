// Small pretend AI services for tests. They speak the same wire formats as the
// real ones, record what they were sent, and answer from a script.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface Recorded {
  method: string;
  url: string;
  headers: IncomingMessage["headers"];
  body: Record<string, unknown>;
}

export interface FakeServer {
  url: string;
  requests: Recorded[];
  close(): Promise<void>;
}

type Handler = (req: Recorded, res: ServerResponse, n: number) => void | Promise<void>;

async function listen(handler: Handler): Promise<FakeServer> {
  const requests: Recorded[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as Record<string, unknown>;
      } catch {
        // leave empty
      }
      const recorded: Recorded = { method: req.method ?? "", url: req.url ?? "", headers: req.headers, body };
      requests.push(recorded);
      void handler(recorded, res, requests.length);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

function sse(res: ServerResponse, events: { event?: string; data: unknown }[]): void {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  for (const e of events) {
    if (e.event) res.write(`event: ${e.event}\n`);
    res.write(`data: ${typeof e.data === "string" ? e.data : JSON.stringify(e.data)}\n\n`);
  }
  res.end();
}

export interface AnthropicScript {
  /** Text pieces to stream. */
  text?: string[];
  /** Think first. Words are sent as the summary Claude gives when it is asked for one. */
  thinking?: boolean | string;
  /** Call this tool after the words. */
  tool?: { name: string; input: Record<string, unknown> };
  stopReason?: string;
  stopDetails?: unknown;
  usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
  /** Answer with an HTTP error instead. */
  error?: { status: number; type: string; message: string };
  model?: string;
}

/** A pretend Claude Messages API. `script` may differ per request (n counts from 1). */
export function fakeAnthropic(script: AnthropicScript | ((n: number, req: Recorded) => AnthropicScript)): Promise<FakeServer> {
  return listen((req, res, n) => {
    const s = typeof script === "function" ? script(n, req) : script;
    if (s.error) {
      res.writeHead(s.error.status, { "content-type": "application/json", "request-id": "req_test" });
      res.end(JSON.stringify({ type: "error", error: { type: s.error.type, message: s.error.message }, request_id: "req_test" }));
      return;
    }
    const model = s.model ?? (typeof req.body.model === "string" ? req.body.model : "claude-test");
    const usage = s.usage ?? { input_tokens: 100, output_tokens: 20 };
    const events: { event: string; data: unknown }[] = [
      {
        event: "message_start",
        data: {
          type: "message_start",
          message: {
            id: "msg_test",
            type: "message",
            role: "assistant",
            model,
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { ...usage, output_tokens: 1 },
          },
        },
      },
    ];
    let index = 0;
    if (s.thinking) {
      events.push(
        { event: "content_block_start", data: { type: "content_block_start", index, content_block: { type: "thinking", thinking: "", signature: "" } } },
        ...(typeof s.thinking === "string" ? [{ event: "content_block_delta", data: { type: "content_block_delta", index, delta: { type: "thinking_delta", thinking: s.thinking } } }] : []),
        { event: "content_block_delta", data: { type: "content_block_delta", index, delta: { type: "signature_delta", signature: "sig" } } },
        { event: "content_block_stop", data: { type: "content_block_stop", index } },
      );
      index++;
    }
    const pieces = s.text ?? [];
    if (pieces.length > 0) {
      events.push({ event: "content_block_start", data: { type: "content_block_start", index, content_block: { type: "text", text: "" } } });
      for (const t of pieces) {
        events.push({ event: "content_block_delta", data: { type: "content_block_delta", index, delta: { type: "text_delta", text: t } } });
      }
      events.push({ event: "content_block_stop", data: { type: "content_block_stop", index } });
      index++;
    }
    if (s.tool) {
      events.push(
        { event: "content_block_start", data: { type: "content_block_start", index, content_block: { type: "tool_use", id: "toolu_test", name: s.tool.name, input: {} } } },
        { event: "content_block_delta", data: { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(s.tool.input) } } },
        { event: "content_block_stop", data: { type: "content_block_stop", index } },
      );
    }
    events.push(
      {
        event: "message_delta",
        data: {
          type: "message_delta",
          delta: { stop_reason: s.stopReason ?? "end_turn", stop_sequence: null, ...(s.stopDetails ? { stop_details: s.stopDetails } : {}) },
          usage: { output_tokens: usage.output_tokens },
        },
      },
      { event: "message_stop", data: { type: "message_stop" } },
    );
    sse(res, events);
  });
}

export interface OpenAiScript {
  text?: string[];
  /** Call this tool after the words, its input in two pieces. */
  tool?: { name: string; input: Record<string, unknown> };
  reasoning?: boolean;
  finishReason?: string;
  usage?: { prompt_tokens: number; completion_tokens: number; prompt_tokens_details?: { cached_tokens: number } };
  error?: { status: number; body: string };
  /** Refuse the request while it asks for usage numbers, as some old local servers do. */
  rejectStreamOptions?: boolean;
}

/** A pretend OpenAI-style chat service, as Ollama, LM Studio and the rest offer. */
export function fakeOpenAi(script: OpenAiScript | ((n: number, req: Recorded) => OpenAiScript)): Promise<FakeServer> {
  return listen((req, res, n) => {
    const s = typeof script === "function" ? script(n, req) : script;
    if (req.url.endsWith("/models")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "local-model-a" }, { id: "local-model-b" }] }));
      return;
    }
    if (s.rejectStreamOptions && req.body.stream_options) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Unknown field: stream_options" } }));
      return;
    }
    if (s.error) {
      res.writeHead(s.error.status, { "content-type": "application/json" });
      res.end(s.error.body);
      return;
    }
    const model = typeof req.body.model === "string" ? req.body.model : "local";
    const events: { data: unknown }[] = [];
    if (s.reasoning) events.push({ data: { model, choices: [{ delta: { reasoning_content: "hm" }, finish_reason: null }] } });
    for (const t of s.text ?? []) events.push({ data: { model, choices: [{ delta: { content: t }, finish_reason: null }] } });
    if (s.tool) {
      const given = JSON.stringify(s.tool.input);
      events.push(
        { data: { model, choices: [{ delta: { tool_calls: [{ index: 0, id: "call_test", type: "function", function: { name: s.tool.name, arguments: "" } }] }, finish_reason: null }] } },
        { data: { model, choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: given.slice(0, 9) } }] }, finish_reason: null }] } },
        { data: { model, choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: given.slice(9) } }] }, finish_reason: null }] } },
      );
    }
    events.push({ data: { model, choices: [{ delta: {}, finish_reason: s.finishReason ?? "stop" }] } });
    if (s.usage && req.body.stream_options) events.push({ data: { model, choices: [], usage: s.usage } });
    events.push({ data: "[DONE]" });
    sse(res, events);
  });
}
