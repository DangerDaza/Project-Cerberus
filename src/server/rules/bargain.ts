// Evil's bargain: when something has gone wrong for the player's character, a
// way to have it undone, and a price for it that falls on somebody else.
//
//   1. It waits for a real loss. Evil's AI reads a tense reply and says what was
//      lost, with the words that show it. Code checks that those words are in
//      the story, and that the loss is a heavy one. Most of the time there is
//      none, and nothing is kept.
//   2. Two offers are made and shown. What each costs is made at the same
//      moment, so that it was always the price, and is kept sealed. No screen,
//      log or page holds it until the offer has been taken. Anything that would
//      say who pays is a reason to throw the offer out.
//      It can only fall on somebody of this story whom the player's character
//      knows, by the world's own record: the AI picks from that list, and code
//      throws out anyone who is not on it, or kin the record knows nothing of.
//   3. Once one is taken, its price is said. The narrator is told what was won
//      with the next reply, and a few replies later what it cost, to whom. The
//      reader of each reply says whether it was shown. What was not is told again.
//   4. An offer stands until the story goes on without an answer. After one, Evil
//      makes no other for a good while.
//   5. Everything belongs to the reply that showed the loss. Undo it, or swap it
//      for another version, and the offer goes with it.

import type { BargainNow } from "../../shared/rules.ts";
import { edited } from "../edited.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { Entry } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bondsIn } from "../links/bonds.ts";
import { deathsIn } from "../links/deaths.ts";
import { sentenceOf } from "../links/web.ts";
import { saysDead } from "./days.ts";
import { isOnlyEnemy } from "../../shared/enemies.ts";
import type { Dice } from "./heads.ts";

const OFFER = "bargain";
const PRICE = "bargain_price";
const LOOK = "bargain_look";
const ANSWER = "bargain_answer";
const GIVEN = "bargain_given";
const RESULT = "bargain_result";

/** Replies between one offer and the next. */
export const BARGAIN_REST = 12;
/** A reply this tense is always looked at, and one less tense only when the one before it was not. */
const TENSE = 5;
const STIRRED = 3;
/** How heavy a loss has to be, from 1 to 5. */
const HEAVY = 3;
/** The price falls due this many replies after what was won, by dice. */
const SOONEST = 1;
const LATEST = 3;
/** How often the narrator is told a thing that its replies do not show. */
const TELL_GAIN = 2;
const TELL_PRICE = 4;

const MAX_SAID = 170;
const MAX_EVENT = 400;

interface Offer {
  /** What is held out, as the player reads it. */
  gain: string;
  /** What becomes true, as the narrator is told it. */
  becomes: string;
  /** Whether the app itself gives the Hit Points back. */
  heals: boolean;
  whoId: number;
  who: string;
  /** What it costs, as the player reads it once it is taken. */
  price: string;
  /** The same, as the narrator is told it when it falls due. */
  event: string;
}

interface OfferBody {
  loss: string;
  gains: [string, string];
}

interface PriceBody {
  offers: [Offer, Offer];
  delay: number;
}

/** `healedBy` is the line that gave the Hit Points back. Undo takes that line away, and the whole bargain with it. */
type AnswerBody = { which: null } | ({ which: 0 | 1; loss: string; delay: number; healedBy: number | null } & Offer);
type Taken = Exclude<AnswerBody, { which: null }>;
type Part = "gain" | "price";

// ---- whether it is on ---------------------------------------------------------------

const SETTING = "heads.bargains";

/** On unless it was switched off. With the heads asleep, or Evil switched off, nothing is offered either. */
export const getBargains = (app: AppDb): boolean => app.getSetting<boolean>(SETTING, true) !== false;
export const setBargains = (app: AppDb, on: boolean): void => app.setSetting(SETTING, on);

// ---- where a story stands --------------------------------------------------------------

interface Course {
  /** The story's replies in order, by their turn. */
  at: Map<number, number>;
  last: number;
  offers: Entry<OfferBody>[];
  answers: Entry<AnswerBody>[];
  /** What was taken and is not over: still to be shown, or still to be paid. */
  taken: Entry<Taken> | null;
  owed: { entry: Entry<Taken>; part: Part; toldAt: number; heard: boolean } | null;
}

