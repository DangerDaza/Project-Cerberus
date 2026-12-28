// A Reaction that answers a hit, the server half (src/shared/rulebook-answers.ts,
// docs/rulebook.md R70).
//
// The hit that can be answered is the newest line of the story, in a fight:
// an attack that landed, made by an enemy on its turn, which nothing has
// followed. The app's own play of an enemy's turn stops there (fight.ts), the
// fight's screen offers what there is, and with an answer chosen the attack's
// line is taken back, the Reaction's own line is written (a Shield cast, a
// feature used: each spends the Reaction and whatever else it costs, by the
// same code as at any other time), and the same attack is made again with the
// same dice and the answer in it. All of it in one go: when the Reaction is
// refused after all, nothing has changed.

import { AFTER_HIT, ANSWER_IDS, deflects, shieldWould, type AnswerChoice, type AnswerId, type AnswerOffer, type HitAnswer } from "../../shared/rulebook-answers.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { standingOf, vitalsOf } from "../../shared/rulebook-full.ts";
import { OWN, ownAnswerUses } from "../../shared/rulebook-subplay.ts";
import { bardicDie, classKeyOf, classStateOf } from "../../shared/rulebook-classes.ts";
import { abilityModifier, bookCondition, signed } from "../../shared/rulebook-play.ts";
import { CHAIN_RESISTANCE } from "../../shared/rulebook-familiar.ts";
import { FROM_HIDING } from "../../shared/rulebook-tell.ts";
import { missing, spellCost } from "../../shared/rulebook-turn.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { attackWith } from "./attack.ts";
import { castSpell, castingView } from "./cast.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, requireFull } from "./full.ts";
import { countedConditions, familiarLinks, sheetOf } from "./light.ts";
import { turnLeftNow } from "./stance.ts";
import { unseenNow } from "./sight.ts";
import { playViewUses, useFeature, usesView } from "./uses.ts";

const SHIELD = "Shield";

/** The newest line of the story, when it is an attack that hit and nothing has followed it. */
function newestHit(world: WorldDb, storyId: number): { id: number; roll: DiceRoll } | null {
  const latest = world.pendingEvents(storyId).at(-1);
  if (!latest || latest.kind !== "dice") return null;
  const roll = parseJson<DiceRoll>(latest.data);
  const a = roll?.attack;
  // A blow struck at someone who turns to run is made in the middle of what the player told the narrator, and lines
  // that depend on it follow at once: it is not answered (docs/rulebook.md, pick 233).
  if (!roll || !a || !a.hit || a.chance || !roll.again || roll.answered) return null;
  return { id: latest.id, roll };
}

/**
 * The hit that can be answered now, and by what: null when there is none, or
 * nobody on the player's side has an answer to it. Enemies are never offered
 * one here: the app does not play their Reactions yet.
 */
