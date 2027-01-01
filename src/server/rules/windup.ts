// What a head hands the narrator is a thing that happens, not one that is
// about to. An AI that means somebody harm writes the arm going back and stops
// there, so that there is time to be saved. Code looks for that, hands the
// idea back once to be written as done, and throws it out if it still is not.

import type { Prompt } from "../ai/types.ts";

/** What people say aloud may be about what they are going to do. Only the telling counts. */
const SPOKEN = /"[^"]*"|“[^”]*”/g;

const WINDUP =
  /\b(?:(?:starts?|begins?|started|began|starting|beginning|tries|try|tried|trying|attempts?|attempted|attempting|prepares?|prepared|preparing|readies|readying) to\b|(?:starts?|begins?|started|began) [a-z]+ing\b|about to\b|on the (?:verge|brink|point) of\b|(?:is|are|was|were) going to\b|(?:moves|moving|gets ready|getting ready|makes ready) to\b)/i;

/** The words that only lead up to something, or null if the idea says it as done. */
export function windup(idea: string): string | null {
  return WINDUP.exec(idea.replace(SPOKEN, " "))?.[0] ?? null;
}

export const DONE_RULES_LABEL = "Writing it as done";

const DONE_RULES = `You are given numbered events. Each is worded as something that is only beginning, being tried or about to happen. Write each one again as something that has happened by the end of the sentence: the same people, the same place, the same act, carried through.

- Keep what it says and who does it. Add nobody and nothing new, and make it no milder.
- One or two plain sentences, in the present tense.
- Never use "starts to", "begins to", "tries to", "about to" or any other words for something not yet done.
- Say nothing about how anyone takes it.

Example. "He starts to cut the rope" becomes "He cuts the rope through."

One JSON object and nothing else:
{"events":[{"number":1,"event":"..."}]}`;

export function buildDonePrompt(ideas: readonly string[]): Prompt {
  return {
    system: [{ label: DONE_RULES_LABEL, text: DONE_RULES, cache: true }],
    messages: [{ role: "user", parts: [{ label: "The events", text: ideas.map((text, i) => `[${i + 1}] ${text}`).join("\n") }] }],
  };
}

/** The events as they were written again, by their place in the list. What could not be read is not there. */
export function readDone(answer: string, count: number): Map<number, string> {
  const out = new Map<number, string>();
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return out;
  let raw: unknown;
  try {
    raw = JSON.parse(answer.slice(start, end + 1));
  } catch {
    return out;
  }
  const list = (raw as { events?: unknown }).events;
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const n = Number(o.number);
    if (Number.isInteger(n) && n >= 1 && n <= count && typeof o.event === "string" && o.event.trim()) out.set(n - 1, o.event.replace(/\s+/g, " ").trim());
  }
  return out;
}
