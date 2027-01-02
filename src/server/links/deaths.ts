// Deaths, and who would want an answer for one.
//
// Who would want it is read off the links around the one who died: family,
// whoever loved or looked after them, their friends, their own people. Whether
// they can want it yet is another matter: they must have heard. Word starts
// from those who were there and from talk that goes round, and passes along
// the links from one person to the next, a day or so at a time. Whoever did
// it tells nobody, and neither does the player's character unless the story
// shows them doing it.
//
// It is worked out every time it is asked for, from what stands. Nothing about
// it is kept, so Undo needs no help here.

import { CLOSE_TIES, kindInfo, type Avenger, type DeathView, type End } from "../../shared/links.ts";
import { flatten } from "../../shared/quote.ts";
import { addHours, formatStoryTime, hasCome, isStoryDate } from "../../shared/time.ts";
import type { Fact } from "../../shared/types.ts";
import { runCounts } from "../db/live.ts";
import { now } from "../db/sqlite.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { saysDead } from "../rules/days.ts";
import { HAPPENING, factsReaching, findPlace, heldBack, linked, sameSpot, type HappeningBody } from "../rules/happenings.ts";
import { isLater } from "../../shared/time.ts";
import { bondsIn, tidy, type Held } from "./bonds.ts";

/** How long word takes from one person to the next: between people who are close, and between any two who know each other. */
const CLOSE_HOURS = 24;
const FAR_HOURS = 72;
/** How long open talk takes where it happened, and to the wide world. */
const TALK_NEAR_HOURS = 6;
const TALK_WIDE_HOURS = 168;

export interface Death {
  id: number;
  personId: number;
  byId: number | null;
  how: string;
  day: string;
  place: string;
  quote: string;
  storyId: number | null;
  sceneId: number | null;
  runId: number | null;
  messageId: number | null;
}

export function listDeaths(world: WorldDb): Death[] {
  const died = new Map(world.db.all<{ d: number; p: number }>("MATCH (p:Person)-[:DIED]->(d:Death) RETURN d.id AS d, p.id AS p").map((r) => [r.d, r.p]));
  const killed = new Map(world.db.all<{ d: number; p: number }>("MATCH (p:Person)-[:KILLED]->(d:Death) RETURN d.id AS d, p.id AS p").map((r) => [r.d, r.p]));
  const people = new Set(world.listPeople().map((p) => p.id));
  return world.db
    .things<{ id: number; how: string; day: string; place: string; quote: string; story_id: number | null; scene_id: number | null; run_id: number | null; message_id: number | null; removed: number }>("Death")
    .filter((d) => d.removed === 0 && runCounts(world.db, d.run_id) && people.has(died.get(d.id) ?? 0))
    .map((d) => {
      const by = killed.get(d.id);
      return {
        id: d.id,
        personId: died.get(d.id)!,
        byId: by !== undefined && people.has(by) ? by : null,
        how: d.how,
        day: d.day,
        place: d.place,
        quote: d.quote,
        storyId: d.story_id,
        sceneId: d.scene_id,
        runId: d.run_id,
        messageId: d.message_id,
      };
    });
}

/** Writes a death down once. A second report of the same one only adds who did it, when that was not known. */
export function addDeath(world: WorldDb, d: Omit<Death, "id">): void {
  const there = listDeaths(world).find((x) => x.personId === d.personId);
  if (there && (there.byId !== null || d.byId === null)) return;
  const id = world.db.create("Death", { how: d.how || there?.how || "", day: there?.day ?? d.day, place: there?.place ?? d.place, quote: d.quote, story_id: d.storyId, scene_id: there?.sceneId ?? d.sceneId, run_id: d.runId, message_id: d.messageId, removed: 0, created_at: now() });
  world.db.link("DIED", d.personId, id);
  if (d.byId !== null) world.db.link("KILLED", d.byId, id);
}

export function removeDeath(world: WorldDb, id: number): void {
  const d = listDeaths(world).find((x) => x.id === id);
  if (!d) throw new UserError("That is not on record.", 404);
  // Every report of it goes, or an older one would step forward in its place.
  for (const x of listDeaths(world)) if (x.personId === d.personId) world.db.set("Death", x.id, { removed: 1 });
}

/** One entry for each person who died: the report that knows most. */
export function deathsIn(world: WorldDb, storyId: number): Death[] {
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const together = linked(world);
  const waiting = together ? heldBack(world, storyId).runs : new Set<number>();
  const out = new Map<number, Death>();
  for (const d of listDeaths(world)) {
    if (d.storyId !== null && d.storyId !== storyId && (!together || isLater(d.day, clock) || (d.runId !== null && waiting.has(d.runId)))) continue;
    const had = out.get(d.personId);
    if (!had || (had.byId === null && d.byId !== null)) out.set(d.personId, d);
  }
  return [...out.values()];
}

