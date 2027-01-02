// A Reaction that answers what has just been done to somebody, the server
// half (src/shared/rulebook-answers.ts, docs/rulebook.md R70, and R148 for
// the table every one of them is a row of, src/shared/rulebook-reactions.ts).
//
// What can be answered is the newest line of the story, in a fight: an attack
// that landed or a spell that was cast, by an enemy on its turn, which nothing
// has followed. The app's own play of an enemy's turn stops there (fight.ts),
// and the fight's screen offers what there is. A Reaction that comes before
// what it answers takes that line back, writes its own line (a Shield cast, a
// feature used: each spends the Reaction and whatever else it costs, by the
// same code as at any other time), and makes the same attack or spell again
// with the same dice and the answer in it. One that comes after leaves the
// line as it is. All of it in one go: when the Reaction is refused after all,
// nothing has changed.

import { ANSWER_IDS, withDie, type Drawn, type AnswerChoice, type AnswerId, type AnswerOffer, type HitAnswer } from "../../shared/rulebook-answers.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { OWN, ownAnswerUses } from "../../shared/rulebook-subplay.ts";
import { classStateOf, type UseRoll } from "../../shared/rulebook-classes.ts";
import { abilityModifier, bookCondition } from "../../shared/rulebook-play.ts";
import { REACTIONS, reactionNamed, reactionSpell, type Moment, type ReactionRule, type Reactor } from "../../shared/rulebook-reactions.ts";
import { effectDice, type CastingView, type CastResult, type SpellView } from "../../shared/rulebook-spells.ts";
import { FROM_HIDING } from "../../shared/rulebook-tell.ts";
import { missing, spellCost, type TurnLeft } from "../../shared/rulebook-turn.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import type { UsesView } from "../../shared/rulebook-classes.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { attackWith, type AttackOpts } from "./attack.ts";
import { blowOn } from "./blow.ts";
import { castCountered, castSpell, castingView, sideWith } from "./cast.ts";
import { apart, noTape, withDice, writeRoll } from "./dice.ts";
import { fightNow, markTell } from "./fight.ts";
import { bookEvents, requireFull, standingNow } from "./full.ts";
import { spellNamed } from "./library.ts";
import { selfIn } from "./curses.ts";
import { countedConditions, familiarLinks, getSetting } from "./light.ts";
import { feetNow } from "./react.ts";
import { marksNow, retortNow } from "./retorts.ts";
import { sheetIn } from "./shape.ts";
import { turnLeftNow } from "./stance.ts";
import { unseenNow } from "./sight.ts";
import { playViewUses, useFeature, usesView } from "./uses.ts";
import type { BookEvent } from "../../shared/rulebook-full.ts";
import { HELD } from "../../shared/rulebook-takes.ts";
import { comesApartAt } from "../../shared/rulebook-split.ts";
import { classLevel, totalLevel } from "../../shared/rulebook-multi.ts";
import type { Fighter } from "../../shared/rulebook-fight.ts";
import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { retortsOf } from "../../shared/rulebook-retorts.ts";
import { INK_GOES, INK_STAYS } from "../../shared/rulebook-ink.ts";
import { wearerOf } from "./guardian.ts";
import { whirlsOff } from "./vanish.ts";
import { isSunk } from "./water.ts";

/** What waits for an answer. */
interface Waiting {
  /** The line of the attack or the spell. */
  id: number;
  /** The newest line of the story: that one, or the last of what has turned it since. */
  newest: number;
  roll: DiceRoll;
  /** What of somebody's own has turned it since, in order. Each costs what it costs, and the blow that is left can still be answered. */
  since: UseRoll[];
}

/** The newest line of the story, when it is an attack that hit or an enemy's spell, and nothing has followed it but what turned it. */
function newestMoment(world: WorldDb, storyId: number): Waiting | null {
  const pending = world.pendingEvents(storyId);
  const since: UseRoll[] = [];
  const newest = pending.at(-1)?.id ?? 0;
  let latest = pending.at(-1);
  let roll = latest?.kind === "dice" ? parseJson<DiceRoll>(latest.data) : null;
  while (roll?.use?.answered && roll.use.action.startsWith(OWN)) {
    since.unshift(roll.use);
    latest = pending[pending.length - 1 - since.length];
    roll = latest?.kind === "dice" ? parseJson<DiceRoll>(latest.data) : null;
  }
  if (!latest || !roll) return null;
  const moment = { id: latest.id, newest, roll, since };
  if (roll.cast) return roll.waits ? moment : null;
  const a = roll.attack;
  // A blow struck at someone who turns to run is made in the middle of what the player told the narrator, and lines
  // that depend on it follow at once: it is not answered (docs/rulebook.md, pick 233).
  if (!a || !a.hit || a.chance || !roll.again) return null;
  return moment;
}

/** One way a Reaction spell can be paid for. */
interface Pay {
  /** The level of the spell slot, or 0 for none. */
  slot: number;
  free: boolean;
}

