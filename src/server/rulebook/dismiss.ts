// The two Magic actions of Dispel Evil and Good (src/shared/rulebook-dismiss.ts; docs/rulebook.md R283): one line each,
// which pays for it, ends the spell, and says what came of it.

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { useSaveLine, type ActionView, type UseRoll } from "../../shared/rulebook-classes.ts";
import { BREAK, BREAK_TEXT, DISMISS, DISMISS_FEET, DISMISS_TEXT, DISPEL_EVIL, breaksSays, dismissedSays, dispelOf, heldByThose, isOfThose, notOfThose, nothingHolds, staysSays } from "../../shared/rulebook-dismiss.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { ABILITY_NAME } from "../../shared/rulebook-play.ts";
import { endsSays } from "../../shared/rulebook-possess.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import { outOfReach } from "../../shared/rulebook-wards.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { askedOf } from "./acts.ts";
import { mapAim } from "./attack.ts";
import { sentAway } from "./away.ts";
import { offOf } from "./clings.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { sceneIds, standingNow } from "./full.ts";
import { bestWay, roll } from "./grapple.ts";
import { ended } from "./possess.ts";
import { sheetIn } from "./shape.ts";
import { cannotSee } from "./sight.ts";
import { charge, lastingNow, turnLeftNow } from "./stance.ts";

type Person = { id: number; name: string };
type Way = typeof BREAK | typeof DISMISS;

const WAYS: readonly { name: Way; text: string; label: string; self: boolean }[] = [
  { name: BREAK, text: BREAK_TEXT, label: "Whom it frees", self: true },
  { name: DISMISS, text: DISMISS_TEXT, label: "Whom it sends home", self: false },
];
/** The saving throw against it: one against a spell, as the caster's own is. */
const SAVE = [{ ability: "cha" as const, skill: "" as const, spell: true as const }];

const kindNow = (world: WorldDb, storyId: number, id: number): ReturnType<typeof kindOf> => kindOf(sheetIn(world, storyId, id));

export function isDismiss(world: WorldDb, storyId: number, raw: unknown): boolean {
  const r = (raw ?? {}) as { personId?: unknown; action?: unknown };
  return WAYS.some((w) => r.action === `${ACT_ID}${w.name}`) && dispelOf(lastingNow(world, storyId), Number(r.personId)) !== undefined;
}

/** Why one of the two does nothing for somebody here, or "". `near`: how far they are is asked as well. */
export function dismissFor(world: WorldDb, storyId: number, person: Person, way: Way, target: Person, near = true): string {
  const on = lastingNow(world, storyId);
  if (standingNow(world, storyId, target.id).state === "dead") return `${target.name} is dead.`;
  const away = outOfReach(on, person, target);
  if (away) return away;
  if (way === BREAK) {
    if (heldByThose(on, target.id, (id) => kindNow(world, storyId, id)).length === 0) return nothingHolds(target.name);
  } else {
    if (target.id === person.id || !isOfThose(kindNow(world, storyId, target.id))) return notOfThose(target.name);
    const unseen = cannotSee(world, storyId, person, target);
    if (unseen !== undefined) return unseen || `${person.name} cannot see ${target.name}.`;
  }
  if (!near || target.id === person.id) return "";
  return mapAim(world, storyId, person.id, target, { span: `reach ${DISMISS_FEET} ft.` }, "melee")?.problem ?? "";
}

/** The chance that Dismissal sends somebody home. */
export const dismissChance = (world: WorldDb, storyId: number, person: Person, target: Person): number =>
  1 - bestWay(world, storyId, target, "save", dispelOf(lastingNow(world, storyId), person.id)?.amount ?? 10, DISPEL_EVIL, person.id, SAVE).chance;

export function dismissViews(world: WorldDb, storyId: number, person: Person): ActionView[] {
  if (!dispelOf(lastingNow(world, storyId), person.id)) return [];
  const turn = turnLeftNow(world, storyId, person.id);
  const why = turn ? missing(turn.left, turn.mine, ["magic"]) : "";
  return WAYS.map((w) => {
    const only = sceneIds(world, storyId).filter((id) => dismissFor(world, storyId, person, w.name, { id, name: world.getPerson(id)?.name ?? "" }) === "");
    return {
      id: `${ACT_ID}${w.name}`,
      name: w.name,
      feature: DISPEL_EVIL,
      says: w.text,
      takes: "action",
      costs: "a Magic action",
      asks: [{ kind: "target", label: w.label, self: w.self, others: true, only }],
      why,
    };
  });
}

/** Somebody does one of the two. `{ personId, action, target }`. */
export function useDismiss(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, r, person, here } = askedOf(world, storyId, raw, opts);
  const way = WAYS.find((w) => r.action === `${ACT_ID}${w.name}`);
  const on = lastingNow(world, storyId);
  const spell = dispelOf(on, person.id);
  if (!way || !spell) throw new UserError(`${person.name} does not hold ${DISPEL_EVIL}.`, 409);
  const target = here.includes(Number(r.target)) ? world.getPerson(Number(r.target)) : undefined;
  if (!target) throw new UserError(`Say whom ${way.name} is for.`);
  const no = dismissFor(world, storyId, person, way.name, target);
  if (no) throw new UserError(no, 409);

  beginRoll("use", raw);
  const paid = charge(world, storyId, person, ({ left, mine }) => ((lacks) => (lacks ? { problem: lacks } : { costs: ["magic"] }))(missing(left, mine, ["magic"])));
  const use: UseRoll = { personId: person.id, who: person.name, action: `${ACT_ID}${way.name}`, name: way.name, spent: [], notes: [] };
  // "You can end the spell early by using either of the following special functions": it is over whatever comes of it.
  const lifts: Lift[] = offOf(on, spell);
  const gives: Given[] = [];
  const says: string[] = [`${person.name} uses ${way.name} on ${target.id === person.id ? "themselves" : target.name}.`];
  let sent = false;
  if (way.name === BREAK) {
    const held = heldByThose(on, target.id, (id) => kindNow(world, storyId, id));
    for (const g of held) {
      const off = g.what === "possessed" ? ended(world, storyId, g) : { lifts: offOf(on, g), gives: [] };
      lifts.push(...off.lifts);
      gives.push(...off.gives);
      if (g.what === "possessed") says.push(endsSays(world.getPerson(g.by)?.name ?? "", target.name, "freed"));
    }
    const from = [...new Set(held.filter((g) => g.what !== "possessed").map((g) => world.getPerson(g.by)?.name ?? ""))];
    if (from.length > 0) says.push(breaksSays(target.name, from));
  } else {
    const save = roll(world, storyId, target, "save", spell.amount ?? 10, DISPEL_EVIL, person.id, SAVE);
    use.saves = [save];
    sent = !save.success;
    says.push(useSaveLine(save, ABILITY_NAME[save.ability]), sent ? dismissedSays(target.name, kindNow(world, storyId, target.id)!) : staysSays(target.name));
  }
  says.push(`${DISPEL_EVIL} ends.`);
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid, lifts, ...(gives.length > 0 ? { gives } : {}), stops: [person.id] };
  writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${says.join(" ")}`, data });
  if (sent) sentAway(world, storyId, target.id);
  return data;
}
