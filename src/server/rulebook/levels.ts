// Experience Points and going up a level, for the player's own character.
//
// Experience is the character's, not a story's: it is a number on their
// sheet, and the level they have reached is on the sheet too. So nothing new
// is written into a story, and an older Cerberus opens the world as before.
// What was added in a story, and which opponents were counted for it, is kept
// as entries in the rules store, so that no opponent is counted twice.
//
// The app only adds up. It asks no AI anything, and the narrator is told
// nothing here: when to give experience for a job is the player's call, as it
// is the Game Master's in the book.

import { levelOf } from "../../shared/rulebook-encounter.ts";
import {
  AWARD_MOST,
  EXPERIENCE_MOST,
  fightShare,
  jobExperience,
  progressOf,
  type ExperienceView,
  type FoeDown,
} from "../../shared/rulebook-levels.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { fightEvents } from "./fight.ts";
import { bookEvents, sceneIds, standingIn } from "./full.ts";
import { srd, type Rulebook } from "./library.ts";
import { calledLinks, companionLinks, familiarLinks, getSetting, hasSheet, keptSheet, setSheet, sheetOf } from "./light.ts";
import { playViewRest } from "./rest.ts";
import { partsOf, totalLevel } from "../../shared/rulebook-multi.ts";

const AWARD = "book_xp";
/** Reasons kept with an award, for the screen. */
const WHY_MOST = 80;
const SHARERS_MOST = 20;

interface AwardBody {
  amount: number;
  why: string;
  /** The opponents this award counted, by their ids. They are not offered again in this story. */
  foes: number[];
}

/** Who has stood on which side of this story's fights, and how many were on the player's side in the latest one. */
function sidesOf(world: WorldDb, storyId: number): { against: Set<number>; beside: Set<number>; sharers: number } {
  const against = new Set<number>();
  const beside = new Set<number>();
  const links = companionLinks(world);
  // Nor does a familiar: it is a spirit that serves, and no one of the party.
  const served = familiarLinks(world);
  const called = calledLinks(world);
  const shares = (id: number): boolean => !links.has(id) && !served.has(id) && !called.has(id);
  let latest = new Set<number>();
  for (const e of fightEvents(world, storyId)) {
    if (e.type === "start") latest = new Set();
    if (e.type === "side") {
      // Whoever changed sides counts for the side they ended on.
      (e.side === "against" ? beside : against).delete(e.personId);
      (e.side === "against" ? against : beside).add(e.personId);
      if (e.side === "against") latest.delete(e.personId);
      else if (shares(e.personId)) latest.add(e.personId);
    }
    const joined = e.type === "start" ? e.fighters : e.type === "join" ? [e.fighter] : [];
    for (const f of joined) {
      if (f.side === "against") {
        against.add(f.personId);
      } else {
        beside.add(f.personId);
        // A companion fights for whoever it belongs to, and takes no share of its own.
        if (shares(f.personId)) latest.add(f.personId);
      }
    }
  }
  return { against, beside, sharers: Math.max(1, latest.size) };
}

/** Opponents who are down in this story and were not counted yet. Only a world played the Full way keeps Hit Points to tell. */
function foesDown(world: WorldDb, storyId: number, playerId: number): { foes: FoeDown[]; sharers: number } {
  const { against, beside, sharers } = sidesOf(world, storyId);
  if (getSetting(world).mode !== "full") return { foes: [], sharers };
  const counted = new Set<number>();
  for (const e of world.rules.open.list<AwardBody>(AWARD, { storyId })) for (const id of e.body.foes ?? []) counted.add(id);
  // Whoever fought against the player, and anyone in the scene with a Challenge Rating who never stood beside them.
  const maybe = new Set<number>(against);
  for (const id of sceneIds(world, storyId)) if (!beside.has(id) && sheetOf(world, id).challenge) maybe.add(id);
  const events = bookEvents(world, storyId);
  const foes: FoeDown[] = [];
  for (const personId of maybe) {
    if (personId === playerId || counted.has(personId)) continue;
    const person = world.getPerson(personId);
    if (!person) continue;
    const { standing } = standingIn(world, storyId, personId, events);
    if (standing.state !== "dead" && standing.state !== "out" && standing.state !== "stable") continue;
    // The half of one that came apart is worth nothing of its own: the stat block's experience is for the whole (docs/rulebook.md R233).
    if (sheetOf(world, personId).piece) continue;
    foes.push({ personId, name: person.name, xp: sheetOf(world, personId).challenge?.xp ?? null });
  }
  return { foes, sharers };
}

