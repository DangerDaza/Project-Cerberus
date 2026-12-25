// Word of you: what the people the player's character meets could know of
// them, and what they cannot.
//
// The world's dated list (happenings.ts) decides what reaches the player's
// character. This is the same question turned round: would this, which the
// player's character did, have reached the person now in front of them? A
// barman across the river has heard who broke the window, a week later and
// the way talk has it. The one who was there knows. The stranger off the
// train knows nothing, not even the name.
//
// It reads only what is already saved: the dated list, who was in which
// scene, the notes and who knows them, and people's cards. Nothing new is
// written down but how often a line has been handed over. No AI is asked, and
// the same world at the same moment always gives the same answer.
//
// For one line about the player's character and one person:
//
//   known     they were there, or a note says they know it. Memory carries
//             that already, so nothing is said here.
//   here      they are where it happened. The place talks within the hour.
//   near      they are in the same part of the world. A few hours.
//   tie       they know the player's character, or someone it is about.
//             Word takes days.
//   wide      news for the whole world. About a week.
//   never     none of these.
//
// And a line only those who were there know never travels at all.
//
// Someone the player's character has met before gets only what has reached
// them since they last met. What they knew then has had its scene.
//
// Two things keep this honest. The app knows which meetings a story has
// shown, and not which it has left out, so it never says two people are
// strangers: it says no story has shown them meeting, and stays silent where
// a card, a note or the story's own opening suggests they know each other.
// And nothing a sealed story holds is used for it, because the player would
// be treated for something they have never seen.
//
// Off until switched on in Settings. With it off, nothing here is asked.

import { addHours, formatStoryTime, hasCome, isLater, isStoryDate } from "../../shared/time.ts";
import type { SceneEventData } from "../../shared/events.ts";
import type { Fact, Person, Place } from "../../shared/types.ts";
import { WORD_HERE_HOURS, type WordHeard, type WordHow, type WordLine, type WordMet, type WordPerson, type WordView } from "../../shared/wordof.ts";
import { REACH, type HappeningSeen } from "../../shared/world.ts";
import type { AppDb } from "../db/appdb.ts";
import type { Entry } from "../db/rulesdb.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { UserError } from "../errors.ts";
import { flatten, words } from "../memory/words.ts";
import { findPlace, HAPPENING, heldBack, linked, momentOf, reachOf, samePlace, storyArea, type HappeningBody } from "./happenings.ts";

export const getWord = (app: AppDb): boolean => app.getSetting<boolean>("word.on", false) === true;
export const setWord = (app: AppDb, on: boolean): void => app.setSetting("word.on", on);

const GIVEN = "word_given";

/** How many people the narrator is told about for one reply, of those something has reached. */
export const WORD_PEOPLE = 4;
/** How many things each of them has heard, at most, for one reply. */
export const WORD_THINGS = 2;
/** How many people are named, at most, as never met and never told. */
export const WORD_NEW_FACES = 6;
/** How many replies a thing is handed over in for one person before it waits for the talk to come to it. */
export const WORD_OFFERS = 4;

/** The narrator's instructions for the block. They stand in the block itself, so nothing is sent when it is not. */
export const WORD_RULES = `What the people here could know of the player's character from before this scene. The app worked it out from what has happened and how far word of it can have travelled. Besides this they know what they saw themselves, what <memory> says they know, and what the story shows them learning. Nothing else.
What has reached them is talk: what happened, where and when. They were not there. Add no cause, no detail and nothing they could not have been told. They may doubt it.
Show it in how they treat the player's character: what they offer, charge, ask, refuse or keep to themselves. What they make of it comes from who they are and what they want, so two people seldom take it the same way. At most one of them speaks of it in a reply, once, and then it rests.
Someone who knows the name and not the face does not know who is in front of them until they learn the name.
Someone no story has shown meeting the player's character, and whom nothing has reached, does not know their name, their past or anything they have done. Where a card or the story itself says two people know each other, or plainly would, as family and near neighbours do, that wins.`;

