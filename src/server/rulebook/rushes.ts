// The Bonus Actions of a stat block that move somebody, or follow a blow with another (src/shared/rulebook-rushes.ts;
// docs/rulebook.md R229): a Blink Dog's Teleport, a Bulette's Leap, a Troll's Charge, a gnoll's Rampage, an Ettercap's
// Reel, a Clay Golem's Hasten, a Weretiger's Prowl. A Roper's Reel is an action of its Multiattack, and is here with them (R273). Each is a button beside the actions of acts.ts and makes one line, which pays for it and
// says what it gives. Where it moves somebody on a map, the steps are walked and the reach they leave is struck at as
// for any walk (board.ts).

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { attacksOf } from "../../shared/rulebook-attack.ts";
import { TREE_FEET, standOf, straightWay, treePairs, type Way } from "../../shared/rulebook-board.ts";
import { fallDice, heightOf } from "../../shared/rulebook-aloft.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import { bookCondition, type Sheet } from "../../shared/rulebook-play.ts";
import { bloodOn, isHaul, rushesOf, type Rush } from "../../shared/rulebook-rushes.ts";
import { tetheredIn, tetheredWhy } from "../../shared/rulebook-swallow.ts";
import { holding } from "../../shared/rulebook-grapple.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { listed } from "../../shared/rulebook-rest.ts";
import type { Apart } from "../../shared/rulebook-tell.ts";
import { actCost, feetLeft, missing, type Spends, type TurnLeft } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { actsSpent, askedOf, spentWhy } from "./acts.ts";
import { boardNow, walkOf, walkWay } from "./board.ts";
import { slowedBy } from "../../shared/rulebook-tell.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { fightNow, markTell } from "./fight.ts";
import { sceneIds, standingNow } from "./full.ts";
import { gripOff } from "./grapple.ts";
import { flies, overGround, upOnWings } from "./height.ts";
import { countedConditions } from "./light.ts";
import { reachesNow } from "./reaches.ts";
import { sheetIn } from "./shape.ts";
import { charge, lastingNow, linesNow, stanceNow, turnLeftNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";
import { mustReach } from "./wards.ts";

type Person = { id: number; name: string };

const askedFor = (raw: unknown): string => ((id) => (typeof id === "string" && id.startsWith(ACT_ID) ? id.slice(ACT_ID.length) : ""))((raw as { action?: unknown } | null)?.action);

/** Whether a request is for one of these, and not for an action that asks for a saving throw. */
export function isRush(world: WorldDb, storyId: number, raw: unknown): boolean {
  const id = Number((raw as { personId?: unknown } | null)?.personId);
  return world.getPerson(id) !== undefined && rushesOf(sheetIn(world, storyId, id)).some((x) => x.name === askedFor(raw));
}

/** How far a charge goes: their Speed, or half of it. */
const chargeFeet = (speed: number, half: boolean): number => (half ? Math.floor(speed / 2) : speed);

/** The way a charge takes at somebody on the map: undefined when the fight is on none, null when no step of it goes there. `swims`: only through deep water. */
export function chargeAt(world: WorldDb, storyId: number, person: Person, half: boolean, targetId: number, swims = false): Way | null | undefined {
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, person.id, board);
  const target = board && standOf(board, targetId);
  if (!board || !v || !target) return undefined;
  const now = vitalsNow(world, storyId, person.id);
  const ground = swims && !board.ground.deep ? { ...board.ground, rows: board.ground.rows.map((r) => r.replace(/[^Dd]/g, "#")) } : board.ground;
  return straightWay(ground, v, target, chargeFeet(swims ? (now.sunk ? now.speed : 0) : now.speed, half));
}

/** What one of them takes of a turn, or why it cannot be paid. */
const costOf = (left: TurnLeft, mine: boolean, sheet: Sheet, rush: Rush): Omit<Spends, "personId"> | { problem: string } =>
  rush.action ? actCost(left, mine, sheet, rush.name) : ((lacks) => (lacks ? { problem: lacks } : { costs: ["bonus"] as const }))(missing(left, mine, ["bonus"]));

/** Whom they have hold of. */
const heldNow = (world: WorldDb, storyId: number, by: number): number[] => [...new Set(lastingNow(world, storyId).filter((g) => g.what === "grappled" && g.by === by).map((g) => g.personId))];

