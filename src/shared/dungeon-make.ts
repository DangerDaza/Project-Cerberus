// A dungeon the app makes as a story comes to one (docs/decisions.md Du15).
//
// The narrator says what place it is in one line, and a number decides the rest: which rooms there are, how they hang
// together, where the key to the locked door lies, who waits where, and which traps are set. The same line and number
// always give the same plan, so only those are kept. Every plan is walked through in the head before it is used, from
// the way in to the last chest, and one that cannot be finished is thrown away for the next.
//
// The words here are plain ones that fit any such place. An AI writes better ones from the story (server/dungeon/dress.ts),
// and they are laid over the plan. Nothing that decides how it is played is ever the AI's.

import { beastWide, faultsOf, groundNow, squaresOfBeast, TRAP_RULES, type Beast, type Box, type Dungeon, type DungeonDoor, type DungeonFoes, type DungeonRoom, type DungeonStone, type DungeonThing, type DungeonTrap, type FoePlan, type ThingLook } from "./dungeon.ts";
import { keyOf, reachOf, solidAt, type Square } from "./rulebook-map.ts";

export const HOLDERS = ["dead", "goblins", "outlaws", "beasts"] as const;
/** Who has the place now. */
export type Holder = (typeof HOLDERS)[number];
export const SIZES = ["small", "middling", "large"] as const;
export type DungeonSize = (typeof SIZES)[number];

/** What the narrator says of a place. */
export interface PlaceCall {
  name: string;
  stone: DungeonStone;
  who: Holder;
  size: DungeonSize;
  /** Why anyone would go in, in a sentence. */
  why: string;
}

/** What was written for a plan, by the ids of its parts. Whatever is missing keeps the plan's own words. */
export interface DungeonWords {
  /** What lies in the last chest beside the coins, and what the key is called. */
  prize?: string;
  key?: string;
  rooms: Record<string, { name: string; found: string }>;
  things: Record<string, { name: string; tells: string }>;
  foes: Record<string, { comes: string }>;
}
export const noWords = (): DungeonWords => ({ rooms: {}, things: {}, foes: {} });

// ---- chance --------------------------------------------------------------------------------------------------------

interface Dice {
  /** A whole number from 0 up to and not including this one. */
  below: (n: number) => number;
  of: <T>(list: readonly T[]) => T;
  mix: <T>(list: readonly T[]) => T[];
  chance: (part: number) => boolean;
}

/** Numbers that only look like chance: the same start always gives the same row. */
function diceFrom(seed: number): Dice {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number): number => Math.floor(next() * n);
  return {
    below,
    of: (list) => list[below(list.length)]!,
    mix: (list) => list.map((x) => [next(), x] as const).sort((x, y) => x[0] - y[0]).map(([, x]) => x),
    chance: (part) => next() < part,
  };
}

// ---- what there can be in a room -----------------------------------------------------------------------------------

interface ThingIdea {
  look: ThingLook;
  name: string;
  word?: string;
  tells?: string;
  finds?: string;
}
interface RoomIdea {
  name: string;
  found: string;
  things: ThingIdea[];
}

const WIDE: Partial<Record<ThingLook, number>> = { tomb: 2, mound: 2, bones: 2, crates: 2 };
const FLAT: readonly ThingLook[] = ["blood", "bones"];

const ANYWHERE: readonly RoomIdea[] = [
  { name: "the store room", found: "A low room with crates along the walls. Most have been broken open, and not lately.", things: [{ look: "crates", name: "the crates", word: "Search", tells: "Rotten straw and split boards. Under the last of them lies a coil of rope that is still good.", finds: "1 Rope" }, { look: "sacks", name: "the sacks" }] },
  { name: "the dripping room", found: "Water drips from the ceiling into a puddle that has no edge. Pale mushrooms grow where it runs.", things: [{ look: "mushrooms", name: "the mushrooms", word: "Look", tells: "They lean towards the light, all of them, and some have been cut off low with a knife." }] },
  { name: "the broken room", found: "Part of the ceiling came down here long ago. Jars stood below it once, and a few still do.", things: [{ look: "pots", name: "the jars", word: "Search", tells: "Dust, and a mouse's nest. In the last one somebody hid a few coins and never came back for them.", finds: "9 SP" }] },
  { name: "the quiet room", found: "An empty room with a dark stain across the floor. Every sound stops short in here.", things: [{ look: "blood", name: "the stain", word: "Look", tells: "It is days old. Somebody was dragged away from here, and they held on to the floor." }] },
  { name: "the old camp", found: "Somebody camped here, and left in a hurry. The fire is out, and the sacks around it are still full.", things: [{ look: "sacks", name: "the sacks", word: "Search", tells: "Blankets, a heel of bread gone green, and candles wrapped in a shirt.", finds: "3 Candles" }, { look: "crates", name: "a crate" }] },
  { name: "the bare hall", found: "A long bare hall. Something heavy has been pulled through it, more than once, and has left its track.", things: [{ look: "crates", name: "the broken crate", word: "Look", tells: "It was carried as far as this and dropped. What was in it was worth taking, because nothing is left." }] },
];

