// A day of their own: where the people of a world usually are at an hour, and
// what of that the narrator is told.
//
// The people of a story have a way of standing where they were left until the
// player's character comes back: the smith is at the forge at three in the
// morning, and whoever is asked for is always in. Here each person can be
// given a day, a few lines of where they are and what they are at by the day
// of the week and the hour, and the app works out from the story's clock:
//
//   1. who of those present is where they would be, and who ought to be
//      somewhere else;
//   2. whose day is about to take them away;
//   3. who is not in the scene and would be about the place;
//   4. that a place is empty at this hour, and who is there next;
//   5. where someone who was just spoken of would be.
//
// It is habit and never fact. The narrator is told so in as many words, and
// the app holds its tongue where it can see that the story knows better:
// about someone who has left this scene, who is in the middle of another
// story at about the same hour, whom a note says is dead, or whose day has
// been put on hold by hand. The sums are in shared/days.ts. No AI is asked
// anything, and off means nothing at all is added to a request.
//
// Nothing here is sealed: a day is written on a page anyone who plays can
// read. Nothing sealed is looked at either, so nothing can be told by it.

import { DAY_LIMITS, isAt, lineAt, minutesOf, momentWords, tellsTheHour, turnsAfter, whereWords, type DayLine, type DayLineInput, type DaysView, type HourPerson, type HourView } from "../../shared/days.ts";
import { isOnlyEnemy } from "../../shared/enemies.ts";
import { flatten } from "../../shared/quote.ts";
import { addHours, isLater } from "../../shared/time.ts";
import type { Fact, Place } from "../../shared/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { UserError } from "../errors.ts";
import { factsReaching, HAPPENING, heldBack, linked, listHappenings, momentOf, reachOf, type HappeningBody } from "./happenings.ts";

export const getDays = (app: AppDb): boolean => app.getSetting<boolean>("days.on", false) === true;
export const setDays = (app: AppDb, on: boolean): void => app.setSetting("days.on", on);

const LINE = "day";
const HOLD = "day_hold";
const GIVEN = "day_given";

interface LineBody {
  days: number[];
  from: string;
  to: string;
  /** The listed place it is at, so that a place that is renamed keeps its people. Null for somewhere that is on no list. */
  placeId: number | null;
  place: string;
  doing: string;
}

/** What the narrator was handed about one line, so that it is not told the same thing all scene long. */
type Said = "theirs" | "elsewhere" | "soon" | "absent" | "empty";
interface GivenBody {
  what: Said;
  sceneId: number;
}

/** In how many replies of one scene the same thing is said. */
const TIMES: Record<Said, number> = { theirs: 3, elsewhere: 3, soon: 2, absent: 3, empty: 3 };
/** How long before someone's day moves them on the narrator is told of it, in minutes. */
export const SOON = 45;
/** How many people the narrator is told of for one reply: present, about the place, and spoken of. Someone all has been said of makes room for the next. */
const MOST = { present: 4, absent: 3, named: 3 };
/** How close, in hours, another story's clock has to be for someone in it to count as taken up there. */
const ELSEWHERE_HOURS = 3;

export const DAY_RULES = `What the people below would usually be at, at this hour, if nothing had happened. It is habit, not fact. Whatever the story has shown wins over every line of it: someone the story has shown to be elsewhere, hurt, dead, or with a reason to break their habit does as the story has it.

Use it as the life that was going on before the player's character walked in, and that goes on without them:
- Someone whose day has them here is at their work or their rest when the scene finds them, with it still in their hands, and goes back to it.
- Someone whose day has them somewhere else knows it. Something is waiting for them there, or going undone. They stay for a reason, or they mind the time and go.
- Someone who is not in the scene and whose day has them here may be close by, or may come in, busy with their own affairs. Bring them in only when it serves the moment.
- A place where nobody's day has them at this hour is shut, dark or empty, as such a place would be, unless the story has shown otherwise.
- When someone is asked for, whoever knows their habits can say where they usually are at this hour. Usually, not surely.

Nobody recites their day, and no line below is ever quoted. Most replies need one touch of this, or none.`;

// ---- the lines -------------------------------------------------------------------------

function clean(text: unknown, max: number): string {
  return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max).trim() : "";
}

const two = (n: number): string => n.toString().padStart(2, "0");

