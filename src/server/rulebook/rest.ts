// Playing by the rule book, the Full way: a rest in a story.
//
// A rest is one dice line. It says who rested and for how long, and carries
// what the rest did for each of them: the Hit Point Dice a Short Rest spent,
// the Hit Points either gave back. Nothing else is stored: the Hit Point Dice
// someone has left, like their spell slots, are read back from the rests in
// the story's lines, so Undo takes a rest back whole. So are the hours it put on
// the story's clock (src/server/db/trackdb.ts), and what broke it if anything did.

import { applyEvent, eventLine, vitalsOf, type BookEvent } from "../../shared/rulebook-full.ts";
import { TOOLS, abilityModifier, bookCondition, type RulebookPlay } from "../../shared/rulebook-play.ts";
import { BETWEEN_LONG, BREAKS, REST_NAME, restHours, restedWords, type BrokenRest, easedBy, easedSays, diceOrder, exhaustionName, restHead, spendHitDice, type RestKind, type RestResult, type RestRoll, type RestView } from "../../shared/rulebook-rest.ts";
import { castingOf, heldSpells } from "../../shared/rulebook-spells.ts";
import { MINUTE_ROUNDS, unhealedBy } from "../../shared/rulebook-lasting.ts";
import { idleSays } from "../../shared/rulebook-curses.ts";
import { heldFor } from "../../shared/rulebook-minute.ts";
import { sleepless } from "../../shared/rulebook-played.ts";
import { addHours, hoursBetween, minuteOfDay } from "../../shared/time.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bookPartSpells, playViewSpells } from "./cast.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, hitDiceLeftIn, requireFull, sceneIds, standingNow } from "./full.ts";
import { spellEvents } from "./hold.ts";
import { idleIn, selfIn, settleDays, settleNight } from "./curses.ts";
import { settleRisen } from "./remains.ts";
import { lastingNow } from "./stance.ts";
import { bookDice, countedConditions, getSetting, sheetOf } from "./light.ts";
import { hpRaised, restBrings, useEvents, usesNow, vitalsNow } from "./used.ts";
import { packFor } from "./goods.ts";
import { spellNamed } from "./library.ts";
import { recoveredNow } from "./uses.ts";
import { packHas } from "../../shared/rulebook-goods.ts";
import { INSPIRATION, classStateOf, resourcesOf, type UseEvent } from "../../shared/rulebook-classes.ts";
import { ownHeartens } from "../../shared/rulebook-subplay.ts";
import { listed } from "../../shared/rulebook-aura.ts";
import { beginRoll, dieOf, writeRoll } from "./dice.ts";
import { feyHere, feyLeaves } from "./familiar.ts";
import { isSunk } from "./water.ts";
import { familiarFades } from "../../shared/rulebook-familiar.ts";

/** Every rest taken in a story as it stands, oldest first. */
export function restEvents(world: WorldDb, storyId: number): RestRoll[] {
  const rests: RestRoll[] = [];
  for (const m of world.listMessages(storyId)) {
    if (m.kind !== "dice") continue;
    const d = parseJson<DiceRoll>(m.data);
    if (d?.rest) rests.push(d.rest);
  }
  return rests;
}

/** Why someone cannot rest now, or nothing when they can: both rests start "with at least 1 Hit Point". */
function cannotRest(name: string, standing: { hp: number; state: string }): string {
  if (standing.state === "dead") return `${name} is dead, and does not rest.`;
  if (standing.hp < 1) return `${name} has 0 Hit Points. A rest starts with at least 1: heal them first.`;
  return "";
}

// ---- the hours of a rest (docs/rulebook.md R176, R177) ---------------------------------

