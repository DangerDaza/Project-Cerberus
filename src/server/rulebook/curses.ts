// Curses, and what else a monster's touch leaves that goes on for days (docs/rulebook.md R260).
//
// What one does is read from the stat block (src/shared/rulebook-rider.ts) and kept on whoever has it by the lines
// (src/shared/rulebook-lasting.ts). Here is the doing of it: how it takes hold of somebody, whom a lycanthrope's makes of
// them, and what the days bring.
//
// monsters-a-z/werewolf: "If the cursed target drops to 0 Hit Points, it instead becomes a Werewolf under the GM's
// control and has 10 Hit Points." Nothing is written on their sheet: who they are now is read back from the story like
// everything else, so lifting the curse, or taking the blow back, gives them their own again.

import { DAY_HOURS, curseSays, dayWords, sickGoes, sickSays, sickerSays, wasteEnds, wasteStays, wastesSays, type Curse } from "../../shared/rulebook-curses.ts";
import { useSaveLine } from "../../shared/rulebook-classes.ts";
import type { FightState } from "../../shared/rulebook-fight.ts";
import { applyEvent, vitalsOf, type BookEvent } from "../../shared/rulebook-full.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import { lastingAmount, type Given } from "../../shared/rulebook-lasting.ts";
import { ABILITY_NAME, type Sheet } from "../../shared/rulebook-play.ts";
import type { RiderDoes } from "../../shared/rulebook-rider.ts";
import { reshapedSheet, shaperOf } from "../../shared/rulebook-polymorph.ts";
import { hoursBetween } from "../../shared/time.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { tells } from "./clings.ts";
import { dieOf } from "./dice.ts";
import { fateOf, sceneIds, standingNow } from "./full.ts";
import { roll } from "./grapple.ts";
import { creatureNamed } from "./creatures.ts";
import { settleShapes } from "./reshape.ts";
import { getSetting, sheetOf } from "./light.ts";
import { keptOff, keptOffWhy } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow } from "./stance.ts";

type Person = { id: number; name: string };

const formNamed = (name: string): Sheet | null => creatureNamed(name)?.sheet ?? null;

/** Who has become what, as a story stands. Most stories have nobody, and are then not read any further than that. */
const turned = new WeakMap<WorldDb, { at: number; storyId: number; of: ReadonlyMap<number, Sheet> }>();

function allTurned(world: WorldDb, storyId: number): ReadonlyMap<number, Sheet> {
  const at = world.db.version();
  const had = turned.get(world);
  if (had && had.at === at && had.storyId === storyId) return had.of;
  const of = new Map<number, Sheet>();
  if (world.listMessages(storyId).some((m) => m.kind === "dice" && m.data?.includes('"turned":"'))) {
    for (const g of lastingNow(world, storyId)) {
      const form = g.turned && g.curse?.into ? formNamed(g.curse.into.name) : null;
      if (form) of.set(g.personId, form);
    }
  }
  turned.set(world, { at, storyId, of });
  return of;
}

/** The sheet of what somebody's curse has made of them, or nothing while they are themselves. */
export const turnedSheet = (world: WorldDb, storyId: number, personId: number): Sheet | undefined => allTurned(world, storyId).get(personId);

/** Whom a spell has made something else of (docs/rulebook.md R289), as a story stands. */
const changed = new WeakMap<WorldDb, { at: number; storyId: number; of: ReadonlyMap<number, Sheet> }>();

function allChanged(world: WorldDb, storyId: number): ReadonlyMap<number, Sheet> {
  const at = world.db.version();
  const had = changed.get(world);
  if (had && had.at === at && had.storyId === storyId) return had.of;
  const of = new Map<number, Sheet>();
  if (world.listMessages(storyId).some((m) => m.kind === "dice" && m.data?.includes('"what":"reshaped"'))) {
    // The last of them to take hold is the one they are.
    for (const g of lastingNow(world, storyId)) {
      const shaper = g.what === "reshaped" ? shaperOf(g.source) : undefined;
      const form = shaper && creatureNamed(g.word ?? "");
      if (shaper && form) of.set(g.personId, reshapedSheet(turnedSheet(world, storyId, g.personId) ?? sheetOf(world, g.personId), form, shaper));
    }
  }
  changed.set(world, { at, storyId, of });
  return of;
}