/** Who else is on record as knowing the note a line was made from. */
type Knowers = ReadonlyMap<number, readonly number[]>;

function knowersOf(facts: readonly Fact[]): Knowers {
  return new Map(facts.map((f) => [f.id, f.knowerIds]));
}

/** Everyone who knows a line at first hand: those who were there, and those the story has shown being told. */
function firstHand(b: HappeningBody, knowers: Knowers): Set<number> {
  return new Set([...b.witnessIds, ...(b.factId === undefined ? [] : (knowers.get(b.factId) ?? []))]);
}

// ---- who has met whom ----------------------------------------------------------------

interface Meeting {
  storyId: number;
  storyTitle: string;
  sceneSeq: number;
  /** Where that scene's clock stood when it ended. */
  when: string;
}

/**
 * The last scene before this one that had each of these people and the
 * player's character in it, in any story this one is linked with. A scene of
 * another story that is set later than this one has not happened yet.
 */
function lastMeetings(world: WorldDb, now: { storyId: number; playerId: number; sceneSeq: number; clock: string }, personIds: readonly number[]): Map<number, Meeting> {
  const found = new Map<number, Meeting>();
  const stories = linked(world) ? world.listStories() : world.listStories().filter((s) => s.id === now.storyId);
  // This story first, so that where dates are words and cannot be compared, its own last scene stands.
  stories.sort((a, b) => Number(b.id === now.storyId) - Number(a.id === now.storyId));
  for (const s of stories) {
    const own = s.id === now.storyId;
    const ever = new Set([...world.storyCastIds(s.id), s.playerId]);
    if (!ever.has(now.playerId)) continue;
    const looking = new Set(personIds.filter((id) => ever.has(id)));
    for (const scene of world.listScenes(s.id).reverse()) {
      if (looking.size === 0) break;
      if (own ? scene.seq >= now.sceneSeq : isLater(scene.storyTime, now.clock)) continue;
      const there = new Set([...world.listCast(scene.id).map((c) => c.personId), s.playerId]);
      if (!there.has(now.playerId)) continue;
      for (const id of [...looking]) {
        if (!there.has(id)) continue;
        looking.delete(id);
        const before = found.get(id);
        if (!before || isLater(scene.storyTime, before.when)) found.set(id, { storyId: s.id, storyTitle: s.title, sceneSeq: scene.seq, when: scene.storyTime });
      }
    }
  }
  return found;
}

const TITLES = new Set(["the", "old", "young", "little", "big", "mr", "mrs", "ms", "miss", "dr", "sir", "lady", "lord", "aunt", "uncle", "captain", "father", "mother", "sister", "brother"]);

/** Whether a text names someone, by their whole name or by the name they go by. */
function namesThem(text: string, name: string): boolean {
  const full = name.trim();
  if (!full) return false;
  const goesBy = full.split(/\s+/).find((w) => w.length > 2 && !TITLES.has(w.toLowerCase().replace(/\.$/, "")));
  return [full, goesBy ?? ""].filter(Boolean).some((n) => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(text));
}

const cardText = (p: Person): string => [p.summary, p.look, p.want, p.refuses, p.notes, p.privateNotes].join("\n");

/** Whether two cards say, or half say, that these two know each other: a name in either, "you" in theirs, or one family name. */
export function tiedByCard(p: Person, player: Person): boolean {
  if (namesThem(cardText(p), player.name) || namesThem(cardText(player), p.name)) return true;
  // A card written to the player says "your partner", "who egged your house".
  if (/\byou(?:r|rs|rself)?\b/i.test(cardText(p))) return true;
  const family = (x: Person): string => (x.name.trim().split(/\s+/).length > 1 ? flatten(x.name.trim().split(/\s+/).at(-1)!) : "");
  return family(p) !== "" && family(p) === family(player);
}

/** Who was in the story's first scene as it began. Its opening may well say how they know each other, and the app cannot tell. */
function thereAtTheStart(world: WorldDb, storyId: number): Set<number> {
  const first = world.listMessages(storyId).find((m) => m.kind === "scene");
  return new Set(first ? (parseJson<SceneEventData>(first.data)?.presentAtStart ?? []) : []);
}

