// A spell or a healing that happens in the story is really cast (docs/rulebook.md R173).
//
// The narrator calls for it where it is cast, in one of two ways that end as
// the same line:
//
//   <spell who="Sarah" name="Cure Wounds" at="Bob" />
//
//   - with a tool call, where its AI service knows them (SPELL_TOOL);
//   - with that line in its words, which any AI can write. Several people who
//     cast at the same time are several lines.
//
// Beside spells the same line calls for the other things that mend somebody:
// Lay On Hands, a potion of healing, and first aid. Harm that comes to people
// outside a fight is called for in the same way, with a line of its own (R174):
//
//   <harm at="Bob" by="a falling beam" how="deadly" save="Dexterity" />
//
// A rest is called for the same way (R176):
//
//   <rest kind="long" who="Bob, Sarah" hour="21:30" />
//
// Nothing here touches the page or the server.

import { withoutGoodsTags } from "./rulebook-goods.ts";
import { firstCheck } from "./rulebook-force.ts";
import { harmOf, type RawHarmCall } from "./rulebook-harm.ts";
import { restOf, type RawRestCall } from "./rulebook-rest.ts";

export interface RawSpellCall {
  /** Who casts it. Empty for the player's own character. */
  who: string;
  name: string;
  /** Whom it is for, as the narrator names them. */
  at: string[];
  /** What the spell has its caster choose, if it does: Command's word, Guidance's skill. */
  choice: string;
}

/** Whatever a reply can call for with such a line. */
export type RawCall = RawSpellCall | RawHarmCall | RawRestCall;

/** How many one reply may call for. */
export const SPELLS_AT_ONCE = 6;

const SPELL_TAG = /<(spell|harm|rest)\b[^>]*?(?:\/>|>(?:[^<]*<\/\1\s*>)?)/gi;
/** One the narrator has begun and not finished, at the very end of what it has written so far. */
const HALF_TAG = /<(?:s(?:p(?:e(?:l(?:l(?:\b[^>]*)?)?)?)?)?|h(?:a(?:r(?:m(?:\b[^>]*)?)?)?)?|r(?:e(?:s(?:t(?:\b[^>]*)?)?)?)?)?$/i;

/** A reply without any call for a spell in it, finished or half written. */
export function withoutSpellTags(text: string): string {
  if (!text.includes("<")) return text;
  const kept = text.replace(SPELL_TAG, "").replace(HALF_TAG, "");
  return kept === text ? text : kept.trimEnd();
}

const tidy = (v: string): string => v.replace(/\s+/g, " ").trim();
const names = (v: string): string[] =>
  v
    .split(/[,;]|\s+and\s+/i)
    .map((n) => tidy(n).slice(0, 80))
    .filter(Boolean)
    .slice(0, 12);

function readOne(tag: string): RawCall | undefined {
  const given = new Map<string, string>();
  for (const m of tag.matchAll(/([a-z]+)\s*=\s*(?:"([^"]*)"|“([^”]*)”|'([^']*)')/gi)) given.set(m[1]!.toLowerCase(), tidy(m[2] ?? m[3] ?? m[4] ?? ""));
  if (/^<harm/i.test(tag)) return harmOf(given, names(given.get("at") ?? given.get("who") ?? ""));
  if (/^<rest/i.test(tag)) return restOf(given, names(given.get("who") ?? given.get("at") ?? ""));
  const name = given.get("name") ?? given.get("spell") ?? "";
  if (!name) return undefined;
  return { who: given.get("who") ?? "", name: name.slice(0, 80), at: names(given.get("at") ?? ""), choice: (given.get("choice") ?? "").slice(0, 80) };
}

/** Every call for a spell, for harm or for a rest in a reply, in order. One that says nothing is left out. */
export const readCalls = (text: string): RawCall[] =>
  [...text.matchAll(SPELL_TAG)].flatMap((m) => readOne(m[0]) ?? []).slice(0, SPELLS_AT_ONCE);

/**
 * Where a reply has to stop, for a roll or for spells, whichever it calls for
 * first: after the request, and with spells after the last that follows on the
 * first. `past`: something was written after it, without its outcome.
 */
export function firstCall(text: string): { end: number; past: boolean; roll?: { who: string }; calls?: RawCall[] } | null {
  const roll = firstCheck(text);
  const calls = [...text.matchAll(SPELL_TAG)].filter((m) => readOne(m[0]));
  const first = calls[0];
  if (!first || (roll && roll.end < first.index)) return roll ? { end: roll.end, past: roll.past, roll: { who: roll.ask.who } } : null;
  let last = first;
  for (const next of calls.slice(1)) {
    if (text.slice(last.index + last[0].length, next.index).trim() !== "") break;
    last = next;
  }
  const end = last.index + last[0].length;
  return { end, past: withoutSpellTags(withoutGoodsTags(text.slice(end))).trim() !== "", calls: readCalls(text.slice(first.index, end)) };
}

const quoted = (v: unknown): string => tidy((typeof v === "string" || typeof v === "number" ? String(v) : "").replace(/["“”<>]+/g, " "));

/** A call of the harm tool as the lines it stands for. */
export function harmTagsOf(input: Record<string, unknown>): string {
  const list = Array.isArray(input.harms) ? input.harms : [input];
  return list
    .slice(0, SPELLS_AT_ONCE)
    .flatMap((x) => {
      const one = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
      const attrs = (["by", "how", "kind", "feet", "save"] as const).map((k) => [k, quoted(one[k])] as const);
      const at = (Array.isArray(one.at) ? one.at : [one.at]).map(quoted).filter(Boolean).join(", ");
      const said = [["at", at] as const, ...attrs, ["water", one.water === true || quoted(one.water) === "yes" ? "yes" : ""] as const].filter(([, v]) => v);
      return said.length > 0 ? [`<harm ${said.map(([k, v]) => `${k}="${v}"`).join(" ")} />`] : [];
    })
    .join("\n");
}

/** A call of the rest tool as the line it stands for. */
export function restTagsOf(input: Record<string, unknown>): string {
  const who = (Array.isArray(input.who) ? input.who : [input.who]).map(quoted).filter(Boolean).join(", ");
  const said = ([["kind", quoted(input.kind)], ["who", who], ["hour", quoted(input.hour)], ["until", quoted(input.until)], ["broken", quoted(input.broken)], ["hours", quoted(input.hours)]] as const).filter(([, v]) => v);
  return said.length > 0 ? `<rest ${said.map(([k, v]) => `${k}="${v}"`).join(" ")} />` : "";
}

/** A tool call as the lines it stands for, so that everything after it is one way and not two. */
export function spellTagsOf(input: Record<string, unknown>): string {
  const list = Array.isArray(input.spells) ? input.spells : [input];
  return list
    .slice(0, SPELLS_AT_ONCE)
    .flatMap((x) => {
      const one = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
      const name = quoted(one.name);
      if (!name) return [];
      const at = (Array.isArray(one.at) ? one.at : [one.at]).map(quoted).filter(Boolean).join(", ");
      const attr = (key: string, v: string): string => (v ? ` ${key}="${v}"` : "");
      return [`<spell${attr("who", quoted(one.who))}${attr("name", name)}${attr("at", at)}${attr("choice", quoted(one.choice))} />`];
    })
    .join("\n");
}
