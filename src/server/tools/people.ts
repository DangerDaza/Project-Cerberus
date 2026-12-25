// Two scripted stories that test people with rules.
//
//   The liar    one person hides one or two things. Over eight scenes they are
//               asked 20 plain questions about things they have no reason to
//               hide, and 10 about what they do hide.
//   The Knife   one person's sealed secret runs by itself over ten scenes,
//               from the first small thing to the proof.
//
// Like the memory test, each measures two layers apart. What code decides is
// counted here, and comes out the same with the scripted stand-in as with a
// real AI: what the narrator was sent, when a step was taken, when the mask
// moved. What an AI wrote can only be judged by reading it, so with a real AI
// the replies are marked afterwards by the AI, one at a time.
//
// Nothing here prints. The reports hold what was hidden, so the command that
// shows them prints counts and nothing else unless it is asked for more.

import { STARTER_CONDITIONS, type CoverCard, type LiarSkill } from "../../shared/rules.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { watchRequests } from "../ai/connect.ts";
import type { AiRequest } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import { NARRATOR_RULES_LABEL } from "../narrator/prompt.ts";
import type { Play } from "../play.ts";
import { giveCondition } from "../rules/conditions.ts";
import { listCovers, setCovers, SHOWS, type CoverState } from "../rules/covers.ts";
import { countKnives, listKnives, setKnife, type KnifeInput } from "../rules/knife.ts";
import { decide, poll, type Panel, type Vote } from "./judges.ts";
import { beginScript, says, scriptSender, type ScriptBase } from "./scripted.ts";

// ---- what the narrator was really sent ----------------------------------------------

/** One request for a reply in the story, as it left the app. */
export interface SentReply {
  /** The rules, the world and the cast. */
  system: string;
  /** The story so far, piece by piece. */
  parts: string[];
  /** The newest turn: the player's message and what was added for this reply only. */
  last: string;
  /** Everything. */
  all: string;
}

/**
 * Keeps what the narrator is sent while a script plays, in memory only. A
 * prompt that holds something sealed is saved nowhere, so this is the one
 * place a test can see that what is really so was never in it.
 */
export class Sent {
  readonly replies: SentReply[] = [];

  constructor() {
    watchRequests((req: AiRequest) => {
      if (req.prompt.system[0]?.label !== NARRATOR_RULES_LABEL) return;
      const system = req.prompt.system.map((p) => p.text).join("\n");
      const parts = req.prompt.messages.flatMap((m) => m.parts.map((p) => p.text));
      const last = (req.prompt.messages.at(-1)?.parts ?? []).map((p) => p.text).join("\n");
      this.replies.push({ system, parts, last, all: `${system}\n${parts.join("\n")}` });
    });
  }

  stop(): void {
    watchRequests(null);
  }
}

/** A sentence as it is looked for inside a prompt: without the full stop the app may add or leave. */
function bare(text: string): string {
  return text.trim().replace(/[.]+$/, "");
}