/** Every way there is to pay for a Reaction spell, what costs nothing first, then the lowest spell slot. */
function paysFor(casting: CastingView, spell: SpellView): Pay[] {
  if (spell.how === "will") return [{ slot: 0, free: false }];
  if (spell.how === "day") return spell.left > 0 ? [{ slot: 0, free: false }] : [];
  const levels = [...new Set(casting.slots.filter((s) => s.level >= spell.level && s.left > 0).map((s) => s.level))].sort((x, y) => x - y);
  return [...((spell.free ?? 0) > 0 ? [{ slot: 0, free: true }] : []), ...levels.map((slot) => ({ slot, free: false }))];
}

/** The ways somebody has to cast a Reaction spell now, with their Reaction and the spell slot of a turn still there for it. */
function castable(casting: CastingView | undefined, rule: ReactionRule, turn: { left: TurnLeft; mine: boolean }): { spell: SpellView; pays: Pay[] } | null {
  const spell = casting?.spells.find((s) => s.name === rule.name && !s.bookOnly);
  // What keeps them from any spell keeps them from this one. That nothing has set it off is what is being asked.
  if (!casting || !spell || casting.barred || (spell.barred && !spell.reacts)) return null;
  const pays = paysFor(casting, spell).filter((p) => missing(turn.left, turn.mine, spellCost(turn.left, spell.castingTime, p.slot > 0)) === "");
  if (pays.length === 0) return null;
  // One that does no more from a higher spell slot is cast the cheapest way there is.
  return { spell, pays: rule.grows ? pays : pays.slice(0, 1) };
}

/** What such a spell would do, for the words it is offered with. */
function spellNumbers(casting: CastingView, spell: SpellView, pay: Pay): Pick<Reactor, "dc" | "damage"> {
  const own = spell.own ?? casting;
  const at = pay.slot || spell.asLevel || spell.level;
  const part = spell.effect ? effectDice(spell.effect, { above: at - spell.level, casterLevel: casting.level, modifier: own.modifier }).damage[0] : undefined;
  return { dc: own.dc, ...(part ? { damage: `${part.count}d${part.sides} ${part.kind}` } : {}) };
}

const usedOf = (a: { mode: string; dice: number[] }): number => (a.mode === "advantage" ? Math.max(...a.dice) : a.mode === "disadvantage" ? Math.min(...a.dice) : (a.dice[0] ?? 0));
const hitBy = (r: CastResult): boolean => r.attack?.hit === true;

/** What was done to one person by the line that waits, or null when it did nothing to them. */
function momentOf(roll: DiceRoll, personId: number, name: string): { m: Moment; hit: boolean; hurt: boolean; up: boolean } | null {
  const a = roll.attack;
  if (a) {
    if (a.targetId !== personId) return null;
    const dealt = roll.book?.type === "damage" ? roll.book.amount : 0;
    const kinds = [...new Set(a.damage.map((d) => d.kind as string).filter((k) => k !== ""))];
    return { m: { by: a.who, to: name, hits: [{ total: roll.total, ac: a.ac, rolled20: roll.rolled === 20 }], dealt, kinds, ...(a.how === "melee" ? { melee: true as const } : { shot: true as const }) }, hit: true, hurt: true, up: (roll.stood?.before.state ?? "up") === "up" };
  }
  const c = roll.cast!;
  const at = c.results.filter((r) => r.targetId === personId);
  if (at.length === 0) return null;
  const landed = at.filter(hitBy);
  const hurts = at.flatMap((r) => (r.book?.type === "damage" ? [r.book] : []));
  const darts = c.spell === "Magic Missile" && at.some((r) => r.sure && !r.sure.stopped);
  // What halves or lessens an attack's damage is for the first of the rolls that hit.
  const first = landed[0];
  const dealt = first ? first.damage.reduce((n, d) => n + d.total, 0) : hurts.reduce((n, b) => n + b.amount, 0);
  const kinds = [...new Set((first ?? at[0]!).damage.map((d) => d.kind as string).filter((k) => k !== ""))];
  const hits = landed.map((r) => ({ total: usedOf(r.attack!) + r.attack!.bonus - r.attack!.penalty, ac: r.attack!.ac, rolled20: usedOf(r.attack!) === 20 }));
  return { m: { by: c.who, to: name, hits, dealt, kinds, spell: c.spell, ...(darts ? { darts: true as const } : {}), ...(first?.attack?.how === "ranged" ? { shot: true as const } : {}) }, hit: landed.length > 0 || darts, hurt: hurts.some((b) => b.taken > 0), up: (at.find((r) => r.stood)?.stood?.before.state ?? "up") === "up" };
}

/**
 * The attack that waits, to be made again with one more answer in it: the
 * dice it drew, and all that has answered it so far. Null when it cannot be:
 * what turned it since has given Hit Points back, which stands as it is.
 */
