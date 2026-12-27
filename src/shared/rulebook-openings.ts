// What the Hit Points and Rest screens are filled in with as they open. No AI
// is asked: it comes from how everyone in the scene stands, what is left on
// their sheets, the story's own clock and the line the player has begun.
// Nothing happens until the button on the screen is pressed.

import { DAMAGE_HIGH, DAMAGE_TYPES, type DamageType, type HpAction, type StandingView } from "./rulebook-full.ts";
import type { RestKind, RestView } from "./rulebook-rest.ts";
import { minuteOfDay } from "./time.ts";

// ---- Hit Points ------------------------------------------------------------------------

export interface FilledHp {
  personId: number;
  action: HpAction;
  /** As it stands in the box: empty when nothing says how many. */
  amount: string;
  kind: DamageType | "";
  /** Why, in a sentence, or empty when the screen only opens on the player's own character. */
  why: string;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether a line names someone, by their whole name or the first word of it, with its capital. */
function names(line: string, name: string): boolean {
  const first = name.split(/\s+/)[0]!;
  // "The" and the like say nothing about who is meant.
  const by = first.length > 1 && !/^(the|a|an)$/i.test(first) ? [name, first] : [name];
  return by.some((n) => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(n)}(?![\\p{L}\\p{N}])`, "u").test(line));
}

const HEALING = /\b(heals?|healed|healing|potion|regains?|restores?)\b/i;

/** The first amount a line gives as damage or as healing: "7 fire damage", "5 Hit Points". */
function amountIn(line: string): { action: "damage" | "heal"; amount: string; kind: DamageType | "" } | null {
  const hurt = new RegExp(`\\b(\\d{1,3})\\s+(?:points?\\s+of\\s+)?(?:(${DAMAGE_TYPES.join("|")})\\s+)?damage\\b`, "i").exec(line);
  if (hurt && Number(hurt[1]) >= 1 && Number(hurt[1]) <= DAMAGE_HIGH) {
    return { action: "damage", amount: String(Number(hurt[1])), kind: DAMAGE_TYPES.find((t) => t.toLowerCase() === hurt[2]?.toLowerCase()) ?? "" };
  }
  const mended = /\b(\d{1,3})\s+(?:hit points?|hp)\b/i.exec(line);
  if (mended && HEALING.test(line) && Number(mended[1]) >= 1 && Number(mended[1]) <= DAMAGE_HIGH) return { action: "heal", amount: String(Number(mended[1])), kind: "" };
  return null;
}

/**
 * Who the Hit Points screen opens on, and what happens to them. An amount in
 * the player's own line comes first; then whoever is dying, whose Death Saving
 * Throw is due (in a fight the app rolls it as their turn starts, so there it
 * is healing they wait for); then whoever is down.
 */
export function fillHp(standing: readonly StandingView[], opts: { line: string; fighting: boolean }): FilledHp {
  const own = standing.find((s) => s.own) ?? standing[0];
  const living = standing.filter((s) => s.standing.state !== "dead");
  const named = living.filter((s) => names(opts.line, s.name));
  // With two people in the line, which of them is hurt is for the player to say.
  const meant = named.length === 1 ? named[0] : undefined;
  const said = amountIn(opts.line);
  if (said) {
    const who = named.length > 1 ? undefined : (meant ?? living.find((s) => s.own));
    if (who) return { personId: who.personId, ...said, why: "Filled in from the line you have begun." };
  }
  const ownFirst = [...living].sort((a, b) => Number(b.own) - Number(a.own));
  const dying = ownFirst.find((s) => s.standing.state === "dying");
  if (dying && !opts.fighting) return { personId: dying.personId, action: "death-save", amount: "", kind: "", why: `${dying.name} is dying: a Death Saving Throw is next.` };
  const down = dying ?? ownFirst.find((s) => s.standing.state !== "up");
  if (down) return { personId: down.personId, action: "heal", amount: "", kind: "", why: `${down.name} is ${dying ? "dying" : "down"}: healing brings them round.` };
  const who = meant ?? own;
  if (who?.standing.state === "dead") return { personId: who.personId, action: "revive", amount: "", kind: "", why: "" };
  return { personId: who?.personId ?? 0, action: HEALING.test(opts.line) ? "heal" : "damage", amount: "", kind: "", why: "" };
}

// ---- Rest ------------------------------------------------------------------------------

export interface FilledRest {
  kind: RestKind;
  /** Hit Point Dice for each person who has any to spend, by person id. */
  dice: Record<number, number>;
  /** Why this rest and not the other, in a sentence. */
  why: string;
}

/**
 * How many Hit Point Dice it takes, on an average roll, to be whole again:
 * never more than are left. The app stops rolling once someone is whole, so
 * what is not needed is not spent.
 */
export function diceWanted(p: Pick<RestView, "why" | "hp" | "max" | "hitDice">): number {
  if (p.why !== "" || !p.hitDice || p.hp >= p.max) return 0;
  const each = Math.max(1, (p.hitDice.die + 1) / 2 + p.hitDice.con);
  return Math.min(p.hitDice.left, Math.ceil((p.max - p.hp) / each));
}

const NIGHT_FROM = 20 * 60;
const NIGHT_TO = 5 * 60;

/** Which rest the screen opens on, and the Hit Point Dice each person would spend. */
export function fillRest(people: readonly RestView[], opts: { line: string; storyTime: string }): FilledRest {
  const dice = Object.fromEntries(people.filter((p) => p.hitDice).map((p) => [p.personId, diceWanted(p)]));
  const minute = minuteOfDay(opts.storyTime);
  const hurt = people.filter((p) => p.why === "" && p.hp < p.max);
  const pick = (kind: RestKind, why: string): FilledRest => ({ kind, dice, why });
  if (/\b(long rest|sleep|make camp|set up camp|go to bed|for the night|until (?:morning|dawn))\b/i.test(opts.line)) return pick("long", "Your line speaks of a night's rest.");
  if (/\b(short rest|catch (?:my|our) breath|breather|for an hour)\b/i.test(opts.line)) return pick("short", "Your line speaks of a short stop.");
  if (minute !== null && (minute >= NIGHT_FROM || minute < NIGHT_TO)) return pick("long", "It is night in the story.");
  if (hurt.length > 0 && hurt.every((p) => (p.hitDice?.left ?? 0) === 0)) return pick("long", "Nobody who is hurt has a Hit Point Die left to spend.");
  return pick("short", minute === null ? "" : "It is not night yet in the story.");
}
