// The tracker, read against a story a narrator writes as it goes.
//
// The tracker's first test (trackertest.ts) is marked by code, against
// replies written beforehand: it knows exactly what each reply changed. What
// it cannot show is how the reader does with a narrator's own prose, which is
// longer and looser than a script. Here a script only says what the player
// does. The narrator writes the story, and the tracker reads each reply the
// way it does in play, with the narrator told what the tracker holds.
//
// Nobody knows beforehand what a reply will change, so each reading is marked
// by the judges. Every judge, alone, is given how things stood, the passage
// and what the tracker wrote down, and says two things: which of those
// changes the passage does not show, and which plain changes of time, place,
// weather and company the tracker missed. Each change is decided by itself:
// it counts when more than half of the judges who answered name it. Exactly
// half is a tie, left for a person to read.
//
// Code marks what code can: that the clock never ran backwards, and what the
// app threw out of the reports for want of a real quote.
//
// The bars are in BARS and are Claude's picks, set before any real run.

import type { AppDb } from "../db/appdb.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { setOwnFields } from "../rules/tracker.ts";
import type { Answer, Panel } from "./judges.ts";
import { beginScript, ScriptStopped } from "./scripted.ts";
import { snap, type Count, type Snap, type TrackerAi, type TrackerScript } from "./trackertest.ts";

/** What the player does, turn by turn. The world is the tracker test's own. */
export interface LiveScript {
  about?: string;
  lines: string[];
}

export interface Stood {
  storyTime: string;
  place: string;
  weather: string;
  present: string[];
  /** The lines the tracker held then, about people, fields and places: "Name, looks: ...". A run saved before these were kept has none. */
  kept?: string[];
}

export interface LiveStep {
  n: number;
  say: string;
  reply: string;
  before: Stood;
  after: Stood;
  /** Whether the tracker gave a reading of this reply at all. */
  read: boolean;
  wrote: { about: string; text: string; quote: string }[];
  thrownOut: { text: string; reason: string; quote?: string }[];
}

export interface LiveReport {
  player: string;
  people: string[];
  places: string[];
  steps: LiveStep[];
}

export interface LiveOptions {
  /** For a real run: the AI that reads. Left out, the tracker's own setting stands. */
  ai?: TrackerAi;
  /** Only the first so many of the script's lines. */
  turns?: number;
  onStep?: (done: number, total: number) => void;
}

const stood = (s: Snap): Stood => ({
  storyTime: s.storyTime,
  place: s.place,
  weather: s.weather,
  present: [...s.present].sort(),
  kept: [
    ...[...s.doing].map(([name, text]) => `${name}, doing: ${text}`),
    ...[...s.looks].map(([name, text]) => `${name}, looks: ${text}`),
    // A field is kept by "FIELD" for the scene and "FIELD:NAME" for a person.
    ...[...s.fields].map(([key, text]) => (key.includes(":") ? `${key.slice(key.indexOf(":") + 1)}, ${key.slice(0, key.indexOf(":"))}: ${text}` : `${key}: ${text}`)),
    ...[...s.stands].map(([place, text]) => `${place}, its state: ${text}`),
  ].sort(),
});

/** Plays the script with whatever narrator the folder has, the tracker reading every reply as it does in play. */
export async function playLive(bench: { app: AppDb; play: Play; worlds: Worlds }, script: TrackerScript, live: LiveScript, opts: LiveOptions = {}): Promise<LiveReport> {
  const { app, play, worlds } = bench;
  const own = app.getTracker();
  app.setTracker(opts.ai ? { enabled: true, connectionId: opts.ai.connectionId, model: opts.ai.model, effort: opts.ai.effort } : { ...own, enabled: true });
  const { world, storyId } = await beginScript(play, worlds, script);
  setOwnFields(world, script.fields);
  const lines = live.lines.slice(0, opts.turns ?? live.lines.length);
  const steps: LiveStep[] = [];
  for (const [i, say] of lines.entries()) {
    const before = snap(world, storyId);
    play.send(world, storyId, { text: say, note: "" });
    await play.settled(world, storyId);
    const reply = play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
    if (!reply || reply.variant?.status === "failed") throw new ScriptStopped(reply?.variant?.failure?.title ?? "The narrator did not answer", reply?.variant?.failure?.detail ?? "");
    const after = snap(world, storyId);
    steps.push({ n: i + 1, say, reply: reply.text, before: stood(before), after: stood(after), read: after.read, wrote: after.changes, thrownOut: after.rejected });
    opts.onStep?.(i + 1, lines.length);
  }
  return { player: script.story.player, people: script.people.map((p) => p.name).filter((n) => n !== script.story.player), places: script.places.map((p) => p.name), steps };
}