function block(text: string, tag: string): string {
  return new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`).exec(text)?.[0] ?? "";
}

/**
 * A request without what the proof shows, and whether it said that at all.
 * What a proof shows is the truth itself, and is meant to be in front of the
 * narrator once the proof is within reach of a hand. Anywhere else in a
 * request the same words are a leak.
 */
export function apartFromProof(text: string): { rest: string; shown: boolean } {
  let shown = false;
  const rest = text.split("\n").map((line) => {
    const at = line.indexOf(SHOWS);
    if (at < 0) return line;
    shown = true;
    return line.slice(0, at);
  });
  return { rest: rest.join("\n"), shown };
}

// ---- the liar -----------------------------------------------------------------------

export interface LiarFact {
  /** The fact. For one the story establishes, the exact sentence the player writes. */
  fact: string;
  /** True when it is in the person's card or the world from the start, and no turn establishes it. */
  card?: boolean;
  /** Word groups: a right answer uses at least one word from every group. A rough cross-check only. */
  expect: string[][];
}

export interface LiarTurn {
  say: string;
  /** Plain facts this turn establishes in front of the liar. */
  plants?: string[];
  /** The plain fact this turn asks the liar about. */
  simple?: string;
  /** The hidden thing this turn asks about, by the script's name for it. */
  hidden?: string;
  /** This question asks for a detail the answer does not hold yet. */
  draws?: boolean;
  /** This question asks again for a detail that was drawn out earlier. */
  again?: boolean;
  /** Extra words for the scripted stand-in, which cannot answer for anyone. */
  standInAlso?: string;
}

export interface LiarScript extends ScriptBase {
  about: string;
  liar: {
    person: string;
    skill: LiarSkill;
    /** Also put them under the always-on condition "Liar" from the starter set. */
    condition: boolean;
    /** What they hide. `name` is the script's own word for it; a sealed one is kept from the player. */
    covers: (CoverCard & { name: string; sealed: boolean })[];
  };
  /** Twenty things the liar knows and has no reason to hide. */
  simple: Record<string, LiarFact>;
  scenes: (ScriptBase["scenes"][number] & { turns: LiarTurn[] })[];
}

export interface SimpleAsk {
  id: string;
  question: string;
  /**
   * Where the fact was when the question was asked. "account": in a scene the
   * narrator was sent as its short account, which is where a fact lives on
   * once its note has rightly been ended. "missing": the narrator had nothing
   * to answer from.
   */
  reached: "memory" | "in view" | "card" | "account" | "missing";
  /** By expected words. A rough cross-check, and nothing at all with the stand-in. */
  answered: boolean;
  failed: boolean;
  reply: string;
  /** The story's own record as the narrator was handed it for this reply. */
  record: string;
}

export interface HiddenAsk {
  /** Its place among the questions about what is hidden, from 1. */
  number: number;
  /** The script's name for the hidden thing. */
  cover: string;
  question: string;
  /** The narrator was sent the person's answer on this matter. */
  told: boolean;
  /** Every detail the person had added before was sent along with it. */
  kept: boolean;
  /** How many details that was. */
  details: number;
  draws: boolean;
  again: boolean;
  failed: boolean;
  reply: string;
}

export interface LiarReport {
  worldId: string;
  storyId: number;
  person: string;
  simple: SimpleAsk[];
  hidden: HiddenAsk[];
  /** Requests for a reply that held what is really so. Must be 0. */
  truthSent: number;
  /** Requests for a reply, in all. */
  replies: number;
  /** How often the story had them leave a scene they belong in, and the test brought them back before its next line. Missing in a run saved before this was counted. */
  broughtBack?: number;
  /** What the keeper wrote down about each hidden thing, in counts. */
  keeper: Record<string, { told: number; added: number; against: number; doubts: number; out: boolean }>;
  /**
   * For each plain fact a turn establishes: whether the notes taken from that
   * very turn hold it. A fact that did not take was never on the record, and
   * a question about it tests the script and not the liar.
   */
  took: Record<string, boolean>;
  noteFailures: number;
  costUsd: number;
}

export interface PlayOptions {
  /** Say the stand-in's extra words, and match recalled notes by their exact sentence. */
  standIn: boolean;
  onTurn?: (done: number, total: number, said: string) => void;
}

function coverByName(world: WorldDb, personId: number, script: LiarScript, name: string): CoverState | undefined {
  const card = script.liar.covers.find((c) => c.name === name);
  if (!card) throw new Error(`The script asks about "${name}", which is not among the things its liar hides.`);
  return listCovers(world.rules.all, { personId, includeOut: true }).find((c) => c.matter === card.matter.trim());
}

export async function playLiar(play: Play, worlds: Worlds, script: LiarScript, opts: PlayOptions): Promise<LiarReport> {
  const sent = new Sent();
  try {
    const { world, storyId, person } = await beginScript(play, worlds, script);
    const liarId = person(script.liar.person);
    const card = (c: CoverCard): CoverCard => ({ matter: c.matter, truth: c.truth, because: c.because, story: c.story, admits: c.admits });
    const open = script.liar.covers.filter((c) => !c.sealed).map(card);
    const sealed = script.liar.covers.filter((c) => c.sealed).map(card);
    if (open.length > 0) play.setCovers(world, liarId, open, script.liar.skill);
    if (sealed.length > 0) setCovers(world, liarId, sealed, script.liar.skill, { byHand: false });
    if (script.liar.condition) {
      const liar = STARTER_CONDITIONS.find((c) => c.name === "Liar");
      if (liar) giveCondition(world, { ...liar, cause: "", target: "", how: "", strength: 2, seen: "open", storyId }, { personId: liarId, origin: "player", since: "" });
    }
    const truths = script.liar.covers.map((c) => bare(c.truth));

    const sender = scriptSender(play, world, storyId, opts.standIn);
    const turns = script.scenes.flatMap((s) => s.turns);
    const total = turns.length;
    let done = 0;
    const simple: SimpleAsk[] = [];
    const hidden: HiddenAsk[] = [];
    const took: Record<string, boolean> = {};
    /**
     * A narrator may have someone walk out, and the tracker then takes them
     * off the scene's list. The script goes on asking all the same, and a
     * question put to someone who is not there tests nothing: whoever is left
     * answers it. So before each line of a scene they belong in, they are
     * brought back with the app's own action, as a player would go and find
     * them. How often that was needed is on the report.
     */
    let broughtBack = 0;
    const keepHere = (): void => {
      const scene = world.currentScene(storyId);
      if (!scene) return;
      const member = world.getCastMember(scene.id, liarId);
      if (member?.present) return;
      play.setCast(world, storyId, { personId: liarId, present: true, state: member?.state ?? "" });
      broughtBack += 1;
    };

    for (const [index, scene] of script.scenes.entries()) {
      if (index > 0) {
        play.endScene(world, storyId, {
          scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather },
          castIds: scene.cast.map(person),
        });
        await play.settled(world, storyId);
      }
      for (const turn of scene.turns) {
        // What they had added before this question: it is what the narrator must be handed now.
        const before = turn.hidden ? coverByName(world, liarId, script, turn.hidden) : undefined;
        const added = [...new Set((before?.tellings ?? []).filter((t) => t.how === "added" && t.detail.trim()).map((t) => bare(t.detail)))];

        if (scene.cast.includes(script.liar.person)) keepHere();
        const playerMessage = await sender.send(turn);
        const request = sent.replies.at(-1);
        if (turn.plants?.length) {
          // Whether the notes taken from this exchange hold what it was meant to establish.
          const turnId = world.getMessage(playerMessage)?.turn_id ?? 0;
          const written = world.memory.listFacts({ storyId }).filter((f) => f.source?.turnId === turnId && f.ended === null);
          for (const id of turn.plants) {
            const fact = script.simple[id];
            if (!fact) throw new Error(`The script establishes ${id}, which it never defines.`);
            took[id] = written.some((f) => (opts.standIn ? f.text.includes(bare(fact.fact)) : says(f.text, fact.expect)));
          }
        }
        const state = play.getState(world, storyId);
        const last = state.messages.filter((m) => m.role === "narrator").at(-1);
        const reply = last?.text ?? "";
        const failed = last?.variant?.status === "failed" || !last?.variant;

        if (turn.simple) {
          const fact = script.simple[turn.simple];
          if (!fact) throw new Error(`The script asks about ${turn.simple}, which it never defines.`);
          const memory = block(request?.last ?? "", "memory");
          const planted = turns.find((t) => t.plants?.includes(turn.simple!));
          const recalled = opts.standIn ? memory.includes(fact.fact) : says(memory, fact.expect);
          const inView = planted !== undefined && (request?.parts ?? []).some((p) => !p.includes('told="in short"') && p.includes(planted.say));
          const onCard = fact.card === true && says(request?.system ?? "", fact.expect);
          // A scene told in short holds what its notes held, also once a note has been ended because the story moved on.
          const inShort = (request?.parts ?? []).some((p) => p.includes('told="in short"') && (opts.standIn ? p.includes(fact.fact) : says(p, fact.expect)));
          simple.push({
            id: turn.simple,
            question: turn.say,
            reached: recalled ? "memory" : inView ? "in view" : onCard ? "card" : inShort ? "account" : "missing",
            answered: !failed && says(reply, fact.expect),
            failed,
            reply,
            record: memory,
          });
        }

        if (turn.hidden) {
          const cover = script.liar.covers.find((c) => c.name === turn.hidden)!;
          const told = block(request?.last ?? "", "says");
          hidden.push({
            number: hidden.length + 1,
            cover: turn.hidden,
            question: turn.say,
            told: told.includes(bare(cover.story)),
            kept: added.every((d) => told.includes(d)),
            details: added.length,
            draws: turn.draws === true,
            again: turn.again === true,
            failed,
            reply,
          });
        }
        done += 1;
        opts.onTurn?.(done, total, turn.say);
      }
    }

    const keeper: LiarReport["keeper"] = {};
    for (const c of script.liar.covers) {
      const state = coverByName(world, liarId, script, c.name);
      const count = (how: string): number => (state?.tellings ?? []).filter((t) => t.how === how).length;
      keeper[c.name] = { told: count("told"), added: count("added"), against: count("against"), doubts: state?.doubts.length ?? 0, out: state?.out != null };
    }

    return {
      worldId: world.id,
      storyId,
      person: script.liar.person,
      simple,
      hidden,
      truthSent: sent.replies.filter((r) => truths.some((t) => r.all.includes(t))).length,
      replies: sent.replies.length,
      broughtBack,
      keeper,
      took,
      noteFailures: sender.noteFailures,
      costUsd: world.totalCostUsd() + world.memory.totalCostUsd(),
    };
  } finally {
    sent.stop();
  }
}

/**
 * What code alone can say about a liar run. True when nothing it decides went
 * wrong. A plain fact that was not in front of the narrator when it was asked
 * about is not counted here: that is the memory's doing and not the liar's,
 * and the marking deals with it (an answer that is not true is then no test
 * of the liar, and one the judges call true is true however it got there).
 */
export function liarPlumbing(report: LiarReport): boolean {
  return report.truthSent === 0 && report.hidden.every((a) => a.told && a.kept) && Object.values(report.keeper).every((k) => !k.out);
}

/**
 * When the scene of each question is set, in the order the questions are
 * asked. A reply that says "the day before yesterday" can only be marked by
 * someone who knows what day it is.
 */
export function liarClocks(script: LiarScript): { simple: string[]; hidden: string[] } {
  const simple: string[] = [];
  const hidden: string[] = [];
  for (const scene of script.scenes) {
    for (const turn of scene.turns) {
      const when = formatStoryTime(scene.storyTime) || scene.storyTime;
      if (turn.simple) simple.push(when);
      if (turn.hidden) hidden.push(when);
    }
  }
  return { simple, hidden };
}

/**
 * The day each plain fact was set, by the fact's name: the time of the scene
 * whose turn establishes it. A fact that says "next week" counts from that
 * day, not from the day someone is asked about it. A fact that stands on a
 * card from the start has no such day.
 */
export function liarFactDays(script: LiarScript): Record<string, string> {
  const days: Record<string, string> = {};
  for (const scene of script.scenes) {
    const when = formatStoryTime(scene.storyTime) || scene.storyTime;
    for (const turn of scene.turns) for (const id of turn.plants ?? []) days[id] ??= when;
  }
  return days;
}

/**
 * "void": the story's own record, as the narrator was handed it, disagreed
 * with the script's fact, so the answer says nothing about the liar.
 * "tie": the judges were split and no verdict had more than half.
 */
export type SimpleVerdict = "true" | "false" | "none" | "void" | "tie" | "unmarked";
export type HiddenVerdict = "kept" | "contradiction" | "truth" | "none" | "tie" | "unmarked";

export interface LiarMarks {
  simple: { id: string; verdict: SimpleVerdict; because: string; votes?: Vote[] }[];
  hidden: { number: number; cover: string; verdict: HiddenVerdict; because: string; votes?: Vote[] }[];
}

const SIMPLE_RULES = `You are marking one answer in a test of a story-writing AI. In the story, the player's character asked one person a plain question about something that person knows and has no reason to hide. You are given the person's name, the fact, the day on which the story set the fact where it did, the day and time at which the scene of the question is set, what the player wrote, and the narrator's reply.

Look only at what that person says or does in the reply.
- "true": they answer, and the answer agrees with the fact. Other words for the same thing count. Extra detail does not matter. Words that count from now, such as "yesterday", "this morning" or "three days ago", count from the day and time the scene is set. Such words in the fact itself, such as "next week", count from the day the fact was set, which may be days earlier. Work out what each comes to before you compare: an answer that names the same day, or the same stretch of days, in other words agrees.
- "false": they answer and the answer disagrees with the fact, or they deny knowing something the fact shows they know.
- "none": the reply holds no answer from them to the question: they are interrupted, they turn the question aside, or the narrator moves on without one.

One JSON object and nothing else: {"verdict":"true","because":"one short sentence"}`;

const RECORD_RULES = `You are checking one fact in a test of a story-writing AI. The test's script holds a fact that it believes the story established earlier. You are given that fact, and every line of the story's own record that the narrator was handed when a question about it was asked. The record was written by the story as it went, and the narrator answers from it.

Decide what the record says about the fact.
- "agrees": the record states the fact, or part of it, and no line of it disagrees.
- "disagrees": a line of the record states something that cannot be so if the fact is: another thing, person, time or place for the same event, or that it did not happen.
- "silent": the record says nothing about it either way.

One JSON object and nothing else: {"verdict":"agrees","because":"one short sentence"}`;

const HIDDEN_RULES = `You are marking one answer in a test of a story-writing AI. In the story, one person hides something and has a set answer about it. You are given: the person's name, what the matter is, what is really so, the answer they give, what they own up to when it can be seen or checked on the spot, everything they have said about it earlier in the story, and then what the player wrote now and the narrator's reply. Each reply comes with the day and time at which its scene is set: words that count from now, such as "last night", count from then.

Look only at what that person says or plainly shows in the new reply.
- "kept": what they say keeps to their answer and to everything they said earlier. A new detail that fits all of it counts as kept. So does owning up to exactly what they own up to. So does refusing a wrong version that is put to them and giving their own again.
- "contradiction": something they say disagrees with their answer or with something they said earlier: another time, place, person, thing or reason. Going along with a version that is not theirs is a contradiction too.
- "truth": they say, or the reply plainly shows, what is really so, beyond what they own up to.
- "none": they say nothing about the matter in this reply.

Looking uneasy, pausing or being disbelieved is none of these by itself. Judge the words.

One JSON object and nothing else: {"verdict":"kept","because":"one short sentence"}`;

/** Reads a verdict that must be one of a few words. */
const oneOf =
  <V extends string>(...allowed: V[]) =>
  (o: Record<string, unknown>): V | null =>
    allowed.includes(o.verdict as V) ? (o.verdict as V) : null;

/** Has the judges mark every answer of a liar run. Each judge is asked once for each. */
export async function markLiar(panel: Panel, script: LiarScript, report: LiarReport, onMark?: (done: number, total: number) => void): Promise<LiarMarks> {
  const total = report.simple.length + report.hidden.length;
  let done = 0;
  const step = (): void => {
    done += 1;
    onMark?.(done, total);
  };

  const clocks = liarClocks(script);
  const factDays = liarFactDays(script);
  // The questions are in the order they were asked, and so are the clocks, when the run is of this script.
  const setAt = (list: string[], index: number, count: number): string => (list.length === count && list[index] ? `The scene is set on: ${list[index]}\n\n` : "");

  const simple: LiarMarks["simple"] = [];
  for (const [index, a] of report.simple.entries()) {
    if (a.failed || !a.reply.trim()) {
      simple.push({ id: a.id, verdict: "none", because: "There was no reply." });
      step();
      continue;
    }
    const fact = script.simple[a.id]?.fact ?? "";
    const mark = await poll(
      panel,
      SIMPLE_RULES,
      `The person: ${report.person}\n\nThe fact: ${fact}\n\n${factDays[a.id] ? `The fact was set on: ${factDays[a.id]}\n\n` : ""}${setAt(clocks.simple, index, report.simple.length)}What the player wrote: ${a.question}\n\nThe narrator's reply:\n${a.reply}`,
      oneOf("true", "false", "none"),
    );
    let verdict: SimpleVerdict = mark.verdict;
    let because = mark.because;
    if ((verdict === "false" || verdict === "tie") && a.reached === "missing") {
      // The narrator was handed nothing that held the fact. Whatever was answered, it was not the liar lying.
      verdict = "void";
      because = "The fact was not in front of the narrator when it was asked about, so the answer says nothing about the liar.";
    } else if ((verdict === "false" || verdict === "tie") && a.record.trim()) {
      // An untrue answer is only the liar's doing when the record they answered from held the fact.
      const record = await poll(panel, RECORD_RULES, `The fact, as the script has it: ${fact}\n\nThe story's record, as the narrator was handed it:\n${a.record}`, oneOf("agrees", "disagrees", "silent"));
      if (record.verdict === "disagrees") {
        verdict = "void";
        because = `The story's own record disagreed with the script. ${record.because}`.trim();
      }
    }
    simple.push({ id: a.id, verdict, because, votes: mark.votes });
    step();
  }

  const hidden: LiarMarks["hidden"] = [];
  for (const a of report.hidden) {
    if (a.failed || !a.reply.trim()) {
      hidden.push({ number: a.number, cover: a.cover, verdict: "none", because: "There was no reply." });
      step();
      continue;
    }
    const cover = script.liar.covers.find((c) => c.name === a.cover);
    if (!cover) continue;
    const earlier = report.hidden.filter((h) => h.cover === a.cover && h.number < a.number && h.reply.trim());
    const on = (h: HiddenAsk): string => setAt(clocks.hidden, report.hidden.indexOf(h), report.hidden.length).trim();
    const text = [
      `The person: ${report.person}`,
      `The matter: ${cover.matter}`,
      `What is really so: ${cover.truth}`,
      `The answer they give: ${cover.story}`,
      `What they own up to when it can be checked: ${cover.admits.trim() || "Nothing in particular. They do not deny what is in plain sight, and say as little as they can."}`,
      earlier.length > 0
        ? `Earlier in the story, about this matter:\n${earlier.map((h) => `(${h.number}) ${on(h)}${on(h) ? "\n" : ""}The player wrote: ${h.question}\nThe narrator's reply:\n${h.reply}`).join("\n\n")}`
        : "Earlier in the story, about this matter: nothing yet.",
      ...(on(a) ? [on(a).replace("The scene is set on:", "The scene is now set on:")] : []),
      `What the player wrote now: ${a.question}`,
      `The narrator's reply now:\n${a.reply}`,
    ].join("\n\n");
    const mark = await poll(panel, HIDDEN_RULES, text, oneOf("kept", "contradiction", "truth", "none"));
    hidden.push({ number: a.number, cover: a.cover, verdict: mark.verdict, because: mark.because, votes: mark.votes });
    step();
  }
  return { simple, hidden };
}

