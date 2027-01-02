// The player tells the narrator what they do in a fight. One request to the
// narrator's AI (tellwords.ts), and the app does what the answer says: it
// throws the die, strikes, casts, gives the potion. Every part of it is a dice
// line made by the same code the buttons use, so the book is kept to and Undo
// works on it.

import { letsPass } from "../../shared/rulebook-mind.ts";
import { caughtIn, caughtWord } from "../../shared/rulebook-breakfree.ts";
import { webOn } from "../../shared/rulebook-web.ts";
import { woundOn } from "../../shared/rulebook-wound.ts";
import { moveFirst, standsIn } from "../../shared/rulebook-area.ts";
import { attacksOf, type Attack } from "../../shared/rulebook-attack.ts";
import { classStateOf, fastHands, levelIn } from "../../shared/rulebook-classes.ts";
import { quickOf, quickWords } from "../../shared/rulebook-quick.ts";
import { clingersOf, clingsTo } from "../../shared/rulebook-clings.ts";
import { inTheMiddle } from "../../shared/rulebook-engulf.ts";
import { swallowedBy, swallowedIn } from "../../shared/rulebook-swallow.ts";
import { bodyOf, possessorOf } from "../../shared/rulebook-possess.ts";
import { berriesCarried, berriesHeld } from "../../shared/rulebook-berries.ts";
import { goodsWords, noGoods, thingKey } from "../../shared/rulebook-goods.ts";
import { takesHold } from "./proof.ts";
import { unseenNow } from "./sight.ts";
import { ledBy } from "../../shared/rulebook-fight.ts";
import { slowedBy, stanceOf, TELL_MOST, tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { feetLeft, hurriesOf, hurryCosts, hurryWhy, limitMissing, limitWhy, missing, stepFeet, turnsLeft, type Cost, type Spends } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { conditionLines, countsAt, listConditions } from "../rules/conditions.ts";
import { attackWith } from "./attack.ts";
import { ownDrags } from "../../shared/rulebook-subplay.ts";
import { grab, sizedSheet } from "./grapple.ts";
import { dragCost, handsWhy, heldBy, holding } from "../../shared/rulebook-grapple.ts";
import { droppedFor } from "../../shared/rulebook-heat-metal.ts";
import { fellFor } from "../../shared/rulebook-drops.ts";
import { onFire } from "../../shared/rulebook-fire.ts";
import { SPEED_ZERO, lastingSprint } from "../../shared/rulebook-lasting.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { castAndStrike } from "./cast.ts";
import { cannotHide } from "./hide.ts";
import { readyFor } from "../../shared/rulebook-ready.ts";
import { cannotReady, readiedNow, readyView } from "./ready.ts";
import { useFeature } from "./uses.ts";
import { fightDo, fightNow, fightSoFar, markTell } from "./fight.ts";
import { alone, ask, fightOn, inPlainWords, newestLine } from "./fightask.ts";
import { changeHitPoints, rollCheckNow, standingView } from "./full.ts";
import { changeGoods, goodsOf } from "./goods.ts";
import { selfIn } from "./curses.ts";
import { bookDice, countedConditions, ownProof, sheetOf } from "./light.ts";
import { inGloom } from "./lit.ts";
import { lastingNow, turnLeftNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";
import { buildTellPrompt, readTell, type Deed, type Outcome, type TellPerson } from "./tellwords.ts";
import { carriedNamed } from "../../shared/rulebook-carried.ts";
import { OIL_SPILL } from "../../shared/rulebook-spills.ts";
import { packsHold } from "../../shared/rulebook-packs.ts";
import { healsFor, POTIONS, thrown } from "./potions.ts";
import { sheetIn } from "./shape.ts";
import { wieldable } from "./wield.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import { boardNow, slipsBy, walkOf, walkWay } from "./board.ts";
import { bestSpot, standOf, waysOf, type Way } from "../../shared/rulebook-board.ts";
import { squaresApart } from "../../shared/rulebook-map.ts";

const TELL_MS = 60_000;
const LATELY = 14;

/** The player tells the narrator what they do, and it is done. Nothing is kept when no answer can be read. */
export async function tellInFight(app: AppDb, world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): Promise<void> {
  const { story, state, own } = fightOn(world, storyId, opts.writing);
  const text = raw && typeof raw === "object" ? (raw as { text?: unknown }).text : undefined;
  const line = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  if (!line) throw new UserError("Say what you do first.");
  if (line.length > TELL_MOST) throw new UserError(`Keep it to one move: ${TELL_MOST} letters at most.`);

  const standing = standingView(world, storyId);
  const lines = fightSoFar(world, storyId);
  const stance = stanceOf(lines.map((l) => l.roll));
  const lasting = lastingNow(world, storyId);
  const begun = lines[0]?.roll.fight;
  const waits = readiedNow(world, storyId);
  const person = (f: { personId: number; name: string; side: string }): TellPerson => {
    const mine = f.side === "with";
    const sheet = sheetIn(world, storyId, f.personId);
    const goods = mine ? goodsOf(world, f.personId) : null;
    /** What they are inside of, and whether that is dead. */
    const into = (id: number): string => {
      const g = swallowedIn(lasting, id);
      const by = g && state.fighters.find((x) => x.personId === g.by)?.name;
      return by ? `${by}${g.slain ? ", which is dead: they can climb out of it" : ""}` : "";
    };
    /** What has them in the middle of it, where it did not swallow them. */
    const amid = (id: number): string => {
      const g = inTheMiddle(lasting, id);
      return (g && state.fighters.find((x) => x.personId === g.by)?.name) ?? "";
    };
    return {
      personId: f.personId,
      name: f.name,
      words: inPlainWords(standing.find((s) => s.personId === f.personId)?.words ?? "no longer here"),
      place: stance.places.get(f.personId)?.place ?? "",
      attacks: mine ? attacksOf(sheet).map((a) => a.name) : [],
      spells: mine ? (sheet.casting?.spells.map((s) => s.name) ?? []) : [],
      near: [...(stance.near.get(f.personId) ?? [])].flatMap((id) => state.fighters.find((x) => x.personId === id && x.side !== f.side)?.name ?? []),
      held: heldBy(lasting, f.personId).flatMap((g) => state.fighters.find((x) => x.personId === g.by)?.name ?? []),
      holds: holding(lasting, f.personId).map((g) => g.who),
      hidden: stance.hidden.has(f.personId),
      burning: onFire(lasting, f.personId),
      ...((on) => (!on ? {} : on.web.limb ? { limbed: on.web.limb } : { webbed: true }))(webOn(lasting, f.personId)),
      ...(caughtIn(lasting, f.personId) ? { caught: caughtWord(caughtIn(lasting, f.personId)!.source) } : {}),
      bleeding: woundOn(lasting, f.personId) !== undefined,
      clung: clingersOf(lasting, f.personId).flatMap((g) => state.fighters.find((x) => x.personId === g.by)?.name ?? []),
      clings: clingsTo(lasting, f.personId)?.who ?? "",
      inside: amid(f.personId) ? "" : into(f.personId),
      amid: amid(f.personId),
      swallowed: swallowedBy(lasting, f.personId).map((g) => g.who),
      ...((g) => (g ? { ridden: g.as ?? "something" } : {}))(possessorOf(lasting, f.personId)),
      ...((g) => (g ? { rides: g.who } : {}))(bodyOf(lasting, f.personId)),
      chokes: lasting.some((g) => g.what === "choking" && g.personId === f.personId),
      ready: waits.get(f.personId) ? readyFor(waits.get(f.personId)!) : "",
      // The berries of Goodberry they hold are told with what they carry: the narrator needs no other word for them.
      carries: [goods && !noGoods(goods) ? goodsWords(goods) : "", ...(goods ? packsHold(goods.things, (name) => carriedNamed(name) !== undefined) : []), mine && berriesHeld(lasting, f.personId) > 0 ? berriesCarried(berriesHeld(lasting, f.personId)) : ""].filter(Boolean).join(", "),
    };
  };
  const now = state.fighters.find((f) => f.personId === state.turn);
  const mine = now?.side === "with";
  const speed = now ? Math.max(0, vitalsNow(world, storyId, now.personId).speed - slowedBy(stance, now.personId)) : 0;
  /** The conditions somebody's own sheet keeps off them (docs/rulebook.md R115). */
  const sheetKeeps = (id: number): readonly string[] => ownProof(world, id);
  const left = turnsLeft(lines.map((l) => l.roll), sheetKeeps)(state.turn);
  // Running for a Bonus Action is a Rogue's Cunning Action, a Monk's Step of the Wind and a spy's own
  // (src/shared/rulebook-quick.ts). For everyone else it is the action.
  const theirs = now ? classStateOf(selfIn(world, storyId, now.personId)) : null;
  const able = now ? quickOf(sheetIn(world, storyId, now.personId), inGloom(world, storyId, now.personId)) : { dash: false, slips: false, hides: false };
  const quick = able.dash && able.slips;
  const leftWords = (name: string): string =>
    `${name} has ${left.actions > 0 ? "their action" : left.attacks > 0 ? `${left.attacks} more of their attacks, and no other action` : "no action left"}, ${left.bonus ? "their Bonus Action" : "no Bonus Action left"}, and ${feetLeft(left, speed)} feet of moving.${able.dash || able.slips || able.hides ? ` ${quickWords({ ...able, dash: able.dash || (left.bonus && lastingSprint(lasting, state.turn)) })}` : left.bonus && lastingSprint(lasting, state.turn) ? " Running takes only their Bonus Action: slipping away still takes their action." : ""}${fastHands(theirs) ? " So does a Sleight of Hand check, or using an object." : ""}${left.one && left.one.had.length === 0 ? " This turn they can do only one of those three: move, take their action, or take their Bonus Action." : ""}${left.slow && left.actions > 0 && left.bonus ? " This turn they can take their action or their Bonus Action, not both." : ""}${left.actions <= 0 && left.haste ? " One more action is theirs this turn, for running, slipping away or hiding only." : ""}`;
  // A companion moves in the same turn on feet of its own, and what it does besides is told it with a button.
  const led = mine ? ledBy(state, state.turn).filter((f) => standing.find((s) => s.personId === f.personId)?.standing.state === "up") : [];
  const speedOf = (id: number): number => Math.max(0, vitalsNow(world, storyId, id).speed - slowedBy(stance, id));
  const ledWords = led.map((f) => ` ${f.name} acts in the same turn, and has ${feetLeft(turnsLeft(lines.map((l) => l.roll), sheetKeeps)(f.personId), speedOf(f.personId))} feet of moving of its own. When it is ${f.name} who moves, write "mover": "${f.name}", with "feet" and "near" for them and "uses" "none". What else ${f.name} does is told it under "Features", or is an attack.`).join("");
  const time = world.currentScene(storyId)?.storyTime ?? "";
  const holds = takesHold(world, storyId);
  const inForce = listConditions(world.rules.open).filter((c) => state.fighters.some((f) => f.personId === c.personId) && countsAt(c, storyId, time) && holds(c));
  const all = world.listMessages(storyId);
  const from = all.findLastIndex((m) => m.kind === "dice" && !!m.data && (JSON.parse(m.data) as DiceRoll).fight?.type === "start");
  const query = {
    name: own,
    line,
    turn: { name: now?.name ?? "Nobody", mine },
    left: mine && now ? `${leftWords(now.name)}${ledWords}` : "",
    why: begun?.type === "start" ? (begun.why ?? "") : "",
    before: (all.slice(0, Math.max(0, from)).filter((m) => m.role === "narrator").at(-1)?.text ?? "").slice(-1500),
    beside: state.fighters.filter((f) => f.side === "with").map(person),
    against: state.fighters.filter((f) => f.side === "against").map(person),
    conditions: conditionLines(state.fighters.map((f) => ({ id: f.personId, name: f.name })), inForce, story.player_id).shown,
    lately: lines.slice(-LATELY).map((l) => l.text),
  };

  await alone(world, storyId, async () => {
    const mark = newestLine(world, storyId);
    const answer = await ask(app, world, storyId, buildTellPrompt(query), 2500, TELL_MS);
    if (answer === null) throw new UserError("The narrator did not answer, so nothing has happened. Tell it again, or use the buttons.", 502);
    const read = readTell(answer, state.fighters);
    if (!read) throw new UserError("The narrator's answer could not be read, so nothing has happened. Tell it again, perhaps in other words.", 502);
    if (newestLine(world, storyId) !== mark || !fightNow(world, storyId)) throw new UserError("The fight moved on before the narrator could answer. Tell it again if you still want to.", 409);

    const other = led.find((f) => f.personId === read.mover);
    if (other && (read.uses !== "none" || read.dash || read.slips || read.guard.length > 0)) throw new UserError(`${other.name} moves by itself. What else it does is told it under "Features".`, 409);
    // Whoever moves does it with what is left of their own Speed.
    const mover = other ?? now;
    // On a map the squares are the player's to pick, and the narrator knows none. What it can say is beside whom
    // somebody ends up: there they are walked, by the same way a tap would take (board.ts).
    const board = boardNow(world, storyId);
    let steps: Way | null = null;
    if (board && mover && read.feet > 0) {
      const goal = (read.near ?? []).find((id) => id !== mover.personId && standOf(board, id));
      const v = walkOf(world, storyId, mover.personId, board);
      if (v?.cannot && mine) throw new UserError(v.cannot, 409);
      if (goal === undefined || !v) throw new UserError(`This fight is on a map, so the way is yours to pick: tap a square for ${mover.name} to go to, and tell the rest after it.`, 409);
      const walks = read.slips ? { ...v, strikers: [] } : v;
      steps = bestSpot(waysOf(board.ground, walks, read.dash ? v.dashed : v.feet), walks, (at) => (squaresApart(at, standOf(board, goal)!) <= 1 ? 0 : null));
      if (!steps) throw new UserError(`${mover.name} cannot get beside ${state.fighters.find((f) => f.personId === goal)?.name ?? "them"} this turn.`, 409);
      read.feet = 0;
    }
    const its = other ? turnsLeft(lines.map((l) => l.roll), sheetKeeps)(other.personId) : left;
    const pace = other ? speedOf(other.personId) : speed;
    // What it takes is asked of the turn before a word of it is kept: half a move would be a story the dice do not know.
    // Running is the Dash action and slipping away the Disengage action: each takes one thing of the turn for itself,
    // and so does what the answer prices beside them (docs/rulebook.md R203).
    const hurries = read.dash || read.slips;
    const deeds = [...read.does, ...(read.roll?.yes.does ?? []), ...(read.roll?.no.does ?? [])];
    const besides: Cost[] = !hurries ? [] : [...(read.guard.length > 0 ? (["action"] as const) : []), ...(deeds.some((d) => d.do === "first aid") ? (["action"] as const) : []), ...(deeds.some((d) => d.do === "potion") ? (["bonus"] as const) : [])];
    // A berry is paid for as it is eaten, with the Bonus Action.
    const rest = { actions: left.actions - besides.filter((c) => c === "action").length, bonus: left.bonus && !besides.includes("bonus") && !read.does.some((d) => d.do === "berry"), haste: left.haste };
    // spells/spell-descriptions/expeditious-retreat: "until the spell ends, you can take that action again as a Bonus
    // Action." Their Bonus Action takes the run while it is there, whatever the answer wrote. Where a roll is told with
    // it, the action may be the roll's, and it is taken as it was written.
    const spare = !quick && read.roll === null && rest.bonus;
    const sprint = read.dash && spare && (able.dash || lastingSprint(lasting, state.turn));
    const slinks = read.slips && spare && able.slips;
    // A Rogue or a Monk who runs for their action, where the answer says so, keeps the Bonus Action (R56).
    const ways = hurriesOf(rest, quick);
    if (read.uses === "action" && besides.length === 0 && ways[0] === "bonus" && ways.length > 1) ways.push(ways.shift()!);
    const ran = hurries ? hurryCosts(ways, read, sprint, slinks) : [];
    const costs: Cost[] = hurries ? [...besides, ...(ran ?? ["action"])] : read.uses === "none" ? [] : [read.uses];
    const acts = costs.length > 0 || read.feet > 0 || steps !== null || read.does.some((d) => d.do !== "hurt" && d.do !== "leaves");
    const name = now?.name ?? "";
    if (acts && !mine) throw new UserError(`It is ${name}'s turn. That has to wait until it is over.`, 409);
    // Held to one of the three on their turn (Abjure Foes): a move and an action told in one breath are two.
    const two = limitMissing(its, { costs: other ? [] : costs, feet: read.feet });
    if (two) throw new UserError(`${mover?.name ?? name}: ${two} Tell the narrator something that takes less, or end the turn.`, 409);
    const why = missing(left, true, costs) || (hurries && (ran === null || rest.actions < 0) ? hurryWhy([...(read.guard.length > 0 ? ["guarding"] : []), ...(deeds.some((d) => d.do === "first aid") ? ["first aid"] : []), ...(read.slips ? ["slipping away"] : []), ...(read.dash ? ["running"] : [])]) : "");
    // Where a limit on the turn alone is in the way (Abjure Foes, Slow), that is the reason said.
    if (why) throw new UserError(`${name}: ${limitWhy(left, (plain) => missing(plain, true, costs) === "") || why} Tell the narrator something that takes less, or end the turn.`, 409);
    const nameOf = (id: number): string => state.fighters.find((f) => f.personId === id)?.name ?? "";
    const goes = mover?.name ?? "";
    // "Your Speed is 0 and can't increase": whoever is held goes nowhere, and says whose hand it is.
    const stuck = mover && read.feet > 0 ? countedConditions(world, storyId, mover.personId).find((c) => SPEED_ZERO.has(bookCondition(c.name)?.key ?? "")) : undefined;
    if (stuck) {
      const by = heldBy(lasting, mover!.personId).flatMap((g) => nameOf(g.by) || []);
      throw new UserError(by.length > 0 ? `${goes} is held by ${by.join(" and ")}, and moves nowhere until they are free. Getting free takes ${other ? "a word for a Bonus Action" : "the action"}.` : `${stuck.name.trim()}: ${goes} cannot move now.`, 409);
    }
    // rules-glossary/rules-definitions/difficult-terrain: "every foot of movement in that space costs 1 extra foot."
    // Out of a spell's area that stays, the way is the app's own move, at its own cost (area.ts): a move told from
    // inside it waits for that.
    const inside = mover && read.feet > 0 ? standsIn(lasting, mover.personId).find((g) => g.out !== undefined) : undefined;
    if (inside) throw new UserError(moveFirst(goes, inside.source, inside.out ?? 0, inside.flat), 409);
    // Whoever they hold comes with them, and every foot costs another one.
    const drags = mover && read.feet > 0 ? holding(lasting, mover.personId) : [];
    const each = mover && drags.length > 0 && !traitOf(sheetIn(world, storyId, mover.personId), "hauls") ? dragCost(sizedSheet(world, storyId, mover.personId), drags.map((g) => sizedSheet(world, storyId, g.personId)), ownDrags(classStateOf(sheetIn(world, storyId, mover.personId)))) : 1;
    const reach = feetLeft(read.dash ? { ...its, dashes: its.dashes + 1 } : its, pace);
    if (each > 1 && read.feet * each > reach) {
      throw new UserError(`${goes} drags ${drags.map((g) => g.who).join(" and ")} along, so ${read.feet} feet cost ${read.feet * each}, and ${feetLeft(its, pace)} are left. Let go first, or go less far.`, 409);
    }
    if (read.feet > reach) {
      throw new UserError(`${goes} can move ${feetLeft(its, pace)} more feet this turn, and that is ${read.feet}. Running with the action goes farther, or it waits for the next turn.`, 409);
    }
    // A Champion's step after a Critical Hit is walked first, and is none of the turn's own feet.
    const walked = Math.max(0, read.feet * each - stepFeet(its, pace));
    const spends: Spends | undefined = mover && acts ? { personId: mover.personId, costs, ...(walked > 0 ? { feet: walked } : {}), ...(read.dash ? { dash: true } : {}) } : undefined;

    const write = (tell: FightTell, spent?: Spends): number => {
      const scene = world.currentScene(storyId)!;
      const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, ...(spent ? { spends: spent } : {}) };
      world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: roll });
      return newestLine(world, storyId);
    };
    const tellOf = (who: string, you: string, o: Outcome): FightTell => ({
      who,
      you,
      says: o.says,
      ...(o.places.length > 0 ? { places: o.places.map((p) => ({ personId: p.who, who: nameOf(p.who), place: p.place, cover: p.cover })) } : {}),
      ...(o.next.length > 0 ? { next: o.next.map((n) => ({ personId: n.who, who: nameOf(n.who), way: n.way })) } : {}),
      ...(o.guard.length > 0 ? { guard: o.guard.map((g) => ({ personId: g, who: nameOf(g) })) } : {}),
    });

    const missed: string[] = [];
    const doAll = (deeds: readonly Deed[]): void => {
      for (const deed of deeds) {
        try {
          perform(world, storyId, deed, nameOf);
        } catch (err) {
          // What the book or a sheet does not allow is said, and the rest goes on.
          if (!(err instanceof UserError)) throw err;
          missed.push(err.message);
        }
      }
    };

    // playing-the-game/combat/opportunity-attacks: "You can make an Opportunity Attack when a creature that you can see
    // leaves your reach", and it comes "right before the creature leaves your reach".
    const foes = (id: number): boolean => state.fighters.some((f) => f.personId === id && f.side === "against");
    const beside = [...(mover ? (stance.near.get(mover.personId) ?? []) : [])].filter(foes);
    const near = [...new Set([...(read.near ?? []), ...drags.map((g) => g.personId)])].filter(foes);
    // A single step with nothing said of who is near is a step beside them.
    const leaves = mover && read.feet > 0 && !(read.near === null && read.feet <= 5) ? beside.filter((id) => !near.includes(id)) : [];
    const moved = mover && read.feet > 0 ? { moved: { personId: mover.personId, left: leaves, near } } : {};
    const slips = now && read.slips ? { slips: { personId: now.personId, who: name } } : {};
    // "The owl doesn't provoke an Opportunity Attack when it flies out of an enemy's reach."
    const flies = (other !== undefined && sheetOf(world, other.personId).companion?.flyby === true) || (mover !== undefined && slipsBy(world, storyId, mover.personId, true));
    // "A creature that you can see": whoever is Invisible gives nobody an opening as they leave.
    const unseen = mover !== undefined && countedConditions(world, storyId, mover.personId).some((c) => bookCondition(c.name)?.key === "invisible");
    // Nor to somebody who cannot see them through the fog one of them stands in (docs/rulebook.md R116).
    const open = mover && !flies && !unseen && stepFeet(its, pace) === 0 && !read.slips && !stance.slips.has(mover.personId) && !stance.hidden.has(mover.personId) ? leaves.filter((id) => !stance.numb.has(id) && unseenNow(world, storyId, id, mover.personId, { close: true }) === undefined) : [];

    let firstId: number;
    let stopped = false;
    if (open.length === 0) firstId = write({ ...tellOf(own, line, read), ...moved, ...slips }, spends);
    else {
      firstId = write({ who: own, you: line, says: "" }, spends);
      for (const id of open) if (!stopped) stopped = opening(world, storyId, id, mover!.personId, mover!.name);
      write(stopped ? { who: "", you: "", says: `${mover!.name} is brought down before they get away.` } : { ...tellOf("", "", read), ...moved });
    }
    if (steps && steps.path.length > 0 && mover) {
      try {
        stopped = !walkWay(world, storyId, mover.personId, steps);
      } catch (err) {
        if (!(err instanceof UserError)) throw err;
        missed.push(err.message);
      }
    }
    if (!stopped) doAll(read.does);
    if (read.roll && !stopped) {
      const r = read.roll;
      try {
        const roll = rollCheckNow(world, storyId, { personId: r.who, kind: r.kind, ability: r.ability, skill: r.skill, dc: r.dc, label: r.why }, { writing: false, settles: true });
        const came = roll.check?.success ? r.yes : r.no;
        if (came.says || came.places.length > 0 || came.next.length > 0 || came.guard.length > 0) write(tellOf("", "", came));
        doAll(came.does);
      } catch (err) {
        if (!(err instanceof UserError)) throw err;
        missed.push(err.message);
      }
    }
    if (missed.length > 0) write({ who: "", you: "", says: "", missed });
    markTell(world, storyId, firstId, world.listMessages(storyId).filter((m) => m.id >= firstId).length);
  });
}