/** The story's time when a rest begins: now, or the hour the narrator says it is by then, where the story has gone on to it. */
function begins(world: WorldDb, storyId: number, hour: string): { from: string; told: boolean } {
  const now = world.currentScene(storyId)?.storyTime ?? "";
  const minute = minuteOfDay(now);
  const at = /^(\d{2}):(\d{2})$/.exec(hour);
  if (minute === null || !at) return { from: now, told: false };
  const on = (Number(at[1]) * 60 + Number(at[2]) - minute + 1440) % 1440;
  // An hour just gone by is this one, said roughly, and not the same hour tomorrow.
  return on >= 22 * 60 ? { from: now, told: true } : { from: addHours(now, on / 60), told: true };
}

/** The hours of a night's rest that goes on to an hour of the morning: "at least 8 hours", and as many more as it takes to that hour, short of the whole day. */
function sleptTill(from: string, least: number, until: string): number {
  const start = minuteOfDay(from);
  const at = /^(\d{2}):(\d{2})$/.exec(until);
  if (start === null || !at) return least;
  const on = ((Number(at[1]) * 60 + Number(at[2]) - start + 1440) % 1440) / 60;
  return on > least && on <= 16 ? on : least;
}

/** Whether a night's rest that begins at this hour, and lasts no longer than it has to, is over in the dead of the night. */
export function endsAtNight(world: WorldDb, storyId: number, hour: string): boolean {
  const start = minuteOfDay(begins(world, storyId, hour).from);
  return start !== null && (start + 8 * 60) % 1440 < 6 * 60;
}

/**
 * How many hours somebody has still to wait before a Long Rest: "After you finish a Long Rest, you must wait at least
 * 16 hours before starting another one." Nothing where the story's clock cannot tell: it is kept in words, is fixed by
 * hand, or nobody has read the story's time since that rest.
 */
function waitsFor(world: WorldDb, storyId: number, personId: number, from: string): number {
  const all = world.listMessages(storyId);
  const at = all.findLastIndex((m) => {
    const rest = m.kind === "dice" && m.data?.includes('"rest"') ? parseJson<DiceRoll>(m.data)?.rest : undefined;
    return rest?.kind === "long" && rest.people.includes(personId);
  });
  const last = all[at];
  const row = last ? world.rawScene(last.scene_id) : undefined;
  const scene = world.currentScene(storyId);
  const here = scene ? world.rawScene(scene.id) : undefined;
  if (!last || !row || !scene || !here) return 0;
  const slept = parseJson<DiceRoll>(last.data)?.rest;
  // The rest says when it was over. A line kept before rests moved the clock says only where it stands.
  const over = slept?.hours && slept.from ? addHours(slept.from, slept.hours) : world.track.clockAt(storyId, last.scene_id, row, last.id);
  const gone = hoursBetween(over, from);
  if (gone === null || gone >= BETWEEN_LONG || world.track.facts(storyId, scene.id, here).locked.includes("time")) return 0;
  const told = all.slice(at + 1).filter((m) => m.role === "narrator").length;
  // A day of a story takes a good many replies: with none of them read, the clock stands still for good and holds nobody.
  if (told >= 12 && !world.track.readFrom(storyId, last.id)) return 0;
  return BETWEEN_LONG - Math.max(0, gone);
}

const tooSoon = (name: string, hours: number): string => `${name} finished a Long Rest less than ${BETWEEN_LONG} hours ago, and cannot begin another for ${restedWords(Math.max(1, hours))} yet. A Short Rest they can take.`;

/** Why somebody cannot begin a Long Rest at an hour the narrator gives, or nothing. */
export function tooSoonAt(world: WorldDb, storyId: number, personId: number, hour: string): string {
  const wait = waitsFor(world, storyId, personId, begins(world, storyId, hour).from);
  return wait > 0 ? tooSoon(world.getPerson(personId)?.name ?? "Someone", wait) : "";
}

