// The note-taker: after each reply an AI reads the new passage and writes down
// what must not be forgotten. This file holds what it is told, and the checks
// its answer has to pass. The AI writes; the app decides what is kept.
//
// The one check that matters most: every note must quote words that are really
// in the message. A note that cannot show its source is thrown away.

import { formatStoryTime } from "../../shared/time.ts";
import type { Fact } from "../../shared/types.ts";
import type { Prompt } from "../ai/types.ts";
import { cleanFoundBy, containsQuote, flatten } from "./words.ts";

export const NOTE_RULES_LABEL = "The note-taker's rules";
export const ACCOUNT_RULES_LABEL = "The scene account rules";

// The examples in these rules are about people who are in no world that ships
// with the app and in no test story. An example that is also a fact the long
// memory test plants would let the test pass by being told the answer.
export const NOTE_RULES = `You keep the record for a long-running story. After each exchange you read the new passage and write down what a careful reader would need to remember weeks later, so that the storyteller never contradicts it.

You are given who is in the world, who is present, what is already on record, and the new passage. Write notes only from the new passage.

# What is worth a note

- One concrete thing that is now true or that happened: who, what, and where or when if the passage says so. Write "Hanne Lund's grey cat Pilot has not come home since the night of the storm", not "Hanne is worried".
- It must make sense read alone a month from now. Use names. Never write "he", "she", "they", "the neighbour" or "the player".
- It must be something the story could later get wrong: a name, how two people are related, a promise, a debt, a plan with a day or time, an injury, a death, where someone or something is, who holds an object, a secret someone told, a rule of the place.
- Where something is, who has it, what is owed and what state a thing is in can change later. Write such a note in the present tense with no day or time in its text: "Piet Oduya's boat is tied up at the east jetty", not "... was tied up at the east jetty on Tuesday evening". If the passage gives a time, it goes in "since". A note with the day written into it can never be ended.
- A passing mood, the weather, small talk, and anything already on record are not notes.
- Never note that a feeling grew, a bond deepened or tension rose. If a feeling matters, note the act or the words that showed it.
- Do not summarise the passage. If nothing new was established, return no notes. Most passages give zero to three.

# The player's character

The player's lines are marked with the character's name. What the character does, happens. What the character says about the past or the world is a claim until the narrator confirms it: note it as "<name> said that ...". If the character later says that it has changed, end the earlier line and note the new one.

# Every note needs proof

- "quote": the exact words from the passage that establish it, copied character for character from one place, at most 25 words. A note whose quote is not found in the passage is thrown away.
- "about": the names of the people and places it is about, spelled as in the lists you are given. A new name is allowed if the passage introduces it.
- "knows": who learns it from this passage. Write "present" if it was said or done openly in front of everyone present. Otherwise list the names of those who heard or saw it. Write [] if no character knows it, for example when only the narration states it.
- "since": when it became true in story time, only if the passage gives a day or time other than now. Otherwise "".
- "asked_as": two to six single, everyday words that someone might use when asking about this later, and that are not in the note. Think of the question, not the answer. For "Piet Oduya's boat is tied up at the east jetty" write ["keeps","moored","docked","harbour"]. For "Hanne Lund's brother Jory drowned two winters ago" write ["family","sibling","died","death","alive"]. The note is found again by its words, and a question seldom uses the words of its answer.

# Ending something on record

If the passage shows that a line on record is no longer true, end it: give its number, the quote that shows it, and a few words of reason. Then, if there is a new state, write it as a new note. A line about where something is, who has it, what is owed or what state a thing is in ends as soon as the passage shows that it changed, even if the line has a day written into it and was true on that day. Never end a line only because it was not mentioned.

# Someone finding out

If the passage shows someone learning a line that is already on record, because they were told, shown or saw it, do not write the line again. Give its number, the names of those who now know, and the quote that shows it.

# Your answer

One JSON object and nothing else, in this shape. Leave a list empty when there is nothing for it.
{"notes":[{"text":"...","about":["..."],"knows":"present","since":"","asked_as":["..."],"quote":"..."}],"ended":[{"number":12,"quote":"...","reason":"..."}],"learned":[{"number":7,"who":["..."],"quote":"..."}]}`;

export const ACCOUNT_RULES = `You keep the record for a long-running story. A scene has just ended. Write the account of it that will stand in for the scene's full text from now on. The storyteller will read your account instead of the scene, so whatever you leave out is forgotten.

Write plain prose in the past tense, 80 to 200 words, shorter for a short scene. Cover, in order: where and when it was and who was there; what each person did and said that mattered; anything promised, owed, given, taken, hidden or revealed; how it ended and what was left unfinished.

Use names, not pronouns, the first time someone appears in each sentence. Keep exact names, numbers, days and times. Do not judge, explain feelings or hint at what comes next. Add nothing that is not in the scene.

Answer with the account only.`;

