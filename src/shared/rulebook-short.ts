// A line a fight leaves in the story, in as few words as it takes. The line the narrator reads says how a die fell, what
// was added and what it was held against, all in one run of sentences (attackLine, castRollLine, eventLine). On the
// screen a player wants to know what happened, so these say that and leave the dice to be opened (docs/rulebook.md R51).
//
// Nothing here is sent to an AI: what the narrator reads is the line itself, unchanged.

import type { AttackRoll } from "./rulebook-attack.ts";
import { areaOf } from "./rulebook-area.ts";
import { commandShort } from "./rulebook-command.ts";
import { bloodied, type BookEvent, type Stood } from "./rulebook-full.ts";
import type { Given } from "./rulebook-lasting.ts";
import { ABILITY_NAME, signed } from "./rulebook-play.ts";
import { endedShort } from "./rulebook-restore.ts";
import type { Ability } from "./rulebook.ts";
import type { CastResult } from "./rulebook-spells.ts";

/** How someone stands after it: "is badly hurt", "goes down", "dies". */
export function afterWords(stood: Stood): string {
  const { before, after, max } = stood;
  if (after.state === "dead") return before.state === "dead" ? "is dead" : "dies";
  if (after.state !== "up") return before.state === "up" ? "goes down" : after.state === "dying" ? "is down and dying" : "is down";
  const how = after.hp >= max ? "unhurt" : bloodied(after, max) ? "badly hurt" : "hurt";
  return before.state === "up" ? `is ${how}` : `gets up, ${how}`;
}

/** What it took or gave: "6 Slashing damage", "3 Piercing damage from Ensnaring Strike", "no harm", "8 healed". Empty for what is neither. */
export function didWords(e: BookEvent): string {
  if (e.type === "heal") return `${e.amount} healed`;
  if (e.type !== "damage") return "";
  return `${e.taken <= 0 ? "no harm" : `${e.taken}${e.kind ? ` ${e.kind}` : ""} damage`}${e.from ? ` from ${e.from}` : ""}`;
}

/** What lasts on somebody, in a word or two: for their card in a fight, and for the short line that left it. */
export function givenShort(g: Given): string {
  if (g.what === "grappled" && g.escape !== undefined) return "held";
  if (g.what === "ac") return `Armor Class ${signed(g.amount ?? 0)}`;
  if (g.what === "speed") return (g.amount ?? 0) <= -200 ? "cannot move" : `Speed ${signed(g.amount ?? 0)}`;
  if (g.what === "ac-base") return `base Armor Class ${g.amount ?? 0}`;
  if (g.what === "ac-least") return `Armor Class at least ${g.amount ?? 0}`;
  if (g.what === "duplicates") return `${g.amount ?? 0} duplicate${g.amount === 1 ? "" : "s"}`;
  if (g.what === "commanded") return commandShort(g.word, g.until !== "turn");
  if (g.what === "resists") return `resists ${(g.kinds ?? []).join(", ")}`.trim();
  if (g.what === "braced") return `better saves against ${g.against ? `${g.against[0]!.toUpperCase()}${g.against.slice(1)}` : "a condition"}`;
  const words: Partial<Record<Given["what"], string>> = {
    goaded: "goaded",
    open: "open to the next blow",
    feinted: "off guard",
    more: "next blow harder",
    hindered: "next attack worse",
    helped: "next attack better",
    "no-reaction": "no Reaction",
    "no-action": "no action, no Bonus Action",
    marked: "open to the next attack",
    addled: "no Opportunity Attack",
    staggered: "next saving throw worse",
    sundered: "next attack against them +5",
    "one-thing": "one thing a turn",
    slowed: "slowed",
    hasted: "hasted",
    warded: "warded",
    blessed: "blessed, +1d4",
    baned: "baned, -1d4",
    enfeebled: "enfeebled, -1d8 damage",
    within: `in ${areaOf(g.source)}`,
    emanates: `with ${areaOf(g.source)} around them`,
    lays: `keeps ${areaOf(g.source)}`,
    lit: "outlined, easier to hit",
    blurred: "blurred, harder to hit",
    bold: "better at attacks",
    steeled: "better at saves",
    exposed: "open to every attack",
    sworn: "sworn against",
    cursed: "next save against a spell worse",
    awed: "worse against one enemy",
    foretold: `next die is a ${g.amount}`,
    evened: "next roll plain",
    jinxed: `worse ${ABILITY_NAME[g.ability as Ability] ?? ""} saves`,
  };
  return words[g.what] ?? g.what;
}

/** What an attack did: "hits", "misses", "lands a critical hit on". */
export const strikeWords = (a: Pick<AttackRoll, "hit" | "crit" | "image">): string => (a.image ? "hits a duplicate of" : a.hit ? (a.crit ? "lands a critical hit on" : "hits") : "misses");

/** How a spell came out for one target: "saves, 12 Fire damage, is hurt". Empty when the app settled nothing for them. */
export function castResultWords(r: CastResult): string {
  const struck = r.sure ? (r.sure.stopped ? `${r.sure.stopped} stops ${r.sure.count === 1 ? `the ${r.sure.one}` : `all ${r.sure.count} ${r.sure.one}s`}` : `${r.sure.count} ${r.sure.one}${r.sure.count === 1 ? "" : "s"}`) : "";
  const met = r.attack ? (r.attack.image ? "hit a duplicate" : r.attack.hit ? (r.attack.crit ? "critical hit" : "hit") : "missed") : r.save ? (r.save.success ? "saves" : "fails the save") : struck;
  return [met, r.book ? didWords(r.book) : "", r.book && r.stood ? afterWords(r.stood) : "", r.ended ? endedShort(r.ended) : ""].filter((t) => t !== "").join(", ");
}

/** A class feature's line without how each saving throw's die fell: "Saving throw for Sarah, Wisdom: Failed." */
export const withoutDice = (text: string): string => text.replace(/^Class feature\. /, "").replace(/: d20 rolled [^.]*\./g, ":");
