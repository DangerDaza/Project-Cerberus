// A moonbeam shows somebody as they are (docs/rulebook.md R292). spells/spell-descriptions/moonbeam: "On a failed save, a
// creature takes 2d10 Radiant damage, and if the creature is shape-shifted (as a result of the Polymorph spell, for
// example), it reverts to its true form and can't shape-shift until it leaves the Cylinder." Whoever had another shape
// as they failed has "trueform" on them from then on, for as long as they are in the light, and no shape comes to them.

import { formNow, shiftOf } from "../../shared/rulebook-forms.ts";
import { areaOf, beginsLabel, endsLabel, entersLabel } from "../../shared/rulebook-area.ts";
import { reshapedOf } from "../../shared/rulebook-polymorph.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { selfIn } from "./curses.ts";
import { endsOn } from "./dispel.ts";
import { roomsNow } from "./reshape.ts";
import { lastingNow, linesNow } from "./stance.ts";
import { isOn } from "./used.ts";

const MOONBEAM = "Moonbeam";

const litUp = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "trueform" && g.personId === personId);

/** Why somebody can be given no other shape now, or nothing. */
export function trueFormWhy(world: WorldDb, storyId: number, person: { id: number; name: string }): string {
  const g = litUp(lastingNow(world, storyId), person.id);
  return g ? `${person.name} cannot shape-shift until they are out of ${areaOf(g.source)}.` : "";
}

/** Whether the last thing that came to somebody in it, of a saving throw against it and a new shape, was a saving throw that failed. */
function failedLast(lines: readonly DiceRoll[], g: Given): boolean {
  const asks = [beginsLabel(g.source), entersLabel(g.source), endsLabel(g.source)];
  for (const l of [...lines].reverse()) {
    if (l.gives?.some((x) => x.personId === g.personId && (x.what === "reshaped" || x.what === "formed")) || (l.use?.personId === g.personId && l.use.on === "wild-shape")) return false;
    const save = l.cast?.spell === g.source ? l.cast.results.find((r) => r.targetId === g.personId)?.save : undefined;
    if (save) return !save.success;
    if (l.check?.kind === "save" && l.check.personId === g.personId && asks.includes(l.label)) return l.check.success === false;
  }
  return false;
}

/** Everybody in that light who failed its saving throw in another shape: it goes, in a line of its own. */
export function settleTrueForms(world: WorldDb, storyId: number): void {
  const scene = world.currentScene(storyId);
  const inIt = scene ? lastingNow(world, storyId).filter((g) => g.what === "within" && g.source === MOONBEAM) : [];
  if (inIt.length === 0) return;
  const lines = linesNow(world, storyId);
  for (const g of inIt) {
    if (!failedLast(lines, g)) continue;
    const on = lastingNow(world, storyId);
    const spell = reshapedOf(on, g.personId);
    const shift = spell ? undefined : shiftOf(selfIn(world, storyId, g.personId));
    const own = shift && formNow(shift, on, g.personId).id !== shift.own.id ? { personId: g.personId, by: g.personId, source: shift.name } : undefined;
    const wild = isOn(world, storyId, g.personId, "wild-shape");
    if (!spell && !own && !wild) continue;
    const end = spell ? endsOn(world, storyId, g.personId, { by: spell.by, spell: spell.source, level: 0 }) : { lifts: [], stops: [] };
    const lifts: Lift[] = [...end.lifts, ...(own ? [own] : [])];
    const tell: FightTell = { who: "", you: "", says: `${g.who} is shown in ${areaOf(g.source)} as they are: they have their true form, and cannot shape-shift until they are out of it.` };
    const data: DiceRoll = {
      label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true,
      ...(lifts.length > 0 ? { lifts } : {}),
      ...(end.stops.length > 0 ? { stops: end.stops } : {}),
      gives: [
        { what: "trueform", personId: g.personId, who: g.who, by: g.by, source: g.source, until: g.until, rides: true, ...(g.spell ? { spell: g.spell } : {}) },
        // A mimic begins as a thing: its true form is the one it has to be told of.
        ...(own && shift!.begins !== shift!.own.id ? [{ ...own, who: g.who, what: "formed" as const, word: shift!.own.id, as: shift!.own.as, until: "fight" as const, lasts: true as const }] : []),
      ],
      ...(wild ? { own: [{ personId: g.personId, who: g.who, spent: [], off: "wild-shape", done: [] }] } : {}),
    };
    const row = world.addMessage({ storyId, sceneId: scene!.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data });
    const spots = roomsNow(world, storyId);
    if (spots.length > 0) world.setMessageData(row.id, { ...data, board: { stands: spots } });
  }
}