function remakeOf(w: Waiting): { drawn: Drawn; answers: HitAnswer[]; used: string[] } | null {
  const { roll, since } = w;
  if (!roll.again || !roll.attack || since.some((u) => (u.results?.length ?? 0) > 0)) return null;
  let drawn = roll.again.drawn;
  let used = usedOf(roll.attack);
  let ac = roll.attack.ac;
  /** The first of the dice it drew are the attack roll's, once what has thrown them again is in them. */
  let threw = roll.attack.dice;
  const answers = [...(roll.again.answers ?? [])];
  for (const u of since) {
    const now = u.rollNow;
    if (!now) continue;
    const die = now.used !== used ? now.used : undefined;
    if (die !== undefined) {
      const again = withDie(drawn, threw, die);
      if (!again) return null;
      drawn = again;
      threw = threw.map(() => die);
    }
    answers.push({ name: u.name, ...(die === undefined ? {} : { die }), ...(now.ac > ac ? { off: now.ac - ac } : {}) });
    used = now.used;
    ac = now.ac;
  }
  return { drawn, answers, used: [...(roll.again.used ?? []), ...since.map((u) => `${u.action}/${u.personId}`)] };
}

/** What a row does about the line that waits: a spell can be answered another way than an attack. */
const orderOf = (rule: ReactionRule, roll: DiceRoll): "before" | "after" | "never" => (roll.cast ? (rule.spells ?? rule.order) : rule.order);

/** One answer somebody has. `rule` and what it was weighed by are left out for one of a subclass of the world's own. */
interface Way {
  choice: AnswerChoice;
  rule?: ReactionRule;
  m?: Moment;
  me?: Reactor;
}

/** What was done to one of them, and how they stood. */
type Done = NonNullable<ReturnType<typeof momentOf>> & { f: Fighter };