// ---- what has reached whom -----------------------------------------------------------

/** What has reached one person, and how things stood between them before this scene. */
interface Known {
  person: Person;
  met: WordMet;
  last: Meeting | null;
  heard: { line: Entry<HappeningBody>; how: WordHow; from: string }[];
}

interface Here {
  player: Person;
  clock: string;
  sceneSeq: number;
  /** Every line about the player's character this story can count with, newest first. Nothing sealed. */
  lines: Entry<HappeningBody>[];
  /** Lines of other stories that wait with a big change nobody has let through here. */
  held: ReadonlySet<number>;
  knowers: Knowers;
  known: Known[];
}

const HOURS: Record<WordHow, number> = { here: WORD_HERE_HOURS, near: REACH.nearHours, tie: REACH.tieDays * 24, wide: REACH.wideDays * 24 };

/** How a line would come to a person who is at this place now, if it comes at all. */
function wayTo(b: HappeningBody, at: { place: string; area: string }, places: readonly Place[], tied: boolean): WordHow | null {
  if (b.seen === "witnessed") return null;
  if (samePlace(b.where, at.place)) return "here";
  const place = findPlace(places, b.where);
  if ((place ? flatten(place.area) : b.area) === at.area) return "near";
  if (tied) return "tie";
  return b.wide ? "wide" : null;
}

const newestFirst = (a: Entry<HappeningBody>, b: Entry<HappeningBody>): number => (isLater(a.body.when, b.body.when) ? -1 : isLater(b.body.when, a.body.when) ? 1 : b.id - a.id);

/** Everything both the narrator's block and the page are made from. Null for a story nobody may read yet. */
function lookAround(world: WorldDb, storyId: number, facts: readonly Fact[]): Here | null {
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  const player = story ? world.getPerson(story.player_id) : undefined;
  if (!story || !scene || !player || story.sealed === 1) return null;
  const places = world.listPlaces();
  const apart = !linked(world);
  const sealedStories = world.sealedStoryIds();
  const own = (h: Entry<HappeningBody>): boolean => h.storyId === storyId;
  const all = world.rules.open
    .list<HappeningBody>(HAPPENING)
    .filter((h) => (own(h) || !apart) && !isLater(h.body.when, scene.storyTime))
    .sort(newestFirst);
  const held = new Set(heldBack(world, storyId).lines.keys());
  // A big change of another story that is still a question, or was answered with a no, is not so here.
  for (const h of all) if (!own(h) && h.body.state !== "true") held.add(h.id);
  const lines = all.filter((h) => h.body.whoIds.includes(player.id));
  const knowers = knowersOf(facts);

  const presentIds = world
    .listCast(scene.id)
    .filter((c) => c.present && c.personId !== player.id)
    .map((c) => c.personId);
  const meetings = lastMeetings(world, { storyId, playerId: player.id, sceneSeq: scene.seq, clock: scene.storyTime }, presentIds);
  const atStart = scene.seq === 1 ? thereAtTheStart(world, storyId) : new Set<number>();
  // What someone here has learned in this very scene does not make them an old acquaintance.
  const before = facts.filter((f) => f.live && !f.removed && !(f.source && ((f.source.storyId === storyId && f.source.sceneSeq === scene.seq) || sealedStories.has(f.source.storyId))));
  const at = { place: scene.place, area: storyArea(world, storyId, places) };

  /** Whether a line had already come to them the last time the two met. */
  const oldNews = (h: Entry<HappeningBody>, from: string, last: Meeting): boolean => {
    if (isStoryDate(from) && isStoryDate(last.when)) return !isLater(from, last.when);
    // Where dates are words, the order of this story's own scenes is all there is to go by.
    const shownIn = h.body.messageId === undefined ? undefined : world.getMessage(h.body.messageId)?.scene_id;
    const seq = !own(h) || shownIn === undefined || last.storyId !== storyId ? undefined : world.getScene(shownIn)?.seq;
    return seq === undefined || seq <= last.sceneSeq;
  };

  const known = presentIds.flatMap((id): Known[] => {
    const person = world.getPerson(id);
    if (!person) return [];
    const last = meetings.get(id) ?? null;
    const theirs = before.filter((f) => f.knowerIds.includes(id));
    const familiar = theirs.some((f) => f.aboutIds.includes(player.id)) || tiedByCard(person, player) || atStart.has(id);
    const theyKnow = new Set([id, ...(last || familiar ? [player.id] : []), ...theirs.flatMap((f) => f.aboutIds)]);
    const heard: Known["heard"] = [];
    for (const h of lines) {
      if (held.has(h.id) || firstHand(h.body, knowers).has(id)) continue;
      const how = wayTo(h.body, at, places, h.body.whoIds.some((who) => theyKnow.has(who)));
      if (how === null) continue;
      const from = addHours(h.body.when, HOURS[how]) || h.body.when;
      if (!hasCome(from, scene.storyTime) || (last && oldNews(h, from, last))) continue;
      heard.push({ line: h, how, from });
    }
    return [{ person, met: last ? "met" : familiar ? "unsure" : "not", last, heard }];
  });
  return { player, clock: scene.storyTime, sceneSeq: scene.seq, lines, held, knowers, known };
}