/** How many feet a Swoop can take somebody up: half a Fly Speed, in the steps a fall is counted by. */
export const swoopFeet = (world: WorldDb, storyId: number, personId: number): number =>
  Math.floor(Math.max(0, (vitalsNow(world, storyId, personId).fly?.feet ?? 0) - slowedBy(stanceNow(world, storyId), personId)) / 2 / 10) * 10;

/** Whoever one of these can be used on now: nobody, where it is for nobody else. */
function marks(world: WorldDb, storyId: number, person: Person, rush: Rush): number[] {
  const { does } = rush;
  const fight = fightNow(world, storyId);
  const reaches = reachesNow(world, storyId, person);
  if (does.is === "reels") {
    const on = lastingNow(world, storyId);
    const held = new Set(on.filter((g) => g.what === "restrained" && g.by === person.id && g.source === does.by).map((g) => g.personId));
    return [...held].filter((id) => standingNow(world, storyId, id).state !== "dead" && reaches.far(id, { feet: does.within }) === "");
  }
  if (does.is === "swoops") return [...new Set(holding(lastingNow(world, storyId), person.id).map((g) => g.personId))];
  if (does.is !== "charges" || !fight) return [];
  const side = fight.fighters.find((f) => f.personId === person.id)?.side;
  return sceneIds(world, storyId).filter((id) => {
    if (!fight.fighters.some((f) => f.personId === id && f.side !== side) || standingNow(world, storyId, id).state !== "up") return false;
    return reaches.far(id, { feet: Number.POSITIVE_INFINITY, sees: true }) === "" && chargeAt(world, storyId, person, does.half, id, does.swims) !== null;
  });
}

/** Why one of these cannot be used now, as things stand, or nothing. Whom it is for is asked elsewhere. */
function rushWhy(world: WorldDb, storyId: number, person: Person, rush: Rush): string {
  const { does } = rush;
  const spent = spentWhy(rush, actsSpent(world, storyId, person.id));
  if (spent) return spent;
  const turn = turnLeftNow(world, storyId, person.id);
  const cost = turn ? costOf(turn.left, turn.mine, sheetIn(world, storyId, person.id), rush) : undefined;
  if (cost && "problem" in cost) return cost.problem;
  if (does.is === "hauls") return heldNow(world, storyId, person.id).length > 0 ? "" : "They have hold of nobody.";
  if (does.is === "swoops") {
    if (marks(world, storyId, person, rush).length === 0) return "They have hold of nobody.";
    if (!turn) return "It is for a fight, where feet are counted.";
    return !flies(world, storyId, person.id) || turn.left.still || swoopFeet(world, storyId, person.id) < 10 ? "They cannot fly from where they are." : "";
  }
  const { speed, sunk, swim } = vitalsNow(world, storyId, person.id);
  // Without a map nobody is known to be under water.
  if ((does.is === "darts" || (does.is === "charges" && does.swims)) && !(sunk && swim)) return "They do that under water only.";
  if (does.is === "leaps" || does.is === "charges") {
    if (countedConditions(world, storyId, person.id).some((c) => bookCondition(c.name)?.key === "prone")) return `They are on the ground, and ${does.is === "leaps" ? "do not jump" : "charge nobody"} from there.`;
    if (speed <= 0 || turn?.left.still) return "They cannot move from where they are.";
  }
  if (does.is === "leaps" && turn && feetLeft(turn.left, speed) < does.costs) return `It takes ${does.costs} feet of their movement, and they have ${feetLeft(turn.left, speed)} left.`;
  if (does.is === "teleports" && does.trees !== undefined) {
    const board = boardNow(world, storyId);
    const me = board ? standOf(board, person.id) : undefined;
    const pairs = board && me ? treePairs(board.ground, me, does.trees) : undefined;
    if (pairs && !pairs.some((p) => p.out.length > 0)) return pairs.length === 0 ? `There is no tree within ${TREE_FEET} feet of them to step into.` : `There is no other tree within ${does.trees} feet of that one to come out of.`;
  }
  if (does.is === "rampages") {
    if (!attacksOf(sheetIn(world, storyId, person.id)).some((a) => a.name === does.attack)) return `Their sheet has no ${does.attack}.`;
    if (!turn || bloodOn(linesNow(world, storyId), person.id) === undefined) return "It comes right after they damage somebody who was Bloodied already.";
  }
  if ((does.is === "prowls" || does.is === "darts") && turn && (speed <= 0 || turn.left.still)) return "They cannot move from where they are.";
  if ((does.is === "hastens" || does.is === "prowls") && !turn) return "It is for a fight, where feet are counted.";
  if (does.is === "charges" && marks(world, storyId, person, rush).length === 0) return `There is no enemy they can see and ${does.swims ? "swim" : "run"} straight at.`;
  if (does.is === "reels" && marks(world, storyId, person, rush).length === 0) return `Nobody within ${does.within} feet of them is held by their ${does.by}.`;
  return "";
}

