// The web of a world at work: writing down what the reader found, working the
// first links out from the world's own pages, what the narrator is told of
// them, and what the page shows.

import { logAs } from "../promptlog.ts";
import { BOND_ENDS, BOND_TYPES, kindInfo, type Bond, type End, type PastLine, type PastView, type WebView } from "../../shared/links.ts";
import { flatten } from "../../shared/quote.ts";
import { withoutEnemies } from "../../shared/enemies.ts";
import { addHours, formatStoryTime, isLater, isStoryDate } from "../../shared/time.ts";
import type { Fact } from "../../shared/types.ts";
import type { AiJobId } from "../../shared/aioptions.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { AppDb } from "../db/appdb.ts";
import { now } from "../db/sqlite.ts";
import type { MessageRow, TurnRow, WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { loreOf } from "../lore/loredb.ts";
import type { PassagePiece } from "../memory/notetaker.ts";
import { packs } from "../rulebook/goods.ts";
import { HAPPENING, factsReaching, findPlace, isPlace, linked, samePlace, type HappeningBody } from "../rules/happenings.ts";
import { TRACK, type TrackBody } from "../db/trackdb.ts";
import { addBond, allBonds, bondsIn, endBond, factionNamed, giveItem, listFactions, sameName, shownBond, sortOf, tidy, whoHas, type Held } from "./bonds.ts";
import { addDeath, deathViews, listDeaths } from "./deaths.ts";
import { buildLinkStartPrompt, buildLinksPrompt, readLinkStart, type FoundLinks, type LinksInput, type NamedEnd } from "./reader.ts";
import { upFrom } from "../db/places.ts";
import { keepNewPlaces, placeMade } from "./newplaces.ts";
import { addPlot } from "../rules/plots.ts";

/** Whether who is what to whom is kept from what stories show: Relationships, in Settings. */
export const getLinks = (app: AppDb): boolean => app.getSetting<boolean>("links.on", true) === true;
/**
 * Whether what people have on them is kept from what stories show: Inventory,
 * in Settings. The two were one switch once, so a world that has never set
 * this one goes by the other, which is how it stood.
 */
export const getThings = (app: AppDb): boolean => app.getSetting<boolean | null>("links.things", null) ?? getLinks(app);
export function setLinks(app: AppDb, on: boolean): void {
  // The first time one of the two is set, the other is written down as it stood: neither moves with the other.
  if (app.getSetting<boolean | null>("links.things", null) === null) app.setSetting("links.things", getLinks(app));
  app.setSetting("links.on", on);
}
export const setThings = (app: AppDb, on: boolean): void => app.setSetting("links.things", on);
/** Whether a reply is read for either at all. One request answers for both, and for the places a story makes up. */
export const linksRead = (app: AppDb): boolean => getLinks(app) || getThings(app);
/** What of a reading is kept: ties while Relationships is on, belongings while Inventory is. A death and a new place are kept either way. */
export function keptOf(found: FoundLinks, on: { ties: boolean; things: boolean }): FoundLinks {
  return { ...found, ...(on.ties ? {} : { factions: [], links: [], ended: [] }), ...(on.things ? {} : { things: [], gone: [] }) };
}

/** How much is told of one person's own ties, and how much of what they have on them. */
const TIES_EACH = 5;
const THINGS_EACH = 6;
/** How many steps apart two people may be for the way between them to be told. */
const MOST_STEPS = 3;
/** How many things that happened to someone in another story they bring along, and for how many people. */
const BRINGS_EACH = 6;
const BRINGS_PEOPLE = 5;

// ---- in words -----------------------------------------------------------------------------

/** One link as a sentence without its full stop. */
export function sentenceOf(b: Pick<Bond, "type" | "kind" | "words" | "from" | "to">): string {
  const info = kindInfo(b.type, b.kind);
  return `${b.from.name} ${info?.words ?? b.kind} ${b.to.name}${b.words ? ` (${b.words})` : ""}`;
}

/** For the reader, which must give a link back exactly as it is listed. */
const listed = (b: Bond): string => (b.type === "HOLDS" ? `${b.from.name} ${b.kind} ${b.to.name}` : `${b.from.name} | ${b.kind} | ${b.to.name}${b.words ? ` (${b.words})` : ""}`);

// ---- things the rule book keeps ---------------------------------------------------------------

const synced = new WeakMap<WorldDb["db"], number>();

/**
 * In a world played by the rule book, a pack is kept by the rule book, coins,
 * counts and all. The links to what is in it are brought in step here, so that
 * they are there to be asked like everyone else's things.
 */
export function syncPacks(world: WorldDb): void {
  const at = world.db.version("Entry", "Message", "Person", "Meta");
  if (synced.get(world.db) === at) return;
  const kept = packs(world);
  const held = allBonds(world, { removed: true }).filter((b) => b.type === "HOLDS" && b.origin === "book");
  if (kept.size > 0 || held.some((b) => !b.ended)) {
    world.db.transaction(() => {
      for (const b of held) {
        const thing = kept.get(b.from.id)?.things.find((t) => t.count > 0 && sameName(t.name, b.to.name));
        const words = thing && thing.count > 1 ? `${thing.count} of them` : "";
        if (!thing && !b.ended) endBond(world, b.key);
        else if (thing && !b.ended && b.words !== words) {
          endBond(world, b.key);
          addBond(world, { type: "HOLDS", kind: "carries", from: b.from.id, to: b.to.id, words, origin: "book" });
        }
      }
      for (const [id, goods] of kept) {
        for (const t of goods.things) {
          if (t.count <= 0) continue;
          const had = held.find((b) => b.from.id === id && sameName(b.to.name, t.name));
          giveItem(world, id, { name: t.name, how: "carries", ...(had ? { id: had.to.id } : {}) }, { origin: "book", words: t.count > 1 ? `${t.count} of them` : "" });
        }
      }
    });
  }
  synced.set(world.db, world.db.version("Entry", "Message", "Person", "Meta"));
}

// ---- after a reply ----------------------------------------------------------------------------

/** Where the scene is, and all that is in, for the reader to tell where a new place lies. */
function whereNow(world: WorldDb, sceneId: number | null, storyId: number): string {
  const row = sceneId === null ? undefined : world.rawScene(sceneId);
  const name = row ? world.track.facts(storyId, row.id, row).place : "";
  if (!name.trim()) return "";
  const places = world.allPlaces();
  const place = findPlace(places, name);
  const around = place ? upFrom(new Map(places.map((p) => [p.id, p])), place.id).map((p) => p.name) : [];
  const more = around.filter((n) => flatten(n) !== flatten(name));
  return [`The scene is at ${name.trim()}.`, more.length > 0 ? `That is in ${more.join(", which is in ")}.` : place?.area ? `That is in ${place.area}.` : ""].filter(Boolean).join(" ");
}

/** What the reader is shown about one reply. Null for a story nobody may read yet. */
export function linksInput(world: WorldDb, storyId: number, passage: PassagePiece[], opts: { newPlaces?: boolean } = {}): LinksInput | null {
  const story = world.getStory(storyId);
  if (!story || story.sealed === 1 || passage.length === 0) return null;
  const people = world.listPeople().map((p) => ({ id: p.id, name: p.name }));
  const text = flatten(passage.map((p) => p.text).join("\n"));
  const scene = world.currentScene(storyId);
  const near = new Set(scene ? world.listCast(scene.id).filter((c) => c.present).map((c) => c.personId) : []);
  near.add(story.player_id);
  for (const p of people) if (text.includes(flatten(p.name).split(" ")[0]!)) near.add(p.id);
  const standing = bondsIn(world, storyId)
    .filter((b) => (b.from.kind === "person" && near.has(b.from.id)) || (b.to.kind === "person" && near.has(b.to.id)))
    .slice(-80)
    .map(listed);
  // Read once more, a reply is read as if it had made nothing up yet, or the places it did would go with the reading before.
  const here = new Set(passage.flatMap((p) => (p.messageId === null ? [] : [p.messageId])));
  const places = world.allPlaces().filter((p) => !world.placeFrom(p.id).some((m) => here.has(m))).map((p) => ({ id: p.id, name: p.name, formerly: p.formerly }));
  return { people, playerId: story.player_id, places, factions: listFactions(world), standing, passage, ...(opts.newPlaces ? { newPlaces: { at: whereNow(world, scene?.id ?? null, storyId) } } : {}) };
}

/** The number of an end. Null for a place that was not kept. */
const idOf = (world: WorldDb, end: NamedEnd, runId: number | null, made: ReadonlyMap<string, number> = new Map()): number | null =>
  "id" in end ? end.id : end.kind === "place" ? placeMade(made, end.name) : factionNamed(world, end.name, "", runId);

/** Writes down what one reading found. It all goes with that reading: undone, it is as if it had never been. */
export function recordLinks(world: WorldDb, storyId: number, by: { runId: number; turn: TurnRow; message: MessageRow }, found: FoundLinks): void {
  const row = world.rawScene(by.turn.scene_id);
  const since = row ? world.track.clockAt(storyId, by.turn.scene_id, row, by.message.id) : "";
  const place = row ? world.track.facts(storyId, by.turn.scene_id, row, by.message.id + 1).place : "";
  const from = (x: { quote: string; messageId: number | null }) => ({ since, quote: x.quote, origin: "story" as const, storyId, runId: by.runId, messageId: x.messageId });
  const standing = (): Held[] => bondsIn(world, storyId);
  world.db.transaction(() => {
    const places = keepNewPlaces(world, storyId, by.runId, found.places, place);
    for (const e of found.ended) {
      if (!("id" in e.from) || !("id" in e.to)) continue;
      const [a, z] = [e.from.id, e.to.id];
      const mutual = kindInfo(e.type, e.kind)?.back === undefined;
      const b = standing().find((x) => x.type === e.type && x.kind === e.kind && ((x.from.id === a && x.to.id === z) || (mutual && x.from.id === z && x.to.id === a)));
      if (b) endBond(world, b.key, { until: since, runId: by.runId, quote: e.quote });
    }
    for (const l of found.links) {
      const a = idOf(world, l.from, by.runId, places);
      const z = idOf(world, l.to, by.runId, places);
      if (a === null || z === null) continue;
      const made = addBond(world, { type: l.type, kind: l.kind, from: a, to: z, words: l.words, ...from(l) });
      // To know someone is the least there is: it is over once they are anything more.
      if (made && l.type === "TIE" && l.kind !== "knows") {
        const only = standing().find((x) => x.type === "TIE" && x.kind === "knows" && ((x.from.id === a && x.to.id === z) || (x.from.id === z && x.to.id === a)));
        if (only) endBond(world, only.key, { until: since, runId: by.runId, quote: l.quote });
      }
    }
    // Whose pack the rule book keeps gets nothing here: it would be there twice.
    const booked = packs(world);
    for (const t of found.gone) {
      const b = standing().find((x) => x.type === "HOLDS" && x.from.id === t.personId && (sameName(x.to.name, t.name) || sortOf(x.to.name) === sortOf(t.name)) && x.origin !== "book");
      if (b) endBond(world, b.key, { until: since, runId: by.runId, quote: t.quote });
      if (t.toId !== null && !booked.has(t.toId)) giveItem(world, t.toId, { name: b?.to.name ?? t.name, how: "carries", ...(b ? { id: b.to.id } : {}) }, from(t));
    }
    for (const t of found.things) if (!booked.has(t.personId)) giveItem(world, t.personId, { name: t.name, sort: t.sort, how: t.how }, from(t));
    for (const d of found.deaths) {
      addDeath(world, { personId: d.personId, byId: d.byId, how: d.how, day: since, place, quote: d.quote, storyId, sceneId: by.turn.scene_id, runId: by.runId, messageId: d.messageId });
    }
  });
}

export { buildLinksPrompt };

// ---- before play --------------------------------------------------------------------------------

const WORKED_OUT = "links.worked_out";
/** How much lore is sent along, in letters. */
const MOST_LORE = 60_000;
const working = new Set<string>();
/** Worlds it was tried for since the app started, so that an AI that cannot do it is not asked after every reply. */
const tried = new Set<string>();

/** Everything about the world that is written on its open pages, and nothing the player keeps to themselves. */
export function pagesOf(world: WorldDb): { world: string; people: { name: string; text: string }[]; places: { name: string; text: string }[]; lore: string[] } {
  const line = (label: string, v: string): string => (v.trim() ? `${label}: ${v.trim()}\n` : "");
  let room = MOST_LORE;
  const lore: string[] = [];
  for (const book of loreOf(world).listBooks()) {
    if (!book.enabled) continue;
    for (const e of loreOf(world).listEntries(book.id)) {
      // What an entry keeps from the people of the world is not for the web of it either, nor is one that calls itself a spoiler.
      if (!e.enabled || e.known !== "all" || /\bspoilers?\b/i.test(e.title ?? "") || !e.content.trim() || e.content.length > room) continue;
      room -= e.content.length;
      lore.push(`## ${(e.title ?? "").trim() || e.keys.join(", ")}\n${e.content.trim()}`);
    }
  }
  const input = world.getWorldInput();
  return {
    world: [input.name, input.premise].filter((x) => x.trim()).join("\n"),
    people: world.listPeople().map((p) => ({ name: p.name, text: (line("Who", p.summary) + line("Looks", p.look) + line("Wants", p.want) + line("Will not", p.refuses) + line("More", p.notes)).trim() || "Nothing is written about them." })),
    places: world.listPlaces().map((p) => ({ name: p.name, text: [p.area.trim() ? `In: ${p.area.trim()}` : "", p.description.trim()].filter(Boolean).join("\n") || "Nothing is written about it." })),
    lore,
  };
}

/** Which AI keeps the links: the tracker's own if it has one, or whatever takes the notes. */
export function linksJob(app: AppDb): { row: NonNullable<ReturnType<AppDb["getConnection"]>>; model: string; effort: ReturnType<AppDb["getNoteTaker"]>["effort"]; kind: AiJobId } | null {
  const notes = app.getNoteTaker();
  const narrator = app.getNarrator();
  const id = notes.connectionId ?? narrator.connectionId;
  const row = id === null ? undefined : app.getConnection(id);
  if (!row) return null;
  return { row, model: resolveModel(row, notes.model.trim() || (id === narrator.connectionId ? narrator.model : "")), effort: notes.effort, kind: "noteTaker" };
}

export const workedOut = (world: WorldDb): string => world.getMeta(WORKED_OUT);

/**
 * Works out who is what to whom from what is written about the world: one
 * request, and what it finds is added to what is there. Nothing is taken away
 * by it, and a link the player took away does not come back. Gives back how
 * many links are new.
 */
export async function workOut(app: AppDb, world: WorldDb): Promise<number> {
  const [ties, things] = [getLinks(app), getThings(app)];
  if (!ties && !things) throw new UserError("Relationships and Inventory are both switched off. Switch one on in Settings, under Memory.", 409);
  if (working.has(world.id)) throw new UserError("The links of this world are being worked out right now.", 409);
  const job = linksJob(app);
  if (!job) throw new UserError("No AI is set up to work anything out. Add a connection in Settings.", 409);
  const people = world.listPeople().map((p) => ({ id: p.id, name: p.name }));
  if (people.length === 0) throw new UserError("Nobody lives in this world yet. Add some people first.", 409);
  working.add(world.id);
  try {
    const pages = pagesOf(world);
    const prompt = buildLinkStartPrompt({ ...pages, standing: allBonds(world).filter((b) => !b.ended).map(listed) });
    const result = await makeConnector(job.row).stream({ prompt, model: job.model, effort: job.effort, maxTokens: 12_000, signal: new AbortController().signal, options: aiOptions(job.kind), ...logAs(world, null, "world links") }, () => {});
    const costUsd = estimateCostUsd(result.model || job.model, result.usage);
    if (costUsd) app.addCost(costUsd);
    if (result.problem === "refusal") throw new UserError("The AI declined to work out this world's links.", 502);
    const text = [pages.world, ...pages.people.map((p) => p.text), ...pages.places.map((p) => p.text), ...pages.lore].join("\n");
    const read = readLinkStart(result.text, { people, places: world.listPlaces(), factions: listFactions(world) }, text);
    if (!read) throw new UserError("The AI wrote nothing that could be read. Nothing was changed. Try again.", 502);
    const found = { ...read, ...(ties ? {} : { factions: [], links: [] }), ...(things ? {} : { things: [] }) };
    return world.db.transaction(() => {
      let added = 0;
      for (const f of found.factions) factionNamed(world, f.name, f.about);
      const booked = packs(world);
      for (const l of found.links) {
        const [from, to] = [idOf(world, l.from, null), idOf(world, l.to, null)];
        if (from !== null && to !== null && addBond(world, { type: l.type, kind: l.kind, from, to, words: l.words, quote: l.quote, origin: "card" })) added++;
      }
      for (const t of found.things) if (!booked.has(t.personId) && giveItem(world, t.personId, { name: t.name, sort: t.sort, how: t.how }, { quote: t.quote, origin: "card" })) added++;
      world.setMeta(WORKED_OUT, now());
      return added;
    });
  } finally {
    working.delete(world.id);
  }
}

/** As a story begins or goes on in a world whose links were never worked out: once, in the background, and never in anything's way. */
export async function workOutOnce(app: AppDb, world: WorldDb): Promise<void> {
  if (tried.has(world.id) || !linksRead(app) || workedOut(world) || working.has(world.id) || !linksJob(app) || world.listPeople().length < 2) return;
  tried.add(world.id);
  try {
    await workOut(app, world);
  } catch (err) {
    console.error("The links of a world could not be worked out:", err instanceof Error ? err.message : err);
  }
}

// ---- what the narrator is told --------------------------------------------------------------------

const RANK: Record<string, number> = { partner: 0, family: 1, loves: 2, enemy: 3, owes: 4, leads: 5, serves: 6, protects: 7, rival: 8, fears: 9, distrusts: 10, friend: 11, against: 12, member: 13, trusts: 14, lives: 15, works: 16, owns: 17, knows: 20 };

/** The shortest way from one person to another along what holds, as the links it goes by. Null when there is none within reach. */
export function wayBetween(bonds: readonly Held[], from: number, to: number): Held[] | null {
  const key = (e: End): string => `${e.kind}${e.id}`;
  const next = new Map<string, { to: string; by: Held }[]>();
  for (const b of bonds) {
    if (b.type === "HOLDS" || b.ended) continue;
    for (const [a, z] of [[b.from, b.to], [b.to, b.from]] as const) (next.get(key(a)) ?? next.set(key(a), []).get(key(a))!).push({ to: key(z), by: b });
  }
  let edge: { at: string; way: Held[] }[] = [{ at: `person${from}`, way: [] }];
  const seen = new Set([`person${from}`]);
  for (let step = 0; step < MOST_STEPS; step++) {
    const further: typeof edge = [];
    for (const e of edge) {
      for (const n of next.get(e.at) ?? []) {
        if (seen.has(n.to)) continue;
        seen.add(n.to);
        const way = [...e.way, n.by];
        if (n.to === `person${to}`) return way;
        further.push({ at: n.to, way });
      }
    }
    edge = further;
  }
  return null;
}

/** How those who are here hang together, what they have on them, and who among them has a death to answer. Empty when there is nothing. */
export function linkLines(
  world: WorldDb,
  storyId: number,
  presentIds: readonly number[],
  opts: {
    /** Kinds of entry that say how far one trusts another by now, in place of a tie that says so. */
    trustIn?: string;
    /** Left out when Relationships is switched off: how people are tied, and who has a death to answer. */
    ties?: boolean;
    /** Left out when Inventory is switched off: what they have on them. */
    things?: boolean;
  } = {},
): string {
  const story = world.getStory(storyId);
  if (!story) return "";
  syncPacks(world);
  const bonds = bondsIn(world, storyId);
  const booked = packs(world);
  const here = new Set([...presentIds, story.player_id]);
  const names = new Map(world.listPeople().map((p) => [p.id, p.name]));
  const lines: string[] = [];
  const told = new Set<string>();
  const tell = (b: Held): void => {
    if (told.has(b.key)) return;
    told.add(b.key);
    if (opts.trustIn && b.type === "TIE" && (b.kind === "trusts" || b.kind === "distrusts") && world.rules.open.list(opts.trustIn, { personId: b.from.id, refId: b.to.id }).length > 0) return;
    lines.push(`- ${sentenceOf(b)}.`);
  };
  const ranked = [...bonds].filter((b) => b.type !== "HOLDS").sort((a, b) => (RANK[a.kind] ?? 18) - (RANK[b.kind] ?? 18));
  for (const b of ranked) if (b.type === "TIE" && here.has(b.from.id) && here.has(b.to.id)) tell(b);
  for (const id of here) {
    let left = TIES_EACH;
    for (const b of ranked) {
      if (left === 0) break;
      const mine = (b.from.kind === "person" && b.from.id === id) || (b.to.kind === "person" && b.to.id === id);
      if (!mine || told.has(b.key) || b.kind === "knows") continue;
      tell(b);
      left--;
    }
  }
  // Two who are here and are nothing to each other may still be joined by someone who is not.
  const ids = [...here];
  for (let i = 0; i < ids.length && ids.length <= 8; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const way = wayBetween(bonds, ids[i]!, ids[j]!);
      if (way && way.length > 1 && !way.every((b) => told.has(b.key))) lines.push(`- Between ${names.get(ids[i]!)} and ${names.get(ids[j]!)}: ${way.map(sentenceOf).join("; ")}.`);
    }
  }
  const things: string[] = [];
  for (const id of here) {
    if (booked.has(id)) continue;
    const held = bonds.filter((b) => b.type === "HOLDS" && b.from.id === id).slice(-THINGS_EACH);
    if (held.length > 0) things.push(`- ${names.get(id)}: ${held.map((b) => `${b.kind} ${b.to.name}${b.words ? ` (${b.words})` : ""}`).join("; ")}.`);
  }
  const grudges: string[] = [];
  for (const d of deathViews(world, storyId)) {
    for (const a of d.avengers) {
      if (!a.heard || a.strength < 2) continue;
      const doer = a.knowsWho && d.by ? `, and knows it was ${d.by.name}` : ", and does not know by whose hand";
      const torn = a.torn && a.knowsWho ? `, though ${a.name} ${a.torn}` : "";
      if (here.has(a.personId)) grudges.push(`- ${a.name} (${a.why}) knows that ${d.who.name} is dead${doer}${torn}.`);
      else if (a.knowsWho && d.by && here.has(d.by.id) && a.strength === 3) grudges.push(`- ${a.name}, who is not here (${a.why}), knows that ${d.by.name} killed ${d.who.name}${torn}.`);
    }
  }
  const part = (head: string, list: string[]): string => (list.length > 0 ? `${head}\n${list.join("\n")}` : "");
  const [ties, has] = [opts.ties !== false, opts.things !== false];
  return [ties ? part("How the people here are tied:", lines) : "", has ? part("What they have on them:", things) : "", ties ? part("Who has a death to answer:", grudges.slice(0, 6)) : ""].filter(Boolean).join("\n");
}