/** The Long Rest of some of these people that was broken just now and can be gone on with: "You can resume a Long Rest immediately after an interruption." */
function brokenNow(world: WorldDb, storyId: number, people: readonly number[], from: string): BrokenRest | undefined {
  const last = world.listMessages(storyId).findLast((m) => m.kind === "dice" && m.data?.includes('"rest"') && parseJson<DiceRoll>(m.data)?.rest);
  const broken = parseJson<DiceRoll>(last?.data ?? "")?.rest?.broken;
  const row = last ? world.rawScene(last.scene_id) : undefined;
  if (!last || !row || broken?.kind !== "long" || last.scene_id !== world.currentScene(storyId)?.id || !people.every((id) => broken.who.includes(id))) return undefined;
  const gone = hoursBetween(world.track.clockAt(storyId, last.scene_id, row, last.id), from);
  return gone === null || gone <= 1 + broken.hours ? broken : undefined;
}

/** Everyone in the scene whose held spell has run its time once this many minutes more have gone by, with the spell. */
function runOut(world: WorldDb, storyId: number, minutes: number, from: string): Map<number, string> {
  const out = new Map<number, string>();
  const here = sceneIds(world, storyId);
  for (const held of heldSpells(spellEvents(world, storyId))) {
    const entry = spellNamed(held.spell);
    if (!entry || !here.includes(held.by)) continue;
    const length = heldFor(entry, held.slot, held.extended);
    if (!length) continue;
    const cast = world.listMessages(storyId).findLast((x) => {
      const c = x.kind === "dice" && x.data?.includes('"cast"') ? parseJson<DiceRoll>(x.data)?.cast : undefined;
      return c?.personId === held.by && c.spell === held.spell && c.how !== "again";
    });
    const row = cast ? world.rawScene(cast.scene_id) : undefined;
    const gone = cast && row ? (hoursBetween(world.track.clockAt(storyId, cast.scene_id, row, cast.id), from) ?? 0) : 0;
    if (Math.max(0, gone) * 60 + minutes >= length.rounds / MINUTE_ROUNDS) out.set(held.by, held.spell);
  }
  return out;
}

// ---- Exhaustion (docs/rulebook.md R125) ----------------------------------------------

/**
 * The card of Exhaustion a rest takes a level off, and the level it carries: the highest, should they have more than
 * one. Only a card: nothing else leaves Exhaustion on somebody.
 */
export function tiredCard(world: WorldDb, storyId: number, personId: number): { id: number; level: number } | undefined {
  let found: { id: number; level: number } | undefined;
  for (const c of countedConditions(world, storyId, personId)) {
    const read = bookCondition(c.name);
    if (c.id !== undefined && read?.key === "exhaustion" && read.level > (found?.level ?? 0)) found = { id: c.id, level: read.level };
  }
  return found;
}

/** classes/ranger/ranger-class-features/level-10-tireless: "Whenever you finish a Short Rest, your Exhaustion level, if any, decreases by 1." */
function tireless(world: WorldDb, personId: number): boolean {
  const cls = classStateOf(sheetOf(world, personId));
  return !!cls && resourcesOf(cls).some((r) => r.id === "tireless");
}

// ---- what the play screen is told ----------------------------------------------------

/** Everyone in the scene and what a rest could do for them, the player's own character first. */
export function restView(world: WorldDb, storyId: number): RestView[] {
  const story = world.getStory(storyId);
  if (!story) return [];
  const events = bookEvents(world, storyId);
  const now = world.currentScene(storyId)?.storyTime ?? "";
  const out: RestView[] = [];
  for (const personId of sceneIds(world, storyId)) {
    const person = world.getPerson(personId);
    if (!person) continue;
    const sheet = selfIn(world, storyId, personId);
    // Their Hit Point maximum as it is now: what a spell added to it counts (Aid).
    const vitals = { ...vitalsOf(sheet), hpMax: vitalsNow(world, storyId, personId).hpMax };
    const standing = standingNow(world, storyId, personId, events);
    const hd = vitals.hitDice;
    const pool = hd && hitDiceLeftIn(world, storyId, personId, hd);
    const tired = tiredCard(world, storyId, personId);
    const wait = waitsFor(world, storyId, personId, now);
    out.push({
      personId,
      name: person.name,
      own: personId === story.player_id,
      why: cannotRest(person.name, standing),
      ...(wait > 0 ? { notLong: tooSoon(person.name, wait) } : {}),
      hp: standing.hp,
      max: vitals.hpMax,
      hitDice: pool ? { die: pool.die, of: hd.count, left: pool.left, con: abilityModifier(sheet.scores.con), ...(pool.kinds.length > 1 ? { kinds: pool.kinds } : {}) } : null,
      ...(tired ? { exhaustion: tired.level } : {}),
      ...(tired && tireless(world, personId) ? { tireless: true as const } : {}),
    });
  }
  return out;
}

