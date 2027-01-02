// What the Traits of a stat block do by themselves (src/shared/rulebook-traits.ts; docs/rulebook.md R239).
//
// Three of them are about a blow as it lands, and are settled with its damage (`bodily`): a Zombie's saving throw to
// stay up, a golem that drinks in the damage it is made for, and a Troll that 0 Hit Points do not kill. Regeneration
// comes as a turn of theirs begins (`regrows`), and what bursts does so once the line that killed it is written
// (`settleBursts`). The last two are lines of their own and nobody's doing, so "Take it back" passes over them.

import { ACT_ID, readAct, type Act } from "../../shared/rulebook-acts.ts";
import { useSaveLine, type UseRoll, type UseSave } from "../../shared/rulebook-classes.ts";
import { limbsMissing } from "../../shared/rulebook-clings.ts";
import { applyEvent, endures, eventLine, type BookEvent, type DamageType, type Standing } from "../../shared/rulebook-full.ts";
import { ABILITY_NAME } from "../../shared/rulebook-play.ts";
import { burstSays, closesSays, opensStill, perishesSays, regrownSays, traitOf } from "../../shared/rulebook-traits.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { actReaches, useAct } from "./acts.ts";
import { boardNow } from "./board.ts";
import { apart, noTape, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { sceneIds, standingIn, standingNow } from "./full.ts";
import { roll } from "./grapple.ts";
import { guardOf } from "./guardian.ts";
import { mending } from "./mends.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, linesNow, stanceNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";

type Person = { id: number; name: string };

/** What a blow deals of each type, before any defence of theirs. */
export type Lot = readonly { kind: DamageType | ""; total: number }[];

/** The saving throw of a blow that is reckoned twice (a Goliath's gift comes on top of it) is thrown once. */
export interface Firm {
  save?: UseSave;
}

/**
 * The damage event of a blow with what their own traits make of it. Called once it is known how they stood before it,
 * in every place that deals damage, and before the event is applied.
 */
export function bodily(world: WorldDb, storyId: number, person: Person, before: Standing, made: BookEvent, lot: Lot, firm: Firm = {}): BookEvent {
  if (made.type !== "damage" || before.state === "dead") return made;
  // Whoever wears a Shield Guardian's amulet takes half of it (guardian.ts; docs/rulebook.md R253).
  const guard = made.taken > 0 ? guardOf(world, storyId, person.id) : undefined;
  if (guard) {
    const half = Math.ceil(made.taken / 2);
    made = { ...made, taken: made.taken - half, bound: { to: guard.id, amount: half }, because: [...made.because, `${guard.trait}: ${half} of it goes to ${guard.name}.`] };
  }
  const sheet = sheetIn(world, storyId, person.id);
  if (!sheet.acts?.some((a) => a.trait)) return made;
  let e = made;
  const of = (kinds: readonly string[]): number => lot.reduce((n, d) => n + (kinds.includes(d.kind) ? d.total : 0), 0);

  // monsters-a-z/flesh-golem: "Whenever the golem is subjected to Lightning damage, it regains a number of Hit Points
  // equal to the Lightning damage dealt."
  const drinks = traitOf(sheet, "absorbs");
  const drunk = drinks ? of([drinks.does.kind]) : 0;
  if (drinks && drunk > 0) {
    const gains = mending(world, storyId, person, drunk, e.max).amount;
    e = { ...e, drinks: { name: drinks.name, kind: drinks.does.kind, amount: gains } };
  }

  // monsters-a-z/troll: "The troll dies only if it starts its turn with 0 Hit Points and doesn't regenerate."
  const regains = traitOf(sheet, "regains");
  if (regains) {
    const immune = vitalsNow(world, storyId, person.id).immune as readonly string[];
    const burnt = of(regains.does.stops.filter((k) => !immune.includes(k))) > 0;
    e = { ...e, ...(regains.does.lasts ? { lasts: { name: regains.name, stops: regains.does.stops } } : {}), ...(burnt ? { burnt: true as const } : {}) };
  }

  // monsters-a-z/flesh-golem: "If the golem takes Fire damage, it has Disadvantage on attack rolls and ability checks
  // until the end of its next turn." When that is over is read from the lines (tilts.ts). And a Water Elemental: "If the
  // elemental takes Cold damage, its Speed decreases by 20 feet until the end of its next turn."
  const shuns = traitOf(sheet, "shuns") ?? traitOf(sheet, "chills");
  if (shuns && e.taken > 0 && of([shuns.does.kind]) > 0) e = { ...e, burnt: true };

  // monsters-a-z/hydra: no heads grow again where "it has taken Fire damage since its last turn" (heads.ts).
  const heads = traitOf(sheet, "heads");
  if (heads && e.taken > 0 && of(heads.does.stops) > 0) e = { ...e, burnt: true };

  // monsters-a-z/troll: "took 15+ Slashing damage during that turn". What of it was that, after every defence of theirs;
  // whether it was enough is asked as the turn ends (limbs.ts).
  const sheds = traitOf(sheet, "sheds");
  const cut = sheds ? of([sheds.does.kind]) : 0;
  if (sheds && cut > 0) {
    const v = vitalsNow(world, storyId, person.id);
    const has = (list: readonly string[]): boolean => list.includes(sheds.does.kind);
    const took = Math.min(e.taken, has(v.immune) ? 0 : Math.floor((has(v.resist) ? 0.5 : 1) * (has(v.vulnerable) ? 2 : 1) * cut));
    if (took > 0) e = { ...e, cut: took };
  }

  // monsters-a-z/vrock: "If the vrock dies outside the Abyss, its body dissolves into ichor". A fight is taken to be
  // outside it unless the scene's place has its name.
  const parts = traitOf(sheet, "parts");
  if (parts && !e.gone && !(world.currentScene(storyId)?.place ?? "").toLowerCase().includes(parts.does.home.replace(/^the /i, "").toLowerCase())) e = { ...e, gone: parts.does.gone };

  // monsters-a-z/zombie: "If damage reduces the zombie to 0 Hit Points, it makes a Constitution saving throw (DC 5 plus
  // the damage taken) unless the damage is Radiant or from a Critical Hit."
  const stands = traitOf(sheet, "stands");
  if (stands && !e.crit && !e.knockOut && !e.spent && !endures(before, e) && of(stands.does.unless) === 0 && before.hp > 0 && applyEvent(before, e).hp <= 0) {
    const dc = stands.does.dc + e.taken;
    const was = firm.save;
    const save = was ? { ...was, dc, success: (was.total ?? 0) >= dc } : roll(world, storyId, person, "save", dc, "", person.id, [{ ability: stands.does.ability, skill: "" }]);
    firm.save = { ...save, total: save.total ?? Math.max(0, ...save.dice) + save.bonus };
    e = { ...e, firm: { name: stands.name, ok: save.success, says: useSaveLine(save, ABILITY_NAME[save.ability]) } };
  }
  return e;
}

/** Whether somebody who is down has their turn all the same, because it is when they get up again or die. */
export function wakes(world: WorldDb, storyId: number, personId: number, standing: Standing): boolean {
  if (standing.state !== "out" && standing.state !== "stable") return false;
  const regains = traitOf(sheetIn(world, storyId, personId), "regains");
  return !!regains && (standing.hp > 0 || regains.does.lasts);
}

/** Every change to somebody's Hit Points that a line holds, in order. */
export const eventsOf = (l: DiceRoll): BookEvent[] => [
  ...(l.cast?.results ?? []).flatMap((r) => r.book ?? []),
  ...(l.use?.results ?? []).map((r) => r.book),
  ...(l.book ? [l.book] : []),
];

/** Whether damage that keeps their Regeneration from them got to them since their last turn began. The line that hands them this one is there already. */
function burntSince(world: WorldDb, storyId: number, personId: number): boolean {
  const lines = linesNow(world, storyId);
  const mine = (l: DiceRoll): boolean => (l.fight?.type === "turn" || l.fight?.type === "start" || (l.fight?.type === "leave" && l.fight.next !== "")) && l.fight.turn === personId;
  const now = lines.findLastIndex(mine);
  let from = now < 0 ? lines.length : now;
  for (from--; from >= 0; from--) {
    const l = lines[from]!;
    if (mine(l) || l.fight?.type === "end") return false;
    if (eventsOf(l).some((e) => e.type === "damage" && e.personId === personId && e.burnt)) return true;
    if (l.fight?.type === "start") return false;
  }
  return false;
}

/** The same of somebody whose next turn is still to come: whether it got to them since the last of theirs began. */
export function burntNow(world: WorldDb, storyId: number, personId: number): boolean {
  const lines = linesNow(world, storyId);
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    if (eventsOf(l).some((e) => e.type === "damage" && e.personId === personId && e.burnt)) return true;
    if (l.fight?.type === "end" || l.fight?.type === "start" || (l.fight && "turn" in l.fight && l.fight.turn === personId)) return false;
  }
  return false;
}

