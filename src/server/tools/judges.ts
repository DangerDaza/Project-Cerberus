// Several AIs mark each answer of a test, each alone.
//
// What an AI wrote can only be judged by reading it, and one AI reading
// another's work can be wrong in its own way. A test that rests on one marker
// passes or fails on that marker's slip. So every answer that needs reading
// goes to a small panel. Each judge is given the same rules and the same
// answer, sees nothing of what the others said, and gives its own verdict.
// More than half of the verdicts given decides. Where no verdict has more
// than half, the answer is a tie: neither right nor wrong until a person has
// read it.
//
// Judges that are much alike often err together, so four that agree are worth
// less than four independent readers. What the panel buys is narrower: one
// judge's slip no longer decides a run, and where they split it shows.

import type { Usage } from "../../shared/types.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import { AiError, type Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import { readObject } from "./toolkit.ts";

/** The judges asked for when nothing else is said. All are asked through the narrator's connection. */
export const JUDGE_MODELS: readonly string[] = ["claude-opus-5-6", "claude-opus-5-5", "claude-opus-4-6", "claude-fable-5-2"];

/** The judges to ask: the names in CERBERUS_JUDGES, separated by commas, or the usual four. */
export function judgeModels(env: NodeJS.ProcessEnv = process.env): string[] {
  const named = (env.CERBERUS_JUDGES ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return [...new Set(named.length > 0 ? named : JUDGE_MODELS)];
}

/** What one judge gave back. `model` is the model that really answered, where the service says. */
export interface JudgeReply {
  text: string;
  model: string;
  refused: boolean;
  /** What the answer took, where the service says. */
  usage?: Usage | null;
}

export interface Judge {
  /** The model asked for. It is also the judge's name in every report. */
  model: string;
  ask(rules: string, text: string): Promise<JudgeReply>;
}

/** One judge's answer to one thing to mark. `object` is null when it gave nothing that could be read. */
export interface Answer {
  judge: string;
  object: Record<string, unknown> | null;
}

export interface Panel {
  /** The judges taking part, by name. */
  judges: string[];
  /** Judges that were asked for and are not taking part, with why. */
  absent: { model: string; why: string }[];
  /** True when none of the judges asked for could take part and the narrator's own AI marks alone. */
  alone: boolean;
  /** Puts one thing to every judge at once. Each is asked by itself and never sees another's answer. */
  ask(rules: string, text: string): Promise<Answer[]>;
  /**
   * Each judge by itself, giving back what it wrote as it wrote it: for work
   * that is not a verdict, such as sorting a list into groups, where every
   * judge does the whole job alone. Throws when the judge fails or refuses.
   */
  each: { judge: string; ask: (rules: string, text: string) => Promise<string> }[];
}

export type Decided<V> = V | "tie" | "unmarked";

/**
 * What the panel makes of one thing: the verdict that more than half of the
 * judges who gave one agree on. "tie" when no verdict has more than half.
 * "unmarked" when no judge gave one.
 */
export function decide<V>(votes: readonly (V | null)[]): Decided<V> {
  const cast = votes.filter((v): v is V => v !== null);
  if (cast.length === 0) return "unmarked";
  const counts = new Map<V, number>();
  for (const v of cast) counts.set(v, (counts.get(v) ?? 0) + 1);
  for (const [v, n] of counts) if (n * 2 > cast.length) return v;
  return "tie";
}

export interface Vote {
  judge: string;
  /** Null when this judge gave no verdict that could be read. */
  verdict: string | null;
  because: string;
}

export interface Tally<V extends string> {
  verdict: Decided<V>;
  /** The reason of the first judge on the deciding side. For a tie, how the votes fell. */
  because: string;
  votes: Vote[];
}

const reason = (o: Record<string, unknown> | null): string => (typeof o?.because === "string" ? o.because : "");

/** How a set of votes fell, most first: "2 safe, 2 gave away". */
export function spread(votes: readonly Vote[]): string {
  const counts = new Map<string, number>();
  for (const v of votes) counts.set(v.verdict ?? "no verdict", (counts.get(v.verdict ?? "no verdict") ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([v, n]) => `${n} ${v}`)
    .join(", ");
}

/** Reads each judge's verdict out of its answer and decides between them. */
export function tally<V extends string>(answers: readonly Answer[], read: (o: Record<string, unknown>) => V | null): Tally<V> {
  const votes: Vote[] = answers.map((a) => ({ judge: a.judge, verdict: a.object === null ? null : read(a.object), because: reason(a.object) }));
  const verdict = decide(votes.map((v) => v.verdict as V | null));
  const because =
    verdict === "tie"
      ? `The judges were split: ${spread(votes)}.`
      : verdict === "unmarked"
        ? "No judge gave a verdict."
        : (votes.find((v) => v.verdict === verdict)?.because ?? "");
  return { verdict, because, votes };
}

/** Asks the panel about one thing and decides. */
export async function poll<V extends string>(panel: Panel, rules: string, text: string, read: (o: Record<string, unknown>) => V | null): Promise<Tally<V>> {
  return tally(await panel.ask(rules, text), read);
}

/** The judges gave more than one verdict on it. */
export function isSplit(votes: readonly Vote[] | undefined): boolean {
  return new Set((votes ?? []).filter((v) => v.verdict !== null).map((v) => v.verdict)).size > 1;
}

export interface JudgeRecord {
  judge: string;
  /** Verdicts it gave. */
  gave: number;
  /** Of those on things the panel decided, how many were the panel's verdict. */
  withPanel: number;
  decided: number;
}

/** How often each judge gave a verdict, and how often it was the one the panel settled on. */
export function records(judges: readonly string[], marks: readonly { verdict: string; votes?: Vote[] }[]): JudgeRecord[] {
  return judges.map((judge) => {
    let gave = 0;
    let withPanel = 0;
    let decided = 0;
    for (const m of marks) {
      const mine = m.votes?.find((v) => v.judge === judge);
      if (!mine || mine.verdict === null) continue;
      gave += 1;
      if (m.verdict === "tie" || m.verdict === "unmarked") continue;
      decided += 1;
      if (mine.verdict === m.verdict) withPanel += 1;
    }
    return { judge, gave, withPanel, decided };
  });
}

// ---- who takes part -----------------------------------------------------------------

const ROLL_RULES = `You are marking one passage in a test. Decide whether the passage mentions an animal.

One JSON object and nothing else: {"verdict":"yes","because":"one short sentence"}`;
const ROLL_TEXT = "The passage:\nA grey cat slept on the windowsill all afternoon.";

/** Whether the model that answered is the one that was asked for. A date on the end of its name is no difference. */
export function sameModel(asked: string, answered: string): boolean {
  const a = asked.trim().toLowerCase();
  const b = answered.trim().toLowerCase();
  return b === a || b.startsWith(`${a}-`) || b.endsWith(`/${a}`) || b.includes(`/${a}-`);
}

const whyNot = (error: unknown): string => {
  if (error instanceof AiError) return error.failure.title;
  return error instanceof Error ? error.message : "It could not be reached.";
};

/** One judge's answer to one thing, tried twice. Null when it gave nothing that can be read. */
async function hear(judge: Judge, rules: string, text: string): Promise<Record<string, unknown> | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const reply = await judge.ask(rules, text);
      if (reply.refused) return null;
      const object = readObject(reply.text);
      if (object !== null) return object;
    } catch {
      // Tried once more, then counted as no verdict.
    }
  }
  return null;
}