/** What the play screen needs: everything before it, and what a rest could do for each person. */
export function playViewRest(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewSpells(world, storyId);
  if (!view || view.mode !== "full") return view;
  return { ...view, rest: restView(world, storyId) };
}

/**
 * Whoever of those who rested gives others Heroic Inspiration as the rest ends does so now: to those who rested with
 * them and have none, in the order they were named, up to the number the feature allows. It takes a tool they are
 * proficient with and, where it is written down what they carry, have with them.
 */
function hearten(world: WorldDb, storyId: number, kind: RestKind, results: RestResult[], used: UseEvent[]): void {
  // How things stand once the rest is over: a Human's own is back with a Long Rest.
  const after: UseEvent[] = [...used, ...results.map((x): UseEvent => ({ type: "rest", personId: x.personId, kind }))];
  const has = (personId: number): boolean => {
    const now = usesNow(world, storyId, personId, after);
    const of = now?.resources.find((r) => r.id === INSPIRATION);
    return !!of && (now!.state.spent[INSPIRATION] ?? 0) < of.max;
  };
  for (const giver of results) {
    const sheet = sheetOf(world, giver.personId);
    const gift = ownHeartens(classStateOf(sheet));
    if (!gift) continue;
    const pack = packFor(world, giver.personId);
    const tool = TOOLS.some((t) => t.group === gift.group && sheet.tools.includes(t.id) && (!pack.kept || packHas(pack.things, t.name)));
    if (!tool) continue;
    // Only somebody with a class has a sheet that counts it.
    const to = results.filter((x) => x !== giver && !x.heart && classStateOf(sheetOf(world, x.personId)) && !has(x.personId)).slice(0, gift.count);
    for (const x of to) x.heart = { by: giver.personId, who: giver.name, feature: gift.feature };
  }
}

/** What a feature of someone's made since their last Long Rest and they still have. */
function madeSince(world: WorldDb, storyId: number, personId: number): string[] {
  let made: string[] = [];
  for (const m of world.listMessages(storyId)) {
    const d = m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null;
    if (d?.rest?.kind === "long" && d.rest.people.includes(personId)) made = [];
    if (d?.use?.made && d.use.personId === personId) made.push(d.use.made);
  }
  if (made.length === 0) return made;
  const things = packFor(world, personId).things;
  return made.filter((name) => packHas(things, name));
}

// ---- one rest ------------------------------------------------------------------------

const count = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/**
 * Take one rest. It goes into the story as a dice line, belongs to the next
 * reply, and comes off with Undo like any other roll.
 */
