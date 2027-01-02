// Opponents brought in from the rule book, in a world played the Full way.
//
// A fight needs people to fight, and each of them needs a sheet. Making a
// person by hand, taking a stat block's numbers onto their sheet and bringing
// them into the scene is a dozen steps for one Bandit. Here it is one: say
// which of the book's stat blocks and how many, and the app makes that many
// people of the world, gives each the stat block's sheet (Hit Points, Armor
// Class, attacks, spells, and what it is worth as an opponent), brings them
// into the scene, and, when a fight is on, has them join it against you.
//
// Nothing here is new to the story's record: coming into the scene is the
// same "cast" line as for anyone, and joining a fight is the same dice line.
// Undo takes each back as it would for anyone. The people stay in the world,
// under "Enemies from fights" on its People page, where they can be kept,
// renamed, given a look and a voice, or deleted (src/shared/enemies.ts).

import { madeForFight } from "../../shared/enemies.ts";
import { OPPONENTS_MOST, opponentNames, opponentSummary } from "../../shared/rulebook-encounter.ts";
import { FIGHTERS_MOST } from "../../shared/rulebook-fight.ts";
import { sheetFromStatBlock } from "../../shared/rulebook-sheet.ts";
import type { CastMember } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { fightDo, fightNow } from "./fight.ts";
import { requireFull } from "./full.ts";
import type { Rulebook } from "./library.ts";
import { setSheet } from "./light.ts";

export interface OpponentsDeps {
  /** The rule book the stat blocks are looked up in. */
  book: Rulebook;
  /** Brings someone into the scene the way the play screen does, with its line in the story. */
  setCast: (input: CastMember) => void;
}

/** Makes that many people of the world out of one stat block. They are in no scene yet. */
export function makeOpponents(world: WorldDb, view: NonNullable<ReturnType<Rulebook["entry"]>>, count: number): { id: number; name: string }[] {
  const { entry } = view;
  if (entry.kind !== "creature") return [];
  const from = sheetFromStatBlock(entry, view.statBlock);
  return opponentNames(entry.name, count, world.listPeople().map((p) => p.name)).map((name) => {
    const person = world.createPerson({
      name,
      role: "cast",
      summary: opponentSummary(entry.name, entry.sizes, entry.type),
      look: "",
      voice: "",
      sampleLines: "",
      want: "",
      refuses: "",
      notes: "",
      // Where they came from is the player's to know. The narrator is told the line of plain words above and no word of the game.
      privateNotes: madeForFight(entry.name, entry.page),
    });
    setSheet(world, person.id, from.sheet);
    return { id: person.id, name: person.name };
  });
}

/** Makes the opponents asked for, and answers who they are. */
export function bringOpponents(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }, deps: OpponentsDeps): { id: number; name: string }[] {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  if (!world.currentScene(storyId)) throw new UserError("That story has no scene to bring anyone into.", 404);

  // Everything is read and checked before anybody is made.
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const wanted: { view: NonNullable<ReturnType<Rulebook["entry"]>>; count: number }[] = [];
  for (const one of Array.isArray(r.list) ? r.list : []) {
    const o = (one && typeof one === "object" ? one : {}) as Record<string, unknown>;
    const count = typeof o.count === "number" ? o.count : Number.NaN;
    if (!Number.isInteger(count) || count < 1) throw new UserError("Say how many of each to bring in: a whole number, 1 or more.");
    const view = typeof o.id === "string" ? deps.book.entry(o.id) : null;
    if (!view || view.entry.kind !== "creature") throw new UserError("The rule book has no stat block by that name.", 404);
    wanted.push({ view, count });
  }
  const total = wanted.reduce((n, w) => n + w.count, 0);
  if (total === 0) throw new UserError("Say which of the rule book's stat blocks to bring in, and how many.");
  if (total > OPPONENTS_MOST) throw new UserError(`At most ${OPPONENTS_MOST} opponents can be brought in at once.`);
  const fight = fightNow(world, storyId);
  if (fight && fight.fighters.length + total > FIGHTERS_MOST) throw new UserError(`A fight holds ${FIGHTERS_MOST} people at most.`);

  const made: { id: number; name: string }[] = [];
  for (const w of wanted) {
    for (const one of makeOpponents(world, w.view, w.count)) {
      deps.setCast({ personId: one.id, present: true, state: "" });
      made.push(one);
    }
  }
  // With a fight on, they are in it, against you. Each rolls Initiative as anyone who joins does.
  if (fight) {
    for (const m of made) fightDo(world, storyId, { do: "join", fighter: { personId: m.id, side: "against", surprised: false } }, opts);
  }
  return made;
}
