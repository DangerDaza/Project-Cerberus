// What every AI connection looks like to the rest of the app. The narrator,
// and later the note-taker and the two heads, all talk through this.

import type { AiOptions } from "../../shared/aioptions.ts";
import type { Sampling } from "../../shared/presets.ts";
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

/** A failed AI call, already translated into plain words. */
export class AiError extends Error {
  readonly failure: Failure;

  constructor(failure: Failure) {
    super(failure.title);
    this.name = "AiError";
    this.failure = failure;
  }
}
