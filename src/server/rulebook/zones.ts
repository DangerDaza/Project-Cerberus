// The areas of spells in a fight on a map (docs/rulebook.md R132): the squares say who stands in one, so whoever a
// walk, a shove or a spell takes into one is in it from then on, and whoever leaves its squares is out.
//
// What that comes to is kept as it is without a map: a "within" on whoever stands there, which their turns' saving
// throws, the area's end and Take it back all hang on (area.ts). Only who has it is settled here, by the squares.

import { areaOf, outOfArea, standsIn } from "../../shared/rulebook-area.ts";
import { standOf, type Board } from "../../shared/rulebook-board.ts";
import { INK } from "../../shared/rulebook-ink.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import type { Stand } from "../../shared/rulebook-map.ts";
import { spillOf } from "../../shared/rulebook-spills.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { bodyOf } from "../../shared/rulebook-possess.ts";
import { bestArea, coreOf, isIn, spellArea, zonesOf, type AreaMet, type AreaView, type Zone } from "../../shared/rulebook-zone.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { areaSave, savedThisTurn, slowed, spared } from "./area.ts";
import { boardNow } from "./board.ts";
import { apart } from "./dice.ts";
import { fightNow, markTell } from "./fight.ts";
import { settleLights } from "./lamps.ts";
import { mires } from "./nearby.ts";
import { sceneIds, standingIn } from "./full.ts";
import { lastingNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";

/** The areas that stay, with their squares. */
export const zonesNow = (world: WorldDb, storyId: number, board: Board): Zone[] => zonesOf(lastingNow(world, storyId), board);

const viewOf = (z: Zone): AreaView => {
  const sits = z.given.at && spellArea(z.given.source)?.rolls ? coreOf(z.given.at) : undefined;
  return { by: z.given.by, source: z.given.source, squares: [...z.squares], rough: !z.given.flat, ...(sits ? { sits: { x: sits.x, y: sits.y } } : {}) };
};

/** As the screen draws them. */
export const zoneViews = (world: WorldDb, storyId: number, board: Board): AreaView[] => [...zonesNow(world, storyId, board).map(viewOf), ...mires(world, storyId, board)];

/** The areas as somebody who walks meets them. */
export function areasFor(world: WorldDb, storyId: number, personId: number, board: Board): AreaMet[] {
  const zones = zonesNow(world, storyId, board);
  // What is about somebody by a Trait of theirs is no hindrance to themselves.
  const about = mires(world, storyId, board).filter((a) => a.by !== personId).map((a) => ({ ...a, asks: false, slows: 0 }));
  if (zones.length === 0) return about;
  const mine = standsIn(lastingNow(world, storyId), personId);
  const laid = zones.map(({ given: g, squares }) => {
    const left = spared(world, storyId, g, personId);
    const speed = g.around && !left && !mine.some((x) => x.by === g.by && x.source === g.source) ? Math.max(0, vitalsNow(world, storyId, personId).speed) : 0;
    const view = viewOf({ given: g, squares });
    return { ...view, ...(g.source === "Web" && left ? { rough: false } : {}), asks: g.enters !== undefined && !g.enters.begins && !left, slows: speed - Math.floor(speed / 2), ...(g.walks && !left ? { hurts: g.walks } : {}) };
  });
  return [...laid, ...about];
}

/** What somebody who comes into an area has on them from then on. */
export function withinOf(world: WorldDb, storyId: number, g: Given, to: { id: number; name: string }): Given[] {
  const { at: _at, carrier: _carrier, passed: _passed, ...rest } = g;
  // An area of a minute has for them only what it has left.
  const within: Given = { ...rest, what: "within", personId: to.id, who: to.name, ...(g.until === "minute" ? { joins: g.personId } : {}), ...(g.around ? { out: spellArea(g.source)?.feet ?? g.out ?? 0 } : {}), ...(g.enters ? { enters: { ...g.enters, then: g.enters.then.map((t) => ({ ...t, personId: to.id, who: to.name })) } } : {}) };
  return [within, ...slowed(g, to, vitalsNow(world, storyId, to.id).speed)];
}

/**
 * What of an area goes with it when somebody is out of it. spells/spell-descriptions/web: "or have the Restrained
 * condition while in the webs or until it breaks free". Who fell in the grease lies there still when they are out of
 * it, and the plants of Entangle hold on wherever they were pulled from. What a failed saving throw left "until the end
 * of the current turn" is theirs in the cloud or out of it (Stinking Cloud).
 */
const liftsOf = (g: Given): Lift[] =>
  [
    "within" as const,
    ...(g.around ? (["speed"] as const) : []),
    // Whoever a caltrop or a trap has stopped is stopped wherever somebody drags them (rulebook-spills.ts).
    ...(spillOf(g.source) ? [] : (g.enters?.then ?? [])).filter((t) => t.what !== "prone" && t.until !== "turn").map((t) => t.what),
  ].map((what) => ({ personId: g.personId, what, by: g.by, source: g.source }));

/** Somebody the squares take into an area, or out of one. */
export interface Crossing {
  personId: number;
  who: string;
  into: Zone[];
  out: Given[];
}

/** Who stands in an area that the lines don't have them in yet, or no longer stands in one they do. */
export function crossings(world: WorldDb, storyId: number, board: Board): Crossing[] {
  const zones = zonesNow(world, storyId, board);
  const lasting = lastingNow(world, storyId);
  const fight = fightNow(world, storyId);
  if (!fight || (zones.length === 0 && !lasting.some((g) => g.what === "within"))) return [];
  const here = sceneIds(world, storyId);
  return fight.fighters.flatMap((f): Crossing[] => {
    const at = standOf(board, f.personId);
    if (!at || !here.includes(f.personId) || standingIn(world, storyId, f.personId).standing.state === "dead") return [];
    const mine = standsIn(lasting, f.personId);
    const has = (z: Zone): Given | undefined => mine.find((g) => g.by === z.given.by && g.source === z.given.source);
    const into = zones.filter((z) => z.given.out !== undefined && !has(z) && isIn(z.squares, at) && !spared(world, storyId, z.given, f.personId));
    // Whoever has gone into somebody's body stands in nothing any more: the body does (docs/rulebook.md R276).
    const out = zones.flatMap((z) => (has(z) && (!isIn(z.squares, at) || bodyOf(lasting, f.personId) || (z.given.source === INK && spared(world, storyId, z.given, f.personId))) ? [has(z)!] : []));
    return into.length + out.length > 0 ? [{ personId: f.personId, who: f.name, into, out }] : [];
  });
}

/** What a line that takes somebody across says of it. */
export const crossed = (world: WorldDb, storyId: number, c: Crossing): Pick<DiceRoll, "gives" | "lifts"> => ({
  ...(c.into.length > 0 ? { gives: c.into.flatMap((z) => withinOf(world, storyId, z.given, { id: c.personId, name: c.who })) } : {}),
  ...(c.out.length > 0 ? { lifts: c.out.flatMap(liftsOf) } : {}),
});

/**
 * The saving throws of whoever has just come into an area, "the first time" in a turn. True when one of them stops
 * them where they are: it leaves something on them, or takes them from their feet.
 */
export function savesIn(world: WorldDb, storyId: number, c: Crossing): boolean {
  let stopped = false;
  for (const z of c.into) {
    // spells/spell-descriptions/stinking-cloud: "Each creature that starts its turn in the Sphere". Coming in asks nothing.
    if (!z.given.enters || z.given.enters.begins || savedThisTurn(world, storyId, c.personId, z.given.source)) continue;
    const g = standsIn(lastingNow(world, storyId), c.personId).find((x) => x.by === z.given.by && x.source === z.given.source);
    // An area whose spell a saving throw just ended (its caster was hurt) asks nothing more.
    if (!g) continue;
    try {
      const saved = areaSave(world, storyId, g, { writing: false, entering: true });
      if (saved?.check && !saved.check.success && (saved.gives?.length ?? 0) > 0) stopped = true;
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
    }
    if (standingIn(world, storyId, c.personId).standing.state !== "up") return true;
  }
  return stopped;
}

/**
 * Brings what the lines say of the areas in step with the squares: after somebody was moved by another, after an area
 * moved, and before a turn passes. `quiet`: nobody is asked a saving throw, since nobody went anywhere (the fight was
 * put on another map). Answers with who was stopped by it.
 */
export function settleAreas(world: WorldDb, storyId: number, opts: { quiet?: boolean } = {}): Set<number> {
  const stopped = new Set<number>();
  const board = boardNow(world, storyId);
  const scene = world.currentScene(storyId);
  if (!board || !scene) return stopped;
  const write = (tell: FightTell, more: Pick<DiceRoll, "gives" | "lifts">): void => {
    const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, ...more };
    const first = world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: roll }).id;
    firsts.push(first);
  };
  const firsts: number[] = [];
  apart(() => {
    for (const c of crossings(world, storyId, board)) {
      const mark = c.into[0]?.given ?? c.out[0]!;
      const says = [
        ...(c.out.length > 0 ? [`${c.who} is ${c.out.map((g) => outOfArea(g.source)).join(" and ")}.`] : []),
        ...(c.into.length > 0 ? [`${c.who} is ${c.into.every((z) => spillOf(z.given.source)) ? "on" : "in"} ${c.into.map((z) => areaOf(z.given.source)).join(" and ")} now.`] : []),
      ].join(" ");
      const on = { personId: c.personId, by: mark.by, source: mark.source };
      write({ who: "", you: "", says, ...(c.into.length > 0 ? { into: on } : { out: on }) }, crossed(world, storyId, c));
      if (!opts.quiet && savesIn(world, storyId, c)) stopped.add(c.personId);
      const first = firsts.at(-1)!;
      markTell(world, storyId, first, world.listMessages(storyId).filter((m) => m.id >= first).length);
    }
  });
  // Whoever goes into magical Darkness with the light of a spell about them loses it (docs/rulebook.md R245).
  settleLights(world, storyId);
  return stopped;
}