/** One line of a day, put in shape. Throws in plain words if it cannot be used. */
export function checkLine(raw: unknown): DayLineInput {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const days = [...new Set(Array.isArray(r.days) ? r.days : [])].filter((d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => a - b);
  if (days.length === 0) throw new UserError("Pick at least one day of the week for every line.");
  const [from, to] = [minutesOf(typeof r.from === "string" ? r.from : ""), minutesOf(typeof r.to === "string" ? r.to : "")];
  if (from === null || to === null) throw new UserError("Give every line the hour it begins and the hour it ends.");
  const place = clean(r.place, DAY_LIMITS.place);
  if (!place) throw new UserError("Say where they are for every line.");
  const time = (m: number): string => `${two(Math.floor(m / 60))}:${two(m % 60)}`;
  return { ...(typeof r.id === "number" ? { id: r.id } : {}), days, from: time(from), to: time(to), place, doing: clean(r.doing, DAY_LIMITS.doing).replace(/\.$/, "") };
}

/** Everyone's lines, by person, in the order of the day. */
export function dayLines(world: WorldDb): Map<number, DayLine[]> {
  const places = new Map(world.listPlaces().map((p) => [p.id, p.name]));
  const out = new Map<number, DayLine[]>();
  for (const e of world.rules.open.list<LineBody>(LINE)) {
    if (e.personId === null) continue;
    const b = e.body;
    const line: DayLine = { id: e.id, days: b.days, from: b.from, to: b.to, place: (b.placeId === null ? undefined : places.get(b.placeId)) ?? b.place, doing: b.doing };
    out.set(e.personId, [...(out.get(e.personId) ?? []), line]);
  }
  for (const lines of out.values()) lines.sort((a, b) => a.from.localeCompare(b.from) || b.days.length - a.days.length || a.id - b.id);
  return out;
}

/** Whoever is not keeping to their day for now. */
function onHold(world: WorldDb): Set<number> {
  return new Set(world.rules.open.list(HOLD).map((e) => e.personId ?? 0));
}

/** Set one person's whole day. A line that was there keeps its number; one that is not in the list any more is taken away. */
export function setDay(world: WorldDb, personId: number, input: { lines?: unknown; paused?: unknown }): void {
  if (!world.listPeople().some((p) => p.id === personId)) throw new UserError("That person is not in this world any more.", 404);
  const ledger = world.rules.open;
  world.db.transaction(() => {
    if (input.lines !== undefined) {
      if (!Array.isArray(input.lines)) throw new UserError("That is not a list of lines.");
      if (input.lines.length > DAY_LIMITS.lines) throw new UserError(`A person's day has at most ${DAY_LIMITS.lines} lines.`);
      const lines = input.lines.map(checkLine);
      const places = world.listPlaces();
      const had = new Set(ledger.list(LINE, { personId }).map((e) => e.id));
      const kept = new Set<number>();
      for (const { id, ...line } of lines) {
        const listed = places.find((p) => flatten(p.name) === flatten(line.place));
        const body: LineBody = { ...line, placeId: listed?.id ?? null, place: listed?.name ?? line.place };
        if (id !== undefined && had.has(id) && !kept.has(id)) {
          ledger.setBody(id, body);
          kept.add(id);
        } else kept.add(ledger.add({ kind: LINE, personId, body }));
      }
      for (const id of had) if (!kept.has(id)) ledger.remove(id);
    }
    if (typeof input.paused === "boolean") {
      const holds = ledger.list(HOLD, { personId });
      if (input.paused && holds.length === 0) ledger.add({ kind: HOLD, personId, body: {} });
      if (!input.paused) for (const h of holds) ledger.remove(h.id);
    }
  });
}

// ---- the dead ----------------------------------------------------------------------------

const TITLES = new Set(["the", "old", "young", "little", "big", "mr", "mrs", "ms", "miss", "dr", "sir", "lady", "lord", "aunt", "uncle", "captain", "father", "mother", "sister", "brother"]);

/** A name as a text may have it: whole, or the word of it they go by. As a piece of a pattern. */
function namePattern(name: string): string {
  const full = name.trim();
  const goesBy = full.split(/\s+/).find((w) => w.length > 2 && !TITLES.has(w.toLowerCase().replace(/\.$/, "")));
  const safe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...new Set([full, goesBy ?? ""])].filter(Boolean).map(safe).join("|");
}

function names(text: string, name: string): boolean {
  return name.trim() !== "" && new RegExp(`(?<![\\p{L}\\p{N}])(?:${namePattern(name)})(?![\\p{L}\\p{N}])`, "u").test(text);
}