const HELD: Record<Holder, readonly RoomIdea[]> = {
  dead: [
    { name: "the bone room", found: "Bones lie in heaps along the walls. A clean path runs through the middle of them.", things: [{ look: "mound", name: "the heap of bones", word: "Search", tells: "Skulls and long bones, sorted once and not any more. A thin silver band is still on one finger.", finds: "Silver Band (5 GP)" }, { look: "bones", name: "the scattered bones" }] },
    { name: "the hall of watchers", found: "Hooded figures of stone stand on both sides. Their faces have been worn away.", things: [{ look: "statue", name: "the first figure", word: "Look", tells: "Words are cut into its base: WE KEEP THE DOOR FROM THIS SIDE." }, { look: "statue", name: "the second figure" }] },
    { name: "the reading room", found: "A stone lectern stands by the wall. A book lies open on it, and there is no dust on the page.", things: [{ look: "lectern", name: "the open book", word: "Read", tells: "The last lines are in a hurried hand: \"They do not sleep. They wait, and they hear the lock.\"" }] },
  ],
  goblins: [
    { name: "the cook room", found: "A fire burns in a ring of stones, and something is turning black over it.", things: [{ look: "campfire", name: "the fire" }, { look: "sacks", name: "the stolen sacks", word: "Search", tells: "Turnips, one boot, and a farmer's purse that nobody thought to look for.", finds: "12 SP" }] },
    { name: "the sleeping room", found: "Nests of rags and stolen blankets cover the floor. They are still warm.", things: [{ look: "sacks", name: "the nest of rags", word: "Search", tells: "Fleas, mostly. Under the rags somebody kept a small treasure of buttons and two silver coins.", finds: "2 SP" }, { look: "bones", name: "the gnawed bones" }] },
    { name: "the loot room", found: "Crates with the marks of three different traders are stacked against the wall.", things: [{ look: "crates", name: "the marked crates", word: "Search", tells: "Cloth, nails, and a flask of oil that did not break.", finds: "1 Oil" }, { look: "crates", name: "a smashed crate" }] },
  ],
  outlaws: [
    { name: "the guard room", found: "Two stools, a crate for a table, and a hand of cards that nobody finished.", things: [{ look: "crates", name: "the card table", word: "Look", tells: "Whoever sat here was winning. The stake is still on the table.", finds: "6 SP" }, { look: "brazier", name: "the brazier" }] },
    { name: "the bunk room", found: "Blankets lie in a row along the wall, each with its own bundle at the head.", things: [{ look: "sacks", name: "the bundles", word: "Search", tells: "A razor, a letter that was never sent, and a good dagger in a bad sheath.", finds: "1 Dagger" }] },
    { name: "the counting room", found: "A desk of planks stands here with a ledger on it. Somebody keeps careful count of what is not theirs.", things: [{ look: "lectern", name: "the ledger", word: "Read", tells: "Names, days and sums. The last line has a day on it that has not come yet." }, { look: "crates", name: "the strongboxes" }] },
  ],
  beasts: [
    { name: "the gnawing place", found: "Bones lie everywhere, and all of them have been cracked for what was inside.", things: [{ look: "bones", name: "the cracked bones", word: "Look", tells: "Deer, sheep, and one that wore a boot." }, { look: "mound", name: "the old kills" }] },
    { name: "the soft room", found: "The floor is deep in torn grass and hair. It smells of wet fur.", things: [{ look: "sacks", name: "a torn pack", word: "Search", tells: "It was pulled off somebody's back. One pocket is still buttoned, with a few coins in it.", finds: "15 SP" }, { look: "mushrooms", name: "the mushrooms" }] },
    { name: "the scratched hall", found: "Long scratches run along both walls, at the height of a shoulder.", things: [{ look: "blood", name: "the smear", word: "Look", tells: "It leads further in and not out, and it is not dry." }] },
  ],
};

