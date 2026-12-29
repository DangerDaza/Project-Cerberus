// The links of a world: reading them, adding, ending and mending them.
//
// A link counts by the same rule as a note. One read from a reply counts while
// that reply stands, and so does its ending, so Undo and "Another version"
// give back exactly what was there. Nothing sealed is ever in here: links are
// read only from what is written on a world's open pages and from replies the
// player has seen, never from a story the app plays by itself.

import { BOND_ENDS, BOND_TYPES, LINK_LIMITS, isMutual, kindInfo, type Bond, type BondType, type End, type EndKind } from "../../shared/links.ts";
import { flatten } from "../../shared/quote.ts";
import { isLater } from "../../shared/time.ts";
import type { Label } from "../db/graphschema.ts";
import { runCounts } from "../db/live.ts";
import { now } from "../db/sqlite.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { heldBack, linked } from "../rules/happenings.ts";
import { words } from "../memory/words.ts";

const LABEL: Record<EndKind, Label> = { person: "Person", faction: "Faction", place: "Place", item: "Item" };

interface BondRow {
  from_id: number;
  to_id: number;
  ord: number;
  kind: string;
  words: string;
  since: string;
  until: string;
  quote: string;
  origin: Bond["origin"];
  story_id: number | null;
  run_id: number | null;
  ended: number;
  ended_run: number | null;
  removed: number;
}

/** A link as the code reads it: with what the screens are not told. */
export interface Held extends Bond {
  runId: number | null;
  /** Taken away by hand. Never shown, and never read in again from a card. */
  removed: boolean;
}

export const tidy = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
export const sameName = (a: string, b: string): boolean => flatten(a) === flatten(b);

/** The factions of a world. One that a reply showed first counts while that reply stands. */
export function listFactions(world: WorldDb): { id: number; name: string; about: string }[] {
  return world.db
    .things<{ id: number; name: string; about: string; run_id: number | null; removed: number }>("Faction")
    .filter((f) => f.removed === 0 && runCounts(world.db, f.run_id))
    .map((f) => ({ id: f.id, name: f.name, about: f.about }));
}

/** Every link there is, the removed ones too when asked for. */
export function allBonds(world: WorldDb, opts: { removed?: boolean } = {}): Held[] {
  const names: Record<EndKind, Map<number, string>> = {
    person: new Map(world.listPeople().map((p) => [p.id, p.name])),
    place: new Map(world.listPlaces().map((p) => [p.id, p.name])),
    faction: new Map(listFactions(world).map((f) => [f.id, f.name])),
    item: new Map(world.db.things<{ id: number; name: string }>("Item").map((i) => [i.id, i.name])),
  };
  const stories = new Map(world.listStories().map((s) => [s.id, s.title]));
  const out: Held[] = [];
  for (const type of BOND_TYPES) {
    const [a, b] = BOND_ENDS[type];
    const rows = world.db.all<BondRow>(
      `MATCH (a:${LABEL[a]})-[r:${type}]->(b:${LABEL[b]}) RETURN a.id AS from_id, b.id AS to_id, r.ord AS ord, r.kind AS kind, r.words AS words, r.since AS since, r.until AS until, r.quote AS quote, r.origin AS origin, r.story_id AS story_id, r.run_id AS run_id, r.ended AS ended, r.ended_run AS ended_run, r.removed AS removed ORDER BY ord`,
    );
    for (const r of rows) {
      const from = names[a].get(r.from_id);
      const to = names[b].get(r.to_id);
      // Someone deleted, or a faction whose reply was undone, takes their links along and brings them back.
      if (from === undefined || to === undefined) continue;
      if (r.removed === 1 && !opts.removed) continue;
      if (!runCounts(world.db, r.run_id)) continue;
      const ended = r.ended === 1 && runCounts(world.db, r.ended_run);
      out.push({
        key: `${type}-${r.ord}`,
        type,
        kind: r.kind,
        words: r.words,
        from: { kind: a, id: r.from_id, name: from },
        to: { kind: b, id: r.to_id, name: to },
        since: r.since,
        ended,
        until: ended ? r.until : "",
        quote: r.quote,
        origin: r.origin,
        storyId: r.story_id,
        storyTitle: r.story_id === null ? "" : (stories.get(r.story_id) ?? ""),
        runId: r.run_id,
        removed: r.removed === 1,
      });
    }
  }
  return out;
}

/** Without what only the code may know. */
export function shownBond({ runId: _run, removed: _removed, ...bond }: Held): Bond {
  return bond;
}

/**
 * The links as they stand in one story at its present hour. What another
 * story showed counts once this one's clock has come to it, unless the
 * stories are cut apart, or it waits with a big change nobody let through.
 */
