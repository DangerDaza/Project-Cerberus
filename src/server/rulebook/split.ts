// An ooze comes apart in two (src/shared/rulebook-split.ts; docs/rulebook.md R233).
//
// The one it was goes on as one of the two, a size smaller, and the other is a person of the world made for it, as any
// opponent is (opponents.ts), with the same stat block. Both have half of its Hit Points. An enemy's comes by itself as
// soon as the line that set it off is written; on the player's side it is offered like any Reaction (answer.ts).

import { madeByParting } from "../../shared/enemies.ts";
import type { UseRoll } from "../../shared/rulebook-classes.ts";
import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import { opponentNames } from "../../shared/rulebook-encounter.ts";
import { FIGHTERS_MOST, type Fighter } from "../../shared/rulebook-fight.ts";
import { applyEvent, type BookEvent } from "../../shared/rulebook-full.ts";
import { freeNear, sameSquare, squaresApart, squaresOf, type Stand } from "../../shared/rulebook-map.ts";
import { sizeNow } from "../../shared/rulebook-mind.ts";
import { retortsOf, type Retort } from "../../shared/rulebook-retorts.ts";
import { comesApartAt, dueToSplit, halfOf, splitSays, type Splits } from "../../shared/rulebook-split.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { boardNow } from "./board.ts";
import { setPresent } from "./companion.ts";
import { apart } from "./dice.ts";
import { fightNow, halfJoins, markTell } from "./fight.ts";
import { bookEvents, standingIn, standingNow } from "./full.ts";
import { sizedSheet } from "./grapple.ts";
import { getSetting, listSheets, setSheet, sheetOf } from "./light.ts";
import { able } from "./ready.ts";
import { retortNow, useRetort } from "./retorts.ts";
import { linesNow, turnLeftNow } from "./stance.ts";
import { settleAreas } from "./zones.ts";

type Person = { id: number; name: string };

/** One size smaller than somebody is now. */
const smaller = (world: WorldDb, storyId: number, personId: number): Stand["size"] =>
  sizeNow([{ what: "split", personId, who: "", by: personId, source: "", until: "fight" }], personId, sizedSheet(world, storyId, personId).size ?? "medium");

/** Who did the harm that has it come apart, by the newest line that did. */
function whoStruck(world: WorldDb, storyId: number, personId: number): number | undefined {
  const does = splitOf(world, personId)?.does;
  const line = does && linesNow(world, storyId).findLast((l) => comesApartAt(l, personId, does));
  return line?.attack?.personId ?? line?.cast?.personId ?? line?.use?.personId;
}

/**
 * Where the two stand on the map: on the squares it was on as far as they go, the other on the one nearest whoever
 * struck it, so that they are not left out of reach of both; or else beside it. Null where there is no room, undefined
 * on no map.
 */
function standsOf(world: WorldDb, storyId: number, personId: number): { one: Stand; other: Omit<Stand, "personId"> } | null | undefined {
  const board = boardNow(world, storyId);
  const at = board && standOf(board, personId);
  if (!board || !at) return undefined;
  const size = smaller(world, storyId, personId);
  const one: Stand = { ...at, size };
  const there = [...board.stands.filter((s) => s.personId !== personId), one];
  const striker = standOf(board, whoStruck(world, storyId, personId) ?? -1);
  const far = (s: { x: number; y: number }): number => (striker ? squaresApart({ ...s, size }, striker) : 0);
  const was = squaresOf(at, at.size).sort((a, b) => far(a) - far(b));
  const spot = was.map((w) => freeNear(board.ground, one, size, there, (s) => sameSquare(w, s))).find((s) => s) ?? freeNear(board.ground, one, size, there, (s) => squaresApart({ ...s, size }, one) === 1);
  return spot ? { one, other: { x: spot.x, y: spot.y, size } } : null;
}

/** Whether somebody can come apart as they stand: they are of a size for it, there is enough of them, and room for one more. */
export function canSplit(world: WorldDb, storyId: number, personId: number, does: Splits): boolean {
  const fight = fightNow(world, storyId);
  if (!fight || fight.fighters.length >= FIGHTERS_MOST) return false;
  return does.sizes.includes(sizedSheet(world, storyId, personId).size ?? "medium") && standingNow(world, storyId, personId).hp >= does.least && standsOf(world, storyId, personId) !== null;
}

/** What somebody new that came off another is made of. */
interface Made {
  summary: string;
  privateNotes: string;
  sheet: object;
}

