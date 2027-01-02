// Telling the narrator what you do in the middle of a fight: anything no button is there for (docs/rulebook.md R52).
// What was told and what came of it are lines of the story like every other blow. Where people stand, and what the next
// attack gains or loses by it, is read back from those lines, so Undo takes it back with them.

import { applyFight, turnTakers, type FightEvent, type FightState } from "./rulebook-fight.ts";
import { besideOf, boardReader, type BoardLine, type OnMap } from "./rulebook-board.ts";
import type { Square } from "./rulebook-map.ts";
import type { AttackRoll, Cover } from "./rulebook-attack.ts";
import type { GiftDone } from "./rulebook-born.ts";
import { saveTotal, type UseSave } from "./rulebook-classes.ts";
import { HELP_ID } from "./rulebook-help.ts";
import { HIDE, HIDE_DC } from "./rulebook-hide.ts";
import { blinksWith, lastingOf, pinned, vanishes, type LastingLine } from "./rulebook-lasting.ts";
import type { Order } from "./rulebook-subclass.ts";

/** The most letters one telling may have. Longer than a call to the team, still a move and not a chapter. */
export const TELL_MOST = 400;

/** Where someone is from now on, in a few words: "behind the cart". */
export interface Place {
  personId: number;
  who: string;
  place: string;
  cover: Exclude<Cover, "total">;
}

/** Someone who was moved: beside nobody any more, or beside just one. */
export interface Apart {
  personId: number;
  near?: number;
  /** How many feet, where the words say it: what a map moves them by (rulebook-board.ts). */
  feet?: number;
  /** They go straight after this one, and may not get all the way. */
  after?: number;
  /** Whose doing it is, where the line is a saving throw of theirs. */
  by?: number;
  /** They are taken along in a blink by this one (Dimension Door), and stand beside them where that one appears. */
  along?: number;
}

/** What the next attack roll someone makes is made with. */
export interface NextAttack {
  personId: number;
  who: string;
  way: "advantage" | "disadvantage";
}

/** One line of it: what the player told, or what came of the roll it needed. */
export interface FightTell {
  /** The player's character, and what they told. Both empty on a line that says what came of a roll. */
  who: string;
  you: string;
  /** What the narrator answers. */
  says: string;
  places?: Place[];
  next?: NextAttack[];
  /** Who does nothing but guard themselves, the Dodge action: what that is worth is asked at each roll (`DODGE_WORDS`). */
  guard?: { personId: number; who: string }[];
  /**
   * Who moved: whose reach they left, and beside whom they stand now. `ran`: the app made the move for them (Command),
   * and whoever they left may strike as they go, as at someone who runs from the fight.
   */
  moved?: { personId: number; left: number[]; near: number[]; ran?: true; /** In a fight on a map: the squares of the way, in order. */ path?: Square[]; /** An action of theirs takes them into other people's spaces, and this is the way it takes (src/server/rulebook/engulf.ts): its name. */ over?: string };
  /** The line says someone followed a one-word command in their turn (Command; src/server/rulebook/command.ts): who, and the word. */
  obeys?: { personId: number; word: string };
  /** Who took the Disengage action: their moving gives nobody an opening this turn. */
  slips?: { personId: number; who: string };
  /** What the app could not do of it, each a sentence for the player. */
  missed?: string[];
  /**
   * The line begins somebody's way out of a spell's area that stays (src/server/rulebook/area.ts): who, and whose
   * spell. The move is the app's, made at a button or for its own fighter, and no word of it was typed.
   */
  out?: { personId: number; by: number; source: string };
  /**
   * The line begins somebody's way into one, walking up to strike another who stands in it (docs/rulebook.md R109):
   * who, and whose spell. The saving throw it asks of them and the blow they went in for come of it.
   */
  into?: { personId: number; by: number; source: string };
  /** The line says why somebody the app plays does what comes next (src/server/rulebook/think.ts): who. */
  thinks?: number;
}

/** The same as one line of the story. */
export const tellLine = (t: FightTell): string =>
  [
    t.you ? `${t.who}: ${t.you}` : "",
    t.says,
    ...(t.next ?? []).map((n) => `${n.who}'s next attack roll has ${n.way === "advantage" ? "Advantage" : "Disadvantage"}.`),
    ...(t.guard ?? []).map((g) => `${g.who} guards themselves until their next turn.`),
    ...(t.slips ? [`${t.slips.who} moves with care, and gives nobody an opening.`] : []),
    ...(t.missed ?? []).map((m) => `That did not happen: ${m}`),
  ]
    .filter((x) => x !== "")
    .join(" ");