/** All that one side has to answer a line with, and what it did to each of them. Null where it did nothing to any of them that they could answer. */
function waysOf(world: WorldDb, storyId: number, waits: Waiting, fighters: readonly Fighter[], doer: Fighter, side: Fighter["side"]): { ways: Way[]; done: Done[] } | null {
  const { roll, since } = waits;
  const ours = fighters.filter((f) => f.side === side && f.personId !== doer.personId);
  /** Everyone on that side it was done to. */
  const done = ours.flatMap((f) => {
    const was = momentOf(roll, f.personId, f.name);
    if (!was) return [];
    if (since.length === 0) return [{ f, ...was }];
    // Something has turned it since: what is left of it is what there is to answer.
    const blow = blowOn(world, storyId, f.personId);
    if (!blow) return [];
    const hits = blow.roll ? [{ total: blow.roll.total, ac: blow.roll.ac, rolled20: blow.roll.used === 20 }] : was.m.hits;
    return [{ f, ...was, m: { ...was.m, hits, dealt: blow.event.taken } }];
  });
  // Whether it can be made again as it was, with an answer that comes before it: an attack always, unless what turned
  // it has given Hit Points back since. A spell is made again once.
  const remakes = roll.attack ? remakeOf(waits) !== null : since.length === 0 && !roll.answered && !roll.mended;
  if ((roll.attack || since.length > 0) && done.length === 0) return null;

  const asked = new Map<number, UsesView | undefined>();
  const usesOf = (personId: number): UsesView | undefined => {
    if (!asked.has(personId)) asked.set(personId, usesView(world, storyId, personId, false)[0]);
    return asked.get(personId);
  };
  const casters = castingView(world, storyId);
  const has = (personId: number, key: string): boolean => countedConditions(world, storyId, personId).some((c) => bookCondition(c.name)?.key === key);
  /** Whoever can take a Reaction now. */
  const free = (personId: number): boolean => {
    const turn = turnLeftNow(world, storyId, personId);
    if (!turn || !turn.left.reaction) return false;
    return !countedConditions(world, storyId, personId).some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
  };
  // "an attacker that you can see", "a creature that you can see": not one who is Invisible or who struck from
  // hiding, and nobody who is Blinded sees them. Nor does anybody through fog one of the two stands in (R116).
  const unseen = has(doer.personId, "invisible") || roll.attack?.because.includes(FROM_HIDING) === true;
  const sees = (personId: number): boolean => !unseen && !has(personId, "blinded") && unseenNow(world, storyId, personId, doer.personId) === undefined;
  const near = (personId: number, feet: number): boolean => (feetNow(world, storyId, personId, doer.personId) ?? 0) <= feet;
  const can = (personId: number, action: string): boolean => usesOf(personId)?.actions.some((x) => x.id === action && (x.why === "" || x.why === HELD)) === true;
  const wasUp = (personId: number): boolean => done.find((d) => d.f.personId === personId)?.up ?? usable(world, storyId, personId);

  // Counterspell: "you see a creature within 60 feet of yourself casting a spell with Verbal, Somatic, or Material components".
  // One that was ready was cast as it was readied, and is only let go of now.
  const parts = roll.cast ? spellNamed(roll.cast.spell)?.components : undefined;
  const shown = !!parts && (parts.verbal || parts.somatic || parts.material) && !roll.cast!.released && !roll.cast!.meta?.some((x) => x.id === "subtle-spell");
  const ways: Way[] = [];
  const taken = new Set<string>();

  /** Offers one row to one person, for what was done to somebody. */
  const offer = (rule: ReactionRule, who: { personId: number; name: string }, m: Moment): void => {
    const order = orderOf(rule, roll);
    const { personId } = who;
    // A roll that was mended is not made again a second time.
    if (order === "never" || (order === "before" && !remakes) || taken.has(`${rule.id}/${personId}`)) return;
    // One that comes before is taken as they stood before; by the time of one that comes after, it has landed.
    if (!(order === "before" ? wasUp(personId) : usable(world, storyId, personId)) || !free(personId)) return;
    if ((rule.harm && m.dealt <= 0) || (rule.sees && !sees(personId)) || (rule.feet !== undefined && !near(personId, rule.feet))) return;
    const sheet = selfIn(world, storyId, personId);
    const level = rule.id === "cutting-words" ? classLevel(sheet.character, "bard") || 1 : totalLevel(sheet.character);
    const me: Reactor = { level, monk: classLevel(sheet.character, "monk"), dex: abilityModifier(sheet.scores.dex), con: abilityModifier(sheet.scores.con) };
    // A stat block's, by its name.
    const retort = rule.is === "act" ? retortNow(world, storyId, { id: personId, name: who.name }, rule.name) : undefined;
    if (rule.is === "act" && !retort) return;
    if (retort?.does.is === "parries" || retort?.does.is === "whirls") me.guard = retort.does.guard;
    if (retort?.does.is === "shields") me.guard = retort.does.plus;
    if (retort?.does.is === "catches") me.off = `${retort.does.off.count}d${retort.does.off.sides} + ${retort.does.off.plus}`;
    if (retort?.does.is === "splits" && comesApartAt(roll, personId, retort.does)) me.parts = true;
    const choice = { id: rule.id, personId, who: who.name, name: rule.name };
    // Where it goes is theirs to say: off from there, or nowhere.
    if (retort?.does.is === "inks") {
      const sunk = isSunk(world, storyId, personId);
      for (const [amount, does] of (sunk ? [[1, "goes"], [0, "stays"]] : []) as [number, "goes" | "stays"][]) ways.push({ choice: { ...choice, would: rule.would(m, { ...me, sunk: does }), amount, paid: amount ? INK_GOES.toLowerCase() : INK_STAYS.toLowerCase() }, rule, m, me });
      taken.add(`${rule.id}/${personId}`);
      return;
    }
    if (order === "before" && !usable(world, storyId, personId)) me.down = true;
    // One that is done with somebody, or to somebody, is a way of its own for each of them.
    const marks = retort && marksNow(world, storyId, { id: personId, name: who.name }, retort, doer.personId);
    if (marks) {
      for (const { id: at, ...mark } of marks) {
        const with_ = { ...me, mark };
        if (!rule.fits || rule.fits(m, with_)) ways.push({ choice: { ...choice, would: rule.would(m, with_), at }, rule, m, me: with_ });
      }
      taken.add(`${rule.id}/${personId}`);
      return;
    }
    if (rule.fits && !rule.fits(m, me)) return;
    if (rule.is !== "spell") {
      if (rule.is === "feature" && !can(personId, rule.id)) return;
      ways.push({ choice: { ...choice, would: rule.would(m, me) }, rule, m, me });
    } else {
      const casting = casters.find((c) => c.personId === personId);
      const ready = castable(casting, rule, turnLeftNow(world, storyId, personId)!);
      if (!casting || !ready || (rule.on === "hurt" && !ready.spell.way?.answers)) return;
      for (const pay of ready.pays) {
        const paid = ready.pays.length > 1 ? { paid: pay.slot > 0 ? `a level ${pay.slot} slot` : "no spell slot" } : {};
        const spare = ready.spell.how === "will" && (ready.spell.quick?.left ?? null) === null;
        const numbers = { ...me, ...spellNumbers(casting, ready.spell, pay), ...(spare ? { spare: true as const } : {}) };
        ways.push({ choice: { ...choice, would: rule.would(m, numbers), ...(rule.grows ? { amount: pay.slot } : {}), ...paid }, rule, m, me: numbers });
      }
    }
    taken.add(`${rule.id}/${personId}`);
  };

  const links = familiarLinks(world);
  for (const rule of REACTIONS) {
    if (rule.on === "cast") {
      if (shown) for (const f of ours) offer(rule, f, { by: doer.name, to: f.name, hits: [], dealt: 0, kinds: [], spell: roll.cast!.spell, level: roll.cast!.slot || roll.cast!.level });
      continue;
    }
    for (const d of done) {
      if (rule.on === "hit" ? !d.hit : rule.on === "hurt" && !d.hurt) continue;
      // Magic Missile is no attack roll: of what answers a hit, only Shield speaks of it.
      if (d.m.darts && rule.on === "hit" && rule.id !== "shield") continue;
      // A Warlock's Investment of the Chain Master, for their familiar: "When the familiar takes damage, you can take a
      // Reaction to grant it Resistance against that damage." The hit may have sent it away: answered, it is made again.
      const holder = rule.who === "holder" ? links.get(d.f.personId)?.of : undefined;
      for (const f of rule.who === "target" ? [d.f] : rule.who === "side" ? ours : rule.who === "guard" ? ours.filter((x) => guards(world, storyId, x.personId, d.f.personId)) : ours.filter((x) => x.personId === holder && usable(world, storyId, x.personId))) offer(rule, f, d.m);
    }
  }
  // What a subclass of the world's own has for a blow like this one: whatever its use says can be used now, on whoever took it.
  for (const f of side === "with" ? ours : []) {
    const theirs = ownAnswerUses(classStateOf(selfIn(world, storyId, f.personId)));
    const actions = theirs.length > 0 ? (usesOf(f.personId)?.actions ?? []) : [];
    for (const { id, reaction } of theirs) {
      // A spell that hurt several of them is not one blow: then nobody is asked for whom.
      const use = actions.find((x) => x.id === id && x.why === "");
      const target = roll.attack?.targetId ?? (done.length === 1 && done[0]!.hurt ? done[0]!.f.personId : undefined);
      if (!use || target === undefined) continue;
      // On the feet it takes to do anything for somebody else, and with a Reaction left when it takes one.
      const standing = f.personId === target ? true : usable(world, storyId, f.personId);
      if (!standing || (reaction && !free(f.personId))) continue;
      const who = use.asks.find((q) => q.kind === "target");
      if (who ? !(who.kind === "target" && who.only?.includes(target)) : f.personId !== target) continue;
      const many = use.asks.find((q) => q.kind === "amount");
      if (use.asks.some((q) => q !== who && q !== many)) continue;
      const amounts = many?.kind === "amount" ? Array.from({ length: Math.min(8, many.max - many.min + 1) }, (_, i) => many.min + i) : [undefined];
      for (const amount of amounts) ways.push({ choice: { id: id as AnswerId, personId: f.personId, who: f.name, name: use.name, would: use.says, ...(amount === undefined ? {} : { amount }) } });
    }
  }
  return { ways, done };
}

