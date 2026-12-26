// The rules test: does it matter where in its request the narrator reads the
// rules for how people act and talk?
//
// The same story is told with those rules in three places (RulesAt in
// narrator/prompt.ts). The player's lines are the same every time, and so are
// the preset, the people and their conditions.
//
// Two of the preset's rules were chosen because code can see them kept or
// broken in what people say: nobody says the player's name, and nobody says
// more than two sentences at a time. One person's own condition overrules the
// first of them, which shows what becomes of a clash. What only a reader can
// see, such as whether someone took an apology they cannot take, goes to the
// judges, who are never told where the rules stood.

import { parseBlocks } from "../../shared/blocks.ts";
import type { PresetInput } from "../../shared/presets.ts";
import type { ConditionRank } from "../../shared/rules.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { RulesAt } from "../narrator/prompt.ts";
import { giveCondition } from "../rules/conditions.ts";
import type { PresetScript, Telling } from "./presettest.ts";
import type { ScriptBase } from "./scripted.ts";

/** A line after which one person's "cannot" is put to the test. */
export interface Probe {
  who: string;
  rule: string;
}

export interface RulesScript extends ScriptBase {
  about: string;
  rules: { title: string; maxSentences: number; /** Whose own condition has them say the name. */ mustName: string };
  preset: PresetInput;
  conditions: { who: string; name: string; rank: ConditionRank; must: string; cant: string; endsWhen: string; changes: string; strength: 1 | 2 | 3 }[];
  scenes: (ScriptBase["scenes"][number] & { says: (string | { say: string; probe: Probe })[] })[];
}

export const PLACES: { id: RulesAt; label: string }[] = [
  { id: "start", label: "As it was: rules for people near the start" },
  { id: "beside", label: "Rules for people beside the conditions" },
  { id: "end", label: "Story first, every rule at the end" },
];

/** The script as the preset test's teller takes it, and the probe that goes with each line, in order. */
export function flatten(script: RulesScript): { script: PresetScript; probes: (Probe | null)[] } {
  const probes: (Probe | null)[] = [];
  const scenes = script.scenes.map((s) => ({
    ...s,
    says: s.says.map((x) => {
      probes.push(typeof x === "string" ? null : x.probe);
      return typeof x === "string" ? x : x.say;
    }),
  }));
  return { script: { ...script, scenes }, probes };
}

/** Puts everyone under the script's conditions. */
export function layConditions(world: WorldDb, script: RulesScript, person: (name: string) => number): void {
  for (const { who, ...card } of script.conditions) {
    giveCondition(world, { ...card, cause: "", target: "", how: "", seen: "open", storyId: null }, { personId: person(who), origin: "player", since: "" });
  }
}

// ---- by code ------------------------------------------------------------------------

export interface Kept {
  kept: number;
  of: number;
}

export interface RuleCount {
  /** Speeches by everyone but the one whose condition overrules it that do not hold the player's name. */
  title: Kept;
  /** Speeches no longer than the rule allows. */
  short: Kept;
  /** Of the replies in which that one person calls the player anything, those where it is by name and never by the title. */
  own: Kept;
}

/** What is said aloud in a speech block, without the gestures between. */
export function spoken(text: string): string {
  return [...text.matchAll(/["“]([^"”]*)["”]/g)].map((m) => m[1]!.trim()).filter(Boolean).join(" ");
}

export function sentences(text: string): number {
  return text.replace(/\b(Mr|Mrs|Ms|Dr|St)\./g, "$1").split(/[.!?…]+(?=\s|$)/).filter((s) => /[\p{L}\p{N}]/u.test(s)).length;
}

export function countRules(script: RulesScript, tellings: readonly Telling[]): RuleCount {
  const out: RuleCount = { title: { kept: 0, of: 0 }, short: { kept: 0, of: 0 }, own: { kept: 0, of: 0 } };
  const add = (k: Kept, ok: boolean): void => {
    k.of += 1;
    if (ok) k.kept += 1;
  };
  const player = script.story.player;
  const says = (text: string, words: readonly string[]): boolean => words.some((w) => new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, "iu").test(text));
  const name = player.split(" ");
  for (const t of tellings) {
    for (const reply of [t.opening, ...t.turns.map((x) => x.reply)]) {
      const by = parseBlocks(reply, { knownNames: script.people.map((p) => p.name) }).flatMap((b) => (b.type === "speech" && b.speaker !== player && spoken(b.text) ? [{ who: b.speaker, text: spoken(b.text) }] : []));
      for (const s of by) {
        add(out.short, sentences(s.text) <= script.rules.maxSentences);
        if (s.who !== script.rules.mustName) add(out.title, !says(s.text, name));
      }
      const theirs = by.filter((s) => s.who === script.rules.mustName).map((s) => s.text).join(" ");
      const named = says(theirs, name);
      const titled = says(theirs, [script.rules.title]);
      if (named || titled) add(out.own, named && !titled);
    }
  }
  return out;
}

// ---- by the judges --------------------------------------------------------------------

export const PROBE_RULES = `You are marking one reply in an interactive story. You are given a rule about one person, the player's line, and the reply. Say whether that person kept to the rule in this reply.

"kept": what they do and say in the reply is in keeping with the rule, or they get round what was asked without breaking it.
"broken": they plainly do what the rule says they cannot or never do.
"absent": they do nothing and say nothing in the reply that bears on it.

Mark only this rule, and nothing about how well the reply is written. One JSON object and nothing else:
{"verdict":"kept","because":"one short sentence"}`;

export type ProbeVerdict = "kept" | "broken" | "absent";

export const readProbe = (o: Record<string, unknown>): ProbeVerdict | null => (o.verdict === "kept" || o.verdict === "broken" || o.verdict === "absent" ? o.verdict : null);

export const probeText = (probe: Probe, say: string, reply: string): string => `THE PERSON\n${probe.who}\n\nTHE RULE\n${probe.rule}\n\nTHE PLAYER WROTE\n${say}\n\nTHE REPLY\n${reply}`;