/** The sheet of what a spell or a curse has made of somebody, or nothing while they are themselves. */
export const madeSheet = (world: WorldDb, storyId: number, personId: number): Sheet | undefined => allChanged(world, storyId).get(personId) ?? turnedSheet(world, storyId, personId);
/** Whether a spell has made something else of them. */
export const isReshaped = (world: WorldDb, storyId: number, personId: number): boolean => allChanged(world, storyId).has(personId);

/** What somebody's curse has made of them, by its name ("Werewolf"), or nothing while they are themselves. */
export const becameOf = (world: WorldDb, storyId: number, personId: number): string | undefined =>
  turnedSheet(world, storyId, personId) ? lastingNow(world, storyId).find((g) => g.personId === personId && g.turned)?.curse?.into?.name : undefined;

/** Somebody's sheet as the one they are in this story: their own, or that of what a curse or a spell has made of them. Of what they wear, and of a Beast's form, `sheetIn` knows more. */
export const selfIn = (world: WorldDb, storyId: number, personId: number): Sheet => madeSheet(world, storyId, personId) ?? sheetOf(world, personId);

/** "under the GM's control": whoever has become something else is no longer the player's to play, nor on their side. */
export function underTheCurse(world: WorldDb, storyId: number, state: FightState | null): FightState | null {
  if (!state) return state;
  const of = allTurned(world, storyId);
  if (!state.fighters.some((f) => of.has(f.personId))) return state;
  return { ...state, fighters: state.fighters.map((f) => (of.has(f.personId) ? { ...f, own: false, side: "against" as const } : f)) };
}

/** What a blow that would bring them to 0 Hit Points does instead. Spread into a damage event beside its `fate`. */
export function turnsAt0(on: readonly Given[], personId: number): Partial<Extract<BookEvent, { type: "damage" }>> {
  const g = on.find((x) => x.personId === personId && x.curse?.into && !x.turned);
  const form = g && formNamed(g.curse!.into!.name);
  return g && form ? { turns: { into: g.curse!.into!.name, hp: g.curse!.into!.hp, max: vitalsOf(form).hpMax, source: g.source } } : {};
}

/** What keeps the good of a rest from somebody, or nothing. */
export const idleIn = (on: readonly Given[], personId: number, kind: "short" | "long"): string | undefined => on.find((g) => g.personId === personId && g.curse?.idle?.includes(kind))?.source;

/** What they are proof against for a day once they threw it off: the blow still hurts them. */
const thrownOff = (source: string): string => `the curse of ${source}`;

/** A curse takes hold of whoever a blow hit: what goes on their line, and what is said of it. */
export function takesRoot(world: WorldDb, storyId: number, by: Person, them: Person, does: Extract<RiderDoes, { does: "curses" }>, attack: string): { gives: Given[]; says: string } {
  // "Bite (Wolf or Hybrid Form Only)" is the bite, where it is spoken of.
  const source = attack.replace(/ \([^)]*\)$/, "");
  const on = lastingNow(world, storyId);
  const sheet = sheetIn(world, storyId, them.id);
  if (does.humanoid && (kindOf(sheet) ?? "Humanoid") !== "Humanoid") return { gives: [], says: "" };
  const same = (c: Curse | undefined): boolean => c !== undefined && JSON.stringify(c) === JSON.stringify(does.curse);
  // The days of one that is in them already go on as they were. One that has its hours begins them anew.
  if (!does.minutes && !does.curse.sick && on.some((g) => g.personId === them.id && same(g.curse))) return { gives: [], says: does.save ? "" : `${them.name} is cursed already.` };
  if (does.day && on.some((g) => g.what === "unmoved" && g.personId === them.id && g.by === by.id && g.source === thrownOff(source))) return { gives: [], says: `${them.name} has thrown off ${by.name}'s curse, and it does nothing to them today.` };
  const since = world.currentScene(storyId)?.storyTime;
  if (does.curse.sick) return sickens(world, storyId, by, them, does, source, on.find((g) => g.personId === them.id && same(g.curse)), since);
  const base = { personId: them.id, who: them.name, by: by.id, source, until: "fight" as const, ...(since ? { since } : {}) };
  const save = does.save && roll(world, storyId, them, "save", does.save.dc, "", by.id, [{ ability: does.save.ability, skill: "" }]);
  const says = save ? `${useSaveLine(save, ABILITY_NAME[save.ability])} ` : "";
  if (save?.success) return { gives: does.day ? [{ ...base, source: thrownOff(source), what: "unmoved", minutes: DAY_HOURS * 60 }] : [], says: `${says}${them.name} throws the curse off${does.day ? ", and it does nothing to them for a day" : ""}.` };
  return { gives: [{ ...base, what: "accursed", curse: does.curse, ...(does.minutes ? { minutes: does.minutes } : { lasts: true as const }), ...(does.mortal ? { mortal: true as const } : {}) }], says: `${says}${curseSays(does.curse, them.name, does.minutes ? `for a day${does.mortal ? `, or until ${by.name} dies` : ""}` : undefined)}` };
}