export function answersNow(world: WorldDb, storyId: number): AnswerOffer | null {
  const hit = newestHit(world, storyId);
  const fight = fightNow(world, storyId);
  if (!hit || !fight) return null;
  const a = hit.roll.attack!;
  const attacker = fight.fighters.find((f) => f.personId === a.personId);
  const target = fight.fighters.find((f) => f.personId === a.targetId);
  // Only what an enemy does on its own turn waits for an answer: the player's own blows go on as they are pressed.
  if (!attacker || !target || attacker.side === target.side || target.side !== "with" || fight.turn !== attacker.personId) return null;

  const book = hit.roll.book?.type === "damage" ? hit.roll.book : undefined;
  const dealt = book?.amount ?? 0;
  const kinds = [...new Set(a.damage.map((d) => d.kind as string).filter((k) => k !== ""))];
  /** Whoever can take a Reaction now. The one who was hit is asked as they stood before it. */
  const free = (personId: number): boolean => {
    const turn = turnLeftNow(world, storyId, personId);
    if (!turn || !turn.left.reaction) return false;
    return !countedConditions(world, storyId, personId).some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
  };
  // "an attacker that you can see", "a creature that you can see": not one who is Invisible or who struck from
  // hiding, and nobody who is Blinded sees them.
  const has = (personId: number, key: string): boolean => countedConditions(world, storyId, personId).some((c) => bookCondition(c.name)?.key === key);
  const unseen = has(attacker.personId, "invisible") || a.because.includes(FROM_HIDING);
  // Nor does anybody see them through fog one of the two stands in (docs/rulebook.md R116).
  const sees = (personId: number): boolean => !unseen && !has(personId, "blinded") && unseenNow(world, storyId, personId, attacker.personId) === undefined;
  const wasUp = (hit.roll.stood?.before.state ?? "up") === "up";
  const uses = usesView(world, storyId);
  const can = (personId: number, action: string): boolean => uses.find((u) => u.personId === personId)?.actions.some((x) => x.id === action && x.why === "") === true;
  const answers: AnswerChoice[] = [];

  if (wasUp && free(target.personId)) {
    // Shield, for whoever has it and a way to cast it.
    const casting = castingView(world, storyId).find((c) => c.personId === target.personId);
    const shield = casting?.spells.find((s) => s.name === SHIELD);
    const turn = turnLeftNow(world, storyId, target.personId);
    if (casting && shield && turn && shieldWay(casting.slots, shield) && missing(turn.left, turn.mine, spellCost(turn.left, shield.castingTime, shield.how === "slot" && (shield.free ?? 0) === 0)) === "") {
      answers.push({ id: "shield", personId: target.personId, who: target.name, name: SHIELD, would: shieldWould({ total: hit.roll.total, ac: a.ac, rolled20: hit.roll.rolled === 20 }).words });
    }
    const sheet = sheetOf(world, target.personId);
    const level = sheet.character?.level ?? 0;
    if (dealt > 0 && sees(target.personId) && can(target.personId, "uncanny-dodge")) {
      answers.push({ id: "uncanny-dodge", personId: target.personId, who: target.name, name: "Uncanny Dodge", would: `Its ${dealt} damage would be halved, to ${Math.floor(dealt / 2)}.` });
    }
    if (dealt > 0 && can(target.personId, "deflect-attacks") && deflects(kinds, classKeyOf(sheet.character?.cls) === "monk" ? level : 0)) {
      answers.push({ id: "deflect-attacks", personId: target.personId, who: target.name, name: "Deflect Attacks", would: `1d10 ${signed(abilityModifier(sheet.scores.dex) + level)} would come off its ${dealt} damage.` });
    }
  }
  // A Goliath's gift answers damage from anyone, seen or not (character-origins/character-species/species-descriptions/goliath).
  if (wasUp && free(target.personId)) {
    if (can(target.personId, "stones-endurance")) {
      answers.push({ id: "stones-endurance", personId: target.personId, who: target.name, name: "Stone's Endurance", would: `1d12 ${signed(abilityModifier(sheetOf(world, target.personId).scores.con))} would come off its ${dealt} damage.` });
    }
    // The hit has landed by then: whoever it brought down is Unconscious, and takes no Reaction.
    if (can(target.personId, "storms-thunder") && usable(world, storyId, target.personId)) {
      answers.push({ id: "storms-thunder", personId: target.personId, who: target.name, name: "Storm's Thunder", would: `The hit stands, and ${attacker.name} takes 1d8 Thunder damage.` });
    }
  }
  // A Warlock's Investment of the Chain Master, for their familiar: "When the familiar takes damage, you can take a
  // Reaction to grant it Resistance against that damage." The hit may have sent it away: answered, it is made again.
  const serves = familiarLinks(world).get(target.personId);
  const holder = serves && fight.fighters.find((f) => f.personId === serves.of);
  if (holder && holder.side === target.side && dealt > 0 && free(holder.personId) && usable(world, storyId, holder.personId) && can(holder.personId, CHAIN_RESISTANCE)) {
    answers.push({ id: CHAIN_RESISTANCE, personId: holder.personId, who: holder.name, name: "Investment of the Chain Master", would: `${target.name} would have Resistance against its ${dealt} damage, which halves it.` });
  }
  // A Bard's Cutting Words, for anyone on their side who sees it land.
  for (const f of fight.fighters) {
    if (f.side !== target.side || !free(f.personId) || !sees(f.personId) || !can(f.personId, "cutting-words")) continue;
    if (f.personId === target.personId && !wasUp) continue;
    const level = sheetOf(world, f.personId).character?.level ?? 1;
    answers.push({ id: "cutting-words", personId: f.personId, who: f.name, name: "Cutting Words", would: `A d${bardicDie(level)} would come off the attack roll of ${hit.roll.total}, which needs ${a.ac}.` });
  }
  // What a subclass of the world's own has for a blow like this one: whatever its use says can be used now, on the one who was hit.
  for (const f of fight.fighters) {
    if (f.side !== target.side) continue;
    const theirs = ownAnswerUses(classStateOf(sheetOf(world, f.personId)));
    const actions = theirs.length > 0 ? (uses.find((u) => u.personId === f.personId)?.actions ?? []) : [];
    for (const { id, reaction } of theirs) {
      const use = actions.find((x) => x.id === id && x.why === "");
      // On the feet it takes to do anything for somebody else, and with a Reaction left when it takes one.
      const standing = f.personId === target.personId ? true : usable(world, storyId, f.personId);
      if (!use || !standing || (reaction && !free(f.personId))) continue;
      const who = use.asks.find((q) => q.kind === "target");
      if (who ? !(who.kind === "target" && who.only?.includes(target.personId)) : f.personId !== target.personId) continue;
      const many = use.asks.find((q) => q.kind === "amount");
      if (use.asks.some((q) => q !== who && q !== many)) continue;
      const amounts = many?.kind === "amount" ? Array.from({ length: Math.min(8, many.max - many.min + 1) }, (_, i) => many.min + i) : [undefined];
      for (const amount of amounts) answers.push({ id: id as AnswerId, personId: f.personId, who: f.name, name: use.name, would: use.says, ...(amount === undefined ? {} : { amount }) });
    }
  }
  if (answers.length === 0) return null;
  const words = `${a.who} hits ${a.target} with ${a.name}: ${hit.roll.total} against Armor Class ${a.ac}${dealt > 0 ? `, for ${dealt} damage` : ""}.`;
  return { messageId: hit.id, attackerId: a.personId, attacker: a.who, targetId: a.targetId, target: a.target, words, answers };
}

