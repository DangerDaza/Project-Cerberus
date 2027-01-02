// Every die the rule book throws goes through here, so that a line can keep
// which dice it was made of and whose they were, and be made again with one of
// them thrown anew: Heroic Inspiration (character-creation and
// playing-the-game: "you can expend it to reroll any die immediately after
// rolling it, and you must use the new roll").
//
// A line is made in one go, from beginRoll to writeRoll, and nothing waits in
// between, so one tape is all that is ever open.
//
// The tape also keeps each attack roll, check and saving throw of the line and
// how it came out, so that one that failed can be mended: a Bardic Inspiration
// die added to it, or the saving throw made again (src/shared/rulebook-mend.ts).

import { settleInks } from "./ink.ts";
import { settleSplits } from "./split.ts";
import { settleWasted } from "./curses.ts";
import { limpDrops } from "./drops.ts";
import { settleSwallows } from "./swallow.ts";
import { settlePossessions } from "./possess.ts";
import { settleWards } from "./wards.ts";
import { settleMinds } from "./mind.ts";
import { INSPIRATION } from "../../shared/rulebook-classes.ts";
import { boardOf, shovedBy } from "../../shared/rulebook-board.ts";
import { againWords, type Rolled, type Tape } from "../../shared/rulebook-inspire.ts";
import { defiesSays, mendWords, type Mended, type Tested } from "../../shared/rulebook-mend.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { MessageRow, WorldDb } from "../db/worlddb.ts";
import { endCards, healedCards } from "./cards.ts";
import { bookDice } from "./light.ts";
import { mendersNow } from "./menders.ts";
import { lastingNow, linesNow } from "./stance.ts";
import { clingersOf } from "../../shared/rulebook-clings.ts";
import { usesNow } from "./used.ts";
import { answersNow, theirChoice } from "./answer.ts";
import { settleAreas } from "./zones.ts";
import { settleBursts } from "./traits.ts";
import { settleBeads } from "./bead.ts";
import { settleFalls } from "./height.ts";
import { settleLights } from "./lamps.ts";
import { settleHolds } from "./hold.ts";
import { settleTrueForms } from "./trueform.ts";
import { roomsNow, settleShapes } from "./reshape.ts";
import { settleDoused } from "./water.ts";
import { chained, chainedSays } from "../../shared/rulebook-spills.ts";

let open: { did: Tape["did"]; request: unknown; dice: Rolled[]; tests: Tested[]; once?: true } | null = null;
/** How many attack rolls, checks and saving throws the line being made has thrown so far, tape or none. */
let rolls = 0;
/** While a line is made again with one of its rolls mended: which, and with what. `made` is known once that roll is thrown. */
let mending: (Omit<Mended, "made"> & { made?: boolean }) | null = null;
/** While a line is made again: the dice it had, and who spent their Heroic Inspiration on it to throw one of them anew. */
let again: { dice: Rolled[]; by?: { personId: number; who: string; was: number; sides: number; now: number } } | null = null;
/** The Heroic Inspiration spent on a line before it was mended, which the line made again still says. */
let carried: DiceRoll["inspired"];
/** Whether what a mending costs is taken only when the roll succeeds after all. */
let ifMade = false;
/**
 * While the roll a mending makes again with Advantage is thrown: whose it is. Every d20 of that roll is thrown now,
 * since it may take more of them than it did, or fewer, and none of the line's other dice may slip into their place.
 */
let anew: number | null = null;
/** Who failed a saving throw of the line being made and succeeded instead, and with what (legends.ts). */
let defied: { personId: number; act: string; what: string }[] = [];

/** Somebody fails a saving throw of the line being made, and succeeds instead. */
export const defying = (personId: number, act: string, what: string): void => void defied.push({ personId, act, what });
/** How often they have done so on that line already. */
export const defiedSoFar = (personId: number): number => defied.filter((d) => d.personId === personId).length;

/** A line of dice begins: what was asked for, as it was asked. `once`: nothing of it is thrown again or mended, though an enemy can answer it. */
export function beginRoll(did: Tape["did"], request: unknown, how: { once?: boolean } = {}): void {
  open = { did, request, dice: [], tests: [], ...(how.once ? { once: true as const } : {}) };
  rolls = 0;
  defied = [];
}