/**
 * The areas that lie somewhere, for a fight that is put on another ground: each about whoever stands in it. An area
 * nobody stands in is left behind with the ground it lay on.
 */
export function laidAgain(world: WorldDb, storyId: number, board: Board): Pick<DiceRoll, "gives" | "lifts"> {
  const lasting = lastingNow(world, storyId);
  const gives: Given[] = [];
  const lifts: Lift[] = [];
  // What goes along with somebody is around them on any ground.
  const rides = (g: Given): boolean => lasting.some((x) => x.what === "lays" && x.carrier !== undefined && x.by === g.by && x.source === g.source);
  for (const g of lasting) {
    const known = spellArea(g.source);
    // As large as it was cast.
    const area = known && { ...known, feet: lasting.find((x) => x.what === "lays" && x.by === g.by && x.source === g.source)?.at?.feet ?? known.feet };
    if (g.what !== "within" || g.around || !area || rides(g) || gives.some((x) => x.by === g.by && x.source === g.source)) continue;
    const there = lasting.filter((x) => x.what === "within" && x.by === g.by && x.source === g.source).flatMap((x) => standOf(board, x.personId) ?? []);
    const me = standOf(board, g.by) ?? there[0];
    if (!me) continue;
    let must: Stand[] = there;
    let at = bestArea(board.ground, me, area, null, must, [], []);
    // They stand too far apart on the new ground for one area: it is about as many of them as it holds.
    while (!at && must.length > 1) at = bestArea(board.ground, me, area, null, (must = must.slice(0, -1)), there, []);
    if (!at) continue;
    const { who: _who, ...rest } = g;
    gives.push({ ...rest, what: "lays", personId: g.by, who: world.getPerson(g.by)?.name ?? "", passed: true, at });
  }
  for (const g of lasting) if (g.what === "within" && spillOf(g.source)) lifts.push({ personId: g.personId, what: "within", by: g.by, source: g.source });
  for (const g of lasting) if (g.what === "lays" && !rides(g) && !gives.some((x) => x.by === g.by && x.source === g.source)) lifts.push({ personId: g.personId, what: "lays", by: g.by, source: g.source });
  return { ...(gives.length > 0 ? { gives } : {}), ...(lifts.length > 0 ? { lifts } : {}) };
}

