// Claude, through the official SDK. Works with an Anthropic API key, or with
// any address that speaks the same format, such as a local proxy.

import Anthropic from "@anthropic-ai/sdk";
import { claudeEffort, claudeTakes, claudeThinks, NO_AI_OPTIONS, offeredOnly, readExtra } from "../../shared/aioptions.ts";
import type { Usage } from "../../shared/types.ts";
import { failures, type Where } from "./failures.ts";
import { AiError, refusesTools, toolsFor, type AiEvent, type AiRequest, type AiResult, type Connector, type PromptPart } from "./types.ts";

export interface AnthropicOptions {
  name: string;
  /** Empty means Anthropic's own service. */
  baseUrl: string;
  apiKey: string;
  /** Ask Anthropic to retry a declined reply on a fallback model, inside the same call. */
  refusalFallback: boolean;
  /** How many times the SDK tries again by itself when the service is busy. Tests set 0. */
  maxRetries?: number;
}

/**
 * The SDK adds "/v1/messages" itself. People often paste a proxy address the
 * way SillyTavern wants it, ending in "/v1", so accept both.
 */
export function normalizeAnthropicBaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/v1$/i, "")
    .replace(/\/+$/, "");
}

const OFFICIAL_ADDRESS = "https://api.anthropic.com";

/** Streaming has no request timeout to worry about, so leave the model room to think and write. */
const DEFAULT_MAX_TOKENS = 32_000;

function block(part: PromptPart, hour = false): Anthropic.TextBlockParam {
  // No "ttl" unless the person asked for the hour: the default 5-minute cache
  // is what we want, and some proxies reject the field.
  return part.cache
    ? { type: "text", text: part.text, cache_control: hour ? { type: "ephemeral", ttl: "1h" } : { type: "ephemeral" } }
    : { type: "text", text: part.text };
}

/** For the older models, which are told how many tokens they may think: the effort as that number. */
const BUDGETS = { default: 4_096, low: 2_048, medium: 4_096, high: 10_000, xhigh: 20_000, max: 24_000 } as const;

/** The thinking field, or nothing when it is best left out. */
function thinkingField(req: Pick<AiRequest, "model" | "effort" | "showThinking">, ask: "" | "adaptive" | "off", ceiling: number): Record<string, unknown> | null {
  if (ask === "off") return { type: "disabled" };
  const does = claudeThinks(req.model);
  // A summary is only asked of a model that thinks anyway: asking for it would otherwise switch thinking on.
  if (ask === "" && !(req.showThinking && does?.unasked)) return null;
  const display = req.showThinking ? { display: "summarized" } : {};
  if (!does?.byBudget) return { type: "adaptive", ...display };
  const budget = Math.min(BUDGETS[req.effort], Math.floor(ceiling / 2));
  return budget < 1024 ? null : { type: "enabled", budget_tokens: budget };
}

/**
 * The person's switches for this job as the fields Claude knows them by,
 * with whatever this model doesn't take left out.
 */
export function claudeFields(req: Pick<AiRequest, "model" | "effort" | "options" | "showThinking"> & { maxTokens?: number | null }): { fields: Record<string, unknown>; maxTokens: number | null; hour: boolean } {
  if (!req.options && !req.showThinking) return { fields: {}, maxTokens: null, hour: false };
  const o = offeredOnly(req.options ?? NO_AI_OPTIONS, claudeTakes(req.model, req.effort));
  const fields: Record<string, unknown> = {};
  if (o.temperature !== null) fields.temperature = o.temperature;
  if (o.topP !== null) fields.top_p = o.topP;
  if (o.topK !== null) fields.top_k = o.topK;
  if (o.stop.length > 0) fields.stop_sequences = o.stop;
  const thinking = thinkingField(req, o.thinking, o.maxTokens ?? req.maxTokens ?? DEFAULT_MAX_TOKENS);
  if (thinking) fields.thinking = thinking;
  // A model that still takes the sampling numbers refuses them while it thinks.
  if (thinking && thinking.type !== "disabled") for (const n of ["temperature", "top_p", "top_k"]) delete fields[n];
  if (o.speed === "fast") fields.speed = "fast";
  Object.assign(fields, readExtra(o.extra).fields);
  return { fields, maxTokens: o.maxTokens, hour: o.cacheTtl === "1h" };
}

export class AnthropicConnector implements Connector {
  readonly name: string;
  private readonly client: Anthropic;
  private readonly address: string;
  private readonly refusalFallback: boolean;

  constructor(opts: AnthropicOptions) {
    this.name = opts.name;
    this.address = normalizeAnthropicBaseUrl(opts.baseUrl);
    this.refusalFallback = opts.refusalFallback;
    const options: ConstructorParameters<typeof Anthropic>[0] = {
      // Said out loud, so a stray ANTHROPIC_BASE_URL on this PC can't quietly
      // send an "official" connection somewhere else.
      baseURL: this.address || OFFICIAL_ADDRESS,
    };
    if (opts.maxRetries !== undefined) options.maxRetries = opts.maxRetries;
    // A proxy holds the real sign-in and only needs the field to be filled.
    const key = opts.apiKey || (this.address ? "cerberus" : "");
    if (key) options.apiKey = key;
    if (key && this.address) {
      // The SDK sends the key as "Authorization: Bearer". Proxies written for
      // older apps look for "x-api-key" instead, so a custom address gets both.
      options.defaultHeaders = { "x-api-key": key };
    }
    // With neither a key nor an address, the SDK looks for credentials in the
    // environment (ANTHROPIC_API_KEY, or an `ant auth login` profile).
    this.client = new Anthropic(options);
  }

  private where(model: string): Where {
    return { name: this.name, address: this.address, model };
  }