// ---- what the narrator is handed ------------------------------------------------------

const HOW: Record<WordHow, string> = {
  here: "because it happened here",
  near: "as the talk of this part of the world",
  tie: "through people they know",
  wide: "as news from far away",
};

const listed = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

const factsOf = (b: HappeningBody): string => [`Where: ${b.where}.`, b.when ? `When: ${formatStoryTime(b.when)}.` : ""].filter(Boolean).join(" ");

export interface WordFor {
  /** The block the narrator is given. Empty when there is nothing to say. Nothing sealed is ever in it. */
  text: string;
  /** What it was handed about whom, to be counted. */
  offered: { personId: number; happeningId: number }[];
}

/**
 * What the people here could know of the player's character, for one reply.
 * A thing is handed over for a few replies, so the narrator has room to use it
 * or leave it, and then only when the talk comes to it. Another version of
 * the same reply is handed the same.
 */
export function wordFor(world: WorldDb, storyId: number, turnId: number | null, opts: { facts: readonly Fact[]; recentText: string }): WordFor {
  const none: WordFor = { text: "", offered: [] };
  const seen = lookAround(world, storyId, opts.facts);
  if (!seen) return none;
  const { player, known } = seen;
  const tries = new Map<string, Set<number>>();
  for (const g of world.rules.open.listOfStory([GIVEN], storyId)) {
    if (g.refId === null || g.personId === null || g.turnId === null || g.turnId === turnId) continue;
    const key = `${g.personId}:${g.refId}`;
    (tries.get(key) ?? tries.set(key, new Set()).get(key)!).add(g.turnId);
  }
  const talk = new Set(words(opts.recentText));
  const own = new Set(words(player.name));
  const touched = (b: HappeningBody): boolean => {
    const hits = (text: string): number => new Set(words(text).filter((w) => !own.has(w) && talk.has(w))).size;
    return hits(b.where) >= 1 || hits(b.what) >= 2;
  };

  const told = known
    .map((k) => {
      const open = k.heard.filter((x) => (tries.get(`${k.person.id}:${x.line.id}`)?.size ?? 0) < WORD_OFFERS || touched(x.line.body));
      // A big thing before a small one, and otherwise the newest.
      const picked = [...open].sort((a, b) => Number(b.line.body.size === "big") - Number(a.line.body.size === "big")).slice(0, WORD_THINGS);
      return { ...k, picked };
    })
    .filter((k) => k.picked.length > 0)
    // Whoever is being talked to or about comes first.
    .sort((a, b) => Number(namesThem(opts.recentText, b.person.name)) - Number(namesThem(opts.recentText, a.person.name)))
    .slice(0, WORD_PEOPLE);
  const faces = known.filter((k) => k.met === "not" && k.heard.length === 0).slice(0, WORD_NEW_FACES);
  if (told.length === 0 && faces.length === 0) return none;

  // Each thing is written once, with everyone it has reached, however many that is.
  const things = new Map<number, { b: HappeningBody; by: Map<WordHow, string[]> }>();
  for (const k of told) {
    for (const x of k.picked) {
      const thing = things.get(x.line.id) ?? { b: x.line.body, by: new Map<WordHow, string[]>() };
      thing.by.set(x.how, [...(thing.by.get(x.how) ?? []), k.person.name]);
      things.set(x.line.id, thing);
    }
  }
  const lines = [...things.values()].map(({ b, by }) => `- ${b.what} (${factsOf(b)}) It has reached ${[...by].map(([how, names]) => `${listed(names)} ${HOW[how]}`).join("; ")}.`);
  for (const k of told) {
    if (k.last) lines.push(`- ${k.person.name} last met ${player.name} ${k.last.when.trim() ? `before this scene (${formatStoryTime(k.last.when)})` : "in an earlier scene"}. What has reached them came after that.`);
  }
  const unmet = told.filter((k) => k.met === "not");
  if (unmet.length > 0) {
    const face = (k: (typeof told)[number]): string => (k.picked.some((x) => x.how === "here" || x.how === "near") ? "may know the face" : "knows the name and the tale, not the face");
    lines.push(`- No story has shown ${player.name} meeting any of these before this scene: ${unmet.map((k) => `${k.person.name} (${face(k)})`).join(", ")}.`);
  }
  if (faces.length > 0) {
    lines.push(`- No story has shown ${player.name} meeting any of these before this scene, and nothing ${player.name} has done has reached them: ${faces.map((k) => k.person.name).join(", ")}.`);
  }
  return {
    text: `<word>\n${edited("word", WORD_RULES)}\n\nOf ${player.name}:\n${lines.join("\n")}\n</word>`,
    offered: told.flatMap((k) => k.picked.map((x) => ({ personId: k.person.id, happeningId: x.line.id }))),
  };
}