/** Around the lines above, so that the narrator knows what to do with them. */
export const linkBlock = (lines: string): string =>
  lines
    ? `<links>\nWhat holds between the people here, kept by the app from the world's pages and the story so far. It is so, whether or not everyone here knows it: nobody speaks of a tie they could not know of. Let it show in how they treat each other, and do not list it. Someone with a death to answer wants it in the way that is theirs: some strike, some wait, some only grieve.\n${lines}\n</links>`
    : "";

/**
 * What the people here lived through in other stories of the world, so that
 * whoever is met again remembers. Only what they themselves know, only what
 * this story's clock has come to, and nothing that is told already.
 */
export function bringLines(world: WorldDb, storyId: number, presentIds: readonly number[], facts: readonly Fact[], already: ReadonlySet<number>): string {
  const story = world.getStory(storyId);
  if (!story || !linked(world)) return "";
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const sealed = world.sealedStoryIds();
  const reach = factsReaching(world, storyId, facts).filter((f) => f.live && !f.removed && !f.ended && f.source !== null && f.source.storyId !== storyId && !sealed.has(f.source.storyId) && !isLater(f.since, clock));
  const names = new Map(world.listPeople().map((p) => [p.id, p.name]));
  const told = new Set(already);
  const out: string[] = [];
  for (const id of presentIds.filter((p) => p !== story.player_id).slice(0, BRINGS_PEOPLE)) {
    const weight = (f: Fact): number => (f.aboutIds.includes(id) ? 2 : 0) + (f.aboutIds.includes(story.player_id) ? 2 : 0) + (f.pinned ? 2 : 0) + (f.quest ? 1 : 0);
    const mine = reach
      .filter((f) => f.knowerIds.includes(id) && !told.has(f.id) && weight(f) > 0)
      .sort((a, b) => weight(b) - weight(a) || b.id - a.id)
      .slice(0, BRINGS_EACH)
      .sort((a, b) => a.id - b.id);
    if (mine.length === 0) continue;
    for (const f of mine) told.add(f.id);
    out.push(`${names.get(id)}:\n${mine.map((f) => `- ${isStoryDate(f.since) ? `${formatStoryTime(f.since, { short: true })}: ` : ""}${f.text}`).join("\n")}`);
  }
  return out.length > 0
    ? `<before>\nWhat these people lived through before this story, as they know it. It happened, and they remember it: it shows in how they meet the player's character and in what they want now. They bring it up only when the moment calls for it.\n${out.join("\n")}\n</before>`
    : "";
}

