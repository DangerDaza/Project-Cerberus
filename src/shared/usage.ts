// Time and cost of one story: how long its replies took and what was sent to
// the AI for them, added up from what was saved with each request.
//
// Pure: rows in, sums out. The server reads the rows out of a world's file
// (server/usage.ts) and a screen shows the sums (web/screens/Time.tsx).
//
// Only requests that save what they used can be counted. The narrator's
// replies, the notes taken after a reply and a scene's account keep it with
// the reply or the notes themselves. The helpers around a story (the tracker,
// the two heads, the pretend player, ideas for what to do next, newcomers'
// cards, opponents and rolls read out of the story) keep it request by request
// (server/used.ts). The page says what it counts, and names nothing it cannot
// count.
//
// Some helpers work in silence: whether they had anything to do must not show.
// Their rows come marked `beside`. Such a row adds its tokens and its cost to
// the line of the job it works beside and is no request there: it has no
// count, no time and no line of its own, so the sums are whole and say
// nothing about whether it ran.

import type { Usage } from "./types.ts";

/**
 * Who asked the AI: the narrator for a reply, the note-taker after a reply,
 * the note-taker for a scene's account, or one of the helpers around a story.
 */
export type UsageJob = "reply" | "notes" | "scene" | "tracker" | "links" | "heads" | "pretend" | "ideas" | "mystery" | "fights" | "newcomers" | "pictures" | "opponents" | "rolls" | "dungeons";

/** The helpers, in the order a page lists them. Each has a line only once it has asked for something. */
export const HELPER_JOBS = ["tracker", "links", "heads", "pretend", "ideas", "mystery", "fights", "newcomers", "pictures", "opponents", "rolls", "dungeons"] as const satisfies readonly UsageJob[];
export type HelperJob = (typeof HELPER_JOBS)[number];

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
  /**
   * Set for a silent helper: its tokens and cost join the line of `job`, and
   * it is no request there. It carries no time.
   */
  beside?: boolean;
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
  tracker: UsageLine;
  links: UsageLine;
  heads: UsageLine;
  pretend: UsageLine;
  ideas: UsageLine;
  mystery: UsageLine;
  fights: UsageLine;
  newcomers: UsageLine;
  pictures: UsageLine;
  opponents: UsageLine;
  rolls: UsageLine;
  dungeons: UsageLine;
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
    // A silent helper is no request, so it is not a request with no known price either.
    else if (!r.beside && r.usage && sent(r.usage) + whole(r.usage.outputTokens) > 0) unpriced += 1;
  }
  // A silent helper adds what it used and nothing else: no count, and no time.
  const own = rows.filter((r) => !r.beside);
  // Only what came back whole says how long a request takes: a stopped reply was cut short and a failed one never wrote.
  const cameBack = own.filter((r) => r.ok);
  return {
    requests: own.length,
    failed: own.length - cameBack.length,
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

/**
 * Puts each silent helper's row on a line that has requests of its own: the
 * job it works beside, or else the notes, or else the replies. A line with
 * tokens and no request would say that something ran there unseen, so a row
 * never makes one; with no line to join it is left out of every sum.
 */
function atHome(given: readonly UsageRow[]): UsageRow[] {
  const has = (job: UsageJob): boolean => given.some((r) => r.job === job && !r.beside);
  const out: UsageRow[] = [];
  for (const r of given) {
    if (!r.beside) {
      out.push(r);
      continue;
    }
    const home = ([r.job, "notes", "reply"] as const).find(has);
    if (home) out.push({ ...r, job: home, firstTextMs: null, totalMs: null });
  }
  return out;
}

/** Adds up one story's requests. */
export function summariseUsage(given: readonly UsageRow[]): StoryUsage {
  const rows = atHome(given);
  const of = (job: UsageJob): UsageRow[] => rows.filter((r) => r.job === job);
  const all = lineOf(rows);
  const everything = sent(all.tokens);
  // The newest notes taken from a version of a reply say how long its notes took.
  const notesOf = new Map<number, number>();
  for (const r of of("notes")) {
    const ms = time(r.totalMs);
    if (!r.beside && r.ok && r.variantId !== null && ms !== null) notesOf.set(r.variantId, ms);
  }
  const recent = of("reply")
    .filter((r) => !r.beside && r.ok && time(r.totalMs) !== null)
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
    tracker: lineOf(of("tracker")),
    links: lineOf(of("links")),
    heads: lineOf(of("heads")),
    pretend: lineOf(of("pretend")),
    ideas: lineOf(of("ideas")),
    mystery: lineOf(of("mystery")),
    fights: lineOf(of("fights")),
    newcomers: lineOf(of("newcomers")),
    pictures: lineOf(of("pictures")),
    opponents: lineOf(of("opponents")),
    rolls: lineOf(of("rolls")),
    dungeons: lineOf(of("dungeons")),
    all,
    reread: everything === 0 ? null : whole(all.tokens.cacheReadTokens) / everything,
    recent,
  };
}