/** The player's own character's level and experience in a story, for the play screen. Nothing while the world is played without the book. */
export function experienceView(world: WorldDb, storyId: number, book: Rulebook = srd()): ExperienceView | undefined {
  if (getSetting(world).mode === "off") return undefined;
  const story = world.getStory(storyId);
  const person = story ? world.getPerson(story.player_id) : undefined;
  if (!story || !person) return undefined;
  const sheet = sheetOf(world, person.id);
  const level = sheet.character ? totalLevel(sheet.character) : levelOf(sheet);
  const experience = sheet.experience ?? 0;
  const names = (sheet.character ? partsOf(sheet.character) : []).map((p) => book.ofKind("class").find((e) => e.id === p.cls)?.name ?? "").filter(Boolean);
  const { foes, sharers } = foesDown(world, storyId, person.id);
  return {
    personId: person.id,
    name: person.name,
    className: names.length > 0 ? names.join(" and ") : null,
    level,
    made: sheet.character !== undefined,
    hasSheet: hasSheet(world, person.id),
    experience,
    progress: level === null ? null : progressOf(level, experience),
    jobs: level === null ? null : jobExperience(level),
    foes,
    sharers,
    recent: world.rules.open
      .list<AwardBody>(AWARD, { storyId, personId: person.id })
      .slice(-3)
      .map((e) => ({ amount: e.body.amount, why: e.body.why })),
  };
}

/** The play view with the player's own character's experience on it. */
export function playViewLevels(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewRest(world, storyId);
  if (!view) return view;
  const experience = experienceView(world, storyId);
  return experience ? { ...view, experience } : view;
}

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/**
 * Adds to the Experience Points of the player's own character: a number, or
 * what the opponents who are down are worth, shared between those who fought
 * beside them. It changes their sheet and nothing in the story, so Undo does
 * not take it back; a number below 0 does.
 */
export function addExperience(world: WorldDb, storyId: number, raw: unknown): void {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  if (getSetting(world).mode === "off") throw new UserError("This world is not played by the rule book. It can be switched on on the world's Rule book page.", 409);
  const person = world.getPerson(story.player_id);
  if (!person) throw new UserError("That story has no character of yours to give experience to.", 404);
  if (!hasSheet(world, person.id)) throw new UserError(`${person.name} has no sheet yet. Give them one first, from their own page under Characters.`, 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  let amount: number;
  let why: string;
  let foes: number[] = [];
  if (r.fight === true) {
    const down = foesDown(world, storyId, person.id);
    if (down.foes.length === 0) throw new UserError("No opponent is down whose experience was not taken yet.", 409);
    if (down.foes.every((f) => f.xp === null)) throw new UserError("None of the opponents who are down has a Challenge Rating on their sheet. Type what they were worth instead.", 409);
    const shared = r.shared === undefined || r.shared === null ? down.sharers : whole(r.shared);
    if (!(shared >= 1 && shared <= SHARERS_MOST)) throw new UserError(`The experience of a fight is shared between 1 to ${SHARERS_MOST} people.`);
    amount = fightShare(down.foes, shared);
    foes = down.foes.map((f) => f.personId);
    const names = down.foes.map((f) => f.name);
    why = `${names.length <= 2 ? names.join(" and ") : `${names.length} opponents`} overcome${shared > 1 ? `, shared between ${shared}` : ""}`.slice(0, WHY_MOST);
  } else {
    amount = whole(r.amount);
    if (!(Math.abs(amount) >= 1 && Math.abs(amount) <= AWARD_MOST)) {
      throw new UserError(`Experience Points are added as a whole number up to ${AWARD_MOST.toLocaleString("en-US")}, or taken off with a number below 0.`);
    }
    why = typeof r.why === "string" ? r.why.replace(/\s+/g, " ").trim().slice(0, WHY_MOST) : "";
  }

  const sheet = keptSheet(world, person.id);
  const experience = Math.min(EXPERIENCE_MOST, Math.max(0, (sheet.experience ?? 0) + amount));
  world.db.transaction(() => {
    setSheet(world, person.id, { ...sheet, experience });
    world.rules.open.add({ kind: AWARD, storyId, personId: person.id, body: { amount, why, foes } satisfies AwardBody });
  });
}
