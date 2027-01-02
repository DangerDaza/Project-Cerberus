// What it costs somebody to be where they are, or to go and stand somewhere, until their next turn is over
// (docs/rulebook.md R264): the area of a spell that is kept, and what the Traits of a stat block do to whoever is near.
//
// It only weighs. What really comes of standing there is done as their turn begins or ends (area.ts, nearby.ts).

import type { DamagePart } from "../../shared/rulebook-attack.ts";
import { caught, standsIn } from "../../shared/rulebook-area.ts";
import { standOf, type Board } from "../../shared/rulebook-board.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import type { Stand } from "../../shared/rulebook-map.ts";
import { chanceOf, planCheck } from "../../shared/rulebook-play.ts";
import type { Ability } from "../../shared/rulebook.ts";
import { isIn, standsAround } from "../../shared/rulebook-zone.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { spared } from "./area.ts";
import { isHushed, silences } from "./hush.ts";
import { rollLean } from "./lean.ts";
import { countedConditions } from "./light.ts";
import { reeksOn } from "./nearby.ts";
import { spellNamed } from "./library.ts";
import { keptOff } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow } from "./stance.ts";
import { zonesNow } from "./zones.ts";

/** One thing that comes to whoever is there. */
export interface Soak {
  source: string;
  /** Whom it is about, where being near somebody is what does it. */
  of?: number;
  /** How likely it takes hold: how likely they fail its saving throw, and 1 where it asks none. */
  chance: number;
  damage: readonly DamagePart[];
  /** A saving throw that holds still takes half. */
  half: boolean;
  /** What a failed one leaves on them. */
  leaves: readonly string[];
  /** Whether it comes to them there. With nothing said, where they are. */
  at: (there?: Stand) => boolean;
}

/** Everything of the kind that could come to somebody in this fight, each with the places it is at. */
export function soaksFor(world: WorldDb, storyId: number, me: { id: number; name: string }, board: Board | null): Soak[] {
  const on = lastingNow(world, storyId);
  const sheet = sheetIn(world, storyId, me.id);
  const conditions = countedConditions(world, storyId, me.id).map((c) => c.name);
  const fails = (ability: Ability, dc: number, by: number, spell: boolean): number => {
    const plan = planCheck(sheet, conditions, {
      kind: "save", ability, skill: "", tool: "", advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false, againstSpell: spell,
      lean: rollLean(world, storyId, me.id, { kind: "save", ability, skill: "", by, ...(spell ? { spell: true as const } : {}) }),
    });
    return 1 - chanceOf(plan, dc);
  };
  const takes = (whats: readonly string[], by: number): string[] => whats.filter((w) => !keptOff(world, storyId, me.id, w as Given["what"], by));
  const mine = standsIn(on, me.id);
  const areas = (board ? zonesNow(world, storyId, board).map((z) => ({ g: z.given, squares: z.squares as Set<string> | undefined })) : mine.map((g) => ({ g, squares: undefined }))).flatMap(({ g, squares }): Soak[] => {
    const e = g.enters;
    // What is only asked of whoever comes in does nothing to whoever stays, and what has them already asks no more.
    if (!e || g.safe || e.comes || spared(world, storyId, g, me.id)) return [];
    const has = mine.find((x) => x.by === g.by && x.source === g.source);
    const held = has !== undefined && caught(on, has);
    const { hurts } = e;
    const leaves = held ? [] : takes(e.then.map((t) => t.what), g.by);
    if (!hurts && leaves.length === 0) return [];
    const one = hurts && { count: hurts.count, sides: hurts.sides, plus: hurts.plus ?? 0, kind: hurts.kind as DamagePart["kind"] };
    return [{
      source: g.source,
      chance: e.ability === "" ? 1 : fails(e.ability as Ability, e.dc, g.by, true),
      damage: one ? [one, ...(hurts.and ? [{ ...one, plus: 0, kind: hurts.and as DamagePart["kind"] }] : [])] : [],
      half: hurts?.half === true,
      leaves,
      at: (there) => (squares && there ? isIn(squares, there) : has !== undefined),
    }];
  });
  const near = reeksOn(world, storyId, me).map(({ by, feet, act, close }): Soak => ({
    source: act.name,
    of: by,
    chance: act.sure ? 1 : fails(act.ability, act.dc, by, false),
    damage: act.damage,
    half: act.half,
    leaves: takes(act.leaves.map((l) => l.what), by),
    at: (there) => {
      const from = board && standOf(board, by);
      return from && there ? standsAround(board, on, from, there, feet) : close;
    },
  }));
  // A Silence does nothing to them but take their voice, and only who casts with it minds that (docs/rulebook.md R268).
  const speaks = sheet.casting?.spells.some((s) => spellNamed(s.name)?.components.verbal) === true;
  const quiet = (board && speaks ? silences(on, board) : []).map(({ given, squares }): Soak => ({ source: given.source, chance: 1, damage: [], half: false, leaves: ["hushed"], at: (there) => there !== undefined && isHushed(squares, there) }));
  return [...areas, ...quiet, ...near.filter((s) => s.damage.length > 0 || s.leaves.length > 0)];
}
