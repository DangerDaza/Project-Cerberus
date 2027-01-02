// Curses, and what else a monster's touch leaves that goes on for days (docs/rulebook.md R260).
//
// What one does is read from the stat block (src/shared/rulebook-rider.ts) and kept on whoever has it by the lines
// (src/shared/rulebook-lasting.ts). Here is the doing of it: how it takes hold of somebody, whom a lycanthrope's makes of
// them, and what the days bring.
//
// monsters-a-z/werewolf: "If the cursed target drops to 0 Hit Points, it instead becomes a Werewolf under the GM's
// control and has 10 Hit Points." Nothing is written on their sheet: who they are now is read back from the story like
// everything else, so lifting the curse, or taking the blow back, gives them their own again.

import { DAY_HOURS, curseSays, wasteEnds, wasteStays, wastesSays, type Curse } from "../../shared/rulebook-curses.ts";
import { useSaveLine } from "../../shared/rulebook-classes.ts";
import type { FightState } from "../../shared/rulebook-fight.ts";
import { applyEvent, vitalsOf, type BookEvent } from "../../shared/rulebook-full.ts";
import { kindOf } from "../../shared/rulebook-kind.ts";
import { lastingAmount, type Given } from "../../shared/rulebook-lasting.ts";
import { ABILITY_NAME, type Sheet } from "../../shared/rulebook-play.ts";
import type { RiderDoes } from "../../shared/rulebook-rider.ts";
import { sheetFromStatBlock } from "../../shared/rulebook-sheet.ts";
import { hoursBetween } from "../../shared/time.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { tells } from "./clings.ts";
import { dieOf } from "./dice.ts";
import { fateOf, sceneIds, standingNow } from "./full.ts";
import { roll } from "./grapple.ts";
import { srd } from "./library.ts";
import { getSetting, sheetOf } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow } from "./stance.ts";

type Person = { id: number; name: string };

/** The creatures of the book people can become, each read once: the book does not change while the app runs. */
const forms = new Map<string, Sheet | null>();

function formNamed(name: string): Sheet | null {
  const had = forms.get(name);
  if (had !== undefined) return had;
  const entry = srd().ofKind("creature").find((e) => e.name.toLowerCase() === name.toLowerCase());
  const view = entry && srd().entry(entry.id);
  const sheet = view?.entry.kind === "creature" && view.statBlock ? sheetFromStatBlock(view.entry, view.statBlock).sheet : null;
  forms.set(name, sheet);
  return sheet;
}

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

/** What somebody's curse has made of them, by its name ("Werewolf"), or nothing while they are themselves. */
export const becameOf = (world: WorldDb, storyId: number, personId: number): string | undefined =>
  turnedSheet(world, storyId, personId) ? lastingNow(world, storyId).find((g) => g.personId === personId && g.turned)?.curse?.into?.name : undefined;

/** Somebody's sheet as the one they are in this story: their own, or that of what they have become. Of what they wear, and of a Beast's form, `sheetIn` knows more. */
export const selfIn = (world: WorldDb, storyId: number, personId: number): Sheet => turnedSheet(world, storyId, personId) ?? sheetOf(world, personId);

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
  if (!does.minutes && on.some((g) => g.personId === them.id && same(g.curse))) return { gives: [], says: does.save ? "" : `${them.name} is cursed already.` };
  if (does.day && on.some((g) => g.what === "unmoved" && g.personId === them.id && g.by === by.id && g.source === thrownOff(source))) return { gives: [], says: `${them.name} has thrown off ${by.name}'s curse, and it does nothing to them today.` };
  const since = world.currentScene(storyId)?.storyTime;
  const base = { personId: them.id, who: them.name, by: by.id, source, until: "fight" as const, ...(since ? { since } : {}) };
  const save = does.save && roll(world, storyId, them, "save", does.save.dc, "", by.id, [{ ability: does.save.ability, skill: "" }]);
  const says = save ? `${useSaveLine(save, ABILITY_NAME[save.ability])} ` : "";
  if (save?.success) return { gives: does.day ? [{ ...base, source: thrownOff(source), what: "unmoved", minutes: DAY_HOURS * 60 }] : [], says: `${says}${them.name} throws the curse off${does.day ? ", and it does nothing to them for a day" : ""}.` };
  return { gives: [{ ...base, what: "accursed", curse: does.curse, ...(does.minutes ? { minutes: does.minutes } : { lasts: true as const }), ...(does.mortal ? { mortal: true as const } : {}) }], says: `${says}${curseSays(does.curse, them.name, does.minutes ? `for a day${does.mortal ? `, or until ${by.name} dies` : ""}` : undefined)}` };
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
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const here = sceneIds(world, storyId);
  for (const g of lastingNow(world, storyId)) {
    const each = g.curse?.each;
    if (!each || each.when !== "day" || !g.since || !here.includes(g.personId)) continue;
    const days = Math.floor((hoursBetween(g.since, clock) ?? 0) / DAY_HOURS) - (g.days ?? 0);
    const before = standingNow(world, storyId, g.personId);
    if (days <= 0 || before.state === "dead") continue;
    const lost = Array.from({ length: each.dice.count * days }, () => dieOf(g.personId, each.dice.sides)).reduce((n, d) => n + d, 0);
    const had = vitalsOf(selfIn(world, storyId, g.personId)).hpMax + lastingAmount(lastingNow(world, storyId), g.personId, "hp-max");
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