/** What the play screen needs: everything before it, and in a fight the hit that waits for an answer. */
export function playViewAnswer(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewUses(world, storyId);
  if (!view || view.mode !== "full" || !view.fight) return view;
  const answer = answersNow(world, storyId);
  return answer ? { ...view, answer } : view;
}

/** How Shield would be paid for: a casting that costs nothing, or the lowest spell slot there is. Null when there is no way. */
function shieldWay(slots: readonly { level: number; left: number }[], shield: { how: string; left: number; free?: number }): { slot: number; free: boolean } | null {
  if (shield.how === "will") return { slot: 0, free: false };
  if (shield.how === "day") return shield.left > 0 ? { slot: 0, free: false } : null;
  if ((shield.free ?? 0) > 0) return { slot: 0, free: true };
  const lowest = slots.filter((s) => s.level >= 1 && s.left > 0).sort((x, y) => x.level - y.level)[0];
  return lowest ? { slot: lowest.level, free: false } : null;
}

const isAnswer = (v: unknown): v is AnswerId => (ANSWER_IDS as readonly unknown[]).includes(v) || (typeof v === "string" && v.startsWith(OWN));

/** Whether someone is on their feet. */
const usable = (world: WorldDb, storyId: number, personId: number): boolean => standingOf(bookEvents(world, storyId), personId, vitalsOf(sheetOf(world, personId)).hpMax).state === "up";

/**
 * Answer the hit that waits: the attack's line comes off, the Reaction's line
 * goes in, and the attack is made again with it. The attack as it now stands
 * is the answer. Undo takes the lines off like any others.
 */
export function answerHit(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const offer = answersNow(world, storyId);
  const hit = newestHit(world, storyId);
  if (!offer || !hit) throw new UserError("There is no hit to answer. A Reaction to a hit is taken at once, before anything else happens.", 409);
  const chosen = offer.answers.find((x) => x.id === r.answer && x.personId === r.personId && x.amount === (typeof r.amount === "number" ? r.amount : undefined));
  if (!isAnswer(r.answer) || !chosen) throw new UserError("That is not an answer anybody has to this hit.", 409);

  // One of a subclass of the world's own works on the blow as it landed: its line says what is left of it (uses.ts).
  if (chosen.id.startsWith(OWN)) return useFeature(world, storyId, { personId: chosen.personId, action: chosen.id, ...(chosen.personId === offer.targetId ? {} : { target: offer.targetId }), ...(chosen.amount === undefined ? {} : { amount: chosen.amount }) }, opts);

  if (AFTER_HIT.includes(chosen.id)) return useFeature(world, storyId, { personId: chosen.personId, action: chosen.id }, opts);

  return world.db.transaction(() => {
    // The attack never landed as it was: the Reaction comes before it, and it is made again after.
    world.markMessageUndone(hit.id);
    let answer: HitAnswer;
    if (chosen.id === "shield") {
      const casting = castingView(world, storyId).find((c) => c.personId === chosen.personId);
      const shield = casting?.spells.find((s) => s.name === SHIELD);
      const way = casting && shield ? shieldWay(casting.slots, shield) : null;
      if (!way) throw new UserError(`${chosen.who} has no way to cast Shield left.`, 409);
      castSpell(world, storyId, { personId: chosen.personId, spell: SHIELD, slot: way.slot, targets: [], ...(way.free ? { free: true } : {}) }, opts);
      // Its +5 to Armor Class is on them now, kept by the casting's own line: the attack made again meets it.
      answer = { name: SHIELD };
    } else {
      const used = useFeature(world, storyId, { personId: chosen.personId, action: chosen.id }, { ...opts, answering: true });
      answer = { name: chosen.name, ...(used.use?.answer ?? {}) };
    }
    // A die of it that somebody threw again with Heroic Inspiration stays thrown again, and stays spent.
    return attackWith(world, storyId, hit.roll.again!.asked, { ...opts, again: { drawn: hit.roll.again!.drawn, answer, ...(hit.roll.inspired ? { inspired: hit.roll.inspired } : {}), ...(hit.roll.mended ? { mended: hit.roll.mended } : {}) } });
  });
}
