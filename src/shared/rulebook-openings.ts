// What the screens that ask no AI are filled in with as they open: Hit Points,
// Rest, Features, Belongings and a fight about to begin. It comes from how
// everyone in the scene stands, what is on their sheets, the story's own clock and the line the player has begun.
// Nothing happens until the button on the screen is pressed.

import { DAMAGE_HIGH, DAMAGE_TYPES, type DamageType, type HpAction, type StandingView } from "./rulebook-full.ts";
import { classStateOf, type UsesView } from "./rulebook-classes.ts";
import { hasChain } from "./rulebook-familiar.ts";
import { thingKey, type GoodsView } from "./rulebook-goods.ts";
import type { Sheet } from "./rulebook-play.ts";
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
  const { con, die, left, of } = p.hitDice;
  const each = (size: number): number => Math.max(1, (size + 1) / 2 + con);
  // Of several sizes the largest go first.
  let missing = p.max - p.hp;
  let wanted = 0;
  for (const k of p.hitDice.kinds ?? [{ die, left, of }]) {
    const n = Math.min(k.left, Math.ceil(missing / each(k.die)));
    wanted += n;
    missing -= n * each(k.die);
    if (missing <= 0) break;
  }
  return wanted;
}

const NIGHT_FROM = 20 * 60;
const NIGHT_TO = 5 * 60;

/** Which rest the screen opens on, and the Hit Point Dice each person would spend. */
export function fillRest(people: readonly RestView[], opts: { line: string; storyTime: string }): FilledRest {
  const dice = Object.fromEntries(people.filter((p) => p.hitDice).map((p) => [p.personId, diceWanted(p)]));
  const minute = minuteOfDay(opts.storyTime);
  const hurt = people.filter((p) => p.why === "" && p.hp < p.max);
  // Nobody here can begin a Long Rest yet: the screen opens on the one they can take.
  const late = people.some((p) => p.why === "") && people.every((p) => p.why !== "" || p.notLong !== undefined);
  const pick = (kind: RestKind, why: string): FilledRest => (kind === "long" && late ? { kind: "short", dice, why: "It is too soon for another Long Rest." } : { kind, dice, why });
  if (/\b(long rest|sleep|make camp|set up camp|go to bed|for the night|until (?:morning|dawn))\b/i.test(opts.line)) return pick("long", "Your line speaks of a night's rest.");
  if (/\b(short rest|catch (?:my|our) breath|breather|for an hour)\b/i.test(opts.line)) return pick("short", "Your line speaks of a short stop.");
  if (minute !== null && (minute >= NIGHT_FROM || minute < NIGHT_TO)) return pick("long", "It is night in the story.");
  if (hurt.length > 0 && hurt.every((p) => (p.hitDice?.left ?? 0) === 0)) return pick("long", "Nobody who is hurt has a Hit Point Die left to spend.");
  return pick("short", minute === null ? "" : "It is not night yet in the story.");
}

// ---- Attack ----------------------------------------------------------------------------

/** Whether an attack can be theirs at all. A familiar makes none, but for one that serves a Warlock with Pact of the Chain. */
export function canStrike(sheets: Readonly<Record<number, Sheet>>, personId: number): boolean {
  const link = sheets[personId]?.familiar;
  if (!link) return true;
  const holder = sheets[link.of];
  return !!holder && hasChain(classStateOf(holder));
}

// ---- Features --------------------------------------------------------------------------

