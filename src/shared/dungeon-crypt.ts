// The first dungeon, made by hand: eight rooms under a chapel that nobody visits any more. It belongs to no world and
// names nobody, so it can be gone into from any story.

import type { Dungeon, FoePlan } from "./dungeon.ts";

const skeleton = (x: number, y: number): FoePlan => ({ creature: "creature:skeleton", look: "skeleton", x, y });
const ghoul = (x: number, y: number): FoePlan => ({ creature: "creature:ghoul", look: "ghoul", x, y });
const wight = (x: number, y: number): FoePlan => ({ creature: "creature:wight", look: "wight", x, y });

export const CRYPT: Dungeon = {
  id: "crypt",
  name: "The Lantern Crypt",
  about: "Eight rooms under an abandoned chapel. Somebody went down before you and did not come back up.",
  wide: 35,
  high: 27,
  begins: { x: 17, y: 22 },
  out: "stairs",
  rooms: [
    { id: "foot", name: "the foot of the stairs", x: 14, y: 20, w: 7, h: 5, mood: "start", found: "The stairs end in a low stone room. The air is cold and smells of wet lime. Two torches are burning on the wall, and somebody must have lit them." },
    { id: "watch", name: "the watch room", x: 3, y: 20, w: 7, h: 5, mood: "blood", found: "A bare room where the crypt's keepers once sat. A wide stain has dried on the floor, and a smear leads away from it and stops." },
    { id: "store", name: "the jar store", x: 25, y: 20, w: 6, h: 5, mood: "quiet", found: "Burial jars stand along the walls. Several are broken, and the breaks are fresh." },
    { id: "saints", name: "the hall of saints", x: 13, y: 11, w: 9, h: 6, mood: "holy", found: "A long hall with hooded stone saints on both sides. An iron gate closes the arch at the far end." },
    { id: "bones", name: "the ossuary", x: 3, y: 12, w: 7, h: 5, mood: "bones", found: "Bones lie in heaps along the walls. Something has pushed a clean path through the middle of them." },
    { id: "chapel", name: "the reading chapel", x: 25, y: 11, w: 7, h: 6, mood: "holy", found: "A small chapel with a stone lectern. The book on it is open, and there is no dust on the page." },
    { id: "tomb", name: "the saint's tomb", x: 13, y: 2, w: 9, h: 6, mood: "tomb", found: "Braziers burn on both sides of a stone coffin. Its lid lies in pieces on the far side, and the pieces fell outward." },
    { id: "vault", name: "the lantern vault", x: 25, y: 3, w: 6, h: 5, mood: "treasure", found: "A dry, narrow vault. One chest stands against the wall, and nothing else has been left here." },
  ],
  ways: [
    { x: 10, y: 22, w: 4, h: 1, joins: ["watch", "foot"] },
    { x: 21, y: 22, w: 4, h: 1, joins: ["foot", "store"] },
    { x: 17, y: 17, w: 1, h: 3, joins: ["foot", "saints"], door: "hall-door" },
    { x: 6, y: 17, w: 1, h: 3, joins: ["watch", "bones"], door: "bone-door" },
    { x: 28, y: 17, w: 1, h: 3, joins: ["store", "chapel"], door: "chapel-door" },
    { x: 10, y: 14, w: 3, h: 1, joins: ["bones", "saints"] },
    { x: 22, y: 14, w: 3, h: 1, joins: ["saints", "chapel"] },
    { x: 17, y: 8, w: 1, h: 3, joins: ["saints", "tomb"], door: "gate" },
    { x: 22, y: 5, w: 3, h: 1, joins: ["tomb", "vault"] },
  ],
  doors: [
    { id: "hall-door", name: "the hall door", x: 17, y: 19, tells: "The door gives with a groan. Beyond it is a long hall." },
    { id: "bone-door", name: "the low door", x: 6, y: 19, tells: "The low door swings inward, and a few small bones roll out of the way." },
    { id: "chapel-door", name: "the chapel door", x: 28, y: 19, tells: "The door opens without a sound. Somebody has oiled its hinges." },
    { id: "gate", name: "the iron gate", x: 17, y: 10, needs: "the saint's key", shut: "The gate is locked. Its lock is clean, and a small lantern is cut into the plate.", tells: "The saint's key turns as if it had been used yesterday. The iron gate slides up into the arch." },
  ],
  things: [
    { id: "stairs", name: "the stairs up", look: "stairs", x: 15, y: 19 },
    { id: "blood", name: "the stain", look: "blood", x: 6, y: 22, flat: true, act: { word: "Look", mood: "blood", tells: "The stain is days old. Beside it lies a torn strap from a pack, and the boot marks here go in and not out." } },
    { id: "pots-1", name: "the broken jars", look: "pots", x: 29, y: 20, act: { word: "Search", mood: "quiet", tells: "Ash and grave salt, and a stub of candle that is still soft. Whoever broke these was looking for something, and missed a purse that had fallen in with the ash.", finds: "14 SP, 2 Candles" } },
    { id: "saint-1", name: "the first saint", look: "statue", x: 14, y: 12, act: { word: "Look", mood: "holy", tells: "The saint's hands are folded round nothing. Something used to be held there." } },
    { id: "saint-2", name: "the second saint", look: "statue", x: 20, y: 12, act: { word: "Look", mood: "holy", tells: "Under the hood the face has been worn smooth by hands. Words are cut in the base: SHE KEEPS THE LIGHT, SO WE MAY SLEEP." } },
    { id: "saint-3", name: "the third saint", look: "statue", x: 14, y: 15 },
    { id: "saint-4", name: "the fourth saint", look: "statue", x: 20, y: 15 },
    { id: "mound", name: "the heap of bones", look: "mound", x: 7, y: 12, w: 2, act: { word: "Search", mood: "bones", tells: "Deep in the heap, tied to a wrist with blue thread, hangs an iron key with a lantern on its bow: the saint's key.", gives: "the saint's key", finds: "Saint's Key" } },
    { id: "skull", name: "the scattered bones", look: "bones", x: 4, y: 15, w: 2, flat: true },
    { id: "book", name: "the open book", look: "lectern", x: 28, y: 13, act: { word: "Read", mood: "holy", tells: "The last page is in a fresh hand: \"Third night. The knocking comes from inside the coffin. I have hidden the key among the dead, who do not mind. If the lantern is taken, do not stay to see the braziers go out.\"" } },
    { id: "brazier-1", name: "a brazier", look: "brazier", x: 14, y: 4 },
    { id: "brazier-2", name: "a brazier", look: "brazier", x: 20, y: 4 },
    { id: "coffin", name: "the stone coffin", look: "tomb", x: 16, y: 3, w: 2, act: { word: "Look inside", mood: "tomb", tells: "The coffin is empty. The stone inside is scratched from end to end, and the scratches are at the height of a hand. One thing was left behind: a ring of red gold.", finds: "Red Gold Ring (25 GP)" } },
    { id: "chest", name: "the chest", look: "chest", x: 28, y: 3, act: { word: "Open", mood: "treasure", tells: "On a bed of old coins lies a small silver lantern. It is lit, and it gives no heat. Beside it somebody has laid two small red flasks.", gives: "the silver lantern", finds: "Silver Lantern, 2 Potion of Healing, 40 GP" } },
  ],
  traps: [
    {
      id: "wire", name: "the trip wire", trap: "roof", x: 22, y: 22, under: { x: 21, y: 22, w: 3, h: 1 },
      seen: "A wire is stretched across the passage, a hand above the floor. It runs to two props, and the roof rests on them.",
      springs: "Something thin snaps at the ankle. Two props fall over, and the roof of the passage comes down after them.",
      word: "Cut", safe: "The wire is held still at both ends and cut. The props stay where they are, and so does the roof.",
    },
    {
      id: "plate", name: "the loose slab", trap: "darts", x: 23, y: 5,
      seen: "One slab of the floor stands a finger higher than the others. In the walls on both sides of it there are rows of small holes.",
      springs: "The slab sinks with a click. Darts shoot out of the walls on both sides.",
      word: "Wedge", safe: "A chip of stone is driven in under the slab. It no longer gives when it is stepped on.",
    },
    {
      id: "needle", name: "the needle in the lock", trap: "needle", on: "chest", x: 28, y: 3,
      seen: "Something glints inside the lock of the chest. It is the point of a needle, and it is wet.",
      springs: "The lock turns, and a needle jumps out of it into the hand.",
      word: "Disarm", safe: "The needle comes out of the lock in one piece, with a drop still on its point.",
    },
  ],
  foes: [
    {
      room: "bones",
      comes: "The heaps along the walls begin to stir. What gets up out of them has hands, and there are blades in the hands.",
      why: "The dead of the ossuary get up and bar the way",
      groups: [[skeleton(5, 12)], [skeleton(5, 12), skeleton(3, 13)], [skeleton(5, 12), skeleton(3, 13), skeleton(4, 12)], [skeleton(5, 12), skeleton(3, 13), skeleton(4, 12), skeleton(3, 12)]],
    },
    {
      room: "store",
      comes: "Something scrapes behind the jars and stops. Then it comes out into the light, and it has smelled you.",
      why: "Something that feeds on the dead has made its home among the jars",
      groups: [[skeleton(30, 24)], [ghoul(30, 24)], [ghoul(30, 24), ghoul(30, 23)]],
    },
    {
      room: "tomb",
      comes: "Behind the coffin the dead get to their feet, without hurry. They have been waiting for somebody to come.",
      why: "What broke out of the saint's coffin will let nobody past it",
      hard: true,
      groups: [
        [skeleton(17, 2), skeleton(19, 2)],
        [ghoul(17, 2), skeleton(15, 2), skeleton(19, 2)],
        [ghoul(17, 2), skeleton(15, 2), skeleton(19, 2), skeleton(21, 3)],
        [wight(17, 2)],
        [wight(17, 2), skeleton(15, 2), skeleton(19, 2), skeleton(21, 3)],
        [wight(17, 2), ghoul(15, 2), ghoul(19, 2), skeleton(21, 3), skeleton(13, 3)],
      ],
    },
  ],
  torches: [
    { x: 16, y: 19 }, { x: 19, y: 19 }, { x: 4, y: 19 }, { x: 26, y: 19 },
    { x: 15, y: 10 }, { x: 19, y: 10 }, { x: 4, y: 11 }, { x: 8, y: 11 }, { x: 26, y: 10 }, { x: 30, y: 10 },
    { x: 15, y: 1 }, { x: 19, y: 1 }, { x: 26, y: 2 },
  ],
};

const ALL: readonly Dungeon[] = [CRYPT];
export const dungeonOf = (id: string): Dungeon | undefined => ALL.find((d) => d.id === id);
export const DUNGEONS = ALL;
