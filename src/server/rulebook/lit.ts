// How light it is in the fight that is on, square by square, and what of it somebody sees in the dark
// (src/shared/rulebook-lit.ts, docs/rulebook.md R244). Who cannot see whom by it is answered in sight.ts, with the fog.

import { standOf, type Board } from "../../shared/rulebook-board.ts";
import { darkvision } from "../../shared/rulebook-born.ts";
import { classStateOf, levelIn } from "../../shared/rulebook-classes.ts";
import { AREA_GLOWS, SACRED_WEAPON, SPELL_GLOWS, glowOf, heldOf, lampNamed } from "../../shared/rulebook-lamps.ts";
import { lightFor, lightOn, litBy, lostInDark, pickOf, readDarkvision, sunOn, type Darkvision, type Glow, type Level, type LightView, type Lighting, type Lit, type Patch, type Shine } from "../../shared/rulebook-lit.ts";
import { SQUARE_FEET, feetApart, heightOf, squaresOf, widthOf, type AreaAt, type Square, type Stand } from "../../shared/rulebook-map.ts";
import { bornOf } from "../../shared/rulebook-played.ts";
import { isDark, obscuring, type Sight } from "../../shared/rulebook-sight.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import { areaAt, coreOf, laidSquares, spellArea, squaresIn } from "../../shared/rulebook-zone.ts";
import { veilsLight } from "../../shared/rulebook-veils.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { boardNow } from "./board.ts";
import { fightNow } from "./fight.ts";
import { standingIn } from "./full.ts";
import { heldNow } from "./hold.ts";
import { getSetting, sheetOf } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { ownSpecies } from "./species.ts";
import { lastingNow, stanceNow } from "./stance.ts";
import { isOn } from "./used.ts";

/** How far the aura of a Paladin of level 20 reaches. */
const NIMBUS_FEET = 30;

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
  const here = board && light ? { board, lit: litOf(world, storyId, board, light) } : null;
  kept.set(world, { at, storyId, here });
  return here;
}

function litOf(world: WorldDb, storyId: number, board: Board, light: Lighting): Lit {
  const all = lightsOf(world, storyId, board);
  const gloom = new Set(lastingNow(world, storyId).flatMap((g) => (g.what === "lays" && isDark(g.source) ? [...laidSquares(board, g)] : [])));
  return litBy(board.ground, light, all.flatMap((l) => l.shines), all.flatMap((l) => l.patches), gloom);
}

/** One thing that gives light on a map, and the spell it comes from when it is one. */
export interface LightHere {
  shines: Shine[];
  patches: Patch[];
  spell?: { by: number; name: string };
  /** Every square it lights. */
  squares: () => Iterable<string>;
}

/** Everything that gives light on the map of a fight but the ground's own fires (docs/rulebook.md R245). */
export function lightsOf(world: WorldDb, storyId: number, board: Board): LightHere[] {
  const out: LightHere[] = [];
  const all = lastingNow(world, storyId);
  const add = (shines: Shine[], patches: Patch[], spell?: LightHere["spell"]): void => {
    out.push({ shines, patches, ...(spell ? { spell } : {}), squares: () => litBy(board.ground, { level: "dark" }, shines, patches).squares.keys() });
  };
  for (const s of board.stands) {
    const sheet = sheetIn(world, storyId, s.personId);
    // Whoever gives light by themselves: a Fire Elemental, a Giant Fire Beetle. Nothing that is dead does.
    const trait = traitOf(sheet, "shines");
    if (trait && standingIn(world, storyId, s.personId).standing.state !== "dead" && !veilsLight(sheet, all, s.personId)) add([{ at: s, bright: trait.does.bright, dim: trait.does.dim }], []);
    if (levelIn(classStateOf(sheet), "paladin") > 0) {
      if (isOn(world, storyId, s.personId, "sacred-weapon")) add([{ at: s, ...SACRED_WEAPON }], []);
      // classes/paladin/paladin-subclass-oath-of-devotion/level-20-holy-nimbus: "The aura is filled with Bright Light that is sunlight."
      if (isOn(world, storyId, s.personId, "holy-nimbus")) add([{ at: s, bright: NIMBUS_FEET, dim: 0, sun: true }], []);
    }
  }
  for (const g of all) {
    const spell = { by: g.by, name: g.source };
    if (g.what === "lays") {
      const glow = AREA_GLOWS[g.source];
      // A sphere of fire gives its light from where it is, as a lantern that was set down does.
      if (glow && g.at && spellArea(g.source)?.rolls) add([{ at: coreOf(g.at), ...glow }], [], spell);
      else if (glow && g.at) add([], areaLit(board, g.at, glow), spell);
      continue;
    }
    const lamp = g.what === "glows" && !g.cast ? lampNamed(g.source) : undefined;
    const at: Square & { size?: Stand["size"] } | undefined = g.lies ?? standOf(board, g.personId);
    if (!at) continue;
    // Flames of their own are out once they are dead.
    if (g.glow && standingIn(world, storyId, g.personId).standing.state === "dead") continue;
    if (!lamp) {
      const glow = glowOf(g);
      if (glow) add([{ at, bright: glow.bright, dim: glow.dim, ...(glow.sun ? { sun: true as const } : {}) }], [], spell);
    } else if (lamp.cone) add([], coneLit(world, storyId, board, { ...at, personId: g.personId, size: at.size ?? "medium" }, lamp.glow));
    else add([{ at, ...(heldOf(g) === "low" ? lamp.low! : lamp.glow) }], []);
  }
  // A spell that is held and leaves nothing else the app keeps: the blade of a Flame Blade, the mote of a Sunbeam.
  for (const h of heldNow(world, storyId)) {
    const glow = SPELL_GLOWS[h.spell];
    const at = glow && !all.some((g) => g.by === h.by && g.source === h.spell && glowOf(g)) ? standOf(board, h.by) : undefined;
    if (glow && at) add([{ at, bright: glow.bright, dim: glow.dim, ...(glow.sun ? { sun: true as const } : {}) }], [], { by: h.by, name: h.spell });
  }
  return out;
}

