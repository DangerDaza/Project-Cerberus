// The spells that stand between somebody and harm, as they answer in play (src/shared/rulebook-wards.ts,
// docs/rulebook.md R168 to R172): the harm a Warding Bond shares, the flames of a Fire Shield, the flare of a Holy Aura,
// and a Blink's die.
//
// What is still to be answered is read from the lines (`owed`), and each answer is a line of the app's own that says
// what it settles, so Undo takes it back and nothing is answered twice.

import { hurtsWhy } from "../../shared/rulebook-area.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import { aKind, kindOf } from "../../shared/rulebook-kind.ts";
import { feebleDie, feebleDamageWhy, lastingFeeble, type Given, type Settled } from "../../shared/rulebook-lasting.ts";
import { SQUARE_FEET, feetApart } from "../../shared/rulebook-map.ts";
import { OIL, oilSays } from "../../shared/rulebook-carried.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { AURA, AURA_FEET, AURA_KINDS, BANISH, BLINK, BOND, BOND_FEET, FLAMES, auraSays, blinkSays, bondOver, bondSays, flamesSay, goneFrom, outOfReach, shieldBurns } from "../../shared/rulebook-wards.ts";
import { halvesSays } from "../../shared/rulebook-clings.ts";
import { swallowedIn } from "../../shared/rulebook-swallow.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { sentAway } from "./away.ts";
import { boardNow } from "./board.ts";
import { apart, dieOf } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "./full.ts";
import { settleGuards } from "./guardian.ts";
import { settleHeads } from "./heads.ts";
import { keptOff, keptOffWhy } from "./proof.ts";
import { touchSays } from "../../shared/rulebook-eaten.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow } from "./stance.ts";

/** A line of the app's own. */
function tells(world: WorldDb, storyId: number, says: string, more: Pick<DiceRoll, "gives" | "lifts" | "settled"> = {}): void {
  const scene = world.currentScene(storyId);
  if (!scene) return;
  const tell: FightTell = { who: "", you: "", says };
  world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true, ...more } satisfies DiceRoll });
}

/** The feet between two who fight on a map; nothing without one. */
export function feetBetween(world: WorldDb, storyId: number, a: number, b: number): number | undefined {
  const board = boardNow(world, storyId);
  const from = board && standOf(board, a);
  const to = board && standOf(board, b);
  return from && to ? feetApart(from, to) : undefined;
}

/** What of it holds now: on a map, a Holy Aura is no more than 30 feet about its caster, and an aura of the world's own as far as it says. */
export const inAura = (world: WorldDb, storyId: number, on: Given[]): Given[] => {
  const far = (g: Given): number | undefined => g.near ?? (g.what === "hallowed" ? AURA_FEET : undefined);
  return on.some((g) => far(g) !== undefined) ? on.filter((g) => far(g) === undefined || g.personId === g.by || (!swallowedIn(on, g.personId) && !swallowedIn(on, g.by) && (feetBetween(world, storyId, g.personId, g.by) ?? 0) <= far(g)!)) : on;
};

const nameOf = (world: WorldDb, id: number): string => world.getPerson(id)?.name ?? "";
const alive = (world: WorldDb, storyId: number, id: number): boolean => standingIn(world, storyId, id).standing.state !== "dead";

/** Hit Points changed by the app's own hand. False where they are out of the story, or dead already. */
function hurts(world: WorldDb, storyId: number, personId: number, amount: number, kind: string, more: { why?: readonly string[]; from: string; settled: Settled }): boolean {
  try {
    changeHitPoints(world, storyId, { personId, action: "damage", amount, kind }, { writing: false, began: true, ...more });
    return true;
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    return false;
  }
}

/** The saving throw a Fiend or an Undead makes that struck somebody inside a Holy Aura. */
function flare(world: WorldDb, storyId: number, g: Pick<Given, "by" | "source">, dc: number, who: number, opts: { writing: boolean }): DiceRoll {
  const name = nameOf(world, who);
  const off = keptOff(world, storyId, who, "blinded", g.by);
  return rollCheckNow(
    world,
    storyId,
    { personId: who, kind: "save", ability: "con", dc, label: g.source, against: ["blinded"], flare: { by: g.by } },
    {
      writing: opts.writing,
      began: true,
      spell: true,
      gives: (success) => (success || off ? [] : [{ what: "blinded", personId: who, who: name, by: g.by, source: g.source, until: "their-end", cast: true }]),
      comes: (success) => [success ? `${name} sees still.` : off ? keptOffWhy(name, "blinded", off) : `${name} is Blinded until their next turn ends.`],
    },
  );
}

