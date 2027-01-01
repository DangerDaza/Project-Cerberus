// The shared base of everything a turn is spent on (docs/rulebook.md R149): what something takes, and when it may be
// used at all.
//
// "On your turn, you can move a distance up to your Speed and take one action" (playing-the-game/combat/your-turn).
// Every feature says both for itself, in two words beside its own rules (rulebook-classes.ts). What it takes used to be
// read out of the sentence the screen shows, and a sentence nobody had thought of took nothing; when it could be used
// was left to whoever pressed it. The features of a world's own subclasses say the same in their files.
//
// The lines of the story are the only record: `justNow` reads from them what has just happened to somebody.

import type { AttackRoll } from "./rulebook-attack.ts";
import type { CheckRoll } from "./rulebook-play.ts";
import type { FightEvent } from "./rulebook-fight.ts";
import type { CastRoll } from "./rulebook-spells.ts";
import type { BookEvent, Stood } from "./rulebook-full.ts";
import type { Cost, Spends, TurnLeft } from "./rulebook-turn.ts";
import type { Takes as OwnTakes } from "./rulebook-subclass.ts";

/** What something takes of a turn. "attack-action": it goes with the Attack action, which it begins when none is on. */
export type Takes = OwnTakes | "attack-action";

/** What has to have just happened, for whatever waits for something. Left out, it is used whenever its cost can be paid. */
export type When =
  /** A Reaction to a hit, or to any damage, or to a fall, or to another's roll that came out well. */
  | "hit"
  | "hurt"
  | "fall"
  | "roll"
  /** Initiative has been rolled, and they have done nothing since. */
  | "initiative"
  /** Their turn has begun, and they have done nothing in it. */
  | "turn-start"
  /** In their own turn, and once in it. */
  | "own-turn-once"
  /** They have just finished a Short Rest, or either kind. */
  | "short-rest"
  | "rest"
  /** It takes a minute or longer, which no turn holds. */
  | "minute"
  /** An enemy has just dropped to 0 Hit Points. */
  | "downed"
  /** The last roll was a d20 of theirs that failed, or a check or a saving throw of theirs. */
  | "failed"
  | "tested"
  /** They have hit somebody this turn: with anything and once in it, with an Unarmed Strike, or with a Cunning Strike that asks for a saving throw. */
  | "hit-once"
  | "bare-hit"
  | "cunning-hit"
  /** They have cast a cantrip this turn. */
  | "cantrip"
  /** Deflect Attacks has just taken a hit down to nothing. */
  | "deflected";

/** What of the lines so far bears on when something may be used. */
export interface Just {
  /** A fight is on. */
  fight: boolean;
  mine: boolean;
  initiative: boolean;
  turnStart: boolean;
  /** The rest they finished, and have done nothing since. */
  rested?: "short" | "long";
  downed: boolean;
  /** Who that was, and who brought them down. */
  fallen?: { personId: number; by?: number };
  failed: boolean;
  tested: boolean;
  /** Somebody else's roll was the last thing that happened, and it came out well or did damage. */
  roll: boolean;
  deflected: boolean;
  /** How that blow came, by hand or from a distance: how far it can be turned on somebody else. */
  turned?: "melee" | "ranged";
}

interface Line {
  fight?: FightEvent;
  talk?: unknown;
  tell?: unknown;
  spends?: Spends;
  attack?: Pick<AttackRoll, "personId" | "targetId" | "hit"> & { how?: "melee" | "ranged" };
  check?: Pick<CheckRoll, "personId" | "success">;
  cast?: Pick<CastRoll, "personId" | "results">;
  use?: { personId: number; action: string; saves?: readonly { targetId: number; success: boolean }[]; results?: readonly { book?: BookEvent; stood?: Stood }[] };
  rest?: { kind: "short" | "long"; people: readonly number[] };
  book?: BookEvent;
  stood?: Stood;
  answered?: string;
}