/** One piece of a passage, kept with the message it came from so a quote can be traced. */
export interface PassagePiece {
  kind: "player" | "narrator" | "event";
  /** Null for events, which cannot be quoted. */
  messageId: number | null;
  text: string;
}

export interface NotesInput {
  people: { id: number; name: string }[];
  places: string[];
  playerId: number;
  presentIds: number[];
  scene: { seq: number; place: string; storyTime: string };
  /** Open facts that may bear on the passage, to avoid repeats and to allow endings. */
  onRecord: Fact[];
  passage: PassagePiece[];
}

function nameOf(input: { people: { id: number; name: string }[] }, id: number): string {
  return input.people.find((p) => p.id === id)?.name ?? "";
}

export function renderPassage(pieces: PassagePiece[], playerName: string): string {
  const out: string[] = [];
  for (const p of pieces) {
    const text = p.text.trim();
    if (!text) continue;
    if (p.kind === "player") out.push(`<player name="${playerName}">\n${text}\n</player>`);
    else if (p.kind === "narrator") out.push(`<narrator>\n${text}\n</narrator>`);
    else out.push(`<event>${text}</event>`);
  }
  return out.join("\n");
}

function sceneNow(input: { scene: NotesInput["scene"] }, present: string): string {
  const bits = [`Scene ${input.scene.seq}.`];
  if (input.scene.place.trim()) bits.push(`Place: ${input.scene.place.trim()}.`);
  if (input.scene.storyTime.trim()) bits.push(`Time: ${formatStoryTime(input.scene.storyTime)}.`);
  bits.push(`Present: ${present || "nobody"}.`);
  return bits.join(" ");
}

export function buildNotesPrompt(input: NotesInput): Prompt {
  const playerName = nameOf(input, input.playerId) || "The player's character";
  const people = input.people.map((p) => `- ${p.name}${p.id === input.playerId ? " (the player's character)" : ""}`).join("\n");
  const present = input.presentIds
    .map((id) => nameOf(input, id))
    .filter(Boolean)
    .join(", ");
  const record =
    input.onRecord.length > 0
      ? input.onRecord.map((f) => `[${f.id}] ${f.text}`).join("\n")
      : "Nothing yet.";
  const sections = [
    `# People in this world\n${people || "Nobody yet."}`,
    input.places.length > 0 ? `# Places\n${input.places.map((p) => `- ${p}`).join("\n")}` : "",
    `# Now\n${sceneNow(input, present)}`,
    `# Already on record\n${record}`,
    `# The new passage\nIn the narrator's text, a paragraph that starts with a name in square brackets is that person speaking.\n<passage>\n${renderPassage(input.passage, playerName)}\n</passage>`,
  ].filter(Boolean);
  return {
    system: [{ label: NOTE_RULES_LABEL, text: NOTE_RULES, cache: true }],
    messages: [{ role: "user", parts: [{ label: "The passage", text: sections.join("\n\n") }] }],
  };
}

export function buildAccountPrompt(input: {
  people: { id: number; name: string }[];
  playerId: number;
  presentAtStart: number[];
  scene: { seq: number; place: string; storyTime: string };
  passage: PassagePiece[];
}): Prompt {
  const playerName = nameOf(input, input.playerId) || "The player's character";
  const present = input.presentAtStart
    .map((id) => nameOf(input, id))
    .filter(Boolean)
    .join(", ");
  const text = [
    `# The scene\n${sceneNow(input, present)}`,
    `The player's character is ${playerName}. In the narrator's text, a paragraph that starts with a name in square brackets is that person speaking.`,
    `<scene>\n${renderPassage(input.passage, playerName)}\n</scene>`,
  ].join("\n\n");
  return {
    system: [{ label: ACCOUNT_RULES_LABEL, text: ACCOUNT_RULES, cache: true }],
    messages: [{ role: "user", parts: [{ label: "The scene", text }] }],
  };
}

// ---- reading the answer ----------------------------------------------------------

export interface RawNotes {
  notes: unknown[];
  ended: unknown[];
  learned: unknown[];
}

/** Finds the JSON object in an answer, whatever was wrapped around it. Null if there is none. */
export function parseNotes(answer: string): RawNotes | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  const body = answer.slice(start, end + 1);
  for (const candidate of [body, body.replace(/,\s*([}\]])/g, "$1")]) {
    try {
      const v: unknown = JSON.parse(candidate);
      if (typeof v !== "object" || v === null || Array.isArray(v)) continue;
      const o = v as Record<string, unknown>;
      const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
      return { notes: list(o.notes), ended: list(o.ended), learned: list(o.learned) };
    } catch {
      // Try the next form.
    }
  }
  return null;
}

export interface CheckedNote {
  text: string;
  about: string[];
  aboutIds: number[];
  knowerIds: number[];
  since: string;
  /** Words it is also found by, beyond its own. */
  foundBy: string[];
  quote: string;
  messageId: number;
}