const STARTS: Record<DungeonStone, RoomIdea> = {
  crypt: { name: "the foot of the stairs", found: "The stairs end in a low stone room. The air is cold. Somebody has lit the torches on the wall.", things: [{ look: "crates", name: "a left crate", word: "Look", tells: "It was carried down and never opened. The lid has the mark of a hand on it, in soot." }] },
  cave: { name: "the mouth of the cave", found: "The daylight ends a few steps in. Beyond it the rock is wet, and somebody has put torches in the cracks.", things: [{ look: "sacks", name: "a dropped sack", word: "Look", tells: "It was dropped by somebody who was running, and they were running out." }] },
};
const VAULT: RoomIdea = { name: "the last room", found: "A small dry room. One chest stands against the wall, and nothing else has been left here.", things: [] };
const SEATS: Record<Holder, RoomIdea> = {
  dead: { name: "the great tomb", found: "Braziers burn on both sides of a stone coffin. Its lid lies in pieces, and the pieces fell outward.", things: [{ look: "tomb", name: "the stone coffin", word: "Look inside", tells: "It is empty. The stone inside is scratched from end to end. A ring was left behind.", finds: "Gold Ring (25 GP)" }, { look: "brazier", name: "a brazier" }, { look: "brazier", name: "another brazier" }] },
  goblins: { name: "the chief's hall", found: "A seat made of crates stands at the far end, with a fire before it. Everything worth having is piled around it.", things: [{ look: "crates", name: "the chief's seat", word: "Search", tells: "It was built to be sat on by somebody who wanted to look taller. A purse is nailed to the back of it.", finds: "18 GP" }, { look: "campfire", name: "the fire" }] },
  outlaws: { name: "the captain's room", found: "A brazier keeps this room warm, and the crates in it are stacked straight. Somebody gives orders here.", things: [{ look: "crates", name: "the captain's crates", word: "Search", tells: "Good wine, a map with three farms marked on it, and a purse for the men that nobody has paid out.", finds: "20 GP" }, { look: "brazier", name: "the brazier" }] },
  beasts: { name: "the den", found: "The air is thick and warm here. What lives in this place sleeps in this room, and has done so for years.", things: [{ look: "mound", name: "the heap of kills", word: "Search", tells: "Hides and bones. A rider's belt is among them, and its buckle is gold.", finds: "Gold Buckle (20 GP)" }, { look: "bones", name: "the small bones" }] },
};
const COMES: Record<Holder, { guard: string; lead: string }> = {
  dead: { guard: "Something moves where nothing should. What gets up has hands, and there are blades in the hands.", lead: "At the far end the dead get to their feet, without hurry. They have been waiting for somebody to come." },
  goblins: { guard: "Something giggles in the dark and is told to be quiet. Then they come out from behind everything at once.", lead: "A shrill voice shouts one word, and all of them let go of what they were doing and pick up something sharp." },
  outlaws: { guard: "Somebody says, \"That's nobody of ours.\" Steel comes out of its sheaths.", lead: "The one at the far end looks up, and does not seem surprised. A nod is enough, and the others spread out." },
  beasts: { guard: "Eyes catch the light, low down. Then they come closer, and there is a growl under it.", lead: "What you took for a part of the wall lifts its head. This is its home, and you are between it and the way out." },
};
const WHY: Record<Holder, { guard: string; lead: string }> = {
  dead: { guard: "The dead of the place bar the way", lead: "What the dead here answer to will let nobody past" },
  goblins: { guard: "Goblins who live here have found somebody in their home", lead: "The goblins' chief defends what they have taken" },
  outlaws: { guard: "Outlaws who hide here want nobody to leave again", lead: "The outlaws' captain makes a stand" },
  beasts: { guard: "Something that hunts here has found them", lead: "The place has an owner, and this is its den" },
};
const KEYS: Record<Holder, string> = { dead: "the grave key", goblins: "the stolen key", outlaws: "the captain's key", beasts: "the lost key" };
const LOCKS: Record<DungeonStone, string> = { crypt: "the iron gate", cave: "the barred gate" };

