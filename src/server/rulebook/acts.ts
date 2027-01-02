// Playing by the rule book, the Full way: what a stat block's Actions let somebody do besides attack (docs/rulebook.md
// R225): a dragon's breath, a spider's web, a lion's roar, a ghost's face, a snake's coils. What each does is read off the
// words the sheet keeps (src/shared/rulebook-acts.ts); here it is carried out.
//
// It is one dice line of the story, made of the same parts as a class feature's: whose saving throws it asked for, what
// that did to their Hit Points, what it left on them and what it took of the turn. So Undo takes it back, a roll of it
// can be mended, and everything that reads such a line reads this one.

import type { ActLimit } from "../../shared/rulebook-actwords.ts";
import { ACT_ID, actsNamed, actsOf, learnsSays, type Act } from "../../shared/rulebook-acts.ts";
import { retortsOf } from "../../shared/rulebook-retorts.ts";
import { rushesOf } from "../../shared/rulebook-rushes.ts";
import { criesOf } from "../../shared/rulebook-cries.ts";
import { veilsOf } from "../../shared/rulebook-veils.ts";
import { ATTACK_EFFECTS, averageOf, conditionsFor, damageTaken, type DamagePart, type DamageRolled } from "../../shared/rulebook-attack.ts";
import { armorNamed } from "../../shared/rulebook-armor.ts";
import { listed } from "../../shared/rulebook-aura.ts";
import { saveTotal, useSaveLine, type ActionView, type UseRoll, type UseSave } from "../../shared/rulebook-classes.ts";
import { curseSays } from "../../shared/rulebook-curses.ts";
import { rustable } from "../../shared/rulebook-eaten.ts";
import { asideSays, bulk, engulfGives, engulfSays, sweepSays } from "../../shared/rulebook-engulf.ts";
import { clearSays } from "../../shared/rulebook-trample.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { applyEvent, eventLine, type BookEvent, type Standing } from "../../shared/rulebook-full.ts";
import { holding, sizesOver } from "../../shared/rulebook-grapple.ts";
import { aKind, kindOf, type CreatureKind } from "../../shared/rulebook-kind.ts";
import { feebleDamageWhy, feebleDie, givenWords, lastingFeeble, type Given, type GivenCondition } from "../../shared/rulebook-lasting.ts";
import { givenFrom, type Leaves } from "../../shared/rulebook-leaves.ts";
import { ABILITY_NAME, abilityModifier, bookCondition, incapacitated, planCheck, type Sheet } from "../../shared/rulebook-play.ts";
import { bodyOf, possessorOf, seizedSays, seizeGives } from "../../shared/rulebook-possess.ts";
import type { Reach } from "../../shared/rulebook-reach.ts";
import { followsAlready, notSung, withstood } from "../../shared/rulebook-song.ts";
import { leavesSays, stateSays } from "../../shared/rulebook-rider.ts";
import type { Rising } from "../../shared/rulebook-remains.ts";
import { willRise } from "./remains.ts";
import { woundSays, woundedAlready } from "../../shared/rulebook-wound.ts";
import { honedOn } from "../../shared/rulebook-spell-weapons.ts";
import { heldLine } from "../../shared/rulebook-spells.ts";
import { swallowGives, swallowSays, swallowedBy } from "../../shared/rulebook-swallow.ts";
import type { Apart } from "../../shared/rulebook-tell.ts";
import { sameSquare, type Square, type Stand } from "../../shared/rulebook-map.ts";
import { actCost, type Cost, type Spends, type TurnLeft } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { boardNow, type Wants } from "./board.ts";
import { breaksSays, charmersNow, showsSays } from "./charmed.ts";
import { beginRoll, dieOf, writeRoll } from "./dice.ts";
import { asideFor, chokesIn, goesOver, hasBy, isOver, oneWithWalk, overReaches, overSpares, roomFor, swathsNow } from "./engulf.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, endureOf, fateOf, requireFull, sceneIds, standingNow } from "./full.ts";
import { eats } from "./goods.ts";
import { sizedSheet } from "./grapple.ts";
import { heldNow, holdCheck, spellEvents } from "./hold.ts";
import { rollLean } from "./lean.ts";
import { selfIn } from "./curses.ts";
import { countedConditions } from "./light.ts";
import { quickUsed } from "./quickcast.ts";
import { mending } from "./mends.ts";
import { limpWhy } from "./possess.ts";
import { heldOff, keptOff, keptOffWhy } from "./proof.ts";
import { reachesNow } from "./reaches.ts";
import { sheetIn } from "./shape.ts";
import { charge, d4sNow, lastingNow, turnLeftNow } from "./stance.ts";
import { checkFor, evenOut } from "./throw.ts";
import { traitOf, traitsOf, walksWebs } from "../../shared/rulebook-traits.ts";
import { bodily, type Lot } from "./traits.ts";
import { usesNow, vitalsNow } from "./used.ts";
import { mustReach } from "./wards.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);
type Person = { id: number; name: string };

/** The actions of theirs that the app plays, as they are now: a Druid in a beast's form has the beast's. */
export const actsNow = (world: WorldDb, storyId: number, personId: number): Act[] => actsOf(sheetIn(world, storyId, personId));

/**
 * Which of somebody's actions are used up now. "Recharge X-Y": a monster "can use the stat block part once. At the start
 * of each of the monster's turns, roll 1d6", and a rest brings it back too. Outside a fight nobody's turns are counted,
 * so it is there again with the fight's end. "X/Day" is there again after a Long Rest.
 */
export function actsSpent(world: WorldDb, storyId: number, personId: number): { recharge: Set<string>; day: Map<string, number>; /** The fight that is on is in their lair. */ lair: boolean } {
  const recharge = new Set<string>();
  const day = new Map<string, number>();
  const acts = limitedNow(world, storyId, personId);
  let lair = false;
  if (acts.length === 0) return { recharge, day, lair };
  let fighting = false;
  for (const m of world.listMessages(storyId)) {
    if (m.kind === "scene") recharge.clear();
    if (m.kind !== "dice" || !m.data) continue;
    const d = JSON.parse(m.data) as DiceRoll;
    if (d.fight?.type === "start" || d.fight?.type === "end" || (d.fight?.type === "leave" && d.fight.over)) {
      fighting = d.fight.type === "start";
      lair = d.fight.type === "start" && d.fight.lair === true;
      recharge.clear();
    }
    if (d.rest?.people.includes(personId)) {
      recharge.clear();
      if (d.rest.kind === "long") day.clear();
    }
    if (d.recharged?.personId === personId) for (const name of d.recharged.acts) recharge.delete(name);
    // A saving throw they failed and succeeded on instead is counted with the line it was rolled on (legends.ts).
    for (const x of d.defied ?? []) if (x.personId === personId) day.set(x.act, (day.get(x.act) ?? 0) + 1);
    // One that mended a roll goes with the line of that roll (mend.ts).
    const name = d.mended?.act && (d.mended.by ?? d.mended.personId) === personId ? d.mended.act : d.use?.personId === personId && d.use.action.startsWith(ACT_ID) ? d.use.action.slice(ACT_ID.length) : "";
    if (name === "") continue;
    const act = acts.find((a) => a.name === name);
    if (act?.limit?.is === "recharge" && fighting) recharge.add(act.name);
    if (act?.limit?.is === "day") day.set(act.name, (day.get(act.name) ?? 0) + 1);
  }
  return { recharge, day, lair };
}