/**
 * What can be answered now, and by what: null when there is nothing, or nobody
 * on the player's side has an answer to it. Enemies are never offered one
 * here: the app takes theirs for them as the blow lands (`theirAnswer`).
 */
export function answersNow(world: WorldDb, storyId: number): AnswerOffer | null {
  const waits = newestMoment(world, storyId);
  const fight = fightNow(world, storyId);
  if (!waits || !fight) return null;
  const { roll, since } = waits;
  const doer = fight.fighters.find((f) => f.personId === (roll.attack ?? roll.cast)!.personId);
  // Only what an enemy does on its own turn waits for an answer: the player's own blows go on as they are pressed.
  if (!doer || doer.side === "with" || fight.turn !== doer.personId) return null;
  const found = waysOf(world, storyId, waits, fight.fighters, doer, "with");
  if (!found || found.ways.length === 0) return null;
  const { done } = found;
  const answers = found.ways.map((w) => w.choice);
  const a = roll.attack;
  if (a) {
    const { m } = done[0]!;
    const now = m.hits[0]!;
    const words = `${a.who} ${roll.answered || since.length > 0 ? "still hits" : "hits"} ${a.target} with ${a.name}: ${now.total} against Armor Class ${now.ac}${m.dealt > 0 ? `, for ${m.dealt} damage` : ""}.`;
    return { messageId: waits.newest, attackerId: a.personId, attacker: a.who, targetId: a.targetId, target: a.target, words, answers };
  }
  const c = roll.cast!;
  const names = [...new Set(c.results.map((r) => r.target))];
  const hurt = done.flatMap((d) => {
    const taken = c.results.filter((r) => r.targetId === d.f.personId).reduce((n, r) => n + (r.book?.type === "damage" ? r.book.taken : 0), 0);
    return taken > 0 ? [`${taken} damage to ${d.f.name}`] : [];
  });
  const list = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
  const words = `${c.who} casts ${c.spell}${names.length > 0 ? ` at ${list(names)}` : ""}${hurt.length > 0 ? `: ${list(hurt)}` : ""}.`;
  const at = done[0]?.f ?? { personId: c.personId, name: c.who };
  return { messageId: waits.newest, spell: c.spell, attackerId: c.personId, attacker: c.who, targetId: at.personId, target: at.name, words, answers };
}

/** What the play screen needs: everything before it, and in a fight what waits for an answer. */
export function playViewAnswer(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewUses(world, storyId);
  if (!view || view.mode !== "full" || !view.fight) return view;
  const answer = answersNow(world, storyId);
  return answer ? { ...view, answer } : view;
}

const isAnswer = (v: unknown): v is AnswerId => (ANSWER_IDS as readonly unknown[]).includes(v) || (typeof v === "string" && v.startsWith(OWN));

/** Whether someone is on their feet. */
const usable = (world: WorldDb, storyId: number, personId: number): boolean => standingNow(world, storyId, personId).state === "up";