// ---- who waits -----------------------------------------------------------------------------------------------------

/** Who there is to meet, by a letter each: the stat block, what it is drawn as, and its Experience in the book. */
const WHO: Record<Holder, Record<string, [creature: string, look: Beast, xp: number]>> = {
  dead: { s: ["skeleton", "skeleton", 50], g: ["ghoul", "ghoul", 200], w: ["wight", "wight", 700], r: ["wraith", "wight", 1800] },
  goblins: { m: ["goblin-minion", "goblin", 25], a: ["goblin-warrior", "goblin", 50], b: ["goblin-boss", "goblin", 200], o: ["ogre", "ogre", 450] },
  outlaws: { n: ["bandit", "bandit", 25], t: ["tough", "bandit", 100], c: ["bandit-captain", "captain", 450], v: ["warrior-veteran", "captain", 700], l: ["gladiator", "captain", 1800] },
  beasts: { w: ["wolf", "wolf", 50], p: ["giant-spider", "spider", 200], x: ["phase-spider", "spider", 700] },
};
/** The stat blocks a made dungeon can hold, as the rule book knows them. */
export const MADE_CREATURES: readonly { id: string; xp: number; look: Beast }[] = Object.values(WHO).flatMap((w) => Object.values(w).map(([id, look, xp]) => ({ id: `creature:${id}`, xp, look })));

/** Who it may be in a room on the way, and in the last. Which of them it is depends on who comes (`groupFor`). */
const GROUPS: Record<Holder, { guard: string; lead: string }> = {
  dead: { guard: "s ss sss ssss g gs gss gg ggs ggg w wss wg wgg ww wwg r rss rw", lead: "ss sss gs gss gsss gg w wss wgg ww wwgg r rss rg rw rr rww" },
  goblins: { guard: "m mm mmm a aa aaa aaaa b ba baa bba bbaa o oa oaa oo oob", lead: "mm mmm aa baa baaa ba bbaa o ob oba obaa oo oob oobb ooo" },
  outlaws: { guard: "n nn nnn nnnn t tn tnn tt ttn ttt tttt c cn ctt cttt v vtt", lead: "nn nnn tn tnn ttn ttt c cnn ct ctt v vt vtt cc vc vv l lt lv ll" },
  beasts: { guard: "w ww www wwww p pw pww pp ppw ppp x xw", lead: "ww www wwww p pw pww pp ppww ppp x xp xpp xx xxp" },
};

// ---- the plan ------------------------------------------------------------------------------------------------------

/** One cell of the grid rooms are laid out on, in squares: room for the largest, for the walls over it, and for the ways between. */
const CELL = { w: 11, h: 9 };
const GRID: Record<DungeonSize, { cols: number; rows: number; rooms: number; guards: number }> = {
  small: { cols: 3, rows: 2, rooms: 5, guards: 1 },
  middling: { cols: 3, rows: 3, rooms: 7, guards: 2 },
  large: { cols: 4, rows: 3, rooms: 9, guards: 3 },
};
const TRIES = 400;

const inBox = (b: Box, s: Square): boolean => s.x >= b.x && s.x < b.x + b.w && s.y >= b.y && s.y < b.y + b.h;
const squares = (b: Box): Square[] => Array.from({ length: b.w * b.h }, (_, i) => ({ x: b.x + (i % b.w), y: b.y + Math.floor(i / b.w) }));

interface Cell {
  cx: number;
  cy: number;
  from: Cell | null;
  deep: number;
  box: Box;
  id: string;
}