/** What of a stat block's can be used only so often: its actions, the Bonus Actions that move somebody (rushes.ts), what it puts about itself (veils.ts), what heartens somebody (cries.ts), and what answers a blow (retorts.ts). */
function limitedNow(world: WorldDb, storyId: number, personId: number): { name: string; limit?: ActLimit }[] {
  const sheet = sheetIn(world, storyId, personId);
  return [...actsOf(sheet), ...rushesOf(sheet), ...veilsOf(sheet), ...criesOf(sheet), ...retortsOf(sheet), ...traitsOf(sheet)].filter((a) => a.limit);
}

/** Why an action cannot be used again yet, or nothing. */
export function spentWhy(act: Pick<Act, "name" | "limit">, spent: ReturnType<typeof actsSpent>): string {
  if (spent.recharge.has(act.name) && act.limit?.is === "recharge") return `${act.name} is used up. As each of their turns begins a d6 is rolled, and a ${act.limit.from === 6 ? "6" : `${act.limit.from} or higher`} brings it back.`;
  if (act.limit?.is === "day" && (spent.day.get(act.name) ?? 0) >= ((spent.lair ? act.limit.lair : undefined) ?? act.limit.times)) return `${act.name} is used up until they finish a Long Rest.`;
  return "";
}

/** As somebody's turn begins: a d6 for each action of theirs that waits for one. What comes back is said in a line of its own. */
export function actsBegin(world: WorldDb, storyId: number, personId: number): void {
  const scene = world.currentScene(storyId);
  const person = world.getPerson(personId);
  const spent = person ? actsSpent(world, storyId, personId).recharge : null;
  // And for each spell a stat block casts as a Bonus Action and waits for (docs/rulebook.md R228).
  const quick = (person && selfIn(world, storyId, personId).casting?.quick?.filter((q) => q.from)) || [];
  const cast = quick.length > 0 ? quickUsed(world, storyId, personId, quick) : null;
  if (!scene || !person || !spent || spent.size + (cast?.size ?? 0) === 0 || standingNow(world, storyId, personId).state !== "up") return;
  const back: { name: string; n: number }[] = [];
  for (const act of limitedNow(world, storyId, personId)) {
    if (!spent.has(act.name) || act.limit?.is !== "recharge") continue;
    const n = dieOf(personId, 6);
    if (n >= act.limit.from) back.push({ name: act.name, n });
  }
  for (const q of quick) {
    if (!cast!.has(q.name)) continue;
    const n = dieOf(personId, 6);
    if (n >= q.from!) back.push({ name: q.name, n });
  }
  if (back.length === 0) return;
  const says = `${person.name} can use ${listed(back.map((b) => b.name))} again.`;
  writeRoll(world, {
    storyId,
    sceneId: scene.id,
    text: says,
    data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, began: true, recharged: { personId, acts: back.map((b) => b.name) }, tell: { who: "", you: "", says: `${says} ${back.map((b) => `${b.name}: a ${b.n} on the d6.`).join(" ")}` } },
  });
}

const sideOf = (world: WorldDb, storyId: number, id: number): string | undefined => fightNow(world, storyId)?.fighters.find((f) => f.personId === id)?.side;

/** Why an action does nothing to somebody, whoever it is aimed at: they are too large, or nothing of what it asks for is on them. Empty when it can. */
export function actSpares(world: WorldDb, storyId: number, person: Person, act: Act, target: Person, on: readonly Given[] = lastingNow(world, storyId)): string {
  const { who } = act;
  if (isOver(act)) return overSpares(world, storyId, person, act, target, on);
  if (who.is === "over") return "";
  if (act.immune && on.some((g) => g.what === "unmoved" && g.personId === target.id && g.by === person.id && g.source === act.name)) return `${target.name} has withstood ${act.name} already, and it does nothing to them for a day.`;
  const theirs = (key: string): boolean => countedConditions(world, storyId, target.id).some((c) => bookCondition(c.name)?.key === key);
  const from = (key: string): boolean => on.some((g) => g.what === key && g.personId === target.id && g.by === person.id);
  if (who.is === "held") return holding(on, person.id).some((g) => g.personId === target.id) ? "" : `${act.name} is for whoever ${person.name} has hold of, and ${target.name} is not.`;
  if (who.is === "area") {
    if (who.foes && sideOf(world, storyId, target.id) !== undefined && sideOf(world, storyId, target.id) === sideOf(world, storyId, person.id)) return `${act.name} is for enemies, and ${target.name} is none.`;
    const kind = who.kinds ? kindOf(sheetIn(world, storyId, target.id)) : undefined;
    if (kind && !who.kinds!.includes(kind)) return notSung(act.name, target.name, who.kinds!);
    if (act.sings && on.some((g) => g.what === "lured" && g.personId === target.id && g.by !== person.id)) return followsAlready(target.name);
    if (who.not?.includes(kindOf(sheetIn(world, storyId, target.id)) ?? "")) return `${act.name} does nothing to ${target.name}: ${who.not.join(" or ")}.`;
    if (who.sees && theirs("blinded")) return `${target.name} cannot see ${person.name}, and ${act.name} does nothing to them.`;
    if (who.fresh && on.some((g) => g.what === act.leaves[0]?.what && g.personId === target.id && g.source === act.name)) return `${target.name} is under ${act.name} already.`;
    return "";
  }
  const theirKind = who.kinds ? kindOf(sheetIn(world, storyId, target.id)) : undefined;
  if (theirKind && !who.kinds!.includes(theirKind)) return `${act.name} is for ${who.kinds!.map((k) => aKind(k as CreatureKind)).join(" or ")}, and ${target.name} is none.`;
  if (act.seizes && possessorOf(on, target.id)) return `Somebody has ${target.name}'s body already.`;
  if (act.rusts && metalNow(world, storyId, target.id, on).length === 0) return `${target.name} wears and wields nothing of metal, or only magic things, and ${act.name} does nothing to them.`;
  if (act.web && traitOf(sheetIn(world, storyId, target.id), "webs")) return walksWebs(target.name, act.name);
  if (who.down) {
    if (standingNow(world, storyId, target.id).hp > 0) return `${act.name} is for whoever has 0 Hit Points, and ${target.name} has more.`;
    if (UNLIVING.includes(kindOf(sheetIn(world, storyId, target.id)) ?? "")) return `${act.name} is for whoever lives, and ${target.name} does not.`;
  }
  if (who.size && sizesOver(sizedSheet(world, storyId, target.id), { size: who.size }) > 0) return `${target.name} is too large for ${act.name}.`;
  if (who.mine && !who.mine.some(from)) return `${act.name} is for somebody who is ${listed(who.mine).replace(" and ", " or ")} by ${person.name}, and ${target.name} is not.`;
  if (who.with && !who.with.some(theirs)) {
    const friend = who.willing && (sideOf(world, storyId, target.id) === undefined || sideOf(world, storyId, target.id) === sideOf(world, storyId, person.id));
    if (!friend) return `${act.name} is for somebody who is ${who.willing ? "willing, or is " : ""}${listed(who.with).replace(" and ", " or ")}, and ${target.name} is not.`;
  }
  if (act.swallows && swallowedBy(on, person.id).length >= act.swallows.most) return `${person.name} has ${listed(swallowedBy(on, person.id).map((g) => g.who))} inside, and has no room for more.`;
  if (act.grip && on.some((g) => g.what === "grappled" && g.personId === target.id && g.by === person.id && g.source === act.name)) return `${person.name} holds ${target.name} already.`;
  if (act.grip?.one && on.some((g) => g.what === "grappled" && g.by === person.id && g.source === act.name)) return `${person.name} holds somebody with ${act.name} already, and can hold one at a time.`;
  return "";
}