/** As a turn of theirs begins: their wounds close, or are kept open; and whoever lies at 0 Hit Points gets up again, or dies. */
export function regrows(world: WorldDb, storyId: number, personId: number): void {
  const scene = world.currentScene(storyId);
  const person = world.getPerson(personId);
  const trait = person && traitOf(sheetIn(world, storyId, personId), "regains");
  if (!scene || !person || !trait || !sceneIds(world, storyId).includes(personId)) return;
  const { standing: before, max } = standingIn(world, storyId, personId);
  const down = before.hp <= 0;
  if (before.state === "dead" || before.hp >= max || (down && !trait.does.lasts)) return;
  const burnt = trait.does.stops.length > 0 && burntSince(world, storyId, personId);
  const heals = burnt ? null : mending(world, storyId, person, trait.does.amount, max);
  const write = (text: string, more: Partial<DiceRoll>): void => {
    apart(() => {
      noTape();
      writeRoll(world, { storyId, sceneId: scene.id, text, data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, ...more, began: true } });
    });
  };
  const done = (says: string, book: BookEvent): void => {
    const after = applyEvent(before, book);
    const stood = { before, after, max };
    write(`${trait.name}. ${says} ${eventLine(book, stood)}`, { book, stood });
  };
  const limbs = limbsMissing(lastingNow(world, storyId), personId);
  if (heals && heals.amount > 0) return done(`${closesSays(person.name)}${limbs > 0 ? ` ${regrownSays(person.name, limbs)}` : ""}`, heals);
  const why = burnt ? opensStill(person.name, trait.does.stops) : `${heals?.barred} keeps their wounds open.`;
  if (down) return done(burnt ? why : perishesSays(person.name, String(heals?.barred)), { type: "dead", personId, who: person.name });
  write(`${trait.name}. ${why}`, { tell: { who: "", you: "", says: `${trait.name}. ${why}` } });
}