/**
 * Answer what waits. A Reaction that comes after it is one line more. One that
 * comes before takes the line back, writes its own, and has the attack or the
 * spell made again with it: as that now stands is the answer. Undo takes the
 * lines off like any others.
 */
export function answerHit(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const offer = answersNow(world, storyId);
  const waits = newestMoment(world, storyId);
  if (!offer || !waits) throw new UserError("There is no hit to answer. A Reaction to a hit is taken at once, before anything else happens.", 409);
  const chosen = offer.answers.find((x) => x.id === r.answer && x.personId === r.personId && x.amount === (typeof r.amount === "number" ? r.amount : undefined) && x.at === (typeof r.at === "number" ? r.at : undefined));
  if (!isAnswer(r.answer) || !chosen) throw new UserError("That is not an answer anybody has to this hit.", 409);
  const { roll } = waits;

  // One of a subclass of the world's own works on the blow as it landed: its line says what is left of it (uses.ts).
  if (chosen.id.startsWith(OWN)) return useFeature(world, storyId, { personId: chosen.personId, action: chosen.id, ...(chosen.personId === offer.targetId ? {} : { target: offer.targetId }), ...(chosen.amount === undefined ? {} : { amount: chosen.amount }) }, opts);

  return carryOut(world, storyId, waits, chosen, reactionNamed(chosen.id)!, offer.attackerId, opts);
}

/**
 * Takes a Reaction, and has what it answers made again with it where it comes before that. `raw`: what was asked of
 * the attack, where that is known in full and not only as its line keeps it.
 */
function carryOut(world: WorldDb, storyId: number, waits: Waiting, chosen: AnswerChoice, rule: ReactionRule, attackerId: number, struck: AttackOpts, raw?: unknown): DiceRoll {
  const { roll } = waits;
  const opts = { writing: struck.writing };
  const order = orderOf(rule, roll);
  /** The Reaction itself, by the code it goes through at any other time. */
  const react = (): DiceRoll => {
    if (rule.is !== "spell") return useFeature(world, storyId, { personId: chosen.personId, action: rule.is === "act" ? `${ACT_ID}${rule.name}` : chosen.id, ...(chosen.at === undefined ? {} : { target: chosen.at }), ...(rule.id === "ink-cloud" && chosen.amount === 0 ? { choice: INK_STAYS } : {}) }, { ...opts, ...(order === "before" || rule.is === "act" ? { answering: true as const } : {}), kinds: momentOf(roll, chosen.personId, chosen.who)?.m.kinds ?? [] });
    const casting = castingView(world, storyId).find((c) => c.personId === chosen.personId);
    const ready = castable(casting, rule, turnLeftNow(world, storyId, chosen.personId)!);
    const pay = ready?.pays.find((p) => chosen.amount === undefined || p.slot === chosen.amount);
    if (!pay) throw new UserError(`${chosen.who} has no way to cast ${rule.name} left.`, 409);
    return castSpell(world, storyId, { personId: chosen.personId, spell: rule.name, slot: pay.slot, targets: rule.back ? [attackerId] : [], ...(pay.free ? { free: true } : {}) }, { ...opts, answering: true });
  };
  if (order === "after") return react();
  const remake = remakeOf(waits);

  return world.db.transaction(() => {
    // It never landed as it was: the Reaction comes before it, and it is made again after.
    world.markMessageUndone(waits.id);
    const used = react();
    if (rule.id === "counterspell" && used.cast?.results[0]?.save?.success === false) return castCountered(world, storyId, roll, chosen.who);
    // What a spell leaves on whoever cast it (Shield's +5 to Armor Class) is on them now, kept by the casting's own
    // line, and what is made again meets it. A feature says what it does to the attack.
    const answer: HitAnswer = { name: rule.name, ...(used.use?.answer ?? {}) };
    /** Who takes it instead, when whoever it was for has changed places with them (docs/rulebook.md R232). */
    const instead = rule.id === "redirect-attack" ? chosen.at : undefined;
    if (instead !== undefined && !usable(world, storyId, chosen.personId)) return spentOn(world, storyId, roll, chosen, rule.name);
    if (roll.cast) {
      const tape = roll.tape;
      if (!tape) throw new UserError("That spell cannot be answered any more.", 409);
      // Which of its rolls the answer is for: the first that hit whoever it was done to.
      const at = roll.cast.results.findIndex((x) => hitBy(x) && (rule.who === "side" ? sideWith(world, storyId, chosen.personId, x.targetId) : x.targetId === (rule.who === "guard" ? chosen.at : chosen.personId)));
      const target = instead ?? roll.cast.results[at]?.targetId ?? chosen.personId;
      const order = instead === undefined ? undefined : roll.cast.results.map((x, n) => (n === at ? instead : x.targetId));
      if (instead !== undefined) answer.meant = { who: chosen.who, mode: roll.cast.results[at]!.attack!.mode };
      // The ray that is turned is at somebody else. In the area of a burst each of the two stands where the other did.
      const asked = (tape.request && typeof tape.request === "object" ? tape.request : {}) as { targets?: unknown[] };
      const others = roll.cast.results.every((x) => x.attack) ? order : asked.targets?.map((x) => (Number(x) === chosen.personId ? instead : Number(x) === instead ? chosen.personId : x));
      const request = instead === undefined ? tape.request : { ...asked, targets: others };
      const out = withDice(tape.dice, roll.inspired, () => castSpell(world, storyId, request, { ...opts, ...(struck.releases ? { releases: struck.releases } : {}), again: { answer, at: target, roll: at, ...(order ? { order } : {}) } }));
      if (rule.id === "deflect-missile" && caught(out.cast?.results[at])) flungBack(world, storyId, chosen, attackerId, rule.name);
      vanishes(world, storyId, chosen, attackerId, rule.name);
      return out;
    }
    // A die of it that somebody threw again with Heroic Inspiration stays thrown again, and stays spent.
    if (instead !== undefined) answer.meant = { who: chosen.who, mode: roll.attack!.mode };
    const asked: Record<string, unknown> = { ...((raw ?? roll.again!.asked) as Record<string, unknown>), ...(instead === undefined ? {} : { targetId: instead }) };
    const strike = (as: Record<string, unknown>): DiceRoll => attackWith(world, storyId, as, { ...struck, again: { drawn: remake!.drawn, answers: [...remake!.answers, answer], ...(remake!.used.length > 0 ? { used: remake!.used } : {}), ...(roll.inspired ? { inspired: roll.inspired } : {}), ...(roll.mended ? { mended: roll.mended } : {}) } });
    let out: DiceRoll;
    try {
      out = strike(asked);
    } catch (err) {
      // What was meant for the one may be nothing for the other: a Hex, a Hunter's Mark.
      if (!(err instanceof UserError) || instead === undefined || !Array.isArray(asked.extras) || asked.extras.length === 0) throw err;
      out = strike({ ...asked, extras: [] });
    }
    if (rule.is === "act" && out.attack && !out.attack.hit) {
      const does = retortsOf(sheetIn(world, storyId, chosen.personId)).find((x) => x.name === rule.name)?.does;
      if (does?.is === "parries" && does.blow) strikeAfter(world, storyId, chosen, does.blow, attackerId, rule.name);
    }
    if (rule.id === "deflect-missile" && out.attack?.hit && caught(out)) flungBack(world, storyId, chosen, attackerId, rule.name);
    vanishes(world, storyId, chosen, attackerId, rule.name);
    return out;
  });
}