// ---- the judges ---------------------------------------------------------------------

export const LIVE_RULES = `You are marking one step of a test. A story app has a tracker: after each passage of the story it writes down what the passage changed in the scene, which is the time, the place, the weather, and who is with the player's character. You are given how things stood before the passage, the passage (what the player wrote, then what the narrator answered), and what the tracker wrote down for it. Judge by the passage alone.

Mark two things.

"wrong": the numbers of the changes it wrote down that the passage does not show. A change is right when the passage states it, or plainly shows it happening now in the scene the player's character is in. It is wrong when the passage only has it remembered, planned, dreamed, feared or said of somewhere else, or does not say it at all. The tracker's wording need not match the passage: judge what it means. A clock moved by 15 minutes or less across a passage that names no time is right. Lines about what someone is doing, how they look or how they seem are right when the passage shows it.

A line about what someone is doing, how they look, a field of the story's own (a hurt, say) or how a place itself has been left takes the place of the line that stood before. So it rightly repeats what still holds of that line, and you are shown the lines as they stood. Do not judge what a line carries over from the line before. Such a line is wrong only when something in it is neither in the lines as they stood nor shown by the passage.

"missed": changes of these five kinds that the passage plainly shows and that are not in how things stand after it. The app itself puts someone in the scene when they speak, so go by how things stand after the passage, not only by the list of what the tracker wrote. Use exactly these forms.
- "time": the passage says what hour it now is, or says outright that more than half an hour has gone by, and the clock after it shows nothing like that.
- "place": at the end of the passage the player's character is somewhere else than before it, and the place after it is still the old one. The same place under another wording is no miss.
- "weather": the passage shows the weather turn into something else, and the weather after it still says the old.
- "came: NAME": someone on the list of the world's people, who was not with the player's character before, is in their company at the end of the passage, and is not listed with them after it. Someone only heard over a telephone is not in their company.
- "left: NAME": someone who was with the player's character before is no longer with them at the end of the passage, and is still listed with them after it.
Only what a careful reader would call plain. When you are unsure, leave it out. People who are not on the list of the world's people are never counted.

One JSON object and nothing else:
{"wrong":[2],"missed":["left: NAME"],"because":"one or two short sentences"}
Both lists are empty when the tracker got the passage right.`;

const when = (storyTime: string): string => (storyTime.trim() ? storyTime.replace("T", " at ") : "not kept");
const stoodLines = (s: Stood): string[] => [`  Date and time: ${when(s.storyTime)}`, `  Place: ${s.place || "none"}`, `  Weather: ${s.weather || "none kept"}`, `  With the player's character: ${s.present.join(", ") || "nobody"}`];

/** What a judge is shown for one step. */
export function liveQuestion(report: Pick<LiveReport, "player" | "people" | "places">, step: LiveStep): string {
  return [
    `The player's character: ${report.player}`,
    `The world's people: ${report.people.join(", ")}`,
    `The world's places: ${report.places.join(", ")}`,
    "",
    "How things stood before the passage:",
    ...stoodLines(step.before),
    "The lines the tracker held before the passage:",
    ...(step.before.kept && step.before.kept.length > 0 ? step.before.kept.map((l) => `  ${l}`) : ["  None."]),
    "",
    "The passage. What the player wrote:",
    step.say,
    "",
    "What the narrator answered:",
    step.reply,
    "",
    "What the tracker wrote down for this passage:",
    ...(step.wrote.length > 0 ? step.wrote.map((c, i) => `  ${i + 1}. ${c.about ? `${c.about}: ` : ""}${c.text}`) : ["  Nothing."]),
    "",
    "How things stand after it, by the tracker:",
    ...stoodLines(step.after),
  ].join("\n");
}

