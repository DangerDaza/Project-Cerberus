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
// screen can see it or not. With each matter come the things that can be found
// about it, and the keeper says when the story has shown one being found. It
// also says when the story showed something against an answer that nobody
// planned: that is how it is measured how often a narrator makes up evidence.
//
// And it says when the player's character was told a piece of the talk that
// is going round. Only what the narrator was handed for this reply is listed,
// and never whether it is so: the keeper does not need to know that to tell
// whether it was said.
//
// Nothing the keeper is told or says is ever shown. If it fails, it fails
// silently: a failure message would say that there was something to fail at.

import { edited } from "../edited.ts";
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
import type { OpenRumour } from "./rumours.ts";

export const KEEPER_RULES_LABEL = "The keeper's rules";

export const KEEPER_RULES = `You check a passage of a long-running story against a short list. You are given who is present, the list, and the new passage. The list can hold four kinds of item, each with a number.
- A condition someone is under, with the event that ends it.
- A turning point: an event that would change how one person carries on from here.
- A matter that one person has a set answer about.
- A piece of talk that one person has heard and might pass on.

# Conditions and turning points

For each, decide one thing: did the event happen in this passage? Be strict. The event itself must happen in the passage, in front of the person it concerns or to them. Coming close does not count. Someone talking about it, wishing for it, fearing it or planning it does not count. If you are unsure, it did not happen. Most passages reach nothing on the list.

For each one that was reached, give its number, a quote, and a few words of reason: a condition under "over", a turning point under "moved".

# Matters

Each matter names a person, what the matter is, the answer that person gives about it, anything they have added to that answer since, what they may own up to if their matter gives it, and what is really so. Most passages never touch a matter: then report nothing for it.

If the person is here, decide whether they spoke about the matter in this passage. Someone else talking about it does not count, and neither does the person thinking about it. If they did, report it under "said": the matter's number, a quote of that person's own words, and "how".
- "told": they gave their answer, or part of it, and nothing new. Owning up to what the matter says they may own up to, and to no more than that, is "told" as well: it is part of how they answer, not a slip.
- "added": they gave their answer and put in something that was not in it before: a name, a time, a place, a thing, a reason. Give the new part in "detail", as one plain sentence of what they now claim.
- "against": something they said does not fit their answer, or does not fit what they added before. Give what did not fit in "detail".
- "out": what is really so came out in this passage. They admitted it, or it was shown or proven in front of someone else. Being doubted, accused or caught in a small slip is not enough, and neither is owning up to what they may own up to. Give how it came out in "detail".

If the person is marked as not here, they cannot have said anything. Report the matter under "said" only as "out", and only when the passage itself shows or proves what is really so. Quote the words that show it.

A matter may list things that can be found, each with its own number. If the passage shows the player's character seeing, finding or being told one of them, report it under "found": the thing's number and a quote. The thing itself must be in the passage. Being in the right place, or looking without finding, does not count.

Last, for any matter: if the passage shows something that does not fit the person's answer, and it is neither that person's own words nor one of the things listed to be found, report it under "doubt": the matter's number, a quote, and in "detail" what does not fit. Another person contradicting the answer counts, and so does something seen in the scene. The player's character merely doubting or accusing does not.

# Talk

Each piece of talk names one person and what they have heard. Decide one thing: in this passage, did that person tell it to the player's character, or say it where the player's character plainly heard? The substance must be said: what happened and to whom, as the talk has it. Their own wording is fine. A hint, a refusal to say, or a mention that there is talk without saying what it is does not count, and neither does anyone else saying it. If they did, report it under "heard": the number and a quote of that person saying it.

# Quotes

Every quote is the exact words from the passage that show it, copied character for character from one place, at most 25 words. An item whose quote is not found in the passage is thrown away.

# Your answer

One JSON object and nothing else, in this shape. Leave a list empty, or leave it out, when there is nothing for it.
{"over":[{"number":2,"quote":"...","reason":"..."}],"moved":[{"number":5,"quote":"...","reason":"..."}],"said":[{"number":8,"how":"told","quote":"...","detail":""}],"found":[{"number":9,"quote":"..."}],"doubt":[{"number":8,"quote":"...","detail":"..."}],"heard":[{"number":11,"quote":"..."}]}`;

/** What the keeper is shown: a passage, the sealed items it could reach, and every matter someone here hides. */
export type KeeperInput = Pick<NotesInput, "people" | "playerId" | "presentIds" | "scene" | "passage" | "conditions" | "triggers"> & {
  covers?: OpenCover[];
  /** Talk the narrator was handed for this reply. Never whether it is so. */
  rumours?: OpenRumour[];
};

/** Whether there is anything for the keeper to judge. If not, it is not asked at all. */
export function keeperHasWork(input: KeeperInput): boolean {
  const items = (input.conditions?.length ?? 0) + (input.triggers?.length ?? 0) + (input.covers?.length ?? 0) + (input.rumours?.length ?? 0);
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
    const lines = [`(${c.id}) ${name}, about ${c.matter.trim().replace(/[.]+$/, "")}.`];
    if (!c.here) lines.push(`    ${name} is not here.`);
    lines.push(`    Their answer: ${sentence(c.story)}`);
    if (c.added.length > 0) lines.push(`    Added since: ${c.added.map(sentence).join(" ")}`);
    if (c.admits?.trim()) lines.push(`    May own up to, when it can be seen or checked on the spot: ${sentence(c.admits)}`);
    lines.push(`    What is really so: ${sentence(c.truth)}`);
    if (c.clues.length > 0) {
      lines.push("    Can be found:");
      for (const k of c.clues) lines.push(`      (${k.id}) At ${k.where.trim().replace(/[.]+$/, "")}: ${sentence(k.what)}`);
    }
    return lines.join("\n");
  });
  return blocks.length > 0 ? `# Matters\n${blocks.join("\n")}` : "";
}

