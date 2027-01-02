// The prompt log: what every request to an AI held, and what came back. Shared by the server and the screen.

import type { Usage } from "./types.ts";
import type { UsageJob } from "./usage.ts";

/** What a request was for. */
export type LogJob = UsageJob | "stock" | "days" | "seeds" | "world links" | "between" | "manners" | "extension" | "sibyl" | "test";

export const LOG_JOBS: Record<LogJob, string> = {
  reply: "The narrator's reply",
  notes: "Notes on a reply",
  scene: "The account of a scene",
  tracker: "The scene tracker",
  links: "Relationships and Inventory",
  heads: "One of the two heads",
  pretend: "The pretend player",
  ideas: "Ideas for what to do next",
  mystery: "Thinking up a mystery",
  fights: "Words in a fight",
  newcomers: "A card for someone new",
  pictures: "Words for a picture",
  opponents: "Filling in opponents",
  rolls: "Filling in a roll",
  dungeons: "What is told and said in a dungeon",
  stock: "Someone's own ways",
  days: "Schedules",
  seeds: "The world builder",
  "world links": "A world's links",
  between: "How a scene went between people",
  manners: "How someone is with others",
  extension: "An extension's own question",
  sibyl: "Sibyl",
  test: "Testing a connection",
};

export interface LoggedPart {
  label: string;
  text: string;
  /** Unchanged since the request before, up to here, so it could be re-read cheaply. */
  cached: boolean;
}

/** One line of the list. */
export interface LogLine {
  id: string;
  at: string;
  job: LogJob;
  worldId: string | null;
  storyId: number | null;
  /** Filled in as the list is read, since a title can change. */
  worldName: string;
  storyTitle: string;
  connectionName: string;
  model: string;
  /** Whether an answer came back whole. */
  ok: boolean;
  /** Letters sent and letters that came back. */
  sent: number;
  came: number;
  usage: Usage | null;
  ms: number;
  /** How many openings were cut from the answer. */
  cuts: number;
}

/** One request in full. */
export interface LoggedRequest extends LogLine {
  /** False when its words are not kept, because they would tell what is coming. */
  words: boolean;
  messageId: number | null;
  variantId: number | null;
  system: LoggedPart[];
  messages: { role: "user" | "assistant"; parts: LoggedPart[] }[];
  /** What it was told it may call for. */
  tools: string[];
  /** The answer as it came, before anything was cut from it. */
  answer: string;
  stopReason: string;
  /** What went wrong, in plain words. Empty when nothing did. */
  problem: string;
  /** What the app cut from the answer before it was saved. */
  cut: string[];
  /** What was left out of the request, and why. */
  leftOut: string[];
}

export interface LogView {
  on: boolean;
  keeps: number;
  lines: LogLine[];
}
