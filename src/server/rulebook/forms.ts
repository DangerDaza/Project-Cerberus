// Whoever changes shape by their own stat block (src/shared/rulebook-forms.ts; docs/rulebook.md R274): a button beside
// the actions of acts.ts, which asks for the form. It makes one line, which pays for it and says which form they are in
// now, and that stands until the next such line: in a fight, out of it and into another scene, since the book gives it no
// end. What the form changes is laid over their sheet wherever a story reads it (shape.ts).

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import { formNow, formTitle, formsOf, shiftOf, shiftSays, type Form, type Shift } from "../../shared/rulebook-forms.ts";
import { heldBy, sizesOver } from "../../shared/rulebook-grapple.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { feetApart, freeNear, type Stand } from "../../shared/rulebook-map.ts";
import { sizeNow } from "../../shared/rulebook-mind.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import { missing, type Cost } from "../../shared/rulebook-turn.ts";
import { walksThere } from "../../shared/rulebook-wards.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { askedOf } from "./acts.ts";
import { boardNow, runsOver } from "./board.ts";
import { selfIn } from "./curses.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { standingNow } from "./full.ts";
import { sizedSheet } from "./grapple.ts";
import { inSun } from "./lit.ts";
import { keptOff } from "./proof.ts";
import { shapeNow, sheetIn } from "./shape.ts";
import { charge, lastingNow, turnLeftNow } from "./stance.ts";
import { trueFormWhy } from "./trueform.ts";

type Person = { id: number; name: string };

const askedFor = (raw: unknown): string => ((id) => (typeof id === "string" && id.startsWith(ACT_ID) ? id.slice(ACT_ID.length) : ""))((raw as { action?: unknown } | null)?.action);
const costsOf = (shift: Shift): Cost[] => [shift.bonus ? "bonus" : "action"];

/** Theirs, and none for as long as a spell or a Druid's magic has made them something else. */
const shiftNow = (world: WorldDb, storyId: number, personId: number): Shift | undefined => (shapeNow(world, storyId, personId) ? undefined : shiftOf(selfIn(world, storyId, personId)));

/** Whether a request is for it. */
export function isShift(world: WorldDb, storyId: number, raw: unknown): boolean {
  const id = Number((raw as { personId?: unknown } | null)?.personId);
  return world.getPerson(id) !== undefined && shiftNow(world, storyId, id)?.name === askedFor(raw);
}

/** Why they cannot change now, or nothing. */
export function shiftWhy(world: WorldDb, storyId: number, person: Person, shift: Shift): string {
  // monsters-a-z/vampire: "If the vampire isn't in sunlight or running water"
  if (shift.shaded && inSun(world, storyId, person.id)) return "Not in sunlight.";
  if (shift.shaded && runsOver(world, storyId, person.id)) return "Not in running water.";
  const shown = trueFormWhy(world, storyId, person);
  if (shown) return shown;
  const turn = turnLeftNow(world, storyId, person.id);
  return turn ? missing(turn.left, turn.mine, costsOf(shift)) : "";
}

/** The button, with every form they are not in. */
export function shiftViews(world: WorldDb, storyId: number, person: Person): ActionView[] {
  const shift = shiftNow(world, storyId, person.id);
  if (!shift) return [];
  const now = formNow(shift, lastingNow(world, storyId), person.id);
  return [
    {
      id: `${ACT_ID}${shift.name}`,
      name: shift.name,
      feature: shift.name,
      says: shift.text,
      takes: shift.bonus ? "bonus" : "action",
      costs: shift.bonus ? "a Bonus Action" : "",
      asks: [{ kind: "choice", label: `Into what. Now: ${now.as}`, options: formsOf(shift).filter((f) => f.id !== now.id).map((f) => ({ id: f.id, name: formTitle(f) })) }],
      why: shiftWhy(world, storyId, person, shift),
    },
  ];
}

/**
 * What touching somebody leaves on whoever did it: monsters-a-z/mimic, "The mimic adheres to anything that touches it."
 * A hand, a claw or a bite touches it, and a weapon does not take whoever holds it along.
 */
export function stuckBy(world: WorldDb, storyId: number, who: Person, to: Person): Given | undefined {
  const trait = traitOf(sheetIn(world, storyId, to.id), "sticks");
  if (!trait || standingNow(world, storyId, to.id).state === "dead" || sizesOver(sizedSheet(world, storyId, who.id), { size: trait.does.size }) > 0) return undefined;
  if (heldBy(lastingNow(world, storyId), who.id).some((g) => g.by === to.id) || keptOff(world, storyId, who.id, "grappled", to.id)) return undefined;
  return { what: "grappled", personId: who.id, who: who.name, by: to.id, source: trait.name, until: "fight", bound: true, escape: trait.does.dc, tight: true };
}

/** Where somebody stands who is another size now: where they stood, or in the nearest space there is room for them. */
function roomAs(world: WorldDb, storyId: number, personId: number, size: Stand["size"]): Stand | undefined {
  const board = boardNow(world, storyId);
  const me = board && standOf(board, personId);
  if (!board || !me || me.size === size) return undefined;
  const on = lastingNow(world, storyId);
  const others = board.stands.filter((s) => s.personId !== personId && !walksThere(on, s.personId) && standingNow(world, storyId, s.personId).state !== "dead");
  const at = freeNear(board.ground, me, size, others);
  // Where there is no room at all they keep the space they had.
  return at && feetApart({ ...me, ...at, size }, me) <= 5 ? { ...me, x: at.x, y: at.y, size } : undefined;
}

/** Somebody changes shape. `{ personId, action, choice }`. */
export function useShift(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, r, person } = askedOf(world, storyId, raw, opts);
  const shift = shiftNow(world, storyId, person.id);
  if (!shift || shift.name !== askedFor(raw)) throw new UserError(`${person.name}'s sheet has no such action.`, 409);
  const why = shiftWhy(world, storyId, person, shift);
  if (why) throw new UserError(`${person.name}: ${why}`, 409);
  const now = formNow(shift, lastingNow(world, storyId), person.id);
  const to: Form | undefined = formsOf(shift).find((f) => f.id === r.choice);
  if (!to) throw new UserError(`Say what ${person.name} changes into: ${formsOf(shift).filter((f) => f.id !== now.id).map((f) => f.as).join(", or ")}.`);
  if (to.id === now.id) throw new UserError(`${person.name} has the shape of ${to.as} already.`, 409);

  beginRoll("use", raw);
  // How large they are in it, and what Enlarge or Reduce makes of that.
  const on = lastingNow(world, storyId);
  const spot = roomAs(world, storyId, person.id, sizeNow(on, person.id, to.size ?? selfIn(world, storyId, person.id).size ?? "medium"));
  const use: UseRoll = { personId: person.id, who: person.name, action: `${ACT_ID}${shift.name}`, name: shift.name, spent: [], notes: [] };
  const paid = charge(world, storyId, person, ({ left, mine }) => ((lacks) => (lacks ? { problem: lacks } : { costs: costsOf(shift) }))(missing(left, mine, costsOf(shift))));
  const own = { personId: person.id, by: person.id, source: shift.name };
  const roll: DiceRoll = {
    label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid,
    lifts: [own],
    ...(to.id === shift.begins ? {} : { gives: [{ ...own, who: person.name, what: "formed" as const, word: to.id, as: to.as, until: "fight" as const, lasts: true as const }] }),
    ...(spot ? { board: { stands: [spot] } } : {}),
  };
  writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${person.name} uses ${shift.name}. ${shiftSays(person.name, shift, to)}`, data: roll });
  return roll;
}