/** An enemy strikes at someone who leaves their reach, when they can. True when it brought them down. */
export function opening(world: WorldDb, storyId: number, by: number, at: number, name: string): boolean {
  if (!turnLeftNow(world, storyId, by)?.left.reaction || standingView(world, storyId).find((s) => s.personId === by)?.standing.state !== "up") return false;
  // "A creature that you can see": not somebody who leaves through fog that hides them (docs/rulebook.md R116).
  if (unseenNow(world, storyId, by, at, { close: true })) return false;
  // Nor somebody whose mind is ruled by the side of whoever leaves (src/shared/rulebook-mind.ts).
  const fight = fightNow(world, storyId);
  if (letsPass(lastingNow(world, storyId), by, at, (id) => fight?.fighters.find((f) => f.personId === id)?.side)) return false;
  const sum = (a: Attack): number => a.damage.reduce((n, d) => n + (d.count * (d.sides + 1)) / 2 + d.plus, 0);
  const sheet = sheetIn(world, storyId, by);
  // Not with what their hands cannot use now (R81, R82): a Greatsword with a Shield on, or with somebody held.
  const on = lastingNow(world, storyId);
  const blow = attacksOf(sheet)
    .filter((a) => a.reach !== "ranged" && !handsWhy(sheet, on, by, a, "melee") && !droppedFor(on, by, a) && !fellFor(on, by, a) && wieldable(world, { id: by, name: world.getPerson(by)?.name ?? "" }, sheet, a))
    .reduce<Attack | undefined>((best, a) => (best && sum(best) >= sum(a) ? best : a), undefined);
  if (!blow) return false;
  try {
    attackWith(world, storyId, { personId: by, targetId: at, attack: blow.name }, { writing: false, chance: `An Opportunity Attack, as ${name} leaves their reach.` });
  } catch (err) {
    // A condition that leaves them unable to strike: no blow, and the move goes on.
    if (!(err instanceof UserError)) throw err;
  }
  return standingView(world, storyId).find((s) => s.personId === at)?.standing.state !== "up";
}