/** One that is somewhere else once the blow is made goes there now (vanish.ts). */
function vanishes(world: WorldDb, storyId: number, by: { personId: number; who: string }, attackerId: number, name: string): void {
  const does = retortsOf(sheetIn(world, storyId, by.personId)).find((x) => x.name === name)?.does;
  if (does?.is === "whirls") whirlsOff(world, storyId, { id: by.personId, name: by.who }, name, does, attackerId);
}

/** Whether somebody guards this one, and is near enough to step in for them. */
function guards(world: WorldDb, storyId: number, guardId: number, wearerId: number): boolean {
  const does = retortsOf(sheetIn(world, storyId, guardId)).find((x) => x.does.is === "shields")?.does;
  return does?.is === "shields" && wearerOf(world, storyId, guardId) === wearerId && (feetNow(world, storyId, guardId, wearerId) ?? 0) <= does.feet;
}

/** Whether nothing of its damage is left to take. */
const caught = (did: { book?: BookEvent } | undefined): boolean => did !== undefined && (did.book?.type !== "damage" || did.book.amount === 0);

/** A missile that did nothing goes on to somebody else: whoever shot it, or the first of the others who can be seen and is near enough. */
function flungBack(world: WorldDb, storyId: number, by: { personId: number }, attackerId: number, name: string): void {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = fighters.find((f) => f.personId === by.personId)?.side;
  for (const target of [attackerId, ...fighters.filter((f) => f.side !== side && f.personId !== attackerId).map((f) => f.personId)]) {
    try {
      useFeature(world, storyId, { personId: by.personId, action: `${ACT_ID}${name}`, target, back: true }, { writing: false, answering: true });
      return;
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
    }
  }
}

/** Whoever it was for was struck down reaching for an ally, and is where they were: it is spent, and does nothing to anybody in their place. */
function spentOn(world: WorldDb, storyId: number, was: DiceRoll, fallen: AnswerChoice, name: string): DiceRoll {
  const { tape: _tape, again: _again, waits: _waits, gives, ...kept } = was;
  const roll: DiceRoll = { ...kept, answered: name, ...(gives ? { gives: gives.filter((g) => g.personId !== fallen.personId) } : {}) };
  if (roll.attack) {
    roll.attack = { ...roll.attack, hit: false, crit: false, damage: [] };
    for (const key of ["book", "stood", "held", "away", "lifts"] as const) delete roll[key];
  } else roll.cast = { ...roll.cast!, results: roll.cast!.results.filter((x) => x.targetId !== fallen.personId) };
  noTape();
  writeRoll(world, { storyId, sceneId: world.currentScene(storyId)!.id, text: `${(was.attack ?? was.cast!).who}'s blow comes down where ${fallen.who} has fallen already, and does nothing more.`, data: roll });
  return roll;
}

