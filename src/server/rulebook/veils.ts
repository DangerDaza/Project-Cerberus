// What a stat block puts about itself and keeps up with Concentration (src/shared/rulebook-veils.ts; docs/rulebook.md
// R249): a Darkmantle's Darkness Aura, a Will-o'-Wisp's Vanish. Each is a button beside the actions of acts.ts, and
// makes one line, which pays for it and says what it gives. It is held as a Harpy's song is (hold.ts), so a blow that
// breaks their Concentration is the end of it.

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { inArea } from "../../shared/rulebook-area.ts";
import { listed } from "../../shared/rulebook-aura.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { feetApart, overlap, type Stand } from "../../shared/rulebook-map.ts";
import { ETHEREAL, walksThere } from "../../shared/rulebook-wards.ts";
import { missing, type Cost } from "../../shared/rulebook-turn.ts";
import { isToggle, veiledBy, veilsOf, veilSays, type Veil } from "../../shared/rulebook-veils.ts";
import { isIn, laidSquares } from "../../shared/rulebook-zone.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { actsSpent, askedOf, spentWhy } from "./acts.ts";
import { boardNow, jumpSpot, walkOf } from "./board.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { sceneIds, standingNow } from "./full.ts";
import { keptOff, keptOffWhy } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { charge, lastingNow, turnLeftNow } from "./stance.ts";
import { withinOf } from "./zones.ts";

type Person = { id: number; name: string };

/** How far a free space is looked for when somebody stands where they come back. */
const FAR_FEET = 30;

const askedFor = (raw: unknown): string => ((id) => (typeof id === "string" && id.startsWith(ACT_ID) ? id.slice(ACT_ID.length) : ""))((raw as { action?: unknown } | null)?.action);
const costsOf = (veil: Veil): Cost[] => [veil.bonus ? "bonus" : "action"];

/** Whether a request is for one of these. */
export function isVeil(world: WorldDb, storyId: number, raw: unknown): boolean {
  const id = Number((raw as { personId?: unknown } | null)?.personId);
  return world.getPerson(id) !== undefined && veilsOf(sheetIn(world, storyId, id)).some((x) => x.name === askedFor(raw));
}

/** Why one of these cannot be used now, or nothing. */
function veilWhy(world: WorldDb, storyId: number, person: Person, veil: Veil): string {
  const spent = spentWhy(veil, actsSpent(world, storyId, person.id));
  if (spent) return spent;
  if (!fightNow(world, storyId)) return "It is for a fight. Outside one the story tells it.";
  if (!isToggle(veil.does) && veiledBy(lastingNow(world, storyId), person.id, veil)) return `${veil.name} is about them already.`;
  const turn = turnLeftNow(world, storyId, person.id);
  return turn ? missing(turn.left, turn.mine, costsOf(veil)) : "";
}

/** What each of them looks like on the screen where class features are used, and why one cannot be used now. */
export const veilViews = (world: WorldDb, storyId: number, person: Person): ActionView[] =>
  veilsOf(sheetIn(world, storyId, person.id)).map((veil): ActionView => ({
    id: `${ACT_ID}${veil.name}`,
    name: veil.name,
    feature: veil.name,
    says: veil.text,
    takes: veil.bonus ? "bonus" : "action",
    costs: veil.bonus ? "a Bonus Action" : "",
    asks: [],
    why: veilWhy(world, storyId, person, veil),
  }));

