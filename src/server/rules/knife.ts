// The slow-burn Knife: one person's secret, run by the app from start to end.
//
// It is made of things the app already has. A sealed thing the person hides,
// with the answer they give instead (covers.ts). Sealed phases, the first of
// which is the mask (phases.ts). And a ladder of steps: things that happen
// off the page, each worse than the last, each leaving something that can be
// found, with an ordinary explanation (C43). The last step is proof.
//
// What the Knife adds is the running of it, so that nobody has to hold the
// narrator's hand:
//
//   1. Pace. A step is taken when a scene ends and enough scenes have passed
//      since the last one. Code counts; no AI decides when.
//   2. Material. A step that is not written out beforehand is written, when
//      its time comes, from what the story has on record: it must point at a
//      line on record that gives this person a reason. With no such line, no
//      step is taken. Nothing is made up out of the air.
//   3. The mask. The phases move by count, not by anyone's judgement: a
//      middle phase begins when enough of what the person did has been found,
//      and the last one only when the truth is out. Nothing but proof, or
//      the person's own words, brings the truth out.
//
// The narrator is never told any of it. It is told what can be found, where,
// and its ordinary explanation, when the time comes; and it is told the phase
// the person is in, like any other. Everything here is sealed.

import { edited } from "../edited.ts";
import { MAX_PHASES, type CoverCard, type LiarSkill, type PhaseCard } from "../../shared/rules.ts";
import type { Prompt } from "../ai/types.ts";
import type { Ledger } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { checkCovers, checkSkill, listCovers, plant, setCovers, type CoverState } from "./covers.ts";
import { listArcs, movePhase, setArc } from "./phases.ts";

const KNIFE = "knife";
const STEP = "knife_step";

export const MAX_STEPS = 8;

/** A step written out in full. */
export interface WrittenStep {
  /** What the player's character can see, find or hear. */
  what: string;
  /** Where it is, or where it comes from. */
  where: string;
  /** The ordinary explanation. Empty for proof. */
  innocent: string;
  /** What really happened. Never shown. */
  really: string;
  /** What a question about it would be about, in words that give nothing away. */
  matter: string;
  /** What the person says if asked about it. */
  answer: string;
  /** For proof: what it holds or shows to whoever finds it. Left out, the app writes it from what was done. */
  holds?: string;
}

export interface KnifeStep {
  /** What sort of thing happens at this step, in general terms. */
  kind: string;
  /** It reaches the player's character by itself. Otherwise it waits where it is. */
  comes: boolean;
  /** The last rung: it has no ordinary explanation, and finding it brings the truth out. */
  proof: boolean;
  /** Written out beforehand. Null: written from the story's record when its time comes. */
  fixed: WrittenStep | null;
}

export interface KnifeInput {
  /** Who the person really is and what they do about it. For the app's eyes only. */
  nature: string;
  /** The thing they hide above all, and what they say instead. */
  secret: CoverCard;
  skill: LiarSkill;
  /** Who they are, in order. The first is the mask; the last is what is under it. */
  phases: Omit<PhaseCard, "movesOnWhen">[];
  /** For each phase between the first and the last: how many of their doings must have been found before it begins. */
  crackAt: number[];
  steps: KnifeStep[];
  /** How many scenes pass between one step and the next. */
  gap: number;
}

interface KnifeBody {
  nature: string;
  coverId: number;
  arcId: number | null;
  crackAt: number[];
  steps: KnifeStep[];
  gap: number;
  /** For each story that existed when the Knife was set: the scene it was in. */
  from: Record<string, number>;
}

interface StepBody {
  /** Index into the Knife's steps. */
  step: number;
  clueId: number;
  storyId: number;
  /** The number of the scene whose end it was taken at. */
  seq: number;
  /** The scene that had just begun. Taking that scene back takes the step back. */
  scene: number;
  what: string;
  really: string;
  /** The line on record it grew out of, if it was written from the record. */
  from: number | null;
}

/** A Knife as the engine sees it. Nothing in here may reach a screen. */
export interface KnifeState extends KnifeBody {
  id: number;
  personId: number;
  taken: StepBody[];
}

