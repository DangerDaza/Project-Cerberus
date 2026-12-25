// The worlds Cerberus comes with, and how one is put into a fresh world file.
//
// A starter world is written in plain words in its own file under starters/.
// Nothing about it is special once it is made: its people, places, plots,
// talk, hidden things, Knives and chance cards go in through the same checks
// a player's own typing does, so a starter that could not have been typed
// cannot be shipped.
//
// One choice is made when it is put in. Shown: everything is written where
// its page can show it, to read and to change. Kept: the plots, what people
// hide and what is being said go in sealed, exactly as the app's own secrets
// do, so that the story can surprise whoever plays it. Knives and chance
// cards are always in the open, because the app has no sealed kind of them.

import type { KeptCount, StarterInfo, WorldInput } from "../../shared/types.ts";
import { addBlade, addCard } from "../rules/heads.ts";
import { addByHand } from "../rules/happenings.ts";
import { addPlot } from "../rules/plots.ts";
import { addRumour } from "../rules/rumours.ts";
import { setCovers } from "../rules/covers.ts";
import { GREYWETHER } from "./starters/greywether.ts";
import { HALFWAY } from "./starters/halfway.ts";
import { TALLOW_ROW } from "./starters/tallow-row.ts";
import type { StarterWorld } from "./starters/types.ts";
import type { WorldDb } from "./worlddb.ts";

export type { StarterWorld } from "./starters/types.ts";

/** Every world Cerberus comes with. The first is the small one a fresh install has always been given. */
export const STARTERS: readonly StarterWorld[] = [TALLOW_ROW, GREYWETHER, HALFWAY];

/** Tallow Row's own description, for the callers that knew only the one starter world. */
export const STARTER_WORLD: WorldInput = TALLOW_ROW.world;

/** The starter world a screen asked for. `true` is how the first one was always asked for. */
export function starterOf(asked: unknown): StarterWorld | undefined {
  if (asked === true) return TALLOW_ROW;
  return typeof asked === "string" ? STARTERS.find((s) => s.id === asked) : undefined;
}

/** How many things a starter world has that can be kept out of sight. */
function secretsOf(s: StarterWorld): KeptCount {
  return {
    plots: s.plots?.length ?? 0,
    hidden: (s.hidden ?? []).reduce((n, h) => n + h.covers.length, 0),
    talk: s.talk?.length ?? 0,
  };
}

/** What a screen is told about a starter world before it is made. Nothing in it gives anything away. */
export function starterInfo(s: StarterWorld): StarterInfo {
  const secrets = secretsOf(s);
  return {
    id: s.id,
    name: s.world.name,
    kind: s.kind,
    line: s.line,
    people: s.people.length,
    places: s.places.length,
    plots: secrets.plots,
    knives: s.knives?.length ?? 0,
    cards: s.cards?.length ?? 0,
    story: s.suggested.title,
    secrets: secrets.plots + secrets.hidden + secrets.talk > 0,
  };
}

/** The meta key under which a world remembers what it keeps from its player. */
export const KEPT_META = "starter_kept";

/**
 * Put a starter world into a world file that has just been made. With `kept`,
 * what is moving, what people hide and what is being said go in sealed.
 * Throws, in the app's own plain words, if anything in the starter would not
 * pass the checks a player's typing passes.
 */
export function seedStarter(world: WorldDb, starter: StarterWorld, opts: { kept?: boolean } = {}): void {
  const kept = opts.kept === true;
  const ids = new Map<string, number>();
  for (const p of starter.people) ids.set(p.name, world.createPerson(p).id);
  const idOf = (name: string): number => {
    const id = ids.get(name);
    if (id === undefined) throw new Error(`The starter world ${starter.world.name} names ${name}, who is not one of its people.`);
    return id;
  };
  for (const p of starter.places) world.createPlace(p);
  world.setMeta("suggested_story", JSON.stringify(starter.suggested));

  // What everyone already knows has happened is never sealed: it is the world's past.
  for (const h of starter.happened ?? []) addByHand(world, { ...h });
  for (const p of starter.plots ?? []) addPlot(world, { ...p }, { sealed: kept });
  for (const t of starter.talk ?? []) {
    addRumour(
      world,
      { about: t.about, text: t.text, truth: t.truth, sourceId: t.source === null ? null : idOf(t.source), sourceKnows: t.sourceKnows, holderIds: t.heardBy.map(idOf) },
      { byHand: !kept },
    );
  }
  for (const h of starter.hidden ?? []) setCovers(world, idOf(h.who), h.covers, h.skill, { byHand: !kept });
  for (const k of starter.knives ?? []) addBlade(world, { personId: idOf(k.who), text: kept && k.kept ? k.kept : k.text });
  for (const c of starter.cards ?? []) addCard(world, c);

  const secrets = secretsOf(starter);
  if (kept && secrets.plots + secrets.hidden + secrets.talk > 0) world.setMeta(KEPT_META, JSON.stringify(secrets));
}

/** Tallow Row, as it was always put in. */
export function seedStarterWorld(world: WorldDb): void {
  seedStarter(world, TALLOW_ROW);
}

/** What a world made from a starter keeps from its player, or null when it keeps nothing. */
export function keptOf(world: WorldDb): KeptCount | null {
  const raw = world.getMeta(KEPT_META);
  if (!raw) return null;
  try {
    const k = JSON.parse(raw) as Partial<KeptCount>;
    const n = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0);
    const kept: KeptCount = { plots: n(k.plots), hidden: n(k.hidden), talk: n(k.talk) };
    return kept.plots + kept.hidden + kept.talk > 0 ? kept : null;
  } catch {
    return null;
  }
}