/** Who came off somebody: one that was taken back with an earlier time and is in nothing of this story, or somebody new by this name (an ooze's other half; a Troll's limb, limbs.ts). */
export function pieceOf(world: WorldDb, storyId: number, of: Person, size: Stand["size"], called: string, made: () => Made): Person {
  const scene = world.currentScene(storyId)!;
  const met = new Set([...(fightNow(world, storyId)?.fighters ?? []).map((f) => f.personId), ...bookEvents(world, storyId).map((e) => e.personId)]);
  for (const [id, s] of Object.entries(listSheets(world))) {
    const person = s.piece?.of === of.id && s.size === size && !met.has(Number(id)) && !world.getCastMember(scene.id, Number(id))?.present ? world.getPerson(Number(id)) : undefined;
    if (person) return person;
  }
  const { sheet, ...said } = made();
  const [name] = opponentNames(called, 1, [...(of.name.startsWith(called) ? [called] : []), ...world.listPeople().map((p) => p.name)]);
  const person = world.createPerson({ name: name!, role: "cast", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", ...said });
  setSheet(world, person.id, { ...sheet, size, piece: { of: of.id } });
  return person;
}

const otherHalf = (world: WorldDb, storyId: number, of: Person, size: Stand["size"]): Person =>
  pieceOf(world, storyId, of, size, of.name.replace(/ \d+$/, ""), () => ({ summary: world.getPerson(of.id)?.summary ?? "", privateNotes: madeByParting(of.name), sheet: sheetOf(world, of.id) }));

/** They come apart. `write` puts the Reaction's own line into the story; the other half joins the fight after it. */
export function comesApart(world: WorldDb, storyId: number, person: Person, use: UseRoll, write: (says: string, more: Partial<DiceRoll>) => DiceRoll): DiceRoll {
  const me = fightNow(world, storyId)?.fighters.find((f) => f.personId === person.id);
  const stands = standsOf(world, storyId, person.id);
  if (!me || stands === null) throw new UserError(`${person.name} has no room to come apart.`, 409);
  const other = otherHalf(world, storyId, person, smaller(world, storyId, person.id));
  const hp = halfOf(standingNow(world, storyId, person.id).hp);
  use.results = [person, other].map((p) => {
    const { standing: before, max } = standingIn(world, storyId, p.id);
    const book: BookEvent = { type: "set", personId: p.id, who: p.name, hp, max };
    return { book, stood: { before, after: applyEvent(before, book), max } };
  });
  use.notes.push("The Hit Points that were left are divided evenly between the two, rounded down.");
  const roll = write(splitSays(person.name, other.name), { gives: [{ what: "split", personId: person.id, who: person.name, by: person.id, source: use.name, until: "fight", amount: 1 }], ...(stands ? { board: { stands: [stands.one] } } : {}) });
  setPresent(world, storyId, other, true);
  halfJoins(world, storyId, other, me, stands ? { ...stands.other, personId: other.id } : undefined);
  settleAreas(world, storyId);
  return roll;
}

const splitOf = (world: WorldDb, personId: number): (Retort & { does: Splits }) | undefined => retortsOf(sheetOf(world, personId)).find((r): r is Retort & { does: Splits } => r.does.is === "splits");

let settling = false;
/**
 * Every enemy that what has just been done to it has come apart does, for its Reaction. Called once a line is written
 * and nothing can change it any more (dice.ts), so that it makes no difference what did the harm: a blow, a spell, a
 * breath, or an area they stand in. It is one thing with the line that set it off, and is taken back with it.
 */
export function settleSplits(world: WorldDb, storyId: number): void {
  if (settling) return;
  const foes = (fightNow(world, storyId)?.fighters ?? []).filter((f) => f.side === "against" && splitOf(world, f.personId));
  if (foes.length === 0 || getSetting(world).foesPlain) return;
  settling = true;
  try {
    for (const f of foes) comesApartNow(world, storyId, f, splitOf(world, f.personId)!);
  } finally {
    settling = false;
  }
}

function comesApartNow(world: WorldDb, storyId: number, f: Fighter, split: Retort & { does: Splits }): void {
  if (!dueToSplit(linesNow(world, storyId), f.personId, split.does, split.name)) return;
  if (!able(world, storyId, f.personId) || turnLeftNow(world, storyId, f.personId)?.left.reaction !== true || !retortNow(world, storyId, { id: f.personId, name: f.name }, split.name)) return;
  apart(() => {
    try {
      useRetort(world, storyId, { personId: f.personId, action: `${ACT_ID}${split.name}` }, { writing: false, answering: true });
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      return;
    }
    const pending = world.pendingEvents(storyId).map((m) => ({ id: m.id, roll: m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null }));
    const from = pending.findLastIndex((m) => m.roll !== null && comesApartAt(m.roll, f.personId, split.does));
    if (from < 0) return;
    const roll = pending[from]!.roll!;
    const by = roll.attack?.personId ?? roll.cast?.personId ?? roll.use?.personId;
    markTell(world, storyId, pending[from]!.id, pending.length - from, fightNow(world, storyId)?.fighters.find((x) => x.personId === by)?.side === "with");
  });
}
