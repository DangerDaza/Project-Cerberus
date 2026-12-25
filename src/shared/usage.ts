// Time and cost of one story: how long its replies took and what was sent to
// the AI for them, added up from what was saved with each request.
//
// Pure: rows in, sums out. The server reads the rows out of a world's file
// (server/usage.ts) and a screen shows the sums (web/screens/Time.tsx).
//
// Only requests that save what they used can be counted: the narrator's
// replies, the notes taken after a reply, and a scene's account. The page says
// so, and names nothing it cannot count.

import type { Usage } from "./types.ts";

/** Who asked the AI: the narrator for a reply, the note-taker after a reply, or the note-taker for a scene's account. */
export type UsageJob = "reply" | "notes" | "scene";

/** One request to an AI, as it was saved. */
export interface UsageRow {
  job: UsageJob;
  /** Whether it came back whole. A stopped or failed request still used what it used. */
  ok: boolean;
  usage: Usage | null;
  /** In US dollars, where the model's price is known. */
  costUsd: number | null;
  /** From sending to the first word. Replies only. */
  firstTextMs: number | null;
  /** From sending to the end. */
  totalMs: number | null;
  /** When it was sent, as saved. */
  at: string;
  /** For notes: the version of the reply they were taken from. For a reply: its own version. */
  variantId: number | null;
}

/** The middle and the slowest of a set of times, and how many there were. */
export interface Spread {
  middle: number;
  slowest: number;
  count: number;
}

export interface UsageLine {
  requests: number;
  /** How many did not come back whole. */
  failed: number;
  tokens: Usage;
  /** The sum of the costs that are known. */
  costUsd: number;
  /** Requests that used something and whose price is not known. */
  unpriced: number;
  firstText: Spread | null;
  total: Spread | null;
}

/** One reply among the newest, oldest first. */
export interface RecentReply {
  at: string;
  firstTextMs: number | null;
  totalMs: number;
  /** How long the notes taken from it took, when they were taken. */
  notesMs: number | null;
}

export interface StoryUsage {
  reply: UsageLine;
  notes: UsageLine;
  scene: UsageLine;
  all: UsageLine;
  /** Of everything sent, the share that was re-read at the cheap rate, from 0 to 1. Null when nothing was sent. */
  reread: number | null;
  recent: RecentReply[];
}

/** How many of the newest replies are listed one by one. */
export const RECENT_REPLIES = 30;

const NONE: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

/** The middle one of a set of numbers; of an even set, halfway between the two in the middle. */
export function middleOf(numbers: readonly number[]): number | null {
  if (numbers.length === 0) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[half]! : Math.round((sorted[half - 1]! + sorted[half]!) / 2);
}

function spread(numbers: readonly number[]): Spread | null {
  const middle = middleOf(numbers);
  return middle === null ? null : { middle, slowest: Math.max(...numbers), count: numbers.length };
}

/** A count that is a whole number of zero or more, whatever was saved. */
const whole = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
/** A time that can be shown: a number of zero or more. */
const time = (n: unknown): number | null => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null);

function lineOf(rows: readonly UsageRow[]): UsageLine {
  const tokens = { ...NONE };
  let costUsd = 0;
  let unpriced = 0;
  for (const r of rows) {
    if (r.usage) {
      tokens.inputTokens += whole(r.usage.inputTokens);
      tokens.outputTokens += whole(r.usage.outputTokens);
      tokens.cacheReadTokens += whole(r.usage.cacheReadTokens);
      tokens.cacheWriteTokens += whole(r.usage.cacheWriteTokens);
    }
    if (typeof r.costUsd === "number" && Number.isFinite(r.costUsd) && r.costUsd >= 0) costUsd += r.costUsd;
    else if (r.usage && sent(r.usage) + whole(r.usage.outputTokens) > 0) unpriced += 1;
  }
  // Only what came back whole says how long a request takes: a stopped reply was cut short and a failed one never wrote.
  const cameBack = rows.filter((r) => r.ok);
  return {
    requests: rows.length,
    failed: rows.length - cameBack.length,
    tokens,
    costUsd,
    unpriced,
    firstText: spread(cameBack.map((r) => time(r.firstTextMs)).filter((n): n is number => n !== null)),
    total: spread(cameBack.map((r) => time(r.totalMs)).filter((n): n is number => n !== null)),
  };
}

/** Everything that was sent with a request, at whatever rate. */
export function sent(u: Usage): number {
  return whole(u.inputTokens) + whole(u.cacheReadTokens) + whole(u.cacheWriteTokens);
}

/** Adds up one story's requests. */
export function summariseUsage(rows: readonly UsageRow[]): StoryUsage {
  const of = (job: UsageJob): UsageRow[] => rows.filter((r) => r.job === job);
  const all = lineOf(rows);
  const everything = sent(all.tokens);
  // The newest notes taken from a version of a reply say how long its notes took.
  const notesOf = new Map<number, number>();
  for (const r of of("notes")) {
    const ms = time(r.totalMs);
    if (r.ok && r.variantId !== null && ms !== null) notesOf.set(r.variantId, ms);
  }
  const recent = of("reply")
    .filter((r) => r.ok && time(r.totalMs) !== null)
    .slice(-RECENT_REPLIES)
    .map((r) => ({
      at: r.at,
      firstTextMs: time(r.firstTextMs),
      totalMs: time(r.totalMs)!,
      notesMs: r.variantId === null ? null : (notesOf.get(r.variantId) ?? null),
    }));
  return {
    reply: lineOf(of("reply")),
    notes: lineOf(of("notes")),
    scene: lineOf(of("scene")),
    all,
    reread: everything === 0 ? null : whole(all.tokens.cacheReadTokens) / everything,
    recent,
  };
}
