// Who could tell whom something: two people talk when they have been in one
// scene together, are tied to each other, belong to the same faction, or live
// or work in the same place.

import type { WorldDb } from "../db/worlddb.ts";
import { allBonds } from "./bonds.ts";

const NO_TALK = new Set(["enemy", "fears", "distrusts"]);

export function whoTalks(world: WorldDb): (a: number, b: number) => boolean {
  const pairs = new Set<string>();
  const join = (ids: readonly number[]): void => {
    for (const a of ids) for (const b of ids) if (a !== b) pairs.add(`${a} ${b}`);
  };
  for (const story of world.listStories()) for (const scene of world.listScenes(story.id)) join(world.listCast(scene.id).filter((c) => c.present).map((c) => c.personId));
  const together = new Map<string, number[]>();
  const apart = new Set<string>();
  // Living in the same house brings two people together. Living in the same city does not.
  const wide = new Set(world.allPlaces().filter((p) => p.size !== "" && p.size !== "site").map((p) => p.id));
  for (const b of allBonds(world)) {
    if (b.ended || b.from.kind !== "person") continue;
    if (b.type === "TIE") {
      if (NO_TALK.has(b.kind)) apart.add(`${b.from.id} ${b.to.id}`).add(`${b.to.id} ${b.from.id}`);
      else join([b.from.id, b.to.id]);
    }
    if ((b.type === "MEMBER" && b.kind !== "against") || (b.type === "HOME" && !wide.has(b.to.id))) {
      const key = `${b.to.kind}${b.to.id}`;
      (together.get(key) ?? together.set(key, []).get(key)!).push(b.from.id);
    }
  }
  for (const ids of together.values()) join(ids);
  return (a, b) => pairs.has(`${a} ${b}`) && !apart.has(`${a} ${b}`);
}
