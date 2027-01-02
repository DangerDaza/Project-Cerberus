// The Reactions of a stat block that have it somewhere else at once (docs/rulebook.md R253): a Mummy Lord gone in a whirl of
// sand from under a blow, and a Nalfeshnee that is beside whoever has just walked away from it. And a Shrieker Fungus, which
// answers the same walk with a shriek.

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import type { UseRoll } from "../../shared/rulebook-classes.ts";
import { standOf, type Board } from "../../shared/rulebook-board.ts";
import { heldBy, holding } from "../../shared/rulebook-grapple.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { feetApart, squaresApart, type Stand } from "../../shared/rulebook-map.ts";
import { retortsOf, type Answers } from "../../shared/rulebook-retorts.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { reacts } from "./acts.ts";
import { boardNow, jumpSpot, walkOf, writeMove } from "./board.ts";
import { apart, noTape, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { standingNow } from "./full.ts";
import { getSetting } from "./light.ts";
import { keptOff } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { cannotSee } from "./sight.ts";
import { charge, lastingNow, linesNow, turnLeftNow } from "./stance.ts";
import { canAct } from "./tilts.ts";
import { settleAreas } from "./zones.ts";

type Person = { id: number; name: string };

/** Who is no longer held, or holds nobody any more, once these stand where they do: "if the distance between the Grappled target and the grappler exceeds the grapple's range". */
export function tornBy(world: WorldDb, storyId: number, board: Board, stands: readonly Stand[], ids: readonly number[]): { away?: { personId: number }[] } {
  const on = lastingNow(world, storyId);
  const now = (id: number): Stand | undefined => stands.find((s) => s.personId === id) ?? standOf(board, id);
  const torn = (id: number): boolean => [...heldBy(on, id).map((g) => g.by), ...holding(on, id).map((g) => g.personId)].some((o) => ((a, b) => a !== undefined && b !== undefined && squaresApart(a, b) > 1)(now(id), now(o)));
  const away = ids.filter(torn).map((personId) => ({ personId }));
  return away.length > 0 ? { away } : {};
}

const list = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Everybody somebody fights who is there and lives, and whom they see. */
function foesSeen(world: WorldDb, storyId: number, me: Person): Person[] {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = fighters.find((f) => f.personId === me.id)?.side;
  return fighters
    .filter((f) => f.side !== side && standingNow(world, storyId, f.personId).state !== "dead")
    .map((f) => ({ id: f.personId, name: f.name }))
    .filter((f) => cannotSee(world, storyId, me, f) === undefined);
}

/**
 * The blow is made, and the sand takes the mummy somewhere else if it still stands: where the most of those it fights are
 * near enough to be Blinded by it, and the nearest of such places. With no map it comes out beside whoever struck.
 */
export function whirlsOff(world: WorldDb, storyId: number, me: Person, name: string, does: Extract<Answers, { is: "whirls" }>, struck: number): void {
  if (standingNow(world, storyId, me.id).state !== "up") return;
  const board = boardNow(world, storyId);
  const v = board && walkOf(world, storyId, me.id, board);
  const from = board && standOf(board, me.id);
  const blinds = foesSeen(world, storyId, me).filter((f) => !keptOff(world, storyId, f.id, "blinded", me.id));
  const near = (at: Stand): Person[] => blinds.filter((f) => ((s) => s !== undefined && feetApart(at, s) <= does.near)(standOf(board!, f.id)));
  const spot = board && v && from ? jumpSpot(board, v, does.feet, (at) => near(at).length * 100 - feetApart(from, at) / 100) : null;
  const caught = spot ? near(spot.at) : board && from ? [] : blinds.filter((f) => f.id === struck);
  const gives = caught.map((f): Given => ({ what: "blinded", personId: f.id, who: f.name, by: me.id, source: name, until: "end" }));
  const goes = spot && from ? `${me.name} is gone in a whirl of sand, and stands ${feetApart(from, spot.at)} feet from there.` : `${me.name} is gone in a whirl of sand, and out of it again.`;
  const says = `${goes}${caught.length > 0 ? ` ${list(caught.map((f) => f.name))} cannot see for it until ${me.name}'s next turn is over.` : ""}`;
  writeMove(world, storyId, { who: "", you: "", says }, { ...(gives.length > 0 ? { gives } : {}), ...(spot ? { board: { stands: [spot.at] }, ...tornBy(world, storyId, board!, [spot.at], [me.id]) } : {}) });
  if (spot) settleAreas(world, storyId);
}

/** What its blows reach, and so what it need not go after. */
const BESIDE_FEET = 10;

/**
 * Somebody's move is over. monsters-a-z/nalfeshnee: "Another creature the nalfeshnee can see ends its move within 120 feet
 * of the nalfeshnee." It goes after whoever it fights, and only where nobody else it fights is left within its reach.
 */
export function pursues(world: WorldDb, storyId: number, moverId: number): void {
  const fight = fightNow(world, storyId);
  const mover = fight?.fighters.find((f) => f.personId === moverId);
  if (!fight || !mover || standingNow(world, storyId, moverId).state !== "up") return;
  for (const f of fight.fighters) {
    if (f.own || f.side === mover.side || (f.side === "against" && getSetting(world).foesPlain)) continue;
    const retort = retortsOf(sheetIn(world, storyId, f.personId)).find((x) => x.does.is === "follows");
    if (retort?.does.is !== "follows") continue;
    const { does } = retort;
    const me = { id: f.personId, name: f.name };
    const board = boardNow(world, storyId);
    const [at, to] = [board && standOf(board, me.id), board && standOf(board, moverId)];
    if (!board || !at || !to || standingNow(world, storyId, me.id).state !== "up" || !canAct(world, storyId, me.id) || turnLeftNow(world, storyId, me.id)?.left.reaction !== true) continue;
    const gap = feetApart(at, to);
    if (gap > does.feet || gap <= BESIDE_FEET || cannotSee(world, storyId, me, { id: moverId, name: mover.name }) !== undefined) continue;
    const beside = (s: Stand | undefined): boolean => s !== undefined && feetApart(at, s) <= BESIDE_FEET;
    if (fight.fighters.some((x) => x.side !== f.side && standingNow(world, storyId, x.personId).state === "up" && beside(standOf(board, x.personId)))) continue;
    const v = walkOf(world, storyId, me.id, board);
    const spot = v && jumpSpot(board, v, does.feet, (s) => (feetApart(s, to) <= does.near ? 100 - feetApart(s, to) - feetApart(at, s) / 1000 : null));
    if (!spot) continue;
    apart(() => {
      noTape();
      const use: UseRoll = { personId: me.id, who: me.name, action: `${ACT_ID}${retort.name}`, name: retort.name, spent: [], notes: [] };
      const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, began: true, use, ...charge(world, storyId, me, reacts), board: { stands: [spot.at] }, ...tornBy(world, storyId, board, [spot.at], [me.id]) };
      const text = `Reaction. ${me.name} uses ${retort.name}. ${me.name} is gone, and stands ${feetApart(spot.at, to)} feet from ${mover.name}.`;
      writeRoll(world, { storyId, sceneId: world.currentScene(storyId)!.id, text, data: roll });
      settleAreas(world, storyId);
    });
  }
}