/** From how high they let go: the highest first. */
const swoopAsks = (from: number, up: number): ActionView["asks"][number] => ({
  kind: "choice",
  label: "From how high",
  options: Array.from({ length: up / 10 }, (_, n) => up - n * 10).map((feet) => ({ id: String(feet), name: `${from + feet} feet: a fall of ${fallDice(from + feet)}d6` })),
});

/** What each of them looks like on the screen where class features are used, and why one cannot be used now. */
export function rushViews(world: WorldDb, storyId: number, person: Person): ActionView[] {
  return rushesOf(sheetIn(world, storyId, person.id)).map((rush): ActionView => {
    const aims = rush.does.is === "charges" || rush.does.is === "reels" || rush.does.is === "swoops";
    const why = rushWhy(world, storyId, person, rush);
    const highest = rush.does.is === "swoops" ? swoopFeet(world, storyId, person.id) : 0;
    return {
      id: `${ACT_ID}${rush.name}`,
      name: rush.name,
      feature: rush.name,
      says: rush.text,
      takes: rush.action ? "action" : "bonus",
      costs: rush.action ? "" : "a Bonus Action",
      asks: aims ? [{ kind: "target", label: rush.does.is === "charges" ? (rush.does.swims ? "Who they swim at" : "Who they run at") : rush.does.is === "swoops" ? "Who they drop" : "Who they pull closer", self: false, others: true, only: marks(world, storyId, person, rush) }, ...(highest > 0 ? [swoopAsks(heightOf(lastingNow(world, storyId), person.id), highest)] : [])] : [],
      why,
    };
  });
}

