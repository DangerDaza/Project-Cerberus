// A fight on a map, in a world played the Full way (docs/rulebook.md R131): who stands where is read back from the
// fight's lines (src/shared/rulebook-board.ts), and here people are put on a ground and walk over it.
//
// A walk is a line of the fight like any other move told, with the squares of the way in it. Whoever's reach it leaves
// strikes right before it does, which cuts the way in two. The other side's fighters walk by the same steps, and by
// none that would give anybody an opening.

import { gapOf, heightOf } from "../../shared/rulebook-aloft.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { ATTACK_EFFECTS, attacksOf, type Attack } from "../../shared/rulebook-attack.ts";
import { WATER, intoArea, outOfArea, reachFeet, standsIn } from "../../shared/rulebook-area.ts";
import { TREE_FEET, aimAt, besideOf, bestSpot, boardOf, canRun, comesOut, hurtsOf, insideOf, leapTo, riseTo, spellFeet, standOf, walkWords, waysOf, wayTo, worstOn, type Blink, type Board, type MapView, type OnMap, type WalkView, type Way, type Wings } from "../../shared/rulebook-board.ts";
import { classStateOf } from "../../shared/rulebook-classes.ts";
import type { Fighter, FightState, Side } from "../../shared/rulebook-fight.ts";
import { canAct, type Vitals } from "../../shared/rulebook-full.ts";
import { dragCost, handsWhy, holding } from "../../shared/rulebook-grapple.ts";
import { clingersOf, clingsTo, clingsWalk } from "../../shared/rulebook-clings.ts";
import { bodyOf, bodyWalks, possessedWalk, possessorOf } from "../../shared/rulebook-possess.ts";
import { insideWalk, swallowedIn } from "../../shared/rulebook-swallow.ts";
import { droppedFor } from "../../shared/rulebook-heat-metal.ts";
import { fellFor } from "../../shared/rulebook-drops.ts";
import { GROUNDS, groundOf, type ReadyGround } from "../../shared/rulebook-grounds.ts";
import { STORY_GROUND, groundFromWords, placeKind, type PlaceWords } from "../../shared/rulebook-ground-make.ts";
import { lightChanges, lightFrom, lightSaid, lightingOf, pickOf, pickedLight, type Lighting } from "../../shared/rulebook-lit.ts";
import { minuteOfDay } from "../../shared/time.ts";
import { asReady } from "../../shared/rulebook-own-ground.ts";
import { ownGrounds } from "./grounds.ts";
import { isDungeonGround } from "../../shared/dungeon.ts";
import { groundHere } from "../dungeon/visit.ts";
import { SPEED_ZERO, lastingSprint, type Given } from "../../shared/rulebook-lasting.ts";
import { listed } from "../../shared/rulebook-aura.ts";
import { unboundOf, walksThere } from "../../shared/rulebook-wards.ts";
import { isIn, walkedGround, zonesOf, type AreaMet, type Zone } from "../../shared/rulebook-zone.ts";
import { SQUARE_FEET, costOf, coverOf, feetApart, allDeep, freeNear, hasDeep, keyOf, overlap, reachOf, runningOf, sameSquare, squaresApart, squaresOf, terrainAt, waterOf, wideOf, type Ground, type Other, type Square, type Stand, type Step } from "../../shared/rulebook-map.ts";
import { bookCondition, type Sheet } from "../../shared/rulebook-play.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import { quickOf } from "../../shared/rulebook-quick.ts";
import { slowedBy, tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { feetLeft, hurriesOf, hurryCosts, stepFeet, type Cost, type Spends } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { spared, squareHurt } from "./area.ts";
import { fightNow, markTell } from "./fight.ts";
import { requireFull, sceneIds, standingIn, standingView } from "./full.ts";
import { liesProne, toHeight } from "./height.ts";
import { ownDrags } from "../../shared/rulebook-subplay.ts";
import { sizedSheet } from "./grapple.ts";
import { selfIn } from "./curses.ts";
import { countedConditions, familiarLinks } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { lightView } from "./lit.ts";
import { sightOf, unseenNow } from "./sight.ts";
import { charge, lastingNow, linesNow, stanceNow, turnLeftNow } from "./stance.ts";
import { meets, metOn, readiedNow, settleReady } from "./ready.ts";
import { opening } from "./tell.ts";
import { vitalsNow } from "./used.ts";
import { settleDoused } from "./water.ts";
import { wieldable } from "./wield.ts";
import { areasFor, crossed, crossings, laidAgain, savesIn, settleAreas, zoneViews, zonesNow } from "./zones.ts";
import { pursues, shrieksAt } from "./vanish.ts";
import { douses, searedNow, sears } from "./nearby.ts";
import { settleBursts } from "./traits.ts";
import { skyOver, type Sky } from "../../shared/rulebook-storm.ts";
import { sunkAt } from "../../shared/rulebook-water.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** The board of the fight that is on, or null when it is on no map. */
export const boardNow = (world: WorldDb, storyId: number): Board | null => boardOf(linesNow(world, storyId));

const keyed = (names: readonly { name: string }[]): string[] => names.map((c) => bookCondition(c.name)?.key ?? "");

// ---- putting a fight on a ground

/** What of a ready-made ground a line keeps. */
const drawn = (g: ReadyGround, light: Lighting): Ground => ({ id: g.id, name: g.name, rows: [...g.rows], ...(g.deep ? { deep: true as const } : {}), ...(groundOf(g.id) ? {} : { begins: g.begins }), light });

/**
 * How light it is on a ground (src/shared/rulebook-lit.ts, docs/rulebook.md R244): as the narrator or the player said,
 * and otherwise by what the story says of the place, its weather and its hour.
 */
export function lightThere(world: WorldDb, storyId: number, ground: ReadyGround, why = "", said?: unknown): Lighting {
  const fires = ground.fires?.length ? { fires: ground.fires.map(({ x, y }) => ({ x, y })) } : {};
  const pick = pickedLight(said) ?? (typeof said === "string" ? lightSaid(said) : undefined);
  if (pick) return { ...lightingOf(pick), ...fires };
  const scene = world.currentScene(storyId);
  const told = placeWords(world, storyId, why);
  // A map picked by hand is the kind of place it is, whatever the story's words are.
  const kind = isDungeonGround(ground) ? "cave" : ground.id === STORY_GROUND ? placeKind(told) : groundOf(ground.id) ? ground.id : placeKind({ place: ground.name });
  // A dungeon's torches are on its map, each where it is, and its words say of them that they are lit.
  if (isDungeonGround(ground)) return { level: "dark", ...fires };
  return { ...lightFrom({ kind, ...told, weather: scene?.weather ?? "", minute: minuteOfDay(scene?.storyTime ?? "") }), ...fires };
}

const sizeOf = (world: WorldDb, storyId: number, personId: number): Stand["size"] => sizedSheet(world, storyId, personId).size ?? "medium";
const gillsOf = (world: WorldDb, storyId: number, personId: number): { gills?: true } => (hasFeature(sizedSheet(world, storyId, personId).features, "water-only") ? { gills: true } : {});

/** A free place for somebody who comes to a ground: near where their side begins, and beside nobody they fight. */
function placeFor(ground: Ground, side: Side, me: Pick<Stand, "personId" | "size"> & { gills?: true }, there: readonly Stand[], foes: readonly number[]): Stand | null {
  const from = (ground.begins ?? groundOf(ground.id)?.begins)?.[side] ?? there.find((s) => !foes.includes(s.personId)) ?? { x: 0, y: 0 };
  const apart = (at: Square): boolean => there.every((s) => !foes.includes(s.personId) || squaresApart({ ...at, size: me.size }, s) > 1);
  const open = (at: Square): boolean => apart(at) && terrainAt(ground, at) === ".";
  // Whoever breathes only water begins in it where it is deep.
  const pool = me.gills && !ground.deep && hasDeep(ground) ? freeNear(ground, from, me.size, there, (at) => apart(at) && allDeep(ground, at, me.size)) : undefined;
  const at = pool ?? freeNear(ground, from, me.size, there, open) ?? freeNear(ground, from, me.size, there);
  return at ? { personId: me.personId, x: at.x, y: at.y, size: me.size } : null;
}

/**
 * Everyone of a fight on a ground: each side about where it begins there, and whoever stood beside somebody they
 * fight beside them still. `near`: who is beside whom, as the fight's lines had it without a map.
 */
export function layOut(world: WorldDb, storyId: number, ground: ReadyGround, fighters: readonly Fighter[], near: ReadonlyMap<number, ReadonlySet<number>> = new Map(), light: Lighting = lightThere(world, storyId, ground)): OnMap {
  const stands: Stand[] = [];
  // In a dungeon everyone is somewhere already: they walked there, and whoever waited there is where they waited.
  const known = isDungeonGround(ground) ? groundHere(world, storyId)?.stands : undefined;
  for (const f of [...fighters].sort((a, b) => (a.side === b.side ? 0 : a.side === "with" ? -1 : 1))) {
    const size = sizeOf(world, storyId, f.personId);
    const foes = fighters.filter((o) => o.side !== f.side).map((o) => o.personId);
    const walked = known?.get(f.personId);
    if (walked) {
      stands.push({ personId: f.personId, x: walked.x, y: walked.y, size });
      continue;
    }
    const beside = stands.find((s) => near.get(f.personId)?.has(s.personId));
    const at = beside && freeNear(ground, beside, size, stands, (s) => squaresApart({ ...s, size }, beside) === 1);
    const place = at ? { personId: f.personId, x: at.x, y: at.y, size } : placeFor(ground, f.side, { personId: f.personId, size, ...gillsOf(world, storyId, f.personId) }, stands, foes);
    if (place) stands.push(place);
  }
  return { ground: drawn(ground, light), stands };
}

/** Where somebody who joins a fight on a map comes to stand. Nothing for a fight on none. */
export function joinsAt(world: WorldDb, storyId: number, state: FightState, f: Fighter): OnMap | undefined {
  const board = boardNow(world, storyId);
  const place = board && placeFor(board.ground, f.side, { personId: f.personId, size: sizeOf(world, storyId, f.personId), ...gillsOf(world, storyId, f.personId) }, board.stands, state.fighters.filter((o) => o.side !== f.side).map((o) => o.personId));
  return place ? { stands: [place] } : undefined;
}

/** What the story says of the place it is at now, for a ground drawn from it. */
function placeWords(world: WorldDb, storyId: number, why: string): PlaceWords {
  const called = why || linesNow(world, storyId).flatMap((l) => (l.fight?.type === "start" ? [l.fight.why ?? ""] : [])).at(-1) || "";
  const told = world.listMessages(storyId).findLast((m) => m.role === "narrator")?.text ?? "";
  return { place: world.currentScene(storyId)?.place ?? "", why: called, told: told.slice(-1500) };
}

/** What is over whoever fights or casts here: a storm, a sky with none, or a roof (docs/rulebook.md R272). */
export function skyNow(world: WorldDb, storyId: number): Sky {
  const on = boardNow(world, storyId)?.ground;
  const told = placeWords(world, storyId, "");
  const kind = !on || on.id === STORY_GROUND ? placeKind(told) : isDungeonGround(on) ? "cave" : groundOf(on.id) ? on.id : placeKind({ place: on.name });
  return skyOver({ kind, ...told, weather: world.currentScene(storyId)?.weather ?? "" });
}

/** The ground drawn from the story's words as they are now. Each time a story is drawn from, it is another drawing. */
export function storyGround(world: WorldDb, storyId: number, why = "", roomy = false): ReadyGround {
  const before = world.listMessages(storyId).filter((m) => m.kind === "dice" && String(m.data).includes('"ground":{"id":"story"')).length;
  return groundFromWords(placeWords(world, storyId, why), `${storyId}/${before}`, roomy);
}

/**
 * Everyone who begins a fight on its ground. A place drawn from the story that is too small for them all is drawn
 * larger, and where even that has no room for somebody the fight begins on no map: nobody is left standing nowhere.
 */
export function beginsOn(world: WorldDb, storyId: number, ground: ReadyGround, fighters: readonly Fighter[], why = "", said?: unknown): OnMap | undefined {
  const on = layOut(world, storyId, ground, fighters, new Map(), lightThere(world, storyId, ground, why, said));
  if (ground.id !== STORY_GROUND || on.stands?.length === fighters.length) return on;
  const roomy = storyGround(world, storyId, why, true);
  const larger = layOut(world, storyId, roomy, fighters, new Map(), lightThere(world, storyId, roomy, why, said));
  return larger.stands?.length === fighters.length ? larger : undefined;
}

/**
 * The ground asked for: one of the ready-made ones, one of the world's own, or the one drawn from the story. Undefined
 * for none, and a UserError for one that is not there.
 */
export function groundAsked(world: WorldDb, storyId: number, raw: unknown, why = ""): ReadyGround | undefined {
  // In a dungeon a fight is where the party stands, whichever map was picked for the world's last one.
  const here = groundHere(world, storyId);
  if (here) return here.ground;
  if (raw === undefined || raw === null || raw === "" || raw === NO_GROUND) return undefined;
  const own = ownGrounds(world);
  const ground = raw === STORY_GROUND ? storyGround(world, storyId, why) : (groundOf(raw) ?? own.filter((g) => g.id === raw).map(asReady)[0]);
  if (!ground) throw new UserError(`There is no such map. There are ${[...GROUNDS, ...own].map((g) => g.name).join(", ")}.`);
  return ground;
}

/** What is picked for a fight on no map. */
export const NO_GROUND = "none";

/**
 * Where the world's next fight is offered to be: the ground its last one was on, or none when that one was told to go
 * without a map. One drawn from the story where nobody has ever said, and after a map that is no longer the world's.
 * A fight begun before the app asked says nothing of it, and is passed over.
 */
export function groundBefore(world: WorldDb): string {
  const row = world.db.things<{ data: string | null }>("Message", "n.kind = 'dice' AND n.undone_at IS NULL AND n.data CONTAINS '\"ground\":'", {}, "n.id DESC LIMIT 1")[0];
  const ground = parseJson<DiceRoll>(row?.data ?? "")?.board?.ground;
  if (ground === null) return NO_GROUND;
  const id = ground?.id ?? "";
  return groundOf(id) || ownGrounds(world).some((g) => g.id === id) ? id : STORY_GROUND;
}

/** The fight that is on is put on a map, on another, or on none: `{ ground }`. */
export function setGround(world: WorldDb, storyId: number, state: FightState, raw: unknown): void {
  if (isDungeonGround(boardNow(world, storyId)?.ground)) throw new UserError("The fight is in a dungeon, and stays on its map.", 409);
  const ground = groundAsked(world, storyId, raw);
  const now = boardNow(world, storyId);
  if (!ground && !now) throw new UserError("The fight is on no map.", 409);
  if (ground && ground.id !== STORY_GROUND && now?.ground.id === ground.id) throw new UserError(`The fight is on "${ground.name}" already.`, 409);
  // What somebody said of the light holds on another map as well. What was worked out is worked out again for it.
  const was = now?.ground.light;
  const on = ground ? layOut(world, storyId, ground, state.fighters, stanceNow(world, storyId).near, lightThere(world, storyId, ground, "", was?.said ? pickOf(was) : undefined)) : undefined;
  const areas = laidAgain(world, storyId, { ground: on?.ground ?? { name: "", rows: [] }, stands: on?.stands ?? [], blinks: new Map() });
  writeMove(world, storyId, { who: "", you: "", says: ground ? `The fight is on a map now: ${ground.name}.` : "The fight goes on without a map." }, { board: on ?? { ground: null }, ...areas });
  // Nobody has gone anywhere, so nobody makes a saving throw for where the squares have them.
  settleAreas(world, storyId, { quiet: true });
}

/** How light it is where they fight, by the player's own word: `{ light }`, one of LIGHTS. */
export function setLight(world: WorldDb, storyId: number, raw: unknown): void {
  const now = boardNow(world, storyId);
  const pick = pickedLight(raw);
  if (!pick) throw new UserError("Say how light it is: sunlight, bright light, dim light or darkness.");
  if (!now) throw new UserError("The fight is on no map, and the app keeps no light there.", 409);
  const was = now.ground.light;
  if (was && pickOf(was) === pick) return;
  writeMove(world, storyId, { who: "", you: "", says: lightChanges(pick) }, { board: { light: { ...lightingOf(pick), ...(was?.fires ? { fires: was.fires } : {}) } } });
}

/** One line of it, as every move told in a fight is written. Answers its number. */
export function writeMove(world: WorldDb, storyId: number, tell: FightTell, more: Pick<DiceRoll, "spends" | "gives" | "lifts" | "board" | "away">): number {
  const scene = world.currentScene(storyId);
  if (!scene) throw new UserError("That story has no scene to fight in.", 404);
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, ...more };
  const { id } = world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: roll });
  // Whoever burns and comes under water burns no longer (docs/rulebook.md R284).
  if (more.board?.stands || more.gives) settleDoused(world, storyId);
  return id;
}