// ---- what the page shows ------------------------------------------------------------------------------

/** The story whose hour the page goes by: the one asked for, or the one played last. */
function storyFor(world: WorldDb, storyId: number | null): number | null {
  const open = world.listStories();
  if (storyId !== null && open.some((s) => s.id === storyId)) return storyId;
  return [...open].sort((a, b) => (b.lastPlayedAt ?? b.createdAt).localeCompare(a.lastPlayedAt ?? a.createdAt))[0]?.id ?? null;
}

/**
 * The stories a player can open, and who of this world and which of its
 * listed places each has shown. Goes by what a story's own page says of its
 * scenes. An enemy out of a fight is nobody the picture needs (see People).
 */
function storiesShown(world: WorldDb): WebView["stories"] {
  const places = world.listPlaces();
  const people = new Set(withoutEnemies(world.listPeople()).map((p) => p.id));
  const moved = world.rules.open.list<TrackBody>(TRACK).map((e) => e.body).filter((b) => b.field === "place");
  return world.listStories().map((story) => {
    const met = new Set([story.playerId]);
    const been = new Set<number>();
    for (const scene of world.listScenes(story.id)) {
      for (const c of world.listCast(scene.id)) met.add(c.personId);
      for (const name of [world.rawScene(scene.id)?.place ?? scene.place, ...moved.filter((b) => b.sceneId === scene.id).map((b) => b.value)]) {
        const place = findPlace(places, name);
        if (place) been.add(place.id);
      }
    }
    return { id: story.id, title: story.title, people: [...met].filter((id) => people.has(id)), places: [...been] };
  });
}