function clean(text: unknown, max: number): string {
  return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function checkWritten(raw: Partial<WrittenStep> | null | undefined, proof: boolean, which: string): WrittenStep {
  const w: WrittenStep = {
    what: clean(raw?.what, 300),
    where: clean(raw?.where, 160),
    innocent: proof ? "" : clean(raw?.innocent, 300),
    really: clean(raw?.really, 400),
    matter: proof ? "" : clean(raw?.matter, 160),
    answer: proof ? "" : clean(raw?.answer, 400),
  };
  if (proof && clean(raw?.holds, 900)) w.holds = clean(raw?.holds, 900);
  if (!w.what) throw new UserError(`${which} needs to say what is found.`);
  if (!w.where) throw new UserError(`${which} needs to say where it is found.`);
  if (!w.really) throw new UserError(`${which} needs to say what really happened.`);
  if (!proof && !w.innocent) throw new UserError(`${which} needs an ordinary explanation. Only proof has none.`);
  if (!proof && (!w.matter || !w.answer)) throw new UserError(`${which} needs to say what a question about it would be about, and what the person answers.`);
  return w;
}

/** Checks a Knife that came from outside and puts it in shape. Throws in plain words if it cannot be used. */
export function checkKnife(raw: KnifeInput): KnifeInput {
  const nature = clean(raw?.nature, 800);
  if (!nature) throw new UserError("A Knife needs to say who the person really is and what they do about it.");
  const [secret] = checkCovers([raw?.secret]);
  if (!secret) throw new UserError("A Knife needs the thing the person hides.");
  const phases = Array.isArray(raw?.phases) ? raw.phases : [];
  if (phases.length < 2) throw new UserError("A Knife needs at least two phases: the mask, and what is under it.");
  if (phases.length > MAX_PHASES) throw new UserError(`A Knife can have at most ${MAX_PHASES} phases.`);
  const crackAt = (Array.isArray(raw?.crackAt) ? raw.crackAt : []).map((n) => Math.trunc(Number(n)));
  if (crackAt.length !== phases.length - 2) {
    throw new UserError("A Knife needs one number for each phase between the first and the last: how many of their doings must be found before it begins.");
  }
  if (crackAt.some((n, i) => !(n >= 1) || (i > 0 && n < crackAt[i - 1]!))) {
    throw new UserError("Those numbers must be 1 or more, and must not go down.");
  }
  const steps = Array.isArray(raw?.steps) ? raw.steps : [];
  if (steps.length < 1) throw new UserError("A Knife needs at least one step.");
  if (steps.length > MAX_STEPS) throw new UserError(`A Knife can have at most ${MAX_STEPS} steps.`);
  const checked = steps.map((s, i): KnifeStep => {
    const which = `Step ${i + 1}`;
    const kind = clean(s?.kind, 300);
    if (!kind) throw new UserError(`${which} needs to say what sort of thing happens.`);
    const proof = s?.proof === true;
    return { kind, comes: s?.comes === true, proof, fixed: s?.fixed ? checkWritten(s.fixed, proof, which) : null };
  });
  // The mask breaks only after proof, so proof there must be, and nothing comes after it.
  if (checked.at(-1)?.proof !== true) throw new UserError("The last step of a Knife must be proof. Without it the truth could never come out.");
  if (checked.slice(0, -1).some((s) => s.proof)) throw new UserError("Only the last step can be proof. Once it is found there is nothing left to hide.");
  const gap = Math.trunc(Number(raw?.gap));
  return {
    nature,
    secret: { matter: secret.matter, truth: secret.truth, because: secret.because, story: secret.story, admits: secret.admits },
    skill: checkSkill(raw?.skill),
    phases: phases.map((p) => ({ name: clean(p?.name, 40), wants: clean(p?.wants, 240), does: clean(p?.does, 400), ifAsked: clean(p?.ifAsked, 240) })),
    crackAt,
    steps: checked,
    gap: gap >= 1 && gap <= 10 ? gap : 2,
  };
}

/** Every Knife in play. Through this door only: the open one has none. */
export function listKnives(all: Ledger): KnifeState[] {
  return all.list<KnifeBody>(KNIFE).map((e) => ({
    ...e.body,
    id: e.id,
    personId: e.personId ?? 0,
    taken: all
      .list<StepBody>(STEP, { refId: e.id })
      .map((s) => s.body)
      .sort((a, b) => a.step - b.step),
  }));
}

/** Take a person's Knife away, with everything it had set in motion. */
export function removeKnife(world: WorldDb, personId: number): boolean {
  const all = world.rules.all;
  const mine = listKnives(all).filter((k) => k.personId === personId);
  for (const k of mine) {
    all.remove(k.coverId);
    all.remove(k.id);
  }
  if (mine.length === 0) return false;
  // The lesser things it wrote along the way, and its phases.
  for (const c of listCovers(all, { personId, includeOut: true })) if (c.sealed && c.minor) all.remove(c.id);
  for (const k of mine) if (k.arcId !== null) all.remove(k.arcId);
  return true;
}

/**
 * Give a person a Knife, replacing the one they had. Everything it writes is
 * sealed. If the person has phases written by hand, those stay and the Knife
 * runs without phases of its own: `phases` then comes back false.
 */
export function setKnife(world: WorldDb, personId: number, raw: KnifeInput): { knifeId: number; phases: boolean } {
  const person = world.getPerson(personId);
  if (!person) throw new UserError("That person isn't in this world.", 404);
  if (person.role === "player") throw new UserError(`${person.name} is a character you play. A Knife is for someone else.`);
  const input = checkKnife(raw);
  const all = world.rules.all;
  return world.db.transaction(() => {
    removeKnife(world, personId);
    const cover = setCovers(world, personId, [input.secret], input.skill, { byHand: false })[0];
    if (!cover) throw new UserError("The thing they hide could not be written.");
    const last = input.phases.length - 1;
    const phases: PhaseCard[] = input.phases.map((p, i) => ({
      ...p,
      // Never read by anyone: these phases move by count. It is filled in so the record explains itself.
      movesOnWhen: i === last ? "" : i === last - 1 ? "The truth about them is out." : `${input.crackAt[i]} of the things they did have been found.`,
    }));
    const arc = setArc(world, personId, phases, { byHand: false });
    const from: Record<string, number> = {};
    for (const s of world.listStories({ sealed: "all" })) from[String(s.id)] = world.currentScene(s.id)?.seq ?? 1;
    const body: KnifeBody = { nature: input.nature, coverId: cover.id, arcId: arc?.id ?? null, crackAt: input.crackAt, steps: input.steps, gap: input.gap, from };
    const knifeId = all.add({ kind: KNIFE, personId, sealed: true, body });
    return { knifeId, phases: arc !== null };
  });
}

/** Take back the steps taken when a scene began that has itself been taken back. */
export function untakeSteps(all: Ledger, sceneId: number): void {
  for (const e of all.list<StepBody>(STEP)) if (e.body.scene === sceneId) all.remove(e.id);
}

function coverOf(all: Ledger, k: KnifeState): CoverState | undefined {
  return listCovers(all, { personId: k.personId, includeOut: true }).find((c) => c.id === k.coverId);
}

/**
 * The step a Knife takes now that a scene of this story has ended, if one is
 * due: the person is part of this story, the truth is not out, there is a
 * step left, and enough scenes have passed since the last.
 */
export function dueStep(world: WorldDb, k: KnifeState, storyId: number, endedSeq: number): { index: number; step: KnifeStep } | null {
  if (!world.storyCastIds(storyId).includes(k.personId)) return null;
  const cover = coverOf(world.rules.all, k);
  if (!cover || cover.out !== null) return null;
  const index = k.taken.length;
  const step = k.steps[index];
  if (!step) return null;
  const mine = k.taken.filter((t) => t.storyId === storyId);
  // Scenes ended since the last step, or since the Knife was set.
  const passed = mine.length > 0 ? endedSeq - mine.at(-1)!.seq : endedSeq - (k.from[String(storyId)] ?? 1) + 1;
  return passed >= k.gap ? { index, step } : null;
}

/** Take a step: plant what it leaves to be found, and what the person says about it. */
export function takeStep(
  world: WorldDb,
  k: KnifeState,
  index: number,
  written: WrittenStep,
  at: { storyId: number; endedSeq: number; sceneId: number; from: number | null },
): boolean {
  const step = k.steps[index];
  if (!step || k.taken.some((t) => t.step === index)) return false;
  const w = checkWritten(written, step.proof, "The step");
  const all = world.rules.all;
  // Proof ties what was done before to this person. The narrator knows none
  // of it, so the proof carries it: what is really so, what the thing itself
  // is, and each thing done by their hand. Otherwise the narrator would have
  // to make up what is in the box, and the story would be held to that.
  const sentence = (t: string): string => (/[.!?]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
  const holds = !step.proof ? "" : w.holds || [coverOf(all, k)?.truth ?? "", w.really, ...k.taken.map((t) => t.really)].filter((t) => t.trim()).map(sentence).join(" ").slice(0, 900);
  const planted = plant(
    all,
    k.coverId,
    { what: w.what, where: w.where, innocent: w.innocent, proof: step.proof, comes: step.comes, ...(holds ? { holds } : {}) },
    step.proof ? null : { matter: w.matter, truth: w.really, story: w.answer },
    at.sceneId,
  );
  if (!planted) return false;
  const body: StepBody = { step: index, clueId: planted.clueId, storyId: at.storyId, seq: at.endedSeq, scene: at.sceneId, what: w.what, really: w.really, from: at.from };
  all.add({ kind: STEP, personId: k.personId, storyId: at.storyId, refId: k.id, sealed: true, body });
  return true;
}

/**
 * Move the mask where the count says it should be. A middle phase begins when
 * enough of what the person did has been found; the last, only when the truth
 * is out. Called after a reply's finds are written down, and bound to that
 * reading, so Undo takes it back.
 */
export function moveMasks(world: WorldDb, m: { runId: number; sceneId: number; at: string; ignoreRuns: ReadonlySet<number> }): void {
  const all = world.rules.all;
  for (const k of listKnives(all)) {
    if (k.arcId === null) continue;
    const arc = listArcs(world, all, { personId: k.personId, ignoreRuns: m.ignoreRuns }).find((a) => a.id === k.arcId);
    const cover = listCovers(all, { personId: k.personId, includeOut: true, ignoreRuns: m.ignoreRuns }).find((c) => c.id === k.coverId);
    if (!arc || !cover) continue;
    const last = arc.phases.length - 1;
    const found = cover.clues.filter((c) => c.found !== null).length;
    const target = cover.out !== null ? last : Math.min(last - 1, k.crackAt.filter((n) => found >= n).length);
    const standing = Math.max(arc.current, arc.next?.to ?? 0);
    if (target <= standing) continue;
    movePhase(world, all, arc.id, {
      to: target,
      reason: cover.out !== null ? "The truth is out." : `${found} found.`,
      quote: "",
      origin: "knife",
      sceneId: m.sceneId,
      at: m.at,
      runId: m.runId,
      ignoreRuns: m.ignoreRuns,
    });
  }
}

/** The ids of the phase sets that a Knife moves. Nobody else may move them. */
export function knifeArcIds(all: Ledger): Set<number> {
  return new Set(listKnives(all).flatMap((k) => (k.arcId === null ? [] : [k.arcId])));
}

/** How a Knife stands, in numbers only. This is all that may ever be printed about one. */
export interface KnifeCount {
  person: string;
  steps: number;
  taken: number;
  found: number;
  out: boolean;
  phase: number;
  phases: number;
}

export function countKnives(world: WorldDb): KnifeCount[] {
  const all = world.rules.all;
  return listKnives(all).map((k) => {
    const cover = coverOf(all, k);
    const arc = k.arcId === null ? undefined : listArcs(world, all, { personId: k.personId }).find((a) => a.id === k.arcId);
    return {
      person: world.getPerson(k.personId)?.name ?? "Someone",
      steps: k.steps.length,
      taken: k.taken.length,
      found: cover?.clues.filter((c) => c.found !== null).length ?? 0,
      out: cover?.out != null,
      phase: (arc?.current ?? 0) + 1,
      phases: arc?.phases.length ?? 0,
    };
  });
}

// ---- writing a step from the record -------------------------------------------------

export const HAND_RULES_LABEL = "The hand's rules";

export const HAND_RULES = `You plan one thing that happens off the page in a long-running story. Nobody in the story knows who one person really is. You are told who they are and what they do about it, what sort of thing happens next, what has happened by their hand before, and what the story has on record. You write the one concrete thing that happens now. Your answer is never shown to anyone: a narrator who does not know the truth will be told only what can be found and its ordinary explanation.

# It grows out of the record

Pick one line on record that gives this person, being who they really are, a reason to act: someone or something that got in the way, gave offence, came too close, took attention, or could give them away. Give that line's number in "from". What happens must happen to the people or things that line names. If no line on record gives a reason, answer {"nothing":true}. Do not invent a reason, a person or a grievance that the record does not hold. Waiting costs nothing.

# What you write

- "what": what the player's character can see, find or hear, in one or two plain sentences, using names from the record. It is the result, never the doing: something missing, changed, broken, someone hurt or gone, word of it from a third person. Nothing in it points at who did it or why.
- "where": the place, person or thing it is found at, or the person or place word of it comes from, in a few words, using names from the record.
- "innocent": the ordinary explanation anyone would give for it. It must be believable by itself and fit everything in "what". People would say it without thinking twice.
- "really": what actually happened, in one or two sentences.
- "matter": what a question about it would be about, in words that give nothing away, such as "what became of Piet Oduya's boat".
- "answer": what this person says if asked about it: short and ordinary, in keeping with the ordinary explanation, with no more concern than they would really show.

It is a different kind of thing from everything listed as done before, and no worse than the step asks for.

When you are told the step is proof, it is the one thing that cannot be explained away: a thing kept, written, hidden or left behind that ties what was done before to this person. Then "innocent", "matter" and "answer" are "", and "from" may be 0. Add "holds": what it holds or shows to whoever finds it, in two to four plain sentences, naming this person and each thing listed as done before. The narrator will be given exactly that when the thing is found, and must not have to make any of it up.

A line on record marked as someone's word shows only that they said it. Who said it, and to whom, can be a reason. What it claims has not been shown to be so: nothing happens on the strength of the claim alone.

# Your answer

One JSON object and nothing else:
{"from":12,"what":"...","where":"...","innocent":"...","really":"...","matter":"...","answer":"...","holds":""}
or {"nothing":true}`;

export interface HandInput {
  person: string;
  nature: string;
  /** What they hide above all. */
  truth: string;
  step: { kind: string; proof: boolean; comes: boolean };
  /** What their hand has done before in this world. */
  done: { what: string; really: string }[];
  /** What the story has on record, newest last. `word`: the name of the person a line rests on, when the story only showed it said. */
  record: { number: number; text: string; word?: string }[];
  scene: { place: string; storyTime: string };
}

export function buildHandPrompt(input: HandInput): Prompt {
  const sections = [
    `# The person\n${input.person}. ${input.nature}\nWhat they hide above all: ${input.truth}`,
    `# What happens next\n${input.step.kind}\n${input.step.proof ? "This step is proof." : "This step is not proof: it needs an ordinary explanation."} ${
      input.step.comes ? "It reaches the player's character by itself, as word or as something seen." : "It waits where it is until the player's character comes across it."
    }`,
    `# Done before\n${input.done.length > 0 ? input.done.map((d) => `- ${d.really} (What could be found: ${d.what})`).join("\n") : "Nothing yet."}`,
    `# Where the story is\nPlace: ${input.scene.place || "not given"}. Time: ${input.scene.storyTime || "not given"}.`,
    `# On record\n${input.record.length > 0 ? input.record.map((r) => `[${r.number}] ${r.text}${r.word ? ` (only ${r.word}'s word)` : ""}`).join("\n") : "Nothing yet."}`,
  ];
  return {
    system: [{ label: HAND_RULES_LABEL, text: edited("hand", HAND_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The step", text: sections.join("\n\n") }] }],
  };
}

/**
 * Reads what the hand wrote. Null when it wrote nothing usable: no step is
 * taken then, and it is asked again when the next scene ends. Nothing here
 * trusts the AI: a step that does not point at a line it was shown is refused.
 */
export function readHand(answer: string, input: HandInput): { written: WrittenStep; from: number | null } | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let o: Record<string, unknown>;
  try {
    const v: unknown = JSON.parse(answer.slice(start, end + 1));
    if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
    o = v as Record<string, unknown>;
  } catch {
    return null;
  }
  if (o.nothing === true) return null;
  const from = typeof o.from === "number" ? o.from : Number(o.from);
  const grounded = input.record.some((r) => r.number === from);
  if (!grounded && !input.step.proof) return null;
  try {
    const written = checkWritten(o as Partial<WrittenStep>, input.step.proof, "The step");
    return { written, from: grounded ? from : null };
  } catch {
    return null;
  }
}