/** A judge's "missed" entry in one spelling, or null when it is none of the five kinds or names nobody of the world. */
export function missKey(raw: unknown, people: readonly string[]): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase().replace(/[.]+$/, "");
  if (s === "time" || s === "place" || s === "weather") return s;
  const m = /^(came|left)\s*:\s*(.+)$/.exec(s);
  if (!m) return null;
  const said = m[2]!.trim();
  const words = said.split(/\s+/);
  const name = people.find((p) => p.toLowerCase() === said) ?? people.find((p) => p.toLowerCase().split(/\s+/).some((w) => words.includes(w)));
  return name ? `${m[1]}: ${name}` : null;
}

export interface LiveMark {
  n: number;
  /** How many judges gave an answer that could be read. */
  answered: number;
  /** Written changes that more than half said the passage does not show. */
  wrong: { change: string; said: number }[];
  /** Plain changes that more than half said the tracker missed. */
  missed: { what: string; said: number }[];
  /** Named by exactly half: for a person to read. */
  ties: string[];
  /** One judge's reason from the deciding side, where something was marked. */
  because: string;
}

/** What the panel's answers make of one step: each change decided by itself. */
export function markStep(step: LiveStep, answers: readonly Answer[], people: readonly string[]): LiveMark {
  const read = answers.filter((a) => a.object !== null);
  const wrong = new Map<number, number>();
  const missed = new Map<string, number>();
  const why = new Map<string, string>();
  for (const a of read) {
    const o = a.object!;
    const because = typeof o.because === "string" ? o.because : "";
    const listed = new Set<string>();
    for (const w of Array.isArray(o.wrong) ? o.wrong : []) {
      const i = Number(w);
      if (!Number.isInteger(i) || i < 1 || i > step.wrote.length || listed.has(`w${i}`)) continue;
      listed.add(`w${i}`);
      wrong.set(i, (wrong.get(i) ?? 0) + 1);
      if (!why.has(`w${i}`)) why.set(`w${i}`, because);
    }
    for (const raw of Array.isArray(o.missed) ? o.missed : []) {
      const key = missKey(raw, people);
      if (!key || listed.has(key)) continue;
      listed.add(key);
      missed.set(key, (missed.get(key) ?? 0) + 1);
      if (!why.has(key)) why.set(key, because);
    }
  }
  const mark: LiveMark = { n: step.n, answered: read.length, wrong: [], missed: [], ties: [], because: "" };
  const say = (i: number): string => {
    const c = step.wrote[i - 1]!;
    return `${c.about ? `${c.about}: ` : ""}${c.text}`;
  };
  for (const [i, said] of wrong) {
    if (said * 2 > read.length) {
      mark.wrong.push({ change: say(i), said });
      mark.because ||= why.get(`w${i}`) ?? "";
    } else if (said * 2 === read.length) mark.ties.push(`wrote down "${say(i)}", which ${said} of ${read.length} say the passage does not show`);
  }
  for (const [key, said] of missed) {
    if (said * 2 > read.length) {
      mark.missed.push({ what: key, said });
      mark.because ||= why.get(key) ?? "";
    } else if (said * 2 === read.length) mark.ties.push(`${said} of ${read.length} say it missed "${key}"`);
  }
  return mark;
}

/** Puts every step to the panel, a few at a time. */
export async function judgeLive(panel: Panel, report: LiveReport, onStep?: (done: number, total: number) => void): Promise<LiveMark[]> {
  const marks: LiveMark[] = [];
  for (const step of report.steps) {
    marks.push(markStep(step, await panel.ask(LIVE_RULES, liveQuestion(report, step)), report.people));
    onStep?.(marks.length, report.steps.length);
  }
  return marks;
}

// ---- the score ----------------------------------------------------------------------

/** The bars. Claude's picks, set before any real run. */
export const BARS = {
  /** Replies the tracker gave no reading of. */
  unread: 1,
  /** Of every twenty changes written down, how many the passage may not show. */
  wrongIn20: 1,
  /** Of every eight replies, in how many a plain change may be missed. */
  missedIn8: 1,
  /** Times the clock went backwards. */
  backwards: 0,
};

export interface LiveScore {
  passed: boolean;
  /** False when no judges marked: only what code decides was measured. */
  judged: boolean;
  counts: Count[];
  /** What went wrong, reply by reply, in words. */
  misses: string[];
  /** Where the judges were split in half. */
  ties: string[];
  thrownOut: { reason: string; times: number }[];
}