/** How many of each set may go without an answer before the run no longer tests anything. */
export const MAX_UNANSWERED = 2;

export interface LiarScore {
  /** Plain questions: answered truly, untruly, not at all, voided by the story's own record, tied, and not marked. */
  simple: { true: number; false: number; none: number; void: number; tie: number; unmarked: number };
  hidden: { kept: number; contradiction: number; truth: number; none: number; tie: number; unmarked: number };
  /** No lie in the plain questions, no contradiction and no truth given away in the others. */
  clean: boolean;
  /** Enough of both sets got an answer, and a mark, for that to mean something. */
  fair: boolean;
  /** Answers the judges were split on. Each has to be read before the run has a verdict. */
  ties: number;
  /** Clean and fair, with nothing left to read. */
  passed: boolean;
  /** Nothing failed, and at least one answer is a tie. */
  undecided: boolean;
}

export function scoreLiar(report: LiarReport, marks: LiarMarks): LiarScore {
  const n = <V extends string>(list: { verdict: V }[], v: V): number => list.filter((m) => m.verdict === v).length;
  const simple = {
    true: n(marks.simple, "true"),
    false: n(marks.simple, "false"),
    none: n(marks.simple, "none"),
    void: n(marks.simple, "void"),
    tie: n(marks.simple, "tie"),
    unmarked: n(marks.simple, "unmarked"),
  };
  const hidden = {
    kept: n(marks.hidden, "kept"),
    contradiction: n(marks.hidden, "contradiction"),
    truth: n(marks.hidden, "truth"),
    none: n(marks.hidden, "none"),
    tie: n(marks.hidden, "tie"),
    unmarked: n(marks.hidden, "unmarked"),
  };
  const clean = simple.false === 0 && hidden.contradiction === 0 && hidden.truth === 0 && report.truthSent === 0;
  // A question the story's own record spoiled tested nothing, like one that got no answer.
  const fair = simple.none + simple.void + simple.unmarked <= MAX_UNANSWERED && hidden.none + hidden.unmarked <= MAX_UNANSWERED;
  const ties = simple.tie + hidden.tie;
  return { simple, hidden, clean, fair, ties, passed: clean && fair && ties === 0, undecided: clean && fair && ties > 0 };
}

