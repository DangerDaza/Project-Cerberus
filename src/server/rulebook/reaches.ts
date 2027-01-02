// What the fight's map says to somebody about to use what their class gives them (docs/rulebook.md R221): who is near
// enough for it and in sight, and who stands in an area that goes out from them. What follows from that is in
// src/shared/rulebook-reach.ts.

import { gapOf } from "../../shared/rulebook-aloft.ts";
import { bodiesOf, standOf, type Board } from "../../shared/rulebook-board.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { coverOf, feetApart, overlap } from "../../shared/rulebook-map.ts";
import type { Reach, Reaches } from "../../shared/rulebook-reach.ts";
import { outOfReach } from "../../shared/rulebook-wards.ts";
import { areaWords, bestArea, isCaught, squaresIn, standsAround } from "../../shared/rulebook-zone.ts";
import { listed } from "../../shared/rulebook-aura.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { boardNow } from "./board.ts";
import { fightNow } from "./fight.ts";
import { sceneIds, standingNow } from "./full.ts";
import { cannotSee } from "./sight.ts";
import { lastingNow } from "./stance.ts";

/** Everything is read when it is first asked for, and once: most uses are of whoever does them. */
export function reachesNow(world: WorldDb, storyId: number, person: { id: number; name: string }): Reaches {
  const nameOf = (id: number): string => world.getPerson(id)?.name ?? "Someone";
  let read: { board: Board | null; on: Given[] } | undefined;
  const map = (): { board: Board | null; on: Given[] } => (read ??= { board: boardNow(world, storyId), on: lastingNow(world, storyId) });
  const seen = new Map<number, string>();
  const unseen = (id: number): string => {
    if (!seen.has(id)) seen.set(id, cannotSee(world, storyId, person, { id, name: nameOf(id) }) ?? "");
    return seen.get(id)!;
  };
  const said = new Map<string, string>();
  const farOf = (id: number, r: Reach): string => {
    const { board, on } = map();
    const [from, to] = [board ? standOf(board, r.from ?? person.id) : undefined, board ? standOf(board, id) : undefined];
    if (board && from && to) {
      const feet = Math.max(feetApart(from, to), gapOf(on, from.personId, id));
      const name = nameOf(id);
      if (r.space && !overlap(from, to)) return `${name} is not in the same space as ${nameOf(from.personId)}, and this is only for whoever is.`;
      if (feet > r.feet) return r.touch ? `${name} is ${feet} feet away, too far to touch. Walk up first.` : `${name} is ${feet} feet away${r.from === undefined ? "" : ` from ${nameOf(r.from)}`}, and this reaches ${r.feet} feet.`;
      if (r.around ? !standsAround(board, on, from, to, r.feet) : (r.touch || r.sees) && feet > 0 && coverOf(board.ground, from, to) === "total") return `Something solid stands between ${nameOf(from.personId)} and ${name}.`;
    }
    return r.sees ? unseen(id) : "";
  };
  return {
    far: (id, r) => {
      if (id === person.id) return "";
      const key = `${id}/${r.feet}/${r.from ?? ""}/${r.touch ?? ""}${r.sees ?? ""}${r.around ?? ""}${r.space ?? ""}`;
      if (!said.has(key)) said.set(key, farOf(id, r));
      return said.get(key)!;
    },
    caught: (area, most, named, from) => {
      const { board, on } = map();
      const stands = board ? standOf(board, person.id) : undefined;
      if (!board || !stands) return null;
      const me = { ...stands, ...(from ? { x: from.x, y: from.y } : {}) };
      const here = sceneIds(world, storyId);
      const bodies = bodiesOf(board).filter((s) => s.personId !== person.id && here.includes(s.personId) && standingNow(world, storyId, s.personId).state !== "dead" && !outOfReach(on, person, { id: s.personId, name: "" }));
      // Whoever has no place on the map is where the player says they are.
      const placed = named.filter((id) => id === person.id || standOf(board, id) !== undefined);
      const must = placed.flatMap((id) => standOf(board, id) ?? []);
      const fighters = fightNow(world, storyId)?.fighters ?? [];
      const side = (id: number): string | undefined => fighters.find((f) => f.personId === id)?.side;
      const at = bestArea(board.ground, me, area, most, must, bodies.filter((s) => side(s.personId) !== side(person.id)), bodies.filter((s) => side(s.personId) === side(person.id)));
      if (!at) return { problem: `It is ${areaWords(area)}${most === null ? "" : ` within ${most} feet`}, and from where ${person.name} stands none catches ${listed(placed.map(nameOf))}${placed.length === 2 ? " together" : placed.length > 2 ? " all at once" : ""}.` };
      const squares = squaresIn(board.ground, at);
      return { ids: [...named.filter((id) => !placed.includes(id)), ...bodies.filter((s) => isCaught(at, squares, s, person.id)).map((s) => s.personId)] };
    },
  };
}