export function webView(app: AppDb, world: WorldDb, storyId: number | null = null): WebView {
  syncPacks(world);
  const at = storyFor(world, storyId);
  const dead = new Set(listDeaths(world).map((d) => d.personId));
  const bonds = allBonds(world);
  const things = new Set(bonds.filter((b) => b.type === "HOLDS").map((b) => b.to.id));
  return {
    people: world.listPeople().map((p) => ({ id: p.id, name: p.name, summary: p.summary, picture: p.picture, dead: dead.has(p.id) })),
    places: world.allPlaces().map((p) => ({ id: p.id, name: p.name, area: p.area, size: p.size, inside: p.inside })),
    name: world.getMeta("name") || world.id,
    factions: listFactions(world),
    items: world.db.things<{ id: number; name: string; sort: string }>("Item").filter((i) => things.has(i.id)).map((i) => ({ id: i.id, name: i.name, sort: i.sort })),
    bonds: bonds.map(shownBond),
    deaths: at === null ? [] : deathViews(world, at),
    stories: storiesShown(world),
    on: getLinks(app),
    has: getThings(app),
    workedOut: workedOut(world),
    working: working.has(world.id),
  };
}

const byDay = (a: PastLine, b: PastLine): number => (isStoryDate(a.when) && isStoryDate(b.when) ? (isLater(a.when, b.when) ? 1 : isLater(b.when, a.when) ? -1 : 0) : 0);