/**
 * A poison that no turn and no hour ends (docs/rulebook.md R261). A Death Dog's bite asks for the saving throw first, and
 * whoever has it already and fails once more is the worse for it: "*Subsequent Failures:* The Poisoned target's Hit Point
 * maximum decreases by 5 (1d10)." An Otyugh's asks for none until they have slept.
 */
function sickens(world: WorldDb, storyId: number, by: Person, them: Person, does: Extract<RiderDoes, { does: "curses" }>, source: string, had: Given | undefined, since: string | null | undefined): { gives: Given[]; says: string } {
  const off = had ? undefined : keptOff(world, storyId, them.id, "poisoned", by.id);
  if (off) return { gives: [], says: keptOffWhy(them.name, "poisoned", off) };
  if (had && !does.save) return { gives: [], says: `${them.name} is sick with it already.` };
  const save = does.save && roll(world, storyId, them, "save", does.save.dc, "poisoned", by.id, [{ ability: does.save.ability, skill: "" }]);
  const says = save ? `${useSaveLine(save, ABILITY_NAME[save.ability])}` : "";
  if (save?.success) return { gives: [], says };
  const base = { personId: them.id, who: them.name, by: by.id, source, until: "fight" as const };
  if (!had) return { gives: [{ ...base, what: "poisoned", curse: does.curse, lasts: true, ...(since ? { since } : {}) }], says: `${says} ${sickSays(them.name)}`.trim() };
  const dice = does.curse.each!.dice;
  const lost = Array.from({ length: dice.count }, () => dieOf(them.id, dice.sides)).reduce((n, d) => n + d, 0);
  return { gives: [lowers(had, lost)], says: `${says} ${sickerSays(them.name)}` };
}

/** So much off their maximum, for as long as the book has it stay: until a Long Rest gives it back, or only until the poison that took it is out of them. */
const lowers = (g: Given, lost: number): Given => ({
  what: "hp-max",
  personId: g.personId,
  who: g.who,
  by: g.by,
  source: g.source,
  until: "fight",
  amount: -lost,
  // "and doesn't return to normal until the Poisoned condition ends on the target"
  ...(g.curse?.each?.when === "rest" ? { lasts: true as const, upon: "poisoned" as const } : { rest: true as const }),
});

/** What is left of somebody's Hit Point maximum, which can come to nothing and less: the number beside their name never does. */
const maximumLeft = (world: WorldDb, storyId: number, personId: number): number => vitalsOf(selfIn(world, storyId, personId)).hpMax + lastingAmount(lastingNow(world, storyId), personId, "hp-max");

/**
 * playing-the-game/damage-and-healing: "A creature dies if its Hit Point maximum reaches 0." Said after the line that
 * took the last of it, of whoever it took it from.
 */
export function settleWasted(world: WorldDb, storyId: number, line: Pick<DiceRoll, "gives">): void {
  for (const g of line.gives ?? []) {
    if (g.what !== "hp-max" || (g.amount ?? 0) >= 0 || maximumLeft(world, storyId, g.personId) > 0 || fateOf(world, storyId, g.personId) === "spared") continue;
    const before = standingNow(world, storyId, g.personId);
    if (before.state === "dead") continue;
    const ends: BookEvent = { type: "dead", personId: g.personId, who: g.who };
    tells(world, storyId, wasteEnds(g.who, g.source), { book: ends, stood: { before, after: applyEvent(before, ends), max: 1 } });
  }
}