export interface CheckedEnding {
  factId: number;
  quote: string;
  reason: string;
  messageId: number;
}

export interface CheckedLearned {
  factId: number;
  personIds: number[];
  quote: string;
  messageId: number;
}

export interface Checked {
  notes: CheckedNote[];
  endings: CheckedEnding[];
  learned: CheckedLearned[];
  rejected: { text: string; reason: string }[];
}

const MAX_NOTES = 8;
const MAX_TEXT = 300;

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function names(v: unknown): string[] {
  if (typeof v === "string") return v.trim() ? [v.trim()] : [];
  if (!Array.isArray(v)) return [];
  return v.map(str).filter(Boolean);
}

/** The message a quote is really in, or null if it is in none. */
function sourceOf(quote: string, passage: PassagePiece[]): number | null {
  for (const p of passage) {
    if (p.messageId !== null && containsQuote(p.text, quote)) return p.messageId;
  }
  return null;
}

/** Decides which of the note-taker's notes are kept. Nothing here trusts the AI. */
export function checkNotes(raw: RawNotes, input: NotesInput): Checked {
  const byName = new Map(input.people.map((p) => [flatten(p.name), p.id]));
  const idOf = (name: string): number | undefined => byName.get(flatten(name));
  const known = new Set(input.onRecord.map((f) => flatten(f.text)));
  // A line on record that was read from this very passage: a new note with the
  // same quote is the same note again, however it is worded.
  const inPassage = new Set(input.passage.map((p) => p.messageId).filter((id): id is number => id !== null));
  const knownQuotes = new Set(
    input.onRecord
      .filter((f) => f.source?.messageId != null && inPassage.has(f.source.messageId) && f.source.quote.trim())
      .map((f) => flatten(f.source!.quote)),
  );
  const open = new Map(input.onRecord.map((f) => [f.id, f]));
  const onRecord = new Map(input.onRecord.map((f) => [f.id, f]));
  const out: Checked = { notes: [], endings: [], learned: [], rejected: [] };

  for (const item of raw.notes) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const text = str(o.text);
    const quote = str(o.quote);
    if (!text) continue;
    const reject = (reason: string): void => {
      out.rejected.push({ text, reason });
    };
    if (out.notes.length >= MAX_NOTES) {
      reject("Too many notes for one reply. Only the first eight are kept.");
      continue;
    }
    if (text.length > MAX_TEXT) {
      reject("Too long to be one fact.");
      continue;
    }
    if (!quote) {
      reject("It gave no quote to show where it came from.");
      continue;
    }
    const messageId = sourceOf(quote, input.passage);
    if (messageId === null) {
      reject("Its quote is not in the message.");
      continue;
    }
    const flat = flatten(text);
    if (known.has(flat) || knownQuotes.has(flatten(quote))) {
      reject("Already on record.");
      continue;
    }
    known.add(flat);

    const about = names(o.about);
    const aboutIds = about.map(idOf).filter((id): id is number => id !== undefined);
    const knows = o.knows;
    const knowerIds =
      typeof knows === "string" && flatten(knows) === "present"
        ? [...input.presentIds]
        : names(knows)
            .map(idOf)
            .filter((id): id is number => id !== undefined);
    out.notes.push({
      text,
      about,
      aboutIds: [...new Set(aboutIds)],
      knowerIds: [...new Set(knowerIds)],
      since: str(o.since),
      foundBy: cleanFoundBy(names(o.asked_as), `${text} ${about.join(" ")}`),
      quote,
      messageId,
    });
  }

  for (const item of raw.ended) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const fact = open.get(number);
    const quote = str(o.quote);
    const label = fact ? `No longer true: ${fact.text}` : `No longer true: line ${String(o.number)}`;
    if (!fact) {
      out.rejected.push({ text: label, reason: "That line was not on the record it was shown." });
      continue;
    }
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) {
      out.rejected.push({ text: label, reason: "Its quote is not in the message." });
      continue;
    }
    open.delete(number);
    out.endings.push({ factId: fact.id, quote, reason: str(o.reason), messageId });
  }

  for (const item of raw.learned) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const fact = onRecord.get(number);
    const quote = str(o.quote);
    const who = names(o.who);
    const label = fact ? `${who.join(", ") || "Someone"} found out: ${fact.text}` : `Someone found out line ${String(o.number)}`;
    if (!fact) {
      out.rejected.push({ text: label, reason: "That line was not on the record it was shown." });
      continue;
    }
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) {
      out.rejected.push({ text: label, reason: "Its quote is not in the message." });
      continue;
    }
    const personIds = [
      ...new Set(
        who
          .map(idOf)
          .filter((id): id is number => id !== undefined)
          .filter((id) => !fact.knowerIds.includes(id)),
      ),
    ];
    if (personIds.length > 0) out.learned.push({ factId: fact.id, personIds, quote, messageId });
  }
  return out;
}