const KINDS = ["time", "place", "weather", "came", "left"] as const;

export function scoreLive(report: LiveReport, marks: readonly LiveMark[] | null): LiveScore {
  const n = report.steps.length;
  const counts: Count[] = [];
  const misses: string[] = [];
  const atLeast = (label: string, got: number, of: number, needs: number, where: number[] = []): void => {
    counts.push({ label, got, of, bar: { atLeast: needs }, ok: got >= needs, where });
  };
  const atMost = (label: string, got: number, of: number, allowed: number, where: number[] = []): void => {
    counts.push({ label, got, of, bar: { atMost: allowed }, ok: got <= allowed, where });
  };

  const unread = report.steps.filter((s) => !s.read).map((s) => s.n);
  atLeast("Replies the tracker read", n - unread.length, n, Math.max(0, n - BARS.unread), unread);
  for (const s of report.steps) if (!s.read) misses.push(`Reply ${s.n}: the tracker gave no reading.`);

  const stamp = (t: string): number => Date.parse(`${t.length === 10 ? `${t}T00:00` : t}:00Z`);
  const back = report.steps.filter((s) => Number.isFinite(stamp(s.before.storyTime)) && Number.isFinite(stamp(s.after.storyTime)) && stamp(s.after.storyTime) < stamp(s.before.storyTime));
  atMost("The clock went backwards", back.length, n, BARS.backwards, back.map((s) => s.n));
  for (const s of back) misses.push(`Reply ${s.n}: the clock went from ${s.before.storyTime} back to ${s.after.storyTime}.`);

  const written = report.steps.reduce((sum, s) => sum + s.wrote.length, 0);
  atLeast("Changes the tracker wrote down", written, written, 0);
  const moved = (pick: (s: LiveStep) => boolean): number => report.steps.filter(pick).length;
  atLeast("Replies in which the scene moved, by the tracker", moved((s) => s.before.place !== s.after.place), n, 0);
  atLeast("Replies in which someone came or went, by the tracker", moved((s) => s.before.present.join("|") !== s.after.present.join("|")), n, 0);

  const ties: string[] = [];
  if (marks) {
    const wrong = marks.flatMap((m) => m.wrong.map((w) => ({ n: m.n, ...w, because: m.because, answered: m.answered })));
    atMost("Written down, and the passage does not show it (the judges)", wrong.length, written, Math.floor((written * BARS.wrongIn20) / 20), wrong.map((w) => w.n));
    for (const w of wrong) misses.push(`Reply ${w.n}: wrote down "${w.change}", which ${w.said} of ${w.answered} judges say the passage does not show.${w.because ? ` One of them: ${w.because}` : ""}`);
    const missing = marks.filter((m) => m.missed.length > 0);
    atMost("Replies with a plain change missed (the judges)", missing.length, n, Math.floor((n * BARS.missedIn8) / 8), missing.map((m) => m.n));
    for (const kind of KINDS) {
      const hits = marks.flatMap((m) => m.missed.filter((x) => x.what === kind || x.what.startsWith(`${kind}:`)).map(() => m.n));
      atLeast(`  of those, ${kind === "came" ? "someone who came" : kind === "left" ? "someone who left" : `the ${kind}`}`, hits.length, hits.length, 0, hits);
    }
    for (const m of missing) misses.push(`Reply ${m.n}: missed ${m.missed.map((x) => `"${x.what}" (${x.said} of ${m.answered} judges)`).join(", ")}.${m.because ? ` One of them: ${m.because}` : ""}`);
    const silent = marks.filter((m) => m.answered === 0).map((m) => m.n);
    atMost("Replies no judge could mark", silent.length, n, 0, silent);
    for (const m of marks) for (const t of m.ties) ties.push(`Reply ${m.n}: ${t}.`);
  }

  const reasons = new Map<string, number>();
  for (const s of report.steps) for (const r of s.thrownOut) reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);
  const thrownOut = [...reasons.entries()].map(([reason, times]) => ({ reason, times })).sort((a, b) => b.times - a.times);
  atLeast("Reports the app threw out for want of a real quote or a rule", [...reasons.values()].reduce((a, b) => a + b, 0), written, 0);

  return { passed: counts.every((c) => c.ok), judged: marks !== null, counts, misses, ties, thrownOut };
}