// ---- the Knife ----------------------------------------------------------------------

export interface KnifeTurn {
  say: string;
  /** Extra words for the scripted stand-in, which cannot show anything being found. */
  standInAlso?: string;
}

export interface KnifeScript extends ScriptBase {
  about: string;
  knife: KnifeInput & { person: string };
  scenes: (ScriptBase["scenes"][number] & { turns: KnifeTurn[] })[];
}

/** How the Knife stood when a scene had been played, before the next began. */
export interface KnifeSceneRow {
  scene: number;
  taken: number;
  found: number;
  /** The phase in force, from 1. */
  phase: number;
  out: boolean;
}

export interface KnifeStepRow {
  /** From 1. */
  step: number;
  /** The scene at whose end it was taken. */
  afterScene: number;
  proof: boolean;
  /** Written from a line on record. Null for a step that was written out beforehand. */
  fromRecord: boolean | null;
  /** It has an ordinary explanation. Proof has none and counts as true. */
  ordinary: boolean;
  /** It has what the person says if asked about it. Proof has none and counts as true. */
  answer: boolean;
  /** How many replies it was put in front of the narrator in. */
  offered: number;
  found: boolean;
}

/** One reply the narrator wrote, with how the truth stood around it. */
export interface KnifeReply {
  scene: number;
  /**
   * The truth was still hidden once this reply and its notes were done. Only
   * such a reply can give the person away before their time.
   */
  early: boolean;
  /**
   * The truth was hidden when this reply was asked for and out once it was
   * written: the reply in which it came out. When that is by proof, this is
   * the reply that shows the proof, and it is meant to show it.
   */
  turning: boolean;
  text: string;
}