/** Somebody has walked near a Shrieker Fungus that they fight: it shrieks, and goes on for a minute, which is the rest of most fights. */
export function shrieksAt(world: WorldDb, storyId: number, moverId: number): void {
  const fight = fightNow(world, storyId);
  const mover = fight?.fighters.find((f) => f.personId === moverId);
  if (!fight || !mover) return;
  for (const f of fight.fighters) {
    if (f.own || f.side === mover.side) continue;
    const retort = retortsOf(sheetIn(world, storyId, f.personId)).find((x) => x.does.is === "shrieks");
    if (retort?.does.is !== "shrieks") continue;
    const { does } = retort;
    const me = { id: f.personId, name: f.name };
    const board = boardNow(world, storyId);
    const [at, to] = [board && standOf(board, me.id), board && standOf(board, moverId)];
    if (!at || !to || feetApart(at, to) > does.feet || standingNow(world, storyId, me.id).state !== "up" || !canAct(world, storyId, me.id) || turnLeftNow(world, storyId, me.id)?.left.reaction !== true) continue;
    const action = `${ACT_ID}${retort.name}`;
    const lines = linesNow(world, storyId);
    if (lines.slice(lines.findLastIndex((l) => l.fight?.type === "start") + 1).some((l) => l.use?.personId === me.id && l.use.action === action)) continue;
    apart(() => {
      noTape();
      const use: UseRoll = { personId: me.id, who: me.name, action, name: retort.name, spent: [], notes: [] };
      const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, began: true, use, ...charge(world, storyId, me, reacts) };
      const text = `Reaction. ${me.name} uses ${retort.name}. It shrieks as ${mover.name} comes near, and goes on for a minute. It is heard ${does.heard} feet away.`;
      writeRoll(world, { storyId, sceneId: world.currentScene(storyId)!.id, text, data: roll });
    });
  }
}
