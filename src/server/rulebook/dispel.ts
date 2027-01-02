// Ending a spell on somebody that another cast (docs/rulebook.md R171): Dispel Magic, and the curses that Remove Curse
// and Greater Restoration lift.
//
// Which spells are on somebody is read from the lines: what a casting left on them, and whom a held spell was cast on.
// Ended on one of several, a spell goes on for the others; ended on the last, whoever holds it holds it no longer.

import { bookCondition, ABILITY_NAME } from "../../shared/rulebook-play.ts";
import { useSaveLine } from "../../shared/rulebook-classes.ts";
import { DISPEL_BASE, dispelEnds, isCurse } from "../../shared/rulebook-dispel.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { liftedSays } from "../../shared/rulebook-curses.ts";
import type { Ability } from "../../shared/rulebook.ts";
import { heldRule } from "../../shared/rulebook-held.ts";
import { spellLeaves } from "../../shared/rulebook-spell-leaves.ts";
import { spellArea } from "../../shared/rulebook-zone.ts";
import { SPHERE, enclosedIn } from "../../shared/rulebook-wards.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { effectOf } from "./cast.ts";
import { spellNamed } from "./library.ts";
import { roll } from "./grapple.ts";
import { heldNow, spellEvents } from "./hold.ts";
import { fightNow } from "./fight.ts";
import { allConditions } from "./light.ts";
import { lastingNow, linesNow } from "./stance.ts";

/** A spell that is on somebody now: who cast it, and the level it was cast at. */
export interface OnThem {
  by: number;
  spell: string;
  level: number;
}

/** What ending spells on somebody puts on the line that ends them. */
export interface Endings {
  lifts: Lift[];
  /** Whose held spell is over with it. */
  stops: number[];
  says: string[];
}

/** Where somebody stands is not on them: a spell's area is ended by none of this. */
const PLACES: ReadonlySet<string> = new Set(["within", "lays"]);

/** Every spell on somebody that goes on, the oldest first. */
export function spellsOn(world: WorldDb, storyId: number, personId: number): OnThem[] {
  const events = spellEvents(world, storyId);
  const found: OnThem[] = [];
  const add = (by: number, spell: string): void => {
    if (found.some((x) => x.by === by && x.spell === spell)) return;
    const cast = events.findLast((e) => e.type === "cast" && e.personId === by && e.spell === spell && e.how !== "again");
    found.push({ by, spell, level: Math.max(spellNamed(spell)?.level ?? 0, cast?.type === "cast" ? cast.slot : 0) });
  };
  for (const g of lastingNow(world, storyId)) {
    if (g.personId !== personId || !g.cast || PLACES.has(g.what)) continue;
    const entry = spellNamed(g.source);
    if (!entry || /^instantaneous/i.test(entry.duration)) continue;
    // What a held spell leaves behind when it is over is the spell's no more: Prone in a Sleet Storm. A True Polymorph
    // held for its whole hour is, "until dispelled".
    if (entry.concentration && !g.spell && g.what !== "reshaped" && !spellLeaves(g.source)?.lasts) continue;
    add(g.by, g.source);
  }
  const fighting = fightNow(world, storyId) !== null;
  for (const h of heldNow(world, storyId, events)) {
    const entry = spellNamed(h.spell);
    if (!entry || spellArea(h.spell)) continue;
    if (h.on.length === 0 ? h.by !== personId || !/^self/i.test(entry.range) : !h.on.includes(personId)) continue;
    // What asks a saving throw is on whoever failed it; in a fight what it left says who that still is.
    if (!heldRule(h.spell)) {
      if (fighting && spellLeaves(h.spell)) continue;
      if (effectOf(entry)?.save) {
        const line = linesNow(world, storyId).findLast((l) => l.cast?.personId === h.by && l.cast.spell === h.spell && l.cast.how !== "again");
        if (line?.cast?.results.find((r) => r.targetId === personId)?.save?.success !== false) continue;
      }
    }
    add(h.by, h.spell);
  }
  return found;
}

/** One of them ends on somebody. */
export function endsOn(world: WorldDb, storyId: number, personId: number, x: OnThem): Pick<Endings, "lifts" | "stops"> {
  const held = heldNow(world, storyId).find((h) => h.by === x.by && h.spell === x.spell);
  const others = held && (held.on.some((id) => id !== personId && spellsOn(world, storyId, id).some((o) => o.by === x.by && o.spell === x.spell)) || lastingNow(world, storyId).some((g) => g.by === x.by && g.spell === x.spell && g.personId !== personId));
  return { lifts: [{ personId, by: x.by, source: x.spell }], stops: held && !others ? [x.by] : [] };
}

