// Which place is inside which: a room in its hall, the hall in its city, the
// city in its region, and so on up to the world.
//
// Worked out once for a world that has places and none of them inside another,
// by one request to the AI that keeps the links. The AI reports and the code
// decides: a place may only be put inside one that the world has or that its
// own pages name, a place the player has put somewhere is never moved, and
// nothing goes round in a ring. A copy of the world is kept first.

import type { Place, PlaceSize } from "../../shared/types.ts";
import { flatten } from "../../shared/quote.ts";
import { aiOptions } from "../ai/inforce.ts";
import { makeConnector } from "../ai/connect.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import { now } from "../db/sqlite.ts";
import { SIZE_RANK as RANK, sizeOf } from "../db/places.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { UserError } from "../errors.ts";
import { logAs } from "../promptlog.ts";
import { addBond, listFactions, tidy } from "./bonds.ts";
import { parse } from "./reader.ts";
import { getLinks, linksJob, pagesOf } from "./web.ts";

export const PLACE_RULES_LABEL = "The rules for what is inside what";

export const PLACE_RULES = `You are shown everything that is written about a world: its people, its places, and its lore. Work out where each listed place lies, so that every place is inside the next bigger one: a room in its building, a building or a street in its town, a town in its region.

# What counts

Only what is written, or what follows from it without a doubt. A place whose text begins with "In: The Foundry" is in the Foundry. Leave a place out when nothing says where it lies.

Always name the nearest one around it: a sick room in a guild's hall is inside the hall, not inside the city. Where a place lies outside every town, name the region, or leave "inside" empty.

One room of a building is not the building. When rooms are said to be in the Foundry and only "The Foundry, common hall" is listed, the Foundry itself is a new place, and the common hall is inside it like the rest.

# Sizes

- site: a building, its grounds, or a quarter, when other places are inside it
- city: a town, a city, a village, a station or a ship that people live on
- region: a whole land or province, with towns of its own in it. A wood, a bog, a moor, a hill, a road or a river is never a region, however large, and no town is inside one: leave its size empty
- continent
Leave "size" empty for an ordinary place: a room, a street, a building with nothing listed inside it.

# What the answer holds

"new": places that are not listed and that others lie in, such as the city that all the streets belong to. Use the name exactly as the text has it. Never make a name up, and never report the world itself.
"places": the listed places, by their names as listed, each with what it is inside: a listed place or a new one. Empty when it lies inside none of them.
"seats": a faction from the list and the place that is its hall, house or headquarters, where the text says so.
"lands": true when this is the kind of world that has regions and continents. False for one that is all one city, one ship, one house or a stretch of space.

# The answer

Answer with one JSON object and nothing else.

{"new":[{"name":"","size":"","inside":""}],"places":[{"name":"","size":"","inside":""}],"seats":[{"faction":"","place":""}],"lands":true}`;

/** What a region and a continent are called until the player names them, when nothing written about the world does. */
export const NO_REGION = "Unnamed region";
export const NO_CONTINENT = "Unnamed continent";
/** How many places may be made to hold the others. */
const MOST_NEW = 30;

export function buildPlacePrompt(pages: ReturnType<typeof pagesOf>, factions: readonly { name: string }[]): Prompt {
  const text = [
    `# The world\n${pages.world}`,
    `# Places\n${pages.places.map((p) => `## ${p.name}\n${p.text}`).join("\n\n")}`,
    factions.length > 0 ? `# Factions\n${factions.map((f) => `- ${f.name}`).join("\n")}` : "",
    `# People\n${pages.people.map((p) => `## ${p.name}\n${p.text}`).join("\n\n")}`,
    pages.lore.length > 0 ? `# Lore\n${pages.lore.join("\n\n")}` : "",
    "Work out what is inside what.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    system: [{ label: PLACE_RULES_LABEL, text: edited("places", PLACE_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The world", text }] }],
  };
}

const bare = (name: string): string => flatten(name).replace(/^the /, "");

interface Spot {
  name: string;
  size: PlaceSize;
  inside: string;
}
export interface FoundPlaces {
  fresh: Spot[];
  places: Spot[];
  seats: { faction: string; place: string }[];
  lands: boolean;
}

/** What is believed of an answer. Null when it can't be read. `pages` is everything the AI was shown. */
export function readPlaces(answer: string, listed: readonly { name: string }[], pages: string, worldName = ""): FoundPlaces | null {
  const raw = parse(answer);
  if (!raw) return null;
  const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []);
  const spot = (r: Record<string, unknown>): Spot => ({ name: tidy(r.name, 120), size: sizeOf(r.size), inside: tidy(r.inside, 120) });
  const text = flatten(pages);
  const have = new Set(listed.map((p) => bare(p.name)));
  const fresh: Spot[] = [];
  for (const s of list(raw.new).map(spot)) {
    const key = bare(s.name);
    if (!key || [worldName, worldName.split(":")[0]!].some((w) => bare(w) === key) || have.has(key) || fresh.length >= MOST_NEW || !text.includes(key)) continue;
    have.add(key);
    fresh.push({ ...s, size: s.size || "site" });
  }
  return {
    fresh,
    places: list(raw.places).map(spot).filter((s) => listed.some((p) => bare(p.name) === bare(s.name))),
    seats: list(raw.seats).map((r) => ({ faction: tidy(r.faction, 120), place: tidy(r.place, 120) })),
    lands: raw.lands === true,
  };
}

