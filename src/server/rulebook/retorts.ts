// The Reactions of a stat block that answer a blow (src/shared/rulebook-retorts.ts; docs/rulebook.md R230, R232, R233): what
// each looks like among somebody's features, whom it could be done with, and the line one makes. When it is taken, and
// what it does to the blow, is the business of whatever answers a blow (answer.ts).

import { ACT_ID, actsOf, readAct } from "../../shared/rulebook-acts.ts";
import { attacksOf } from "../../shared/rulebook-attack.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import { droppedFor } from "../../shared/rulebook-heat-metal.ts";
import { fellFor } from "../../shared/rulebook-drops.ts";
import { INK_STAYS } from "../../shared/rulebook-ink.ts";
import { squaresOf, type Stand } from "../../shared/rulebook-map.ts";
import { retortsOf, type Retort } from "../../shared/rulebook-retorts.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { actReaches, actsSpent, askedOf, reacts, spentWhy, useAct } from "./acts.ts";
import { boardNow, leftAt, writeMove } from "./board.ts";
import { dieOf, noTape, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { standingNow } from "./full.ts";
import { sizedSheet } from "./grapple.ts";
import { wearerOf } from "./guardian.ts";
import { feetNow } from "./react.ts";
import { inkAsks, inks, inkWhy } from "./ink.ts";
import { sheetIn } from "./shape.ts";
import { canSplit, comesApart } from "./split.ts";
import { charge, lastingNow } from "./stance.ts";
import { opening } from "./tell.ts";
import { vitalsNow } from "./used.ts";
import { tornBy } from "./vanish.ts";
import { wieldable } from "./wield.ts";
import { settleAreas } from "./zones.ts";

type Person = { id: number; name: string };

const WAITS = "It answers a blow: the fight stops as one lands, and offers it there.";
const HELPS = "It is for a roll that fails by no more than it adds, and is offered there.";
const ITSELF = "It comes by itself, as somebody near begins a turn or ends a move.";
const onFoot = (x: Retort): boolean => x.does.is === "stares" || x.does.is === "follows" || x.does.is === "shrieks";
/** Why there is nothing to press for one of them. */
const waitsFor = (x: Retort): string => (x.does.is === "helps" ? HELPS : onFoot(x) ? ITSELF : WAITS);

/** One that is pressed: for what somebody else has just done beside them, and not for a blow. */
const pressed = (x: Retort | undefined): x is Retort & { does: { is: "inks"; cube: number; near: number } } => x?.does.is === "inks" && x.does.near !== undefined;

const askedFor = (raw: unknown): string => ((id) => (typeof id === "string" && id.startsWith(ACT_ID) ? id.slice(ACT_ID.length) : ""))((raw as { action?: unknown } | null)?.action);

/** Whether a request is for one of these. */
export function isRetort(world: WorldDb, storyId: number, raw: unknown): boolean {
  const id = Number((raw as { personId?: unknown } | null)?.personId);
  return world.getPerson(id) !== undefined && retortsOf(sheetIn(world, storyId, id)).some((x) => x.name === askedFor(raw));
}

/** The one of them by this name that somebody can take now: it is not used up, and for a Parry they hold something to turn a blow with. */
export function retortNow(world: WorldDb, storyId: number, person: Person, name: string): Retort | undefined {
  const sheet = sheetIn(world, storyId, person.id);
  const retort = retortsOf(sheet).find((x) => x.name === name);
  if (!retort || spentWhy(retort, actsSpent(world, storyId, person.id))) return undefined;
  if (retort.does.is === "splits") return canSplit(world, storyId, person.id, retort.does) ? retort : undefined;
  if (retort.does.is !== "parries") return retort;
  const on = lastingNow(world, storyId);
  const armed = attacksOf(sheet).some((a) => a.reach !== "ranged" && !droppedFor(on, person.id, a) && !fellFor(on, person.id, a) && wieldable(world, person, sheet, a));
  return armed ? retort : undefined;
}

/** Somebody one of them can be done with or to. */
export interface Mark {
  id: number;
  who: string;
  ac?: number;
  hp?: number;
  /** Somebody of the other side gets to strike as the two change places. */
  opens?: true;
}

const ONE_SQUARE = (size: Stand["size"]): boolean => squaresOf({ x: 0, y: 0 }, size).length === 1;

/**
 * Whom one of them could be done with or to now, the best of them first, or null where it is for nobody in particular.
 * `foe`: whoever struck.
 */
export function marksNow(world: WorldDb, storyId: number, person: Person, retort: Retort, foe: number): Mark[] | null {
  const { does } = retort;
  if (does.is === "shields") {
    const wearer = wearerOf(world, storyId, person.id);
    return wearer === undefined ? [] : [{ id: wearer, who: world.getPerson(wearer)?.name ?? "" }];
  }
  if (does.is !== "uses" && does.is !== "swaps") return null;
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const mine = fighters.find((f) => f.personId === person.id);
  if (does.is === "uses") {
    const act = actsOf(sheetIn(world, storyId, person.id)).find((a) => a.name === does.act);
    if (!act) return [];
    // Whoever struck, or somebody else who fights them, where that one is out of its reach or has nothing for it.
    const others = fighters.filter((f) => f.side !== mine?.side && f.personId !== foe && standingNow(world, storyId, f.personId).state !== "dead").map((f) => f.personId);
    return [foe, ...others].filter((id) => !("problem" in actReaches(world, storyId, person, act, [id]))).map((id) => ({ id, who: world.getPerson(id)?.name ?? "" }));
  }
  if (!ONE_SQUARE(sizedSheet(world, storyId, person.id).size ?? "medium")) return [];
  const board = boardNow(world, storyId);
  return fighters
    .filter((f) => f.side === mine?.side && f.personId !== person.id && standingNow(world, storyId, f.personId).state === "up")
    .filter((f) => ["small", "medium"].includes(sizedSheet(world, storyId, f.personId).size ?? "medium") && (feetNow(world, storyId, person.id, f.personId) ?? 0) <= does.feet)
    .map((f): Mark => {
      const at = board && standOf(board, f.personId);
      return { id: f.personId, who: f.name, ac: vitalsNow(world, storyId, f.personId).ac, hp: standingNow(world, storyId, f.personId).hp, ...(at && leftAt(world, storyId, person.id, at).length > 0 ? { opens: true as const } : {}) };
    })
    .sort((a, b) => b.hp! - a.hp!);
}

/** What each of them looks like on the screen where class features are used. Only an octopus's ink is ever pressed there. */
export function retortViews(world: WorldDb, storyId: number, person: Person): ActionView[] {
  return retortsOf(sheetIn(world, storyId, person.id)).map((x) => ({
    id: `${ACT_ID}${x.name}`,
    name: x.name,
    feature: x.name,
    says: x.text,
    takes: "reaction",
    costs: "a Reaction",
    asks: pressed(x) ? inkAsks() : [],
    why: pressed(x) ? spentWhy(x, actsSpent(world, storyId, person.id)) || inkWhy(world, storyId, person, x.does.near) : waitsFor(x),
  }));
}

/**
 * Somebody takes one of them, at the blow the app holds for it. What has the attack made again after it says what it did
 * to the blow in `answer`. `{ personId, action, target?, back? }`: `back` is a missile that was caught and goes on to
 * somebody else, which is part of the Reaction that caught it.
 */
export function useRetort(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean; answering?: true }): DiceRoll {
  const { scene, r, person } = askedOf(world, storyId, raw, opts);
  const asked = retortsOf(sheetIn(world, storyId, person.id)).find((x) => x.name === askedFor(raw));
  if (pressed(asked) && !opts.answering) {
    const why = inkWhy(world, storyId, person, asked.does.near);
    if (why) throw new UserError(`${person.name}: ${why}`, 409);
  } else if (!opts.answering || asked?.does.is === "helps") throw new UserError(`${person.name}: ${asked ? waitsFor(asked) : WAITS}`, 409);
  const back = r.back === true ? asked : undefined;
  if (back?.does.is === "catches") return useAct(world, storyId, { personId: person.id, target: r.target }, { writing: opts.writing, answers: { act: readAct({ name: back.name, text: back.does.back })!, paid: true, asked: raw } });
  const retort = retortNow(world, storyId, person, askedFor(raw));
  if (!retort) throw new UserError(`${person.name} cannot do that now.`, 409);
  const { does } = retort;
  if (does.is === "uses") return useAct(world, storyId, { personId: person.id, action: `${ACT_ID}${does.act}`, target: r.target }, { writing: opts.writing, answers: { asked: raw } });

  // It is made for the blow that waits, and is not thrown again by itself.
  noTape();
  const use: UseRoll = { personId: person.id, who: person.name, action: `${ACT_ID}${retort.name}`, name: retort.name, spent: [], notes: [] };
  const write = (says: string, more: Partial<DiceRoll> = {}): DiceRoll => {
    const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...charge(world, storyId, person, reacts), ...more };
    writeRoll(world, { storyId, sceneId: scene.id, text: `Reaction. ${person.name} uses ${retort.name}. ${says}`, data: roll });
    return roll;
  };
  if (does.is === "parries") {
    use.answer = { guard: does.guard };
    use.notes.push(`${does.guard} more Armor Class, against this attack alone.`);
    return write(`${person.name} brings a weapon up against the blow.`);
  }
  if (does.is === "whirls") {
    use.answer = { guard: does.guard };
    use.notes.push(`${does.guard} more Armor Class, against this attack alone.`);
    return write(`Sand whirls up around ${person.name}.`);
  }
  if (does.is === "shields") {
    const wearer = world.getPerson(Number(r.target));
    if (!wearer || wearerOf(world, storyId, person.id) !== wearer.id) throw new UserError(`Nobody here wears the amulet ${person.name} is bound to.`, 409);
    use.notes.push(`${does.plus} more Armor Class for ${wearer.name}, until ${person.name}'s next turn begins.`);
    return write(`${person.name} steps in for ${wearer.name}.`, { gives: [{ what: "ac", personId: wearer.id, who: wearer.name, by: person.id, source: retort.name, until: "start", amount: does.plus }] });
  }
  // What comes as somebody walks or as their turn begins answers no blow.
  if (onFoot(retort)) throw new UserError(`${person.name}: ${ITSELF}`, 409);
  if (does.is === "catches") {
    const { count, sides, plus } = does.off;
    const dice = Array.from({ length: count }, () => dieOf(person.id, sides));
    const less = dice.reduce((a, b) => a + b, plus);
    use.answer = { less };
    use.notes.push(`${count}d${sides} + ${plus}: ${dice.join(" + ")} + ${plus}, ${less} off its damage.`);
    return write(`${person.name} snatches at what flies at them.`);
  }

  if (does.is === "splits") return comesApart(world, storyId, person, use, write);
  if (does.is === "inks") return inks(world, storyId, person, does, r.choice !== INK_STAYS, write);

  const ally = world.getPerson(Number(r.target));
  const board = boardNow(world, storyId);
  const [me, at] = [board && standOf(board, person.id), ally && board && standOf(board, ally.id)];
  if (!ally || (board && (!me || !at))) throw new UserError(`${person.name} has nobody beside them to change places with.`, 409);
  const says = `${person.name} and ${ally.name} change places, and the blow is ${ally.name}'s to take.`;
  // With no map nobody is beside them any more but whoever comes up to them.
  if (!me || !at) return write(says, { away: [{ personId: person.id }] });
  const stands: Stand[] = [{ ...me, x: at.x, y: at.y }, { ...at, x: me.x, y: me.y }];
  // rules-glossary/rules-definitions/grappled-condition: a grip ends where the two are farther apart than it reaches.
  const more = tornBy(world, storyId, board!, stands, [person.id, ally.id]);
  // rules-glossary/rules-definitions/opportunity-attacks: whoever "leaves your reach using its action, its Bonus Action,
  // its Reaction, or one of its speeds" is struck at right before it does. The ally is moved, and uses nothing of theirs.
  const opens = leftAt(world, storyId, person.id, at);
  if (opens.length === 0) {
    const roll = write(says, { ...more, board: { stands } });
    settleAreas(world, storyId);
    return roll;
  }
  const roll = write(`${person.name} reaches for ${ally.name}, to change places.`, more);
  for (const by of opens) if (opening(world, storyId, by, person.id, person.name)) return roll;
  writeMove(world, storyId, { who: "", you: "", says }, { board: { stands } });
  settleAreas(world, storyId);
  return roll;
}