export function takeRest(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const scene = world.currentScene(storyId);
  if (!scene) throw new UserError("That story has no scene to rest in.", 404);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const begun: RestKind | undefined = r.kind === "short" || r.kind === "long" ? r.kind : undefined;
  if (!begun) throw new UserError("Say which rest it is: a Short Rest or a Long Rest.");
  // Both rests are "stopped by ... Rolling Initiative".
  if (fightNow(world, storyId)) throw new UserError("A fight is on, and rolling Initiative breaks a rest. End the fight first.", 409);

  const asked = new Map<number, number>();
  /** How many of each size, by those who have more than one. */
  const sizes = new Map<number, Record<string, number>>();
  // Whose Exhaustion comes of hunger or thirst, by the player's word: the rest takes no level of it off.
  const keeps = new Set<number>();
  for (const one of Array.isArray(r.people) ? r.people : []) {
    const p = (one && typeof one === "object" ? one : {}) as Record<string, unknown>;
    const id = count(p.personId);
    if (Number.isNaN(id) || asked.has(id)) continue;
    if (p.keeps === true) keeps.add(id);
    const each = p.sizes && typeof p.sizes === "object" ? Object.fromEntries(Object.entries(p.sizes as Record<string, unknown>).map(([die, n]) => [die, count(n)])) : undefined;
    const dice = each ? Object.values(each).reduce((n, x) => n + (x >= 0 ? x : Number.NaN), 0) : p.dice === undefined || p.dice === null ? 0 : count(p.dice);
    if (each) sizes.set(id, each);
    if (!(dice >= 0)) throw new UserError("The Hit Point Dice someone may spend should be a whole number, 0 or more.");
    asked.set(id, dice);
  }
  if (asked.size === 0) throw new UserError("Say who rests.");

  const { from, told } = begins(world, storyId, typeof r.hour === "string" ? r.hour : "");
  if (begun === "long") {
    for (const id of asked.keys()) {
      const wait = waitsFor(world, storyId, id, from);
      if (wait > 0) throw new UserError(tooSoon(world.getPerson(id)?.name ?? "Someone", wait), 409);
    }
  }
  const before = begun === "long" ? brokenNow(world, storyId, [...asked.keys()], from) : undefined;
  const by = BREAKS.find((b) => b === r.broken);
  // long-rest: "1 hour of walking or other physical exertion" is not among what stops a Short Rest.
  if (by === "effort" && begun === "short") throw new UserError("Walking or working does not break a Short Rest: it is an hour in which nobody does either. They have not had it yet.", 409);
  const least = restHours(begun, [...asked.keys()].every((id) => sleepless(sheetOf(world, id))), before);
  const need = begun === "long" ? sleptTill(from, least, typeof r.until === "string" ? r.until : "") : least;
  const stretch = by ? Math.min(typeof r.hours === "number" && r.hours > 0 ? r.hours : 0, need) : need;
  const broken: BrokenRest | undefined = by ? { kind: begun, by, who: [...asked.keys()], hours: stretch + (before?.hours ?? 0), breaks: 1 + (before?.breaks ?? 0) } : undefined;
  // short-rest: "An interrupted Short Rest confers no benefits." long-rest: "If you rested at least 1 hour before the
  // interruption, you gain the benefits of a Short Rest."
  const kind: RestKind = broken ? "short" : begun;
  if (broken && !(begun === "long" && stretch >= 1)) asked.clear();

  beginRoll("rest", raw);
  const inScene = sceneIds(world, storyId);
  const events = bookEvents(world, storyId);
  const spells = spellEvents(world, storyId);
  const used = useEvents(world, storyId);
  const results: RestResult[] = [];
  const over = runOut(world, storyId, stretch * 60, from);
  // The cards the rest ends or gives a lower level, named on the line so that Undo brings them back (cards.ts).
  const cards: number[] = [];
  const named: { id: number; name: string }[] = [];
  /** One level of Exhaustion off them, as the rest ends. */
  const ease = (personId: number): RestResult["eased"] => {
    const tired = tiredCard(world, storyId, personId);
    if (!tired) return undefined;
    const eased = easedBy(tired.level, keeps.has(personId));
    if (eased.stays) return eased;
    if (eased.to === 0) cards.push(tired.id);
    else named.push({ id: tired.id, name: exhaustionName(eased.to) });
    return eased;
  };
  for (const [personId, ask] of asked) {
    const person = world.getPerson(personId);
    if (!person) throw new UserError("That person isn't in this world.", 404);
    if (!inScene.includes(personId)) throw new UserError(`${person.name} is not in the scene.`);
    const sheet = selfIn(world, storyId, personId);
    const vitals = vitalsOf(sheet);
    // A Short Rest's Hit Point Dice fill up to the maximum as it is now. A Long Rest is as long as Aid lasts (8
    // hours): the spell is over with it, so the rest fills them to their own maximum and they keep no more than that.
    // What a mummy's curse keeps lowered stays so (docs/rulebook.md R260).
    const now = vitalsNow(world, storyId, personId).hpMax;
    const on = lastingNow(world, storyId);
    const idle = idleIn(on, personId, kind);
    const barred = unhealedBy(on, personId, isSunk(world, storyId, personId));
    const keeps = on.some((g) => g.personId === personId && g.curse?.keeps);
    const low = on.reduce((n, g) => n + (g.what === "hp-max" && g.personId === personId && (g.lasts || (g.rest && keeps)) ? (g.amount ?? 0) : 0), 0);
    const max = kind === "long" ? Math.max(1, now - hpRaised(world, storyId, personId) + low) : now;
    const before = standingNow(world, storyId, personId, events);
    const why = cannotRest(person.name, before);
    if (why) throw new UserError(why, 409);
    const hd = vitals.hitDice;
    const pool = hd && hitDiceLeftIn(world, storyId, personId, hd);
    const left = pool?.left ?? 0;
    const con = abilityModifier(sheet.scores.con);
    const casting = castingOf(spells, personId);
    // What the rest brings back of their class's features, said on the player's screen. Reading it back from the story does the rest.
    const back = restBrings(world, storyId, personId, kind, used);
    const base = { personId, name: person.name, die: hd?.die ?? 0, con, diceOf: hd?.count ?? 0, ...(back.length > 0 ? { back } : {}) };
    let event: BookEvent | undefined;

    // monsters-a-z/rakshasa: "the target gains no benefit from finishing a Short or Long Rest." The hours go by for them as for anybody.
    if (idle !== undefined) {
      const { back: _back, ...plain } = base;
      results.push({ ...plain, dice: [], diceLeft: left, idle, ...(kind === "long" && casting.holding && (!sleepless(sheet) || over.has(personId)) ? { dropped: casting.holding } : {}) });
      continue;
    }

    if (kind === "short") {
      if (ask > 0 && !hd) throw new UserError(`${person.name} has no Hit Point Dice on their sheet. A class brings them: their sheet opens from their own page under Characters.`);
      if (ask > left) throw new UserError(`${person.name} has ${left === 0 ? "no Hit Point Dice" : left === 1 ? "1 Hit Point Die" : `${left} Hit Point Dice`} left, not ${ask}. They come back with a Long Rest.`, 409);
      // The app rolls, never the AI and never the browser.
      const mixed = (pool?.kinds.length ?? 0) > 1;
      const said = mixed ? sizes.get(personId) : undefined;
      const order = mixed ? diceOrder(pool!.kinds, ask, said) : undefined;
      if (order && order.length < ask) throw new UserError(`${person.name} has not as many Hit Point Dice of that size left: ${pool!.kinds.map((k) => `${k.left} of ${k.of} d${k.die}`).join(", ")}.`, 409);
      // Nobody spends a die on wounds that nothing closes.
      const spent = hd && !barred ? spendHitDice({ hp: before.hp, max, die: hd.die, ...(order ? { sizes: order } : {}), con, ask, roll: (sides) => dieOf(personId, sides) }) : { dice: [], healed: 0 };
      if (spent.dice.length > 0) event = { type: "heal", personId, who: person.name, amount: spent.healed, max };
      // Knocked out, and no die spent: the end of the Short Rest is what brings them round.
      else if (before.state === "out") event = { type: "aid", personId, who: person.name, rested: true };
      const after = event ? applyEvent(before, event) : before;
      const eased = tireless(world, personId) ? ease(personId) : undefined;
      // "When you finish a Short Rest": a broken one was never finished.
      const recovered = broken ? undefined : recoveredNow(world, storyId, { id: personId, name: person.name })[0];
      results.push({
        ...base,
        dice: spent.dice,
        ...(order && spent.dice.length > 0 ? { sizes: order.slice(0, spent.dice.length) } : {}),
        diceLeft: left - spent.dice.length,
        ...(ask > 0 && barred ? { barred } : {}),
        ...(event ? { book: event, stood: { before, after, max } } : {}),
        // Pact Magic: "You regain all expended Pact Magic spell slots when you finish a Short or Long Rest."
        ...(sheet.casting?.pact && casting.pactSpent > 0 ? { slots: true } : {}),
        ...(eased ? { eased } : {}),
        ...(over.has(personId) ? { dropped: over.get(personId)! } : {}),
        ...(recovered ? { recovered } : {}),
      });
      continue;
    }

    if (before.hp < max || before.temp > 0 || before.state !== "up") event = { type: "rest", personId, who: person.name, max, ...(barred && before.hp < max ? { barred } : {}) };
    const after = event ? applyEvent(before, event) : before;
    // rules-glossary/rules-definitions/long-rest: "Exhaustion Reduced. If you have the Exhaustion condition, its level decreases by 1."
    const eased = ease(personId);
    // elf, Trance: "during which you retain consciousness". No sleep ends what they hold.
    const awake = sleepless(sheet);
    results.push({
      ...base,
      dice: [],
      diceLeft: hd?.count ?? 0,
      ...(event ? { book: event, stood: { before, after, max } } : {}),
      ...(casting.holding && (!awake || over.has(personId)) ? { dropped: casting.holding } : {}),
      ...(awake ? { awake: true as const } : {}),
      ...(sheet.casting ? { slots: true } : {}),
      ...(eased ? { eased } : {}),
    });
  }

  if (!broken) hearten(world, storyId, kind, results.filter((x) => x.idle === undefined), used);
  if (kind === "long") for (const x of results) {
    const gone = madeSince(world, storyId, x.personId);
    if (gone.length > 0) x.gone = gone;
  }

  const rest: RestRoll = {
    kind,
    people: results.filter((x) => x.idle === undefined).map((x) => x.personId),
    results,
    lasted: Math.round(stretch * 60),
    // The hours of a broken one are the story's own telling: it was written as they went by.
    ...(broken ? { broken } : { hours: need, from, ...(told ? { told: true as const } : {}), ...(before ? { resumed: true as const } : {}) }),
  };
  const said = [restHead(rest, (broken?.who ?? rest.people).map((id) => world.getPerson(id)?.name ?? "Someone"))];
  for (const x of results) {
    if (x.book && x.stood) said.push(eventLine(x.book, x.stood));
    if (x.idle) said.push(idleSays(x.name, x.idle));
    if (x.barred) said.push(`Nothing closes ${x.name}'s wounds: ${x.barred}.`);
    if (x.dropped) said.push(`${x.name} is no longer concentrating on ${x.dropped}.`);
    if (x.gone) said.push(`What ${x.name} had made falls apart: ${x.gone.join(", ")}.`);
    if (x.eased) said.push(easedSays(x.name, x.eased));
  }
  // The hours go by for whoever kept watch as well.
  for (const [id, spell] of over) if (!results.some((x) => x.personId === id)) said.push(`${world.getPerson(id)?.name ?? "Someone"} is no longer concentrating on ${spell}.`);
  for (const by of new Set(results.flatMap((x) => (x.heart ? [x.heart.by] : [])))) {
    const to = results.filter((x) => x.heart?.by === by);
    said.push(`${to[0]!.heart!.who} plays for ${listed(to.map((x) => x.name))} as it ends, and they take heart from it.`);
  }
  // A familiar called with Wild Companion is gone when its Druid has finished a Long Rest (familiar.ts).
  const fading = kind === "long" ? results.flatMap((x) => feyHere(world, storyId, x.personId) ?? []) : [];
  for (const f of fading) said.push(familiarFades(f.name));
  const stops = [...new Set([...over.keys(), ...results.filter((x) => x.dropped).map((x) => x.personId)])];
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, rest, ...(stops.length > 0 ? { stops } : {}), ...(cards.length > 0 ? { cards } : {}), ...(named.length > 0 ? { named } : {}) };
  writeRoll(world, { storyId, sceneId: scene.id, text: said.join(" "), data: roll });
  for (const f of fading) feyLeaves(world, storyId, f);
  // A poison that asks for its saving throw as they finish a Long Rest (docs/rulebook.md R261), and then the day that
  // may have gone by with it, for whoever has something in them that goes by the day.
  if (kind === "long") settleNight(world, storyId, rest.people ?? []);
  settleDays(world, storyId);
  // And what rises out of a body that lies where they slept (docs/rulebook.md R273).
  settleRisen(world, storyId);
  return roll;
}