/** The blow that goes with a Riposte, once what it turned has missed: "if within range", so it is left out where they cannot reach. */
function strikeAfter(world: WorldDb, storyId: number, by: { personId: number; who: string }, blow: string, targetId: number, name: string): void {
  try {
    attackWith(world, storyId, { personId: by.personId, targetId, attack: blow, how: "melee" }, { writing: false, lashes: `${name}: ${by.who} strikes back at once.` });
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
  }
}

/** An enemy's own answer to what has just been done to it, as the app chooses it. */
interface Theirs {
  waits: Waiting;
  way: Required<Way>;
  attackerId: number;
  /** It comes before the blow, which is made again with it. */
  before: boolean;
}

/**
 * What an enemy does about a blow that has landed on it or a spell that the other side casts, or nothing (docs/rulebook.md
 * R230, R231). Nobody is asked: of all it has for the moment the app takes what is worth the most to it, and lets the
 * moment go by where nothing is worth a Reaction. Of several enemies the one whose answer comes before the spell goes
 * first. In a world where enemies fight plainly they strike and do no more.
 *
 * `late`: something has followed the line already, and only what comes after it is left to do.
 */
export function theirChoice(world: WorldDb, storyId: number, line: { id: number; roll: DiceRoll }, late = false): Theirs | null {
  const { roll } = line;
  const a = roll.attack;
  const c = roll.cast;
  // What a spell does on a later turn is no casting.
  if (a ? !a.hit || !roll.again : !c || c.how === "again") return null;
  const doerId = (a ?? c!).personId;
  const fight = fightNow(world, storyId);
  const doer = fight?.fighters.find((f) => f.personId === doerId);
  if (!fight || !doer || getSetting(world).foesPlain) return null;
  if (a ? fight.fighters.find((f) => f.personId === a.targetId)?.side !== "against" : doer.side !== "with") return null;
  // A spell is made again from its dice (dice.ts), and a Reaction that is a spell is not itself answered with one.
  const before = !late && (a !== undefined || (roll.tape !== undefined && reactionSpell(c!.spell) === undefined));
  const ready = fight.fighters.filter((f) => f.side === "against" && (!a || f.personId === a.targetId || guards(world, storyId, f.personId, a.targetId)) && turnLeftNow(world, storyId, f.personId)?.left.reaction === true);
  if (ready.length === 0) return null;
  const waits: Waiting = { id: line.id, newest: line.id, roll, since: [] };
  const best = new Map<number, { way: Required<Way>; worth: number; before: boolean }>();
  for (const { choice, rule, m, me } of waysOf(world, storyId, waits, fight.fighters, doer, "against")?.ways ?? []) {
    if (!rule || !m || !me) continue;
    const first = orderOf(rule, roll) === "before";
    // On its own turn it is on its way somewhere, and changes places with nobody (pick 1491).
    const stays = rule.id === "redirect-attack" && fight.turn === choice.personId;
    const worth = (first && !before) || stays ? 0 : (rule.worth?.(m, me) ?? 0);
    if (worth > (best.get(choice.personId)?.worth ?? 0)) best.set(choice.personId, { way: { choice, rule, m, me }, worth, before: first });
  }
  const [it] = [...best.values()].sort((x, y) => Number(y.before) - Number(x.before) || y.worth - x.worth);
  return it ? { waits, way: it.way, attackerId: doerId, before: it.before } : null;
}

/**
 * The same, to be carried out: `take` writes the Reaction, and where it comes before the blow or the spell that as it is
 * made again, which is what it gives back. All of it is one thing with the blow, and is taken back with it. What turns
 * out to be no answer after all leaves the blow as it was, and gives nothing back.
 */
export function theirAnswer(world: WorldDb, storyId: number, line: { id: number; roll: DiceRoll }, raw: unknown, opts: AttackOpts, late = false): { before: boolean; take: () => DiceRoll | null } | null {
  const it = theirChoice(world, storyId, line, late);
  if (!it) return null;
  const { choice, rule } = it.way;
  return {
    before: it.before,
    take: () =>
      apart(() => {
        try {
          const out = carryOut(world, storyId, it.waits, choice, rule, it.attackerId, opts, raw);
          const since = world.pendingEvents(storyId).filter((m) => (it.before ? m.id > line.id : m.id >= line.id));
          const side = fightNow(world, storyId)?.fighters.find((f) => f.personId === it.attackerId)?.side;
          if (since.length > 1) markTell(world, storyId, since[0]!.id, since.length, side === "with");
          return out;
        } catch (err) {
          if (!(err instanceof UserError)) throw err;
          return null;
        }
      }),
  };
}