/** That saving throw, made again from what was asked for (lasting.ts `checkAgain`). Null when the request was no such roll. */
export function flareAgain(world: WorldDb, storyId: number, request: unknown, opts: { writing: boolean }): DiceRoll | null {
  const r = (request && typeof request === "object" ? request : {}) as { personId?: unknown; dc?: unknown; flare?: { by?: unknown } };
  if (!r.flare || typeof r.flare.by !== "number" || typeof r.personId !== "number" || typeof r.dc !== "number") return null;
  return flare(world, storyId, { by: r.flare.by, source: AURA }, r.dc, r.personId, opts);
}

/** One answer of one ward. */
function answers(world: WorldDb, storyId: number, g: Given): void {
  const settled: Settled = { what: g.what, personId: g.personId, by: g.by };
  if (g.what === "stung") {
    // "A creature that hits the pudding with a melee attack roll takes 4 (1d8) Acid damage." (docs/rulebook.md R226)
    const kind = g.kinds?.[0] ?? "";
    const sides = g.dice?.sides ?? 8;
    const dice = Array.from({ length: g.dice?.count ?? 1 }, () => dieOf(g.by, sides));
    const amount = dice.reduce((a, b) => a + b, 0);
    if (alive(world, storyId, g.personId) && hurts(world, storyId, g.personId, amount, kind, { why: [touchSays(g.who, nameOf(world, g.by)), hurtsWhy(g.source, dice, sides, kind)], from: g.source, settled })) return;
    tells(world, storyId, `${g.source} does ${g.who} no harm.`, { settled });
    return;
  }
  const owed = g.owed![0]!;
  if (g.what === "bonded") {
    // "each time it takes damage, you take the same amount of damage": of no type, so no Resistance of theirs takes from it.
    if (alive(world, storyId, g.by) && hurts(world, storyId, g.by, owed, "", { why: [bondSays(nameOf(world, g.by))], from: BOND, settled })) return;
    tells(world, storyId, `${nameOf(world, g.by)} takes no harm through the bond.`, { settled });
    return;
  }
  if (g.shares) {
    // "the cloaker halves the damage it takes (round down), and the target takes the same amount of damage": of no type,
    // so no Resistance of theirs takes from it (docs/rulebook.md R222).
    if (alive(world, storyId, g.personId) && hurts(world, storyId, g.personId, owed, "", { why: [halvesSays(g.who, nameOf(world, g.by))], from: g.source, settled })) return;
    tells(world, storyId, `${g.who} takes no harm from what ${nameOf(world, g.by)} took.`, { settled });
    return;
  }
  if (g.what === "oiled") {
    // equipment/adventuring-gear/oil-1-sp: "the target takes an extra 5 Fire damage from burning oil."
    if (alive(world, storyId, g.personId) && hurts(world, storyId, g.personId, owed, "Fire", { why: [oilSays(g.who)], from: OIL, settled })) return;
    tells(world, storyId, `The oil on ${g.who} burns away.`, { settled });
    return;
  }
  const attacker = nameOf(world, owed);
  if (g.what === "flames") {
    // "a creature within 5 feet of you": a longer reach on a map keeps out of the flames.
    const near = (feetBetween(world, storyId, owed, g.personId) ?? 0) <= SQUARE_FEET;
    const kind = shieldBurns(g.word ?? "");
    if (near && alive(world, storyId, owed)) {
      const dice = [dieOf(g.by, 8), dieOf(g.by, 8)];
      const feeble = lastingFeeble(lastingNow(world, storyId), g.by);
      const off = feeble ? dieOf(g.by, feebleDie(feeble)) : 0;
      const amount = Math.max(0, dice[0]! + dice[1]! - off);
      const why = [flamesSay(g.who, attacker, kind), hurtsWhy(FLAMES, dice, 8, kind), ...(feeble ? [feebleDamageWhy(feeble, off)] : [])];
      if (amount > 0 && hurts(world, storyId, owed, amount, kind, { why, from: FLAMES, settled })) return;
    }
    tells(world, storyId, `The flames around ${g.who} do not reach ${attacker}.`, { settled });
    return;
  }
  if (g.what === "barbed") {
    const kind = g.kinds?.[0] ?? "";
    const amount = g.amount ?? 0;
    if (alive(world, storyId, owed) && hurts(world, storyId, owed, amount, kind, { why: [`${g.source}: ${attacker} hit ${g.who} by hand, ${amount} ${kind} damage.`], from: g.source, settled })) return;
    tells(world, storyId, `${g.source} does ${attacker} no harm.`, { settled });
    return;
  }
  const kind = kindOf(sheetIn(world, storyId, owed));
  const struck = kind !== undefined && AURA_KINDS.includes(kind) && (feetBetween(world, storyId, g.personId, g.by) ?? 0) <= AURA_FEET && standingIn(world, storyId, owed).standing.state === "up";
  tells(world, storyId, struck ? auraSays(attacker, g.who) : `${attacker} is ${kind ? aKind(kind) : "no Fiend and no Undead"}: ${AURA} does nothing more to them.`, { settled });
  if (!struck) return;
  try {
    flare(world, storyId, g, g.amount ?? 0, owed, { writing: false });
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
  }
}

