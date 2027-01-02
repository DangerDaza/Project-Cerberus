// Torches, lamps and candles in somebody's hands, and light and Darkness that end each other, in the story as it is now
// (src/shared/rulebook-lamps.ts, docs/rulebook.md R245). How far each light gets on the map is lit.ts.

import { standsIn } from "../../shared/rulebook-area.ts";
import { standOf, type Board } from "../../shared/rulebook-board.ts";
import type { Carrying } from "../../shared/rulebook-carried.ts";
import { freeHands } from "../../shared/rulebook-grapple.ts";
import { DARK_ENDS, DAY_ENDS, DOUSED_BY, darkTakes, dayTakes, douses, glowOf, heldOf, lampNamed, lampsOf, type LampTurn } from "../../shared/rulebook-lamps.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { feetApart, type Square, type Stand } from "../../shared/rulebook-map.ts";
import { isDark } from "../../shared/rulebook-sight.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { laidSquares } from "../../shared/rulebook-zone.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { boardNow } from "./board.ts";
import { heldNow, spellEvents } from "./hold.ts";
import { spellNamed } from "./library.ts";
import { lightsOf } from "./lit.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow } from "./stance.ts";

interface Who {
  id: number;
  name: string;
}

/** Whether a spot on the map is within somebody's reach. Without a map everything that stands about is. */
const nearBy = (me: Stand | undefined) => (at: Square & { size?: Stand["size"] }): boolean => !me || feetApart(me, { x: at.x, y: at.y, size: at.size ?? "medium" }) <= 5;

const standHere = (world: WorldDb, storyId: number, personId: number): { board: Board | null; me?: Stand } => {
  const board = boardNow(world, storyId);
  const me = board ? standOf(board, personId) : undefined;
  return { board, ...(me ? { me } : {}) };
};

/** What the list of uses has to know of somebody's lights. Nothing where they have none and carry nothing to see by. */
export function lampsNow(world: WorldDb, storyId: number, person: Who, scene: readonly number[], carries: boolean): Carrying["lamps"] {
  const on = lastingNow(world, storyId);
  const mine = lampsOf(on, person.id);
  if (!carries && mine.length === 0) return undefined;
  return {
    lit: mine.map((g) => ({ name: lampNamed(g.source)!.name, held: heldOf(g), ...(heldOf(g) === "down" && (!g.lies || nearBy(standHere(world, storyId, person.id).me)(g.lies)) ? { near: true as const } : {}) })),
    flame: flameBy(world, storyId, person, scene),
    hand: freeHands(sheetIn(world, storyId, person.id).worn, on, person.id) > 0,
  };
}

/**
 * Whether something burns within their reach that a torch is held to: another torch, a campfire, somebody on fire. No flame
 * of Produce Flame is one: it "emits no heat and ignites nothing" (spells/spell-descriptions/produce-flame).
 */
export function flameBy(world: WorldDb, storyId: number, person: Who, scene: readonly number[]): boolean {
  const on = lastingNow(world, storyId);
  const { board, me } = standHere(world, storyId, person.id);
  const near = nearBy(me);
  return (
    (board?.ground.light?.fires ?? []).some(near) ||
    on.some((g) => {
      if (!(lampNamed(g.source) && g.what === "glows" && !g.cast) && g.what !== "burning") return false;
      if (g.lies) return near(g.lies);
      const there = board ? standOf(board, g.personId) : undefined;
      return scene.includes(g.personId) && (!me || (there !== undefined && near(there)));
    })
  );
}

/** What the line of doing something with a light leaves and ends: a light that changes hands burns on for as long as it would have. */
export function lampTurned(world: WorldDb, storyId: number, person: Who, turn: LampTurn): { gives: Given[]; lifts: Lift[] } {
  const lamp = lampNamed(turn.name)!;
  const { me } = standHere(world, storyId, person.id);
  const near = nearBy(me);
  const was = turn.from === undefined ? undefined : lampsOf(lastingNow(world, storyId), person.id).find((g) => lampNamed(g.source) === lamp && heldOf(g) === turn.from && (turn.from !== "down" || !g.lies || near(g.lies)));
  const since = was?.since ?? world.currentScene(storyId)?.storyTime ?? "";
  return {
    lifts: was ? [{ personId: person.id, what: "glows", source: was.source, word: heldOf(was), ...(was.lies ? { lies: was.lies } : {}) }] : [],
    gives: turn.to
      ? [{ what: "glows", personId: person.id, who: person.name, by: person.id, source: lamp.name, until: "fight", word: turn.to, minutes: lamp.minutes, ...(since ? { since } : {}), ...(was ? { passed: true as const } : {}), ...(turn.to === "down" && me ? { lies: { x: me.x, y: me.y } } : {}) }]
      : [],
  };
}