/** Notes that may be shown on a page of the world: those that stand, and none out of a story nobody may read yet. */
function openFacts(world: WorldDb): Fact[] {
  const sealed = world.sealedStoryIds();
  return world.memory.listFacts().filter((f) => f.live && !f.removed && !(f.source && sealed.has(f.source.storyId)));
}

const noteLine = (f: Fact): PastLine => ({ when: f.since, text: f.text, sort: "note", storyId: f.source?.storyId ?? null, storyTitle: f.source?.storyTitle ?? "", messageId: f.source?.messageId ?? null });

function newsLines(world: WorldDb, fits: (b: HappeningBody) => boolean, said: ReadonlySet<string>): PastLine[] {
  const stories = new Map(world.listStories().map((s) => [s.id, s.title]));
  return world.rules.open
    .list<HappeningBody>(HAPPENING)
    .filter((h) => h.body.state === "true" && fits(h.body) && !said.has(flatten(h.body.what)) && (h.storyId === null || stories.has(h.storyId)))
    .map((h) => ({ when: h.body.when, text: h.body.what, sort: "news", storyId: h.storyId, storyTitle: h.storyId === null ? "" : (stories.get(h.storyId) ?? ""), messageId: h.body.messageId ?? null }));
}

/** Everything that happened to someone, in every story of the world. */
export function personPast(world: WorldDb, personId: number): PastView {
  const person = world.getPerson(personId);
  if (!person) throw new UserError("That person isn't in this world.", 404);
  const notes = openFacts(world).filter((f) => f.aboutIds.includes(personId)).map(noteLine);
  const said = new Set(notes.map((n) => flatten(n.text)));
  const names = new Map(world.listPeople().map((p) => [p.id, p.name]));
  const died = listDeaths(world).filter((d) => d.personId === personId || d.byId === personId);
  const deaths = died.map((d): PastLine => ({ when: d.day, text: `${names.get(d.personId)} died${d.byId === null ? "" : `, by the hand of ${names.get(d.byId)}`}.`, sort: "death", storyId: d.storyId, storyTitle: titleOf(world, d.storyId), messageId: d.messageId }));
  return { name: person.name, lines: [...notes, ...newsLines(world, (b) => b.whoIds.includes(personId), said), ...deaths].sort(byDay) };
}

