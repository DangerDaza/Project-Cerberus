// Playing by the rule book, the Full way: one attack.
//
// The app rolls the d20 and the damage, never the AI and never the browser.
// The attack goes into the story as one dice line. When it hits and does
// damage, that same line carries what happened to the target's Hit Points
// (`book`), so how they stand is still read back from the story and from
// nowhere else.

import {
  ATTACK_EFFECTS,
  COVERS,
  PLAIN_ATTACK,
  attackLine,
  attacksOf,
  conditionsFor,
  damageTaken,
  howOf,
  planAttack,
  rollDamage,
  throwAttack,
  type AttackInput,
  type AttackRoll,
} from "../../shared/rulebook-attack.ts";
import { applyEvent, eventLine, standingOf, vitalsOf, type BookEvent, type Stood } from "../../shared/rulebook-full.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bookEvents, fateOf, requireFull, sceneIds } from "./full.ts";
import { endureOf } from "./full.ts";
import { castingNow, holdCheck } from "./hold.ts";
import { bookDice, countedConditions, sheetOf, withDice } from "./light.ts";
import { hindersOf } from "../../shared/rulebook-armor.ts";
import { askedOf, lessWhy, lessened, type Drawn, type HitAnswer } from "../../shared/rulebook-answers.ts";
import { heldLine } from "../../shared/rulebook-spells.ts";
import { strikeOf } from "../../shared/rulebook-strikes.ts";
import { bookCondition, planCheck, throwCheck } from "../../shared/rulebook-play.ts";
import { SWAPS, canSwap, masteryOf, modifierWith, riderLeft, type Mastery, type MasteryDone } from "../../shared/rulebook-mastery.ts";
import type { Stance } from "../../shared/rulebook-tell.ts";
import { classKeyOf, classStateOf, retaliates } from "../../shared/rulebook-classes.ts";
import { attackCost, barelyWhy, openingCost, strikeBack } from "../../shared/rulebook-turn.ts";
import { charge, d4sNow, lastingNow, leanNow, stanceNow, turnLeftNow } from "./stance.ts";
import { hitsOf } from "./hits.ts";
import { GREAT, RECKLESS, SAVAGE, featsOf, greatWeapon, greatWhy, heldTicks, savage, strengthKnown, twoHands, wildAgainst, withStrength } from "../../shared/rulebook-hits.ts";
import { strikeTicks } from "../../shared/rulebook-strikes.ts";
import { weaponOf } from "../../shared/rulebook-mastery.ts";
import { usesNow, vitalsNow } from "./used.ts";

