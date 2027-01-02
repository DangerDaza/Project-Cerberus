// Places a story makes up, kept as places of the world.
//
// A narrator names a tavern, and without this only its name would be left, in
// the scenes that were set there: nobody could live or work in it, and nothing
// would say what it is in. With this on, which it is unless switched off, the
// reader of links is asked for new places too, in the request it makes anyway.
//
// The AI reports and the code decides. A place is kept when it has a name of
// its own, when the world has it under no other name, and when a scene is set
// there or two exchanges of the story have named it. It belongs to the reading
// it was found in, so Undo takes it back and another version of the reply has
// its own. One the player deleted stays deleted.

import { flatten, containsQuote } from "../../shared/quote.ts";
import type { PlaceSize } from "../../shared/types.ts";
import type { AppDb } from "../db/appdb.ts";
import { SIZE_RANK, sizeOf } from "../db/places.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { tidy } from "./bonds.ts";

export const getNewPlaces = (app: AppDb): boolean => app.getSetting<boolean>("newplaces.on", true) === true;
export const setNewPlaces = (app: AppDb, on: boolean): void => app.setSetting("newplaces.on", on);

/** In how many exchanges of a story a place must be named before it is kept, when no scene is set there. */
export const NAMED_IN = 2;
/** The most places believed of one reply. */
const MOST = 6;

export const NEW_PLACE_RULES_LABEL = "The rules for places the story makes up";

export const NEW_PLACE_RULES = `One thing more goes into the same JSON object, under "places": every place the passage names that is not on the list of places.

Report it each time the passage names it, also when it is only spoken of. The program decides what is kept. Most passages name no new place, and then you leave "places" out.

- Only a place with a name of its own, as people there would say it: "The Crooked Lantern", "Eel Market", "Port Sollen". Never "an alley", "the kitchen" or "a house by the river".
- Never one that is on the list under a shorter or longer name: when "The Crooked Lantern" is listed, "the Lantern" is the same place.
- Never a person, a group of people, or the world itself.

{"places":[{"name":"","about":"","size":"","inside":"","here":false,"quote":""}]}

"name": its fullest name in the passage, letter for letter.
"about": what it is, in one or two plain sentences, using only what the passage shows or says of it: "A dockside tavern with a green door, run by Hesk." Write about the place, not about what happens there now. Empty when the passage gives only the name.
"size": city for a town, a city or a village, region for a whole land, continent, and otherwise empty.
"inside": the nearest place around it, by its name as listed, or as you report it here: a room in its building, a tavern in its town. Use where the scene is: when someone walks from one street to a tavern in the same town, the tavern is in that town. Empty when the passage leaves it open, and never the world.
"here": true when the scene is in that place at the end of the passage.
"quote": words from the passage that name it, copied letter for letter.

Where a link needs such a place, as in "lives" or "works", you may use its name there too.`;

/** A place as the answer told of it, checked against the passage and nothing more yet. */
export interface FoundPlace {
  name: string;
  about: string;
  size: PlaceSize;
  inside: string;
  here: boolean;
}

/** What a place is known by: the name it has, and those it had. */
interface Named {
  name: string;
  formerly?: readonly string[];
}

const bare = (name: string): string => flatten(name).replace(/^the /, "");

/** "the Lantern" is short for "The Crooked Lantern". "Dunholt" is not short for "Old Dunholt": nobody puts "the" before it. */
const shortFor = (short: string, long: string): boolean => /^the /.test(flatten(short)) && bare(long).endsWith(` ${bare(short)}`);

/** The place a name means: by its whole name first, then by a shorter or a longer one. */
export function placeCalled<T extends Named>(places: readonly T[], name: string): T | undefined {
  if (!bare(name)) return undefined;
  const names = (p: T): string[] => [p.name, ...(p.formerly ?? [])];
  return places.find((p) => bare(p.name) === bare(name)) ?? places.find((p) => names(p).some((n) => bare(n) === bare(name))) ?? places.find((p) => names(p).some((n) => shortFor(name, n) || shortFor(n, name)));
}

