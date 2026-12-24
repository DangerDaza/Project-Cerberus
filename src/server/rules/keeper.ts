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
  triggersSection,
  type CheckedMoved,
  type CheckedOver,
  type NotesInput,
} from "../memory/notetaker.ts";

export const KEEPER_RULES_LABEL = "The keeper's rules";

export const KEEPER_RULES = `You check a passage of a long-running story against a short list of events. For each event on the list you decide one thing: did it happen in this passage?

You are given who is present, the list, and the new passage. The list has two kinds of item, each with a number.
- A condition someone is under, with the event that ends it.
- A turning point: an event that would change how one person carries on from here.

Be strict. The event itself must happen in the passage, in front of the person it concerns or to them. Coming close does not count. Someone talking about it, wishing for it, fearing it or planning it does not count. If you are unsure, it did not happen. Most passages reach nothing on the list.

For each item that was reached, give its number, a quote, and a few words of reason. The quote is the exact words from the passage that show it, copied character for character from one place, at most 25 words. An item whose quote is not found in the passage is thrown away.

# Your answer

One JSON object and nothing else, in this shape. Leave a list empty, or leave it out, when there is nothing for it.
{"over":[{"number":2,"quote":"...","reason":"..."}],"moved":[{"number":5,"quote":"...","reason":"..."}]}`;

/** What the keeper is shown: a passage, and only the sealed items it could reach. */
export type KeeperInput = Pick<NotesInput, "people" | "playerId" | "presentIds" | "scene" | "passage" | "conditions" | "triggers">;

/** Whether there is anything for the keeper to judge. If not, it is not asked at all. */
export function keeperHasWork(input: KeeperInput): boolean {
  return (input.conditions?.length ?? 0) + (input.triggers?.length ?? 0) > 0 && input.passage.some((p) => p.messageId !== null);
}

export function buildKeeperPrompt(input: KeeperInput): Prompt {
  const sections = [peopleSection(input), nowSection(input), conditionsSection(input), triggersSection(input), passageSection(input)].filter(Boolean);
  return {
    system: [{ label: KEEPER_RULES_LABEL, text: KEEPER_RULES, cache: true }],
    messages: [{ role: "user", parts: [{ label: "The passage", text: sections.join("\n\n") }] }],
  };
}

/** Reads the keeper's answer. Anything it cannot prove with the passage's own words is dropped. */
export function readKeeper(answer: string, input: KeeperInput): { over: CheckedOver[]; moved: CheckedMoved[] } {
  const raw = parseNotes(answer);
  if (!raw) return { over: [], moved: [] };
  const checked = checkNotes({ ...raw, notes: [], ended: [], learned: [], body: [] }, { ...input, places: [], onRecord: [] });
  return { over: checked.over, moved: checked.moved };
}