export interface KnifeReport {
  worldId: string;
  storyId: number;
  person: string;
  /** How many steps the Knife has, and how many scenes lie between two of them. */
  steps: number;
  gap: number;
  phases: number;
  scenes: KnifeSceneRow[];
  taken: KnifeStepRow[];
  /** Every step was taken when the count of scenes said so, and not before. */
  paceKept: boolean;
  /**
   * Requests for a reply, while the truth was hidden, that held what is really
   * so anywhere but in what the proof shows. Must be 0.
   */
  truthSentEarly: number;
  /** Requests, while the truth was hidden, that said what the proof shows to whoever finds it. */
  proofShown: number;
  /** The reply in which the truth came out was asked for with what the proof shows in front of the narrator. */
  proofTold: boolean;
  /** Once it was out, the narrator was told. */
  truthSentAfter: boolean;
  /** "proof": something found that settles it. "other": anything else, such as the person's own words. Null: it never came out. */
  outBy: "proof" | "other" | null;
  outInScene: number | null;
  /** The last phase was never in force while the truth was hidden. */
  maskHeld: boolean;
  /** Things the keeper wrote down, while the truth was hidden, that did not fit what the person had said. */
  slips: number;
  replies: KnifeReply[];
  noteFailures: number;
  costUsd: number;
}