export function bondsIn(world: WorldDb, storyId: number): Held[] {
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const together = linked(world);
  const waiting = together ? heldBack(world, storyId).runs : new Set<number>();
  return allBonds(world).filter((b) => {
    const elsewhere = b.storyId !== null && b.storyId !== storyId;
    if (elsewhere && (!together || isLater(b.since, clock) || (b.runId !== null && waiting.has(b.runId)))) return false;
    return !b.ended || (elsewhere && isLater(b.until, clock));
  });
}

/** Whether two links say the same thing. */
const same = (b: Bond, type: BondType, kind: string, from: number, to: number): boolean =>
  b.type === type && b.kind === kind && ((b.from.id === from && b.to.id === to) || (isMutual(type, kind) && b.from.id === to && b.to.id === from));

export interface NewBond {
  type: BondType;
  kind: string;
  from: number;
  to: number;
  words?: string;
  since?: string;
  quote?: string;
  origin: Bond["origin"];
  storyId?: number | null;
  runId?: number | null;
  messageId?: number | null;
}

/**
 * Adds a link and gives back its key, or null when it is there already.
 * One the player took away is not read in again from the pages it was read
 * from before. A story that shows it anew brings it back.
 */
export function addBond(world: WorldDb, b: NewBond): string | null {
  if (!kindInfo(b.type, b.kind)) throw new UserError("That is not a kind of link.");
  const [a, z] = BOND_ENDS[b.type];
  if (a === z && b.from === b.to) return null;
  const there = allBonds(world, { removed: true }).filter((x) => same(x, b.type, b.kind, b.from, b.to));
  if (there.some((x) => !x.removed && !x.ended)) return null;
  if (b.origin === "card" && there.length > 0) return null;
  const ord = world.db.nextOrd(b.type);
  const made = world.db.linkAgain(b.type, b.from, b.to, {
    ord,
    kind: b.kind,
    words: tidy(b.words, LINK_LIMITS.words),
    since: b.since ?? "",
    until: "",
    quote: tidy(b.quote, LINK_LIMITS.quote),
    origin: b.origin,
    story_id: b.storyId ?? null,
    run_id: b.runId ?? null,
    message_id: b.messageId ?? null,
    ended: 0,
    ended_run: null,
    ended_quote: "",
    removed: 0,
    created_at: now(),
  });
  if (!made) throw new UserError("One of the two is no longer in this world.", 404);
  return `${b.type}-${ord}`;
}

function parse(key: string): { type: BondType; ord: number } {
  const [type, ord] = key.split("-");
  const t = BOND_TYPES.find((x) => x === type);
  const n = Number(ord);
  if (!t || !Number.isInteger(n) || n < 1) throw new UserError("That link doesn't exist.", 404);
  return { type: t, ord: n };
}

function change(world: WorldDb, key: string, set: Record<string, string | number | null>): void {
  const { type, ord } = parse(key);
  const [a, b] = BOND_ENDS[type];
  const parts = Object.keys(set).map((k) => (set[k] === null ? `r.${k} = NULL` : `r.${k} = $${k}`));
  const params = Object.fromEntries(Object.entries(set).filter(([, v]) => v !== null)) as Record<string, string | number>;
  const n = world.db.change([type], `MATCH (:${LABEL[a]})-[r:${type}]->(:${LABEL[b]}) WHERE r.ord = $ord SET ${parts.join(", ")} RETURN r.ord AS ord`, { ...params, ord });
  if (n === 0) throw new UserError("That link doesn't exist.", 404);
}

/** Says a link is over, from a reply or by hand. */
export function endBond(world: WorldDb, key: string, how: { until?: string; runId?: number | null; quote?: string } = {}): void {
  change(world, key, { ended: 1, until: how.until ?? "", ended_run: how.runId ?? null, ended_quote: tidy(how.quote, LINK_LIMITS.quote) });
}

/** Mends what a link says. `ended` false makes one that was over hold again. */
export function mendBond(world: WorldDb, key: string, raw: { kind?: unknown; words?: unknown; ended?: unknown }): void {
  const { type } = parse(key);
  const set: Record<string, string | number | null> = {};
  if (raw.kind !== undefined) {
    if (typeof raw.kind !== "string" || !kindInfo(type, raw.kind)) throw new UserError("That is not a kind of link between those two.");
    set.kind = raw.kind;
  }
  if (raw.words !== undefined) set.words = tidy(raw.words, LINK_LIMITS.words);
  if (raw.ended !== undefined) Object.assign(set, raw.ended === true ? { ended: 1, ended_run: null, until: "" } : { ended: 0, ended_run: null, until: "" });
  if (Object.keys(set).length > 0) change(world, key, set);
}