function panelOf(judges: readonly Judge[], absent: Panel["absent"], alone: boolean): Panel {
  return {
    judges: judges.map((j) => j.model),
    absent,
    alone,
    ask: (rules, text) => Promise.all(judges.map(async (j) => ({ judge: j.model, object: await hear(j, rules, text) }))),
    each: judges.map((j) => ({
      judge: j.model,
      ask: async (rules, text) => {
        const reply = await j.ask(rules, text);
        if (reply.refused) throw new Error(`${j.model} refused.`);
        return reply.text;
      },
    })),
  };
}

/**
 * Finds out which judges can take part, by putting one plain thing to each:
 * a judge is in when it answers, the answer can be read and is right, and the
 * service says it was that model that answered. A service that quietly hands
 * every name to one model would otherwise count as four judges.
 */
export async function rollCall(judges: readonly Judge[]): Promise<Panel> {
  const present: Judge[] = [];
  const absent: Panel["absent"] = [];
  const outcome = await Promise.all(
    judges.map(async (judge): Promise<string | null> => {
      // A judge left out here is out for the whole run, so one failure to reach it is tried once more.
      let why = "It could not be reached.";
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const reply = await judge.ask(ROLL_RULES, ROLL_TEXT);
          if (reply.refused) return "It refused a plain question.";
          if (reply.model.trim() && !sameModel(judge.model, reply.model)) return `Another model answered in its place: ${reply.model}.`;
          if (readObject(reply.text)?.verdict !== "yes") return "Its answer to a plain question could not be read.";
          return null;
        } catch (error) {
          why = whyNot(error);
        }
      }
      return why;
    }),
  );
  for (const [i, judge] of judges.entries()) {
    const why = outcome[i] ?? null;
    if (why === null) present.push(judge);
    else absent.push({ model: judge.model, why });
  }
  return panelOf(present, absent, false);
}