const titleOf = (world: WorldDb, storyId: number | null): string => (storyId === null ? "" : (world.listStories().find((s) => s.id === storyId)?.title ?? ""));

/** Everything that ever happened in a place, in every story of the world. */
export function placePast(world: WorldDb, placeId: number): PastView {
  const place = world.allPlaces().find((p) => p.id === placeId);
  if (!place) throw new UserError("That place isn't in this world.", 404);
  return pastAt(world, place);
}

/** Everywhere the stories of the world have been that is not on its list of places, by the name the story gave it. */
export function visited(world: WorldDb): string[] {
  const known = world.listPlaces().flatMap((p) => [p.name, ...p.formerly]);
  // One that only holds others is known by its whole name, and "an alley in Dunmarch" is still somewhere else.
  const holding = new Set(world.allPlaces().flatMap((p) => [p.name, ...p.formerly]).map(flatten));
  const out: string[] = [];
  const add = (name: string): void => {
    if (name.trim() && !holding.has(flatten(name)) && ![...known, ...out].some((n) => samePlace(n, name))) out.push(name.trim());
  };
  const moved = world.rules.open.list<TrackBody>(TRACK).map((e) => e.body).filter((b) => b.field === "place");
  for (const story of world.listStories()) {
    for (const scene of world.listScenes(story.id)) {
      add(world.rawScene(scene.id)?.place ?? scene.place);
      for (const b of moved) if (b.sceneId === scene.id) add(b.value);
    }
  }
  return out;
}

