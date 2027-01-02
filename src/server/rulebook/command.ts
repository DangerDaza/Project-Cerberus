// Command, carried out (docs/rulebook.md R104). spells/spell-descriptions/command: "The target must succeed on a
// Wisdom saving throw or follow the command on its next turn." Whoever failed has the word on them for that turn
// (src/shared/rulebook-lasting.ts), the turn holds nothing else (src/shared/rulebook-turn.ts), and here the app does
// what the word says, once, before the turn passes: for the app's own fighters when it plays their turn, and for the
// player's side when the turn is ended.
//
// - Approach, Flee: the move is the app's. Whoever they leave may make an Opportunity Attack: an enemy does at once,
//   and somebody on the player's side is offered it before the turn passes.
// - Grovel: they are Prone. Drop, Halt: a line says so, and nothing else is theirs to do.
// - A move goes through the areas on its way (docs/rulebook.md R123): out of the ones they stand in, and for Approach
//   into the ones whoever commanded them stands in (src/server/rulebook/area.ts).
//
// Nothing new is kept: the line is one of the fight's own, a move told (src/shared/rulebook-tell.ts).

import { reachFeet } from "../../shared/rulebook-area.ts";
import { attacksOf, type Attack } from "../../shared/rulebook-attack.ts";
import { COMMAND_MOVES, arrivesWords, commandWord, fallsShortWords, obeyWords, type Obeyed } from "../../shared/rulebook-command.ts";
import type { FightState, Fighter } from "../../shared/rulebook-fight.ts";
import { canAct } from "../../shared/rulebook-full.ts";
import { heldBy, holding } from "../../shared/rulebook-grapple.ts";
import { SPEED_ZERO, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import { bookCondition, incapacitated } from "../../shared/rulebook-play.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { feetLeft, type Spends } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { walkWay, wayOf } from "./area.ts";
import { markTell } from "./fight.ts";
import { standingIn, standingView } from "./full.ts";
import { countedConditions, familiarLinks } from "./light.ts";
import { heldOff } from "./proof.ts";
import { unseenNow } from "./sight.ts";
import { boardNow, nearerWay, slipsBy, walkOf, walksOn, windWay } from "./board.ts";
import { answersNow } from "./answer.ts";
import { dropsNow } from "./drops.ts";
import { attackWith } from "./attack.ts";
import { dieOf } from "./dice.ts";
import { UserError } from "../errors.ts";
import { EYEBITE, FEAR } from "../../shared/rulebook-mind.ts";
import { feetApart, type Stand } from "../../shared/rulebook-map.ts";
import { besideOf, standOf, type Board, type WalkView, type Way } from "../../shared/rulebook-board.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, linesNow, stanceNow, turnLeftNow } from "./stance.ts";
import { opening } from "./tell.ts";
import { settleAreas } from "./zones.ts";
import { vitalsNow } from "./used.ts";

/** The command someone follows in the turn that is on: the word is on them for that turn alone. */
export const commandNow = (world: WorldDb, storyId: number, personId: number): Given | undefined => lastingNow(world, storyId).find((g) => g.what === "commanded" && g.personId === personId && g.until === "turn");

/** Whether they have followed it in the turn that is on: the line that says so is there since the turn began. */
export function obeyedNow(world: WorldDb, storyId: number, personId: number): boolean {
  let done = false;
  for (const l of linesNow(world, storyId)) {
    if (l.fight?.type === "start" || l.fight?.type === "turn" || (l.fight?.type === "leave" && l.fight.next !== "")) done = false;
    if (l.tell?.obeys?.personId === personId) done = true;
  }
  return done;
}

/**
 * What would hurt somebody on the way to whoever draws them, as far as this turn takes them: the areas that deal damage
 * to whoever goes into one or through it, by their names (docs/rulebook.md R242).
 */
export function perilsTo(world: WorldDb, storyId: number, personId: number, toId: number): string[] {
  const on = lastingNow(world, storyId);
  const hurts = (g: Given): boolean => g.walks !== undefined || g.enters?.hurts !== undefined;
  const board = boardNow(world, storyId);
  const goal = board && standOf(board, toId);
  if (!board || !goal) return [...new Set(wayOf(world, storyId, personId, toId).ins.filter(hurts).map((g) => g.source))];
  const v = walkOf(world, storyId, personId, board);
  const turn = turnLeftNow(world, storyId, personId)?.left;
  const way = v && turn && v.cannot === "" ? nearerWay(board, { ...v, walker: { ...v.walker, drags: false } }, goal, feetLeft(turn.told?.plain ?? turn, vitalsNow(world, storyId, personId).speed), true) : null;
  const met = (way?.into ?? []).filter((x) => on.some((g) => (g.what === "lays" || g.what === "emanates") && g.by === x.by && g.source === x.source && hurts(g)));
  return [...new Set([...met, ...(way?.hurts ?? [])].map((x) => x.source))];
}

/**
 * Whoever has the turn does what the word told them, once: asked again in the same turn, nothing more is done. True
 * when the turn has to wait before it passes: they moved out of the reach of somebody on the player's side, who may
 * strike as they go.
 */
export function obey(world: WorldDb, storyId: number, state: FightState, me: Fighter, given: Given): boolean {
  if (obeyedNow(world, storyId, me.personId)) return false;
  const went = follow(world, storyId, state, me, given);
  // Confusion's blow is the app's to strike, and one that hits may wait for a Reaction as any does.
  if (went.lash !== undefined) {
    const at = went.lash;
    try {
      lashOut(world, storyId, me, at, given.source);
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
    }
    return answersNow(world, storyId) !== null;
  }
  // The lines of a way through a spell's area are one doing with the move's own, and go together when it is taken back.
  const mark = (): void => {
    if (went.first !== undefined) markTell(world, storyId, went.first, world.listMessages(storyId).filter((m) => m.id >= went.first!).length);
  };
  if (me.side !== "with") {
    // The app's own fighter walks the way at once. A blow somebody on the player's side may strike as they go is
    // offered after it, to whoever is still on their feet to be struck.
    const up = went.walk ? went.walk() : true;
    mark();
    return up && went.may.length > 0;
  }
  // An enemy strikes at once, as it does at anyone on the player's side who walks out of its reach (tell.ts): until
  // one of them brings the runner down. The blow comes "right before the creature leaves your reach", so the way is
  // walked after it, by whoever is still on their feet.
  const stance = stanceNow(world, storyId);
  let down = false;
  for (const id of stance.ran.get(me.personId) ?? []) {
    if (stance.numb.has(id) || state.fighters.find((f) => f.personId === id)?.side === me.side) continue;
    if (opening(world, storyId, id, me.personId, me.name)) {
      down = true;
      break;
    }
  }
  if (!down) went.walk?.();
  mark();
  return false;
}

/** What following the word came to: who on the player's side may strike as they go, and the way that is still to be walked. */
interface Followed {
  may: number[];
  /** The first line of a move that goes through a spell's area. */
  first?: number;
  /** The way through the areas, walked: whether they are on their feet after it. */
  walk?: () => boolean;
  /** Whom they strike at, for somebody confused. */
  lash?: number;
}

/** "by the safest route" (Fear), "by the safest and shortest route available" (Eyebite): a Command to flee asks for the fastest. */
const byTheSafest = (g: Given): boolean => g.source === FEAR || g.source === EYEBITE;
/** Away by a way that gives nobody an opening, where there is one that gets at least half as far as the best of all. */
function safestWay(board: Board, v: WalkView, from: Stand, feet: number): Way | null {
  const any = nearerWay(board, v, from, feet, true, true);
  const safe = nearerWay(board, v, from, feet, false, true);
  const gets = (w: Way): number => feetApart({ ...from, ...w.to, size: v.walker.size }, from);
  return any && safe && gets(safe) * 2 >= gets(any) ? safe : any;
}

/** Their one melee attack at whoever it falls on: the one of theirs worth most. */
function lashOut(world: WorldDb, storyId: number, me: Fighter, at: number, source: string): void {
  const worth = (a: Attack): number => a.damage.reduce((n, d) => n + (d.count * (d.sides + 1)) / 2 + d.plus, 0);
  const blow = attacksOf(sheetIn(world, storyId, me.personId)).filter((a) => a.reach !== "ranged").sort((a, b) => worth(b) - worth(a))[0];
  if (blow) attackWith(world, storyId, { personId: me.personId, targetId: at, attack: blow.name, how: "melee" }, { writing: false, lashes: `${source}:` });
}

/**
 * The line that says what they did, with the move in it. `feetOnly`: it is a move that takes no more of the turn than
 * their feet, and the rest of the turn is theirs (Compulsion, mind.ts).
 */
export function follow(world: WorldDb, storyId: number, state: FightState, me: Fighter, given: Given, opts: { feetOnly?: true } = {}): Followed {
  const word = commandWord(given.word);
  const scene = world.currentScene(storyId);
  if (!word || !scene) return { may: [] };
  const caster = state.fighters.find((f) => f.personId === given.by);
  const casterName = caster?.name ?? world.getPerson(given.by)?.name ?? "somebody";
  const nameOf = (id: number): string => state.fighters.find((f) => f.personId === id)?.name ?? "";
  const standing = standingView(world, storyId);
  const up = (id: number): boolean => {
    const s = standing.find((x) => x.personId === id)?.standing;
    return !!s && canAct(s);
  };
  const obeys = opts.feetOnly ? undefined : { personId: me.personId, word };
  const write = (tell: FightTell, more: Pick<DiceRoll, "spends" | "gives" | "lifts" | "board"> = {}): number => {
    const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, ...(opts.feetOnly ? { began: true as const } : {}), ...more };
    return world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: roll }).id;
  };
  const says = (how: Obeyed = {}): string => obeyWords(word, me.name, casterName, how, given.source);
  const only = (text: string): Followed => {
    write({ who: "", you: "", says: text, ...(obeys ? { obeys } : {}) });
    return { may: [] };
  };

  // Grovel: "The target has the Prone condition and then ends its turn." Unless they are proof against it (R94).
  if (word === "Grovel") {
    const off = heldOff(world, storyId, { id: me.personId, name: me.name }, [{ what: "prone", until: "their-start" }]);
    if (off.leaves.length === 0) return only(`${me.name} follows ${casterName}'s command to grovel. ${off.said.join(" ")} The turn ends.`);
    const gives: Given[] = off.leaves.map((l) => ({ what: l.what, personId: me.personId, who: me.name, by: given.by, source: given.source, until: l.until, cast: true as const }));
    write({ who: "", you: "", says: says(), ...(obeys ? { obeys } : {}) }, { gives });
    return { may: [] };
  }
  const stance = stanceNow(world, storyId);
  // Confusion: "it takes the Attack action to make one melee attack against a random creature within its reach. If none
  // are within its reach, the target takes no action."
  if (word === "Lash") {
    const reach = Math.max(5, ...attacksOf(sheetIn(world, storyId, me.personId)).filter((a) => a.reach !== "ranged").map((a) => reachFeet(a.span)));
    const map = boardNow(world, storyId);
    const here = map && standOf(map, me.personId);
    const by = state.fighters.map((f) => f.personId).filter((id) => {
      if (id === me.personId || !standing.some((s) => s.personId === id && s.standing.state !== "dead")) return false;
      const there = map && standOf(map, id);
      return map ? !!here && !!there && feetApart(here, there) <= reach : stance.near.get(me.personId)?.has(id) === true;
    });
    only(says(by.length === 0 ? { gone: true } : {}));
    return { may: [], ...(by.length > 0 ? { lash: by[by.length === 1 ? 0 : dieOf(me.personId, by.length) - 1]! } : {}) };
  }
  // "The target drops whatever it is holding and then ends its turn."
  if (word === "Drop") {
    const drops = dropsNow(world, storyId, { id: me.personId, name: me.name }, given.by);
    write({ who: "", you: "", says: says(drops.says ? { drops: drops.says } : {}), ...(obeys ? { obeys } : {}) }, { ...(drops.gives.length > 0 ? { gives: drops.gives } : {}), ...(drops.lifts.length > 0 ? { lifts: drops.lifts } : {}) });
    return { may: [] };
  }
  if (!COMMAND_MOVES[word].moves) return only(says());

  // ---- Approach, Flee and Wander: the move
  const beside = [...(stance.near.get(me.personId) ?? [])];
  if (word === "Approach" && (!caster || !standing.some((s) => s.personId === given.by))) return only(says({ gone: true }));
  if (word === "Approach" && beside.includes(given.by)) return only(says({ beside: true }));
  const lasting = lastingNow(world, storyId);
  // "Your Speed is 0 and can't increase": whoever is held goes nowhere.
  const stuck = countedConditions(world, storyId, me.personId).find((c) => SPEED_ZERO.has(bookCondition(c.name)?.key ?? ""));
  const now = turnLeftNow(world, storyId, me.personId);
  const plain = now?.left.told?.plain ?? now?.left;
  const speed = vitalsNow(world, storyId, me.personId).speed;
  // Flee: "by the fastest available means", which is the Dash action for whoever has their action. Someone who
  // "can't take any action, Bonus Action, or Reaction" (rules-glossary/rules-definitions/incapacitated-condition)
  // has only their feet.
  const numbed = incapacitated(countedConditions(world, storyId, me.personId).map((c) => c.name));
  const dash = !opts.feetOnly && COMMAND_MOVES[word].dash && !!plain && plain.actions > 0 && !numbed;
  const feet = plain ? feetLeft(dash ? { ...plain, dashes: plain.dashes + 1 } : plain, speed) : 0;
  if (stuck || feet <= 0) {
    const by = heldBy(lasting, me.personId).flatMap((g) => nameOf(g.by) || []);
    return only(says({ held: by.length > 0 ? `is held by ${by.join(" and ")}` : stuck ? `cannot move (${stuck.name.trim()})` : "cannot move" }));
  }
  // On a map the way is walked over its squares: toward them until within 5 feet, or as far off as the feet go.
  const board = boardNow(world, storyId);
  const goal = board && standOf(board, given.by);
  const v = board && goal ? walkOf(world, storyId, me.personId, board) : null;
  const legs = v && { ...v, walker: { ...v.walker, drags: false } };
  // Confusion's wind is a way over the map; every other move is by where the caster stands.
  const way = !board || !legs ? null : word === "Wander" ? windWay(board, legs, given.amount ?? 1, feet) : !goal ? null : byTheSafest(given) ? safestWay(board, legs, goal, feet) : nearerWay(board, legs, goal, feet, true, word === "Flee");
  const from = board && standOf(board, me.personId);
  const stand = way && from ? { ...from, ...way.to } : null;
  // Whoever they hold is let go: dragging them along is neither the fastest way nor the shortest.
  const lifts: Lift[] = holding(lasting, me.personId).map((g) => ({ personId: g.personId, what: "grappled" as const, by: me.personId, source: g.source }));
  const after = board && stand ? besideOf({ ...board, stands: [...board.stands.filter((s) => s.personId !== me.personId), stand] }, state.fighters).get(me.personId) : undefined;
  const near = after ? [...after].filter((id) => !beside.includes(id)) : board ? [] : word === "Approach" ? [given.by] : [];
  // Whose reach the way leaves, on a map; without one, everyone they stood beside.
  const left = board ? (way?.past ?? []).map((p) => p.personId) : beside.filter((id) => !near.includes(id));
  const spends: Spends = { personId: me.personId, costs: dash ? ["action"] : [], feet: way ? way.feet : board ? 0 : feet, ...(dash ? { dash: true } : {}) };
  const sideOf = (id: number): string | undefined => state.fighters.find((f) => f.personId === id)?.side;
  // rules-glossary/rules-definitions/opportunity-attacks: "You can make an Opportunity Attack when a creature that you can see
  // leaves your reach". Whoever is Invisible gives nobody an opening, and neither does someone out of sight.
  const unseen = countedConditions(world, storyId, me.personId).some((c) => bookCondition(c.name)?.key === "invisible") || stance.hidden.has(me.personId);
  // Nor does whoever leaves through fog give one to somebody who cannot see them for it (docs/rulebook.md R116).
  // With no map to say it by the way itself, nor does whoever slips out of a reach by a Trait of theirs (docs/rulebook.md R243).
  const foes = unseen || (!board && slipsBy(world, storyId, me.personId, true)) ? [] : left.filter((id) => sideOf(id) !== undefined && sideOf(id) !== me.side && up(id) && !stance.numb.has(id) && unseenNow(world, storyId, id, me.personId, { close: true, lasting }) === undefined);
  // Somebody on the player's side has the Reaction to spend or keep, and is offered the blow.
  const links = familiarLinks(world);
  const may = foes.filter((id) => sideOf(id) === "with" && !links.has(id) && turnLeftNow(world, storyId, id)?.left.reaction === true && attacksOf(sheetIn(world, storyId, id)).some((a) => a.reach !== "ranged"));
  const strikes = me.side === "with" ? foes.length > 0 : may.length > 0;
  // On a map the squares say which areas the way ends in or leaves, and that is settled with the move (zones.ts).
  if (board) {
    // A way through an area is walked as any other is, square by square: what each of them asks or deals, it does as
    // they come onto it (docs/rulebook.md R242).
    if (way && way.into.length + way.hurts.length > 0) {
      const sets = write({ who: "", you: "", says: says({ feet: way.path.length * 5, way: true, ...(COMMAND_MOVES[word].dash && !dash ? { dash: false } : {}) }), moved: { personId: me.personId, left, near: [], ...(strikes ? { ran: true as const } : {}) }, ...(obeys ? { obeys } : {}) }, { spends, ...(lifts.length > 0 ? { lifts } : {}) });
      return { may, first: sets, walk: () => walksOn(world, storyId, me.personId, { ...way, past: [] }) && standingIn(world, storyId, me.personId).standing.state === "up" };
    }
    write({ who: "", you: "", says: says({ feet: (way?.path.length ?? 0) * 5, ...(COMMAND_MOVES[word].dash && !dash ? { dash: false } : {}), ...(word === "Approach" && !near.includes(given.by) ? { way: true as const } : {}) }), moved: { personId: me.personId, left, near, ...(way ? { path: way.path } : {}), ...(strikes ? { ran: true as const } : {}) }, ...(obeys ? { obeys } : {}) }, { spends, ...(stand ? { board: { stands: [stand] } } : {}), ...(lifts.length > 0 ? { lifts } : {}) });
    // The squares they end on may lie in a spell's area, or out of the one they stood in (docs/rulebook.md R132).
    if (stand) settleAreas(world, storyId);
    return { may };
  }
  const how: Obeyed = { feet, ...(COMMAND_MOVES[word].dash && !dash ? { dash: false } : {}) };
  // What lies on the way (docs/rulebook.md R123): the areas they stand in, and for Approach the ones the caster does.
  const through = wayOf(world, storyId, me.personId, word === "Approach" ? given.by : undefined);
  const head = through.outs[0] ?? through.ins[0];
  if (!head) {
    write({ who: "", you: "", says: says(how), moved: { personId: me.personId, left, near, ...(strikes ? { ran: true as const } : {}) }, ...(obeys ? { obeys } : {}) }, { spends, ...(lifts.length > 0 ? { lifts } : {}) });
    return { may };
  }
  // Whether an approach arrives is not known before the way is walked: its own line says only that they set out.
  const area = { personId: me.personId, by: head.by, source: head.source };
  const first = write(
    { who: "", you: "", says: says({ ...how, way: true }), moved: { personId: me.personId, left: beside, near: [], ...(strikes ? { ran: true as const } : {}) }, ...(obeys ? { obeys } : {}), ...(through.outs.length > 0 ? { out: area } : { into: area }) },
    { spends, ...(lifts.length > 0 ? { lifts } : {}) },
  );
  const walk = (): boolean => {
    const went = walkWay(world, storyId, { id: me.personId, name: me.name }, through, feet, word === "Approach" && caster ? { id: caster.personId, name: caster.name } : undefined);
    const stands = standingIn(world, storyId, me.personId).standing.state === "up";
    if (word === "Approach" && went.up && stands) {
      if (went.through) write({ who: "", you: "", says: arrivesWords(me.name, casterName), moved: { personId: me.personId, left: [], near: [given.by] }, ...(obeys ? { obeys } : {}) });
      else write({ who: "", you: "", says: fallsShortWords(me.name, casterName), ...(obeys ? { obeys } : {}) });
    }
    return went.up && stands;
  };
  return { may, first, walk };
}