function tryPlan(id: string, call: PlaceCall, seed: number): Dungeon | null {
  const dice = diceFrom(seed);
  const size = GRID[call.size];
  // The rooms, each beside one that is there already, from the way in at the bottom.
  const first: Cell = { cx: dice.below(size.cols), cy: size.rows - 1, from: null, deep: 0, box: { x: 0, y: 0, w: 0, h: 0 }, id: "r1" };
  const cells = [first];
  const at = (cx: number, cy: number): Cell | undefined => cells.find((c) => c.cx === cx && c.cy === cy);
  const around = (c: Cell): [number, number][] => ([[0, -1], [1, 0], [-1, 0], [0, 1]] as const).map(([x, y]) => [c.cx + x, c.cy + y] as [number, number]).filter(([x, y]) => x >= 0 && y >= 0 && x < size.cols && y < size.rows);
  while (cells.length < size.rooms) {
    const grown = dice.mix(cells.flatMap((c) => around(c).flatMap(([x, y]) => (at(x, y) ? [] : [[c, x, y] as const]))))[0];
    if (!grown) return null;
    const [from, cx, cy] = grown;
    cells.push({ cx, cy, from, deep: from.deep + 1, box: { x: 0, y: 0, w: 0, h: 0 }, id: `r${cells.length + 1}` });
  }
  for (const c of cells) {
    const [w, h] = [5 + dice.below(4), 4 + dice.below(3)];
    c.box = { x: c.cx * CELL.w + 2 + dice.below(9 - w), y: c.cy * CELL.h + 3 + dice.below(7 - h), w, h };
  }
  // The chest is at the end of the longest way. Whoever has the place waits in the room before it, behind a lock.
  const last = [...cells].sort((a, b) => b.deep - a.deep)[0]!;
  const seat = last.from;
  if (!seat?.from || seat.cx !== seat.from.cx) return null;
  const behind = new Set(cells.filter((c) => { for (let x: Cell | null = c; x; x = x.from) if (x === seat) return true; return false; }));
  const outside = cells.filter((c) => !behind.has(c) && c !== first);
  if (behind.size !== 2 || outside.length < 2) return null;
  const far = Math.max(...outside.map((c) => c.deep));
  const keyRoom = dice.of(outside.filter((c) => c.deep === far));
  const held = new Set([keyRoom, ...dice.mix(outside.filter((c) => c !== keyRoom))].slice(0, size.guards));

  const joins: [Cell, Cell][] = cells.flatMap((c) => (c.from ? [[c.from, c] as [Cell, Cell]] : []));
  for (const c of cells) for (const [x, y] of around(c)) {
    const o = at(x, y);
    if (!o || o.cx + o.cy < c.cx + c.cy || behind.has(c) || behind.has(o) || o.from === c || c.from === o || !dice.chance(0.5)) continue;
    joins.push([c, o]);
  }
  const doors: DungeonDoor[] = [];
  const key = KEYS[call.who];
  const ways: Dungeon["ways"] = joins.map(([a, b]) => {
    const names: [string, string] = [a.id, b.id];
    if (a.cy === b.cy) {
      const [l, r] = a.cx < b.cx ? [a.box, b.box] : [b.box, a.box];
      const x = l.x + l.w;
      return { x, y: a.cy * CELL.h + 5 + dice.below(2), w: r.x - x, h: 1, joins: names };
    }
    const [up, low] = a.cy < b.cy ? [a.box, b.box] : [b.box, a.box];
    const x = a.cx * CELL.w + 5 + dice.below(2);
    const way = { x, y: up.y + up.h, w: 1, h: low.y - up.y - up.h, joins: names };
    const locked = b === seat;
    if (!locked && !dice.chance(0.6)) return way;
    const door = `d${doors.length + 1}`;
    doors.push({
      id: door,
      x,
      y: low.y - 1,
      ...(locked
        ? { name: LOCKS[call.stone], needs: key, shut: "It is locked, and too strong to break. The lock has been used lately.", tells: `Out comes ${key}, and the lock turns. The way is open.` }
        : { name: dice.of(["the low door", "the heavy door", "the old door"]), tells: dice.of(["The door gives with a groan.", "The door sticks, and then it swings open all at once.", "The door opens without a sound. Somebody has oiled its hinges."]) }),
    });
    return { ...way, door };
  });

  // What stands in the rooms. Nothing stands where somebody comes in.
  const begins = { x: first.cx * CELL.w + 5, y: first.cy * CELL.h + 5 };
  const entries = ways.flatMap((w) => (w.h === 1 && w.w > 1 ? [{ x: w.x - 1, y: w.y }, { x: w.x + w.w, y: w.y }] : [{ x: w.x, y: w.y - 1 }, { x: w.x, y: w.y + w.h }]));
  const upWall = (c: Cell): number[] => Array.from({ length: c.box.w }, (_, i) => c.box.x + i).filter((x) => !ways.some((w) => w.x === x && w.w === 1 && w.y + w.h === c.box.y));
  const out = dice.of(upWall(first));
  const taken = new Set([...entries, begins, { x: out, y: first.box.y }].map(keyOf));
  const things: DungeonThing[] = [{ id: "out", name: call.stone === "cave" ? "the way out" : "the stairs up", look: "stairs", x: out, y: first.box.y - 1 }];
  const put = (c: Cell, idea: ThingIdea, gives?: string): DungeonThing | null => {
    const w = WIDE[idea.look] ?? 1;
    const flat = FLAT.includes(idea.look);
    const b = c.box;
    // Along the walls and mostly the far one, where it is seen best. What can be walked over lies in the middle.
    const edge = (s: Square): number => (flat ? Math.abs(s.x - b.x - b.w / 2) + Math.abs(s.y - b.y - b.h / 2) : s.y === b.y ? 0 : s.x === b.x || s.x + w === b.x + b.w ? 2 : 9);
    const spot = dice.mix(squares({ ...b, w: b.w - w + 1 })).filter((s) => Array.from({ length: w }, (_, i) => keyOf({ x: s.x + i, y: s.y })).every((k) => !taken.has(k)) && edge(s) < 9).sort((p, q) => edge(p) - edge(q))[0];
    if (!spot) return null;
    for (let i = 0; i < w; i++) taken.add(keyOf({ x: spot.x + i, y: spot.y }));
    const t: DungeonThing = {
      id: `t${things.length}`, name: idea.name, look: idea.look, x: spot.x, y: spot.y, ...(w > 1 ? { w } : {}), ...(flat ? { flat: true as const } : {}),
      ...(idea.word ? { act: { word: idea.word, tells: idea.tells ?? "", ...(gives ? { gives } : {}), ...(idea.finds ? { finds: idea.finds } : {}) } } : {}),
    };
    things.push(t);
    return t;
  };
  const ideas = [...dice.mix(HELD[call.who]), ...dice.mix(ANYWHERE)];
  const rooms: DungeonRoom[] = [];
  let chest: DungeonThing | null = null;
  for (const c of cells) {
    const idea = c === first ? STARTS[call.stone] : c === last ? VAULT : c === seat ? SEATS[call.who] : ideas.shift()!;
    rooms.push({ ...c.box, id: c.id, name: idea.name, found: idea.found });
    if (c === last) {
      chest = put(c, { look: "chest", name: "the chest", word: "Open", tells: "The lid is heavy. Under it lies what somebody meant to keep.", finds: `${(4 + dice.below(5)) * 10} GP, ${1 + dice.below(2)} Potion of Healing` });
      if (!chest) return null;
    }
    // The key is in the first thing of its room that can be looked through.
    let hides = c === keyRoom;
    for (const t of idea.things) {
      const here = hides && t.word !== undefined;
      const made = put(c, here ? { ...t, word: "Search", tells: `${t.tells} And there, where nobody would look for it, is ${key}.`, finds: [t.finds, titled(key)].filter(Boolean).join(", ") } : t, here ? key : undefined);
      if (here && !made) return null;
      if (here) hides = false;
    }
    if (hides) return null;
  }
  const torches = cells.flatMap((c) => {
    const free = upWall(c).filter((x) => c !== first || Math.abs(x - out) > 1);
    return [free[0], free.length > 3 ? free.at(-1) : undefined].flatMap((x) => (x === undefined ? [] : [{ x, y: c.box.y - 1 }]));
  });

  const plan: Dungeon = { id, name: call.name, about: call.why, stone: call.stone, wide: size.cols * CELL.w + 1, high: size.rows * CELL.h + 1, begins, out: "out", rooms, ways, doors, things, torches, traps: [], foes: [] };
  plan.traps = trapsFor(plan, chest!, dice);
  const waits = (c: Cell, lead: boolean): DungeonFoes | null => {
    const which = lead ? "lead" : "guard";
    const groups = groupsIn(plan, c.box, entries.filter((e) => inBox(c.box, e)), call.who, GROUPS[call.who][which], dice);
    return groups.length === 0 ? null : { room: c.id, comes: COMES[call.who][which], why: WHY[call.who][which], ...(lead ? { hard: true as const } : {}), groups };
  };
  const foes = [...[...held].map((c) => waits(c, false)), waits(seat, true)];
  if (foes.some((f) => f === null)) return null;
  plan.foes = foes as DungeonFoes[];
  // Somebody who comes in must be able to go everywhere in the room, and not only through it.
  const open = groundNow(plan, { open: doors.map((d) => d.id) });
  const reached = new Set([...reachOf(open, { ...begins, personId: 0, size: "medium" }, [], Number.MAX_SAFE_INTEGER).keys()]);
  if (rooms.some((r) => squares(r).some((s) => !solidAt(open, s) && !reached.has(keyOf(s))))) return null;
  return faultsOf(plan).length === 0 ? plan : null;
}

