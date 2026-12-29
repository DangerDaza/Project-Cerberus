// Every AI that is not Claude. Ollama, LM Studio, KoboldCpp, llama.cpp and most
// cloud services answer on the same OpenAI-style chat address, so one
// connector covers them. Written against the wire format directly, because the
// local servers differ in small ways an SDK would trip over.

import { offeredOnly, openAiTakes, readExtra, type AiOptions } from "../../shared/aioptions.ts";
import type { Sampling } from "../../shared/presets.ts";
import type { Usage } from "../../shared/types.ts";
import { failures, type Where } from "./failures.ts";
import { ThoughtSplitter } from "../../shared/thinking.ts";
import { thinkingNow } from "./inforce.ts";
import { AiError, calledOf, refusesTools, toolsFor, type AiEvent, type AiRequest, type AiResult, type Connector, type Prompt } from "./types.ts";

export interface OpenAiOptions {
  name: string;
  baseUrl: string;
  apiKey: string;
}

/** Accepts "http://localhost:11434", ".../v1" or ".../v1/". */
export function normalizeOpenAiBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (url.pathname === "" || url.pathname === "/") return `${trimmed}/v1`;
  } catch {
    // Not a full address; leave it for the request to fail with a clear message.
  }
  return trimmed;
}

/**
 * A preset's numbers under the names these services know them by. The first
 * two are OpenAI's own; the rest are the ones llama.cpp, LM Studio, KoboldCpp
 * and others added, which a service that does not know them ignores.
 */
export function samplingFields(s: Sampling | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!s) return out;
  if (s.temperature !== null) out.temperature = s.temperature;
  if (s.topP !== null) out.top_p = s.topP;
  if (s.topK !== null) out.top_k = s.topK;
  if (s.minP !== null) out.min_p = s.minP;
  if (s.repeatPenalty !== null) out.repeat_penalty = s.repeatPenalty;
  return out;
}

/**
 * The person's switches for a job under the names these services know them
 * by. A preset's numbers are laid over them afterwards, since a world's own
 * style is the narrower choice.
 */
export function optionFields(options: AiOptions | undefined, effort: string): Record<string, unknown> {
  if (!options) return {};
  const o = offeredOnly(options, openAiTakes());
  const out: Record<string, unknown> = {};
  if (o.maxTokens !== null) out.max_tokens = o.maxTokens;
  if (o.temperature !== null) out.temperature = o.temperature;
  if (o.topP !== null) out.top_p = o.topP;
  if (o.topK !== null) out.top_k = o.topK;
  if (o.minP !== null) out.min_p = o.minP;
  if (o.repeatPenalty !== null) out.repeat_penalty = o.repeatPenalty;
  if (o.frequencyPenalty !== null) out.frequency_penalty = o.frequencyPenalty;
  if (o.presencePenalty !== null) out.presence_penalty = o.presencePenalty;
  if (o.seed !== null) out.seed = o.seed;
  if (o.stop.length > 0) out.stop = o.stop;
  if (o.sendEffort && effort !== "default") out.reasoning_effort = effort;
  return out;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export function toChatMessages(prompt: Prompt): ChatMessage[] {
  const out: ChatMessage[] = [];
  const system = prompt.system.map((p) => p.text).join("\n\n");
  if (system) out.push({ role: "system", content: system });
  for (const m of prompt.messages) {
    out.push({ role: m.role, content: m.parts.map((p) => p.text).join("\n\n") });
  }
  return out;
}

interface Chunk {
  choices?: { delta?: { content?: string | null; reasoning_content?: string | null; reasoning?: string | null; tool_calls?: { index?: number; function?: { name?: string | null; arguments?: string | null } }[] | null }; finish_reason?: string | null }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number } | null;
  } | null;
  model?: string;
  error?: { message?: string } | string;
}

export class OpenAiConnector implements Connector {
  readonly name: string;
  private readonly base: string;
  private readonly apiKey: string;

  constructor(opts: OpenAiOptions) {
    this.name = opts.name;
    this.base = normalizeOpenAiBaseUrl(opts.baseUrl);
    this.apiKey = opts.apiKey;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (this.apiKey) h.authorization = `Bearer ${this.apiKey}`;
    return h;
  }

  private where(model: string): Where {
    return { name: this.name, address: this.base, model };
  }