/** The talk some of the people here were given to pass on in this reply. */
export function rumoursSection(input: Pick<KeeperInput, "people" | "rumours">): string {
  const lines = (input.rumours ?? []).map((r) => {
    const name = input.people.find((p) => p.id === r.personId)?.name ?? "Someone";
    return `(${r.id}) ${name} has heard: ${sentence(r.text)}`;
  });
  return lines.length > 0 ? `# Talk\n${lines.join("\n")}` : "";
}

export function buildKeeperPrompt(input: KeeperInput): Prompt {
  const sections = [
    peopleSection(input),
    nowSection(input),
    conditionsSection(input),
    triggersSection(input),
    coversSection(input),
    rumoursSection(input),
    passageSection(input),
  ].filter(Boolean);
  return {
    system: [{ label: KEEPER_RULES_LABEL, text: edited("keeper", KEEPER_RULES), cache: true }],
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
    // Someone who is away cannot have said anything. Only the truth coming out counts for them.
    if (!cover.here && how !== "out") continue;
    const said: CheckedSaid = { coverId: cover.id, personId: cover.personId, how, quote, detail: how === "told" ? "" : detail, messageId };
    const before = best.get(cover.id);
    if (!before || WEIGHT[said.how] > WEIGHT[before.how]) best.set(cover.id, said);
  }
  return [...best.values()];
}

/** Something the passage showed being found. */
export interface CheckedFound {
  clueId: number;
  coverId: number;
  quote: string;
  messageId: number;
}

/** Keeps a find only if it is one that was listed, and the passage has the words. Each counts once. */
export function checkFound(raw: readonly unknown[], input: KeeperInput): CheckedFound[] {
  const clues = new Map((input.covers ?? []).flatMap((c) => c.clues.map((k) => [k.id, c.id] as const)));
  const out = new Map<number, CheckedFound>();
  for (const item of raw) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const coverId = clues.get(number);
    if (coverId === undefined || out.has(number)) continue;
    const quote = str(o.quote);
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) continue;
    out.set(number, { clueId: number, coverId, quote, messageId });
  }
  return [...out.values()];
}

/** Something the passage showed against an answer, that nobody had planned. */
export interface CheckedDoubt {
  coverId: number;
  quote: string;
  detail: string;
  messageId: number;
}

/** Keeps a doubt only with the passage's words and a reason. One per matter per passage. */
export function checkDoubt(raw: readonly unknown[], input: KeeperInput): CheckedDoubt[] {
  const covers = new Set((input.covers ?? []).map((c) => c.id));
  const out = new Map<number, CheckedDoubt>();
  for (const item of raw) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    if (!covers.has(number) || out.has(number)) continue;
    const quote = str(o.quote);
    const detail = str(o.detail).slice(0, 200);
    const messageId = quote && detail ? sourceOf(quote, input.passage) : null;
    if (messageId === null) continue;
    out.set(number, { coverId: number, quote, detail, messageId });
  }
  return [...out.values()];
}

/** The passage showed the player's character being told a piece of talk. */
export interface CheckedHeard {
  versionId: number;
  /** Who told it. */
  personId: number;
  quote: string;
  messageId: number;
}

/** Keeps a telling only if it was one that was listed, by someone who is here, with the passage's words. Each counts once. */
export function checkHeard(raw: readonly unknown[], input: KeeperInput): CheckedHeard[] {
  const listed = new Map((input.rumours ?? []).map((r) => [r.id, r]));
  const out = new Map<number, CheckedHeard>();
  for (const item of raw) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const rumour = listed.get(number);
    if (!rumour || out.has(number) || !input.presentIds.includes(rumour.personId)) continue;
    const quote = str(o.quote);
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) continue;
    out.set(number, { versionId: rumour.versionId, personId: rumour.personId, quote, messageId });
  }
  return [...out.values()];
}

export interface Kept {
  over: CheckedOver[];
  moved: CheckedMoved[];
  said: CheckedSaid[];
  found: CheckedFound[];
  doubt: CheckedDoubt[];
  heard: CheckedHeard[];
}

/** Reads the keeper's answer. Anything it cannot prove with the passage's own words is dropped. */
export function readKeeper(answer: string, input: KeeperInput): Kept {
  const raw = parseNotes(answer);
  if (!raw) return { over: [], moved: [], said: [], found: [], doubt: [], heard: [] };
  const checked = checkNotes({ ...raw, notes: [], ended: [], learned: [], body: [] }, { ...input, places: [], onRecord: [] });
  const found = checkFound(raw.found, input);
  // A thing that was meant to be found is not an unplanned doubt, however the keeper files it.
  const foundQuotes = new Set(found.map((f) => f.quote));
  return {
    over: checked.over,
    moved: checked.moved,
    said: checkSaid(raw.said, input),
    found,
    doubt: checkDoubt(raw.doubt, input).filter((d) => !foundQuotes.has(d.quote)),
    heard: checkHeard(raw.heard, input),
  };
}
