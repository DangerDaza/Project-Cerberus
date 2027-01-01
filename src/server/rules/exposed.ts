// What somebody does when what they hide comes out.
//
// It is decided when the secret is written, while nobody in the story is there
// to be hurt by it. When the truth comes out, code takes the line as it stands
// and the narrator is told that it has happened. No head thinks about it and
// no dice are thrown. An AI is asked one thing only: whether the story has
// already made the first line impossible, and then whether it has the second.

import type { CoverCard } from "../../shared/rules.ts";
import type { Prompt } from "../ai/types.ts";
import type { Entry, Ledger } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { isMystery } from "./truth.ts";

export interface Exposed {
  coverId: number;
  personId: number;
  name: string;
  matter: string;
  truth: string;
  /** What they do, in the order it was written: the first, and what they do if that can't happen any more. */
  lines: string[];
}

/** What one hidden thing leads to now that it is out, or null if nothing was written for it. */
export function exposedOf(world: WorldDb, coverId: number): Exposed | null {
  // A sealed one is left alone, all but a mystery's answer: that is nobody's secret any more once it is out.
  const entry = (isMystery(world, coverId) ? world.rules.all : world.rules.open).get<CoverCard>(coverId, "cover");
  const person = entry?.live && entry.personId !== null ? world.getPerson(entry.personId) : undefined;
  if (!entry || !person) return null;
  const lines = [entry.body.does, entry.body.orElse].filter((l): l is string => typeof l === "string" && l.trim() !== "");
  return lines.length === 0 ? null : { coverId, personId: person.id, name: person.name, matter: entry.body.matter, truth: entry.body.truth, lines };
}

/** What came out in one reading of a reply, and has something that follows from it. */
export function cameOut(world: WorldDb, runId: number): Exposed[] {
  const ledger: Ledger = world.rules.all;
  return ledger
    .list("cover_out")
    .filter((e: Entry<unknown>) => e.runId === runId && e.refId !== null && (!e.sealed || isMystery(world, e.refId)))
    .flatMap((e) => exposedOf(world, e.refId!) ?? []);
}

export const STILL_RULES_LABEL = "What can still happen";

const STILL_RULES = `You are given what is true in a story now, its newest passage, and one or two numbered events that have not been told yet. For each event, say whether it could still have happened by now, going by what the story has established.

- "no" only when the story has made it impossible: someone it needs is dead or far away, a thing it needs is gone or already used up, or it has happened already.
- Unlikely, cruel, unwelcome or sudden is not impossible. Say "yes".
- When nothing you are given settles it, say "yes".

One JSON object and nothing else:
{"1":"yes","2":"no"}`;

export function buildStillPrompt(x: Exposed, now: { facts: string[]; place: string; passage: string }): Prompt {
  const text = [
    `# Where the story stands\nPlace: ${now.place.trim() || "not given"}.`,
    `# What is true\n${now.facts.map((f) => `- ${f}`).join("\n") || "Nothing on record."}`,
    `# The newest passage\n${now.passage}`,
    `# The events\n${x.lines.map((l, i) => `[${i + 1}] ${x.name}: ${l}`).join("\n")}`,
  ].join("\n\n");
  return { system: [{ label: STILL_RULES_LABEL, text: STILL_RULES, cache: true }], messages: [{ role: "user", parts: [{ label: "The moment", text }] }] };
}

/** The first line that can still happen, by its place in the list, or null when none can. An answer that can't be read rules nothing out. */
export function firstStill(answer: string, count: number): number | null {
  for (let i = 0; i < count; i++) {
    const said = new RegExp(`"?${i + 1}"?\\s*:\\s*"?(yes|no|true|false)`, "i").exec(answer)?.[1]?.toLowerCase();
    if (said !== "no" && said !== "false") return i;
  }
  return null;
}