// ---- what somebody can do with their feet

/** Whether somebody can take an action at all, as they stand. */
const actsNow = (world: WorldDb, storyId: number, personId: number): boolean => !keyed(countedConditions(world, storyId, personId)).some((k) => ATTACK_EFFECTS[k]?.noAction);

/** The water of the ground, for whoever it hurts to move in it (docs/rulebook.md R259): an area like any that hurts whoever travels in it. */
function watersOf(sheet: Sheet, personId: number, ground: Ground): AreaMet[] {
  if (traitOf(sheet, "wilts")?.does.water) {
    const runs = runningOf(ground);
    return runs.size > 0 ? [{ by: personId, source: WATER, squares: [...runs], rough: false, asks: false, slows: 0, shun: true }] : [];
  }
  const trait = traitOf(sheet, "douses");
  const squares = trait ? waterOf(ground) : [];
  if (!trait || squares.length === 0) return [];
  const { count, sides, kind } = trait.does.part;
  return [{ by: personId, source: WATER, squares, rough: false, asks: false, slows: 0, hurts: { count, sides, kind, per: trait.does.feet } }];
}

/** Whether somebody stands in water that runs, and does not fly over it. */
export function runsOver(world: WorldDb, storyId: number, personId: number): boolean {
  const board = boardNow(world, storyId);
  const at = board && standOf(board, personId);
  if (!board || !at || onWings(vitalsNow(world, storyId, personId))) return false;
  const runs = runningOf(board.ground);
  return runs.size > 0 && squaresOf(at, at.size).some((s) => runs.has(keyOf(s)));
}