/** Write down what the narrator was handed with the reply of this turn. Once per turn, person and thing. */
export function recordWordGiven(world: WorldDb, storyId: number, turnId: number, offered: WordFor["offered"]): void {
  if (offered.length === 0) return;
  const ledger = world.rules.open;
  const have = new Set(ledger.list(GIVEN, { storyId, turnId }).map((g) => `${g.personId}:${g.refId}`));
  for (const o of offered) {
    if (!have.has(`${o.personId}:${o.happeningId}`)) ledger.add({ kind: GIVEN, personId: o.personId, storyId, turnId, refId: o.happeningId, body: {} });
  }
}

// ---- the page -------------------------------------------------------------------------

/**
 * Whether the player's character could know of a line, which is what the page
 * may show. The world's list also holds what others did about them where they
 * could not see it: someone in another story went to the police, or a plot
 * against them moved. To list that the moment it is saved would give it away
 * before word of it has come to anyone here.
 */
function playerCouldKnow(world: WorldDb, storyId: number, playerId: number, facts: readonly Fact[], knowers: Knowers): (h: Entry<HappeningBody>) => boolean {
  const places = world.listPlaces();
  const moment = momentOf(world, storyId, facts, places);
  /** Whether the player's character was in the scene a line was read from, by that scene. */
  const wasThere = new Map<number, boolean>();
  const inScene = (sceneId: number): boolean => {
    const known = wasThere.get(sceneId);
    if (known !== undefined) return known;
    const there = world.listCast(sceneId).some((c) => c.present && c.personId === playerId);
    wasThere.set(sceneId, there);
    return there;
  };
  return (h) => {
    // They read it in this very story, or wrote it on the world's page themselves.
    if (h.storyId === storyId || h.body.from === "hand") return true;
    if (firstHand(h.body, knowers).has(playerId)) return true;
    if (h.storyId !== null && world.getStory(h.storyId)?.player_id === playerId) return true;
    const shown = h.body.messageId === undefined ? undefined : world.getMessage(h.body.messageId);
    if (shown && inScene(shown.scene_id)) return true;
    // Otherwise it has to have come to them, the way any news does.
    return moment !== null && reachOf(h, moment, places).reaches;
  };
}