/** Everybody else in the fight, or in the scene while none is on, who is not dead. */
function hearersNow(world: WorldDb, storyId: number, singer: number): number[] {
  const all = fightNow(world, storyId)?.fighters.map((f) => f.personId) ?? sceneIds(world, storyId);
  return all.filter((id) => id !== singer && standingNow(world, storyId, id).state !== "dead");
}

/** Why somebody in a body does not use an action of theirs there, or nothing: there is nothing of them to be seen, and they have that body already. */
const hiddenWhy = (world: WorldDb, act: Act, person: Person, on: readonly Given[]): string => {
  const body = bodyOf(on, person.id);
  if (!body || !(act.seizes || (act.who.is === "area" && act.who.sees))) return "";
  return `${person.name} is inside ${world.getPerson(body.personId)?.name ?? "somebody"}, and ${act.seizes ? "leaves that body first" : "nobody sees it there"}.`;
};

/** What is no "living creature": neither kind has a life to take. */
const UNLIVING: readonly string[] = ["Undead", "Construct"];

/** What of somebody's rust can have now: a weapon that is magic for a while is safe as long. */
const metalNow = (world: WorldDb, storyId: number, id: number, on: readonly Given[]): string[] => rustable(sheetIn(world, storyId, id), (a) => honedOn(on, id, a) > 0);

/** How far an action that is for one creature reaches, as the map measures it. */
const reachOf = (act: Act): Reach | null => (act.who.is === "one" ? { feet: act.who.feet, ...(act.who.sees ? { sees: true as const } : {}), ...(act.who.space ? { space: true as const } : {}) } : null);

/** What each of somebody's actions looks like on the screen where class features are used, and why one cannot be used now. */
export function actViews(world: WorldDb, storyId: number, person: Person): ActionView[] {
  const acts = actsNow(world, storyId, person.id);
  if (acts.length === 0) return [];
  const spent = actsSpent(world, storyId, person.id);
  const on = lastingNow(world, storyId);
  const reaches = reachesNow(world, storyId, person);
  const here = sceneIds(world, storyId).filter((id) => id !== person.id && standingNow(world, storyId, id).state !== "dead");
  const nameOf = (id: number): string => world.getPerson(id)?.name ?? "";
  const turn = turnLeftNow(world, storyId, person.id);
  const mapped = reaches.caught({ shape: "emanation", feet: 5, self: true }, null, []) !== null;
  return acts.map((act): ActionView => {
    const reach = reachOf(act);
    const fits = here.filter((id) => actSpares(world, storyId, person, act, { id, name: nameOf(id) }, on) === "");
    const swaths = isOver(act) ? swathsNow(world, storyId, person, act) : null;
    const near = reach ? fits.filter((id) => reaches.far(id, reach) === "") : swaths ? fits.filter((id) => swaths.some((s) => s.caught.includes(id))) : fits;
    const cost = turn ? actCost(turn.left, turn.mine, sheetIn(world, storyId, person.id), act.name) : null;
    const why =
      spentWhy(act, spent) ||
      limpWhy(world, storyId, person.id) ||
      hiddenWhy(world, act, person, on) ||
      (cost && "problem" in cost ? cost.problem : "") ||
      (near.length > 0 ? "" : fits.length > 0 && reach ? `Nobody is within ${reach.feet} feet of them${reach.sees ? " where they can see them" : ""}.` : swaths && fits.length > 0 ? "There is nobody they can get over from where they stand." : "There is nobody here it does anything to.");
    // Whoever stands in an Emanation, and whoever it has hold of, is in it whether they are named or not.
    const all = act.who.is === "held" || act.sings === true || (act.who.is === "area" && act.who.area.shape === "emanation" && mapped);
    const things = act.rusts ? [...new Set(near.flatMap((id) => metalNow(world, storyId, id, on)))] : [];
    return {
      id: `${ACT_ID}${act.name}`,
      name: act.name,
      feature: act.name,
      says: act.text,
      takes: act.bonus ? "bonus" : "action",
      costs: act.bonus ? "a Bonus Action" : "",
      asks: all ? [] : act.who.is === "one" ? [{ kind: "target", label: "Who it is for", self: false, others: true, only: near }, ...(things.length > 1 ? [{ kind: "choice" as const, label: "What of theirs", options: things.map((t) => ({ id: t, name: t })) }] : [])] : [{ kind: "targets", label: mapped ? act.who.is === "over" ? "Whom it has to go over. Everybody else on the way is caught with them." : "Whom it has to catch. Everybody else in the area is caught with them." : "Whom it catches", only: near }],
      why,
      ...((reach || swaths) && near.length < fits.length ? { beyond: fits.filter((id) => !near.includes(id)).map(nameOf) } : {}),
    };
  });
}