/** One thing the answer asks for, done by the code its button would use. Throws a UserError when it cannot be. */
function perform(world: WorldDb, storyId: number, deed: Deed, nameOf: (id: number) => string): void {
  const opts = { writing: false };
  const state = fightNow(world, storyId);
  if (!state) throw new UserError("The fight is over.", 409);
  if (deed.do === "attack" || deed.do === "cast" || deed.do === "grab" || deed.do === "hide" || deed.do === "search" || deed.do === "ready" || deed.do === "use") {
    if ((deed.who !== state.turn && !((deed.do === "attack" || deed.do === "grab") && ledBy(state, state.turn).some((f) => f.personId === deed.who))) || state.fighters.find((f) => f.personId === deed.who)?.side !== "with") throw new UserError(`It is not ${nameOf(deed.who)}'s turn.`, 409);
  }
  switch (deed.do) {
    case "attack": {
      const attacks = attacksOf(sheetIn(world, storyId, deed.who));
      const wanted = deed.with.toLowerCase();
      const attack = attacks.find((a) => a.name.toLowerCase() === wanted) ?? attacks.find((a) => wanted !== "" && (a.name.toLowerCase().includes(wanted) || wanted.includes(a.name.toLowerCase())));
      if (!attack) throw new UserError(`${nameOf(deed.who)} has no attack called "${deed.with}". Theirs are ${attacks.map((a) => a.name).join(", ")}.`);
      attackWith(world, storyId, { personId: deed.who, targetId: deed.target, attack: attack.name, how: attack.reach === "ranged" ? "ranged" : "melee" }, opts);
      return;
    }
    case "grab": {
      // What clings to them, or to a friend beside them, is pulled off in the same word (docs/rulebook.md R222).
      // Whoever is in the middle of something gets out of it, or is pulled out by a friend, who may have named either (docs/rulebook.md R235).
      const inThere = deed.does === "escape" ? [deed.who, deed.target, ...state.fighters.filter((f) => f.side === "with").map((f) => f.personId)].map((id) => inTheMiddle(lastingNow(world, storyId), id)).find((g) => g && (g.personId === deed.target || g.by === deed.target)) : undefined;
      if (inThere && !(inThere.personId === deed.who && inThere.what === "swept")) {
        grab(world, storyId, { personId: deed.who, targetId: inThere.personId, does: "break", by: inThere.by, source: inThere.source }, opts);
        return;
      }
      const clung = deed.does === "escape" ? clingsTo(lastingNow(world, storyId), deed.target) : undefined;
      // And getting out of what swallowed them is a climb, once that is dead (docs/rulebook.md R234).
      if (deed.does === "escape" && swallowedIn(lastingNow(world, storyId), deed.who)?.by === deed.target) {
        grab(world, storyId, { personId: deed.who, targetId: deed.target, does: "release" }, opts);
        return;
      }
      // Getting loose from a web is an attack at the web (docs/rulebook.md R225), where nobody has hold of them as well.
      if (deed.does === "escape" && !clung && webOn(lastingNow(world, storyId), deed.who)?.web.limb === undefined && webOn(lastingNow(world, storyId), deed.who) && !heldBy(lastingNow(world, storyId), deed.who).some((g) => g.by === deed.target)) {
        grab(world, storyId, { personId: deed.who, targetId: deed.who, does: "cut" }, opts);
        return;
      }
      // Out of a rope, a net or a spell's vines, or a friend out of them (docs/rulebook.md R270). A grip on them comes first where whoever holds them is named.
      if (deed.does === "escape" && !clung) {
        const on = lastingNow(world, storyId);
        const grips = heldBy(on, deed.who);
        const named = grips.some((g) => g.by === deed.target);
        const caught = named ? undefined : (caughtIn(on, deed.target) ?? caughtIn(on, deed.who));
        if (caught) {
          grab(world, storyId, { personId: deed.who, targetId: caught.personId, does: "break", by: caught.by, source: caught.source }, opts);
          return;
        }
        if (!named && deed.target === deed.who && grips[0]) {
          grab(world, storyId, { personId: deed.who, targetId: grips[0].by, does: "escape" }, opts);
          return;
        }
      }
      grab(world, storyId, clung ? { personId: deed.who, targetId: clung.personId, does: "break", by: clung.by, source: clung.source } : { personId: deed.who, targetId: deed.target, does: deed.does }, opts);
      return;
    }
    case "search":
      grab(world, storyId, { personId: deed.who, targetId: deed.who, does: "search" }, opts);
      return;
    case "ready": {
      const who = nameOf(deed.who);
      const why = cannotReady(world, storyId, { id: deed.who, name: who });
      if (why) throw new UserError(why, 409);
      const can = readyView(world, storyId, deed.who);
      const wanted = deed.with.toLowerCase();
      const all = [...(can?.attacks ?? []).map((a) => ({ name: a.name, how: a.how as "melee" | "ranged" | "spell" })), ...(can?.spells ?? []).map((s) => ({ name: s.name, how: "spell" as const }))];
      const named = all.filter((x) => x.name.toLowerCase() === wanted);
      const meant = named.length > 0 ? named : all.filter((x) => wanted !== "" && (x.name.toLowerCase().includes(wanted) || wanted.includes(x.name.toLowerCase())));
      // By hand at whoever comes near, and thrown at whoever does something farther off.
      const pick = meant.find((x) => x.how === (deed.on === "near" ? "melee" : "ranged")) ?? meant[0];
      if (!pick) throw new UserError(`${who} cannot get "${deed.with}" ready. ${all.length > 0 ? `They can get ready with ${[...new Set(all.map((x) => x.name))].join(", ")}.` : "They have nothing to get ready with."}`);
      const what = pick.how === "spell" ? { spell: pick.name } : { attack: pick.name, how: pick.how };
      grab(world, storyId, { personId: deed.who, targetId: deed.who, does: "ready", on: deed.on, ...(deed.target !== undefined ? { of: deed.target } : {}), ...what }, opts);
      return;
    }
    case "hide": {
      // classes/rogue/rogue-class-features/level-2-cunning-action: "you can take one of the following actions as a
      // Bonus Action: Dash, Disengage, or Hide." A Rogue who has theirs left hides for it; everyone else, and a Rogue
      // without it, for the action.
      const theirs = classStateOf(sheetIn(world, storyId, deed.who));
      const quick = levelIn(theirs, "rogue") >= 2 && turnLeftNow(world, storyId, deed.who)?.left.bonus === true;
      if (!quick) {
        grab(world, storyId, { personId: deed.who, targetId: deed.who, does: "hide" }, opts);
        return;
      }
      const why = cannotHide(world, storyId, { id: deed.who, name: nameOf(deed.who) });
      if (why) throw new UserError(why, 409);
      useFeature(world, storyId, { personId: deed.who, action: "cunning-action", choice: "Hide" }, opts);
      return;
    }
    case "cast":
      castAndStrike(world, storyId, { personId: deed.who, spell: deed.spell, targets: deed.at }, opts);
      return;
    case "first aid":
      changeHitPoints(world, storyId, { personId: deed.who, action: "aid" }, opts);
      return;
    case "potion": {
      const potion = POTIONS[thingKey(deed.with)];
      if (!potion) throw new UserError(`"${deed.with}" is not one of the rule book's potions of healing.`);
      const held = standingView(world, storyId).find((s) => s.personId === deed.who);
      if (!held || held.standing.state === "dead") throw new UserError(`${nameOf(deed.who)} is past the help of a potion.`, 409);
      // The thing is given up first: someone who does not carry one cannot give it.
      changeGoods(world, storyId, { personId: deed.from, loses: deed.with }, opts);
      changeHitPoints(world, storyId, { personId: deed.who, action: "heal", amount: healsFor(world, storyId, deed.who, potion) }, opts);
      return;
    }
    case "berry":
      // Eaten at the Hit Points door (berries.ts), which takes the Bonus Action of whoever eats it.
      changeHitPoints(world, storyId, { personId: deed.who, action: "berry", ...(deed.from !== undefined ? { from: deed.from } : {}) }, opts);
      return;
    case "use": {
      const names = carriedNamed(deed.with);
      // A flask of oil is thrown at somebody, and poured out where nobody is named (docs/rulebook.md R271).
      const action = names === carriedNamed("Oil") && (deed.target === undefined || deed.target === deed.who) ? carriedNamed(OIL_SPILL) : names;
      if (!action) throw new UserError(`"${deed.with}" is nothing the app can use for ${nameOf(deed.who)}.`);
      // Basic Poison goes on a weapon: the one that was named, by its name or a part of it.
      const on = deed.on?.toLowerCase() ?? "";
      const blade = on === "" ? undefined : attacksOf(sheetIn(world, storyId, deed.who)).find((a) => a.name.toLowerCase().includes(on) || on.includes(a.name.toLowerCase()));
      useFeature(world, storyId, { personId: deed.who, action, ...(deed.target === undefined ? {} : { target: deed.target }), ...(blade ? { choice: blade.name } : {}) }, opts);
      return;
    }
    case "hurt":
      changeHitPoints(world, storyId, { personId: deed.who, action: "damage", amount: thrown(deed.count, deed.sides, deed.plus), kind: deed.kind }, opts);
      return;
    case "leaves": {
      const f = state.fighters.find((x) => x.personId === deed.who);
      if (f?.side !== "against") throw new UserError(`${nameOf(deed.who)} stays in the fight. "Who is in it" takes someone out of it.`);
      const holder = heldBy(lastingNow(world, storyId), deed.who)[0];
      if (holder) throw new UserError(`${nameOf(deed.who)} is held by ${nameOf(holder.by)}, and gets away from nobody.`);
      // The last of them leaving would end it with nothing told: ending it is the player's press.
      if (state.fighters.filter((x) => x.side === "against").length === 1) throw new UserError(`Nobody else is left against you. Press "End the fight" and say how it ended.`);
      fightDo(world, storyId, { do: "leave", personId: deed.who }, { ...opts, ran: true });
      return;
    }
  }
}
