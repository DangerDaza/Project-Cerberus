// How light it is in the fight that is on, square by square, and what of it somebody sees in the dark
// (src/shared/rulebook-lit.ts, docs/rulebook.md R244). Who cannot see whom by it is answered in sight.ts, with the fog.

import { standOf, type Board } from "../../shared/rulebook-board.ts";
import { darkvision } from "../../shared/rulebook-born.ts";
import { lightFor, lightOn, litBy, lostInDark, pickOf, readDarkvision, sunOn, type Darkvision, type Level, type LightView, type Lit, type Shine } from "../../shared/rulebook-lit.ts";
import { feetApart, type Stand } from "../../shared/rulebook-map.ts";
import { bornOf } from "../../shared/rulebook-played.ts";
import { isDark, obscuring, type Sight } from "../../shared/rulebook-sight.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { boardNow } from "./board.ts";
import { standingIn } from "./full.ts";
import { getSetting, sheetOf } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { ownSpecies } from "./species.ts";
import { lastingNow } from "./stance.ts";

interface Here {
  lit: Lit;
  board: Board;
}

const kept = new WeakMap<WorldDb, { at: number; storyId: number; here: Here | null }>();

/**
 * The light of the fight that is on, or null where the app keeps none: no fight, no map, or one begun before it asked.
 * It is asked for every pair of eyes in a fight, so the answer is kept until anything is written.
 */
export function litNow(world: WorldDb, storyId: number): Here | null {
  const at = world.db.version();
  const was = kept.get(world);
  if (was?.at === at && was.storyId === storyId) return was.here;
  const board = getSetting(world).mode === "full" ? boardNow(world, storyId) : null;
  const light = board?.ground.light;
  const here = board && light ? { board, lit: litBy(board.ground, light, shinesOf(world, storyId, board)) } : null;
  kept.set(world, { at, storyId, here });
  return here;
}

/** Whoever gives light by themselves: a Fire Elemental, a Giant Fire Beetle. Nothing that is dead does. */
function shinesOf(world: WorldDb, storyId: number, board: Board): Shine[] {
  return board.stands.flatMap((s) => {
    const trait = traitOf(sheetIn(world, storyId, s.personId), "shines");
    return trait && standingIn(world, storyId, s.personId).standing.state !== "dead" ? [{ at: s, bright: trait.does.bright, dim: trait.does.dim }] : [];
  });
}

/**
 * The Darkvision somebody has: what their sheet says, and a species' own. In a Beast's form it is the Beast's: "Your
 * game statistics are replaced by the Beast's stat block" (classes/druid/druid-class-features/level-2-wild-shape).
 */
export function darkvisionOf(world: WorldDb, storyId: number, personId: number): Darkvision {
  const sheet = sheetIn(world, storyId, personId);
  const said = sheet.vitals?.darkvision;
  if (sheet.shape) return said ?? { feet: 0 };
  const { kin, born } = bornOf(sheet);
  const species = sheetOf(world, personId).character?.species;
  const own = species?.startsWith("own:") ? ownSpecies(world).find((s) => s.id === species)?.traits : undefined;
  const feet = Math.max(said?.feet ?? 0, darkvision(kin, born), ...(own ?? []).map((t) => readDarkvision(t)?.feet ?? 0));
  return { feet, ...(said?.magic ? { magic: true as const } : {}) };
}

/** Where two people stand on the map, when both do and neither is inside anybody. */
function pairOn(here: Here, a: number, b: number): [Stand, Stand] | undefined {
  const [x, y] = [standOf(here.board, a), standOf(here.board, b)];
  return x && y ? [x, y] : undefined;
}

/** Whether the dark alone keeps one from seeing another: it is too dark where that one stands, for the eyes they have. */
export function darkHides(world: WorldDb, storyId: number, looker: number, seen: number, sight: () => Sight): boolean {
  const here = litNow(world, storyId);
  const at = here && pairOn(here, looker, seen);
  // Nobody is asked what they see with where it is light: the usual case.
  if (!here || !at || lightOn(here.lit, at[1]) !== "dark") return false;
  const eyes = sight();
  // Blindsight of 10 feet reaches as far as that on a map.
  if (eyes.all || eyes.dark || (eyes.close && feetApart(at[0], at[1]) <= 10)) return false;
  return lostInDark(here.lit, at[0], at[1], darkvisionOf(world, storyId, looker).feet);
}

/** Whether somebody stands in the dark, whoever looks: Heavily Obscured, as the Hide action asks. */
export function standsInDark(world: WorldDb, storyId: number, personId: number): boolean {
  return lightWhere(world, storyId, personId) === "dark";
}

/** How light it is where somebody stands. Undefined where the app keeps no light. */
export function lightWhere(world: WorldDb, storyId: number, personId: number): Level | undefined {
  const here = litNow(world, storyId);
  const at = here && standOf(here.board, personId);
  if (!here || !at) return undefined;
  // "Darkvision can't see through it, and nonmagical light can't illuminate it" (spells/spell-descriptions/darkness).
  return obscuring(lastingNow(world, storyId), personId).some((g) => isDark(g.source)) ? "dark" : lightOn(here.lit, at);
}

/** Whether somebody stands out of Bright Light: a Shadow hides there for a Bonus Action. */
export const inGloom = (world: WorldDb, storyId: number, personId: number): boolean => ["dim", "dark"].includes(lightWhere(world, storyId, personId) ?? "");

/** How light it is where somebody stands for whoever looks for them there. */
export function lightSeen(world: WorldDb, storyId: number, looker: number, seen: number): Level | undefined {
  const here = litNow(world, storyId);
  const at = here && pairOn(here, looker, seen);
  return here && at ? lightFor(here.lit, at[0], at[1], darkvisionOf(world, storyId, looker).feet) : undefined;
}

/** Whether somebody stands in the sun. No sun gets into magical Darkness. */
export function inSun(world: WorldDb, storyId: number, personId: number): boolean {
  const here = litNow(world, storyId);
  const at = here && standOf(here.board, personId);
  return !!here && !!at && sunOn(here.lit, at) && lightWhere(world, storyId, personId) === "bright";
}

export function lightView(world: WorldDb, storyId: number, names: ReadonlyMap<number, string>, sight: (personId: number) => Sight): LightView | undefined {
  const here = litNow(world, storyId);
  if (!here) return undefined;
  const pick = pickOf(here.lit.ground);
  const of = (level: Level): string[] => [...here.lit.squares].filter(([, l]) => l === level).map(([key]) => key);
  const seers = pick !== "dark" ? [] : [...names].filter(([id]) => standingIn(world, storyId, id).standing.state !== "dead" && (darkvisionOf(world, storyId, id).feet > 0 || sight(id).all || sight(id).dark)).map(([, name]) => name);
  return { pick, bright: of("bright"), dim: of("dim"), seers };
}