/** What an action asks of the place it is used from, on a map (board.ts, `spotFor`). */
export const actWants = ({ who }: Act): Wants =>
  who.is === "one" ? { spell: { range: `${who.feet} feet`, ranged: false, area: 0, ...(who.space ? { space: true as const } : {}) } } : who.is === "area" ? { spell: { range: who.most === null ? "Self" : `${who.most} feet`, ranged: false, area: who.area.feet } } : { spell: { range: "Self", ranged: false, area: 0 } };

/**
 * Whom an action of somebody's would reach, aimed at these: everybody its area has in it, less whoever it does nothing
 * to. `from`: a square they would walk to first, and have been found to reach somebody from.
 */
export function actReaches(world: WorldDb, storyId: number, person: Person, act: Act, named: readonly number[], from?: Square): { ids: number[] } | { problem: string } {
  const nameOf = (id: number): string => world.getPerson(id)?.name ?? "";
  const on = lastingNow(world, storyId);
  const spares = (id: number): string => actSpares(world, storyId, person, act, { id, name: nameOf(id) }, on);
  if (act.who.is === "held") {
    const ids = [...new Set(holding(on, person.id).map((g) => g.personId))];
    return ids.length > 0 ? { ids } : { problem: `${act.name} is for whoever ${person.name} has hold of, and that is nobody.` };
  }
  if (isOver(act)) return overReaches(world, storyId, person, act, named, from);
  const reaches = reachesNow(world, storyId, person);
  if (act.who.is === "over") return { problem: "" };
  if (act.who.is === "one") {
    const id = named[0];
    if (id === undefined) return { problem: `Say who ${act.name} is for.` };
    const why = spares(id) || (from ? "" : reaches.far(id, reachOf(act)!));
    return why ? { problem: why } : { ids: [id] };
  }
  const around = act.who.area.shape === "emanation";
  if (named.length === 0 && !around) return { problem: `Say whom ${act.name} is to catch.` };
  for (const id of named) if (spares(id)) return { problem: spares(id) };
  // Without a map everybody in the fight hears a song: it carries for 300 feet.
  const caught = reaches.caught(act.who.area, act.who.most, named, from) ?? (act.sings ? { ids: hearersNow(world, storyId, person.id) } : null);
  if (caught && "problem" in caught) return caught;
  const ids = (caught?.ids ?? [...named]).filter((id) => named.includes(id) || spares(id) === "");
  const missed = named.find((id) => !ids.includes(id));
  if (missed !== undefined) return { problem: `${nameOf(missed)} is too far away for ${act.name}.` };
  return ids.length > 0 ? { ids } : { problem: `${act.name} would catch nobody.` };
}

/** What a request to use something of a stat block's asks for, or a UserError where they cannot do anything now. */
export function askedOf(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean; answers?: Answering }) {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const scene = world.currentScene(storyId);
  if (!scene) throw new UserError("That story has no scene to do it in.", 404);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const person = world.getPerson(whole(r.personId));
  if (!person) throw new UserError("That person isn't in this world.", 404);
  const here = sceneIds(world, storyId);
  if (!here.includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  // What comes by itself asks nothing of how they stand.
  if (opts.answers?.itself) return { scene, r, person, here, sheet: sheetIn(world, storyId, person.id) };
  const own = standingNow(world, storyId, person.id).state;
  if (own !== "up") throw new UserError(`${person.name} is ${own === "dead" ? "dead" : "down, and can do nothing until they are on their feet again"}.`, 409);
  const stuck = countedConditions(world, storyId, person.id).map((c) => c.name).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);
  return { scene, r, person, here, sheet: sheetIn(world, storyId, person.id) };
}

/** What a Reaction of a stat block costs. */
export const reacts = ({ left }: { left: TurnLeft }): { costs: Cost[] } | { problem: string } => (left.reaction ? { costs: ["reaction"] } : { problem: "Their Reaction is used until their next turn." });

/** An action that comes with a Reaction of a stat block (retorts.ts; docs/rulebook.md R232), and not in their own turn. */
export interface Answering {
  /** What it does, where that is none of the sheet's own actions. */
  act?: Act;
  /** The Reaction is paid for already. */
  paid?: true;
  /** What was asked for: the same again, where a die of it is thrown again. */
  asked: unknown;
  /** It comes by itself, as they die or as a turn begins or ends near them (traits.ts, nearby.ts; docs/rulebook.md R239, R241), in these words. */
  itself?: string;
}

/**
 * Somebody uses one of their stat block's actions. `{ personId, action, target?, targets? }`: the action's id, and whom
 * it is for, or whom its area has to catch.
 */