/** An area that is lit, and so many feet about it in Dim Light. */
function areaLit(board: Board, at: AreaAt, glow: Glow): Patch[] {
  const sun = glow.sun ? { sun: true as const } : {};
  const own = squaresIn(board.ground, at);
  if (at.shape === "sphere" || at.shape === "cylinder") return [...(glow.bright > 0 ? [{ squares: own, level: "bright" as const, ...sun }] : []), { squares: squaresIn(board.ground, { ...at, feet: glow.bright + glow.dim }), level: "dim" }];
  const about = Array.from({ length: heightOf(board.ground) }, (_, y) => Array.from({ length: widthOf(board.ground) }, (_, x) => ({ x, y }))).flat();
  const far = glow.dim / SQUARE_FEET;
  const near = about.filter((s) => [...own].some((key) => { const [x, y] = key.split(",").map(Number) as [number, number]; return Math.max(Math.abs(x - s.x), Math.abs(y - s.y)) <= far; }));
  return [{ squares: near.map((s) => `${s.x},${s.y}`), level: "dim" }];
}

/** The Cone of a Bullseye Lantern, turned on the nearest enemy who is not hidden; where there is none it shines on whoever has it. */
function coneLit(world: WorldDb, storyId: number, board: Board, me: Stand, glow: Glow): Patch[] {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = fighters.find((f) => f.personId === me.personId)?.side;
  const hidden = stanceNow(world, storyId).hidden;
  const foes = fighters.filter((f) => f.side !== side && !hidden.has(f.personId) && standingIn(world, storyId, f.personId).standing.state === "up").flatMap((f) => standOf(board, f.personId) ?? []);
  const foe = foes.sort((a, b) => feetApart(me, a) - feetApart(me, b))[0];
  const point = foe ? { x: foe.x + 0.5, y: foe.y + 0.5 } : { x: me.x + 0.5, y: me.y - 1 };
  const cone = (feet: number): Set<string> => squaresIn(board.ground, areaAt({ shape: "cone", feet, self: true }, me, point));
  const mine = squaresOf(me, me.size).map((s) => `${s.x},${s.y}`);
  return [{ squares: cone(glow.bright), level: "bright" }, { squares: [...cone(glow.bright + glow.dim), ...mine], level: "dim" }];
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
  // spells/spell-descriptions/darkvision: "For the duration, a willing creature you touch has Darkvision with a range of 150 feet."
  const given = Math.max(0, ...lastingNow(world, storyId).flatMap((g) => (g.what === "darksight" && g.personId === personId ? [g.amount ?? 0] : [])));
  return { feet: Math.max(feet, given), ...(said?.magic ? { magic: true as const } : {}) };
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
  const lies = lastingNow(world, storyId).flatMap((g) => (g.what === "glows" && g.lies ? [{ ...g.lies, name: g.source }] : []));
  return { pick, bright: of("bright"), dim: of("dim"), seers, ...(lies.length > 0 ? { lies } : {}) };
}
