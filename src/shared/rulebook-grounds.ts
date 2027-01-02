// The ready-made grounds a fight can be put on (docs/rulebook.md R131). Each is a drawing in letters (Terrain in
// rulebook-map.ts), and where each side begins. A ground is written into the story's line whole, so a drawing changed
// here later changes no fight that was fought on it.

import type { Side } from "./rulebook-fight.ts";
import type { Ground, Square } from "./rulebook-map.ts";

export interface ReadyGround extends Ground {
  id: string;
  /** What it is, for whoever picks. */
  says: string;
  /** About where each side stands as it begins. */
  begins: Record<Side, Square>;
  /** Words of the narrator's that call for it. */
  words: RegExp;
  /** The squares where something burns and gives light (rulebook-lit.ts). */
  fires?: readonly Square[];
}

/** Words for a place that is under water, whole. */
export const UNDER_WATER = /\b(underwater|(under|beneath|below) (the )?(water|waves|sea|surface|lake)|(bottom|floor|bed) of (the|a) (sea|ocean|lake|lagoon)|(sea|ocean|lake) ?(floor|bed|bottom)|seabed|kelp forest|coral reef|sunken (city|temple|ship|wreck|ruins?)|shipwreck)\b/i;

export const GROUNDS: readonly ReadyGround[] = [
  {
    id: "open",
    name: "Open ground",
    says: "A field with a few boulders. Little to hide behind.",
    begins: { with: { x: 9, y: 11 }, against: { x: 9, y: 4 } },
    words: /\b(field|meadow|plain|moor|heath|desert|clearing|hill)\w*/i,
    rows: [
      "..................",
      "....~~............",
      "....~~~......o....",
      "..................",
      "..................",
      "..o...........~~..",
      "..............~~~.",
      ".......o..........",
      "..................",
      "..................",
      "...~~......oo.....",
      "...~~.............",
      "..................",
      "..............o...",
      "..................",
      "..................",
    ],
  },
  {
    id: "yard",
    name: "A yard",
    says: "Walls round it, a gate, carts and barrels to get behind.",
    begins: { with: { x: 8, y: 13 }, against: { x: 9, y: 4 } },
    words: /\b(yard|courtyard|stable|farm|market|square|street|alley|dock|quay|harbou?r|village|town|gate|camp)\w*/i,
    rows: [
      "##################",
      "#................#",
      "#.oo........o....#",
      "#...............~#",
      "#.............~~~#",
      "#................#",
      "#....oo..........#",
      "#..........##....#",
      "#..........##....#",
      "#................#",
      "#..o.........oo..#",
      "#..o.............#",
      "#................#",
      "#................#",
      "#..........o.....#",
      "########..########",
    ],
  },
  {
    id: "road",
    name: "A road through trees",
    says: "An open road with large trees and undergrowth on both sides.",
    begins: { with: { x: 9, y: 12 }, against: { x: 8, y: 3 } },
    words: /\b(road|wood|forest|tree|path|trail|grove|jungle|thicket|ambush)\w*/i,
    rows: [
      ".T...~......~..T..",
      "...~~.......~~....",
      "..T..........T..T.",
      "~................~",
      "~~..T.........~...",
      "..............T...",
      "T..~~.........~~.T",
      "...~~.........~...",
      "..T..........T....",
      "~...........~~...T",
      "~~..T.........~...",
      "..............~~..",
      ".T..~........T....",
      "...~~...........T.",
      "..............~~..",
      "T....T.......~~..T",
    ],
  },
  {
    id: "room",
    name: "A tavern room",
    says: "Four walls, a counter, tables in the way.",
    begins: { with: { x: 6, y: 9 }, against: { x: 8, y: 3 } },
    words: /\b(tavern|inn|room|hall|house|kitchen|taproom|shop|chamber|library|temple|church|manor|cabin)\w*/i,
    rows: [
      "################",
      "#..............#",
      "#..oooo........#",
      "#.........oo...#",
      "#.........oo...#",
      "#..............#",
      "#...oo.........#",
      "#...oo....oo...#",
      "#.........oo...#",
      "#..............#",
      "#..............#",
      "######..########",
    ],
  },
  {
    id: "ford",
    name: "A ford",
    says: "A shallow river across the middle, with one dry way over it.",
    begins: { with: { x: 8, y: 12 }, against: { x: 9, y: 3 } },
    words: /\b(ford|river|stream|bridge|brook|swamp|marsh|bog|water)\w*/i,
    rows: [
      "...T..........T...",
      "..................",
      ".o............~~..",
      "..................",
      "............o.....",
      "..................",
      "www.....wwwwwwwwww",
      "wwwwww..wwwwwwwwww",
      "wwwwww..wwwwwwwwww",
      "wwwwww..wwwww...ww",
      "..................",
      "....o.........o...",
      "..................",
      "..............T...",
      ".T................",
      "......T...........",
    ],
  },
  {
    id: "cave",
    name: "A cave",
    says: "Rock on every side, pillars, rubble and a narrow middle.",
    begins: { with: { x: 7, y: 13 }, against: { x: 9, y: 3 } },
    words: /\b(cave|cavern|cellar|crypt|tomb|dungeon|mine|tunnel|sewer|ruin|vault|lair)\w*/i,
    rows: [
      "##################",
      "####..........####",
      "##..............##",
      "#......~~........#",
      "#..#...~~.....#..#",
      "#.............#..#",
      "##....~.......~.##",
      "####.........#####",
      "#####.......######",
      "####..........####",
      "##......#......~##",
      "#.......#.....~~.#",
      "#..~............##",
      "#..~~............#",
      "##..............##",
      "######....########",
    ],
  },
  {
    id: "shore",
    name: "A shore",
    says: "Deep water on one side, where everybody has to swim, a strip of shallows, and dry land.",
    begins: { with: { x: 13, y: 13 }, against: { x: 13, y: 3 } },
    words: /\b(lake|lakeside|lakeshore|shore|shoreline|beach|beaches|coast|coastline|lagoon|sea|seaside|seashore|ocean|pond|pier|jetty)s?\b/i,
    rows: [
      "DDDDDDDww.........",
      "DDDDDDDDww........",
      "DDDDDDDDDww....o..",
      "DDDDDDDDww........",
      "DDDDDDDww.........",
      "DDDDDDww......~~..",
      "DDDDDDww......~~..",
      "DDDDDDDww.........",
      "DDDDDDDDww...o....",
      "DDDDDDDDDww.......",
      "DDDDDDDDDww....oo.",
      "DDDDDDDDww........",
      "DDDDDDDww..~......",
      "DDDDDDww...~~.....",
      "DDDDDDDww.........",
      "DDDDDDDDww........",
    ],
  },
  {
    id: "under",
    name: "Under water",
    says: "The bottom of a lake or the sea, with rocks and weed. Everybody is under water the whole time.",
    begins: { with: { x: 9, y: 12 }, against: { x: 9, y: 3 } },
    words: UNDER_WATER,
    deep: true,
    rows: [
      "..................",
      "...#......~~......",
      "..##......~~~..o..",
      "..................",
      "......o...........",
      "..~~.......##.....",
      "..~~~......##.....",
      "...~..............",
      "........#.........",
      "..............~~..",
      "....oo........~~~.",
      "..................",
      ".#........~~......",
      ".##........~......",
      "..............o...",
      "..................",
    ],
  },
];

export const groundOf = (id: unknown): ReadyGround | undefined => GROUNDS.find((g) => g.id === id);

/** The ground that what the narrator called the fight sounds like: "an ambush at the ford" is a ford. The one whose word comes last wins, of two that end together the longer, and open ground stands for the rest. */
export function groundFor(why: string): ReadyGround {
  let best: { g: ReadyGround; end: number; at: number } | undefined;
  for (const g of GROUNDS) {
    const found = [...why.matchAll(new RegExp(g.words.source, "gi"))].at(-1);
    const end = found ? found.index + found[0].length : 0;
    if (found && (!best || end > best.end || (end === best.end && found.index < best.at))) best = { g, end, at: found.index };
  }
  return best?.g ?? GROUNDS[0]!;
}