const id = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** Whether an enemy who could make something of it stands within reach of them: a shot or a spell at range has Disadvantage then. */
export function pressedBy(world: WorldDb, storyId: number, stance: Stance, personId: number): boolean {
  const events = bookEvents(world, storyId);
  return [...(stance.near.get(personId) ?? [])].some((id) => {
    if (standingOf(events, id, vitalsNow(world, storyId, id).hpMax).state !== "up") return false;
    // playing-the-game/combat/ranged-attacks: "an enemy who can see you and doesn't have the Incapacitated condition".
    return !countedConditions(world, storyId, id).some((c) => /^blinded$/i.test(c.name.trim()) || ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
  });
}

/**
 * Roll one attack by someone in the scene against someone else in it. The
 * result goes into the story as a dice line, belongs to the next reply, and
 * comes off with Undo like any other roll.
 */
export function attackWith(world: WorldDb, storyId: number, raw: unknown, opts: AttackOpts): DiceRoll {
  // Every die the attack draws is kept with its line, and what was asked: answered by a Reaction, the same attack is
  // made again with the same dice (src/shared/rulebook-answers.ts).
  const { out, drawn } = withDice(() => makeAttack(world, storyId, raw, opts), opts.again?.drawn);
  const roll: DiceRoll = { ...out.roll, again: { asked: askedOf(raw), drawn }, ...(opts.again ? { answered: opts.again.answer.name } : {}) };
  world.addMessage({ storyId, sceneId: out.sceneId, turnId: null, role: "event", kind: "dice", text: out.text, data: roll });
  return roll;
}

export interface AttackOpts {
  writing: boolean;
  /** An Opportunity Attack the app makes for someone, and why. */
  chance?: string;
  /** The attack is made again as it was, with a Reaction's answer in it: the dice it drew the first time, and what the answer does. */
  again?: { drawn: Drawn; answer: HitAnswer };
}

function makeAttack(world: WorldDb, storyId: number, raw: unknown, opts: AttackOpts): { roll: DiceRoll; text: string; sceneId: number } {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const attacker = world.getPerson(id(r.personId));
  const target = world.getPerson(id(r.targetId));
  if (!scene || !attacker || !target) throw new UserError("Say who attacks, and whom.", 404);
  const here = sceneIds(world, storyId);
  if (!here.includes(attacker.id)) throw new UserError(`${attacker.name} is not in the scene.`);
  if (!here.includes(target.id)) throw new UserError(`${target.name} is not in the scene.`);
  if (attacker.id === target.id) throw new UserError("Nobody attacks themselves. Deal that damage from \"Hit Points\".");

  const sheet = sheetOf(world, attacker.id);
  const wanted = typeof r.attack === "string" ? r.attack.trim().toLowerCase() : "";
  const onSheet = attacksOf(sheet).find((a) => a.name.toLowerCase() === wanted);
  if (!onSheet) throw new UserError(`${attacker.name} has no attack by that name. Their attacks are on their sheet, which opens from their own page under People.`);

  const events = bookEvents(world, storyId);
  // A raging Barbarian takes half of Bludgeoning, Piercing and Slashing damage.
  const targetVitals = vitalsNow(world, storyId, target.id);
  const max = targetVitals.hpMax;
  const before = standingOf(events, target.id, max);
  const own = standingOf(events, attacker.id, vitalsOf(sheet).hpMax);
  if (own.state === "dead") throw new UserError(`${attacker.name} is dead, and attacks nobody.`, 409);
  if (before.state === "dead") throw new UserError(`${target.name} is dead already.`, 409);
  // What is left of their turn before this attack, when a fight is on and they are in it.
  const turn = turnLeftNow(world, storyId, attacker.id);
  // What the player told the narrator in this fight: who is behind something, whose next blow is easier, who guards themselves.
  const stance = stanceNow(world, storyId);
  // A blow outside what the turn holds: an Opportunity Attack, or a Berserker's Retaliation.
  const runs = stance.ran.get(target.id)?.has(attacker.id) === true;
  const chance = opts.chance ?? (r.back !== true ? "" : runs ? `An Opportunity Attack, as ${target.name} turns to run.` : `${attacker.name} strikes back at once.`);
  const back = chance !== "";
  if (back && !opts.chance && !runs && !retaliates(classStateOf(sheet))) throw new UserError(`${attacker.name} has no Retaliation to strike back with.`, 409);
  if (back && onSheet.reach === "ranged") throw new UserError("That takes a melee attack.", 409);
  // An Open Hand Monk's Addle (classes/monk/monk-subclass-warrior-of-the-open-hand/level-3-open-hand-technique):
  // "The target can't make Opportunity Attacks until the start of its next turn."
  if ((opts.chance || (back && runs)) && lastingNow(world, storyId).some((g) => g.what === "addled" && g.personId === attacker.id)) throw new UserError(`${attacker.name} can make no Opportunity Attack until their next turn begins.`, 409);
  const paid = charge(world, storyId, attacker, ({ left, mine }) => opts.chance || (back && runs) ? openingCost(left) : back ? strikeBack(left, target.id) : attackCost(left, mine, sheet, onSheet, target.id));

  const how = howOf(onSheet, r.how === "ranged" && !back ? "ranged" : "melee");
  // What was used this turn already, and who attacks recklessly (docs/rulebook.md R60).
  const hits = hitsOf(world, storyId);
  const strength = withStrength(sheet, onSheet, how);
  const wild: string[] = [];
  if (turn && hits.reckless.has(attacker.id) && strength) wild.push("Reckless Attack: Advantage on their attacks made with Strength until their next turn begins.");
  if (hits.fighting && hits.reckless.has(target.id)) wild.push(wildAgainst(target.name));
  const behind = how === "ranged" ? stance.places.get(target.id)?.cover : undefined;
  const cover = COVERS.find((c) => c.id === r.cover)?.id ?? behind ?? "none";
  const lean = leanNow(world, storyId, attacker.id, target.id, target.name, stance);
  // What their class adds: Rage Damage, Sneak Attack and the like, each a tick of the panel.
  const theirs = usesNow(world, storyId, attacker.id);
  const asked = Array.isArray(r.extras) ? r.extras.filter((x): x is string => typeof x === "string") : [];
  // What is once a turn stays once a turn, and a Reckless Attack is decided with the first attack of a turn.
  const allowed = heldTicks(asked, {
    fighting: !!turn,
    // A blow struck back, or at someone who turns to run, is no attack of their own turn, so nothing is decided with it.
    mine: back ? false : (turn?.mine ?? true),
    attacked: turn?.left.attacked ?? false,
    used: turn ? hits.used(attacker.id) : [],
    reckless: !!turn && hits.reckless.has(attacker.id),
    strength,
    raging: classKeyOf(theirs?.cls?.cls) === "barbarian" && (theirs?.state.on ?? []).includes("rage"),
    known: strengthKnown(sheet, onSheet),
  });
  const strikeScene = { how, kind: onSheet.damage[0]?.kind ?? "", targetHurt: before.hp < max, attack: onSheet.name, holding: castingNow(world, storyId, attacker.id).holding } as const;
  // A Monk's Empowered Strikes change the type of the attack's own damage; everything else only adds to it.
  // equipment/weapons/properties/light and mastery-properties/cleave: "don't add your ability modifier to that damage unless that modifier is negative".
  const modifier = modifierWith(sheet, onSheet);
  const barely = paid.spends ? barelyWhy(paid.spends, JSON.stringify(sheet.character ?? {}).includes('"two-weapon-fighting"')) : "";
  const dealtBy = barely ? onSheet.damage.map((d, i) => (i === 0 ? { ...d, plus: d.plus - Math.max(0, Math.min(d.plus, modifier)) } : d)) : onSheet.damage;
  const withTicks = (ticks: readonly string[]) => {
    const strike = strikeOf(theirs?.cls ?? null, theirs?.state.on ?? [], ticks, strikeScene);
    const ownDamage = strike.kind ? dealtBy.map((d) => ({ ...d, kind: strike.kind! })) : dealtBy;
    return { strike, ownDamage, attack: { ...onSheet, bonus: onSheet.bonus + strike.toHit, damage: [...ownDamage, ...strike.damage] } };
  };
  let ticked = allowed.ticks;
  let { strike, ownDamage, attack } = withTicks(ticked);
  const input: AttackInput = {
    ...PLAIN_ATTACK,
    how,
    // A blow by hand is struck from beside them unless the player says it reached farther; a shot is not.
    close: how === "ranged" && stance.near.get(attacker.id)?.has(target.id) ? true : typeof r.close === "boolean" ? r.close : how === "melee",
    longRange: r.longRange === true,
    crowded: r.crowded === true || (how === "ranged" && pressedBy(world, storyId, stance, attacker.id)),
    cover,
    advantage: r.advantage === true || lean.better.length > 0 || wild.length > 0,
    disadvantage: r.disadvantage === true || lean.worse.length > 0,
    fearOutOfSight: r.fearOutOfSight === true,
    onGrappler: r.onGrappler === true,
    knockOut: r.knockOut === true,
  };
  const names = (personId: number): string[] => countedConditions(world, storyId, personId).map((c) => c.name);
  /** Laid down by Topple, until their own turn begins. */
  const down = (personId: number): string[] => (stance.prone.has(personId) && !names(personId).some((n) => /^prone$/i.test(n.trim())) ? ["Prone"] : []);
  const planned = () =>
    planAttack(attack, conditionsFor([...names(attacker.id), ...down(attacker.id)], own), conditionsFor([...names(target.id), ...down(target.id)], before), targetVitals.ac, input, {
      features: sheet.features,
      targetFeatures: sheetOf(world, target.id).features,
      untrained: hindersOf(sheet).untrained,
      ...(strike.advantage ? { advantage: strike.advantage } : {}),
      ...(strike.forgo ? { forgo: true } : {}),
    });
  let plan = planned();
  // classes/rogue/rogue-class-features/level-1-sneak-attack: with an ally beside the target it needs no Advantage, as long as "you don't have Disadvantage on the attack roll".
  if (plan.mode === "disadvantage" && ticked.some((t) => t === "sneak-attack")) {
    ticked = ticked.filter((t) => t !== "sneak-attack" && !t.startsWith("cunning-"));
    allowed.why.push("Sneak Attack was left out: the attack is rolled with Disadvantage.");
    ({ strike, ownDamage, attack } = withTicks(ticked));
    plan = planned();
  }
  if (plan.cannot) throw new UserError(plan.cannot, 409);
  // Bless and Bane: a d4 on the attack roll, or off it (docs/rulebook.md R64).
  const d4 = d4sNow(world, storyId, attacker.id, (sides) => bookDice.die(sides));
  plan.bonus += d4.plus;
  plan.because.push(...d4.because);
  // A Bard's Cutting Words: "subtract the number rolled from the creature's roll".
  const answer = opts.again?.answer;
  if (answer?.off) {
    plan.penalty += answer.off;
    plan.because.push(`${answer.name}: ${answer.off} comes off the attack roll.`);
  }

  const thrown = throwAttack(plan, () => bookDice.d20());
  let rolled = thrown.hit ? rollDamage(attack.damage, thrown.crit, (sides) => bookDice.die(sides)) : [];
  // What a feat does to the weapon's own dice, the first on the sheet's attack: Savage Attacker rolls them twice, once a turn, and
  // Great Weapon Fighting counts a 1 or a 2 as 3. A die that a class feature or a spell adds is not the weapon's.
  const feats = featsOf(sheet);
  const featsDone: string[] = [];
  const featWhy: string[] = [];
  const first = onSheet.damage.length > 0 ? rolled[0] : undefined;
  if (first && first.dice.length > 0) {
    const great = feats.includes(GREAT) && twoHands(onSheet, how);
    const raise = (r: (typeof rolled)[number]) => (great ? greatWeapon(r) : { rolled: r, raised: 0 });
    let kept = raise(first);
    if (feats.includes(SAVAGE) && weaponOf(onSheet) && !(turn && hits.used(attacker.id).includes(SAVAGE))) {
      const again = raise(rollDamage([attack.damage[0]!], thrown.crit, (sides) => bookDice.die(sides))[0]!);
      const better = savage(kept.rolled, again.rolled);
      if (better.rolled === again.rolled) kept = again;
      featWhy.push(better.why);
      featsDone.push(SAVAGE);
    }
    if (kept.raised > 0) {
      featWhy.push(greatWhy(kept.raised));
      featsDone.push(GREAT);
    }
    rolled = [kept.rolled, ...rolled.slice(1)];
  }
  // The ticks that counted, kept with the line: what is once a turn is read back from them.
  const offered = strikeTicks(theirs?.cls ?? null, theirs?.state.on ?? [], how, strikeScene).map((t) => t.id as string);
  const counted = [...new Set(ticked.map((t) => t.split(":")[0] ?? "").filter((t) => offered.includes(t)))].filter((t) => thrown.hit || t === RECKLESS || t === "brutal-strike");
  const made: AttackRoll = {
    personId: attacker.id,
    who: attacker.name,
    targetId: target.id,
    target: target.name,
    name: attack.name,
    how: plan.how,
    mode: plan.mode,
    dice: thrown.dice,
    bonus: plan.bonus,
    penalty: plan.penalty,
    ac: plan.ac,
    hit: thrown.hit,
    crit: thrown.crit,
    because: [
      ...lean.better,
      ...wild,
      ...lean.worse,
      ...plan.because.filter((b) => !(b === "Advantage, as asked." && r.advantage !== true) && !(b === "Disadvantage, as asked." && r.disadvantage !== true)),
      ...(barely ? [barely] : []),
      ...strike.hitWhy,
      ...thrown.notes,
      ...(thrown.hit ? strike.damageWhy : []),
      ...featWhy,
      ...allowed.why,
    ],
    ...(counted.length > 0 ? { extras: counted } : {}),
    ...(featsDone.length > 0 ? { feats: featsDone } : {}),
    damage: rolled,
    rider: thrown.hit ? riderLeft(attack.rider) : "",
    ...(chance ? { chance } : {}),
  };

  let event: BookEvent | undefined;
  let stood: Stood | undefined;
  // The weapon's mastery property, for whoever has it.
  const swapped = canSwap(sheet) ? SWAPS.find((m) => m === r.mastery) : undefined;
  const theirMastery = masteryOf(sheet, onSheet);
  const mastery = theirMastery && (swapped ?? theirMastery);
  // equipment/weapons/mastery-properties/graze: on a miss, "damage to that creature equal to the ability modifier you used".
  const grazed = mastery === "Graze" && !thrown.hit && modifier > 0 && onSheet.damage[0] ? [{ sides: 0, kind: ownDamage[0]!.kind, plus: modifier, dice: [], total: modifier }] : [];
  const whole = thrown.hit ? rolled : grazed;
  // Uncanny Dodge halves a hit's damage and Deflect Attacks takes a number off it, before the target's defences.
  const less = answer && thrown.hit && (answer.halve || answer.less) ? lessened(whole, answer) : undefined;
  const hurt = less ? less.parts : whole;
  if (less) made.because.push(lessWhy(answer!, less.before, less.after));
  if (hurt.length > 0) {
    const { dealt, taken, because } = damageTaken(hurt, targetVitals);
    const kinds = new Set(hurt.map((d) => d.kind));
    event = {
      type: "damage",
      personId: target.id,
      who: target.name,
      amount: dealt,
      // Damage of more than one type has no one name; each type was taken through their defences by itself.
      kind: kinds.size === 1 ? hurt[0]!.kind : "",
      taken,
      crit: thrown.crit,
      knockOut: plan.knockOut,
      max,
      fate: fateOf(world, storyId, target.id),
      because,
      ...endureOf(world, storyId, target.id),
    };
    stood = { before, after: applyEvent(before, event), max };
  }

  const dealtAny = event?.type === "damage" && event.taken > 0;
  const stands = (stood?.after ?? before).state === "up";
  const did = mastery ? masteryDone(mastery, { hit: thrown.hit, how, dealt: dealtAny, stands, grazed: grazed.length > 0 }) : undefined;
  if (did) made.mastery = did;

  /** What the mastery came to, or nothing when it had nothing to do. Nobody who is down is pushed, sapped or toppled. */
  function masteryDone(name: Mastery, at: { hit: boolean; how: string; dealt: boolean; stands: boolean; grazed: boolean }): MasteryDone | undefined {
    if (name === "Graze") return at.grazed ? { name, says: `Graze: even the miss catches ${target!.name}.` } : undefined;
    if (name === "Cleave") return at.hit && at.how === "melee" && paid.spends && !paid.spends.costs.includes("cleave") ? { name, says: "" } : undefined;
    if (!at.hit || !at.stands || name === "Nick") return undefined;
    if (name === "Push") return { name, says: `Push: ${target!.name} is driven 10 feet back.` };
    if (name === "Sap") return { name, says: `Sap: ${target!.name} has Disadvantage on their next attack.` };
    if (name === "Topple") {
      const dc = 8 + modifier + sheet.proficiency;
      const check = planCheck(sheetOf(world, target!.id), conditionsFor([...names(target!.id)], stood?.after ?? before), {
        kind: "save",
        raging: usesNow(world, storyId, target!.id)?.state.on.includes("rage") ?? false,
        ability: "con",
        skill: "",
        advantage: false,
        disadvantage: false,
        needsSight: false,
        needsHearing: false,
        fearOutOfSight: false,
      });
      if (!check.fails) check.extra += d4sNow(world, storyId, target!.id, (sides) => bookDice.die(sides)).plus;
      const fell = throwCheck(check, dc, () => bookDice.d20());
      const save = { dc, dice: fell.dice, bonus: check.modifier + check.proficiency + check.extra - check.penalty, success: fell.success };
      return { name, save, says: fell.success ? `Topple: ${target!.name} keeps their feet.` : `Topple: ${target!.name} is knocked to the ground.` };
    }
    if (!at.dealt) return undefined;
    if (name === "Slow") return { name, says: `Slow: ${target!.name} has 10 feet less Speed until ${attacker!.name}'s next turn.` };
    return { name, says: `Vex: ${attacker!.name} has Advantage on the next attack against ${target!.name}.` };
  }

  // Hurt while concentrating on a spell: a saving throw to keep it, in the same line.
  const held = event && stood ? holdCheck(world, storyId, target, event.type === "damage" ? event.taken : 0, stood.after) : undefined;
  const text = `${chance ? `${chance} ` : ""}${attackLine(made)}${did?.name === "Graze" ? ` ${did.says}` : ""}${event && stood ? ` ${eventLine(event, stood)}` : thrown.hit ? " It does no damage of its own." : ""}${did?.says && did.name !== "Graze" ? ` ${did.says}` : ""}${held ? ` ${heldLine(held)}` : ""}`;
  const roll: DiceRoll = {
    label: "",
    sides: 20,
    rolled: thrown.used,
    bonus: plan.bonus - plan.penalty,
    total: thrown.total,
    attack: made,
    ...paid,
    ...(event && stood ? { book: event, stood } : {}),
    ...(held ? { held } : {}),
  };
  return { roll, text, sceneId: scene.id };
}