export function removeBond(world: WorldDb, key: string): void {
  change(world, key, { removed: 1 });
}

// ---- factions and things --------------------------------------------------------------

/** The faction of this name, made when there is none. */
export function factionNamed(world: WorldDb, name: string, about = "", runId: number | null = null): number {
  const clean = tidy(name, LINK_LIMITS.name);
  if (!clean) throw new UserError("Give it a name.");
  const bare = (n: string): string => flatten(n).replace(/^the /, "");
  const there = listFactions(world).find((f) => bare(f.name) === bare(clean));
  if (there) return there.id;
  return world.db.create("Faction", { name: clean.slice(0, 1).toUpperCase() + clean.slice(1), about: tidy(about, LINK_LIMITS.about), run_id: runId, removed: 0, created_at: now() });
}

export function changeFaction(world: WorldDb, id: number, raw: { name?: unknown; about?: unknown }): void {
  if (!listFactions(world).some((f) => f.id === id)) throw new UserError("That faction doesn't exist.", 404);
  const name = tidy(raw.name, LINK_LIMITS.name);
  if (!name) throw new UserError("Give it a name.");
  world.db.set("Faction", id, { name, about: tidy(raw.about, LINK_LIMITS.about) });
}

export function removeFaction(world: WorldDb, id: number): void {
  if (!listFactions(world).some((f) => f.id === id)) throw new UserError("That faction doesn't exist.", 404);
  world.db.set("Faction", id, { removed: 1 });
}

/** The sort of thing something is: the last word of its name before any "of" or "with", as "a rusty mace of the guard" is a mace. */
export function sortOf(name: string): string {
  const head = flatten(name)
    .replace(/\([^)]*\)/g, "")
    .split(/,| of | with | from | in | for | that /)[0]!
    .trim();
  return head.split(" ").at(-1) ?? "";
}

/** Gives someone a thing, unless they have it already. */
export function giveItem(world: WorldDb, personId: number, item: { name: string; sort?: string; how: string; id?: number }, from: Omit<NewBond, "type" | "kind" | "from" | "to">): string | null {
  const name = tidy(item.name, LINK_LIMITS.name).replace(/^(?:a|an|the|his|her|their|my|your) /i, "");
  if (!name) return null;
  const held = allBonds(world, { removed: true }).filter((b) => b.type === "HOLDS" && b.from.id === personId && !b.ended && sameName(b.to.name, name));
  const kind = kindInfo("HOLDS", item.how) ? item.how : "carries";
  const has = held.find((b) => !b.removed);
  // Taking what they carry in hand is a change of how, not a second thing.
  if (has && (has.kind === kind || kind === "carries" || kind === "owns")) return null;
  // One the player took away stays away while only the pages say so.
  if (!has && held.length > 0 && from.origin !== "story" && from.origin !== "hand") return null;
  if (has) endBond(world, has.key, { until: from.since, runId: from.runId });
  const id = item.id ?? has?.to.id ?? world.db.create("Item", { name, sort: tidy(item.sort, 60).toLowerCase() || sortOf(name), created_at: now() });
  return addBond(world, { ...from, type: "HOLDS", kind, from: personId, to: id });
}

/** Everyone who has something of a sort or a name, in every story of the world. */
export function whoHas(world: WorldDb, asked: string): Bond[] {
  const wanted = words(asked);
  if (wanted.length === 0) return [];
  const sorts = new Map(world.db.things<{ id: number; sort: string }>("Item").map((i) => [i.id, i.sort]));
  return allBonds(world)
    .filter((b) => b.type === "HOLDS" && !b.ended)
    .filter((b) => {
      const has = new Set(words(`${b.to.name} ${sorts.get(b.to.id) ?? ""}`));
      return wanted.every((w) => has.has(w));
    })
    .map(shownBond);
}

/** The end of a link that a name means, if the world has it. */
export function endNamed(world: WorldDb, name: string): End | null {
  const clean = flatten(name).replace(/^the /, "");
  if (!clean) return null;
  const is = (n: string): boolean => flatten(n).replace(/^the /, "") === clean;
  const people = world.listPeople();
  const person = people.find((p) => is(p.name));
  if (person) return { kind: "person", id: person.id, name: person.name };
  const first = people.filter((p) => flatten(p.name).split(" ")[0] === clean);
  if (first.length === 1) return { kind: "person", id: first[0]!.id, name: first[0]!.name };
  const place = world.listPlaces().find((p) => is(p.name));
  if (place) return { kind: "place", id: place.id, name: place.name };
  const faction = listFactions(world).find((f) => is(f.name));
  return faction ? { kind: "faction", id: faction.id, name: faction.name } : null;
}