function courseOf(world: WorldDb, storyId: number): Course {
  const ledger = world.rules.open;
  const at = new Map(world.listTurns(storyId).map((t, i) => [t.id, i]));
  const offers = ledger.list<OfferBody>(OFFER, { storyId }).filter((e) => e.turnId !== null && at.has(e.turnId));
  const answers = ledger.list<AnswerBody>(ANSWER, { storyId }).filter((e) => e.turnId !== null && at.has(e.turnId));
  const newest = answers.filter((e): e is Entry<Taken> => e.body.which !== null && (e.body.healedBy === null || world.getMessage(e.body.healedBy)?.undone_at === null)).at(-1);
  let owed: Course["owed"] = null;
  if (newest) {
    const givens = ledger.list<{ part: Part }>(GIVEN, { storyId, refId: newest.id });
    const results = ledger.list<{ part: Part; shown: boolean }>(RESULT, { storyId, refId: newest.id });
    for (const [part, most] of [["gain", TELL_GAIN], ["price", TELL_PRICE]] as const) {
      const told = givens.filter((g) => g.body.part === part);
      const heard = results.filter((r) => r.body.part === part);
      if (heard.some((r) => r.body.shown)) continue;
      const latest = told.at(-1);
      const unheard = latest !== undefined && !heard.some((r) => r.turnId === latest.turnId);
      const toldAt = latest?.turnId == null ? -1 : (at.get(latest.turnId) ?? -1);
      // Told as often as it may be, and its last reply has been read or left behind: it is let go.
      if (told.length >= most && (!unheard || toldAt < at.size - 1)) continue;
      // Nothing more can be asked of the dead, or of somebody taken out of the world.
      if (part === "price" && !latest && !alive(world, storyId, newest.body.whoId)) continue;
      owed = { entry: newest, part, toldAt, heard: !unheard };
      break;
    }
  }
  return { at, last: at.size - 1, offers, answers, taken: newest ?? null, owed };
}

/** Whether something taken has yet to be shown or paid. Until then the heads bring in nothing of their own. */
export function bargainOwed(world: WorldDb, storyId: number): boolean {
  return courseOf(world, storyId).owed !== null;
}

/** How tense a reply was: as set by hand, or as its reader judged it. */
function tensionOf(world: WorldDb, storyId: number, turnId: number): number | null {
  const last = (kind: string): number | undefined => world.rules.open.list<{ score: number }>(kind, { storyId, turnId }).at(-1)?.body.score;
  return last("tension_fix") ?? last("tension") ?? null;
}

/** The offer that stands now, unanswered: the one made on the newest reply. */
function standing(c: Course): Entry<OfferBody> | null {
  const offer = c.offers.at(-1);
  if (!offer || c.at.get(offer.turnId!) !== c.last || c.answers.some((a) => a.refId === offer.id)) return null;
  return offer;
}

/** What the screen may know: never that there is a price in particular, nor whose, before it is taken. */
export function bargainNow(world: WorldDb, storyId: number, on: boolean): BargainNow {
  const c = courseOf(world, storyId);
  const offer = on ? standing(c) : null;
  const entry = c.taken;
  return {
    on,
    offer: offer ? { id: offer.id, loss: offer.body.loss, offers: offer.body.gains } : null,
    taken: entry ? { loss: entry.body.loss, gain: entry.body.gain, price: entry.body.price, paid: c.owed === null } : null,
  };
}

// ---- whether Evil looks -------------------------------------------------------------------

/**
 * Whether this reply is worth asking Evil about. A quiet one is not. While an
 * offer stands, is owed or is fresh in the story, neither is any other.
 */
export function mayLook(world: WorldDb, storyId: number, turnId: number, down = false): boolean {
  const c = courseOf(world, storyId);
  const at = c.at.get(turnId);
  // The opening has nothing to lose yet, and a reply the story has moved on from is past offering.
  if (at === undefined || at !== c.last || at === 0 || c.owed || c.answers.some((a) => a.turnId === turnId)) return false;
  const before = c.offers.at(-1);
  if (before && at - c.at.get(before.turnId!)! < BARGAIN_REST) return false;
  // Lying at no Hit Points is a loss whatever the reader of the reply made of it.
  if (down) return true;
  const score = tensionOf(world, storyId, turnId);
  if (score === null || score < STIRRED) return false;
  if (score >= TENSE) return true;
  // Evil is shown the last two replies, so looking at every other one misses nothing.
  return !world.rules.open.list(LOOK, { storyId }).some((l) => l.turnId !== null && c.at.get(l.turnId) === at - 1);
}

export function recordLook(world: WorldDb, storyId: number, turnId: number): void {
  if (world.rules.open.list(LOOK, { storyId, turnId }).length === 0) world.rules.open.add({ kind: LOOK, storyId, turnId, body: {} });
}