/** Whether what they go by now is their wings: whoever can fly does, as long as it takes them as far as their feet (docs/rulebook.md R236). */
const onWings = (v: Vitals): boolean => v.fly !== undefined && v.fly.feet > 0 && v.speed === v.fly.feet && !v.sunk;

/**
 * How high somebody of the fight is and what they have to go up or come down with now, or nothing for whoever does not
 * fly. rules-glossary/rules-definitions/prone-condition: "Your only movement options are to crawl or to spend an amount
 * of movement equal to half your Speed (round down) to right yourself".
 */
export function wingsNow(world: WorldDb, storyId: number, personId: number): Wings | undefined {
  const fly = vitalsNow(world, storyId, personId).fly;
  if (!fly) return undefined;
  const stance = stanceNow(world, storyId);
  const turn = turnLeftNow(world, storyId, personId);
  const lasting = lastingNow(world, storyId);
  // Whoever they hold would be left behind, so nobody goes up or down with somebody in their grip by themselves.
  const may = turn?.mine && !turn.left.told && fly.feet > 0 && !liesProne(world, storyId, personId) && !clingsTo(lasting, personId) && holding(lasting, personId).length === 0 && actsNow(world, storyId, personId);
  return { height: heightOf(lasting, personId), feet: may ? feetLeft(turn.left, Math.max(0, fly.feet - slowedBy(stance, personId))) : 0 };
}

/**
 * What somebody of the fight can do with their feet now, or null when they are on no map. `any`: whoever's turn it
 * is, for the moves the app makes for somebody.
 */