/** Writes it down. Only places that lie in nothing yet are put anywhere. Gives back how many were placed and made. */
export function applyPlaces(world: WorldDb, found: FoundPlaces): { placed: number; made: string[] } {
  return world.db.transaction(() => {
    const before = world.allPlaces();
    const byName = new Map<string, number>(before.map((p) => [bare(p.name), p.id]));
    const at = (id: number): Place => world.allPlaces().find((p) => p.id === id)!;
    const made: string[] = [];
    const make = (name: string, size: PlaceSize): number => {
      const id = world.createPlace({ name, description: "", size }).id;
      byName.set(bare(name), id);
      made.push(name);
      return id;
    };
    for (const s of found.fresh) make(s.name.slice(0, 1).toUpperCase() + s.name.slice(1), s.size);
    let placed = 0;
    const put = (id: number, inside: number): boolean => {
      const p = at(id);
      const outer = at(inside);
      if (p.inside !== null || p.id === outer.id || RANK[outer.size] < RANK[p.size]) return false;
      for (let up: Place | undefined = outer; up; up = up.inside === null ? undefined : at(up.inside)) if (up.id === id) return false;
      world.updatePlace(id, { name: p.name, description: p.description, inside }, { byApp: true });
      if (before.some((b) => b.id === id)) placed++;
      return true;
    };
    const said: number[] = [];
    for (const s of [...found.fresh, ...found.places]) {
      const id = byName.get(bare(s.name));
      if (id === undefined || said.includes(id)) continue;
      said.push(id);
      const p = at(id);
      if (p.size === "" && s.size !== "") world.updatePlace(id, { name: p.name, description: p.description, size: s.size }, { byApp: true });
    }
    for (const s of [...found.fresh, ...found.places]) {
      const id = byName.get(bare(s.name));
      const inside = byName.get(bare(s.inside));
      if (id !== undefined && inside !== undefined) put(id, inside);
    }
    if (found.lands && said.length > 0) {
      // From a city up, there is always a region and a continent, if only by a name to be changed.
      const only = (size: PlaceSize, name: string): number => {
        const there = world.allPlaces().filter((p) => p.size === size);
        return there.length === 1 ? there[0]!.id : (byName.get(bare(name)) ?? make(name, size));
      };
      for (const id of said) if (at(id).inside === null && RANK[at(id).size] < RANK.region) put(id, only("region", NO_REGION));
      for (const p of world.allPlaces()) if (p.size === "region" && p.inside === null) put(p.id, only("continent", NO_CONTINENT));
    }
    const factions = listFactions(world);
    for (const s of found.seats) {
      const faction = factions.find((f) => bare(f.name) === bare(s.faction));
      const place = byName.get(bare(s.place));
      if (faction && place !== undefined) addBond(world, { type: "SEAT", kind: "seat", from: faction.id, to: place, origin: "card" });
    }
    return { placed, made };
  });
}

const DONE = "places.worked_out";
const working = new Set<string>();
/** Worlds it was tried for since the app started, so that an AI that can't do it is not asked after every reply. */
const tried = new Set<string>();

/** One request, a copy of the world, and then what was found. `keep` makes the copy, and when it fails nothing is changed. */
export async function placeWorld(app: AppDb, world: WorldDb, keep: ((world: WorldDb) => void) | null): Promise<{ placed: number; made: string[] }> {
  if (working.has(world.id)) throw new UserError("Where the places of this world lie is being worked out right now.", 409);
  const job = linksJob(app);
  if (!job) throw new UserError("No AI is set up to work anything out. Add a connection in Settings.", 409);
  if (world.allPlaces().length === 0) throw new UserError("This world has no places yet. Add some first.", 409);
  working.add(world.id);
  try {
    const pages = pagesOf(world);
    const prompt = buildPlacePrompt(pages, listFactions(world));
    const result = await makeConnector(job.row).stream({ prompt, model: job.model, effort: job.effort, maxTokens: 12_000, signal: new AbortController().signal, options: aiOptions(job.kind), ...logAs(world, null, "world links") }, () => {});
    const costUsd = estimateCostUsd(result.model || job.model, result.usage);
    if (costUsd) app.addCost(costUsd);
    if (result.problem === "refusal") throw new UserError("The AI declined to work out where these places lie.", 502);
    const text = [pages.world, ...[...pages.places, ...pages.people].flatMap((p) => [p.name, p.text]), ...pages.lore].join("\n");
    const found = readPlaces(result.text, world.allPlaces(), text, world.getMeta("name"));
    if (!found) throw new UserError("The AI wrote nothing that could be read. Nothing was changed. Try again.", 502);
    if (found.fresh.length + found.places.length > 0) keep?.(world);
    const done = applyPlaces(world, found);
    world.setMeta(DONE, now());
    return done;
  } finally {
    working.delete(world.id);
  }
}

/** For a world whose places are on no ladder yet: once, in the background, and never in anything's way. */
export async function placeOnce(app: AppDb, world: WorldDb, keep: (world: WorldDb) => void): Promise<void> {
  if (tried.has(world.id) || !getLinks(app) || world.getMeta(DONE) || working.has(world.id) || !linksJob(app)) return;
  // One that a story made up was put where it is as it was found, and says nothing about the rest.
  const places = world.allPlaces().filter((p) => world.placeFrom(p.id).length === 0);
  if (places.length < 2 || places.some((p) => p.inside !== null)) return;
  tried.add(world.id);
  try {
    await placeWorld(app, world, keep);
  } catch (err) {
    console.error("Where the places of a world lie could not be worked out:", err instanceof Error ? err.message : err);
  }
}