/** What has just happened, for one person. `goes`: whether a use of this id is one that waits for the same moment, and so does not end it. */
export function justNow(lines: readonly (Line | null | undefined)[], me: number, goes: (action: string) => When | undefined): Just {
  let fight = false;
  let turn: number | undefined;
  let initiative = false;
  let turnStart = false;
  let rested: Just["rested"];
  let deflected = false;
  let turned: Just["turned"];
  let last: Line | null = null;
  for (const l of lines) {
    if (!l || l.talk || l.tell) continue;
    const f = l.fight;
    if (f) {
      rested = undefined;
      if (f.type === "start") {
        fight = initiative = true;
        turn = undefined;
        last = null;
      }
      if (f.type === "end" || (f.type === "leave" && f.over)) fight = initiative = turnStart = deflected = false;
      const to = f.type === "start" || f.type === "turn" ? f.turn : f.type === "leave" && f.next !== "" ? f.turn : undefined;
      if (to !== undefined) {
        // A turn of theirs that is over is something they have done, whatever they did in it.
        if (turn === me) initiative = deflected = false;
        turn = to;
        turnStart = to === me;
      }
      continue;
    }
    last = l;
    if (l.rest?.people.includes(me)) rested = l.rest.kind;
    const when = l.use?.personId === me ? goes(l.use.action) : undefined;
    const did = l.spends?.personId === me || l.attack?.personId === me || l.cast?.personId === me || l.use?.personId === me;
    if (did) {
      if (when !== "initiative") initiative = false;
      if (when !== "initiative" && when !== "turn-start") turnStart = false;
      if (when !== "short-rest" && when !== "rest") rested = undefined;
      deflected = l.use?.action === "deflect-attacks";
    }
    if (l.attack?.targetId === me) turned = l.attack.how;
    if (l.attack?.targetId === me) deflected = l.answered === "Deflect Attacks" && l.attack.hit && !(l.book?.type === "damage" && l.book.taken > 0);
  }
  const changes = last ? [last, ...(last.cast?.results ?? []), ...(last.use?.results ?? [])] : [];
  const fell = changes.find((c) => c.book && c.book.personId !== me && c.stood?.before.state === "up" && c.stood.after.state !== "up");
  const by = last?.attack?.personId ?? last?.cast?.personId ?? last?.use?.personId;
  const saves = [...(last?.check?.personId === me ? [last.check.success] : []), ...(last?.cast?.results ?? []).flatMap((r) => (r.targetId === me && r.save ? [r.save.success] : [])), ...(last?.use?.saves ?? []).flatMap((x) => (x.targetId === me ? [x.success] : []))];
  const missed = (last?.attack?.personId === me && !last.attack.hit) || (last?.cast?.personId === me && last.cast.results.some((r) => r.attack && !r.attack.hit));
  const theirs = (last?.attack && last.attack.personId !== me && last.attack.hit) || (last?.check && last.check.personId !== me && last.check.success) || changes.some((c) => c.book?.type === "damage" && c.book.taken > 0);
  return { fight, mine: turn === me, initiative, turnStart, ...(rested ? { rested } : {}), downed: !!fell, ...(fell?.book ? { fallen: { personId: fell.book.personId, ...(by === undefined ? {} : { by }) } } : {}), failed: missed || saves.includes(false), tested: saves.length > 0, roll: !!theirs, deflected, ...(deflected && turned ? { turned } : {}) };
}

/** What a gate needs to know beside that. */
export interface Moment {
  just: Just;
  /** The app holds the hit it answers. */
  answering?: boolean;
  /** The damage they have just taken: held where the app stops at it and offers what answers it. */
  blow?: { by: number | null; past?: true; held?: true };
  hits: readonly { bare: boolean; cunning: boolean }[];
  /** How often it has been used this turn. */
  times: number;
  cantrip: boolean;
}