  async stream(req: AiRequest, onEvent: (e: AiEvent) => void): Promise<AiResult> {
    const where = this.where(req.model);
    const own = claudeFields(req);
    const part = (p: PromptPart): Anthropic.TextBlockParam => block(p, own.hour);
    const effort = claudeEffort(req.model, req.effort);
    const tools = toolsFor(req, this.address);
    const base = {
      model: req.model,
      max_tokens: own.maxTokens ?? req.maxTokens ?? DEFAULT_MAX_TOKENS,
      system: req.prompt.system.map(part),
      messages: req.prompt.messages.map((m) => ({ role: m.role, content: m.parts.map(part) })),
      // Thinking is left to the model unless the person set it: Claude models
      // from 5 on think by themselves, and the newest reject attempts to
      // switch it off. Effort is the dial.
      ...(effort ? { output_config: { effort } } : {}),
      ...(tools.length > 0 ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.takes as Anthropic.Tool.InputSchema })) } : {}),
      // The person's own switches for this job, and any further fields, last.
      ...(own.fields as object),
    };

    let announcedThinking = false;
    const onThinking = (delta: string): void => {
      if (announcedThinking && !delta) return;
      announcedThinking = true;
      onEvent({ type: "thinking", text: delta });
    };
    const onText = (delta: string): void => {
      if (delta) onEvent({ type: "text", text: delta });
    };

    try {
      let message: FinalMessage;
      if (this.refusalFallback) {
        const stream = this.client.beta.messages.stream(
          { ...base, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" },
          { signal: req.signal },
        );
        stream.on("thinking", onThinking);
        stream.on("text", onText);
        message = await stream.finalMessage();
      } else {
        const stream = this.client.messages.stream(base, { signal: req.signal });
        stream.on("thinking", onThinking);
        stream.on("text", onText);
        message = await stream.finalMessage();
      }

      const text = message.content.map((b) => (b.type === "text" && typeof b.text === "string" ? b.text : "")).join("");

      const thinking = message.content
        .map((b) => (b.type === "thinking" && typeof b.thinking === "string" ? b.thinking : ""))
        .filter(Boolean)
        .join("\n\n");

      const usage: Usage = {
        inputTokens: message.usage.input_tokens ?? 0,
        outputTokens: message.usage.output_tokens ?? 0,
        cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
      };

      const call = tools.length > 0 ? message.content.find((b) => b.type === "tool_use") : undefined;

      let problem: AiResult["problem"] = null;
      let problemDetail = "";
      if (message.stop_reason === "refusal") {
        problem = "refusal";
        problemDetail = describeStopDetails(message.stop_details);
      } else if (message.stop_reason === "max_tokens" || message.stop_reason === "model_context_window_exceeded") {
        problem = "cut_off";
      }

      return {
        text,
        thinking,
        stopReason: message.stop_reason ?? "",
        problem,
        problemDetail,
        usage,
        model: message.model || req.model,
        ...(call && typeof call.name === "string" ? { called: { name: call.name, input: call.input && typeof call.input === "object" ? (call.input as Record<string, unknown>) : {} } } : {}),
      };
    } catch (err) {
      // Something in between that knows no tools: the same request once more, without them.
      if (tools.length > 0 && err instanceof Anthropic.APIError && (err.status === 400 || err.status === 422) && refusesTools(err.message, this.address, req.model)) return this.stream(req, onEvent);
      throw translate(err, where);
    }
  }

  async listModels(): Promise<string[]> {
    try {
      const ids: string[] = [];
      for await (const m of this.client.models.list({ limit: 100 })) {
        ids.push(m.id);
        if (ids.length >= 200) break;
      }
      return ids;
    } catch {
      // Proxies often don't offer a model list. That is not an error worth showing.
      return [];
    }
  }
}

/** The parts of a finished reply this app reads, common to the normal and beta endpoints. */
interface FinalMessage {
  content: readonly { type: string; text?: unknown; thinking?: unknown; name?: unknown; input?: unknown }[];
  stop_reason: string | null;
  stop_details?: unknown;
  usage: {
    input_tokens?: number | null;
    output_tokens?: number | null;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  };
  model: string;
}

function describeStopDetails(details: unknown): string {
  if (!details || typeof details !== "object") return "";
  const d = details as { category?: unknown; explanation?: unknown };
  return [d.category, d.explanation].filter((x): x is string => typeof x === "string" && x.length > 0).join(": ");
}

function translate(err: unknown, where: Where): AiError {
  if (err instanceof AiError) return err;
  const raw = err instanceof Error ? err.message : String(err);
  // Most specific first.
  if (err instanceof Anthropic.APIUserAbortError) return new AiError(failures.stopped());
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new AiError(failures.timeout(where, raw));
  if (err instanceof Anthropic.APIConnectionError) {
    const cause = err.cause instanceof Error ? ` (${err.cause.message})` : "";
    return new AiError(failures.unreachable(where, raw + cause));
  }
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AiError(failures.auth(where, raw));
  }
  if (err instanceof Anthropic.NotFoundError) return new AiError(failures.notFound(where, raw));
  if (err instanceof Anthropic.RateLimitError) return new AiError(failures.rateLimit(where, raw));
  if (err instanceof Anthropic.BadRequestError) return new AiError(failures.badRequest(where, raw));
  if (err instanceof Anthropic.InternalServerError) return new AiError(failures.overloaded(where, raw));
  if (err instanceof Anthropic.APIError) return new AiError(failures.unknown(where, raw));
  if (err instanceof Anthropic.AnthropicError) {
    // Raised before any request is sent, most often because no key could be found.
    return new AiError(failures.auth(where, raw));
  }
  if (err instanceof Error && err.name === "AbortError") return new AiError(failures.stopped());
  return new AiError(failures.unknown(where, raw));
}