/** "the grave key" as it is written in Belongings. */
const titled = (name: string): string => name.replace(/^(?:the|an?)\s+/i, "").replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());

/** A wire or a loose slab in ways between rooms, and more often than not a needle in the lock of the chest. */
function trapsFor(d: Dungeon, chest: DungeonThing, dice: Dice): DungeonTrap[] {
  const out: DungeonTrap[] = [];
  const long = dice.mix(d.ways.filter((w) => w.w >= 3));
  const wire = long[0];
  if (wire) {
    const x = wire.x + 1 + dice.below(wire.w - 2);
    out.push({ id: "wire", name: "the trip wire", trap: "roof", x, y: wire.y, under: { x: x - 1, y: wire.y, w: 3, h: 1 }, seen: "A wire is stretched across the passage, a hand above the floor. It runs to two props, and the roof rests on them.", springs: "Something thin snaps at the ankle. Two props fall over, and the roof of the passage comes down after them.", word: "Cut", safe: "The wire is held still at both ends and cut. The props stay where they are, and so does the roof." });
  }
  const slab = dice.mix(d.ways.filter((w) => w !== wire && !w.door && w.w * w.h >= 3))[0];
  if (slab) {
    const at = squares(slab)[1]!;
    out.push({ id: "plate", name: "the loose slab", trap: "darts", ...at, seen: "One slab of the floor stands a finger higher than the others. In the walls on both sides of it there are rows of small holes.", springs: "The slab sinks with a click. Darts shoot out of the walls on both sides.", word: "Wedge", safe: "A chip of stone is driven in under the slab. It no longer gives when it is stepped on." });
  }
  if (dice.chance(0.6)) out.push({ id: "needle", name: "the needle in the lock", trap: "needle", on: chest.id, x: chest.x, y: chest.y, seen: "Something glints inside the lock of the chest. It is the point of a needle, and it is wet.", springs: "The lock turns, and a needle jumps out of it into the hand.", word: "Disarm", safe: "The needle comes out of the lock in one piece, with a drop still on its point." });
  return out.filter((t) => TRAP_RULES[t.trap]);
}