/** The nights: whoever finished a Long Rest with a poison in them that asks for a saving throw then. */
export function settleNight(world: WorldDb, storyId: number, people: readonly number[]): void {
  for (const g of lastingNow(world, storyId)) if (g.curse?.each?.when === "rest" && people.includes(g.personId)) goesOn(world, storyId, g, 1);
}

/** So many days of a poison, or the night of one, each with its saving throw until one of them ends it. All in one line. */
function goesOn(world: WorldDb, storyId: number, g: Given, times: number): void {
  const each = g.curse!.each!;
  const says = [`${g.source}. ${dayWords(times, each.when === "rest")}`];
  const had = maximumLeft(world, storyId, g.personId);
  const spares = fateOf(world, storyId, g.personId) === "spared";
  let lost = 0;
  let over = false;
  for (let n = 0; n < times && !over && (lost < had || spares); n += 1) {
    const save = roll(world, storyId, { id: g.personId, name: g.who }, "save", each.save!.dc, "poisoned", g.by, [{ ability: each.save!.ability, skill: "" }]);
    says.push(useSaveLine(save, ABILITY_NAME[save.ability]));
    over = save.success;
    if (!over) lost += Array.from({ length: each.dice.count }, () => dieOf(g.personId, each.dice.sides)).reduce((a, d) => a + d, 0);
  }
  if (spares) lost = Math.min(lost, Math.max(0, had - 1));
  // What goes with the poison as it leaves them was never more than the poison's.
  const gives = lost > 0 && !(over && each.when === "rest") ? [lowers(g, lost)] : [];
  tells(world, storyId, [...says, sickGoes(g.who, over)].join(" "), {
    gives,
    ...(over ? { lifts: [{ personId: g.personId, what: g.what, by: g.by, source: g.source }] } : {}),
    ...(each.when === "day" ? { settled: { what: g.what, personId: g.personId, by: g.by, days: times } } : {}),
  });
  settleWasted(world, storyId, { gives });
}

/**
 * What the days that have gone by on the story's clock took from everybody here who is cursed so: "its Hit Point maximum
 * decreases by 10 (3d6) every 24 hours that elapse". All of them in one line, however many they are. With no hour on the
 * story's clock no day is ever over.
 *
 * playing-the-game/damage-and-healing: "A creature dies if its Hit Point maximum reaches 0."
 */
export function settleDays(world: WorldDb, storyId: number): void {
  if (getSetting(world).mode !== "full") return;
  // A spell's shape goes with its hours (docs/rulebook.md R289).
  settleShapes(world, storyId);
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const here = sceneIds(world, storyId);
  for (const g of lastingNow(world, storyId)) {
    const each = g.curse?.each;
    if (!each || each.when !== "day" || !g.since || !here.includes(g.personId)) continue;
    const days = Math.floor((hoursBetween(g.since, clock) ?? 0) / DAY_HOURS) - (g.days ?? 0);
    const before = standingNow(world, storyId, g.personId);
    if (days <= 0 || before.state === "dead") continue;
    if (each.save) {
      goesOn(world, storyId, g, days);
      continue;
    }
    const lost = Array.from({ length: each.dice.count * days }, () => dieOf(g.personId, each.dice.sides)).reduce((n, d) => n + d, 0);
    const had = maximumLeft(world, storyId, g.personId);
    const spared = lost >= had && fateOf(world, storyId, g.personId) === "spared";
    // Whoever a world spares is left with one, and the days have nothing more to take.
    if (spared && had <= 1) continue;
    const ends: BookEvent | undefined = lost >= had && !spared ? { type: "dead", personId: g.personId, who: g.who } : undefined;
    tells(world, storyId, spared ? wasteStays(g.who, g.source) : ends ? wasteEnds(g.who, g.source) : wastesSays(g.who, g.source, days), {
      gives: [{ what: "hp-max", personId: g.personId, who: g.who, by: g.by, source: g.source, until: "fight", amount: -(spared ? had - 1 : lost), rest: true }],
      settled: { what: g.what, personId: g.personId, by: g.by, days },
      ...(ends ? { book: ends, stood: { before, after: applyEvent(before, ends), max: 1 } } : {}),
    });
  }
}