export function walkOf(world: WorldDb, storyId: number, personId: number, board: Board | null = boardNow(world, storyId)): WalkView | null {
  const fight = fightNow(world, storyId);
  const me = fight?.fighters.find((f) => f.personId === personId);
  const at = board && standOf(board, personId);
  if (!fight || !me || !board || !at) return null;
  const standing = standingView(world, storyId);
  const stateOf = (id: number): string => standing.find((s) => s.personId === id)?.standing.state ?? "gone";
  const up = (id: number): boolean => standing.some((s) => s.personId === id && canAct(s.standing));
  const stance = stanceNow(world, storyId);
  const lasting = lastingNow(world, storyId);
  // Whoever has somebody's body walks that one about, as it can walk now (docs/rulebook.md R276).
  const body = bodyOf(lasting, personId)?.personId;
  const feetOf = body ?? personId;
  const has = possessorOf(lasting, personId);
  const mine = countedConditions(world, storyId, feetOf);
  const turn = turnLeftNow(world, storyId, personId);
  const vitals = vitalsNow(world, storyId, personId);
  const prone = stance.prone.has(feetOf) || keyed(mine).includes("prone");
  const high = heightOf(lasting, feetOf);
  // Whoever lies on the ground crawls on what they have on their feet, whatever they fly.
  const speed = Math.max(0, (prone && high === 0 && !vitals.sunk ? (vitals.afoot ?? vitals.speed) : vitals.speed) - slowedBy(stance, feetOf));
  const wings = !prone && onWings(vitals);
  const held = holding(lasting, personId);
  // "the Grappled target moves with it, costing it no extra movement": a Shambling Mound's (docs/rulebook.md R235).
  const light = new Set(lasting.filter((g) => g.what === "swept" && g.light && g.by === personId).map((g) => g.personId));
  // "The bugbear needn't spend extra movement to move a creature it is grappling."
  const sheet = sheetIn(world, storyId, personId);
  const drags = held.length > light.size && !traitOf(sheet, "hauls") && dragCost(sizedSheet(world, storyId, personId), held.filter((h) => !light.has(h.personId)).map((h) => sizedSheet(world, storyId, h.personId)), ownDrags(classStateOf(sheetIn(world, storyId, personId)))) === 2;
  // Whoever they drag goes along, and so does what clings to them, which slows nobody (docs/rulebook.md R222).
  const along = [...held.map((h) => h.personId), ...clingersOf(lasting, feetOf).map((g) => g.by), ...(body !== undefined ? [body] : [])];
  const clings = clingsTo(lasting, personId);
  const fears = lasting.filter((g) => g.what === "frightened" && g.personId === personId).flatMap((g) => standOf(board, g.by) ?? []);
  const stuck = mine.find((c) => SPEED_ZERO.has(bookCondition(c.name)?.key ?? ""));
  const into = swallowedIn(lasting, personId);
  const cannot = !up(personId)
    ? `${me.name} is down, and goes nowhere.`
    : has
      ? possessedWalk(me.name, has.as ?? "Somebody")
    : into && !board.blinks.has(personId)
      ? insideWalk(me.name, fight.fighters.find((f) => f.personId === into.by)?.name ?? "what swallowed them", into.slain ? (into.climbs ?? 0) : null)
    : stuck
      ? `${stuck.name.trim()}: ${me.name} cannot move.`
      : clings
        ? clingsWalk(me.name, clings)
      : !turn?.mine
        ? "It is not their turn yet."
        : turn.left.told
          ? `${me.name} follows a command this turn, and does nothing else.`
          : "";
  const left = turn?.left;
  const pace = (by: number): [number, number] => (left && !cannot ? [feetLeft(left, by), feetLeft({ ...left, dashes: left.dashes + 1 }, by)] : [0, 0]);
  // Whoever has a Swim Speed goes by it in deep water, and by what they have on their feet out of it (docs/rulebook.md R284).
  const dry = high > 0 || wings;
  const fins = dry ? 0 : Math.max(0, (vitals.swim ?? 0) - slowedBy(stance, feetOf));
  const gaits = fins > 0 && hasDeep(board.ground) ? { land: pace(Math.max(0, (vitals.afoot ?? vitals.speed) - slowedBy(stance, feetOf))), water: pace(fins) } : undefined;
  const [feet, dashed] = gaits ? [Math.max(gaits.land[0], gaits.water[0]), Math.max(gaits.land[1], gaits.water[1])] : pace(speed);
  // Running or slipping away for a Bonus Action is a Rogue's Cunning Action and a Monk's from level 2, and some stat
  // blocks' (src/shared/rulebook-quick.ts). A companion does it at a word of its holder's, under Features.
  const quick = quickOf(sheetIn(world, storyId, personId));
  const can = !!left && !cannot && !turn?.holder && actsNow(world, storyId, personId);
  const hurry: Cost[] = !left || !can ? [] : hurriesOf(left, quick.dash && quick.slips);
  // spells/spell-descriptions/expeditious-retreat: "until the spell ends, you can take that action again as a Bonus
  // Action." That action is the Dash action alone: slipping away stays what it was.
  const spare = can && left?.bonus === true && !hurry.includes("bonus");
  const sprint = spare && (quick.dash || lastingSprint(lasting, personId));
  const slinks = spare && quick.slips;
  /**
   * Whoever of two is high enough over the other passes above them: by as many feet as the lower one's space is high.
   * On wings that is done on the way, over anybody no larger than Medium who is on the ground: a square across and one
   * up are one step (docs/rulebook.md R236). With somebody in tow nobody does it.
   */
  const space = traitOf(sheet, "shares")?.does;
  const over = (o: Stand): boolean => {
    const theirs = heightOf(lasting, o.personId);
    const gap = Math.abs(high - theirs);
    if (gap > 0 && gap >= wideOf(high < theirs ? at.size : o.size) * SQUARE_FEET) return true;
    return wings && held.length === 0 && theirs <= high && wideOf(o.size) === 1;
  };
  // Whoever walks in the Ethereal Plane is in nobody's way here, and nobody here in theirs (docs/rulebook.md R256).
  const there = walksThere(lasting, personId);
  const others: Other[] = board.stands
    .filter((s) => s.personId !== personId && !along.includes(s.personId) && !["dead", "gone"].includes(stateOf(s.personId)) && walksThere(lasting, s.personId) === there)
    .map((s) => ({ ...s, ally: fight.fighters.find((f) => f.personId === s.personId)?.side === me.side, helpless: !up(s.personId) || !actsNow(world, storyId, s.personId) }))
    .map((o) => (over(o) ? { ...o, off: true as const } : o))
    .map((o) => (traitOf(sheetIn(world, storyId, o.personId), "shares")?.does.swarm ? { ...o, swarm: true as const } : o))
    // Where the app walks it, a Fire Elemental does not burn its own side.
    .map((o) => (o.ally && space?.sears && me.side !== "with" ? { ...o, shut: true as const } : o));
  const blink = turn?.mine && up(personId) ? board.blinks.get(personId) : undefined;
  return {
    personId,
    walker: { ...at, ...(prone ? { crawls: true } : {}), ...(high > 0 || wings || unboundOf(lasting, personId) ? { flies: true as const } : {}), ...(dry ? { dry: true as const } : {}), ...(fins > 0 ? { swims: true as const } : {}), ...(drags ? { drags: true } : {}), ...(fears.length > 0 ? { fears } : {}), ...(traitOf(sheet, "passes") ? { through: true as const } : {}), ...(space ? { shares: space.foes ? ("foes" as const) : ("all" as const) } : {}) },
    others,
    feet,
    dashed,
    hurry,
    ...(sprint ? { sprint: true as const } : {}),
    ...(slinks ? { slinks: true as const } : {}),
    strikers: strikersAt(world, storyId, fight, me, board, up, along, wings),
    // A Champion's step after a Critical Hit gives no opening, and a Weretiger's prowl none: the first feet they walk.
    ...(left && stepFeet(left, speed) > 0 ? { slip: stepFeet(left, speed) } : {}),
    ...(gaits && gaits.land[0] !== gaits.water[0] ? { gaits } : {}),
    bodies: board.stands.filter((s) => s.personId !== personId && s.personId !== body && !["dead", "gone"].includes(stateOf(s.personId))),
    cannot,
    areas: [...areasFor(world, storyId, feetOf, board), ...(wings ? [] : watersOf(body === undefined ? sheet : sheetIn(world, storyId, body), feetOf, board.ground))],
    ...(blink !== undefined ? { blink } : {}),
    ...((w) => (w ? { wings: w } : {}))(cannot ? undefined : wingsNow(world, storyId, personId)),
  };
}

/** The farthest somebody strikes by hand with what they can use now, in feet. 0 when with nothing. */
export function strikesFar(world: WorldDb, storyId: number, personId: number): number {
  const sheet = sheetIn(world, storyId, personId);
  const on = lastingNow(world, storyId);
  const name = world.getPerson(personId)?.name ?? "";
  return Math.max(0, ...attacksOf(sheet).filter((a) => a.reach !== "ranged" && !handsWhy(sheet, on, personId, a, "melee") && !droppedFor(on, personId, a) && !fellFor(on, personId, a) && wieldable(world, { id: personId, name }, sheet, a)).map((a) => reachFeet(a.span)));
}

/**
 * Whether somebody gives nobody an opening as they leave, by a Trait of theirs: on wings with Flyby, and a Deer or a Rat
 * on its feet. monsters-a-z/deer: "The deer doesn't provoke an Opportunity Attack when it moves out of an enemy's reach."
 */
export function slipsBy(world: WorldDb, storyId: number, personId: number, wings: boolean): boolean {
  const sheet = sheetIn(world, storyId, personId);
  return (wings && hasFeature(sheet.features, "flyby")) || traitOf(sheet, "agile") !== undefined;
}

/**
 * Who would strike at somebody who leaves their reach. playing-the-game/combat/opportunity-attacks: "You can make an
 * Opportunity Attack when a creature that you can see leaves your reach", with a Reaction, which an Incapacitated
 * creature has none of.
 */
function strikersAt(world: WorldDb, storyId: number, fight: FightState, me: Fighter, board: Board, up: (id: number) => boolean, dragged: readonly number[], wings: boolean): WalkView["strikers"] {
  const stance = stanceNow(world, storyId);
  const turn = turnLeftNow(world, storyId, me.personId);
  const unseen = stance.hidden.has(me.personId) || keyed(countedConditions(world, storyId, me.personId)).includes("invisible");
  // Something that flies by gives no opening: "The owl doesn't provoke an Opportunity Attack when it flies out of an
  // enemy's reach."
  if (slipsBy(world, storyId, me.personId, wings)) return [];
  // "The unicorn moves up to half its Speed without provoking Opportunity Attacks" (docs/rulebook.md R252).
  if (turn?.left.legend?.quiet) return [];
  if (walksThere(lastingNow(world, storyId), me.personId)) return [];
  // Nobody strikes at a friend's body for being walked away from them (docs/rulebook.md R276).
  if (bodyOf(lastingNow(world, storyId), me.personId)) return [];
  if (unseen || stance.slips.has(me.personId) || selfIn(world, storyId, me.personId).companion?.flyby) return [];
  const lasting = lastingNow(world, storyId);
  const familiars = familiarLinks(world);
  return fight.fighters.flatMap((f) => {
    const at = standOf(board, f.personId);
    if (f.side === me.side || !at || dragged.includes(f.personId) || !up(f.personId) || familiars.has(f.personId) || stance.numb.has(f.personId)) return [];
    const its = turnLeftNow(world, storyId, f.personId)?.left;
    if (!(its?.reaction || (its?.extra ?? 0) > 0) || !actsNow(world, storyId, f.personId)) return [];
    const keys = keyed(countedConditions(world, storyId, f.personId));
    if (keys.includes("blinded") || lasting.some((g) => g.what === "addled" && g.personId === f.personId)) return [];
    // Nor does whoever cannot see them through the fog one of them stands in (docs/rulebook.md R116).
    if (unseenNow(world, storyId, f.personId, me.personId, { close: true, lasting }) !== undefined) return [];
    const reach = strikesFar(world, storyId, f.personId);
    return reach > 0 && gapOf(lasting, f.personId, me.personId) <= reach ? [{ ...at, reach }] : [];
  });
}