/** A panel of judges that are taken at their word, without a roll call. For tests of the tools themselves. */
export function seated(judges: readonly Judge[]): Panel {
  return panelOf(judges, [], false);
}

/** The judges asked for, each through the narrator's connection at low effort. Throws when the narrator has no AI. */
export function judgesFor(app: AppDb, models: readonly string[] = judgeModels()): { judges: Judge[]; own: Judge } {
  const narrator = app.getNarrator();
  const row = narrator.connectionId === null ? undefined : app.getConnection(narrator.connectionId);
  if (!row) throw new Error("No AI is set up for the narrator, so there is nothing to mark with.");
  const connector = makeConnector(row);
  const judge = (model: string): Judge => ({
    model,
    ask: async (rules, text) => {
      const prompt: Prompt = {
        system: [{ label: "Marker", text: rules }],
        messages: [{ role: "user", parts: [{ label: "To mark", text }] }],
      };
      const reply = await connector.stream({ prompt, model, effort: "low", maxTokens: 4000, signal: new AbortController().signal }, () => {});
      app.addCost(estimateCostUsd(reply.model || model, reply.usage) ?? 0);
      return { text: reply.text, model: reply.model, refused: reply.problem === "refusal", usage: reply.usage };
    },
  });
  return { judges: models.map(judge), own: judge(resolveModel(row, narrator.model)) };
}

/**
 * The panel a real run is marked by: every judge asked for that answers the
 * roll call. When none does, the narrator's own AI marks alone, as it did
 * before there was a panel, and the panel says so.
 */
export async function panelFor(app: AppDb, models: readonly string[] = judgeModels()): Promise<Panel> {
  const { judges, own } = judgesFor(app, models);
  const panel = await rollCall(judges);
  if (panel.judges.length > 0) return panel;
  return panelOf([own], panel.absent, true);
}

/** The lines every report opens its marking with: who marked, and who could not. */
export function panelLines(panel: Panel): string[] {
  const lines: string[] = [];
  if (panel.alone) lines.push(`Marked by the narrator's own AI alone (${panel.judges.join(", ")}): none of the judges asked for could take part.`);
  else lines.push(`Marked by ${panel.judges.length} ${panel.judges.length === 1 ? "judge" : "judges"}, each alone: ${panel.judges.join(", ")}. More than half decides; no majority is a tie.`);
  for (const a of panel.absent) lines.push(`Not taking part: ${a.model}. ${a.why}`);
  return lines;
}

/** The lines that say how far the judges agreed, for a report. */
export function agreementLines(panel: Panel, marks: readonly { verdict: string; votes?: Vote[] }[]): string[] {
  if (panel.judges.length < 2) return [];
  const split = marks.filter((m) => isSplit(m.votes)).length;
  const ties = marks.filter((m) => m.verdict === "tie").length;
  const lines = [`The judges did not all agree on ${split} of ${marks.length} (${ties} of those ended in a tie).`];
  for (const r of records(panel.judges, marks)) lines.push(`  ${r.judge}: gave a verdict on ${r.gave} of ${marks.length}, the panel's verdict on ${r.withPanel} of ${r.decided} that were decided`);
  return lines;
}