export function useAct(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean; answers?: Answering }): DiceRoll {
  const { scene, r, person, here, sheet } = askedOf(world, storyId, raw, opts);
  const act = opts.answers?.act ?? actsNamed(sheet, typeof r.action === "string" ? r.action.slice(ACT_ID.length) : "")[0];
  if (!act) throw new UserError(`${person.name}'s sheet has no such action.`, 409);

  let events = bookEvents(world, storyId);
  const standing = new Map<number, Standing>();
  const stands = (id: number): Standing => standing.get(id) ?? standingNow(world, storyId, id, events);
  const names = (id: number): string[] => countedConditions(world, storyId, id).map((c) => c.name);
  const gone = spentWhy(act, actsSpent(world, storyId, person.id)) || limpWhy(world, storyId, person.id) || hiddenWhy(world, act, person, lastingNow(world, storyId));
  if (gone) throw new UserError(gone, 409);

  const named = [...new Set([r.target, ...(Array.isArray(r.targets) ? r.targets : [])].map(whole))].filter((id) => !Number.isNaN(id) && id !== person.id).slice(0, 12);
  for (const id of named) {
    const other = world.getPerson(id);
    if (!other || !here.includes(id)) throw new UserError("Everyone it is used on has to be in the scene.");
    if (stands(id).state === "dead") throw new UserError(`${other.name} is dead. Leave them out of it.`, 409);
    mustReach(world, storyId, person, other);
  }
  const pays = (): { spends?: Spends } => (opts.answers ? (opts.answers.paid ? {} : charge(world, storyId, person, reacts)) : charge(world, storyId, person, ({ left, mine }) => actCost(left, mine, sheet, act.name)));
  // What goes over people walks there first, where its turn holds the action it goes there for (engulf.ts).
  if (isOver(act)) pays();
  const over = isOver(act) ? goesOver(world, storyId, person, act, named) : undefined;
  if (over?.stopped) return over.stopped;
  if (over) events = bookEvents(world, storyId);
  const reached = over ? { ids: over.ids } : actReaches(world, storyId, person, act, named);
  if ("problem" in reached) throw new UserError(reached.problem, 409);
  // rules-glossary/rules-definitions/charmed-condition: "You can't attack the charmer or target the charmer with damaging
  // abilities or magical effects."
  if (act.damage.length > 0 && !opts.answers?.itself) {
    const dear = charmersNow(world, storyId, person.id).find((id) => named.includes(id));
    if (dear !== undefined) throw new UserError(`${person.name} is charmed by ${world.getPerson(dear)?.name ?? "them"}, and cannot use ${act.name} to hurt them.`, 409);
  }
  const targets = reached.ids.flatMap((id) => world.getPerson(id) ?? []);

  // What of theirs rust is to have: the one asked for, or else their armor, and a weapon where they wear none.
  const metal = act.rusts && targets[0] ? metalNow(world, storyId, targets[0].id, lastingNow(world, storyId)) : [];
  const rusted = typeof r.choice === "string" && r.choice !== "" ? metal.find((t) => t === r.choice) : (metal.find((t) => armorNamed(t)) ?? metal[0]);
  if (act.rusts && !rusted) throw new UserError(`${targets[0]!.name} has no ${String(r.choice)} that rust can have. ${act.name} can be at their ${listed(metal).replace(" and ", " or ")}.`, 409);

  // The app rolls, never the AI and never the browser.
  beginRoll("use", opts.answers?.asked ?? raw);
  const paid = pays();
  const spellsNow = spellEvents(world, storyId);
  const on = lastingNow(world, storyId);
  const fighting = fightNow(world, storyId) !== null;
  const source = act.name;
  const said: string[] = [opts.answers?.itself ?? `${person.name} uses ${act.name}.`];
  const notes: string[] = [];
  const saves: UseSave[] = [];
  const results: NonNullable<UseRoll["results"]> = [];
  const gives: Given[] = [];
  const away: Apart[] = [];
  // Who will rise out of whom it killed is on the line, and not in its words (docs/rulebook.md R273).
  const rises: Rising[] = [];
  /** How much more it can take in, and who stands aside from it then. Whoever a charge ran over is behind it, and lies where they stood. */
  const board = over && isOver(act) && act.who.moves !== "through" ? boardNow(world, storyId) : null;
  let room = isOver(act) ? roomFor(world, storyId, person.id, act, on) : 0;
  const has = isOver(act) ? hasBy(on, person.id, act) : [];
  const aside: Stand[] = [];
  const lands = isOver(act) && act.who.moves === "leap";

  // One roll for everybody it reaches: "a damage roll for a saving throw that forces more than one target".
  const rolled = rollOf(act.damage);
  if (rolled.length > 0) notes.push(...rolled.map((d, i) => `${act.damage[i]!.count > 0 ? `${act.damage[i]!.count}d${act.damage[i]!.sides}${act.damage[i]!.plus ? ` + ${act.damage[i]!.plus}` : ""}: ${d.dice.join(" + ")}${act.damage[i]!.plus ? ` + ${act.damage[i]!.plus}` : ""} = ` : ""}${d.total} ${d.kind} damage.`));

  for (const target of targets) hits(target);

  function rollOf(parts: readonly DamagePart[]): DamageRolled[] {
    const feeble = parts.length > 0 ? lastingFeeble(on, person!.id) : undefined;
    let off = feeble ? dieOf(person!.id, feebleDie(feeble)) : 0;
    if (feeble) notes.push(feebleDamageWhy(feeble, off));
    return parts.map((p) => {
      const dice = Array.from({ length: p.count }, () => dieOf(person!.id, p.sides));
      const all = Math.max(0, dice.reduce((a, b) => a + b, p.plus));
      const less = Math.min(off, all);
      off -= less;
      return { dice, sides: p.sides, plus: p.plus, kind: p.kind, total: all - less };
    });
  }

  function throws(target: Person, before: Standing): { save: UseSave; conditions: string[] } {
    const conditions = conditionsFor(names(target.id), before);
    const against = [...new Set([...act!.leaves.map((l) => l.what as string), ...(act!.prone ? ["prone"] : []), ...(act!.grip ? ["grappled", ...act!.grip.what] : []), ...(act!.web ? ["restrained"] : []), ...(act!.swallows?.what ?? []), ...(act!.seizes ? ["incapacitated"] : []), ...(act!.engulfs?.what ?? [])])];
    const kinds = act!.damage.flatMap((d) => (d.kind ? [d.kind] : []));
    const plan = planCheck(sheetIn(world, storyId, target.id), conditions, {
      kind: "save",
      raging: usesNow(world, storyId, target.id)?.state.on.includes("rage") ?? false,
      against,
      ability: act!.ability,
      skill: "",
      lean: rollLean(world, storyId, target.id, { kind: "save", ability: act!.ability, skill: "", against, ...(kinds.length > 0 ? { kinds } : {}), by: person!.id }),
      advantage: false,
      disadvantage: false,
      needsSight: false,
      needsHearing: false,
      fearOutOfSight: false,
    });
    const theirs = sheetIn(world, storyId, target.id);
    if (act!.who.is === "area" && act!.who.demons && theirs?.demon) return proven(target, conditions, `${act!.name}: a demon succeeds without a roll.`);
    const kind = kindOf(theirs);
    if (!plan.fails && kind && act!.who.is === "one" && act!.who.fails?.includes(kind)) {
      plan.fails = `${act!.name}: ${aKind(kind)} fails without a roll.`;
      plan.because.push(plan.fails);
    }
    if (!plan.fails) {
      const d4 = d4sNow(world, storyId, target.id, (sides) => dieOf(target.id, sides));
      plan.extra += d4.plus;
      plan.because.push(...d4.because);
    }
    evenOut(world, storyId, target.id, plan);
    const { immune } = vitalsNow(world, storyId, target.id);
    const hurt = act!.damage.reduce((sum, d) => sum + (immune.includes(d.kind as never) ? 0 : averageOf(d)), 0);
    const thrown = checkFor(world, storyId, target.id, plan, act!.dc, { kind: "save", ability: act!.ability, skill: "", spares: act!.half ? hurt / 2 : hurt });
    const save: UseSave = { targetId: target.id, target: target.name, ability: act!.ability, dc: act!.dc, dice: thrown.dice, mode: plan.mode, bonus: plan.modifier + plan.proficiency + plan.extra - plan.penalty, success: thrown.success, because: [...plan.because, ...thrown.notes] };
    if (thrown.dice.length > 0 && thrown.total !== saveTotal(save)) save.total = thrown.total;
    saves.push(save);
    return { save, conditions };
  }

  /** Whoever succeeds on it without a roll. */
  function proven(target: Person, conditions: string[], why: string): { save: UseSave; conditions: string[] } {
    const save: UseSave = { targetId: target.id, target: target.name, ability: act!.ability, dc: act!.dc, dice: [], mode: "normal", bonus: 0, success: true, because: [why] };
    saves.push(save);
    return { save, conditions };
  }

  function touch(target: Person, event: BookEvent, lot: Lot = []): { before: Standing; after: Standing } {
    const max = vitalsNow(world, storyId, target.id).hpMax;
    const before = stands(target.id);
    const made = bodily(world, storyId, target, before, event, lot);
    const after = applyEvent(before, made);
    standing.set(target.id, after);
    const stood = { before, after, max };
    const held = made.type === "damage" ? holdCheck(world, storyId, target, made.taken, after, spellsNow, [], person!.id) : undefined;
    results.push({ book: made, stood, ...(held ? { held } : {}) });
    said.push(eventLine(made, stood));
    const will = act!.rises && target.id !== person!.id ? willRise(world, storyId, person!, target, act!.rises, made, stood) : undefined;
    if (will) rises.push(will);
    if (held) said.push(heldLine(held));
    return { before, after };
  }

  /** Everything it does to one of those it reaches: the saving throw, the damage, and what a failure brings besides. */
  function hits(target: Person): void {
    const before = stands(target.id);
    // What asks for no saving throw is done to them as if they had failed one.
    const { save, conditions } = act!.sure ? { save: { targetId: target.id, target: target.name, ability: act!.ability, dc: 0, dice: [], mode: "normal", bonus: 0, success: false, because: [] } satisfies UseSave, conditions: conditionsFor(names(target.id), before) } : throws(target, before);
    // "If there is no unoccupied space, the target fails the save instead."
    const beside = act!.engulfs && board && save.success ? asideFor(board, person!.id, target.id, aside, true) : undefined;
    if (act!.engulfs && board && save.success && !beside) {
      save.success = false;
      save.because.push(`There is no free space beside ${person!.name}, so the save fails instead.`);
    }
    const failed = !save.success;
    if (!act!.sure) said.push(useSaveLine(save, ABILITY_NAME[save.ability]));
    const taken = hurts(target, save, conditions, before);
    const after = stands(target.id);
    // "the target's Hit Point maximum decreases by an amount equal to the damage taken": of one kind of it, where the words name one.
    const { drains } = act!;
    if (drains && (failed || drains.either) && after.state !== "dead") {
      const lost = drains.kind ? (taken.by.get(drains.kind) ?? 0) : taken.all;
      if (lost > 0) {
        gives.push({ what: "hp-max", personId: target.id, who: target.name, by: person!.id, source, until: "fight", amount: -lost, rest: true });
        said.push(`Part of ${target.name}'s life goes with it: until they finish a Long Rest they can be healed only so far.`);
        const mine = stands(person!.id);
        const max = vitalsNow(world, storyId, person!.id).hpMax;
        if (drains.heals && mine.state === "up" && mine.hp < max) touch(person!, mending(world, storyId, person!, lost, max));
      }
    }
    if (!failed) {
      if (act!.immune && fighting) gives.push(withstood({ personId: target.id, who: target.name, by: person!.id, source }, scene!.storyTime));
      if (taken.all === 0) said.push(`${target.name} withstands it.`);
      if (lands) thrown(target);
      else if (after.state !== "dead") steps(target, beside);
      return;
    }
    // Whoever goes down in the middle of it is in it all the same.
    if (act!.engulfs && after.state !== "dead") {
      const chokes = !on.some((g) => g.what === "choking" && g.personId === target.id) && chokesIn(world, storyId, target.id, person!.id, false);
      if (fighting) gives.push(...engulfGives({ personId: target.id, who: target.name, by: person!.id, source }, act!.engulfs, act!.engulfs.what.filter((key) => !keptOff(world, storyId, target.id, key, person!.id)), chokes));
      said.push(engulfSays(person!.name, target.name, chokes));
      return;
    }
    if (after.state !== "up" && after.state !== "dead") steps(target);
    // Nothing more is done to somebody it took from their feet, or who lay there already.
    if (after.state !== "up") return;
    const sleeps = act!.fells?.leaves && before.hp <= act!.fells.hp ? [act!.fells.leaves] : [];
    const says = binds(target, save, sleeps);
    if (says.length > 0) said.push(...says);
    else if (taken.all === 0) said.push(`It does nothing more to ${target.name}.`);
  }

  /** Nobody stays in the space of something that went over them and does not have them: on the map they stand beside it. */
  function steps(target: Person, to = board && !has.includes(target.id) ? asideFor(board, person!.id, target.id, aside, false) : undefined, says = asideSays(target.name)): void {
    const was = to && board!.stands.find((s) => s.personId === target.id);
    if (!to || (was && sameSquare(was, to))) return;
    aside.push(to);
    if (stands(target.id).state === "up" && says !== "") said.push(says);
  }

  /** "the target is pushed 5 feet straight away from the bulette", and out from under it. */
  function thrown(target: Person): void {
    if (stands(target.id).state === "dead") return;
    steps(target, undefined, "");
    if (stands(target.id).state === "up") said.push(clearSays(person!.name, target.name));
  }

  function hurts(target: Person, save: UseSave, conditions: readonly string[], before: Standing): { all: number; by: Map<string, number> } {
    const by = new Map<string, number>();
    const nothing = { all: 0, by };
    const fells = act!.fells && !save.success && (act!.who.is === "one" && act!.who.down ? before.state !== "dead" : before.state === "up") && before.hp <= act!.fells.hp ? act!.fells : undefined;
    // What is on them in place of the damage is laid with the rest (`binds`).
    if (fells?.leaves) return nothing;
    const fate = fateOf(world, storyId, target.id);
    if (fells?.dies) {
      touch(target, { type: "dead", personId: target.id, who: target.name, ...(fate === "spared" ? { fate: "spared" as const } : {}) });
      if (act!.feeds) feeds(act!.feeds);
      return nothing;
    }
    if (act!.damage.length === 0) return nothing;
    // rules: Evasion, for a Dexterity saving throw that would halve damage, and not while Incapacitated.
    const evades = act!.half && act!.ability === "dex" && hasFeature(sheetIn(world, storyId, target.id).features, "evasion") && !incapacitated([...conditions]);
    if (evades) save.because.push(save.success ? "Evasion: no damage on a success." : "Evasion: half the damage on a failure.");
    const part = evades ? (save.success ? 0 : 0.5) : save.success ? (act!.half ? 0.5 : 0) : 1;
    if (part === 0 && !fells) return nothing;
    const own = vitalsNow(world, storyId, target.id);
    // The Resistance to Fire that is the water's alone does nothing against steam.
    const vitals = act!.scalds && own.doused ? { ...own, resist: own.resist.filter((kind) => kind !== "Fire") } : own;
    // rules-glossary/rules-definitions/round-down. Half of each kind of it, since each meets their defences by itself.
    const lot = rolled.map((d) => ({ ...d, total: part === 1 ? d.total : Math.floor(d.total / 2) }));
    const took = damageTaken(lot, vitals);
    for (const d of lot) if (d.kind) by.set(d.kind, (by.get(d.kind) ?? 0) + damageTaken([d], vitals).taken);
    const amount = fells ? before.hp + before.temp : took.taken;
    if (!fells && took.dealt <= 0) return nothing;
    touch(target, {
      type: "damage",
      personId: target.id,
      who: target.name,
      amount: fells ? amount : took.dealt,
      kind: fells || lot.length > 1 ? "" : lot[0]!.kind,
      taken: amount,
      crit: false,
      knockOut: false,
      max: vitals.hpMax,
      fate,
      because: fells ? [`${act!.name}: ${fells.hp} Hit Points or fewer, so they drop to 0.`] : took.because,
      ...endureOf(world, storyId, target.id),
    }, fells ? [] : lot);
    return { all: amount, by };
  }

  /** Whoever did it has something of it for themselves. */
  function feeds(part: DamagePart): void {
    const mine = stands(person!.id);
    const max = vitalsNow(world, storyId, person!.id).hpMax;
    if (mine.state !== "up" || mine.hp >= max) return;
    const dice = Array.from({ length: part.count }, () => dieOf(person!.id, part.sides));
    notes.push(`${part.count}d${part.sides}: ${dice.join(" + ")}.`);
    touch(person!, mending(world, storyId, person!, dice.reduce((a, b) => a + b, part.plus), max));
  }

  /** What a failure leaves on somebody who is still on their feet, each thing with the sentence for it. */
  function binds(target: Person, save: UseSave, instead: readonly Leaves[]): string[] {
    const says: string[] = [];
    const base = { personId: target.id, who: target.name, by: person!.id, source, until: "fight" as const };
    const off = (key: string): string => {
      const proof = keptOff(world, storyId, target.id, key, person!.id);
      return proof ? keptOffWhy(target.name, key, proof) : "";
    };
    const fits = (size: Sheet["size"]): boolean => size === undefined || sizesOver(sizedSheet(world, storyId, target.id), { size }) <= 0;
    const lays = (all: readonly Leaves[]): void => {
      // Nobody is set on fire twice, and nobody has two wounds that bleed on.
      const twice = (what: Given["what"]): boolean => (what === "burning" || what === "bleeding") && on.some((g) => g.what === what && g.personId === target.id);
      const { leaves, said: why } = heldOff(world, storyId, target, all.filter((l) => !twice(l.what)), person!.id);
      if (all.some((l) => l.what === "bleeding" && twice(l.what))) says.push(woundedAlready(target.name));
      says.push(...why);
      const keeps = fighting ? leaves : leaves.filter((l) => l.minutes !== undefined);
      if (keeps.length < leaves.length) notes.push("No fight is on, so no turns count how long it lasts: give the card by hand if it should.");
      const to = { personId: target.id, who: target.name, speed: vitalsNow(world, storyId, target.id).speed, dex: abilityModifier(sheetIn(world, storyId, target.id).scores.dex) };
      gives.push(...givenFrom(keeps, to, person!.id, source, { ability: act!.ability, dc: act!.dc }).map((g) => (g.minutes !== undefined && scene!.storyTime ? { ...g, since: scene!.storyTime } : g)).map((g) => (act!.sings ? { ...g, spell: source } : g)));
      says.push(...leftSays(leaves, target.name, person!.name));
    };
    if (instead.length > 0) lays(instead);
    if (act!.leaves.length > 0) {
      // "Failure by 5 or More": what goes with the first for as long, until they are hurt or woken.
      const deep = act!.deep && save.dice.length > 0 && save.dc - (save.total ?? saveTotal(save)) >= act!.deep.by ? act!.deep : undefined;
      const first = act!.leaves.find((l) => l.what === deep?.upon);
      lays([...act!.leaves, ...(deep && first ? [{ what: deep.what, until: first.until, ...(first.minutes !== undefined ? { minutes: first.minutes } : {}), hurt: true as const, shakes: true as const, with: first.what, upon: deep.upon }] : [])]);
    }
    if (act!.learns) says.push(learnsSays(person!.name, target.name, act!.learns));
    if (rusted) {
      const bit = eats(world, target, rusted, on, person!.id, source);
      gives.push(bit.given);
      says.push(bit.says);
    }
    if (act!.seizes) {
      const not = off("possessed");
      if (not) says.push(not);
      else {
        const { until: _until, ...who } = base;
        gives.push(...seizeGives(who, person!.name, off("incapacitated") === ""));
        says.push(seizedSays(person!.name, target.name));
      }
    }
    const { swallows } = act!;
    if (swallows && fits(swallows.size)) {
      const has = swallows.what.filter((key) => !off(key));
      if (fighting) gives.push(...swallowGives(base, { ...swallows, what: has }));
      says.push(swallowSays(person!.name, target.name, has));
    }
    if (act!.web) {
      const not = off("restrained");
      if (not) says.push(not);
      else {
        if (fighting) gives.push({ ...base, what: "restrained", web: { ...act!.web } });
        says.push(`${target.name} is stuck fast in webbing, and cannot move until it is cut away.`);
      }
    }
    const { sweeps } = act!.grip ?? {};
    const much = isOver(act!) ? bulk(sizedSheet(world, storyId, target.id).size ?? "medium", act!.who.most) : 0;
    // "The elemental can grapple one Large creature or up to two Medium or smaller creatures at a time with Whelm."
    const takesIn = !isOver(act!) || (!has.includes(target.id) && much !== null && much <= room);
    if (act!.grip && !takesIn) steps(target);
    if (act!.grip && takesIn && fits(act!.grip.size)) {
      const not = off("grappled");
      if (not) {
        says.push(not);
        steps(target);
      } else {
        room -= much ?? 0;
        const { escape, hushed, starts, saps } = act!.grip;
        const hurtsBy = (p: DamagePart) => ({ count: p.count, sides: p.sides, kind: p.kind as string, ...(p.plus ? { plus: p.plus } : {}) });
        const takes = act!.grip.what.filter((key) => !off(key));
        const chokes = sweeps?.drowns === true && !on.some((g) => g.what === "choking" && g.personId === target.id) && chokesIn(world, storyId, target.id, person!.id, true);
        if (fighting) {
          gives.push({ ...base, what: "grappled", bound: true, escape, ...(starts ? { starts: hurtsBy(starts) } : {}), ...(saps ? { saps: hurtsBy(saps) } : {}) });
          // What is part of the grip goes as it does; the rest rides on it.
          for (const key of takes) gives.push(key === "restrained" ? { ...base, what: key, bound: true, escape } : { ...base, what: key, upon: "grappled" });
          if (hushed) gives.push({ ...base, what: "hushed", upon: "grappled" });
          if (sweeps) gives.push({ ...base, what: "swept", upon: "grappled", ...(sweeps.breaks !== undefined ? { breaks: sweeps.breaks } : {}), ...(sweeps.light ? { light: true as const } : {}) });
          if (chokes) gives.push({ ...base, what: "choking", upon: "grappled", amount: 0 });
        }
        const more = takes.filter((key) => key !== "restrained");
        says.push(`${sweeps?.light ? `${person!.name} drags ${target.name} into itself, and has hold of them.` : sweeps ? sweepSays(person!.name, target.name, chokes) : `${person!.name} has hold of ${target.name}, who cannot move away.`}${more.length > 0 ? ` ${stateSays(more, target.name, person!.name)} for as long.` : ""}`);
      }
    }
    if (act!.pull && fits(act!.pull.size)) {
      away.push({ personId: target.id, near: person!.id, feet: act!.pull.feet });
      says.push(`${target.name} is pulled up to ${act!.pull.feet} feet toward ${person!.name}.`);
    }
    if (act!.push) {
      away.push({ personId: target.id, feet: act!.push });
      says.push(`${target.name} is driven up to ${act!.push} feet back.`);
    }
    // On the map whoever a leap came down on lies beside it, as nobody shares a square there (docs/rulebook.md R235).
    if (lands) steps(target, undefined, "");
    if (act!.prone && fits(act!.prone.size) && ![...names(target.id)].some((n) => bookCondition(n)?.key === "prone")) {
      const not = off("prone");
      if (!not && fighting) gives.push({ ...base, what: "prone" });
      says.push(not || `${target.name} is knocked to the ground.`);
    }
    return says;
  }

  // "Creatures in that area lose Concentration": with no saving throw to keep it (docs/rulebook.md R252).
  const lost = act.breaks ? heldNow(world, storyId).filter((h) => reached.ids.includes(h.by)) : [];
  said.push(...lost.map((h) => `${world.getPerson(h.by)?.name ?? "They"} can no longer keep their mind on ${h.spell}.`));
  if (act.yours) notes.push(`For the story to tell: ${act.yours}`);
  // What rust had of a thing is said with all that was had of it before.
  for (const g of gives) if (g.what !== "eaten") notes.push(givenWords(g));
  const harmed = [...new Set(results.flatMap((res) => (res.book.type === "damage" && res.book.taken > 0 && res.book.personId !== person.id ? [res.book.personId] : [])))];
  // "or uses Consume Life": whatever comes of that (docs/rulebook.md R249).
  if (harmed.length === 0) said.push(...on.filter((g) => g.personId === person.id && g.spoils === act.name).map((g) => `${g.source} ends for ${person.name}.`));
  if (harmed.length > 0) said.push(...showsSays(world, storyId, person), ...harmed.flatMap((id) => breaksSays(world, storyId, person.id, { id, name: world.getPerson(id)?.name ?? "" })));
  const use: UseRoll = { personId: person.id, who: person.name, action: `${ACT_ID}${act.name}`, name: act.name, spent: [], ...(act.sings && fighting ? { sings: source } : {}), ...(saves.length > 0 ? { saves } : {}), ...(results.length > 0 ? { results } : {}), notes };
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...(opts.answers?.itself ? { began: true as const } : {}), ...(lost.length > 0 ? { stops: lost.map((h) => h.by) } : {}), ...paid, ...(rises.length > 0 ? { rises } : {}), ...(gives.length > 0 ? { gives } : {}), ...(away.length > 0 ? { away } : {}), ...(aside.length > 0 ? { board: { stands: aside } } : {}) };
  writeRoll(world, { storyId, sceneId: scene.id, text: `${opts.answers?.itself ? act.name : opts.answers ? "Reaction" : "Special action"}. ${said.filter((x) => x !== "").join(" ")}`, data: roll });
  oneWithWalk(world, storyId, over?.first);
  return roll;
}