/** Who strikes at somebody as a Reaction of theirs takes them to another square: everyone whose reach they are in and who has them out of it there. */
export function leftAt(world: WorldDb, storyId: number, personId: number, to: Square): number[] {
  const v = walkOf(world, storyId, personId);
  return v ? v.strikers.filter((s) => feetApart(s, v.walker) <= s.reach && feetApart(s, { ...v.walker, ...to }) > s.reach).map((s) => s.personId) : [];
}

/** What the screen draws of it: the ground, everyone's place, and what whoever acts now can do with their feet. */
export function mapView(world: WorldDb, storyId: number): MapView | null {
  const board = boardNow(world, storyId);
  const fight = fightNow(world, storyId);
  if (!board || !fight) return null;
  const now = fight.fighters.filter((f) => f.personId === fight.turn || f.of === fight.turn);
  const lasting = lastingNow(world, storyId);
  const light = lightView(world, storyId, new Map(fight.fighters.map((f) => [f.personId, f.name])), (id) => sightOf(world, storyId, id));
  const lit = light ? { light } : {};
  const fallen = lasting.flatMap((g) => (g.what === "dropped" && g.lies ? [{ ...g.lies, who: g.who, name: g.word ?? "" }] : []));
  const heights = Object.fromEntries(board.stands.flatMap((s) => (heightOf(lasting, s.personId) > 0 ? [[s.personId, heightOf(lasting, s.personId)]] : [])));
  return { ground: board.ground, stands: board.stands, ...(fallen.length > 0 ? { fallen } : {}), ...(board.inside?.length ? { inside: board.inside } : {}), walks: now.flatMap((f) => (f.side === "with" ? (walkOf(world, storyId, f.personId, board) ?? []) : [])), zones: zoneViews(world, storyId, board), ...lit, ...(Object.keys(heights).length > 0 ? { heights } : {}) };
}

// ---- the walk

/** Where whoever is dragged ends up, and what clings to whoever walks: on the square behind, or the nearest free one. */
function draggedTo(ground: Ground, me: Stand, path: readonly Square[], held: readonly Stand[], others: readonly Stand[]): Stand[] {
  const out: Stand[] = [];
  const end = { ...me, ...path.at(-1)! };
  const behind = path.length > 1 ? path.at(-2)! : { x: me.x, y: me.y };
  for (const h of held) {
    const at = freeNear(ground, behind, h.size, [end, ...others.filter((o) => !held.some((x) => x.personId === o.personId)), ...out], (s) => squaresApart({ ...s, size: h.size }, end) === 1);
    out.push(at ? { ...h, x: at.x, y: at.y } : h);
  }
  return out;
}

export interface WalkHow {
  /** The Dash action, where their feet alone do not get them there. */
  dash?: boolean;
  /** The Disengage action first. */
  slips?: boolean;
  /** One jump, paid for already (rushes.ts). */
  leaps?: true;
  /** It takes them into other people's spaces, for an action of this name (engulf.ts). */
  over?: string;
  /** Its feet are that action's, and none of their turn's. */
  paid?: true;
  /** It does not stop on them, and runs on. */
  runs?: true;
}

/** After how many steps of a way somebody comes into an area: whoever walks, or whoever an area around them comes over. */
function meetsAt(world: WorldDb, storyId: number, board: Board, fight: FightState, me: Stand, path: readonly Square[]): number[] {
  const zones = zonesNow(world, storyId, board).filter((z) => z.given.out !== undefined);
  if (zones.length === 0) return [];
  const all = (at: Square): Zone[] => zonesOf(zones.map((z) => z.given), { ...board, stands: [...board.stands.filter((s) => s.personId !== me.personId), { ...me, ...at }] });
  const caught = (at: Square): Set<string> => new Set(all(at).flatMap((z) => fight.fighters.flatMap((f) => {
    const s = f.personId === me.personId ? { ...me, ...at } : standOf(board, f.personId);
    return s && isIn(z.squares, s) && !spared(world, storyId, z.given, f.personId) ? [`${f.personId}/${z.given.by}/${z.given.source}`] : [];
  })));
  const out: number[] = [];
  let was = caught(me);
  path.forEach((to, i) => {
    const is = caught(to);
    if ([...is].some((k) => !was.has(k))) out.push(i + 1);
    was = is;
  });
  return out;
}

/** Takes somebody who flies as high as a way asks. False when what answers it on the way brings them down, or keeps them from it. */
function risesTo(world: WorldDb, storyId: number, personId: number, to: number): boolean {
  toHeight(world, storyId, { personId, feet: to }, { writing: false });
  return heightOf(lastingNow(world, storyId), personId) === to && standingView(world, storyId).some((s) => s.personId === personId && canAct(s.standing));
}

/**
 * Walks somebody along a way. True when they got there. A UserError when their turn does not hold it. Whoever goes up
 * for it does so before the first step, and whoever comes down does after the last (docs/rulebook.md R236).
 */
export function walkWay(world: WorldDb, storyId: number, personId: number, way: Way, how: WalkHow = {}): boolean {
  const { rise, ...flat } = way;
  if (!rise) return goesWay(world, storyId, personId, flat, how);
  const up = rise.to > heightOf(lastingNow(world, storyId), personId);
  if (up && !risesTo(world, storyId, personId, rise.to)) return false;
  if (!goesWay(world, storyId, personId, flat, how)) return false;
  return up || risesTo(world, storyId, personId, rise.to);
}

/** The same for a way that is paid for already: one a Command, a song or a compulsion has somebody take (command.ts). */
export const walksOn = (world: WorldDb, storyId: number, personId: number, way: Way): boolean => goesWay(world, storyId, personId, way, { paid: true });