/** The dice of the newest line, kept for as long as an enemy can still answer it (answer.ts; docs/rulebook.md R231), whether or not the line keeps them. */
let newest: { id: number; tape: Tape } | null = null;
export const tapeOf = (id: number): Tape | undefined => (newest?.id === id ? newest.tape : undefined);

/** A line that is made once and stays as it is. */
export function noTape(): void {
  open = null;
}

/** The dice of the line being made, as they fell so far: what an attack keeps to be made again for a Reaction's answer (attack.ts). */
export const diceSoFar = (): readonly Rolled[] => open?.dice ?? [];

function thrown(who: number, sides: number, fresh: () => number): number {
  // Made again, a line takes the dice it had, each to whoever threw it. One it did not have before is thrown now.
  const at = again && !(anew === who && sides === 20) ? again.dice.findIndex((d) => d.who === who && d.sides === sides) : -1;
  const n = at >= 0 ? again!.dice.splice(at, 1)[0]!.n : fresh();
  open?.dice.push({ who, sides, n });
  return n;
}
/** Someone's d20. */
export const d20Of = (who: number): number => thrown(who, 20, () => bookDice.d20());
/** Any other die of theirs. */
export const dieOf = (who: number, sides: number): number => thrown(who, sides, () => bookDice.die(sides));

/**
 * An attack roll, a check or a saving throw of someone's begins. Answers what
 * is added to it because the line is made again to mend it, or nothing.
 */
export function rollBegins(who: number): { plus: number; why: string; /** The new roll has Advantage. */ better?: true; /** It is a success, whatever is thrown. */ makes?: true } | null {
  const at = rolls++;
  if (!mending || mending.test !== at || mending.personId !== who) return null;
  const m = mending;
  if (m.makes) return { plus: 0, why: `${m.name}: they succeed instead.`, makes: true };
  if (m.better) {
    anew = who;
    return { plus: m.plus, why: `${m.name}: the roll is made again, and the new roll has Advantage.`, better: true };
  }
  return { plus: m.plus, why: m.die && m.spoils ? `${m.name}: ${m.die.n} less, ${m.die.count ?? 1}d${m.die.sides}${m.from ? ` from ${m.from}` : ""}.` : m.die ? `${m.name}: ${m.die.n} more, ${(m.die.count ?? 1) > 1 ? `${m.die.count}d` : "a d"}${m.die.sides}${m.from ? ` given by ${m.from}` : ""}.` : m.plus ? `${m.name}: ${m.plus} more${m.anew ? ", and the roll is made again" : ""}.` : `${m.name}: the roll is made again.` };
}

/** How that roll came out. `from`: how many dice the line had before it. */
export function rollEnds(t: Omit<Tested, "at" | "count">, from: number): void {
  if (mending && mending.test === rolls - 1 && mending.personId === t.who) mending.made = t.ok;
  anew = null;
  open?.tests.push({ ...t, at: from, count: open.dice.length - from });
}

