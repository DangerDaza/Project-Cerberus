// Thinking: what a model works out before it writes a reply.
//
// How hard the narrator thinks is its job's own effort (types.ts), and whether
// a model is asked to think at all is one of its switches (aioptions.ts). Here
// is the rest: whether the thinking is shown, and how it is told apart from
// the reply when an AI writes both into one text. Pure.

import type { ConnectionKind, Effort } from "./types.ts";

export interface ThinkingSettings {
  /** Keep the narrator's thinking and offer it with each reply. Off until switched on: it can give away what the story is hiding. */
  show: boolean;
  /** The newest reply's thinking stands open without a press. */
  open: boolean;
  /** The marks some AIs put round their thinking when they write it into the reply itself. */
  start: string;
  end: string;
}

export const THINKING_DEFAULTS: ThinkingSettings = { show: false, open: false, start: "<think>", end: "</think>" };

export const MARK_MAX = 60;

/** The narrator's thinking as Settings shows it: the settings, and what its AI does. */
export interface ThinkingState extends ThinkingSettings {
  kind: ConnectionKind | null;
  model: string;
  effort: Effort;
  /** What the model is asked for. "" leaves it to the model. */
  ask: "" | "adaptive" | "off";
  /** Another AI than Claude is sent the effort. */
  sendEffort: boolean;
  /** Whether this model can be asked not to think. */
  canStop: boolean;
  /** What the model does when it is left alone. */
  leftAlone: "thinks" | "rests" | "unknown";
}

/** Whatever was stored or sent, as settings that are safe to use. A mark left empty goes back to the usual one. */
export function cleanThinking(raw: unknown): ThinkingSettings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const mark = (v: unknown, usual: string): string => (typeof v === "string" && v.trim() && v.trim().length <= MARK_MAX ? v.trim() : usual);
  return {
    show: r.show === true,
    open: r.open === true,
    start: mark(r.start, THINKING_DEFAULTS.start),
    end: mark(r.end, THINKING_DEFAULTS.end),
  };
}

/**
 * Tells thinking from reply as the text arrives. Only thinking that a reply
 * begins with is taken out: the same marks further on are the story's own
 * words. A piece that could still be the start of a mark is held back until
 * it is known.
 */
export class ThoughtSplitter {
  private state: "before" | "inside" | "after" = "before";
  private held = "";

  private readonly start: string;
  private readonly end: string;

  constructor(start: string, end: string) {
    this.start = start;
    this.end = end;
  }

  push(piece: string): { text: string; thinking: string } {
    if (this.state === "after") return this.afterThinking(piece);
    this.held += piece;
    if (this.state === "before") {
      const lead = this.held.trimStart();
      if (lead.length < this.start.length && this.start.startsWith(lead)) return { text: "", thinking: "" };
      if (!lead.startsWith(this.start)) {
        this.state = "after";
        this.thought = false;
        const text = this.held;
        this.held = "";
        return { text, thinking: "" };
      }
      this.state = "inside";
      this.held = lead.slice(this.start.length);
    }
    const at = this.held.indexOf(this.end);
    if (at >= 0) {
      const thinking = this.held.slice(0, at);
      const rest = this.held.slice(at + this.end.length);
      this.held = "";
      this.state = "after";
      this.thought = true;
      return { text: this.afterThinking(rest).text, thinking };
    }
    // Keep back as much of the tail as could be the beginning of the end mark.
    let keep = Math.min(this.end.length - 1, this.held.length);
    while (keep > 0 && !this.end.startsWith(this.held.slice(-keep))) keep--;
    const thinking = this.held.slice(0, this.held.length - keep);
    this.held = this.held.slice(this.held.length - keep);
    return { text: "", thinking };
  }

  /** What was still held back when the text ended. */
  finish(): { text: string; thinking: string } {
    const held = this.held;
    this.held = "";
    return this.state === "inside" ? { text: "", thinking: held } : { text: held, thinking: "" };
  }

  /** True while the blank lines between the thinking and the reply are still to be dropped. */
  private thought = false;

  private afterThinking(piece: string): { text: string; thinking: string } {
    if (!this.thought) return { text: piece, thinking: "" };
    const text = piece.trimStart();
    if (text) this.thought = false;
    return { text, thinking: "" };
  }
}