// ---- what Evil is asked --------------------------------------------------------------------

export interface BargainAsk {
  scene: { place: string; when: string };
  playerName: string;
  present: string[];
  /** Everyone a price may fall on. */
  others: Payer[];
  passage: string;
  /** Set when the app counts Hit Points and the character has lost some. */
  hurt: { hp: number; max: number } | null;
}

/** Somebody of the story whom the player's character knows. */
export interface Payer {
  id: number;
  name: string;
  /** What the world's own record says they are to the player's character. Empty when it says nothing. */
  tie: string;
  /** What their own card says of them, in short. */
  about: string;
}

function alive(world: WorldDb, storyId: number, id: number): boolean {
  const person = world.getPerson(id);
  if (!person || deathsIn(world, storyId).some((d) => d.personId === id)) return false;
  return !world.memory.listFacts({ storyId }).some((f) => f.live && !f.removed && !f.ended && f.saidById === null && saysDead(f.text, person.name));
}

/** Ties that make someone's harm no price at all. */
const NO_LOSS = new Set(["enemy", "fears", "distrusts"]);

/**
 * Everyone a price may fall on: people who have shared a scene of this story
 * with the player's character, or whom the world's record ties to them. Never
 * the character, an enemy, or the dead. Nobody is ever made up for it.
 */
export function whoPays(world: WorldDb, storyId: number): Payer[] {
  const player = world.getStory(storyId)?.player_id;
  if (player === undefined) return [];
  const ties = new Map<number, string[]>();
  const against = new Set<number>();
  for (const b of bondsIn(world, storyId)) {
    if (b.type !== "TIE" || (b.from.id !== player && b.to.id !== player)) continue;
    const other = b.from.id === player ? b.to.id : b.from.id;
    if (NO_LOSS.has(b.kind)) against.add(other);
    else ties.set(other, [...(ties.get(other) ?? []), sentenceOf(b)]);
  }
  return [...new Set([...ties.keys(), ...world.storyCastIds(storyId)])].flatMap((id) => {
    const p = world.getPerson(id);
    if (!p || id === player || against.has(id) || isOnlyEnemy(p) || !alive(world, storyId, id)) return [];
    return [{ id, name: p.name, tie: (ties.get(id) ?? []).join(" "), about: p.summary.replace(/\s+/g, " ").slice(0, 160) }];
  });
}

export const BARGAIN_RULES_LABEL = "Evil's bargain";

export const BARGAIN_RULES = `You are Evil, one of the heads behind a long-running story. When something has gone badly wrong for the player's character, you come out of the smoke and hold out two ways to have it back. Each has a terrible price. The price is never theirs to pay. Somebody else pays it, and they learn that only after they have chosen.

You are given where the story stands, who is in it and the newest passage. First decide whether the player's character has just lost something in that passage. If they have, make the two offers.

# What counts as a loss

Something that had been theirs is gone, or went against them, and the passage shows it happening to them: they were knocked out or badly hurt, lost a bet or a fight, were left by someone they love, were robbed, arrested, cast out, betrayed, or saw a plan they had staked something on come to nothing.

A threat is not a loss. Neither is an argument still going on, a small setback, bad news about strangers, or something they gave up by their own choice. Say how heavy it is in "weight", from 1 to 5: 1 is a nuisance, 3 is something they will still feel tomorrow, 5 is among the worst things that could happen to them. When nothing was lost, answer {"lost":null} and nothing more. That is the usual answer.

# The two offers

- Each undoes the loss, or makes it good, in its own way. They have to be a hard choice between two different things: to have it undone, or to come out ahead of whoever did it; to have it back, or to stop wanting it.
- "gain" is what the player reads, spoken to them as "you". One or two short, plain, sure sentences, at most 25 words together. It says what they get and nothing else. Never hint that it costs anything, and never name the one who pays.
- "becomes" says the same for the storyteller, with names, as something that now simply is so: one sentence that can be shown in the next few minutes of the story.
- It may bend what is possible, as a bargain does. It may not undo the whole scene, bring back the dead, or decide what the player's character says, does or feels.

# The price

- It falls on one person from the list "Who the player's character knows", written in "who" exactly as it is there. Never on the player's character. Choose whoever it would hurt them most to have harmed: the one who helps them, the one they love, the one who trusted them. Never whoever did this to them, and nobody they would be glad to see hurt: that would be a gift and no price. Give the two offers different people if you can. Call them by name. Say what they are to the player's character only if the list says so: if it gives them no brother, they have none.
- It is terrible and it lasts: a leg broken so that it will never be right, a child's face forgotten, a livelihood burned, a name ruined. Let the two be of different kinds. A maimed body is the easy one, so at most one of them is that; the other takes a home, a name, a trade, a memory, a love, a freedom. Never a crushed or ruined hand. Not a death, and nothing sexual. It should answer the gain it pays for, as if it had been taken from one to give to the other: a body mended, a body broken.
- "price" is what the player reads once they have chosen: one or two short, flat sentences, at most 30 words together, that say who and what. No sorrow and no moral.
- "event" says the same for the storyteller: the one thing that happens, in the next hour of the story, to that person, with the plain cause that an onlooker would see. If they are not in the scene, say how it reaches it. Nobody in the story knows why it happened.

# Your answer

One JSON object and nothing else:
{"lost":{"what":"You were knocked out.","weight":4,"quote":"..."},"offers":[{"gain":"...","becomes":"...","who":"...","price":"...","event":"..."},{"gain":"...","becomes":"...","who":"...","price":"...","event":"..."}]}

"what" names the loss in at most ten words, spoken to the player. "quote" is the words of the passage that show it, copied exactly, at most 25 of them.`;