/**
 * Whether a line of the world's record says outright that someone is dead:
 * their name and straight after it "died", "is dead", "was killed". Said, feared
 * or asked by somebody does not count, nor does anything they did, nor being dead tired.
 */
export function saysDead(text: string, name: string): boolean {
  if (!name.trim()) return false;
  const found = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${namePattern(name)})(?:\\s+(?:has |had )?died\\b|\\s+(?:is|was|lies|lay) (?:now |already )?dead(?=[.,;:!?]|$|\\s+(?:at|in|of|from|by|and|since|for|near|after|under|beside)\\b)|\\s+(?:was|has been|had been|is) (?:\\p{L}+ly )?(?:killed|murdered|hanged|executed|beheaded|poisoned to death|shot dead)\\b)`,
    "u",
  ).exec(text);
  return found !== null && !/\b(?:believes?|thinks?|says?|said|claims?|claimed|fears?|hopes?|wishes|whether|if|that|until|unless|before|pretends?|told|heard)\s+$/i.test(text.slice(0, found.index));
}

interface Death {
  /** The line of the record that says so. */
  note: string;
  /** Whether the player's character could know of it by now. Always so outside a story. */
  heard: boolean;
}

/**
 * Everyone the world's own record says is dead by a story time, with the line that says so. An empty time counts everything.
 * In a story, a death another story has shown counts once it is let through there, and never before: until then they live.
 */
function theDead(world: WorldDb, facts: readonly Fact[], clock: string, storyId: number | null): Map<number, Death> {
  const open = new Set(world.listStories().map((s) => s.id));
  if (storyId !== null) open.add(storyId);
  const mine = (id: number | null): boolean => id === null || (storyId !== null && !linked(world) ? id === storyId : open.has(id));
  const held = storyId !== null && linked(world) ? heldBack(world, storyId) : null;
  const player = storyId === null ? undefined : world.getStory(storyId)?.player_id;
  /** The player read it in this story, or in another they played as the same person. */
  const read = (id: number | null): boolean => id === null || id === storyId || world.getStory(id)?.player_id === player;
  /** Word of it has come to them, the way any news does. */
  const reached = (id: number): boolean => {
    const places = world.listPlaces();
    const moment = storyId === null ? null : momentOf(world, storyId, facts, places);
    const h = world.rules.open.get<HappeningBody>(id, HAPPENING);
    // Someone who was there needs no word of it.
    return moment !== null && h !== undefined && ((player !== undefined && h.body.witnessIds.includes(player)) || reachOf(h, moment, places).reaches);
  };
  const lines = [
    ...listHappenings(world, world.rules.open)
      .filter((h) => (h.state === "true" || (storyId !== null && h.storyId === storyId)) && mine(h.storyId) && !held?.lines.has(h.id) && !(clock && isLater(h.when, clock)))
      .map((h) => ({ text: h.what, heard: () => h.from === "hand" || (h.storyId !== null && read(h.storyId)) || reached(h.id) })),
    ...(storyId === null ? facts : factsReaching(world, storyId, facts)).filter((f) => f.live && !f.removed && f.ended === null && f.saidById === null && mine(f.source?.storyId ?? null) && !(clock && isLater(f.since, clock))).map((f) => ({ text: f.text, heard: () => read(f.source?.storyId ?? null) || (player !== undefined && f.knowerIds.includes(player)) })),
  ].filter((l) => /\b(?:died|dead|killed|murdered|hanged|executed|beheaded|poisoned)\b/.test(l.text));
  const out = new Map<number, Death>();
  if (lines.length === 0) return out;
  for (const p of world.listPeople()) {
    const says = lines.filter((l) => saysDead(l.text, p.name));
    if (says.length === 0) continue;
    const heard = storyId === null ? says[0] : says.find((l) => l.heard());
    out.set(p.id, { note: (heard ?? says[0]!).text, heard: heard !== undefined });
  }
  return out;
}

// ---- the page of a world -----------------------------------------------------------------

export function daysView(world: WorldDb, on: boolean): DaysView {
  const lines = dayLines(world);
  const held = onHold(world);
  const dead = theDead(world, world.memory.listFacts(), "", null);
  return {
    on,
    // An enemy out of a fight has no day to write. One who was given one all the same keeps it.
    people: world.listPeople().filter((p) => !isOnlyEnemy(p) || lines.has(p.id)).map((p) => ({ id: p.id, name: p.name, summary: p.summary, paused: held.has(p.id), gone: dead.get(p.id)?.note ?? "", lines: lines.get(p.id) ?? [] })),
  };
}

// ---- one hour of one story ----------------------------------------------------------------

/** Everyone who is in the middle of another story of this world at about this hour, with its title. */
function takenUp(world: WorldDb, storyId: number, clock: string): Map<number, string> {
  const out = new Map<number, string>();
  if (!linked(world)) return out;
  for (const story of world.listStories()) {
    if (story.id === storyId) continue;
    const scene = world.currentScene(story.id);
    if (!scene || scene.status !== "open" || !tellsTheHour(scene.storyTime)) continue;
    if (isLater(scene.storyTime, addHours(clock, ELSEWHERE_HOURS)) || isLater(clock, addHours(scene.storyTime, ELSEWHERE_HOURS))) continue;
    for (const c of world.listCast(scene.id)) if (c.present && !out.has(c.personId)) out.set(c.personId, story.title);
  }
  return out;
}

/**
 * Who would be where at the hour a story's scene has come to. Reads the open door only.
 * The page and the narrator differ in one thing: of someone whose death the player's character has had no word of yet, the
 * narrator is told nothing, while the page still has them at their day, since that is all anyone in the scene would know.
 */
export function hourView(world: WorldDb, storyId: number, on: boolean, opts: { facts?: readonly Fact[]; forNarrator?: boolean } = {}): HourView {
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  const clock = scene?.storyTime ?? "";
  const place = scene?.place ?? "";
  const view: HourView = { on, clock, tells: tellsTheHour(clock), place, people: [], empty: null, without: [], paused: [], gone: [] };
  if (!story || !scene) return view;
  const lines = dayLines(world);
  const held = onHold(world);
  const dead = theDead(world, opts.facts ?? world.memory.listFacts(), clock, storyId);
  const cast = new Map(world.listCast(scene.id).map((c) => [c.personId, c.present]));
  const places = world.listPlaces();
  const busy = view.tells ? takenUp(world, storyId, clock) : new Map<number, string>();
  /** Everyone who is ever here by their day, with when that next is. */
  const comes: { name: string; at: string; in: number; line: DayLine }[] = [];
  for (const p of world.listPeople()) {
    if (p.id === story.player_id) continue;
    const mine = lines.get(p.id) ?? [];
    if (mine.length === 0) view.without.push(p.name);
    else if (dead.get(p.id)?.heard || (opts.forNarrator && dead.has(p.id))) view.gone.push({ name: p.name, note: dead.get(p.id)!.note });
    else if (held.has(p.id)) view.paused.push(p.name);
    else if (view.tells) {
      const line = lineAt(mine, clock);
      const turns = turnsAfter(mine, clock);
      const next = turns[0];
      const person: HourPerson = {
        id: p.id,
        name: p.name,
        present: cast.get(p.id) === true,
        left: cast.get(p.id) === false,
        here: line !== null && isAt(places, place, line.place),
        line,
        next: next ? { at: next.at, line: next.line } : null,
        busyIn: busy.get(p.id) ?? "",
      };
      view.people.push(person);
      const back = turns.find((t) => t.line !== null && isAt(places, place, t.line.place));
      if (back?.line) comes.push({ name: p.name, at: back.at, in: back.in, line: back.line });
    }
  }
  // A place is only called empty when it is somewhere people are by day, and none of them is, by habit or in the scene.
  const anyone = view.people.some((p) => p.here || (p.present && mineIsHere(lines.get(p.id) ?? [], places, place)));
  const first = [...comes].sort((a, b) => a.in - b.in)[0];
  if (!anyone && first) view.empty = { name: first.name, at: first.at, line: first.line };
  return view;
}

/** Whether someone's day ever has them at a place. */
function mineIsHere(lines: readonly DayLine[], places: readonly Place[], place: string): boolean {
  return lines.some((l) => isAt(places, place, l.place));
}

// ---- what the narrator is told ----------------------------------------------------------------

export interface HourFor {
  text: string;
  offered: { lineId: number; personId: number | null; what: Said }[];
}

const until = (p: HourPerson, clock: string): string => (p.next ? `, until ${momentWords(p.next.at, clock)}` : "");
const doing = (line: DayLine): string => (line.doing ? `: ${line.doing}` : "");

/** What the narrator is told for one reply about the hour. Empty when there is nothing to say. */
export function hourFor(world: WorldDb, storyId: number, turnId: number | null, opts: { facts: readonly Fact[]; recentText: string }): HourFor {
  const none: HourFor = { text: "", offered: [] };
  const scene = world.currentScene(storyId);
  const view = hourView(world, storyId, true, { facts: opts.facts, forNarrator: true });
  if (!scene || !view.tells || view.people.length === 0) return none;

  // How often each thing has been said in this scene, this very reply left out.
  const said = new Map<string, number>();
  for (const g of world.rules.open.listOfStory<GivenBody>([GIVEN], storyId)) {
    if (g.body.sceneId !== scene.id || (turnId !== null && g.turnId === turnId)) continue;
    const key = `${g.body.what}:${g.refId}`;
    said.set(key, (said.get(key) ?? 0) + 1);
  }
  const offered: HourFor["offered"] = [];
  const say = (what: Said, line: DayLine, personId: number | null): boolean => {
    if ((said.get(`${what}:${line.id}`) ?? 0) >= TIMES[what]) return false;
    offered.push({ lineId: line.id, personId, what });
    return true;
  };

  const clock = view.clock;
  const spoken = (p: HourPerson): boolean => names(opts.recentText, p.name);
  const order = [...view.people].sort((a, b) => Number(spoken(b)) - Number(spoken(a)));
  const lines: string[] = [];

  let told = 0;
  for (const p of order.filter((x) => x.present)) {
    if (told === MOST.present) break;
    const before = lines.length;
    if (p.line && p.here) {
      if (say("theirs", p.line, p.id)) lines.push(`- ${p.name} is where their day has them${doing(p.line)}${until(p, clock)}.`);
    } else if (p.line && say("elsewhere", p.line, p.id)) {
      lines.push(`- ${p.name} is here, and their day has them somewhere else: ${whereWords(p.line)}${until(p, clock)}.`);
    }
    const next = p.next?.line;
    // Told apart from the line above: that one says how long they are, this one where they are off to.
    if (next && !isLater(p.next!.at, addHours(clock, SOON / 60)) && !isAt(world.listPlaces(), view.place, next.place) && say("soon", next, p.id)) {
      lines.push(`- From ${momentWords(p.next!.at, clock)}, which is soon, their day has ${p.name} somewhere else: ${whereWords(next)}.`);
    }
    if (lines.length > before) told++;
  }

  const free = order.filter((p) => !p.present && !p.left && !p.busyIn && p.line);
  let named = 0;
  for (const p of free.filter((x) => x.here)) {
    if (named === MOST.absent) break;
    if (!say("absent", p.line!, p.id)) continue;
    named++;
    lines.push(`- ${p.name} is not in the scene, and their day has them here${doing(p.line!)}${until(p, clock)}.`);
  }
  if (view.empty && say("empty", view.empty.line, null)) {
    lines.push(`- Nobody's day has them here at this hour. The next is ${view.empty.name}, from ${momentWords(view.empty.at, clock)}${doing(view.empty.line)}.`);
  }
  // Said every time: they were just asked for.
  for (const p of free.filter((x) => !x.here && spoken(x)).slice(0, MOST.named)) {
    lines.push(`- ${p.name}, who has just been spoken of, is not here. Their day has them elsewhere: ${whereWords(p.line!)}${until(p, clock)}.`);
  }
  if (lines.length === 0) return none;
  return { text: `<hour>\n${edited("days", DAY_RULES)}\n\nAt this hour:\n${lines.join("\n")}\n</hour>`, offered };
}

/** Write down what the narrator was handed with the reply of this turn. Once per turn, line and kind. */
export function recordHourGiven(world: WorldDb, storyId: number, turnId: number, offered: HourFor["offered"]): void {
  const scene = world.currentScene(storyId);
  if (offered.length === 0 || !scene) return;
  const ledger = world.rules.open;
  const have = new Set(ledger.list<GivenBody>(GIVEN, { storyId, turnId }).map((g) => `${g.body.what}:${g.refId}`));
  for (const o of offered) {
    if (have.has(`${o.what}:${o.lineId}`)) continue;
    ledger.add({ kind: GIVEN, personId: o.personId, storyId, turnId, refId: o.lineId, body: { what: o.what, sceneId: scene.id } satisfies GivenBody });
  }
}