/**
 * spells/spell-descriptions/dispel-magic: "Any ongoing spell of level 3 or lower on the target ends. For each ongoing
 * spell of level 4 or higher on the target, make an ability check using your spellcasting ability (DC 10 plus that
 * spell’s level). On a successful check, the spell ends." "You automatically end a spell on the target if the spell’s
 * level is equal to or less than the level of the spell slot you use."
 */
export function dispels(world: WorldDb, storyId: number, caster: { id: number; name: string }, target: { id: number; name: string }, ability: Ability, slot: number): Endings {
  // From outside a Resilient Sphere there is only the sphere to get at.
  const shut = caster.id !== target.id && enclosedIn(lastingNow(world, storyId), target.id) !== undefined;
  const on = spellsOn(world, storyId, target.id).filter((x) => !shut || x.spell === SPHERE);
  const out: Endings = { lifts: [], stops: [], says: [] };
  if (on.length === 0) out.says.push(`No spell is on ${target.name} that goes on, and nothing ends.`);
  for (const x of on) {
    if (!dispelEnds(x.level, slot)) {
      const check = roll(world, storyId, caster, "check", DISPEL_BASE + x.level, "", target.id, [{ ability, skill: "" }]);
      out.says.push(`${x.spell} on ${target.name}: ${useSaveLine(check, ABILITY_NAME[ability])}`);
      if (!check.success) {
        out.says.push(`${x.spell} holds.`);
        continue;
      }
    }
    const end = endsOn(world, storyId, target.id, x);
    out.lifts.push(...end.lifts);
    out.stops.push(...end.stops);
    out.says.push(`${x.spell} ends on ${target.name}.`);
  }
  return out;
}

/** The curses on somebody: the spells whose own words call them one, what a monster's touch left in them (curses.ts), and the cards that do. */
export function cursesOn(world: WorldDb, storyId: number, personId: number): { spells: OnThem[]; cards: { id: number; name: string }[]; touches: Given[] } {
  return {
    touches: lastingNow(world, storyId).filter((g) => (g.what === "accursed" || (g.curse !== undefined && !g.curse.sick)) && g.personId === personId),
    spells: spellsOn(world, storyId, personId).filter((x) => isCurse(x.spell)),
    cards: allConditions(world, storyId, personId).flatMap((c) => (c.id !== undefined && !bookCondition(c.name) && /\bcurse/i.test(c.name) ? [{ id: c.id, name: c.name }] : [])),
  };
}

/** Curses lifted off somebody: every one of them (Remove Curse), or the newest alone (Greater Restoration's "A curse"). */
export function uncurses(world: WorldDb, storyId: number, target: { id: number; name: string }, all: boolean): Endings & { cards: { id: number; name: string }[]; was?: string } {
  const on = cursesOn(world, storyId, target.id);
  // What goes on for days is the heaviest of them, and the one it is asked for: Greater Restoration takes it before a spell's.
  const newest = on.touches.at(-1);
  const touches = all ? on.touches : on.touches.filter((g) => g.by === newest!.by && g.source === newest!.source);
  const spells = all ? on.spells : touches.length > 0 ? [] : on.spells.slice(-1);
  const cards = all ? on.cards : touches.length + spells.length > 0 ? [] : on.cards.slice(-1);
  const was = touches.find((g) => g.turned)?.curse?.into?.name;
  const out: ReturnType<typeof uncurses> = { lifts: [], stops: [], says: [], cards, ...(was ? { was } : {}) };
  for (const g of touches) {
    out.lifts.push({ personId: target.id, what: g.what, by: g.by, source: g.source });
    // One curse may be two conditions on them, and is lifted once.
    const says = liftedSays(target.name, g.source, g.turned ? g.curse?.into?.name : undefined);
    if (!out.says.includes(says)) out.says.push(says);
  }
  for (const x of spells) {
    const end = endsOn(world, storyId, target.id, x);
    out.lifts.push(...end.lifts);
    out.stops.push(...end.stops);
    out.says.push(`The curse of ${x.spell} is lifted off ${target.name}.`);
  }
  if (touches.length + spells.length + cards.length === 0) out.says.push(`No curse is on ${target.name}, and nothing ends.`);
  return out;
}