/** The darkness around somebody, on them and on whoever stands in it. With no map it is known only of themselves. */
function darkness(world: WorldDb, storyId: number, person: Person, name: string, feet: number): Given[] {
  const given: Given = { what: "lays", personId: person.id, who: person.name, by: person.id, source: name, until: "fight", out: feet, flat: true, spell: name };
  const board = boardNow(world, storyId);
  const me = board ? standOf(board, person.id) : undefined;
  if (!board || !me) return withinOf(world, storyId, given, person);
  const lays: Given = { ...given, at: { shape: "emanation", feet, from: { x: me.x, y: me.y, size: me.size } }, carrier: person.id };
  const squares = laidSquares(board, lays);
  const here = sceneIds(world, storyId);
  const there = board.stands.filter((s) => here.includes(s.personId) && isIn(squares, s) && standingNow(world, storyId, s.personId).state !== "dead");
  return [lays, ...there.flatMap((s) => withinOf(world, storyId, lays, { id: s.personId, name: world.getPerson(s.personId)?.name ?? "" }))];
}

/** Whoever comes back out of the Ethereal Plane where somebody stands by now is in the nearest free space instead. */
function roomFor(world: WorldDb, storyId: number, personId: number): Stand | undefined {
  const board = boardNow(world, storyId);
  const v = board && walkOf(world, storyId, personId, board);
  if (!board || !v) return undefined;
  const on = lastingNow(world, storyId);
  const others = board.stands
    .filter((s) => s.personId !== personId && !walksThere(on, s.personId) && standingNow(world, storyId, s.personId).state !== "dead")
    .map((s) => ({ ...s, ally: false, helpless: false }));
  const here: Stand = { personId, size: v.walker.size, x: v.walker.x, y: v.walker.y };
  if (!others.some((o) => overlap(o, here))) return undefined;
  return jumpSpot(board, { ...v, others }, FAR_FEET, (at) => -feetApart(at, here))?.at;
}

/** Somebody uses one of them. `{ personId, action }`. */
export function useVeil(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, person, sheet } = askedOf(world, storyId, raw, opts);
  const veil = veilsOf(sheet).find((x) => x.name === askedFor(raw));
  if (!veil) throw new UserError(`${person.name}'s sheet has no such action.`, 409);
  const why = veilWhy(world, storyId, person, veil);
  if (why) throw new UserError(`${person.name}: ${why}`, 409);
  const { does } = veil;
  const proof = does.is === "vanishes" ? keptOff(world, storyId, person.id, "invisible", person.id) : undefined;
  if (proof) throw new UserError(keptOffWhy(person.name, "invisible", proof), 409);

  beginRoll("use", raw);
  const own = { personId: person.id, who: person.name, by: person.id, source: veil.name, until: "fight" as const };
  const back = isToggle(does) && veiledBy(lastingNow(world, storyId), person.id, veil);
  const gives: Given[] =
    back ? []
    : does.is === "darkens" ? darkness(world, storyId, person, veil.name, does.feet)
    : does.is === "crosses" ? [{ ...own, what: "gone", word: ETHEREAL }]
    : does.is === "burns" ? [{ ...own, what: "glows", glow: { bright: does.bright, dim: does.dim } }]
    : [{ ...own, what: "invisible", shows: true, spoils: does.spoils, spell: veil.name }];
  const spot = back && does.is === "crosses" ? roomFor(world, storyId, person.id) : undefined;
  const others = gives.filter((g) => g.what === "within" && g.personId !== person.id).map((g) => g.who);
  const says = [veilSays(person.name, does, back), ...(others.length > 0 ? [`${listed(others)} ${others.length === 1 ? "is" : "are"} ${inArea(veil.name)} now.`] : [])].join(" ");
  const use: UseRoll = { personId: person.id, who: person.name, action: `${ACT_ID}${veil.name}`, name: veil.name, spent: [], notes: [], ...(isToggle(does) ? {} : { sings: veil.name }) };
  const paid = charge(world, storyId, person, ({ left, mine }) => ((lacks) => (lacks ? { problem: lacks } : { costs: costsOf(veil) }))(missing(left, mine, costsOf(veil))));
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid, ...(back ? { lifts: [{ personId: person.id, by: person.id, source: veil.name }] } : { gives }), ...(spot ? { board: { stands: [spot] } } : {}) };
  writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${person.name} uses ${veil.name}. ${says}`, data: roll });
  return roll;
}