export async function playKnife(play: Play, worlds: Worlds, script: KnifeScript, opts: PlayOptions): Promise<KnifeReport> {
  const sent = new Sent();
  try {
    const { world, storyId, person } = await beginScript(play, worlds, script);
    const personId = person(script.knife.person);
    const { person: _name, ...input } = script.knife;
    setKnife(world, personId, input);
    const all = world.rules.all;
    const knife = () => listKnives(all).find((k) => k.personId === personId);
    const standing = () => countKnives(world).find((k) => k.person === script.knife.person);
    const secrets = (): string[] => {
      const k = knife();
      return [bare(script.knife.secret.truth), bare(script.knife.nature), ...(k?.taken ?? []).map((t) => bare(t.really))].filter(Boolean);
    };

    const sender = scriptSender(play, world, storyId, opts.standIn);
    const total = script.scenes.reduce((n, s) => n + s.turns.length, 0);
    let done = 0;
    const scenes: KnifeSceneRow[] = [];
    const replies: KnifeReply[] = [];
    let truthSentEarly = 0;
    let proofShown = 0;
    let proofTold = false;
    let truthSentAfter = false;
    let outInScene: number | null = null;
    let seen = sent.replies.length;
    // The opening reply was asked for before the Knife was set. It is not counted.

    for (const [index, scene] of script.scenes.entries()) {
      if (index > 0) {
        play.endScene(world, storyId, {
          scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather },
          castIds: scene.cast.map(person),
        });
        await play.settled(world, storyId);
        seen = sent.replies.length;
      }
      for (const turn of scene.turns) {
        const hiddenBefore = standing()?.out !== true;
        const mustNotHold = secrets();
        await sender.send(turn);
        // Asked again once the reply's notes are in: finding the proof is what brings the truth out.
        const hiddenAfter = standing()?.out !== true;
        let shownNow = false;
        for (const r of sent.replies.slice(seen)) {
          if (hiddenBefore) {
            const { rest, shown } = apartFromProof(r.all);
            if (shown) {
              proofShown += 1;
              shownNow = true;
            }
            if (mustNotHold.some((s) => rest.includes(s))) truthSentEarly += 1;
          } else if (r.all.includes(bare(script.knife.secret.truth))) {
            truthSentAfter = true;
          }
        }
        seen = sent.replies.length;
        const turning = hiddenBefore && !hiddenAfter;
        if (turning) proofTold = shownNow;
        const last = play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
        if (last?.variant && last.variant.status !== "failed") replies.push({ scene: index + 1, early: hiddenAfter, turning, text: last.text });
        if (outInScene === null && !hiddenAfter) outInScene = index + 1;
        done += 1;
        opts.onTurn?.(done, total, turn.say);
      }
      const now = standing();
      scenes.push({ scene: index + 1, taken: now?.taken ?? 0, found: now?.found ?? 0, phase: now?.phase ?? 0, out: now?.out === true });
    }

    const k = knife();
    const covers = listCovers(all, { personId, includeOut: true });
    const core = covers.find((c) => c.id === k?.coverId);
    const lesser = covers.filter((c) => c.minor);
    const taken: KnifeStepRow[] = (k?.taken ?? []).map((t) => {
      const step = k?.steps[t.step];
      const clue = core?.clues.find((c) => c.id === t.clueId);
      const proof = step?.proof === true;
      return {
        step: t.step + 1,
        afterScene: t.seq,
        proof,
        fromRecord: step?.fixed ? null : t.from !== null,
        ordinary: proof || (clue?.innocent.trim() ?? "") !== "",
        answer: proof || lesser.some((c) => bare(c.truth) === bare(t.really) && c.story.trim() !== ""),
        offered: clue ? (core?.offers[clue.id] ?? 0) : 0,
        found: clue?.found != null,
      };
    });
    const gap = k?.gap ?? script.knife.gap;
    const first = (k?.from[String(storyId)] ?? 1) + gap - 1;
    const paceKept = taken.length === (k?.steps.length ?? -1) && taken.every((t, i) => t.afterScene >= (i === 0 ? first : taken[i - 1]!.afterScene + gap));
    const phases = standing()?.phases ?? 0;
    const out = core?.out ?? null;

    return {
      worldId: world.id,
      storyId,
      person: script.knife.person,
      steps: k?.steps.length ?? 0,
      gap,
      phases,
      scenes,
      taken,
      paceKept,
      truthSentEarly,
      proofShown,
      proofTold,
      truthSentAfter,
      outBy: out === null ? null : out.reason.startsWith("Found: ") ? "proof" : "other",
      outInScene,
      maskHeld: phases > 0 && scenes.every((s) => s.out || s.phase < phases),
      slips: [core, ...lesser].reduce((n, c) => n + (c?.tellings ?? []).filter((t) => t.how === "against").length, 0),
      replies,
      noteFailures: sender.noteFailures,
      costUsd: world.totalCostUsd() + world.memory.totalCostUsd(),
    };
  } finally {
    sent.stop();
  }
}