/** Everyone who was in the scene when it was shown, whoever did it and whoever died left out. */
function witnesses(world: WorldDb, d: Death): number[] {
  if (d.sceneId === null || d.storyId === null) return [];
  const there = world.track
    .cast(d.storyId, d.sceneId, world.rawCast(d.sceneId), d.messageId === null ? undefined : d.messageId + 1)
    .filter((c) => c.present)
    .map((c) => c.personId);
  // Someone who left the scene with the same reply, as the dying do, was there as well.
  return there.filter((id) => id !== d.personId && id !== d.byId);
}

interface Word {
  at: string;
  how: string;
  knowsWho: boolean;
}

/** Who has word of a death, or will have, and from when. */
function wordOf(world: WorldDb, storyId: number, d: Death, bonds: readonly Held[], facts: readonly Fact[]): Map<number, Word> {
  const people = new Map(world.listPeople().map((p) => [p.id, p.name]));
  const who = people.get(d.personId) ?? "";
  const by = d.byId === null ? "" : (people.get(d.byId) ?? "");
  const player = d.storyId === null ? undefined : world.getStory(d.storyId)?.player_id;
  const dead = new Set(deathsIn(world, storyId).map((x) => x.personId));
  const names = (text: string): boolean => by !== "" && flatten(text).includes(flatten(by).split(" ")[0]!);
  const known = new Map<number, Word>();
  const tell = (id: number, w: Word): void => {
    const had = known.get(id);
    if (!had || (isStoryDate(w.at) && isLater(had.at, w.at)) || (!had.knowsWho && w.knowsWho && !isLater(w.at, had.at))) known.set(id, w);
  };
  for (const id of witnesses(world, d)) tell(id, { at: d.day, how: "was there", knowsWho: by !== "" });
  for (const f of facts) {
    if (!f.live || f.removed || f.saidById !== null || !saysDead(f.text, who)) continue;
    for (const id of f.knowerIds) if (id !== d.personId) tell(id, { at: f.since || d.day, how: "knows of it", knowsWho: names(f.text) });
  }

  // Talk that goes round by itself, when the world's own list has it as something that was seen openly.
  const places = world.listPlaces();
  const talk = world.rules.open
    .list<HappeningBody>(HAPPENING)
    .find((h) => h.storyId === d.storyId && h.body.state === "true" && h.body.seen !== "witnessed" && h.body.whoIds.includes(d.personId) && /\b(?:died|dead|killed|murdered|slain)\b/i.test(h.body.what));
  const areaOf = (name: string): string => findPlace(places, name)?.part ?? "";
  const homes = new Map(bonds.filter((b) => b.type === "HOME").map((b) => [b.from.id, b.to]));
  if (talk) {
    for (const id of people.keys()) {
      if (id === d.personId || known.has(id)) continue;
      const home = homes.get(id);
      const near = home !== undefined && (sameSpot(places, home.name, d.place) || (areaOf(d.place) !== "" && areaOf(home.name) === areaOf(d.place)));
      const hours = near ? TALK_NEAR_HOURS : talk.body.wide ? TALK_WIDE_HOURS : null;
      const at = hours === null ? "" : addHours(d.day, hours);
      if (at) tell(id, { at, how: "heard the talk", knowsWho: names(talk.body.what) });
    }
  }

  // From there along the links. Enemies tell each other nothing.
  const next = new Map<number, { id: number; hours: number }[]>();
  const join = (a: number, b: number, hours: number): void => {
    for (const [x, y] of [[a, b], [b, a]] as const) (next.get(x) ?? next.set(x, []).get(x)!).push({ id: y, hours });
  };
  const members = new Map<number, number[]>();
  for (const b of bonds) {
    if (b.type === "TIE" && b.kind !== "enemy" && b.kind !== "fears" && b.kind !== "distrusts") join(b.from.id, b.to.id, (CLOSE_TIES as readonly string[]).includes(b.kind) ? CLOSE_HOURS : FAR_HOURS);
    if (b.type === "MEMBER" && b.kind !== "against") (members.get(b.to.id) ?? members.set(b.to.id, []).get(b.to.id)!).push(b.from.id);
  }
  for (const ids of members.values()) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) join(ids[i]!, ids[j]!, FAR_HOURS);
  const silent = new Set([d.byId ?? 0, player ?? 0, ...dead]);
  const queue = [...known.keys()];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (silent.has(id)) continue;
    const from = known.get(id)!;
    for (const n of next.get(id) ?? []) {
      const at = addHours(from.at, n.hours);
      if (!at || dead.has(n.id) || n.id === d.byId) continue;
      const had = known.get(n.id);
      if (had && !isLater(had.at, at)) continue;
      known.set(n.id, { at, how: `had it from ${people.get(id) ?? "someone"}`, knowsWho: from.knowsWho });
      queue.push(n.id);
    }
  }
  return known;
}