/** Somebody uses one of them. `{ personId, action, target? }`: its id, and whom it is for where it is for somebody. */
export function useRush(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, r, person, here, sheet } = askedOf(world, storyId, raw, opts);
  const rush = rushesOf(sheet).find((x) => x.name === askedFor(raw));
  if (!rush) throw new UserError(`${person.name}'s sheet has no such action.`, 409);
  const why = rushWhy(world, storyId, person, rush);
  if (why) throw new UserError(`${person.name}: ${why}`, 409);
  const { does } = rush;
  const target = here.includes(Number(r.target)) ? world.getPerson(Number(r.target)) : undefined;
  if (does.is === "charges" || does.is === "reels" || does.is === "swoops") {
    if (!target) throw new UserError(`Say who ${rush.name} is for.`);
    mustReach(world, storyId, person, target);
    if (!marks(world, storyId, person, rush).includes(target.id)) throw new UserError(does.is === "charges" ? `${person.name} cannot ${does.swims ? "swim" : "run"} straight at ${target.name} from where they are.` : does.is === "swoops" ? `${person.name} does not have hold of ${target.name}.` : `${target.name} is not held by ${person.name}'s ${does.by}, or is more than ${does.within} feet away.`, 409);
  }
  const climb = does.is === "swoops" ? Number(r.choice ?? swoopFeet(world, storyId, person.id)) : 0;
  if (does.is === "swoops" && !(climb >= 10 && climb % 10 === 0 && climb <= swoopFeet(world, storyId, person.id))) throw new UserError("Say from how high.");
  const tether = does.is === "teleports" ? tetheredIn(lastingNow(world, storyId), person.id) : undefined;
  if (tether) throw new UserError(tetheredWhy(person.name, world.getPerson(tether.by)?.name ?? "What holds them", tether), 409);

  beginRoll("use", raw);
  const use: UseRoll = { personId: person.id, who: person.name, action: `${ACT_ID}${rush.name}`, name: rush.name, spent: [], notes: rush.yours ? [`For the story to tell: ${rush.yours}`] : [] };
  const away: Apart[] = [];
  const lifts: Lift[] = [];
  const gives: Given[] = [];
  let spends: Omit<Spends, "personId"> = { costs: ["bonus"] };
  let says = "";
  let way: Way | null | undefined;
  if (does.is === "teleports") {
    use.jump = { feet: does.feet, ...(does.trees !== undefined ? { trees: does.trees, unseen: true as const } : {}) };
    says = does.trees !== undefined ? `${person.name} steps into a tree, and out of another no more than ${does.trees} feet from it.` : `${person.name} vanishes, and stands somewhere else they could see, no more than ${does.feet} feet away.`;
  } else if (does.is === "leaps") {
    use.jump = { feet: does.feet, leaps: true };
    spends = { costs: ["bonus"], feet: does.costs };
    says = `${person.name} springs, and can come down anywhere within ${does.feet} feet.`;
  } else if (does.is === "charges") {
    way = chargeAt(world, storyId, person, does.half, target!.id, does.swims);
    // On a map the run is made at once: it takes as many feet as it gives, and nothing of their own.
    spends = { costs: ["bonus"], gives: { feet: way ? way.feet : chargeFeet(vitalsNow(world, storyId, person.id).speed, does.half) } };
    says = `${person.name} ${does.swims ? "shoots through the water" : "charges"} straight at ${target!.name}.`;
  } else if (does.is === "darts") {
    spends = { costs: ["bonus"], gives: { step: does.half ? true : "whole" } };
    says = `${person.name} is off in a burst of bubbles: up to ${does.half ? "half their" : "their whole"} Swim Speed, with no opening for anyone.`;
  } else if (does.is === "rampages") {
    spends = { costs: ["bonus"], gives: { half: true, blow: does.attack } };
    says = `The sight of blood drives ${person.name} on: up to half their Speed, and one ${does.attack} more.`;
  } else if (does.is === "reels") {
    away.push({ personId: target!.id, near: person.id, feet: does.feet });
    says = `${person.name} pulls ${target!.name} up to ${does.feet} feet closer.`;
  } else if (does.is === "hauls") {
    const held = heldNow(world, storyId, person.id);
    for (const id of held) away.push({ personId: id, near: person.id, feet: does.feet });
    says = `${person.name} pulls ${listed(held.map((id) => world.getPerson(id)?.name ?? ""))} up to ${does.feet} feet closer.`;
  } else if (does.is === "swoops") {
    const on = lastingNow(world, storyId);
    const high = heightOf(on, person.id) + climb;
    const up = upOnWings(person, high);
    for (const g of holding(on, person.id).filter((x) => x.personId === target!.id)) lifts.push(...gripOff(on, target!.id, person.id, g.source));
    // Nothing but wings of their own keeps them up there, and whoever has none falls at once (`settleFalls`). Somebody a
    // spell has floating is where that spell has them.
    const floats = on.some((g) => g.what === "aloft" && g.personId === target!.id && g.passed);
    gives.push(up, ...(floats ? [] : [upOnWings(target!, high)]));
    lifts.push(...overGround(on, up), ...overGround(on, { ...up, personId: target!.id }));
    if (!boardNow(world, storyId)) away.push({ personId: person.id });
    says = `${person.name} carries ${target!.name} up to ${high} feet above the ground, and lets go.`;
  } else if (does.is === "prowls") {
    spends = { costs: ["bonus"], gives: { prowl: true } };
    says = `${person.name} prowls: up to their whole Speed at once, with no opening for anyone, and out of sight at the end of it where there is somewhere to hide.`;
  } else {
    use.what = "Disengage";
    spends = { costs: ["bonus"], dash: true };
    says = `${person.name} moves twice as fast, and nobody gets an opening at them.`;
  }
  const paid = charge(world, storyId, person, ({ left, mine }) => ((cost) => ("problem" in cost || isHaul(rush) ? cost : rush.action ? { ...cost, ...(spends.gives ? { gives: spends.gives } : {}) } : spends))(costOf(left, mine, sheet, rush)));
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid, ...(away.length > 0 ? { away } : {}), ...(lifts.length > 0 ? { lifts } : {}), ...(gives.length > 0 ? { gives } : {}) };
  const first = writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${person.name} uses ${rush.name}. ${says}`, data: roll }).id;
  if (way) {
    walkWay(world, storyId, person.id, way);
    markTell(world, storyId, first, world.listMessages(storyId).filter((m) => m.id >= first).length);
  }
  return roll;
}
