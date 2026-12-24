// Claude, through the official SDK. Works with an Anthropic API key, or with
// any address that speaks the same format, such as a local proxy.

import Anthropic from "@anthropic-ai/sdk";
import type { Usage } from "../../shared/types.ts";
import { failures, type Where } from "./failures.ts";
import { AiError, type AiEvent, type AiRequest, type AiResult, type Connector, type PromptPart } from "./types.ts";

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

function block(part: PromptPart): Anthropic.TextBlockParam {
  // No "ttl": the default 5-minute cache is what we want, and some proxies
  // reject the field.
  return part.cache
    ? { type: "text", text: part.text, cache_control: { type: "ephemeral" } }
    : { type: "text", text: part.text };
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
    const base = {
      model: req.model,
      max_tokens: req.maxTokens ?? DEFAULT_MAX_TOKENS,
      system: req.prompt.system.map(block),
      messages: req.prompt.messages.map((m) => ({ role: m.role, content: m.parts.map(block) })),
      // Thinking is left to the model: current Claude models think adaptively
      // by default and reject attempts to switch it off. Effort is the dial.
      ...(req.effort !== "default" ? { output_config: { effort: req.effort } } : {}),
    };

    let announcedThinking = false;
    const onThinking = (): void => {
      if (!announcedThinking) {
        announcedThinking = true;
        onEvent({ type: "thinking" });
      }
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

      const usage: Usage = {
        inputTokens: message.usage.input_tokens ?? 0,
        outputTokens: message.usage.output_tokens ?? 0,
        cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
      };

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
        stopReason: message.stop_reason ?? "",
        problem,
        problemDetail,
        usage,
        model: message.model || req.model,
      };
    } catch (err) {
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
  content: readonly { type: string; text?: unknown }[];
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