function goesWay(world: WorldDb, storyId: number, personId: number, way: Way, how: WalkHow): boolean {
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, personId, board);
  const fight = fightNow(world, storyId);
  const me = fight?.fighters.find((f) => f.personId === personId);
  if (!board || !v || !fight || !me) throw new UserError("They are on no map.", 409);
  if (way.path.length === 0) return true;
  // Whoever was ready for what was done last does it before anybody takes a step (ready.ts; docs/rulebook.md R215).
  const ready = readiedNow(world, storyId).size > 0;
  if (ready) {
    settleReady(world, storyId);
    if (!standingView(world, storyId).some((s) => s.personId === personId && canAct(s.standing))) return false;
  }
  const runs = !how.paid && way.feet > v.feet;
  const costs = hurryCosts(v.hurry, { dash: runs, slips: how.slips === true }, v.sprint === true, v.slinks === true);
  if (!costs) throw new UserError(`${me.name} has nothing left this turn to ${how.slips ? "take the Disengage action" : "take the Dash action"} with.`, 409);
  /** What each step of it costs. Whoever is stopped on the way has spent the feet as far as they got. */
  let each = how.paid ? way.path.map(() => 0) : (how.leaps ? null : costOf(walkedGround(board.ground, v.areas), v.walker, v.others, way.path)) ?? way.path.map(() => way.feet / way.path.length);
  const grips = holding(lastingNow(world, storyId), personId).map((h) => h.personId);
  /** Who it is that the squares are walked with: whoever's body they have, or they themselves. */
  const feetOf = bodyOf(lastingNow(world, storyId), personId)?.personId ?? personId;
  const held = [...new Set([...grips, ...clingersOf(lastingNow(world, storyId), feetOf).map((g) => g.by)])].flatMap((id) => board.stands.find((s) => s.personId === id) ?? []);
  const nameOf = (id: number): string => fight.fighters.find((f) => f.personId === id)?.name ?? "";
  // Whoever they have gone up out of the reach of by now strikes at them no more.
  const past = how.slips ? [] : way.past.filter((p) => v.strikers.some((s) => s.personId === p.personId));
  const onto = meetsAt(world, storyId, board, fight, { ...standOf(board, personId)!, personId: feetOf }, way.path);
  // spells/spell-descriptions/spike-growth: "When a creature moves into or within the area, it takes 2d4 Piercing damage
  // for every 5 feet it travels." A square is 5 feet: every step onto a square of such an area is dealt as it is taken
  // (docs/rulebook.md R136), so whoever it brings down lies on that square.
  const stings = hurtsOf(v, way.path);

  let first: number | undefined;
  let from: Stand = { ...standOf(board, personId)!, personId: feetOf };
  let done = 0;
  /** One stretch of it, as a line that pays for it. False when what they came into on it stops them there. */
  const goes = (to: number, last: boolean): boolean => {
    const path = way.path.slice(done, to);
    const feet = each.slice(done, to).reduce((a, b) => a + b, 0);
    const now = boardNow(world, storyId)!;
    const end: Stand = path.length > 0 ? { ...from, ...path.at(-1)! } : from;
    const pulled = path.length > 0 ? draggedTo(now.ground, from, path, held, now.stands.filter((s) => s.personId !== feetOf)) : [];
    const stands = path.length > 0 ? [end, ...pulled] : [];
    const after: Board = { ...now, stands: [...now.stands.filter((s) => !stands.some((x) => x.personId === s.personId)), ...stands] };
    if (feetOf !== personId && after.inside) after.inside = after.inside.map((s) => (s.personId === personId ? { ...s, x: end.x, y: end.y } : s));
    const beside = (b: Board): number[] => [...(besideOf(b, fight.fighters).get(personId) ?? [])];
    const [was, is] = [beside(now), beside(after)];
    // Whoever it has inside goes with it, and is nobody it comes to stand beside.
    // Somebody the height of a square above or below them is nobody they stand beside either.
    const high = lastingNow(world, storyId);
    const meets = is.filter((x) => x !== feetOf && insideOf(after, x) !== personId && gapOf(high, x, personId) <= SQUARE_FEET).map(nameOf);
    // The squares take them into a spell's area, or out of one: the line of the walk has it on them.
    const cross = path.length > 0 ? crossings(world, storyId, after).find((c) => c.personId === feetOf) : undefined;
    const ends = [...(cross ? cross.out.map((g) => outOfArea(g.source)) : []), ...(cross ? cross.into.map((z) => intoArea(z.given.source)) : [])];
    const says =
      path.length > 0 && how.leaps
        ? `${me.name} leaps ${feetApart(from, end)} feet${how.over ? ", and comes down on whoever is there" : ""}${ends.length > 0 ? `, ${ends.join(" and ")}` : ""}${meets.length > 0 ? `${how.over ? "" : `, and lands beside ${listed(meets)}`}` : ""}.`
        : path.length > 0 && how.over
        ? `${me.name} ${how.runs ? `charges ${path.length * SQUARE_FEET} feet` : `comes ${feetApart(from, end)} feet closer`}${ends.length > 0 ? `, ${ends.join(" and ")}` : ""}, and over whoever is in the way.`
        : path.length > 0
        ? walkWords(feetOf === personId ? me.name : bodyWalks(nameOf(feetOf), me.name), path.length * 5, last ? meets : [], { dash: runs, crawls: v.walker.crawls === true, flies: v.wings !== undefined && v.walker.flies === true, swims: sunkAt(now.ground, { ...v.walker, x: from.x, y: from.y }), drags: grips.map(nameOf), feet, ends })
        : `${me.name} makes to leave ${past.map((p) => nameOf(p.personId)).join(" and ")}.`;
    // A Champion's step after a Critical Hit is walked first, and is none of the turn's own feet.
    const speed = Math.max(0, vitalsNow(world, storyId, personId).speed - slowedBy(stanceNow(world, storyId), personId));
    // A way that is part of a Reaction is walked in somebody else's turn, and takes nothing of their own (ink.ts).
    const spends: Spends | undefined = how.paid && !turnLeftNow(world, storyId, personId)?.mine ? undefined : charge(world, storyId, { id: personId, name: me.name }, ({ left, mine }) => (mine ? { costs: first === undefined ? costs : [], feet: Math.max(0, feet - stepFeet(left, speed)), ...(runs && first === undefined ? { dash: true as const } : {}) } : { problem: "It is not their turn yet." })).spends;
    const id = writeMove(
      world,
      storyId,
      { who: "", you: "", says, moved: { personId, left: was.filter((x) => !is.includes(x)), near: is.filter((x) => !was.includes(x)), path: [...path], ...(how.over ? { over: how.over } : {}) }, ...(how.slips && first === undefined ? { slips: { personId, who: me.name } } : {}) },
      { ...(spends ? { spends } : {}), ...(stands.length > 0 ? { board: { stands } } : {}), ...(cross ? crossed(world, storyId, cross) : {}) },
    );
    first ??= id;
    from = end;
    done = to;
    let stopped = cross ? savesIn(world, storyId, cross) : false;
    // The square they came onto, where travelling hurts. A saving throw the same square asks on the way in comes first.
    stings.forEach((h, n) => {
      if (h.step !== to - 1 || path.length === 0) return;
      if (h.source === WATER) {
        if (!douses(world, storyId, { id: feetOf, name: nameOf(feetOf) })) stopped = true;
        return;
      }
      const mine = standsIn(lastingNow(world, storyId), feetOf).find((g) => g.by === h.by && g.source === h.source);
      if (mine && !squareHurt(world, storyId, mine, n + 1, stings.length)) stopped = true;
    });
    for (const x of path.length > 0 ? touched : []) if (x.step === to - 1) sears(world, storyId, { id: personId, name: me.name }, burns!, x.personId);
    // What it dealt may have ended the spell of whoever walks, and with it the area: the rest of the way is over the
    // ground as it is then.
    const still = stings.length > 0 && path.length > 0 ? walkOf(world, storyId, personId) : null;
    if (still && still.areas.length !== v.areas.length) {
      const rest = costOf(walkedGround((boardNow(world, storyId) ?? board).ground, still.areas), still.walker, still.others, way.path.slice(to));
      if (rest) each = [...each.slice(0, to), ...rest];
    }
    // Whoever they drag, and whoever an area around them comes over.
    if (path.length > 0) settleAreas(world, storyId);
    return !stopped;
  };
  /** Whether they can go on from where they are. */
  const able = (): boolean => {
    const now = standOf(boardNow(world, storyId) ?? board, personId);
    return !!now && sameSquare(now, from) && vitalsNow(world, storyId, personId).speed > 0 && standingView(world, storyId).some((s) => s.personId === personId && canAct(s.standing));
  };
  let there = true;
  // "The attack occurs right before it leaves your reach": they are on the square before as the blow falls. An area is
  // met on the first of its squares.
  // Whoever waits for them to come within reach does it on the square where they do.
  const waits = ready ? metOn(world, storyId, board, { id: personId, name: me.name }, way.path) : [];
  // "The first time it enters a creature's space on a turn, that creature takes 5 (1d10) Fire damage."
  const burns = traitOf(sheetIn(world, storyId, personId), "shares");
  const seared = burns?.does.sears ? searedNow(world, storyId, personId, burns.name) : [];
  const touched = !burns?.does.sears || how.leaps ? [] : way.path.flatMap((to, step) => v.others.filter((o) => !o.off && !seared.includes(o.personId) && overlap({ ...v.walker, ...to }, o) && !overlap({ ...v.walker, ...(way.path[step - 1] ?? {}) }, o)).map((o) => ({ step, personId: o.personId })))
    .filter((x, n, all) => all.findIndex((y) => y.personId === x.personId) === n);
  const breaks = [...new Set([...past.map((p) => p.step), ...waits.map((x) => x.step), ...onto, ...stings.map((h) => h.step + 1), ...touched.map((x) => x.step + 1), way.path.length])].sort((a, b) => a - b);
  for (const at of breaks) {
    const opens = past.filter((p) => p.step === at);
    if ((at > done || first === undefined) && (at > done || opens.length > 0)) there = goes(at, at === way.path.length) && (at === way.path.length || able());
    // What they came into says what stopped them, and stays the last word of it: the roll may still be mended.
    if (!there) break;
    for (const p of opens) {
      const down = opening(world, storyId, p.personId, personId, me.name);
      // An Opportunity Attack is an attack too, for whoever waited for one.
      if (ready) settleReady(world, storyId);
      // Brought down, held or driven off their way, they get no farther.
      if (down || !able()) there = false;
      if (!there) break;
    }
    for (const x of waits) if (there && x.step === at && (meets(world, storyId, x.ready, { id: personId, name: me.name }) || !able())) there = false;
    // Brought down where they were going, they have got there, and do nothing more.
    if (!there && at === way.path.length) break;
    if (!there) {
      writeMove(world, storyId, { who: "", you: "", says: `${me.name} gets no farther.`, moved: { personId, left: [], near: [], path: [] } }, {});
      break;
    }
  }
  // Whoever goes after somebody that has walked away from it is there at once (vanish.ts; docs/rulebook.md R253).
  pursues(world, storyId, personId);
  shrieksAt(world, storyId, personId);
  markTell(world, storyId, first!, world.listMessages(storyId).filter((m) => m.id >= first!).length);
  return there;
}