/** What has been told in a fight and still counts. */
export interface Stance {
  places: Map<number, Place>;
  next: Map<number, NextAttack["way"]>;
  guard: Set<number>;
  /** Vex: whose next attack against whom has Advantage. `turn`: their own next turn has begun, and at its end it is gone. */
  vex: Map<number, { targetId: number; turn: boolean }>;
  /** Sap: whose next attack roll has Disadvantage, and Slow: whose Speed is 10 feet less, each until the turn of who did it. */
  sapped: Map<number, number>;
  slowed: Map<number, number>;
  /** The same for a Frost Goliath's Frost's Chill, which is no mastery and counts beside one. */
  chilled: Map<number, number>;
  /** Topple: who is on the ground, until they get up as their own turn begins. */
  prone: Set<number>;
  /**
   * Hide: who is out of sight until they attack, cast or are found, each with the total of the check that hid them,
   * "which is the DC for a creature to find you" (rulebook-search.ts). Steady Aim: whose next attack this turn has Advantage.
   */
  hidden: Map<number, number>;
  aim: Set<number>;
  /** Who stands within reach of whom, both ways round: a blow by hand puts two people there, until one moves away, is pushed or leaves. */
  near: Map<number, Set<number>>;
  /** Disengage: whose moving gives nobody an opening until the turn passes. */
  slips: Set<number>;
  /** Shocking Grasp: who can make no Opportunity Attack until their own turn begins. */
  numb: Set<number>;
  /** Who ran from the fight in this turn, and past whom. */
  ran: Map<number, Set<number>>;
}

const none = (): Stance => ({ places: new Map(), next: new Map(), guard: new Set(), vex: new Map(), sapped: new Map(), slowed: new Map(), chilled: new Map(), prone: new Set(), hidden: new Map(), aim: new Set(), near: new Map(), slips: new Set(), numb: new Set(), ran: new Map() });

/** What a companion was told to do in its holder's turn. `helps`: whom it helps. `own`: with its own Bonus Action. */
export interface CompanionOrder {
  personId: number;
  who: string;
  act: Order;
  helps?: number;
  own?: true;
}

/** What one line of a fight says that this is read from. */
export interface StanceLine {
  fight?: FightEvent;
  attack?: Pick<AttackRoll, "personId"> & Partial<Pick<AttackRoll, "targetId" | "mastery" | "how">>;
  cast?: { personId: number; spell?: string; fizzled?: unknown; silent?: true; results: readonly { targetId: number; attack?: unknown }[] };
  tell?: FightTell;
  gift?: Pick<GiftDone, "personId" | "targetId" | "id">;
  use?: { personId: number; action: string; what?: string; order?: CompanionOrder; saves?: readonly ({ targetId?: number; success: boolean } & Partial<Pick<UseSave, "dice" | "mode" | "bonus" | "total">>)[]; found?: readonly { personId: number }[] };
  /** What the line left on somebody: read here only for who did it from beside whom. */
  gives?: readonly { what: string; personId: number; by: number }[];
  away?: readonly Apart[];
  board?: OnMap;
}

/** What an Unarmed Strike can do besides harm, by the name its line goes by (rulebook-grapple.ts). */
export const GRAB_ACTIONS = ["grapple", "prone", "push"] as const;

/** What an attack's line says when it was made from hiding: its target did not see the attacker. */
export const FROM_HIDING = "Hidden: Advantage.";
/** How many feet slower someone is for now. */
export const slowedBy = (s: Stance, personId: number): number => (s.slowed.has(personId) ? 10 : 0) + (s.chilled.has(personId) ? 10 : 0);

/** Under an attack roll at somebody who guards themselves (the Dodge action). */
export const guardWhy = (who: string): string => `${who} guards themselves: Disadvantage.`;

/**
 * The Dodge action in words (docs/rulebook.md R138). rules-glossary/rules-definitions/dodge-action: "any attack roll
 * made against you has Disadvantage if you can see the attacker, and you make Dexterity saving throws with
 * Advantage", and "You lose these benefits if you have the Incapacitated condition or if your Speed is 0."
 */
export const DODGE_WORDS = {
  /** What guarding themselves gives, after a name or "they". */
  gives: "attack rolls against them by anyone they can see have Disadvantage, and their Dexterity saving throws have Advantage",
  /** Under a Dexterity saving throw of theirs. */
  save: (who: string): string => `${who} guards themselves: Advantage on a Dexterity saving throw.`,
  /** Under an attack roll that has no Disadvantage for it; `why` is why, with no full stop. */
  idle: (who: string, why: string): string => `${who}'s guard does not count here: ${why}.`,
  helpless: (who: string): string => `${who} is Incapacitated`,
  still: (who: string): string => `${who} has a Speed of 0`,
} as const;