/** Everything the page "Word of you" shows. It reads through the open door only, and leaves out what the player's character could not know of yet. */
export function wordView(world: WorldDb, storyId: number, on: boolean): WordView {
  const facts = world.memory.listFacts();
  const seen = lookAround(world, storyId, facts);
  if (!seen) return { on, playerName: "", clock: "", here: [], about: [], quiet: [], unnamed: [], allNear: false };
  const { player, held, knowers, known, clock } = seen;
  const couldKnow = playerCouldKnow(world, storyId, player.id, facts, knowers);
  const lines = seen.lines.filter(couldKnow);
  const names = new Map(world.listPeople().map((p) => [p.id, p.name]));
  const title = (id: number | null): string => (id === null || id === storyId ? "" : (world.getStory(id)?.title ?? ""));
  const line = (h: Entry<HappeningBody>): WordLine => ({
    id: h.id,
    what: h.body.what,
    where: h.body.where,
    when: h.body.when,
    size: h.body.size,
    seen: h.body.seen,
    wide: h.body.wide,
    knownBy: [...firstHand(h.body, knowers)].filter((id) => id !== player.id).map((id) => names.get(id) ?? "").filter(Boolean),
    storyTitle: title(h.storyId),
    held: h.body.state !== "true" || held.has(h.id),
  });
  const heard = (x: Known["heard"][number]): WordHeard => ({ id: x.line.id, how: x.how, what: x.line.body.what, where: x.line.body.where, when: x.line.body.when });
  const here = known.map(
    (k): WordPerson => ({
      id: k.person.id,
      name: k.person.name,
      met: k.met,
      last: k.last ? { when: k.last.when, storyTitle: k.last.storyTitle, ownStory: k.last.storyId === storyId } : null,
      heard: k.heard.map(heard),
      firstHand: lines.filter((h) => firstHand(h.body, knowers).has(k.person.id)).length,
    }),
  );
  // Lines that leave the player's character out, though the note behind them does not.
  const about = new Map(facts.map((f) => [f.id, f.aboutIds]));
  const unnamed = world.rules.open
    .list<HappeningBody>(HAPPENING)
    .filter((h) => (h.storyId === storyId || linked(world)) && h.body.seen === "open" && !isLater(h.body.when, clock))
    .filter((h) => !h.body.whoIds.includes(player.id) && h.body.factId !== undefined && (about.get(h.body.factId) ?? []).includes(player.id))
    .filter(couldKnow)
    .sort(newestFirst)
    .map((h) => ({ id: h.id, what: h.body.what, where: h.body.where, when: h.body.when }));
  return {
    on,
    playerName: player.name,
    clock,
    here,
    about: lines.filter((h) => h.body.seen === "open").map(line),
    quiet: lines.filter((h) => h.body.seen === "witnessed").map(line),
    unnamed,
    allNear: world.listPlaces().every((p) => !p.area.trim()),
  };
}

/** Keep a line to those who were there, or let it get about. It is so for every story of the world. */
export function setSeen(world: WorldDb, storyId: number, happeningId: number, seen: unknown): void {
  if (seen !== "open" && seen !== "witnessed") throw new UserError("Say whether it gets about or is kept quiet.");
  const story = world.getStory(storyId);
  const entry = world.rules.open.get<HappeningBody>(happeningId, HAPPENING);
  if (!story || !entry || !entry.live || !entry.body.whoIds.includes(story.player_id)) throw new UserError("That is no longer on the list.", 404);
  const b = entry.body;
  const witnessIds = b.witnessIds.length > 0 || b.factId === undefined ? b.witnessIds : (world.memory.getFact(b.factId)?.knowerIds ?? []);
  world.rules.open.setBody(happeningId, { ...b, witnessIds, seen: seen satisfies HappeningSeen } satisfies HappeningBody);
}