/**
 * Somebody walks out of an area to the nearest square that is not in it (area.ts): into no other where there is a
 * choice, and past nobody who would strike for whoever the app plays. The last line of it, or null when they cannot.
 */
export function stepsOut(world: WorldDb, storyId: number, personId: number, g: Given, dash: boolean): DiceRoll | null {
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, personId, board);
  const zone = board && zonesNow(world, storyId, board).find((z) => z.given.by === g.by && z.given.source === g.source);
  if (!board || !v || !zone || v.cannot) return null;
  const mine = fightNow(world, storyId)?.fighters.find((f) => f.personId === personId)?.side === "with";
  const free = (at: Stand): number | null => (isIn(zone.squares, at) ? null : 0);
  const way = bestSpot(waysOf(board.ground, v, v.feet), v, free, mine) ?? (dash && canRun(v, false) ? bestSpot(waysOf(board.ground, v, v.dashed), v, free, mine) : null);
  // The app's own fighter stays where the way out could bring them down (docs/rulebook.md R119, R136).
  if (!way || (!mine && fellsOn(world, storyId, personId, v, way))) return null;
  walkWay(world, storyId, personId, way, { dash });
  return linesNow(world, storyId).at(-1) as DiceRoll;
}

/** Whether a walk of theirs can go to the end of a way with what their turn holds, and how: with their feet, or with a Dash. */
const feetFor = (v: WalkView, how: WalkHow): number => (how.dash && canRun(v, how.slips === true) ? v.dashed : v.feet);

/**
 * The player walks somebody of theirs to a square: `{ personId, to, dash?, slips?, blink? }`. The way is the one the
 * screen showed: around whoever would strike where the feet allow it, and otherwise the shortest.
 */
export function walkTo(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): void {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const person = world.getPerson(whole(r.personId));
  const at = (r.to && typeof r.to === "object" ? r.to : {}) as Record<string, unknown>;
  const to = { x: whole(at.x), y: whole(at.y) };
  if (!person) throw new UserError("Say who walks.", 404);
  if (Number.isNaN(to.x) || Number.isNaN(to.y)) throw new UserError("Say which square they walk to.");
  if (!sceneIds(world, storyId).includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  const fight = fightNow(world, storyId);
  const me = fight?.fighters.find((f) => f.personId === person.id);
  if (!fight || !me) throw new UserError(`${person.name} is not in a fight.`, 409);
  if (me.side !== "with") throw new UserError(`${person.name} is not on the player's side: the app plays their turn.`, 409);
  // What bursts as it dies does so before anybody walks away from it (traits.ts; docs/rulebook.md R239).
  settleBursts(world, storyId);
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, person.id, board);
  if (!board || !v) throw new UserError("This fight is on no map.", 409);
  if (r.blink === true) {
    blinkTo(world, storyId, person, board, v, to);
    return;
  }
  if (v.cannot) throw new UserError(v.cannot, 409);
  const how: WalkHow = { ...(r.dash === true ? { dash: true } : {}), ...(r.slips === true ? { slips: true } : {}) };
  if (sameSquare(to, v.walker)) throw new UserError(`${person.name} stands there already.`, 409);
  const walks = how.slips ? { ...v, strikers: [] } : v;
  const way = wayTo(waysOf(board.ground, walks, feetFor(v, how)), walks, to);
  if (!way) throw new UserError(`${person.name} cannot get there this turn: ${feetFor(v, how)} feet are left, and nobody stops on somebody else's square.`, 409);
  world.db.transaction(() => walkWay(world, storyId, person.id, way, how));
}

/** Whoever the app plays says where they come down after a jump. */
export function landAt(world: WorldDb, storyId: number, person: { id: number; name: string }, to: Square): void {
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, person.id, board);
  if (board && v) blinkTo(world, storyId, person, board, v, to);
}

/**
 * The square that is best to come down on after a jump of so many feet, of those they can see and that are free, or null
 * where none is any good. `worth`: what there is in being there, and null where there is nothing.
 */
export function jumpSpot(board: Board, v: WalkView, feet: number, worth: (at: Stand) => number | null, how: Pick<Blink, "trees" | "unseen"> = {}): { at: Stand; worth: number } | null {
  const far = Math.floor(feet / SQUARE_FEET);
  let best: { at: Stand; worth: number } | null = null;
  for (let y = v.walker.y - far; y <= v.walker.y + far; y++) {
    for (let x = v.walker.x - far; x <= v.walker.x + far; x++) {
      const at: Stand = { personId: v.personId, size: v.walker.size, x, y };
      if (sameSquare(at, v.walker) || !freeNear(board.ground, at, at.size, v.others, (s) => sameSquare(s, at)) || (!how.unseen && coverOf(board.ground, v.walker, at) === "total") || !comesOut(board.ground, v.walker, at, how)) continue;
      const is = worth(at);
      if (is !== null && (!best || is > best.worth)) best = { at, worth: is };
    }
  }
  return best;
}

/** Where a jump in a blink ended: "you teleport up to 30 feet to an unoccupied space you can see". It costs nothing more than the spell did. */
function blinkTo(world: WorldDb, storyId: number, person: { id: number; name: string }, board: Board, v: WalkView, to: Square): void {
  if (v.blink === undefined) throw new UserError(`${person.name} has not vanished from anywhere this turn.`, 409);
  const end: Stand = { personId: person.id, size: v.walker.size, ...to };
  const free = freeNear(board.ground, to, end.size, v.others, (s) => sameSquare(s, to));
  if (!free) throw new UserError("That square is taken.", 409);
  if (feetApart(v.walker, end) > v.blink.feet) throw new UserError(`That is ${feetApart(v.walker, end)} feet away, and it reaches ${v.blink.feet}.`, 409);
  if (!comesOut(board.ground, v.walker, end, v.blink)) throw new UserError(`${person.name} comes out within ${TREE_FEET} feet of another tree, no more than ${v.blink.trees} feet from the one they stepped into.`, 409);
  if (!v.blink.unseen && coverOf(board.ground, v.walker, end) === "total") throw new UserError(`${person.name} cannot see that square from there.`, 409);
  // spells/spell-descriptions/dimension-door: "it teleports to a space within 5 feet of your destination space."
  const other = v.blink.brings === undefined ? undefined : standOf(board, v.blink.brings);
  const others = [...board.stands.filter((s) => s.personId !== person.id && s.personId !== other?.personId), end];
  const beside = other && freeNear(board.ground, to, other.size, others, (s) => squaresApart({ ...s, size: other.size }, end) <= 1);
  if (other && !beside) throw new UserError(`There is no room beside that square for ${world.getPerson(other.personId)?.name ?? "whoever comes along"}.`, 409);
  if (v.blink.leaps) {
    if (v.cannot) throw new UserError(v.cannot, 409);
    world.db.transaction(() => walkWay(world, storyId, person.id, leapTo(v, to), { leaps: true }));
    return;
  }
  const stands = [end, ...(other && beside ? [{ personId: other.personId, size: other.size, x: beside.x, y: beside.y }] : [])];
  writeMove(world, storyId, { who: "", you: "", says: `${person.name} stands ${feetApart(v.walker, end)} feet from where they were${other ? `, with ${world.getPerson(other.personId)?.name ?? ""} beside them` : ""}.`, moved: { personId: person.id, left: [], near: [], path: [] } }, { board: { stands } });
  settleAreas(world, storyId);
}

/**
 * Whether somebody stands where they can hide, on a map: "behind Three-Quarters Cover or Total Cover" from everyone
 * who fights them (rules-glossary/rules-definitions/hide-action). Undefined when the fight is on none.
 */
