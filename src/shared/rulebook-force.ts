// A roll the narrator calls for is rolled there and then (docs/rulebook.md R152).
//
// The narrator can call for one in two ways, and both end as the same request:
//
//   - with a tool call, where its AI service knows them (ROLL_TOOL);
//   - with one <check ...> line in its words, which any AI can write.
//
// Nothing here touches the page or the server.

import { readCheckTag, withoutCheckTag, type RawAsk } from "./rulebook-play.ts";
import { withoutFightTag } from "./rulebook-call.ts";
import { withoutGoodsTags } from "./rulebook-goods.ts";

/** How many rolls in a row the narrator may call for before the player has a turn again. */
export const ROLLS_IN_A_ROW = 3;

const WHOLE_TAG = /<check\b[^>]*?(?:\/>|>[\s\S]*?<\/check\s*>)/gi;

/**
 * Where the first request for a roll that can be read ends, and whether
 * anything of the story was written after it. What was written past it was
 * written without the roll, so it is not part of the story.
 */
export function firstCheck(text: string): { end: number; ask: RawAsk; past: boolean } | null {
  for (const m of text.matchAll(WHOLE_TAG)) {
    const ask = readCheckTag(m[0]);
    if (!ask) continue;
    const end = m.index + m[0].length;
    // Another line for the app, whole or half written, is not story.
    const rest = withoutCheckTag(withoutFightTag(withoutGoodsTags(text.slice(end))));
    return { end, ask, past: rest.trim() !== "" };
  }
  return null;
}

const quoted = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v) : "").replace(/["<>\s]+/g, " ").trim();

/** A tool call as the line it stands for, so that everything after it is one way and not two. */
export function checkTagOf(input: Record<string, unknown>): string {
  const attr = (name: string, v: string): string => (v ? ` ${name}="${v}"` : "");
  const lean = quoted(input.edge).toLowerCase();
  return `<check${attr("who", quoted(input.who))}${attr("ability", quoted(input.ability))}${attr("skill", quoted(input.skill))}${attr("tool", quoted(input.tool))}${attr("difficulty", quoted(input.difficulty))}${
    quoted(input.kind).toLowerCase() === "save" ? ' save="yes"' : ""
  }${attr("against", quoted(input.against))}${lean === "advantage" || lean === "disadvantage" ? `${attr("edge", lean)}${attr("because", quoted(input.because))}` : ""}>${quoted(input.reason)}</check>`;
}