/** The groups that fit into a room, easiest first, each on squares of its own, as far from where the party comes in as can be. */
function groupsIn(d: Dungeon, room: Box, entries: readonly Square[], who: Holder, list: string, dice: Dice): FoePlan[][] {
  const ground = groundNow(d, { open: [] });
  const near = (s: Square): number => Math.min(...entries.map((e) => Math.max(Math.abs(e.x - s.x), Math.abs(e.y - s.y))));
  const spots = dice.mix(squares(room)).filter((s) => !solidAt(ground, s)).sort((a, b) => near(b) - near(a));
  const xp = (g: string): number => [...g].reduce((n, l) => n + WHO[who][l]![2], 0);
  return list.split(" ").sort((a, b) => xp(a) - xp(b)).flatMap((g): FoePlan[][] => {
    const full = new Set<string>();
    const out: FoePlan[] = [];
    // The largest first: they have the fewest places to stand.
    for (const l of [...g].sort((a, b) => beastWide(WHO[who][b]![1]) - beastWide(WHO[who][a]![1]))) {
      const [creature, look] = WHO[who][l]!;
      const spot = spots.find((s) => squaresOfBeast({ ...s, look }).every((q) => inBox(room, q) && !solidAt(ground, q) && !full.has(keyOf(q)) && near(q) >= 2));
      if (!spot) return [];
      for (const q of squaresOfBeast({ ...spot, look })) full.add(keyOf(q));
      out.push({ creature: `creature:${creature}`, look, x: spot.x, y: spot.y });
    }
    return [out];
  });
}