/** Who would want an answer for a death, the closest first, and whether they have heard in this story yet. */
export function avengersOf(world: WorldDb, storyId: number, d: Death, bonds: readonly Held[], facts: readonly Fact[]): Avenger[] {
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const players = new Set([world.getStory(storyId)?.player_id ?? 0]);
  const dead = new Set(deathsIn(world, storyId).map((x) => x.personId));
  const names = new Map(world.listPeople().map((p) => [p.id, p.name]));
  const who = names.get(d.personId) ?? "";
  const why = new Map<number, { why: string; strength: number }>();
  const wants = (id: number, words: string, strength: number): void => {
    if (id === d.personId || id === d.byId || dead.has(id) || players.has(id)) return;
    const had = why.get(id);
    if (!had || had.strength < strength) why.set(id, { why: words, strength });
  };
  const ties = bonds.filter((b) => b.type === "TIE");
  const against = new Set(ties.filter((b) => (b.kind === "enemy" || b.kind === "rival") && (b.from.id === d.personId || b.to.id === d.personId)).map((b) => (b.from.id === d.personId ? b.to.id : b.from.id)));
  const told = (b: Held): string => (b.words ? ` (${b.words})` : "");
  const family: number[] = [];
  for (const b of ties) {
    const other = b.from.id === d.personId ? b.to : b.to.id === d.personId ? b.from : null;
    if (!other) continue;
    const outward = b.from.id === d.personId;
    if (b.kind === "partner") wants(other.id, `partner of ${who}`, 3);
    else if (b.kind === "family") {
      family.push(other.id);
      wants(other.id, `family of ${who}${told(b)}`, 3);
    } else if (b.kind === "loves" && !outward) wants(other.id, `loved ${who}`, 3);
    else if (b.kind === "protects" && !outward) wants(other.id, `looked after ${who}`, 3);
    else if (b.kind === "friend") wants(other.id, `friend of ${who}`, 2);
    else if (b.kind === "serves") wants(other.id, outward ? `${who} worked for them` : `worked for ${who}`, 1);
  }
  // Family of family, one step on.
  for (const b of ties) {
    if (b.kind !== "family") continue;
    for (const [near, far] of [[b.from, b.to], [b.to, b.from]] as const) if (family.includes(near.id)) wants(far.id, `family of ${near.name}, who was family of ${who}`, 1);
  }
  const theirs = new Map(bonds.filter((b) => b.type === "MEMBER" && b.kind !== "against" && b.from.id === d.personId).map((b) => [b.to.id, b.to.name]));
  for (const b of bonds) if (b.type === "MEMBER" && b.kind !== "against" && theirs.has(b.to.id)) wants(b.from.id, b.kind === "leads" ? `leads ${b.to.name}, and ${who} was one of theirs` : `of ${b.to.name}, as ${who} was`, b.kind === "leads" ? 2 : 1);

  const word = wordOf(world, storyId, d, bonds, facts);
  return [...why]
    .filter(([id]) => !against.has(id))
    .map(([id, w]): Avenger => {
      const has = word.get(id);
      const heard = has !== undefined && (hasCome(has.at, clock) || (!isStoryDate(has.at) && (has.how === "was there" || has.how === "knows of it")));
      const tie = d.byId === null ? undefined : ties.find((b) => (CLOSE_TIES as readonly string[]).includes(b.kind) && ((b.from.id === id && b.to.id === d.byId) || (b.to.id === id && b.from.id === d.byId && b.kind !== "loves" && b.kind !== "protects")));
      return {
        personId: id,
        name: names.get(id) ?? "",
        why: w.why,
        strength: w.strength,
        heard,
        how: heard ? has.how : has ? `has not heard yet; word would reach them around ${formatStoryTime(has.at, { short: true })}` : "has not heard, and nobody they know has it to tell",
        knowsWho: heard && has.knowsWho,
        torn: tie ? `${kindInfo("TIE", tie.kind)?.words ?? ""} ${tie.from.id === id ? tie.to.name : tie.from.name}`.trim() : "",
      };
    })
    .sort((a, b) => b.strength - a.strength || Number(b.heard) - Number(a.heard) || a.name.localeCompare(b.name));
}

export function deathViews(world: WorldDb, storyId: number): DeathView[] {
  const deaths = deathsIn(world, storyId);
  if (deaths.length === 0) return [];
  const bonds = bondsIn(world, storyId);
  const facts = factsReaching(world, storyId, world.memory.listFacts());
  const names = new Map(world.listPeople().map((p) => [p.id, p.name]));
  const end = (id: number): End => ({ kind: "person", id, name: names.get(id) ?? "" });
  const stories = new Map(world.listStories().map((s) => [s.id, s.title]));
  return deaths
    .map((d) => ({
      id: d.id,
      who: end(d.personId),
      by: d.byId === null ? null : end(d.byId),
      how: tidy(d.how, 200),
      when: d.day,
      place: d.place,
      quote: d.quote,
      storyId: d.storyId !== null && stories.has(d.storyId) ? d.storyId : null,
      storyTitle: d.storyId === null ? "" : (stories.get(d.storyId) ?? ""),
      avengers: avengersOf(world, storyId, d, bonds, facts),
    }))
    .reverse();
}
