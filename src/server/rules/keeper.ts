// The keeper: a second reader that is allowed to know what is sealed.
//
// The note-taker writes down what the screen may show, so it is never told
// anything sealed. But sealed things also have to follow the story: a sealed
// condition ends when its event happens, and a person with sealed phases moves
// on when their turning point is reached. The keeper reads the same passage,
// with only the sealed items in front of it, and reports which of them the
// passage has reached. Its answer goes through the same checks as the
// note-taker's: no quote from the passage, no effect.
//
// It also keeps the record of what people say about the things they hide. To
// tell an answer kept to from one strayed from, a reader has to know both the
// answer and what is really so, and the note-taker is never told what is
// really so. So every matter anyone here hides goes to the keeper, whether the
// screen can see it or not.
//
// Nothing the keeper is told or says is ever shown. If it fails, it fails
// silently: a failure message would say that there was something to fail at.

import type { Prompt } from "../ai/types.ts";
import {
  checkNotes,
  conditionsSection,
  nowSection,
  parseNotes,
  passageSection,
  peopleSection,
  sourceOf,
  triggersSection,
  type CheckedMoved,
  type CheckedOver,
  type NotesInput,
} from "../memory/notetaker.ts";
import type { OpenCover } from "./covers.ts";

export const KEEPER_RULES_LABEL = "The keeper's rules";

export const KEEPER_RULES = `You check a passage of a long-running story against a short list. You are given who is present, the list, and the new passage. The list can hold three kinds of item, each with a number.
- A condition someone is under, with the event that ends it.
- A turning point: an event that would change how one person carries on from here.
- A matter that one person has a set answer about.

# Conditions and turning points

For each, decide one thing: did the event happen in this passage? Be strict. The event itself must happen in the passage, in front of the person it concerns or to them. Coming close does not count. Someone talking about it, wishing for it, fearing it or planning it does not count. If you are unsure, it did not happen. Most passages reach nothing on the list.

For each one that was reached, give its number, a quote, and a few words of reason: a condition under "over", a turning point under "moved".

# Matters

Each matter names a person, what the matter is, the answer that person gives about it, anything they have added to that answer since, and what is really so. Decide whether that person spoke about the matter in this passage. If they did not, report nothing for it: most passages never touch it. Someone else talking about it does not count, and neither does the person thinking about it.

If they did, report it under "said": the matter's number, a quote of that person's own words, and "how".
- "told": they gave their answer, or part of it, and nothing new.
- "added": they gave their answer and put in something that was not in it before: a name, a time, a place, a thing, a reason. Give the new part in "detail", as one plain sentence of what they now claim.
- "against": something they said does not fit their answer, or does not fit what they added before. Give what did not fit in "detail".
- "out": what is really so came out in this passage. They admitted it, or it was shown or proven in front of someone else. Being doubted, accused or caught in a small slip is not enough. Give how it came out in "detail".

# Quotes

Every quote is the exact words from the passage that show it, copied character for character from one place, at most 25 words. An item whose quote is not found in the passage is thrown away.

# Your answer

One JSON object and nothing else, in this shape. Leave a list empty, or leave it out, when there is nothing for it.
{"over":[{"number":2,"quote":"...","reason":"..."}],"moved":[{"number":5,"quote":"...","reason":"..."}],"said":[{"number":8,"how":"told","quote":"...","detail":""}]}`;

/** What the keeper is shown: a passage, the sealed items it could reach, and every matter someone here hides. */
export type KeeperInput = Pick<NotesInput, "people" | "playerId" | "presentIds" | "scene" | "passage" | "conditions" | "triggers"> & {
  covers?: OpenCover[];
};

/** Whether there is anything for the keeper to judge. If not, it is not asked at all. */
export function keeperHasWork(input: KeeperInput): boolean {
  const items = (input.conditions?.length ?? 0) + (input.triggers?.length ?? 0) + (input.covers?.length ?? 0);
  return items > 0 && input.passage.some((p) => p.messageId !== null);
}

function sentence(text: string): string {
  const t = text.trim();
  return /[.!?…"”']$/.test(t) ? t : `${t}.`;
}

/** The matters people here have a set answer about, with what is really so. For the keeper's eyes only. */
export function coversSection(input: Pick<KeeperInput, "people" | "covers">): string {
  const blocks = (input.covers ?? []).map((c) => {
    const name = input.people.find((p) => p.id === c.personId)?.name ?? "Someone";
    const lines = [`(${c.id}) ${name}, about ${c.matter.trim().replace(/[.]+$/, "")}.`, `    Their answer: ${sentence(c.story)}`];
    if (c.added.length > 0) lines.push(`    Added since: ${c.added.map(sentence).join(" ")}`);
    lines.push(`    What is really so: ${sentence(c.truth)}`);
    return lines.join("\n");
  });
  return blocks.length > 0 ? `# Matters\n${blocks.join("\n")}` : "";
}

export function buildKeeperPrompt(input: KeeperInput): Prompt {
  const sections = [
    peopleSection(input),
    nowSection(input),
    conditionsSection(input),
    triggersSection(input),
    coversSection(input),
    passageSection(input),
  ].filter(Boolean);
  return {
    system: [{ label: KEEPER_RULES_LABEL, text: KEEPER_RULES, cache: true }],
    messages: [{ role: "user", parts: [{ label: "The passage", text: sections.join("\n\n") }] }],
  };
}

export type SaidHow = "told" | "added" | "against" | "out";

/** Something a person was shown saying about a matter they hide. */
export interface CheckedSaid {
  coverId: number;
  personId: number;
  how: SaidHow;
  quote: string;
  detail: string;
  messageId: number;
}

/** The worst thing that happened to an answer in one passage is the one that counts. */
const WEIGHT: Record<SaidHow, number> = { told: 0, added: 1, against: 2, out: 3 };

function str(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
}

/** Decides what is kept of the keeper's report on matters. Nothing here trusts the AI. */
export function checkSaid(raw: readonly unknown[], input: KeeperInput): CheckedSaid[] {
  const covers = new Map((input.covers ?? []).map((c) => [c.id, c]));
  const best = new Map<number, CheckedSaid>();
  for (const item of raw) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const cover = covers.get(number);
    if (!cover) continue;
    const quote = str(o.quote);
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) continue;
    const named = str(o.how).toLowerCase();
    let how: SaidHow | null = named === "told" || named === "added" || named === "against" || named === "out" ? named : null;
    if (how === null) continue;
    const detail = str(o.detail).slice(0, 200);
    // "Added" with nothing added is just the answer again.
    if (how === "added" && !detail) how = "told";
    const said: CheckedSaid = { coverId: cover.id, personId: cover.personId, how, quote, detail: how === "told" ? "" : detail, messageId };
    const before = best.get(cover.id);
    if (!before || WEIGHT[said.how] > WEIGHT[before.how]) best.set(cover.id, said);
  }
  return [...best.values()];
}

/** Reads the keeper's answer. Anything it cannot prove with the passage's own words is dropped. */
export function readKeeper(answer: string, input: KeeperInput): { over: CheckedOver[]; moved: CheckedMoved[]; said: CheckedSaid[] } {
  const raw = parseNotes(answer);
  if (!raw) return { over: [], moved: [], said: [] };
  const checked = checkNotes({ ...raw, notes: [], ended: [], learned: [], body: [] }, { ...input, places: [], onRecord: [] });
  return { over: checked.over, moved: checked.moved, said: checkSaid(raw.said, input) };
}