const SAID: Partial<Record<string, (who: string) => string>> = {
  speed: (who) => `${who} is slowed.`,
  bleeding: woundSays,
  lured: (who) => `${who} will walk to where the song comes from.`,
  enfeebled: (who) => `The strength goes out of ${who}.`,
  either: (who) => `${who} can manage only half of what they would in a turn.`,
  ac: (who) => `${who} is left open to a blow.`,
  unsettled: (who) => `${who} can hardly keep their mind on anything.`,
  muddled: (who) => `Whatever ${who} tries goes a little wrong.`,
  aged: (who) => `Years come over ${who}, and wear them down.`,
  gone: (who) => `${who} is gone, to somewhere else where nothing gets at them.`,
  "no-reaction": (who) => `${who} is too slow to answer what others do.`,
};
const isCondition = (what: string): what is GivenCondition => bookCondition(what)?.key === what;

/** What was left on somebody, in words for the story: the conditions of one length together, and the rest each by itself. */
function leftSays(leaves: readonly Leaves[], who: string, by: string): string[] {
  const says: string[] = [];
  const groups = new Map<string, Leaves[]>();
  for (const l of leaves) if (isCondition(l.what)) groups.set(`${l.until}/${l.minutes ?? ""}`, [...(groups.get(`${l.until}/${l.minutes ?? ""}`) ?? []), l]);
  for (const all of groups.values()) {
    const what = all.map((l) => l.what as GivenCondition);
    const { until, minutes } = all[0]!;
    says.push(minutes !== undefined ? `${stateSays(what, who, by)} for ${minutes === 60 ? "an hour" : `${minutes} minutes`}.` : leavesSays(what, until, who, by));
  }
  for (const l of leaves) {
    const line = l.what === "accursed" && l.curse ? curseSays(l.curse, who) : SAID[l.what]?.(who);
    if (line) says.push(line);
  }
  return says;
}
