// A Troll loses a limb, and the limb fights on (docs/rulebook.md R250).
//
// monsters-a-z/troll: "If the troll ends any turn Bloodied and took 15+ Slashing damage during that turn, one of the
// troll's limbs is severed, falls into the troll's space, and becomes a Troll Limb." Any turn, so it is looked for
// each time one passes (fight.ts, `passTurn`). The limb is a person of the world made for it, as the other half of an
// ooze is (split.ts), with the book's own stat block. What the Troll is short of it has a level of Exhaustion for, until
// it regains Hit Points. Nobody decides it: an enemy that fights plainly loses them too.

import { madeBySevering } from "../../shared/enemies.ts";
import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import { limbsMissing } from "../../shared/rulebook-clings.ts";
import { opponentSummary } from "../../shared/rulebook-encounter.ts";
import { FIGHTERS_MOST, type Fighter } from "../../shared/rulebook-fight.ts";
import { overlap, squaresApart, squaresOf, type Stand } from "../../shared/rulebook-map.ts";
import { sheetFromStatBlock } from "../../shared/rulebook-sheet.ts";
import { shedSays, traitOf } from "../../shared/rulebook-traits.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { actsSpent, spentWhy } from "./acts.ts";
import { boardNow } from "./board.ts";
import { setPresent } from "./companion.ts";
import { apart, noTape, writeRoll } from "./dice.ts";
import { fightNow, limbJoins } from "./fight.ts";
import { standingIn } from "./full.ts";
import { srd } from "./library.ts";
import { sheetIn } from "./shape.ts";
import { pieceOf } from "./split.ts";
import { lastingNow, linesNow } from "./stance.ts";
import { eventsOf } from "./traits.ts";

/** The lines of the turn that is on, without the one that began it. */
function turnLines(world: WorldDb, storyId: number): DiceRoll[] {
  const lines = linesNow(world, storyId);
  return lines.slice(lines.findLastIndex((l) => l.fight !== undefined && l.fight.type !== "join" && l.fight.type !== "side" && !(l.fight.type === "leave" && !l.fight.next)) + 1);
}

/** Where a limb comes down: in the Troll's own space, where no other lies yet, on the square nearest whoever cut it off. */
function fallsTo(world: WorldDb, storyId: number, troll: number, by: number | undefined): Omit<Stand, "personId"> | undefined {
  const board = boardNow(world, storyId);
  const at = board && standOf(board, troll);
  if (!board || !at) return undefined;
  const striker = by === undefined ? undefined : standOf(board, by);
  const free = (s: { x: number; y: number }): boolean => !board.stands.some((x) => x.personId !== troll && overlap({ ...s, size: "small" }, x));
  const far = (s: { x: number; y: number }): number => (striker ? squaresApart({ ...s, size: "small" }, striker) : 0);
  const spot = squaresOf(at, at.size).sort((a, b) => Number(free(b)) - Number(free(a)) || far(a) - far(b))[0]!;
  return { x: spot.x, y: spot.y, size: "small" };
}

/** Takes a limb off everybody this turn cut enough of. Answers whether one fell, since it may be the next to act. */
export function losesLimbs(world: WorldDb, storyId: number): boolean {
  const fallen = (fightNow(world, storyId)?.fighters ?? []).map((f) => losesOne(world, storyId, f));
  return fallen.includes(true);
}

function losesOne(world: WorldDb, storyId: number, f: Fighter): boolean {
  const scene = world.currentScene(storyId);
  const trait = traitOf(sheetIn(world, storyId, f.personId), "sheds");
  if (!scene || !trait || spentWhy(trait, actsSpent(world, storyId, f.personId)) || (fightNow(world, storyId)?.fighters.length ?? 0) >= FIGHTERS_MOST) return false;
  const { standing, max } = standingIn(world, storyId, f.personId);
  // "A creature is Bloodied while it has half its Hit Points or fewer remaining", and one that lies at 0 and is not dead has none.
  if (standing.state === "dead" || standing.hp * 2 > max) return false;
  const action = `${ACT_ID}${trait.name}`;
  const lines = turnLines(world, storyId);
  const cuts = lines.map((l) => eventsOf(l).reduce((n, e) => n + (e.type === "damage" && e.personId === f.personId ? (e.cut ?? 0) : 0), 0));
  if (cuts.reduce((a, b) => a + b, 0) < trait.does.least || lines.some((l) => l.use?.personId === f.personId && l.use.action === action)) return false;
  const last = lines[cuts.findLastIndex((n) => n > 0)];
  const entry = srd().ofKind("creature").find((c) => c.name === trait.does.into);
  const block = entry && srd().entry(entry.id);
  if (!block || block.entry.kind !== "creature") return false;
  const made = block.entry;
  const limb = pieceOf(world, storyId, { id: f.personId, name: f.name }, "small", made.name, () => ({
    summary: opponentSummary(made.name, made.sizes, made.type),
    privateNotes: madeBySevering(f.name),
    sheet: sheetFromStatBlock(made, block.statBlock).sheet,
  }));
  const at = fallsTo(world, storyId, f.personId, last?.attack?.personId ?? last?.cast?.personId ?? last?.use?.personId);
  apart(() => {
    noTape();
    const says = shedSays(f.name, limb.name);
    writeRoll(world, {
      storyId,
      sceneId: scene.id,
      text: `${trait.name}. ${says}`,
      data: {
        label: "",
        sides: 0,
        rolled: 0,
        bonus: 0,
        total: 0,
        began: true,
        use: { personId: f.personId, who: f.name, action, name: trait.name, spent: [], notes: [] },
        gives: [{ what: "limbs", personId: f.personId, who: f.name, by: f.personId, source: trait.name, until: "fight", amount: limbsMissing(lastingNow(world, storyId), f.personId) + 1 }],
      },
    });
    setPresent(world, storyId, limb, true);
    limbJoins(world, storyId, limb, f, at ? { ...at, personId: limb.id } : undefined);
  });
  return true;
}