/** Said under Features of what the app is offering at this very hit (rulebook-reactions.ts): it can be used, and there. */
export const HELD = "The fight has stopped at it: the answer is offered there.";

/** Why something that waits for a moment is not used now, or nothing. */
export function notNow(when: When | undefined, m: Moment): string {
  const { just } = m;
  const hurt = m.blow !== undefined && !m.blow.past;
  switch (when) {
    case undefined:
      return "";
    case "hit":
    case "hurt":
      if (m.answering) return "";
      if (when === "hit" && hurt && m.blow!.held) return HELD;
      return hurt ? "" : when === "hit" ? "It is a Reaction to a hit, and nothing has just hit them." : "It is a Reaction to damage, and nothing has just hurt them.";
    case "fall":
      // Damage somebody dealt is no fall. The app has a fall only as damage put in by hand.
      return hurt && m.blow!.by === null ? "" : "It is a Reaction to a fall: put in the damage of the fall under Hit Points first.";
    case "roll":
      return m.answering || just.roll ? "" : "It is a Reaction to somebody's roll, and nobody has just rolled damage, or made a check or an attack roll that came out well.";
    case "initiative":
      return just.initiative ? "" : "It goes with rolling Initiative: as a fight begins, before they have done anything in it.";
    case "turn-start":
      return !just.fight || just.turnStart ? "" : just.mine ? "It is for the start of their turn, and they have done something in it already." : "It is for the start of their own turn.";
    case "own-turn-once":
      return !just.fight ? "" : !just.mine ? "It is not their turn yet." : m.times > 0 ? "It is once a turn, and it is used this turn." : "";
    case "short-rest":
      return just.rested === "short" ? "" : "It is for the end of a Short Rest, before they do anything else.";
    case "rest":
      return just.rested ? "" : "It is for the end of a Short or a Long Rest, before they do anything else.";
    case "minute":
      return just.fight ? "It takes a minute or longer, and a turn is six seconds." : "";
    case "downed":
      return just.downed ? "" : "It is for the moment an enemy drops to 0 Hit Points, and none just has.";
    case "failed":
      return just.failed ? "" : "It is for a d20 roll of theirs that has just failed, and none has.";
    case "tested":
      return just.tested ? "" : "It goes with a check or a saving throw of theirs, and they have just made none.";
    case "hit-once":
      return !just.fight ? "" : m.times > 0 ? "Once a turn, and it is used this turn." : m.hits.length > 0 ? "" : "It follows a hit of theirs, and they have landed none this turn.";
    case "bare-hit":
      return !just.fight || m.hits.some((h) => h.bare) ? "" : "It follows a hit with an Unarmed Strike, and they have landed none this turn.";
    case "cunning-hit":
      return !just.fight || m.hits.some((h) => h.cunning) ? "" : "It follows a hit with a Cunning Strike, and none was ticked on a hit of theirs this turn.";
    case "cantrip":
      return !just.fight || m.cantrip ? "" : "It follows a cantrip of theirs that did damage, and they have cast none this turn.";
    case "deflected":
      return !just.fight || just.deflected ? "" : "It follows Deflect Attacks taking a hit down to nothing, and it has not just done that.";
  }
}

/**
 * What something costs, as the turn stands. `attacks`: how many their Attack action holds.
 * classes/paladin/paladin-subclass-oath-of-devotion/level-3-sacred-weapon: "When you take the Attack action". With none
 * begun, this takes it, and its attacks are there to be made.
 */
export function takesOf(takes: Takes, left: TurnLeft, attacks: number): Pick<Spends, "costs" | "attacks" | "gives"> {
  if (takes === "free") return { costs: [] };
  if (takes === "attack") return { costs: ["attack"], attacks };
  if (takes === "attack-action") return left.attacks > 0 || (left.attacked && left.actions === 0) ? { costs: [] } : { costs: ["action"], gives: { attacks } };
  return { costs: [takes satisfies Cost] };
}