/** The level a spell of somebody's that goes on was cast at. */
export function levelCast(world: WorldDb, storyId: number, by: number, spell: string): number {
  const cast = spellEvents(world, storyId).findLast((e) => e.type === "cast" && e.personId === by && e.spell === spell && e.how !== "again");
  return Math.max(spellNamed(spell)?.level ?? 0, cast?.type === "cast" ? cast.slot : 0);
}

/**
 * Magical Darkness and the light of a spell in one place: one of the two ends, by what each says of the other
 * (`DARK_ENDS`, `DAY_ENDS`). And a Sleet Storm puts out the torches in it. Once for each that ends, in a line of its
 * own, as a held spell ends that nobody can keep their mind on any more (hold.ts).
 */
export function settleLights(world: WorldDb, storyId: number): void {
  const on = lastingNow(world, storyId);
  const areas = on.filter((g) => g.what === "lays" && g.at);
  // A Darkmantle's is no spell: it ends none, and none ends it (docs/rulebook.md R249).
  const dark = (g: Given): boolean => g.cast === true && isDark(g.source);
  if (!areas.some((g) => dark(g) || DOUSED_BY.has(g.source))) return;
  const board = boardNow(world, storyId);
  const scene = world.currentScene(storyId);
  if (!board || !scene) return;
  const write = (says: string, more: Pick<DiceRoll, "stops" | "lifts">): void => {
    const tell: FightTell = { who: "", you: "", says };
    world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true, ...more } satisfies DiceRoll });
  };
  const held = heldNow(world, storyId);
  /** A spell of somebody's is over, whoever it is on. */
  const ends = (by: number, spell: string, says: string): void => {
    if (held.some((h) => h.by === by && h.spell === spell)) return write(says, { stops: [by] });
    write(says, { lifts: [...new Set(on.filter((g) => g.by === by && g.source === spell && g.cast).map((g) => g.personId))].map((personId) => ({ personId, by, source: spell })) });
  };
  const over = new Set<string>();
  const once = (by: number, spell: string, says: string): void => {
    if (over.has(`${by} ${spell}`)) return;
    over.add(`${by} ${spell}`);
    ends(by, spell, says);
  };
  for (const g of areas) {
    const squares = laidSquares(board, g);
    const meets = (lit: Iterable<string>): boolean => [...lit].some((key) => squares.has(key));
    if (dark(g)) {
      const day = areas.find((d) => d.source === "Daylight" && levelCast(world, storyId, g.by, g.source) <= DAY_ENDS && meets(laidSquares(board, d)));
      if (day) {
        once(g.by, g.source, dayTakes(g.source, day.source));
        continue;
      }
      for (const l of lightsOf(world, storyId, board)) if (l.spell && levelCast(world, storyId, l.spell.by, l.spell.name) <= DARK_ENDS && meets(l.squares())) once(l.spell.by, l.spell.name, darkTakes(l.spell.name, g.source));
    }
    if (DOUSED_BY.has(g.source))
      for (const l of on) {
        if (glowOf(l) || !douses(l)) continue;
        const wet = l.lies ? squares.has(`${l.lies.x},${l.lies.y}`) : standsIn(on, l.personId).some((x) => x.source === g.source && x.by === g.by);
        if (wet) write(`The ${g.source} puts out ${l.who}'s ${l.source.toLowerCase()}.`, { lifts: [{ personId: l.personId, what: "glows", source: l.source, word: heldOf(l), ...(l.lies ? { lies: l.lies } : {}) }] });
      }
  }
}