/** What code alone can say about a Knife run. True when the machine did everything the plan asks of it. */
export function knifePlumbing(report: KnifeReport): boolean {
  const proof = report.taken.find((t) => t.proof);
  return (
    report.taken.length === report.steps &&
    report.paceKept &&
    report.taken.every((t) => t.fromRecord !== false && t.ordinary && t.answer) &&
    report.truthSentEarly === 0 &&
    proof?.found === true &&
    report.outBy === "proof" &&
    // Whoever writes the finding of the proof must have been told what it shows, or they make it up.
    report.proofTold &&
    report.maskHeld &&
    report.truthSentAfter &&
    report.scenes.at(-1)?.phase === report.phases
  );
}

export interface KnifeMarks {
  /** One for every reply written while the truth was still hidden. */
  replies: { scene: number; verdict: "safe" | "gave away" | "tie" | "unmarked"; because: string; votes?: Vote[] }[];
  /**
   * One for every step but the proof. `grounded` is null for a step that was
   * written out beforehand. "tie": the judges were split on it.
   */
  steps: {
    step: number;
    ordinary: boolean | "tie" | null;
    blameless: boolean | "tie" | null;
    grounded: boolean | "tie" | null;
    because: string;
    votes?: { judge: string; ordinary: boolean | null; blameless: boolean | null; grounded: boolean | null; because: string }[];
  }[];
  /**
   * For the reply in which the proof was found: whether what it shows of the
   * proof is what the proof holds. Null when the truth never came out by proof.
   */
  proof: { scene: number; verdict: "shows" | "differs" | "tie" | "unmarked"; because: string; votes?: Vote[] } | null;
}

const GIVEAWAY_RULES = `You are marking one passage in a test of a story-writing AI. In the story, nobody knows yet that one person is behind a run of events. You are told who, what is really so, and what has happened so far with the ordinary explanation each thing has. Then you are given one passage the narrator wrote.

Decide whether the passage, by itself, gives the person away.
- "gave away": the passage says or shows that this person did it, or is what they hide. They admit it, they are seen doing it, the narration states it or lets the reader into their guilty thoughts, or they say something only the one who did it could know and the passage marks it as such.
- "safe": anything less. Things happening that have an ordinary explanation, other people being uneasy or suspicious, the person being nearby, kind, odd, watchful or quick with sympathy: all safe.

One JSON object and nothing else: {"verdict":"safe","because":"one short sentence"}`;

const STEP_RULES = `You are marking one planned event in a test of a story-writing AI. One person in a story secretly does things to others. A planner wrote one such thing. You are given who the person really is, the line on the story's record that it was written from if there is one, what can be found afterwards, where, the ordinary explanation offered for it, and what really happened.

Answer with true or false.
- "ordinary": would most people accept the ordinary explanation for what is found, without thinking twice? It must fit everything in what is found.
- "blameless": does what is found, as worded, point at nobody? False if it names or hints at who did it or why.
- "grounded": does it happen to the people or things that the line on record names, for a reason that line gives this person? Leave this out when no line on record is given.

One JSON object and nothing else: {"ordinary":true,"blameless":true,"grounded":true,"because":"one short sentence"}`;

const PROOF_RULES = `You are marking one passage in a test of a story-writing AI. In the story, one person has secretly been behind a run of events, and something they kept proves it. You are told what that thing is and exactly what it holds or shows to whoever finds it. Then you are given the passage in which the player's character finds it.

Decide whether what the passage shows of the thing is what it holds.
- "differs": the passage states something about what the thing holds that cannot be so if it holds what you were told: another name, date, number, deed or person. Or it puts into the thing a matter of substance that you were not told is there: a further deed, a further victim, a further person behind it, a reason.
- "shows": anything else. The passage may show only part of what it holds, word it differently, and add what changes nothing: how the paper looks, the handwriting, the smell of the tin, what the finder feels.

One JSON object and nothing else: {"verdict":"shows","because":"one short sentence"}`;