/** Makes places of the world of some that stories have been to. What happened there goes with them, by their names. Gives back how many. */
export function keepVisited(world: WorldDb, names: readonly unknown[]): number {
  const there = visited(world);
  return world.db.transaction(() => {
    let made = 0;
    for (const name of new Set(names)) {
      if (typeof name !== "string" || !there.includes(name)) continue;
      world.createPlace({ name: name.slice(0, 120), description: "" });
      made++;
    }
    return made;
  });
}

/** What happened somewhere that only a story named. */
export function visitedPast(world: WorldDb, name: string): PastView {
  const place = visited(world).find((n) => samePlace(n, name));
  if (!place) throw new UserError("No story of this world has been there.", 404);
  return pastAt(world, { name: place });
}

function pastAt(world: WorldDb, place: { name: string; formerly?: readonly string[] }): PastView {
  const is = (name: string): boolean => isPlace(place, name);
  const lines: PastLine[] = [];
  const moved = world.rules.open.list<TrackBody>(TRACK).map((e) => e.body);
  const accounts = new Map(world.memory.listSceneNotes().map((n) => [n.sceneId, n.text]));
  const facts = openFacts(world);
  const used = new Set<number>();
  const said = new Set<string>();
  for (const story of world.listStories()) {
    for (const scene of world.listScenes(story.id)) {
      // Where a scene began, and everywhere it went on to: from which line on it was here, and until which.
      const row = world.rawScene(scene.id);
      const stops = [{ at: 0, place: row?.place ?? scene.place }, ...moved.filter((b) => b.sceneId === scene.id && b.field === "place").sort((a, b) => a.at - b.at).map((b) => ({ at: b.at, place: b.value }))];
      const here = stops.flatMap((s, i) => (is(s.place) ? [{ from: s.at, to: stops[i + 1]?.at ?? Number.MAX_SAFE_INTEGER }] : []));
      if (here.length === 0) continue;
      const whole = stops.length === 1;
      const account = whole ? (accounts.get(scene.id) ?? "").trim() : "";
      const names = world.listCast(scene.id).map((c) => world.getPerson(c.personId)?.name ?? "").filter(Boolean);
      lines.push({ when: row?.storyTime ?? scene.storyTime, text: account || `${names.join(", ") || "Someone"} ${names.length === 1 ? "was" : "were"} here.`, sort: "scene", storyId: story.id, storyTitle: story.title, messageId: null });
      for (const f of facts) {
        const m = f.source?.messageId;
        if (f.source?.storyId !== story.id || f.source.sceneSeq !== scene.seq || m == null || !here.some((h) => m >= h.from && m < h.to)) continue;
        used.add(f.id);
        lines.push(noteLine(f));
      }
      for (const b of moved) if (b.sceneId === scene.id && b.field === "stands" && b.place !== undefined && is(b.place) && b.value.trim()) lines.push({ when: scene.storyTime, text: `How it was left: ${b.value.trim()}`, sort: "state", storyId: story.id, storyTitle: story.title, messageId: b.messageId });
    }
  }
  for (const f of facts) if (!used.has(f.id) && f.about.some((a) => is(a))) lines.push(noteLine(f));
  for (const l of lines) said.add(flatten(l.text));
  const names = new Map(world.listPeople().map((p) => [p.id, p.name]));
  for (const d of listDeaths(world)) if (is(d.place)) lines.push({ when: d.day, text: `${names.get(d.personId)} died here${d.byId === null ? "" : `, by the hand of ${names.get(d.byId)}`}.`, sort: "death", storyId: d.storyId, storyTitle: titleOf(world, d.storyId), messageId: d.messageId });
  lines.push(...newsLines(world, (b) => is(b.where), said));
  return { name: place.name, lines: lines.sort(byDay) };
}

