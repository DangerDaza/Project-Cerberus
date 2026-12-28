// "New character", from anywhere: the world's People page, with the form for
// someone new you can play already open. What is asked for is kept beside the
// address and not in it, so that Back or a reload never opens the form again.

import { go, href } from "./App.tsx";

let wanted: string | null = null;

export function newCharacter(worldId: string): void {
  wanted = worldId;
  go(href.world(worldId, "people"));
}

/** Whether the People page of this world was come to for that. Answers yes once. */
export function takeNewCharacter(worldId: string): boolean {
  const yes = wanted === worldId;
  wanted = null;
  return yes;
}