/** What goes off as somebody dies, read as an action. */
function burstOf(world: WorldDb, storyId: number, personId: number): Act | undefined {
  const trait = traitOf(sheetIn(world, storyId, personId), "bursts");
  return trait && readAct({ name: trait.name, text: trait.does.burst });
}

/** Whether somebody died in this fight and what goes off with that has not yet. */
function dueToBurst(world: WorldDb, storyId: number, personId: number, action: string): boolean {
  let due = false;
  let dead = false;
  for (const l of linesNow(world, storyId)) {
    if (l.fight?.type === "end") due = false;
    if (l.use?.personId === personId && l.use.action === action) due = false;
    for (const e of eventsOf(l)) {
      if (e.personId !== personId) continue;
      if (e.type === "revive") [due, dead] = [false, false];
    }
    const stood = [...(l.cast?.results ?? []).filter((r) => r.book?.personId === personId).map((r) => r.stood), ...(l.use?.results ?? []).filter((r) => r.book.personId === personId).map((r) => r.stood), ...(l.book?.personId === personId ? [l.stood] : [])];
    if (!dead && stood.some((s) => s?.after.state === "dead")) [due, dead] = [true, true];
  }
  return due;
}

/** Whether a request is for what goes off as somebody dies. */
export const isBurst = (world: WorldDb, storyId: number, raw: unknown): boolean => {
  const r = (raw ?? {}) as { personId?: unknown; action?: unknown };
  const id = Number(r.personId);
  const act = world.getPerson(id) && burstOf(world, storyId, id);
  return !!act && r.action === `${ACT_ID}${act.name}`;
};

/** It goes off: everybody near whoever died makes the saving throw. Nobody presses it, so a request for it is the app's own line made again. */
export function useBurst(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const person = world.getPerson(Number((raw as { personId?: unknown }).personId))!;
  const act = burstOf(world, storyId, person.id)!;
  const action = `${ACT_ID}${act.name}`;
  if (!dueToBurst(world, storyId, person.id, action)) throw new UserError(`${act.name} comes by itself, as ${person.name} dies.`, 409);
  // On no map, whoever is hand to hand with them is near enough.
  const near = boardNow(world, storyId) ? [] : [...(stanceNow(world, storyId).near.get(person.id) ?? [])].filter((id) => standingNow(world, storyId, id).state !== "dead" && sceneIds(world, storyId).includes(id));
  const reached = actReaches(world, storyId, person, act, near);
  if ("problem" in reached) {
    // With nobody near it there is nothing to roll, and it goes off all the same.
    const use: UseRoll = { personId: person.id, who: person.name, action, name: act.name, spent: [], notes: [] };
    const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, began: true };
    noTape();
    writeRoll(world, { storyId, sceneId: world.currentScene(storyId)!.id, text: `${act.name}. ${burstSays(person.name)} Nobody is near enough to be caught by it.`, data });
    return data;
  }
  return useAct(world, storyId, { personId: person.id, action, targets: near }, { writing: opts.writing, answers: { act, paid: true, asked: { personId: person.id, action }, itself: burstSays(person.name) } });
}

/** Everybody who died since and bursts for it, one after the other: a burst may be the end of the next. */
export function settleBursts(world: WorldDb, storyId: number): void {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  for (const f of fighters) {
    if (!sceneIds(world, storyId).includes(f.personId)) continue;
    const act = burstOf(world, storyId, f.personId);
    if (!act || standingNow(world, storyId, f.personId).state !== "dead" || !dueToBurst(world, storyId, f.personId, `${ACT_ID}${act.name}`)) continue;
    apart(() => void useBurst(world, storyId, { personId: f.personId, action: `${ACT_ID}${act.name}` }, { writing: false }));
  }
}
