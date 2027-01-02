// A Wraith raises the spirit of somebody who has just died (src/shared/rulebook-raises.ts; docs/rulebook.md R258).
//
// monsters-a-z/wraith: "The target’s spirit rises as a Specter in the space of its corpse or in the nearest unoccupied
// space. The specter is under the wraith’s control." What rises is a person of the world made for it, as a Troll's limb
// is (limbs.ts), with the book's own stat block. It is on the Wraith's side, and acts right after it. The press makes
// two lines, which come off together.

import { madeByRaising } from "../../shared/enemies.ts";
import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { attacksOf, type DamagePart } from "../../shared/rulebook-attack.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import { opponentSummary } from "../../shared/rulebook-encounter.ts";
import { FIGHTERS_MOST } from "../../shared/rulebook-fight.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import { freeNear, type Stand } from "../../shared/rulebook-map.ts";
import { bodyWhy, raiseSays, raisesOf, type Raise } from "../../shared/rulebook-raises.ts";
import { sheetFromStatBlock } from "../../shared/rulebook-sheet.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { actsSpent, askedOf, spentWhy } from "./acts.ts";
import { boardNow } from "./board.ts";
import { diedAgo } from "./cast.ts";
import { setPresent } from "./companion.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { fightNow, markTell, risenJoins } from "./fight.ts";
import { sceneIds, standingNow } from "./full.ts";
import { srd } from "./library.ts";
import { setSheet, sheetOf } from "./light.ts";
import { reachesNow } from "./reaches.ts";
import { sheetIn } from "./shape.ts";
import { pieceOf } from "./split.ts";
import { charge, turnLeftNow } from "./stance.ts";

type Person = { id: number; name: string };

const askedFor = (raw: unknown): string => ((id) => (typeof id === "string" && id.startsWith(ACT_ID) ? id.slice(ACT_ID.length) : ""))((raw as { action?: unknown } | null)?.action);

export function isRaise(world: WorldDb, storyId: number, raw: unknown): boolean {
  const id = Number((raw as { personId?: unknown } | null)?.personId);
  return world.getPerson(id) !== undefined && raisesOf(sheetIn(world, storyId, id)).some((x) => x.name === askedFor(raw));
}

/** The book's own creature that rises, and its sheet. */
export function blockNamed(name: string) {
  const entry = srd().ofKind("creature").find((c) => c.name === name);
  const block = entry && srd().entry(entry.id);
  return block?.entry.kind === "creature" ? { made: block.entry, sheet: sheetFromStatBlock(block.entry, block.statBlock).sheet } : undefined;
}

const blockOf = (raise: Raise) => blockNamed(raise.into);

/** What one blow of what rises deals, for whoever weighs whether to raise it. */
export const risenBlow = (raise: Raise): readonly DamagePart[] => ((sheet) => (sheet ? (attacksOf(sheet)[0]?.damage ?? []) : []))(blockOf(raise)?.sheet);

/** Everybody in the fight who rose out of somebody's body: whose, and at whose will. */
const risenIn = (world: WorldDb, storyId: number): { id: number; of: number; by: number }[] =>
  (fightNow(world, storyId)?.fighters ?? []).flatMap((f) => ((p) => (p?.by !== undefined ? [{ id: f.personId, of: p.of, by: p.by }] : []))(sheetOf(world, f.personId).piece));

/** Why one body does not do, or nothing. */
function notBody(world: WorldDb, storyId: number, person: Person, raise: Raise, body: Person): string {
  const why = bodyWhy(body.name, diedAgo(world, storyId, body.id), {
    humanoid: (kindOf(sheetOf(world, body.id)) ?? "Humanoid") === "Humanoid",
    risen: risenIn(world, storyId).some((r) => r.of === body.id),
  });
  return why || reachesNow(world, storyId, person).far(body.id, { feet: raise.within });
}

/** The bodies that somebody's spirit would rise from now. */
export const bodiesFor = (world: WorldDb, storyId: number, person: Person, raise: Raise): number[] =>
  sceneIds(world, storyId).filter((id) => id !== person.id && standingNow(world, storyId, id).state === "dead" && notBody(world, storyId, person, raise, { id, name: "" }) === "");