/** Writes the line into the story, with its dice when somebody could still throw one of them again or mend a roll of theirs that failed. */
export function writeRoll(world: WorldDb, line: { storyId: number; sceneId: number; text: string; data: DiceRoll }): MessageRow {
  const made = open;
  open = null;
  const stood = defied;
  defied = [];
  const by = again?.by ?? carried;
  // The line a mending is for is the first one made again. A roll that was mended stands as it is now: the moment
  // right after its dice fell has passed, so nothing of the line is thrown again or mended twice.
  const was = mending;
  mending = null;
  let mended: Mended | null = null;
  if (was && was.made !== undefined) {
    const { spent, made: ok, ...rest } = was;
    mended = { ...rest, made: ok, ...(spent && (ok || !ifMade) ? { spent } : {}) };
  }
  const could =
    !mended &&
    !!made &&
    !made.once &&
    ([...new Set(made.dice.map((d) => d.who))].some((who) => who !== by?.personId && inspired(world, line.storyId, who)) ||
      [...new Set(made.tests.filter((t) => !t.ok).map((t) => t.who))].some((who) => mendersNow(world, line.storyId, who).some((m) => m.makes || made.tests.some((t) => !t.ok && t.who === who && t.count > 0))) ||
      [...new Set(made.tests.filter((t) => t.ok && !t.flat && t.count > 0).map((t) => t.who))].some((who) => mendersNow(world, line.storyId, who, { spoils: true }).length > 0));
  // In a fight on a map, whoever the line drives off or draws near stands somewhere else after it (docs/rulebook.md R131).
  // A hunting trap's chain lets nobody be driven farther than its three feet, which is less than a square (docs/rulebook.md R238).
  const chains = (line.data.away ?? []).filter((a) => (a.feet !== undefined || a.near !== undefined) && chained(lastingNow(world, line.storyId), a.personId));
  const { away: driven, ...still } = line.data;
  const gone = (driven ?? []).filter((a) => !chains.includes(a));
  const does: DiceRoll = chains.length > 0 ? { ...still, ...(gone.length > 0 ? { away: gone } : {}) } : line.data;
  // Whoever it leaves Unconscious lets go of what they hold (docs/rulebook.md R280).
  const limp = limpDrops(world, line.storyId, line.data);
  const moves = !does.board?.stands && (does.away?.length || does.attack?.mastery?.name === "Push");
  const shoved = moves ? shovedBy(boardOf(linesNow(world, line.storyId)), does, (id) => clingersOf(lastingNow(world, line.storyId), id).map((g) => g.by)) : [];
  const healed = healedCards(world, line.storyId, line.data);
  const tape: Tape | undefined = made ? { did: made.did, request: made.request, dice: made.dice, ...(made.tests.length > 0 ? { tests: made.tests } : {}) } : undefined;
  const data: DiceRoll = {
    ...does,
    ...(healed.length > 0 ? { cards: [...new Set([...(line.data.cards ?? []), ...healed.map((h) => h.id)])] } : {}),
    ...(shoved.length > 0 ? { board: { ...line.data.board, stands: shoved } } : {}),
    ...(limp.gives.length > 0 ? { gives: [...(does.gives ?? []), ...limp.gives] } : {}),
    ...(limp.lifts.length > 0 ? { lifts: [...(does.lifts ?? []), ...limp.lifts] } : {}),
    ...(by ? { inspired: by } : {}),
    ...(mended ? { mended } : {}),
    ...(stood.length > 0 ? { defied: stood.map(({ personId, act }) => ({ personId, act })) } : {}),
    ...(tape && !made?.once && (could || line.data.waits) ? { tape } : {}),
  };
  const text = [line.text, ...limp.says, ...[...new Set(chains.map((a) => a.personId))].map((id) => chainedSays(world.getPerson(id)?.name ?? "")), ...(by ? [againWords(by)] : []), ...stood.map((d) => defiesSays(d.act, world.getPerson(d.personId)?.name ?? "", d.what)), ...(mended ? [mendWords(mended)] : []), ...healed.map((h) => `${h.who} is no longer Hurt.`)].join(" ");
  const row = world.addMessage({ storyId: line.storyId, sceneId: line.sceneId, turnId: null, role: "event", kind: "dice", text, data });
  // The cards the line says it ended are ended as it is written, and as its doing, so that taking it back finds them.
  endCards(world, row);
  // Whoever it drove into a spell's area is in it now (docs/rulebook.md R132). A blow that a Reaction can still answer
  // waits for that first, since answered it may drive nobody anywhere: the turn settles it as it goes on (fight.ts).
  // So does one that an enemy is about to turn aside by itself, or a spell it is about to answer (docs/rulebook.md R230, R231).
  newest = tape ? { id: row.id, tape } : null;
  const turned = theirChoice(world, line.storyId, { id: row.id, roll: tape ? { ...data, tape } : data })?.before === true;
  if ((shoved.length > 0 || (line.data.use && (line.data.board?.stands?.length || line.data.gives?.some((g) => g.what === "possessed")))) && !turned && !answersNow(world, line.storyId)) settleAreas(world, line.storyId);
  // Whoever the line made another size takes up as much of the map (docs/rulebook.md R291).
  const rooms = roomsNow(world, line.storyId);
  if (rooms.length > 0) world.setMessageData(row.id, { ...data, board: { ...data.board, stands: [...(data.board?.stands ?? []).filter((s) => !rooms.some((x) => x.personId === s.personId)), ...rooms] } });
  // An ooze it got at comes apart (docs/rulebook.md R233).
  if (!turned && !answersNow(world, line.storyId)) settleSplits(world, line.storyId);
  // An octopus it hurt under water lets out its ink (docs/rulebook.md R287).
  if (!turned && !answersNow(world, line.storyId)) settleInks(world, line.storyId);
  // Whoever has nothing left of their Hit Point maximum dies of it (docs/rulebook.md R261).
  if (!turned) settleWasted(world, line.storyId, line.data);
  // The bead of a Delayed Blast Fireball whose spell the line ended explodes (docs/rulebook.md R154), once nothing of
  // the line can keep the spell after all.
  if (!could && !turned && !answersNow(world, line.storyId)) {
    // Whoever it left unable to act holds no spell any longer (R242), and so what follows a spell's end comes after it.
    settleHolds(world, line.storyId);
    // Whoever a moonbeam shows as they are loses any other shape (R292).
    settleTrueForms(world, line.storyId);
    // Whoever a spell had made something else of has their own shape again once it is over (R289).
    settleShapes(world, line.storyId);
    // Magical Darkness and the light of a spell end one another where they meet (R245).
    settleLights(world, line.storyId);
    // What a ward answers a blow with (R168, R169).
    settleWards(world, line.storyId);
    settleBeads(world, line.storyId);
    // And whoever bursts as they die does it (R239).
    settleBursts(world, line.storyId);
    // And whoever a spell held up in the air falls when the line ended it (R159).
    settleFalls(world, line.storyId);
    // And whoever burns and is under water now burns no longer (R284).
    settleDoused(world, line.storyId);
    // And whoever a Dominate holds makes its saving throw again when the line hurt them (R163).
    settleMinds(world, line.storyId);
    // And whoever lies in something dead, or in something that has another shape now, comes out of it (R234).
    settleSwallows(world, line.storyId);
    // And whoever is in a body that has dropped comes out of it (R276).
    settlePossessions(world, line.storyId);
  }
  return row;
}