export function coveredNow(world: WorldDb, storyId: number, personId: number): boolean | undefined {
  const board = boardNow(world, storyId);
  const me = board && standOf(board, personId);
  const fight = fightNow(world, storyId);
  if (!board || !me || !fight) return undefined;
  const side = fight.fighters.find((f) => f.personId === personId)?.side;
  const standing = standingView(world, storyId);
  const foes = fight.fighters.filter((f) => f.side !== side && standing.some((s) => s.personId === f.personId && canAct(s.standing))).flatMap((f) => standOf(board, f.personId) ?? []);
  return foes.every((f) => ["three-quarters", "total"].includes(coverOf(board.ground, f, me)));
}

// ---- where to strike from

/** What somebody wants to do from a place: strike with an attack, or cast a spell that reaches so many feet. */
export type Wants = { attack: Attack } | { spell: { range: string; ranged: boolean; area: number; /** Only from the same space (docs/rulebook.md R243). */ space?: true } };

/** Somebody beside them spoils a shot, and long range does: worth this many feet of going elsewhere. */
const SPOILT = 40;
const COVERED = 10;

/**
 * The nearest place from which somebody could do that to another now, by a way that gives nobody an opening. The way
 * is empty where they stand well already. Null when there is none, and when the fight is on no map `undefined`.
 */
export function spotFor(world: WorldDb, storyId: number, personId: number, targetId: number, wants: Wants, view?: WalkView | null): Way | null | undefined {
  const board = boardNow(world, storyId);
  if (!board) return undefined;
  const v = view ?? walkOf(world, storyId, personId, board);
  const target = standOf(board, targetId);
  if (!v || !target) return null;
  const fight = fightNow(world, storyId)!;
  const side = fight.fighters.find((f) => f.personId === personId)?.side;
  const foes = v.others.filter((o) => !o.helpless && fight.fighters.some((f) => f.personId === o.personId && f.side !== side));
  const names = { target: fight.fighters.find((f) => f.personId === targetId)?.name ?? "" };
  const ranged = "attack" in wants ? wants.attack.reach === "ranged" : wants.spell.ranged;
  const most = "spell" in wants ? spellFeet(wants.spell.range) : null;
  const on = lastingNow(world, storyId);
  // Whoever flies goes up after somebody in the air, or comes down to them, as far as it takes (docs/rulebook.md R236).
  const arm = "attack" in wants ? (ranged ? null : reachFeet(wants.attack.span)) : most;
  const rise = v.wings && arm !== null && personId !== targetId ? riseTo(v.wings, heightOf(on, targetId), arm) : undefined;
  if (rise === null) return null;
  const gap = rise ? Math.abs(rise.to - heightOf(on, targetId)) : gapOf(on, personId, targetId);
  const good = (at: Stand): number | null => {
    if (personId === targetId) return 0;
    if ("spell" in wants && wants.spell.space && !overlap(at, target)) return null;
    const aim = aimAt(board.ground, { ...at, ...(v.walker.dry ? { dry: true as const } : {}), ...(v.walker.swims ? { swims: true as const } : {}) }, target, "attack" in wants ? wants.attack : { span: "" }, ranged || "spell" in wants ? "ranged" : "melee", v.bodies, names, gap);
    if (aim.problem || (most !== null && aim.feet > most + ("spell" in wants ? wants.spell.area : 0))) return null;
    // A spell that goes out from its caster reaches as far as its area does.
    if ("spell" in wants && most === null && wants.spell.area > 0 && aim.feet > wants.spell.area) return null;
    const spoilt = aim.drags !== undefined || (ranged && (aim.longRange || foes.some((f) => squaresApart(at, f) <= 1)));
    return (spoilt ? SPOILT : 0) + (aim.cover === "none" ? 0 : COVERED);
  };
  const flat = bestSpot(waysOf(board.ground, v, v.feet - (rise?.feet ?? 0)), v, good, false);
  const way = flat && rise ? { ...flat, rise } : flat;
  // A way that could bring them down is not taken by the app's own fighter (docs/rulebook.md R119, R136): the player's
  // side is not held back.
  return way && side !== "with" && fellsOn(world, storyId, personId, v, way) ? null : way;
}

/** Whether the areas a way goes through could bring whoever walks it down: their damage at its most leaves them no Hit Points. */
function fellsOn(world: WorldDb, storyId: number, personId: number, v: WalkView, way: Way): boolean {
  if (way.hurts.length === 0) return false;
  const s = standingIn(world, storyId, personId).standing;
  return worstOn(v, way.hurts) >= s.hp + s.temp;
}

/** How high somebody who flies goes now to get at another with such a reach. Null when that is beyond their feet, or they do not fly, and nothing when they need not. */
export function risesFor(world: WorldDb, storyId: number, personId: number, targetId: number, reach: number): { to: number; feet: number } | null | undefined {
  const wings = wingsNow(world, storyId, personId);
  const on = lastingNow(world, storyId);
  if (!wings) return gapOf(on, personId, targetId) <= reach ? undefined : null;
  return riseTo(wings, heightOf(on, targetId), reach);
}

/** Walks somebody to where they can do that to another, where a map is on and they are not there already. False when they cannot get there. */
export function stepUp(world: WorldDb, storyId: number, personId: number, targetId: number, wants: Wants): boolean {
  const way = spotFor(world, storyId, personId, targetId, wants);
  if (way === undefined) {
    // On no map there is only how high each of the two is.
    const rise = "attack" in wants && wants.attack.reach !== "ranged" ? risesFor(world, storyId, personId, targetId, reachFeet(wants.attack.span)) : undefined;
    try {
      return !rise || risesTo(world, storyId, personId, rise.to);
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      return false;
    }
  }
  if (way === null) return false;
  try {
    return walkWay(world, storyId, personId, way);
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    return false;
  }
}

/** Somebody the app plays goes as near to another as their feet and the Dash action take them, giving nobody an opening. False when they stay where they are. */
export function runsNearer(world: WorldDb, storyId: number, personId: number, targetId: number, how: WalkHow = { dash: true }): Way | null {
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, personId, board);
  const target = board && standOf(board, targetId);
  if (!board || !v || !target) return null;
  return nearerWay(board, v, target, feetFor(v, how), false);
}

/** The way that goes farthest north, east, south or west (1 to 4), by the fewest feet. Null where no step goes that way at all. */
export function windWay(board: Board, v: WalkView, wind: number, feet: number): Way | null {
  const ways = waysOf(board.ground, v, feet);
  const at = standOf(board, v.walker.personId);
  const [dx, dy] = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[wind - 1] ?? [0, -1];
  let best: Step | undefined;
  const far = (s: Square): number => (at ? (s.x - at.x) * dx + (s.y - at.y) * dy : 0);
  for (const s of ways.any.values()) if (!s.taken && !s.inside && far(s) > 0 && (!best || far(s) > far(best) || (far(s) === far(best) && s.feet < best.feet))) best = s;
  return best ? wayTo(ways, v, best) : null;
}

/** The way that ends nearest to another, or farthest from them (`from`). Null where no step does any good. */
export function nearerWay(board: Board, v: WalkView, target: Stand, feet: number, risky: boolean, from = false): Way | null {
  const ways = waysOf(board.ground, v, feet);
  // How far it still is to them from each square, as somebody walks it and not as a bird flies.
  const far = reachOf(board.ground, { ...target, size: v.walker.size }, [], Number.POSITIVE_INFINITY);
  const worth = (s: Square): number => far.get(keyOf(s))?.feet ?? Number.POSITIVE_INFINITY;
  let best: Step | undefined;
  const better = (a: Step, b: Step): boolean => {
    const d = from ? worth(b) - worth(a) : worth(a) - worth(b);
    return d < 0 || (d === 0 && a.feet < b.feet);
  };
  for (const s of (risky ? ways.any : ways.clean).values()) if (!s.taken && !s.inside && (!from || worth(s) < Number.POSITIVE_INFINITY) && (!best || better(s, best))) best = s;
  if (!best || best.from === null) return null;
  return wayTo(ways, v, best);
}