/** The plan for a place, by its line and its number. The same two always give the same one. */
export function makeDungeon(id: string, call: PlaceCall, seed: number): Dungeon {
  for (let i = 0; i < TRIES; i++) {
    const plan = tryPlan(id, call, seed + i * 7919);
    if (plan) return plan;
  }
  throw new Error(`No plan could be made for ${call.name}.`);
}

/** A plan with what was written for it laid over its own words. */
export function dressed(d: Dungeon, words: DungeonWords): Dungeon {
  const old = d.doors.find((x) => x.needs)?.needs;
  const key = words.key ?? old;
  const named = (text: string): string => (old && key ? text.replaceAll(old, key).replaceAll(titled(old), titled(key)) : text);
  return {
    ...d,
    rooms: d.rooms.map((r) => ({ ...r, ...words.rooms[r.id] })),
    things: d.things.map((t) => {
      const w = words.things[t.id];
      if (!w && !t.act) return t;
      const act = t.act && {
        ...t.act,
        tells: w?.tells || named(t.act.tells),
        ...(t.act.gives && key ? { gives: key } : {}),
        ...(t.act.finds ? { finds: [t.look === "chest" && words.prize ? titled(words.prize) : "", named(t.act.finds)].filter(Boolean).join(", ") } : {}),
      };
      return { ...t, name: w?.name ?? t.name, ...(act ? { act } : {}) };
    }),
    doors: d.doors.map((x) => (x.needs && key ? { ...x, needs: key, tells: named(x.tells) } : x)),
    foes: d.foes.map((f) => ({ ...f, ...words.foes[f.room] })),
  };
}

// ---- the narrator's line -------------------------------------------------------------------------------------------

const TAG = /<dungeon\b([^>]*?)(?:\/>|>([\s\S]*?)<\/dungeon\s*>)/gi;
/** One the narrator has begun and not finished, at the very end of what it has written so far. */
const HALF = /<(?:d(?:u(?:n(?:g(?:e(?:o(?:n(?:\b[\s\S]*)?)?)?)?)?)?)?)?$/i;

/** A reply without the line in it, finished or half written. */
export const withoutPlaceTag = (text: string): string => (text.includes("<") ? text.replace(TAG, "").replace(HALF, "").trimEnd() : text);

const tidy = (v: string | undefined, most: number): string => (v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, most).trim();
const nearest = <T extends string>(said: string, words: readonly (readonly [RegExp, T])[], other: T): T => words.find(([re]) => re.test(said))?.[1] ?? other;

/** The last such line of a reply. Nothing when there is none, or when it gives the place no name. */
export function readPlaceTag(text: string): PlaceCall | undefined {
  const found = [...text.matchAll(TAG)].at(-1);
  if (!found) return undefined;
  const given = new Map<string, string>();
  for (const m of found[1]!.matchAll(/([a-z]+)\s*=\s*(?:"([^"]*)"|“([^”]*)”|'([^']*)')/gi)) given.set(m[1]!.toLowerCase(), m[2] ?? m[3] ?? m[4] ?? "");
  const name = tidy(given.get("name"), 60);
  if (!name) return undefined;
  const [ground, who, size] = ["ground", "who", "size"].map((k) => given.get(k) ?? "") as [string, string, string];
  return {
    name,
    stone: nearest<DungeonStone>(ground || name, [[/cave|cavern|rock|mine|tunnel|grotto|burrow|den|lair/i, "cave"]], "crypt"),
    who: nearest<Holder>(who, [[/dead|skelet|ghoul|ghost|spirit|zombie/i, "dead"], [/goblin|ogre|kobold|orc/i, "goblins"], [/outlaw|bandit|thie|smuggler|cult|pirate|robber|people|soldier/i, "outlaws"], [/beast|wol[fv]|spider|animal|vermin|monster/i, "beasts"]], "dead"),
    size: nearest<DungeonSize>(size, [[/small|tiny|little/i, "small"], [/large|big|huge|vast/i, "large"]], "middling"),
    why: tidy(found[2], 200) || "Nobody in the story has been inside yet.",
  };
}
