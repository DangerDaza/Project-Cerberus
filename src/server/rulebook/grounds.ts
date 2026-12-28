// The maps a world has of its own beside the ready-made ones (docs/rulebook.md R133): one line of its meta, as its
// backgrounds are (backgrounds.ts). A fight's lines hold the ground they were fought on whole, so a map that is
// drawn over or taken out changes no fight that was.

import { OWN_GROUNDS_MOST, readOwnGround, type OwnGround } from "../../shared/rulebook-own-ground.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";

const KEY = "rulebook_grounds";

/** The maps this world has of its own, by name. */
export function ownGrounds(world: WorldDb): OwnGround[] {
  const list = parseJson<unknown>(world.getMeta(KEY) ?? "");
  return (Array.isArray(list) ? list : []).flatMap((x) => readOwnGround(x).ground ?? []).filter((g) => g.id !== "");
}

const write = (world: WorldDb, list: OwnGround[]): void => world.setMeta(KEY, JSON.stringify([...list].sort((a, b) => a.name.localeCompare(b.name))));

/** Keeps a map: in the place of the one with its id, or as another. */
export function keepGround(world: WorldDb, raw: unknown): OwnGround {
  const { ground, error } = readOwnGround(raw);
  if (!ground) throw new UserError(error);
  const have = ownGrounds(world);
  if (ground.id && !have.some((g) => g.id === ground.id)) throw new UserError("This world has no such map any more.", 404);
  if (have.some((g) => g.id !== ground.id && g.name.toLowerCase() === ground.name.toLowerCase())) throw new UserError(`This world has a map called ${ground.name} already. Give this one another name.`, 409);
  if (!ground.id && have.length >= OWN_GROUNDS_MOST) throw new UserError(`A world holds up to ${OWN_GROUNDS_MOST} maps of its own.`, 409);
  const kept = { ...ground, id: ground.id || `own-${Math.max(0, ...have.map((g) => Number(g.id.slice(4)))) + 1}` };
  write(world, [...have.filter((g) => g.id !== kept.id), kept]);
  return kept;
}

/** Takes one out of the world. */
export function removeGround(world: WorldDb, id: string): void {
  const have = ownGrounds(world);
  if (!have.some((g) => g.id === id)) throw new UserError("This world has no such map.", 404);
  write(world, have.filter((g) => g.id !== id));
}