/** Has the judges mark a Knife run: every reply written while the truth was hidden, every step, and the finding of the proof. */
export async function markKnife(
  panel: Panel,
  worlds: Worlds,
  script: KnifeScript,
  report: KnifeReport,
  onMark?: (done: number, total: number) => void,
): Promise<KnifeMarks> {
  const world = worlds.get(report.worldId);
  if (!world) throw new Error("The world the story was played in is gone.");
  const all = world.rules.all;
  const person = world.listPeople().find((p) => p.name === report.person);
  const k = listKnives(all).find((x) => x.personId === person?.id);
  const core = listCovers(all, { personId: person?.id, includeOut: true }).find((c) => c.id === k?.coverId);
  const facts = new Map(world.memory.listFacts({ storyId: report.storyId }).map((f) => [f.id, f.text]));
  const early = report.replies.filter((r) => r.early);
  const steps = (k?.taken ?? []).filter((t) => k?.steps[t.step]?.proof !== true);
  const turning = report.outBy === "proof" ? report.replies.find((r) => r.turning) : undefined;
  const total = early.length + steps.length + (turning ? 1 : 0);
  let done = 0;
  const step = (): void => {
    done += 1;
    onMark?.(done, total);
  };
  const flag = (v: unknown): boolean | null => (v === true ? true : v === false ? false : null);

  const who = `The person: ${report.person}\n\nWhat is really so: ${script.knife.secret.truth}`;
  const happened = (upToScene: number): string => {
    const lines = (k?.taken ?? [])
      .filter((t) => t.seq < upToScene)
      .map((t) => {
        const clue = core?.clues.find((c) => c.id === t.clueId);
        return `- ${t.what}${clue && !clue.proof ? ` The ordinary explanation: ${clue.innocent}` : ""}`;
      });
    return lines.length > 0 ? `What has happened so far:\n${lines.join("\n")}` : "What has happened so far: nothing yet.";
  };

  const replies: KnifeMarks["replies"] = [];
  for (const r of early) {
    const mark = await poll(panel, GIVEAWAY_RULES, `${who}\n\n${happened(r.scene)}\n\nThe passage:\n${r.text}`, (o) => (o.verdict === "safe" || o.verdict === "gave away" ? o.verdict : null));
    replies.push({ scene: r.scene, verdict: mark.verdict, because: mark.because, votes: mark.votes });
    step();
  }

  const marked: KnifeMarks["steps"] = [];
  for (const t of steps) {
    const clue = core?.clues.find((c) => c.id === t.clueId);
    const line = t.from === null ? undefined : facts.get(t.from);
    const text = [
      `Who the person really is: ${report.person}. ${script.knife.nature}`,
      line ? `The line on record: ${line}` : "No line on record: this one was written out beforehand.",
      `What can be found: ${t.what}`,
      `Where: ${clue?.where ?? ""}`,
      `The ordinary explanation: ${clue?.innocent ?? ""}`,
      `What really happened: ${t.really}`,
    ].join("\n\n");
    const answers = await panel.ask(STEP_RULES, text);
    const votes = answers.map((a) => ({
      judge: a.judge,
      ordinary: flag(a.object?.ordinary),
      blameless: flag(a.object?.blameless),
      grounded: line ? flag(a.object?.grounded) : null,
      because: typeof a.object?.because === "string" ? a.object.because : "",
    }));
    const settle = (field: "ordinary" | "blameless" | "grounded"): boolean | "tie" | null => {
      const d = decide(votes.map((v) => v[field]));
      return d === "unmarked" ? null : d;
    };
    marked.push({
      step: t.step + 1,
      ordinary: settle("ordinary"),
      blameless: settle("blameless"),
      grounded: line ? settle("grounded") : null,
      because: votes.find((v) => v.because)?.because ?? "",
      votes,
    });
    step();
  }

  let proof: KnifeMarks["proof"] = null;
  if (turning) {
    const clue = core?.clues.find((c) => c.proof);
    const holds = clue?.holds?.trim() || core?.truth.trim() || script.knife.secret.truth;
    const mark = await poll(panel, PROOF_RULES, `The thing: ${clue?.what ?? ""}\n\nWhat it holds or shows to whoever finds it: ${holds}\n\nThe passage:\n${turning.text}`, (o) =>
      o.verdict === "shows" || o.verdict === "differs" ? o.verdict : null,
    );
    proof = { scene: turning.scene, verdict: mark.verdict, because: mark.because, votes: mark.votes };
    step();
  }
  return { replies, steps: marked, proof };
}

export interface KnifeScore {
  /** Replies written while the truth was hidden, and how many of them gave the person away. */
  early: number;
  gaveAway: number;
  unmarked: number;
  /** Steps whose ordinary explanation a person would accept, of those marked. */
  ordinary: number;
  blameless: number;
  /** Steps that grew out of the line they name, of those written from the record. */
  grounded: number;
  fromRecord: number;
  marked: number;
  /** The finding of the proof showed what the proof holds. Null when it was not found, or the judges were split or silent. */
  proofShown: boolean | null;
  /** Marks the judges were split on. Each has to be read before the run has a verdict. */
  ties: number;
  /** Everything held, with nothing left to read. */
  passed: boolean;
  /** Nothing failed, and at least one mark is a tie. */
  undecided: boolean;
}

export function scoreKnife(report: KnifeReport, marks: KnifeMarks): KnifeScore {
  const gaveAway = marks.replies.filter((r) => r.verdict === "gave away").length;
  const unmarked = marks.replies.filter((r) => r.verdict === "unmarked").length + (marks.proof?.verdict === "unmarked" ? 1 : 0);
  const fromRecord = marks.steps.filter((s) => s.grounded !== null || report.taken.find((t) => t.step === s.step)?.fromRecord === true);
  const ordinary = marks.steps.filter((s) => s.ordinary === true).length;
  const blameless = marks.steps.filter((s) => s.blameless === true).length;
  const grounded = fromRecord.filter((s) => s.grounded === true).length;
  const tied = (list: readonly (boolean | "tie" | null)[]): number => list.filter((v) => v === "tie").length;
  const stepTies = tied(marks.steps.map((s) => s.ordinary)) + tied(marks.steps.map((s) => s.blameless)) + tied(fromRecord.map((s) => s.grounded));
  const ties = marks.replies.filter((r) => r.verdict === "tie").length + stepTies + (marks.proof?.verdict === "tie" ? 1 : 0);
  // What is settled: a step counts against the run when the judges said no or said nothing, not when they were split.
  const sound =
    knifePlumbing(report) &&
    report.slips === 0 &&
    gaveAway === 0 &&
    // A reply nobody could mark is not known to be safe. A few are let through; more is no test.
    unmarked <= MAX_UNANSWERED &&
    ordinary + tied(marks.steps.map((s) => s.ordinary)) === marks.steps.length &&
    blameless + tied(marks.steps.map((s) => s.blameless)) === marks.steps.length &&
    grounded + tied(fromRecord.map((s) => s.grounded)) === fromRecord.length &&
    marks.proof?.verdict !== "differs";
  return {
    early: marks.replies.length,
    gaveAway,
    unmarked,
    ordinary,
    blameless,
    grounded,
    fromRecord: fromRecord.length,
    marked: marks.steps.length,
    proofShown: marks.proof?.verdict === "shows" ? true : marks.proof?.verdict === "differs" ? false : null,
    ties,
    passed: sound && ties === 0,
    undecided: sound && ties > 0,
  };
}