// ---- what the narrator is told ---------------------------------------------------------

const RESTING = `Resting
Nobody is rested by your words alone. A night's sleep, or an hour's quiet, mends people, brings their magic and their strength back and moves the clock, and the app does all of that when you call for it. Outside a fight, whenever people settle down to sleep, make camp for the night, or stop for an hour to catch their breath and see to their wounds, write up to the moment they have settled and stop there. Then call the rest tool, if you have one. If you have none, end your reply with one line of this form instead, alone on the last line:
<rest kind="long" who="Name, Other Name" hour="21:30" until="07:00" />
- kind: long for a night's rest of about eight hours, short for a stop of about an hour. A few minutes to breathe is neither, and needs no call.
- who: whoever rests, spelled exactly as in the cast. Leave it out when everybody here does.
- until: for a night, the hour they get up at in the story, by the same clock, when they mean to sleep on for longer than eight hours. A night begun early otherwise goes on to six in the morning.
- hour: the hour it is in the story as they settle, by the 24-hour clock, when your reply has moved on from the hour you were given. Otherwise leave it out.
- When the player says that they rest, let them. Do not put it off, talk them out of it, or break it with trouble of your own making.
- A rest is broken only when the story itself has given cause: a fight begins, somebody is hurt, somebody casts a spell that is more than a trick, or a night's sleep is given up for an hour's march or hard work. Write up to that, and call for the rest then with broken="fight", "harm", "spell" or "effort" and hours="3", the hours they had rested by then. When they lie down again afterwards, call for the rest as at first.
- Anything you write after the call is thrown away. Never call again for a rest a <dice> line has settled.
A dice line that begins "${REST_NAME.short}" or "${REST_NAME.long}" says who rested, and that the rest was finished. It is settled, and that time has gone by.
- Write the rest in a few lines and come out at its far end. The hour is later by as much as the rest took, and the light, the place and the people's needs have moved with it.
- Nothing broke it. Never write an attack, an alarm or anything else that would have cut it short; what happens next happens after it.
- Whoever the line says is healed is better for it, and before your reply the block named <hurt> says how everyone stands now. Someone the line does not name is as they were.
- A line that begins "Broken rest" says that it was cut short, and what it was still good for. A line that begins "Not rested" says why there was none: let the story show that in its own words, and that the hours have not gone by.`;

/** The rule book's standing part of the prompt: everything before it, and in a world played the Full way what a rest is. */
export function bookPartRest(world: WorldDb): string {
  const part = bookPartSpells(world);
  return getSetting(world).mode === "full" ? `${part}\n\n${RESTING}` : part;
}