  private async post(req: AiRequest, withUsage: boolean, withSampling = true): Promise<Response> {
    const body: Record<string, unknown> = {
      model: req.model,
      messages: toChatMessages(req.prompt),
      stream: true,
    };
    if (withUsage) body.stream_options = { include_usage: true };
    if (req.maxTokens) body.max_tokens = req.maxTokens;
    const tools = toolsFor(req, this.base);
    if (tools.length > 0) body.tools = tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.takes } }));
    Object.assign(body, optionFields(req.options, req.effort));
    if (withSampling) Object.assign(body, samplingFields(req.sampling));
    // Further fields the person wrote out, as they are, last.
    if (req.options) Object.assign(body, readExtra(offeredOnly(req.options, openAiTakes()).extra).fields);
    return fetch(`${this.base}/chat/completions`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
      signal: req.signal,
    });
  }

  async stream(req: AiRequest, onEvent: (e: AiEvent) => void): Promise<AiResult> {
    const where = this.where(req.model);
    if (!this.base) throw new AiError(failures.unreachable(where, "This connection has no address."));

    let res: Response;
    try {
      res = await this.post(req, true);
      // Many local models and servers know no tool calls, and say so in ways of their own.
      if (!res.ok && toolsFor(req, this.base).length > 0) {
        const words = await res.clone().text();
        if (refusesTools(words, this.base, req.model)) res = await this.post(req, true);
      }
      if (res.status === 400) {
        // A few older local servers reject the request for usage numbers.
        const text = await res.text();
        if (/stream_options|include_usage/i.test(text)) {
          res = await this.post(req, false);
        } else if (Object.keys(samplingFields(req.sampling)).some((field) => text.includes(field))) {
          // The service names one of the preset's numbers as the trouble. The story matters more than the number.
          res = await this.post(req, true, false);
          if (res.status === 400) throw new AiError(failures.badRequest(where, (await res.text()).slice(0, 2000)));
        } else {
          throw new AiError(failures.badRequest(where, text.slice(0, 2000)));
        }
      }
    } catch (err) {
      throw translate(err, where);
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw statusFailure(res.status, text.slice(0, 2000), where);
    }
    if (!res.body) throw new AiError(failures.empty(where, "The service sent no body."));

    let text = "";
    let finish = "";
    let usage: Usage | null = null;
    let served = req.model;
    let thinking = "";
    // A tool call arrives in pieces like the words do: its name once, what it is given bit by bit.
    const called = new Map<number, { name: string; given: string }>();
    // Some local AIs write their thinking into the reply itself, between two marks.
    const marks = thinkingNow();
    const splitter = new ThoughtSplitter(marks.start, marks.end);
    const take = (got: { text: string; thinking: string }): void => {
      if (got.thinking) {
        thinking += got.thinking;
        onEvent({ type: "thinking", text: got.thinking });
      }
      if (got.text) {
        text += got.text;
        onEvent({ type: "text", text: got.text });
      }
    };

    const handle = (data: string): void => {
      if (data === "[DONE]") return;
      let chunk: Chunk;
      try {
        chunk = JSON.parse(data) as Chunk;
      } catch {
        return;
      }
      if (chunk.error) {
        const message = typeof chunk.error === "string" ? chunk.error : (chunk.error.message ?? "unknown error");
        throw new AiError(failures.unknown(where, message));
      }
      if (chunk.model) served = chunk.model;
      const choice = chunk.choices?.[0];
      const delta = choice?.delta;
      const reasoning = delta?.reasoning_content || delta?.reasoning;
      if (reasoning) take({ text: "", thinking: reasoning });
      if (delta?.content) take(splitter.push(delta.content));
      for (const c of delta?.tool_calls ?? []) {
        const index = c.index ?? 0;
        const call = called.get(index) ?? { name: "", given: "" };
        called.set(index, call);
        call.name ||= c.function?.name ?? "";
        call.given += c.function?.arguments ?? "";
      }
      if (choice?.finish_reason) finish = choice.finish_reason;
      if (chunk.usage) {
        const cached = chunk.usage.prompt_tokens_details?.cached_tokens ?? 0;
        usage = {
          inputTokens: Math.max(0, (chunk.usage.prompt_tokens ?? 0) - cached),
          outputTokens: chunk.usage.completion_tokens ?? 0,
          cacheReadTokens: cached,
          cacheWriteTokens: 0,
        };
      }
    };

    try {
      const decoder = new TextDecoder();
      let buffer = "";
      for await (const piece of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(piece, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).replace(/\r$/, "");
          buffer = buffer.slice(nl + 1);
          if (line.startsWith("data:")) handle(line.slice(5).trim());
        }
      }
      const rest = buffer.trim();
      if (rest.startsWith("data:")) handle(rest.slice(5).trim());
      take(splitter.finish());
    } catch (err) {
      throw translate(err, where);
    }

    return {
      text,
      thinking,
      stopReason: finish,
      problem: finish === "length" ? "cut_off" : finish === "content_filter" ? "refusal" : null,
      problemDetail: "",
      usage,
      model: served,
      ...calledOf([...called.values()].flatMap(finished)),
    };
  }

  async listModels(): Promise<string[]> {
    if (!this.base) return [];
    try {
      const res = await fetch(`${this.base}/models`, { headers: this.headers(), signal: AbortSignal.timeout(8000) });
      if (!res.ok) return [];
      const body = (await res.json()) as { data?: { id?: string }[] };
      return (body.data ?? []).map((m) => m.id ?? "").filter(Boolean);
    } catch {
      return [];
    }
  }
}

/** A finished tool call. One whose words are no JSON object was not finished and is left out. */
function finished(call: { name: string; given: string }): { name: string; input: Record<string, unknown> }[] {
  if (!call.name) return [];
  try {
    const input: unknown = JSON.parse(call.given || "{}");
    return input && typeof input === "object" && !Array.isArray(input) ? [{ name: call.name, input: input as Record<string, unknown> }] : [];
  } catch {
    return [];
  }
}

function statusFailure(status: number, raw: string, where: Where): AiError {
  const text = `HTTP ${status}. ${raw}`.trim();
  if (status === 401 || status === 403) return new AiError(failures.auth(where, text));
  if (status === 404) return new AiError(failures.notFound(where, text));
  if (status === 429) return new AiError(failures.rateLimit(where, text));
  if (status === 400 || status === 422) return new AiError(failures.badRequest(where, text));
  if (status >= 500) return new AiError(failures.overloaded(where, text));
  return new AiError(failures.unknown(where, text));
}

function translate(err: unknown, where: Where): AiError {
  if (err instanceof AiError) return err;
  const raw = err instanceof Error ? err.message : String(err);
  if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) {
    return new AiError(err.name === "TimeoutError" ? failures.timeout(where, raw) : failures.stopped());
  }
  // Node reports a refused or unresolved connection as a TypeError from fetch.
  if (err instanceof TypeError) {
    const cause = err.cause instanceof Error ? ` (${err.cause.message})` : "";
    return new AiError(failures.unreachable(where, raw + cause));
  }
  return new AiError(failures.unknown(where, raw));
}