const HEALING = `The app counts this character's Hit Points. An offer that makes their body whole carries "heals": true, and the app then gives all of their Hit Points back. Exactly one of the two offers may do so, and only when being hurt is the loss.`;

export function buildBargainPrompt(ask: BargainAsk): Prompt {
  const sections = [
    `# Where the story stands\nPlace: ${ask.scene.place.trim() || "not given"}. Time: ${ask.scene.when || "not given"}.\nPresent: ${ask.present.map((n) => (n === ask.playerName ? `${n} (the player's character)` : n)).join(", ") || "nobody"}.`,
    `# Who the player's character knows\n${ask.others.map((p) => `- ${p.name}${p.about ? `: ${p.about}` : ""}${p.tie ? ` (${p.tie})` : ""}`).join("\n")}`,
    ask.hurt ? `# Hit Points\n${ask.playerName} has ${ask.hurt.hp} of ${ask.hurt.max}. ${HEALING}` : "",
    `# The newest passage\n${ask.passage}`,
  ];
  return {
    system: [{ label: BARGAIN_RULES_LABEL, text: edited("bargain", BARGAIN_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The moment", text: sections.filter(Boolean).join("\n\n") }] }],
  };
}

// ---- what code makes of the answer -----------------------------------------------------------

export interface Made {
  loss: string;
  offers: [Offer, Offer];
}

const flat = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const plain = (v: string): string => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const COMMON = new Set(["the", "old", "young", "little", "big", "mrs", "miss", "sir", "lady", "lord", "aunt", "uncle", "captain", "father", "mother", "sister", "brother", "man", "woman", "of"]);
const wordsOf = (name: string): string[] => plain(name).split(" ").filter((w) => w.length > 2 && !COMMON.has(w));
/** The words of a name that mean this person and nobody else asked about: not "captain", and not a family's shared name. */
function own(name: string, ask: BargainAsk): string[] {
  const others = new Set([ask.playerName, ...ask.others.map((p) => p.name)].filter((n) => n !== name).flatMap(wordsOf));
  return wordsOf(name).filter((w) => !others.has(w));
}
const says = (text: string, name: string, ask: BargainAsk): boolean => {
  const t = ` ${plain(text)} `;
  return t.includes(` ${plain(name)} `) || own(name, ask).some((w) => t.includes(` ${w} `));
};
/** The person meant by a name: the whole name, or a part of it that only one of them has. A word that is not theirs makes it somebody else. */
function meant(name: string, ask: BargainAsk): Payer | null {
  const whole = ask.others.filter((p) => plain(p.name) === plain(name));
  if (whole.length > 0) return whole.length === 1 ? whole[0]! : null;
  const said = wordsOf(name);
  const some = ask.others.filter((p) => said.every((w) => wordsOf(p.name).includes(w)) && own(p.name, ask).some((w) => said.includes(w)));
  return some.length === 1 ? some[0]! : null;
}
const KIN = /\byour (?:\w+ )?(brother|sister|mother|father|mum|mom|dad|son|daughter|child|wife|husband|cousin|aunt|uncle|nephew|niece|grandmother|grandfather|girlfriend|boyfriend|fiancee?|fiancée?)(?![\p{L}])/giu;
/** Whether a text gives the player's character kin that the record of this person knows nothing of. */
const madeUpKin = (text: string, p: Payer): boolean => [...text.matchAll(KIN)].some((m) => !` ${plain(`${p.tie} ${p.about}`)} `.includes(` ${m[1]!.toLowerCase()} `));
/** Words that would give away, before the choice, that a thing costs something. */
const COSTS = /\b(?:prices?|costs?|pays?|paid|in return|in exchange|someone else|somebody else|instead of you)\b/i;

/**
 * Reads Evil's answer. Null when nothing was lost, or when anything in it
 * does not hold: words that are not in the story, a price that falls on
 * nobody known or on the player, an offer that gives its price away.
 */
export function readBargain(answer: string, ask: BargainAsk): Made | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: { lost?: unknown; offers?: unknown };
  try {
    raw = JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")) as typeof raw;
  } catch {
    return null;
  }
  const lost = raw.lost as Record<string, unknown> | null | undefined;
  if (typeof lost !== "object" || lost === null || !Array.isArray(raw.offers) || raw.offers.length < 2) return null;
  const loss = flat(lost.what);
  const quote = plain(flat(lost.quote));
  if (!loss || loss.length > 120 || !(Number(lost.weight) >= HEAVY)) return null;
  if (quote.length < 8 || !` ${plain(ask.passage)} `.includes(` ${quote} `)) return null;
  const offers: Offer[] = [];
  for (const item of raw.offers.slice(0, 2)) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const payer = meant(flat(o.who), ask);
    if (!payer) return null;
    const who = payer.name;
    const offer = { gain: flat(o.gain), becomes: flat(o.becomes), heals: o.heals === true && ask.hurt !== null && !offers.some((x) => x.heals), whoId: payer.id, who, price: flat(o.price), event: flat(o.event) };
    if (!offer.gain || !offer.becomes || !offer.price || !offer.event) return null;
    if (offer.gain.length > MAX_SAID || offer.price.length > MAX_SAID + 30 || offer.event.length > MAX_EVENT || offer.becomes.length > MAX_EVENT) return null;
    if (COSTS.test(offer.gain) || COSTS.test(loss)) return null;
    if (!says(offer.price, who, ask) || !says(offer.event, who, ask) || says(offer.gain, who, ask)) return null;
    if (madeUpKin(offer.price, payer) || madeUpKin(offer.event, payer)) return null;
    offers.push(offer);
  }
  if (plain(offers[0]!.gain) === plain(offers[1]!.gain)) return null;
  return { loss, offers: offers as [Offer, Offer] };
}

/** Writes an offer down: what may be seen in the open, and what it costs sealed. */
export function recordOffer(world: WorldDb, at: { storyId: number; turnId: number; runId: number }, made: Made, dice: Dice): number {
  const id = world.rules.open.add({ kind: OFFER, ...at, body: { loss: made.loss, gains: [made.offers[0].gain, made.offers[1].gain] } satisfies OfferBody });
  world.rules.all.add({ kind: PRICE, ...at, refId: id, sealed: true, body: { offers: made.offers, delay: SOONEST + dice(LATEST - SOONEST + 1) } satisfies PriceBody });
  return id;
}

// ---- answering ----------------------------------------------------------------------------------

/** Takes one of the two, or with null neither. What was taken is answered whole: from here on its price is no secret. */
export function answerBargain(world: WorldDb, storyId: number, id: number, which: 0 | 1 | null, /** Gives the Hit Points back, and says which line did. */ heal: () => number | null): { price: string } | null {
  const offer = standing(courseOf(world, storyId));
  if (!offer || offer.id !== id) throw new UserError("That offer no longer stands.", 409);
  const at = { storyId, turnId: offer.turnId, refId: id };
  if (which === null) {
    world.rules.open.add({ kind: ANSWER, ...at, body: { which } satisfies AnswerBody });
    return null;
  }
  const sealed = world.rules.all.list<PriceBody>(PRICE, { storyId, refId: id }).at(-1)?.body;
  if (!sealed) throw new UserError("That offer no longer stands.", 409);
  const taken = sealed.offers[which];
  world.rules.open.add({ kind: ANSWER, ...at, body: { which, loss: offer.body.loss, delay: sealed.delay, healedBy: taken.heals ? heal() : null, ...taken } satisfies AnswerBody });
  return { price: taken.price };
}

/** Whether an offer made on the newest reply was taken: that reply then stands, or its words could be changed under what was won. */
export function bargainStruck(world: WorldDb, storyId: number): boolean {
  const c = courseOf(world, storyId);
  return c.answers.some((a) => a.id === c.taken?.id && c.at.get(a.turnId!) === c.last);
}

// ---- telling the narrator --------------------------------------------------------------------------

export interface BargainLine {
  answerId: number;
  part: Part;
  /** The block the narrator is given. It is the one the heads use, so the narrator's own rules for it hold. */
  text: string;
  /** What is to be shown, alone, for whoever reads the reply. */
  idea: string;
}

function lineOf(world: WorldDb, storyId: number, entry: Entry<Taken>, part: Part): BargainLine {
  const story = world.getStory(storyId);
  const player = (story && world.getPerson(story.player_id)?.name) || "The player's character";
  const b = entry.body;
  const idea = part === "gain" ? b.becomes : b.event;
  const rests =
    part === "gain"
      ? `${player} struck a bargain with something that came out of the smoke, over this: ${b.loss} Nobody else saw it, and nobody can say how this came about.`
      : `It is the price of the bargain ${player} struck. It is bad, it lasts, and it happens on the page and not as a hint. Only ${player} could guess why.`;
  return { answerId: entry.id, part, idea, text: `<happens>\nThis happens in this reply: ${idea}\nIt rests on this, which is true: ${rests}\n</happens>` };
}

/**
 * What of a bargain the narrator is to bring into the reply of this turn, if
 * anything. Another version of the same reply is told the same again.
 */
export function bargainFor(world: WorldDb, storyId: number, turnId: number): BargainLine | null {
  const before = world.rules.open.list<{ part: Part }>(GIVEN, { storyId, turnId }).at(-1);
  if (before?.refId != null) {
    const entry = world.rules.open.get<Taken>(before.refId, ANSWER);
    return entry?.live ? lineOf(world, storyId, entry, before.body.part) : null;
  }
  const c = courseOf(world, storyId);
  const at = c.at.get(turnId);
  if (!c.owed || at === undefined) return null;
  const { entry, part, toldAt, heard } = c.owed;
  const since = at - c.at.get(entry.turnId!)!;
  // Told with the reply just before this one, and nobody has read that one yet: it may well be in it.
  if (since < 1 || (!heard && toldAt === at - 1)) return null;
  if (part === "price" && since < 1 + entry.body.delay) return null;
  return lineOf(world, storyId, entry, part);
}

export function recordBargainGiven(world: WorldDb, storyId: number, turnId: number, line: BargainLine): void {
  if (world.rules.open.list(GIVEN, { storyId, turnId }).some((g) => g.refId === line.answerId)) return;
  world.rules.open.add({ kind: GIVEN, storyId, turnId, refId: line.answerId, body: { part: line.part } });
}

/** What of a bargain the reply of this turn was to show, for whoever reads it. */
export function bargainAsked(world: WorldDb, storyId: number, turnId: number): { answerId: number; part: Part; idea: string } | null {
  const given = world.rules.open.list<{ part: Part }>(GIVEN, { storyId, turnId }).at(-1);
  const entry = given?.refId == null ? undefined : world.rules.open.get<Taken>(given.refId, ANSWER);
  return given && entry?.live ? { answerId: entry.id, part: given.body.part, idea: given.body.part === "gain" ? entry.body.becomes : entry.body.event } : null;
}

/** Whether the reply showed it. Belongs to that reading of the reply. */
export function recordBargainResult(world: WorldDb, r: { storyId: number; turnId: number; runId: number; answerId: number; part: Part; shown: boolean; quote: string }): void {
  world.rules.open.add({ kind: RESULT, storyId: r.storyId, turnId: r.turnId, runId: r.runId, refId: r.answerId, body: { part: r.part, shown: r.shown, quote: r.quote } });
}

/** The replies that showed a part of a bargain, with the words that did, for the story to draw in Evil's colour. */
export function bargainShownIn(world: WorldDb, storyId: number): { turnId: number; eventId: number; head: "evil"; quote: string }[] {
  const ledger = world.rules.open;
  const taken = new Set(ledger.list(ANSWER, { storyId }).map((a) => a.id));
  return ledger
    .list<{ shown: boolean; quote: string }>(RESULT, { storyId })
    .flatMap((r) => (r.body.shown && r.body.quote && r.turnId !== null && r.refId !== null && taken.has(r.refId) ? [{ turnId: r.turnId, eventId: r.refId, head: "evil" as const, quote: r.body.quote }] : []));
}
