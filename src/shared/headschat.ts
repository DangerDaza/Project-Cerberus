// The heads' chat: Evil and Chaos talking about the story, beside it. What the
// screen is told, and the choices about it. The work is in server/rules/headschat.ts.

import type { HeadName } from "./rules.ts";
import type { Effort } from "./types.ts";

/** How the chat is set up. */
export interface HeadsChatJob {
  on: boolean;
  /** They speak once this many of the narrator's replies have gone by. */
  every: number;
  /** Whether a line may be meant: passed on to the narrator as a nudge, or a hint at what a head is about to do. Off, they only comment. */
  influence: boolean;
  /** Which AI writes it. Null for whatever the narrator uses. */
  connectionId: number | null;
  model: string;
  effort: Effort;
}

export const CHAT_EVERY = { min: 1, max: 20 };

export const DEFAULT_HEADS_CHAT: HeadsChatJob = { on: true, every: 3, influence: true, connectionId: null, model: "", effort: "low" };

/** One line of the chat. */
export interface HeadsChatLine {
  id: string;
  head: HeadName;
  text: string;
  /** The narrator's reply it was said after. */
  messageId: number;
  /** That reply's place in the story, counted from 1. */
  replyNo: number;
  /** What the story then did with a line that was meant, in the story's own words. Empty until it has, and for every other line. */
  came: string;
}

/** The chat as a story's screen is told it. */
export interface HeadsChatView {
  /** The newest lines, oldest first. */
  lines: HeadsChatLine[];
  /** They are writing right now. */
  working: boolean;
  /** Why the last try gave nothing, in plain words. Empty when it went well. */
  problem: string;
}