/** Why it cannot be done at all now, or nothing. */
export function raiseWhy(world: WorldDb, storyId: number, person: Person, raise: Raise): string {
  const fight = fightNow(world, storyId);
  const turn = turnLeftNow(world, storyId, person.id);
  if (!fight || !turn) return "It is for a fight, where what rises joins in.";
  const spent = spentWhy(raise, actsSpent(world, storyId, person.id));
  if (spent) return spent;
  const lacks = missing(turn.left, turn.mine, ["action"]);
  if (lacks) return lacks;
  const mine = risenIn(world, storyId).filter((r) => r.by === person.id && standingNow(world, storyId, r.id).state !== "dead");
  if (mine.length >= raise.most) return `They have ${raise.most} under their control, and no more than that.`;
  if (fight.fighters.length >= FIGHTERS_MOST) return "There is no room in this fight for one more.";
  return bodiesFor(world, storyId, person, raise).length === 0 ? `No Humanoid who died in the last minute lies within ${raise.within} feet of them.` : "";
}

export const raiseViews = (world: WorldDb, storyId: number, person: Person): ActionView[] =>
  raisesOf(sheetIn(world, storyId, person.id)).map((raise) => ({
    id: `${ACT_ID}${raise.name}`,
    name: raise.name,
    feature: raise.name,
    says: raise.text,
    takes: "action",
    costs: "their action",
    asks: [{ kind: "target", label: "Whose spirit", self: false, others: true, only: bodiesFor(world, storyId, person, raise) }],
    why: raiseWhy(world, storyId, person, raise),
  }));

/** Where it rises: where the body lies, or as near to it as there is room. */
function risesAt(world: WorldDb, storyId: number, body: number, size: Stand["size"]): Omit<Stand, "personId"> | undefined {
  const board = boardNow(world, storyId);
  const at = board && standOf(board, body);
  if (!board || !at) return undefined;
  const spot = freeNear(board.ground, at, size, board.stands.filter((s) => standingNow(world, storyId, s.personId).state !== "dead"));
  return spot && { x: spot.x, y: spot.y, size };
}

/** Somebody uses one of them. `{ personId, action, target }`: its id, and whose body. */
export function useRaise(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, r, person, here, sheet } = askedOf(world, storyId, raw, opts);
  const raise = raisesOf(sheet).find((x) => x.name === askedFor(raw));
  if (!raise) throw new UserError(`${person.name}'s sheet has no such action.`, 409);
  const body = here.includes(Number(r.target)) ? world.getPerson(Number(r.target)) : undefined;
  const why = (body && standingNow(world, storyId, body.id).state === "dead" && turnLeftNow(world, storyId, person.id) ? notBody(world, storyId, person, raise, body) : "") || raiseWhy(world, storyId, person, raise);
  if (why) throw new UserError(`${person.name}: ${why}`, 409);
  if (!body) throw new UserError(`Say whose spirit ${raise.name} is for.`);
  const no = notBody(world, storyId, person, raise, body);
  if (no) throw new UserError(no, 409);
  const block = blockOf(raise);
  if (!block) throw new UserError(`The rule book has no ${raise.into}.`, 409);
  const { made } = block;

  beginRoll("use", raw);
  const paid = charge(world, storyId, person, ({ left, mine }) => ((lacks) => (lacks ? { problem: lacks } : { costs: ["action"] }))(missing(left, mine, ["action"])));
  const size = made.sizes[0]!.toLowerCase() as Stand["size"];
  const risen = pieceOf(world, storyId, body, size, made.name, () => ({
    summary: opponentSummary(made.name, made.sizes, made.type),
    privateNotes: madeByRaising(body.name),
    sheet: block.sheet,
  }));
  setSheet(world, risen.id, { ...sheetOf(world, risen.id), piece: { of: body.id, by: person.id } });
  const at = risesAt(world, storyId, body.id, size);
  const use: UseRoll = { personId: person.id, who: person.name, action: `${ACT_ID}${raise.name}`, name: raise.name, spent: [], notes: [] };
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid };
  const first = writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${person.name} uses ${raise.name}. ${raiseSays(person.name, body.name, risen.name)}`, data: roll }).id;
  setPresent(world, storyId, risen, true);
  risenJoins(world, storyId, risen, fightNow(world, storyId)!.fighters.find((f) => f.personId === person.id)!, at ? { ...at, personId: risen.id } : undefined);
  markTell(world, storyId, first, world.listMessages(storyId).filter((m) => m.id >= first).length);
  return roll;
}