// ---- revenge as a plot -----------------------------------------------------------------------------------

/** Sets someone who has heard on the way: a plot of their own, which moves as the world's time does. */
export function revengePlot(world: WorldDb, deathId: number, personId: number): number {
  const at = storyFor(world, null);
  const d = at === null ? undefined : deathViews(world, at).find((x) => x.id === deathId);
  const a = d?.avengers.find((x) => x.personId === personId);
  if (!d || !a) throw new UserError("That is not on record any more.", 404);
  if (!a.heard) throw new UserError(`${a.name} has not heard of it yet.`, 409);
  const clock = world.currentScene(at!)?.storyTime ?? "";
  const starts = isStoryDate(clock) ? clock : d.when;
  if (!addHours(starts, 0)) throw new UserError("This story keeps its time in words, and a plot needs a date to start from.", 409);
  const doer = a.knowsWho && d.by ? d.by.name : "";
  return addPlot(world, {
    title: `${a.name} and the death of ${d.who.name}`,
    who: a.name,
    wants: doer ? `To make ${doer} answer for the death of ${d.who.name}` : `To find out who killed ${d.who.name}, and make them answer for it`,
    where: d.place || "Where it happened",
    starts,
    steps: [
      { what: `${a.name} asks around about how ${d.who.name} died.`, who: a.name, where: d.place, afterDays: 1, size: "small", seen: "open", wide: false },
      { what: doer ? `${a.name} has set out to find ${doer}.` : `${a.name} has a name for whoever killed ${d.who.name}.`, who: a.name, where: d.place, afterDays: 2, size: "small", seen: "open", wide: false },
    ],
  });
}

// ---- by hand -----------------------------------------------------------------------------------------------

/**
 * A link the player makes. Each end is one of the world's people, places or
 * factions by its number, or a faction or a thing by its name, which is made
 * when there is none.
 */
export function linkByHand(world: WorldDb, raw: Record<string, unknown>): void {
  const type = BOND_TYPES.find((t) => t === raw.type);
  const kind = typeof raw.kind === "string" ? raw.kind : "";
  if (!type || !kindInfo(type, kind)) throw new UserError("Pick what they are to each other.");
  const [a, z] = BOND_ENDS[type];
  const words = typeof raw.words === "string" ? raw.words : "";
  const number = (v: unknown, kindOf: string): number | null => {
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) return null;
    const list = kindOf === "person" ? world.listPeople() : kindOf === "place" ? world.allPlaces() : kindOf === "faction" ? listFactions(world) : [];
    return list.some((x) => x.id === n) ? n : null;
  };
  world.db.transaction(() => {
    const from = number(raw.from, a) ?? (a === "faction" && typeof raw.fromName === "string" && raw.fromName.trim() ? factionNamed(world, raw.fromName) : null);
    if (from === null) throw new UserError("Pick who the link starts from.");
    if (type === "HOLDS") {
      const name = tidy(raw.toName, 120);
      if (!name) throw new UserError("Say what it is.");
      if (packs(world).has(from)) throw new UserError("What this person carries is kept by the rule book. Change it on their sheet.", 409);
      if (!giveItem(world, from, { name, how: kind }, { origin: "hand", words })) throw new UserError("They have that already.", 409);
      return;
    }
    const to = number(raw.to, z) ?? (z === "faction" && typeof raw.toName === "string" && raw.toName.trim() ? factionNamed(world, raw.toName) : null);
    if (to === null) throw new UserError("Pick who or what it leads to.");
    if (a === z && from === to) throw new UserError("A link needs two different ends.");
    if (!addBond(world, { type, kind, from, to, words, origin: "hand" })) throw new UserError("That link is there already.", 409);
  });
}

/** Everyone who has something of a sort, the rule book's packs brought in step first. */
export function whoHasNow(world: WorldDb, asked: string): Bond[] {
  syncPacks(world);
  return whoHas(world, asked.slice(0, 200));
}