/** Everything the wards still owe an answer to, in a line each; and the bond of two who have come too far apart. */
export function settleWards(world: WorldDb, storyId: number): void {
  settleGuards(world, storyId);
  settleHeads(world, storyId);
  for (let n = 0; n < 40; n++) {
    const g = lastingNow(world, storyId).find((x) => (x.owed?.length ?? 0) > 0 || x.what === "stung");
    if (!g) break;
    apart(() => answers(world, storyId, g));
  }
  // "or if you and the target become separated by more than 60 feet."
  for (const g of lastingNow(world, storyId).filter((x) => x.what === "bonded")) {
    if ((feetBetween(world, storyId, g.personId, g.by) ?? 0) > BOND_FEET) tells(world, storyId, bondOver(g.who, nameOf(world, g.by)), { lifts: [{ personId: g.personId, by: g.by, source: g.source }] });
  }
}

/** A turn is about to pass. Blink: "Roll 1d6 at the end of each of your turns for the duration." */
export function blinksAtTurnEnd(world: WorldDb, storyId: number, personId: number): void {
  const on = lastingNow(world, storyId);
  const g = on.find((x) => x.what === "blinks" && x.personId === personId);
  if (!g || goneFrom(on, personId) || !alive(world, storyId, personId)) return;
  apart(() => {
    const die = dieOf(personId, 6);
    tells(world, storyId, blinkSays(g.who, die), die >= 4 ? { gives: [{ what: "gone", personId, who: g.who, by: personId, source: BLINK, until: "their-start", cast: true }] } : {});
  });
}

/** spells/spell-descriptions/banishment: "If the target is an Aberration, a Celestial, an Elemental, a Fey, or a Fiend, the target doesn't return if the spell lasts for 1 minute." */
const FROM_ELSEWHERE: readonly string[] = ["Aberration", "Celestial", "Elemental", "Fey", "Fiend"];

/** Whoever a Banishment had as the turn passed and no longer has: only its minute can have run out in that line. */
export function banishedForGood(world: WorldDb, storyId: number, before: readonly Given[]): void {
  const now = lastingNow(world, storyId);
  for (const g of before.filter((x) => x.what === "gone" && x.source === BANISH && !goneFrom(now, x.personId))) {
    const kind = kindOf(sheetIn(world, storyId, g.personId));
    if (!kind || !FROM_ELSEWHERE.includes(kind)) continue;
    tells(world, storyId, `${BANISH} was held for the whole minute: ${g.who}, ${aKind(kind)}, does not come back.`);
    sentAway(world, storyId, g.personId);
  }
}

/** Refuses what gets at nobody: whoever does it, or whoever it is for, is on another plane or shut in a sphere. `undead`: it is meant for the Undead alone. */
export function mustReach(world: WorldDb, storyId: number, by: { id: number; name: string }, target: { id: number; name: string }, undead = false): void {
  const why = outOfReach(lastingNow(world, storyId), by, target, undead);
  if (why) throw new UserError(why, 409);
}