const SOME = /^(?:an?|some|another|one|his|her|their|my|your|our|its|this|that)\s/i;
const BESIDE = /\s(?:behind|near|outside|beside|under|above|off|in|inside|across|between|past|by)\s/;

/** Whether this is a name, and not words for somewhere: "The Crooked Lantern", and never "an alley" or "the yard behind the Lantern". */
export function isNamed(name: string): boolean {
  if (SOME.test(name) || BESIDE.test(name) || /[[\]{}<>\n]/.test(name)) return false;
  return /(?:^|[\s'’(-])\p{Lu}/u.test(name.replace(/^the\s+/i, ""));
}

/** The places of an answer that its passage bears out. */
export function readNewPlaces(raw: readonly Record<string, unknown>[], known: { people: readonly { name: string }[]; places: readonly Named[] }, passage: string, quoted: (v: unknown) => unknown): FoundPlace[] {
  const out: FoundPlace[] = [];
  for (const r of raw) {
    const name = tidy(r.name, 120);
    if (!name || !isNamed(name) || !containsQuote(passage, name) || !quoted(r.quote)) continue;
    if (known.people.some((p) => bare(p.name) === bare(name)) || placeCalled(known.places, name) || placeCalled(out, name)) continue;
    out.push({ name: name.slice(0, 1).toUpperCase() + name.slice(1), about: tidy(r.about, 400), size: sizeOf(r.size), inside: tidy(r.inside, 120), here: r.here === true });
    if (out.length === MOST) break;
  }
  return out;
}

/** In how many exchanges of a story, undone ones left out, a place is named. */
function timesNamed(world: WorldDb, storyId: number, name: string): number {
  const say = ` ${bare(name)} `;
  const in_ = new Set<number>();
  for (const m of world.listMessages(storyId)) {
    if (m.role !== "narrator" && m.role !== "player") continue;
    if (` ${flatten(m.text).replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ")} `.includes(say.replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " "))) in_.add(m.turn_id ?? -m.id);
  }
  return in_.size;
}

/** Keeps what should be kept. Gives back the ids of the places it made, by their bare names. */
export function keepNewPlaces(world: WorldDb, storyId: number, runId: number, found: readonly FoundPlace[], scenePlace: string): Map<string, number> {
  const made = new Map<string, number>();
  if (found.length === 0) return made;
  const deleted = world.deletedPlaces();
  const kept: FoundPlace[] = [];
  for (const f of found) {
    // The passage may be older than what the world has by now.
    if (placeCalled(world.allPlaces(), f.name) || placeCalled(deleted, f.name) || bare(f.name) === bare(world.getMeta("name"))) continue;
    const at = flatten(scenePlace).replace(/^the /, "");
    const here = f.here || at === bare(f.name) || at.startsWith(`${bare(f.name)},`);
    if (!here && timesNamed(world, storyId, f.name) < NAMED_IN) continue;
    made.set(bare(f.name), world.createPlace({ name: f.name, description: f.about, size: f.size }, runId).id);
    kept.push(f);
  }
  for (const f of kept) {
    const places = world.allPlaces();
    const self = places.find((p) => p.id === made.get(bare(f.name)))!;
    const outer = f.inside ? placeCalled(places, f.inside) : undefined;
    if (!outer || outer.id === self.id || SIZE_RANK[outer.size] < SIZE_RANK[self.size]) continue;
    try {
      world.updatePlace(self.id, { name: self.name, description: self.description, inside: outer.id }, { byApp: true });
    } catch (err) {
      // Two that are each said to be in the other: the first one said stands.
      if (!(err instanceof UserError)) throw err;
    }
  }
  return made;
}

export const placeMade = (made: ReadonlyMap<string, number>, name: string): number | null => made.get(bare(name)) ?? null;
