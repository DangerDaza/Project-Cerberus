// What every AI connection looks like to the rest of the app. The narrator,
// and later the note-taker and the two heads, all talk through this.

import type { AiOptions } from "../../shared/aioptions.ts";
import type { Sampling } from "../../shared/presets.ts";
import type { LogJob } from "../../shared/promptlog.ts";
import type { Effort, Failure, Usage } from "../../shared/types.ts";

/** One piece of a prompt. `cache` marks the end of a part that rarely changes. */
export interface PromptPart {
  label: string;
  text: string;
  cache?: boolean;
  /**
   * Set when part of `text` is sealed: what the screen may show in its place.
   * Empty means the screen shows nothing for this part. Never sent to an AI.
   */
  shown?: string;
}

export interface PromptMessage {
  role: "user" | "assistant";
  parts: PromptPart[];
}

/** A prompt in a form no single AI service owns. Each connector translates it. */
export interface Prompt {
  system: PromptPart[];
  messages: PromptMessage[];
}

/** Something an AI may call for in the middle of its answer. Each connector translates it. */
export interface AiTool {
  name: string;
  description: string;
  /** A JSON Schema of what it takes. */
  takes: Record<string, unknown>;
}

export interface AiRequest {
  prompt: Prompt;
  model: string;
  effort: Effort;
  /** null lets the connector pick a sensible ceiling for its service. */
  maxTokens: number | null;
  signal: AbortSignal;
  /**
   * Numbers a preset asks for, such as temperature. Sent only by a connector
   * whose service takes them: Claude's newer models refuse a request that carries them.
   */
  sampling?: Sampling;
  /**
   * The service's own switches, as the person set them for this job. A
   * connector sends only the ones its service and model take.
   */
  options?: AiOptions;
  /** Ask for the thinking in words, where the service gives it only when asked. */
  showThinking?: boolean;
  /**
   * What it may call for. A service or model that knows no tool calls is asked
   * again without them, so whoever sends one must say in the prompt what to
   * write in its place.
   */
  tools?: AiTool[];
  /** How the prompt log keeps this request (promptlog.ts). Left out, it is not logged. Never sent to an AI. */
  log?: LogAs;
}

export interface LogAs {
  job: LogJob;
  worldId: string | null;
  storyId: number | null;
  messageId?: number;
  variantId?: number;
  /** False where the words would tell the player what is coming: then only that it was asked is kept. */
  words?: boolean;
  /** What to keep in place of the prompt, where the prompt holds something sealed. */
  shown?: Prompt;
  /** What to keep in place of the answer, for the same reason. */
  answer?: (answer: string) => string;
  /** What the app cuts from the answer before it is used. */
  cuts?: (answer: string) => string[];
  /** What was left out of the request, in plain words. */
  leftOut?: string[];
}

/** `text` is the next piece of the thinking, or empty when only the fact of it is known. */
export type AiEvent = { type: "thinking"; text: string } | { type: "text"; text: string };

export interface AiResult {
  text: string;
  /** What the model thought first, when the service gave it. */
  thinking?: string;
  /** The service's own word for why it stopped, kept for the details view. */
  stopReason: string;
  /** Set when the reply stopped for a reason the player should know about. */
  problem: "cut_off" | "refusal" | null;
  /** The tool it stopped to call, with what it was given. The first, when it called several; `more` is what further calls of that same tool were given. */
  called?: { name: string; input: Record<string, unknown>; more?: Record<string, unknown>[] };
  /** More about the problem from the service, if it gave any. */
  problemDetail: string;
  usage: Usage | null;
  /** The model that actually answered, which can differ from the one asked for. */
  model: string;
}

export interface Connector {
  readonly name: string;
  stream(req: AiRequest, onEvent: (e: AiEvent) => void): Promise<AiResult>;
  listModels(): Promise<string[]>;
}

/** The addresses and models that refused a request because of its tools. Asked without them until Cerberus is started again. */
const toolless = new Set<string>();
const at = (address: string, model: string): string => `${address}\n${model}`;

/** Several finished calls as the one the reply stopped at, with what the others of the same tool were given beside it. */
export function calledOf(calls: { name: string; input: Record<string, unknown> }[]): Pick<AiResult, "called"> {
  const first = calls[0];
  if (!first) return {};
  const more = calls.slice(1).filter((c) => c.name === first.name).map((c) => c.input);
  return { called: { ...first, ...(more.length > 0 ? { more } : {}) } };
}

/** The tools to send with a request: none to a service that has already refused them. */
export function toolsFor(req: AiRequest, address: string): AiTool[] {
  return toolless.has(at(address, req.model)) ? [] : (req.tools ?? []);
}

/** Whether a refusal is about the tools that were sent. If it is, that model at that address is not sent any again. */
export function refusesTools(words: string, address: string, model: string): boolean {
  if (!/\btools?\b|tool_|function.?call|--jinja/i.test(words)) return false;
  toolless.add(at(address, model));
  return true;
}

/** A failed AI call, already translated into plain words. */
export class AiError extends Error {
  readonly failure: Failure;

  constructor(failure: Failure) {
    super(failure.title);
    this.name = "AiError";
    this.failure = failure;
  }
}
