// A roll the narrator calls for in the story is made at once and cannot be
// waved away (docs/rulebook.md R152). The narrator's reply ends at the
// request, the app throws the die, and the narrator is asked again and writes
// what came of it (play.ts). A fight has turns and rolls of its own: while one
// is on, a request waits for the player as it always did.

import { firstCall } from "../../shared/rulebook-spell-call.ts";
import type { CheckAsk, RulebookPlay } from "../../shared/rulebook-play.ts";
import { againstNow, bookCondition } from "../../shared/rulebook-play.ts";
import { ownChecks } from "../../shared/rulebook-subplay.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { fightNow } from "./fight.ts";
import { rollCheckNow } from "./full.ts";
import { inspireView } from "./inspire.ts";
import { countedConditions, getSetting, openAsk, someoneRolls } from "./light.ts";
import { mendView, playViewMend } from "./mend.ts";
import { castsHere, spellReminder, spellsDone } from "./spoken.ts";
import { purseNow } from "./used.ts";

const rollOf = (m: { kind: string | null; data: string | null } | undefined): DiceRoll | null => (m?.kind === "dice" ? parseJson<DiceRoll>(m.data) : null);

/** Whether a request for a roll holds the story up until it is rolled: the narrator may ask, and no fight is on or has been since the last reply. */
function holds(world: WorldDb, storyId: number): boolean {
  const setting = getSetting(world);
  if (setting.mode === "off" || !setting.narratorAsks) return false;
  return !fightNow(world, storyId) && !world.pendingEvents(storyId).some((m) => rollOf(m)?.fight);
}

/** The roll the story waits for, or null. */
export function mustRoll(world: WorldDb, storyId: number): CheckAsk | null {
  return holds(world, storyId) ? openAsk(world, storyId) : null;
}

/**
 * Whether the roll leaves the player something to say first: a die of their
 * own they could spend on it, whether what frightens them is in sight, or
 * that a saving throw is against something they are better at withstanding,
 * where the narrator did not say what it is against. Then it waits for them to press Roll, and is not made without them.
 */
export function playerSays(world: WorldDb, storyId: number, ask: CheckAsk): boolean {
  if (ask.kind === "save") {
    const view = ask.against ? null : playViewMend(world, storyId);
    const sheet = view?.sheets[ask.personId];
    return !!view && !!sheet && againstNow(sheet, "save", view.lasting ?? [], ask.personId).length > 0;
  }
  if (countedConditions(world, storyId, ask.personId).some((c) => bookCondition(c.name)?.key === "frightened")) return true;
  if (getSetting(world).mode !== "full" || ask.skill === "") return false;
  const now = purseNow(world, storyId, ask.personId);
  return !!now && ownChecks(now.cls, now.purse, { skill: ask.skill }).length > 0;
}

/** Makes the roll the story waits for, on the request's own terms. */
export function rollAsked(world: WorldDb, storyId: number, ask: CheckAsk): DiceRoll {
  return rollCheckNow(world, storyId, { askId: ask.id }, { writing: false });
}

/** The line of a called roll that failed and could still be mended, or have its die thrown again, or 0. The narrator goes on once that is settled. */
export function owedNow(world: WorldDb, storyId: number): number {
  if (!holds(world, storyId)) return 0;
  const last = world.pendingEvents(storyId).at(-1);
  const check = rollOf(last)?.check;
  if (!last || !check || typeof check.askId !== "number" || check.success) return 0;
  return [...mendView(world, storyId), ...inspireView(world, storyId)].some((o) => o.messageId === last.id) ? last.id : 0;
}

/** Whether a roll the latest reply called for has been made and nothing has been written since. */
export function rolledSince(world: WorldDb, storyId: number): boolean {
  if (spellsDone(world, storyId)) return true;
  return holds(world, storyId) && world.pendingEvents(storyId).some((m) => typeof rollOf(m)?.check?.askId === "number");
}

/** Whether what the narrator reads ends on a roll it called for: one made since its last reply. */
export function settledIn(history: { role: string; kind: string | null; data: string | null }[]): boolean {
  const last = history.map((m) => m.role).lastIndexOf("narrator");
  return history.slice(last + 1).some((m) => typeof rollOf(m)?.check?.askId === "number");
}

/** What the play screen is told besides: that the request cannot be waved away, and the roll the narrator still owes a reply to. */
export function withForced(world: WorldDb, storyId: number, view: RulebookPlay | null): RulebookPlay | null {
  if (!view) return view;
  const owed = owedNow(world, storyId);
  const must = view.ask !== null && holds(world, storyId);
  if (!owed && !must) return view;
  return { ...view, ...(view.ask && must ? { ask: { ...view.ask, must: true as const } } : {}), ...(owed ? { owed } : {}) };
}

/** Where a reply that is still being written has to stop: right after a request for a roll that somebody here can make, or for a spell. */
export function stopsAt(world: WorldDb, storyId: number, text: string): { end: number; past: boolean } | null {
  // Asked for every piece of a reply, so nothing is read from the world until a request is there.
  if (!/<\/check\s*>|<check\b[^>]*\/>|<(?:spell|harm|rest)\b[^>]*>/i.test(text)) return null;
  const first = firstCall(text);
  if (!first) return null;
  if (first.roll ? !holds(world, storyId) || !someoneRolls(world, storyId, first.roll.who) : !castsHere(world, storyId)) return null;
  return { end: first.end, past: first.past };
}

/**
 * The last thing the narrator reads about rolls, for this reply only. The rule
 * itself stands far above, with a whole story in between, and played like that
 * it was passed over: 53 replies and not one roll (docs/rulebook.md R152).
 */
export function rollReminder(world: WorldDb, storyId: number, settled: boolean, cast = false): string {
  return [ofRolls(world, storyId, settled, cast), spellReminder(world, storyId, cast)].filter(Boolean).join("\n");
}

function ofRolls(world: WorldDb, storyId: number, settled: boolean, cast: boolean): string {
  if (!holds(world, storyId) || (cast && !settled)) return "";
  return settled
    ? "The newest <dice> line settles what was being attempted. Write what comes of it, as it came out, and go on from there."
    : "If something is being attempted now that could go wrong, and going wrong would matter, do not write how it goes: stop at the attempt and ask for the roll.";
}