/** The feature the screen opens on: the one the line names, else the only one that can be used now, else none. */
export function fillFeature(view: Pick<UsesView, "actions"> | undefined, line: string): string {
  const able = (view?.actions ?? []).filter((a) => a.why === "");
  const said = able
    .filter((a) => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(a.name)}(?![\\p{L}\\p{N}])`, "iu").test(line))
    // "Turn Undead" says more than "Turn" would.
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (said) return said.id;
  return able.length === 1 ? able[0]!.id : "";
}

/** Who a feature is pointed at: whoever the line names, else the only one it could be. Undefined leaves it to the player. */
export function fillTarget(options: readonly { personId: number; name: string }[], line: string, self: boolean): number | undefined {
  const named = options.filter((p) => names(line, p.name));
  if (named.length === 1) return named[0]!.personId;
  return !self && options.length === 1 ? options[0]!.personId : undefined;
}

/** The spell slots that come back: the highest first, as many as the levels allow. */
export function fillSlots(ask: { levels: readonly { level: number; spent: number }[]; budget: number }): number[] {
  const out: number[] = [];
  let left = ask.budget;
  for (const l of [...ask.levels].sort((a, b) => b.level - a.level)) {
    for (let n = 0; n < l.spent && l.level <= left; n++) {
      out.push(l.level);
      left -= l.level;
    }
  }
  return out;
}

// ---- Belongings ------------------------------------------------------------------------

export interface FilledGoods {
  personId: number;
  /** What changes hands, as it would be typed. */
  what: string;
  way: "gets" | "gives";
  /** Why, in a sentence, or empty when nothing was filled in. */
  why: string;
}

const GIVES = /\bI\s+(?:\p{L}+\s+){0,2}?(?:pay|give|hand|spend|toss|slide|drop|sell|drink|eat|burn|light|use|leave)\b/iu;
const GETS = /\bI\s+(?:\p{L}+\s+){0,2}?(?:take|pick up|pocket|collect|receive|accept|find|earn|grab|get)\b/iu;
const MONEY = /(?<![\p{L}\p{N}])(\d{1,3}(?:,\d{3})+|\d{1,7})\s*(pp|gp|ep|sp|cp|(?:platinum|gold|electrum|silver|copper)(?:\s+(?:pieces?|coins?))?)(?![\p{L}\p{N}])/iu;

/**
 * Whose belongings open, and what is written in the box: a sum of money the
 * line pays or takes, or one thing the player carries that the line gives up.
 * After a fight it opens on whoever has shots to gather.
 */
export function fillGoods(goods: readonly GoodsView[], line: string): FilledGoods {
  const own = goods.find((g) => g.own) ?? goods[0];
  const none = (personId: number): FilledGoods => ({ personId, what: "", way: "gets", why: "" });
  if (!own) return none(0);
  const gives = GIVES.exec(line);
  const gets = GETS.exec(line);
  // Whichever the line says first is what it is about.
  const way = gives && (!gets || gives.index <= gets.index) ? "gives" : gets ? "gets" : null;
  const said = (what: string): FilledGoods => ({ personId: own.personId, what, way: way!, why: "Filled in from the line you have begun." });
  const money = way && MONEY.exec(line);
  if (money) return said(`${money[1]} ${/^..$/.test(money[2]!) ? money[2]!.toUpperCase() : /pieces?|coins?/i.test(money[2]!) ? money[2]! : `${money[2]} pieces`}`);
  if (way === "gives") {
    const thing = own.things
      .filter((t) => {
        const one = thingKey(t.name);
        return line.toLowerCase().split(/[^\p{L}\p{N}' -]+/u).some((piece) => ` ${piece.trim().split(/\s+/).map(thingKey).join(" ")} `.includes(` ${one} `));
      })
      .sort((a, b) => b.name.length - a.name.length)[0];
    // "1 torch" for one of the torches, where the line has it that way itself.
    const one = thing && thingKey(thing.name);
    if (thing) return said(`1 ${one && line.toLowerCase().split(/[^\p{L}\p{N}'-]+/u).includes(one) ? one : thing.name}`);
  }
  return none((own.gather ? own : (goods.find((g) => g.gather) ?? own)).personId);
}

// ---- Fight -----------------------------------------------------------------------------

const STRIKES = /\b(?:attack|strike|hit|fight|stab|slash|shoot|charge|punch|kick|swing at|lunge at|rush at|rush|cut down|draw (?:my|a|the) [\p{L}-]+ on)\b/iu;

/** Whoever the line has the player going for: they start against them, whatever side they were on. */
export function fillAgainst(standing: readonly StandingView[], line: string): number[] {
  const at = /\bI\b/.test(line) ? STRIKES.exec(line) : null;
  if (!at) return [];
  // Only the rest of that sentence, and only its first name: "I strike Bandit while Sarah runs".
  const rest = line.slice(at.index + at[0].length).split(/[.!?]/)[0]!;
  const words = rest.split(/(?<=\s)/);
  for (let n = 1; n <= words.length; n++) {
    const hit = standing.filter((s) => !s.own && names(words.slice(0, n).join(""), s.name));
    if (hit.length > 0) {
      const whole = hit.filter((s) => names(rest, s.name) && rest.includes(s.name)).sort((a, b) => b.name.length - a.name.length)[0];
      return whole ? [whole.personId] : hit.length === 1 ? [hit[0]!.personId] : [];
    }
  }
  return [];
}