/** Rolls that are none of the line being made, or made again, at the moment. */
export function apart<T>(roll: () => T): T {
  const kept = { open, rolls, mending, again, carried, ifMade, anew, defied };
  [open, mending, again, carried, ifMade, anew, defied] = [null, null, null, undefined, false, null, []];
  try {
    return roll();
  } finally {
    ({ open, rolls, mending, again, carried, ifMade, anew, defied } = kept);
  }
}

/** Whether someone has Heroic Inspiration to spend now. */
export function inspired(world: WorldDb, storyId: number, personId: number): boolean {
  const now = usesNow(world, storyId, personId);
  const max = now?.resources.find((r) => r.id === INSPIRATION)?.max ?? 0;
  return !!now && (now.state.spent[INSPIRATION] ?? 0) < max;
}

/** Makes a line again with these dice in place of new ones. */
export function withDice<T>(dice: Rolled[], by: NonNullable<typeof again>["by"], make: () => T): T {
  again = { dice, by };
  try {
    return make();
  } finally {
    again = null;
    open = null;
  }
}

/**
 * Makes a line again with one of its rolls mended. The line is written with how
 * it was mended, and with the Heroic Inspiration that was spent on it before.
 * `ifMade`: what it costs is taken only when the roll succeeds after all.
 */
export function withMend<T>(m: Omit<Mended, "made">, opts: { dice?: Rolled[]; inspired?: DiceRoll["inspired"]; ifMade?: boolean }, make: () => T): T {
  mending = { ...m };
  ifMade = opts.ifMade === true;
  carried = opts.inspired;
  if (opts.dice) again = { dice: opts.dice };
  rolls = 0;
  try {
    return make();
  } finally {
    mending = null;
    carried = undefined;
    ifMade = false;
    anew = null;
    if (opts.dice) again = null;
    open = null;
  }
}