/** What of it an attack roll against someone gains or loses, each with why. */
export function leanOf(s: Stance, by: number, target: number, targetName: string): { better: string[]; worse: string[] } {
  const next = s.next.get(by);
  return {
    better: [
      ...(s.hidden.has(by) ? [FROM_HIDING] : []),
      ...(s.aim.has(by) ? ["Steady Aim: Advantage."] : []),
      ...(next === "advantage" ? ["What was done before it: Advantage."] : []), ...(s.vex.get(by)?.targetId === target ? ["Vex: Advantage on the next attack against them."] : [])],
    worse: [
      ...(next === "disadvantage" ? ["What was done before it: Disadvantage."] : []),
      ...(s.sapped.has(by) ? ["Sap: Disadvantage on their next attack."] : []),
      ...(s.guard.has(target) ? [guardWhy(targetName)] : []),
      ...(s.hidden.has(target) ? [`${targetName} is hidden: Disadvantage.`] : []),
    ],
  };
}

export function stanceOf(lines: readonly (StanceLine | null)[]): Stance {
  let s = none();
  const takers = turnTakers();
  const until = (map: Map<number, number>, turn: number): void => {
    for (const [who, by] of map) if (by === turn) map.delete(who);
  };
  const link = (a: number, b: number): void => {
    for (const [x, y] of [[a, b], [b, a]] as const) s.near.set(x, new Set([...(s.near.get(x) ?? []), y]));
  };
  const part = (a: number, from: Iterable<number> = [...(s.near.get(a) ?? [])]): void => {
    for (const b of from) {
      s.near.get(a)?.delete(b);
      s.near.get(b)?.delete(a);
    }
  };
  // On a map the squares say who is beside whom (rulebook-board.ts), and what is read from blows and moves is kept
  // under them, for a fight that is taken off its map again.
  const map = boardReader();
  let fight: FightState | null = null;
  const beside = (id: number): Set<number> => new Set((map.now() && fight ? besideOf(map.now()!, fight.fighters) : s.near).get(id));
  for (const [at, roll] of lines.entries()) {
    if (!roll) continue;
    if (roll.fight?.type === "start" || roll.fight?.type === "end") s = none();
    // A companion's turn is that of whoever it belongs to: what ends with a turn ends for both.
    const begins = takers(roll.fight);
    if (roll.fight?.type === "turn" || (roll.fight?.type === "leave" && roll.fight.next !== "")) {
      s.aim.clear();
      s.slips.clear();
      s.ran.clear();
      for (const turn of begins) {
        s.guard.delete(turn);
        s.numb.delete(turn);
        // Someone held stays on the ground: "If your Speed is 0, you can't right yourself."
        if (s.prone.has(turn) && !pinned(lastingOf(lines.slice(0, at + 1) as (LastingLine | null)[]), turn)) s.prone.delete(turn);
        until(s.sapped, turn);
        until(s.slowed, turn);
        until(s.chilled, turn);
      }
      for (const g of (roll.fight.type === "turn" && roll.fight.guards) || []) s.guard.add(g.personId);
      for (const [who, v] of s.vex) {
        if (begins.includes(who)) v.turn = true;
        else if (v.turn) s.vex.delete(who);
      }
    }
    if (roll.fight?.type === "leave") {
      if (roll.fight.ran) s.ran.set(roll.fight.personId, beside(roll.fight.personId));
      part(roll.fight.personId);
    }
    // An attack roll uses up what was waiting for it, a spell's as well.
    const struck = roll.attack ? [roll.attack.targetId] : (roll.cast?.results ?? []).filter((r) => r.attack).map((r) => r.targetId);
    const by = roll.attack?.personId ?? roll.cast?.personId;
    // rules-glossary/rules-definitions/hide-action: hidden until "you make an attack roll, or you cast a spell with a
    // Verbal component". A spell cast without one that makes no attack roll gives nobody away.
    if (by !== undefined && !(roll.cast?.silent && struck.length === 0)) s.hidden.delete(by);
    if (by !== undefined && struck.length > 0) {
      s.aim.delete(by);
      s.next.delete(by);
      s.sapped.delete(by);
      if (struck.includes(s.vex.get(by)?.targetId)) s.vex.delete(by);
    }
    const target = roll.attack?.targetId;
    if (roll.cast && !roll.cast.fizzled && blinksWith(roll.cast.spell ?? "")) part(roll.cast.personId);
    if (roll.cast?.spell === "Shocking Grasp") for (const r of roll.cast.results) if ((r.attack as { hit?: boolean } | undefined)?.hit) s.numb.add(r.targetId);
    if (by !== undefined && target !== undefined) {
      // One who ran is struck at from behind, and nobody stands beside them after it.
      if (roll.attack?.how === "melee" && !s.ran.has(target)) link(by, target);
      const did = roll.attack?.mastery;
      if (did?.name === "Vex") s.vex.set(by, { targetId: target, turn: false });
      if (did?.name === "Sap") s.sapped.set(target, by);
      if (did?.name === "Slow") s.slowed.set(target, by);
      if (did?.name === "Topple" && did.save && !did.save.success) s.prone.add(target);
      // Pushed away, they are no longer behind what they stood behind.
      if (did?.name === "Push") {
        part(target);
        s.places.delete(target);
        s.hidden.delete(target);
      }
    }
    if (roll.gift?.id === "frost") s.chilled.set(roll.gift.targetId, roll.gift.personId);
    if (roll.gift?.id === "hill") s.prone.add(roll.gift.targetId);
    // Bestow Curse: "be forced to take the Dodge action on that turn."
    for (const g of roll.gives ?? []) if (g.what === "cowed") s.guard.add(g.personId);
    // Swallowed whole, they are beside what did it and nobody else, whoever they stood beside (docs/rulebook.md R234).
    for (const g of roll.gives ?? [])
      if (g.what === "swallowed") {
        part(g.personId);
        link(g.by, g.personId);
      } else if (g.what === "swept") link(g.by, g.personId);
    // Somewhere else in a blink: no longer beside, or behind, what they were.
    if (roll.use && vanishes(roll.use)) {
      s.places.delete(roll.use.personId);
      part(roll.use.personId);
    }
    for (const a of roll.away ?? []) {
      s.places.delete(a.personId);
      part(a.personId);
      if (a.near !== undefined) link(a.near, a.personId);
    }
    const told = roll.use?.order;
    if (told?.act === "dodge") s.guard.add(told.personId);
    if (told?.act === "disengage") s.slips.add(told.personId);
    if (told?.act === "help" && told.helps !== undefined) s.next.set(told.helps, "advantage");
    // Nobody is grabbed or shoved from farther than an arm's length, whatever came of it. A push parts them again below.
    const grabbed = roll.use && (GRAB_ACTIONS as readonly string[]).includes(roll.use.action) ? roll.use.saves?.[0] : undefined;
    if (grabbed?.targetId !== undefined && !(roll.use!.action === "push" && !grabbed.success)) link(roll.use!.personId, grabbed.targetId);
    // rules-glossary/rules-definitions/help-action: "You momentarily distract an enemy within 5 feet of you".
    if (roll.use?.action === HELP_ID) for (const g of roll.gives ?? []) if (g.what === "distracted") link(g.by, g.personId);
    if (roll.use?.action === "patient-defense") s.guard.add(roll.use.personId);
    if (roll.use && (roll.use.what === "Disengage" || roll.use.action === "patient-defense" || roll.use.action === "step-of-the-wind")) s.slips.add(roll.use.personId);
    if (roll.tell?.slips) s.slips.add(roll.tell.slips.personId);
    if (roll.tell?.moved) {
      if (roll.tell.moved.ran) s.ran.set(roll.tell.moved.personId, new Set(roll.tell.moved.left));
      part(roll.tell.moved.personId, roll.tell.moved.left);
      for (const n of roll.tell.moved.near) link(roll.tell.moved.personId, n);
    }
    if (roll.use?.action === "steady-aim") s.aim.add(roll.use.personId);
    const hid = roll.use?.what === HIDE ? roll.use.saves?.[0] : undefined;
    if (hid?.success) s.hidden.set(roll.use!.personId, Math.max(HIDE_DC, saveTotal({ dice: hid.dice ?? [], mode: hid.mode ?? "normal", bonus: hid.bonus ?? 0, total: hid.total })));
    // rules-glossary/rules-definitions/hide-action: hidden no longer once "an enemy finds you".
    for (const f of roll.use?.found ?? []) s.hidden.delete(f.personId);
    for (const p of roll.tell?.places ?? []) {
      // Out from behind what hid them, they are seen.
      if (p.cover !== "three-quarters") s.hidden.delete(p.personId);
      if (p.place) s.places.set(p.personId, p);
      else s.places.delete(p.personId);
    }
    for (const n of roll.tell?.next ?? []) s.next.set(n.personId, n.way);
    for (const g of roll.tell?.guard ?? []) s.guard.add(g.personId);
    if (roll.fight) fight = applyFight(fight, roll.fight);
    map.take(roll as BoardLine);
  }
  const board = map.now();
  if (board && fight) s.near = besideOf(board, fight.fighters);
  return s;
}
