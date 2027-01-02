// A ground to fight on that is drawn from the story's own words (docs/rulebook.md R133): the kind of place it is, how
// large, and what stands in it, each read off words the narrator used. No AI draws anything: the words pick from what
// is written here, and a number decides where each thing falls, so the same words and number always give the same map.

import { UNDER_WATER, type ReadyGround } from "./rulebook-grounds.ts";
import type { Square } from "./rulebook-map.ts";

/** The ground made from the words, among the ready-made ones. */
export const STORY_GROUND = "story";

/** What the story says of the place: where the scene is, what the fight was called, and what was told last. */
export interface PlaceWords {
  place: string;
  why?: string;
  told?: string;
}

type Kind = "open" | "yard" | "street" | "road" | "room" | "ford" | "cave" | "shore" | "under";

const KINDS: readonly { kind: Kind; words: RegExp; is: string }[] = [
  { kind: "under", words: UNDER_WATER, is: "a place under water" },
  { kind: "street", words: /\b(street|alley|alleyway|lane|passage|passageway|corridor|hallway|gangway)s?\b/i, is: "a street between walls" },
  { kind: "open", words: /\b(field|meadow|plain|moor|heath|desert|clearing|hill|hillside|hilltop|graveyard|cemetery|park|lawn|garden|orchard|steppe|tundra|car park|parking lot)s?\b/i, is: "open ground" },
  { kind: "yard", words: /\b(yard|courtyard|backyard|stable|farm|farmyard|market|marketplace|square|plaza|dock|quay|harbou?r|arena|camp|gate|gatehouse|village|town)s?\b/i, is: "a yard with walls round it" },
  { kind: "road", words: /\b(road|roadside|highway|woods?|woodland|forest|path|trail|grove|jungle|thicket|crossroads)s?\b/i, is: "a way through trees" },
  { kind: "room", words: /\b(tavern|inn|pub|bar|bedroom|room|hall|house|kitchen|taproom|shop|store|chamber|library|temple|church|chapel|cathedral|manor|cabin|hut|shed|barn|warehouse|office|study|parlou?r|apartment|flat|diner|ballroom|attic|pantry|cell)s?\b/i, is: "a room" },
  { kind: "ford", words: /\b(ford|river|riverbank|stream|bridge|brook|creek|swamp|marsh|bog|canal)s?\b/i, is: "ground with water across it" },
  { kind: "shore", words: /\b(lake|lakeside|lakeshore|shore|shoreline|beach|beache|coast|coastline|lagoon|sea|seaside|seashore|ocean|pier|jetty)s?\b/i, is: "a shore with deep water beside it" },
  { kind: "cave", words: /\b(cave|cavern|grotto|cellar|crypt|tomb|dungeon|mine|tunnel|sewer|lair|burrow)s?\b/i, is: "a hollow in the rock" },
];

/**
 * The kind of place some words name, or null when they name none. What a place is comes first in its name, "the yard
 * behind the house", save where two words are one: "the temple courtyard" is a courtyard. Of what was told, the last
 * place named is where everybody is.
 */
function kindIn(words: string, last = false): (typeof KINDS)[number] | null {
  const found = KINDS.flatMap((k) => [...words.matchAll(new RegExp(k.words.source, "gi"))].map((m) => ({ k, at: m.index, end: m.index + m[0].length }))).sort((a, b) => a.at - b.at);
  // Something that sinks under the water as it is told puts nobody there: that has to be said of the place.
  if (last) return found.filter((f) => f.k.kind !== "under").at(-1)?.k ?? null;
  let one = found[0];
  for (const next of found.slice(1)) if (one && /^('s)?\s+$/.test(words.slice(one.end, next.at))) one = next;
    else break;
  return one?.k ?? null;
}

/** The kind of place some words name, for the light there (rulebook-lit.ts). Nothing when they name none. */
export const placeKind = (said: PlaceWords): string | undefined => (kindIn(said.place) ?? kindIn(said.why ?? "") ?? kindIn(said.told ?? "", true))?.kind;

/** Something that can stand on a ground: its letter there, its size in squares, and how many of it. */
interface Thing {
  is: string;
  words: RegExp;
  letter: "#" | "T" | "o" | "~" | "w" | "D";
  w: number;
  h: number;
  /** For one of it, and for the plural. */
  one: number;
  many: number;
}

const thing = (is: string, words: RegExp, letter: Thing["letter"], w: number, h: number, one: number, many: number): Thing => ({ is, words, letter, w, h, one, many });

const THINGS: readonly Thing[] = [
  thing("pillars", /\b(pillar|column)s?\b/i, "#", 1, 1, 1, 6),
  thing("a statue", /\bstatues?\b/i, "o", 1, 1, 1, 4),
  thing("a well", /\bwells?\b(?<=\b(?:a|an|the|old|stone|dry|village|deep) wells?)/i, "o", 1, 1, 1, 1),
  thing("a fountain", /\bfountains?\b/i, "o", 2, 2, 1, 1),
  thing("an altar", /\baltars?\b/i, "o", 2, 1, 1, 1),
  thing("a counter", /\b(counter|bar)\b/i, "o", 4, 1, 1, 1),
  thing("a hearth", /\b(hearth|fireplace)\b/i, "#", 2, 1, 1, 1),
  thing("a fire", /\b(campfire|bonfire|fire pit)\b/i, "~", 1, 1, 1, 1),
  thing("tables", /\b(table|desk|workbench)s?\b/i, "o", 2, 1, 1, 4),
  thing("benches", /\b(bench|benches|pews?)\b/i, "o", 3, 1, 2, 5),
  thing("shelves", /\b(shelf|shelves|bookcases?|bookshel\w+)\b/i, "#", 3, 1, 1, 3),
  thing("carts", /\b(cart|wagon|carriage)s?\b/i, "o", 2, 1, 1, 3),
  thing("cars", /\b(car|truck|van)s?\b/i, "o", 2, 1, 1, 3),
  thing("stalls", /\bstalls?\b/i, "o", 2, 1, 2, 5),
  thing("barrels and crates", /\b(barrel|crate|box|boxes|sack)s?\b/i, "o", 1, 1, 2, 6),
  thing("a fence", /\b(fence|hedge|railing|low wall)s?\b/i, "o", 5, 1, 1, 2),
  thing("gravestones", /\b(gravestone|tombstone|headstone|graveyard|cemetery|grave)s?\b/i, "o", 1, 1, 8, 8),
  thing("sarcophagi", /\b(sarcophag\w+|coffins?)\b/i, "o", 1, 2, 1, 4),
  thing("boulders", /\b(boulder|rock|stone outcrop)s?\b/i, "o", 1, 1, 2, 6),
  thing("a fallen tree", /\b(fallen|felled) (tree|log|trunk)s?\b/i, "o", 4, 1, 1, 2),
  thing("trees", /\b(tree|oak|pine|birch|willow|elm|orchard)s?\b/i, "T", 1, 1, 2, 7),
  thing("undergrowth", /\b(undergrowth|bush|bushes|brush|bramble|bracken|fern|thicket|reed|tall grass)s?\b/i, "~", 3, 2, 2, 5),
  thing("mud", /\b(mud|muddy|mire)\b/i, "~", 3, 2, 3, 3),
  thing("snow", /\b(snow|snowdrift|slush)s?\b/i, "~", 4, 2, 4, 4),
  thing("ice", /\b(ice|icy|frozen)\b/i, "~", 3, 3, 2, 2),
  thing("rubble", /\b(rubble|debris|wreckage|collapsed|ruin|ruined|ruins)\b/i, "~", 2, 2, 4, 4),
  thing("a pool", /\b(pool|pond|puddle)s?\b/i, "w", 3, 3, 1, 2),
  thing("weed", /\b(kelp|seaweed|weeds|eelgrass)\b/i, "~", 2, 3, 4, 4),
  thing("coral", /\b(coral|reef)s?\b/i, "o", 2, 1, 4, 4),
];

const SMALL = /\b(small|little|tiny|cramped|narrow|cell|closet|hut|shed|cabin|pantry|attic)\b/i;
const LARGE = /\b(great|huge|vast|large|grand|big|wide|cathedral|warehouse|throne|ballroom|arena|plaza|square)\b/i;

/** Numbers from 0 up to 1, always the same ones for the same seed. */
function chance(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What some words name. No words are two things: a fallen tree is no standing one as well. */
const thingsIn = (words: string): Thing[] => {
  const bare = words.replace(/\b(fallen|felled) (tree|log|trunk)s?\b/gi, (m) => `${m.split(" ")[0]} log`);
  return THINGS.filter((t) => t.words.test(bare));
};

const listed = (names: readonly string[]): string => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Draws it. `seed`: a number for another drawing from the same words. `roomy`: as large as its kind gets, whatever the words say, for a fight that does not fit otherwise. */
export function groundFromWords(said: PlaceWords, seed: number | string, roomy = false): ReadyGround {
  const place = said.place.trim();
  const near = `${place}. ${said.why ?? ""}`;
  const kind = kindIn(place) ?? kindIn(said.why ?? "") ?? kindIn(said.told ?? "", true) ?? KINDS.find((k) => k.kind === "open")!;
  // The narrator's last words may name a thing that is elsewhere, so they are asked only when the place's own say little.
  const all = `${near} ${said.told ?? ""}`;
  const rand = chance(`${seed}/${kind.kind}/${near}`);
  const pick = (n: number): number => Math.floor(rand() * n);
  const large = roomy || LARGE.test(near);
  const small = !large && SMALL.test(near);
  const [w, h] = kind.kind === "room" ? (small ? [10, 10] : large ? [20, 16] : [16, 13]) : kind.kind === "street" ? [small ? 9 : roomy ? 20 : 14, 18] : small ? [14, 14] : large ? [22, 18] : [18, 16];
  const rows: string[][] = Array.from({ length: h }, () => Array.from({ length: w }, () => "."));
  const mid = Math.floor(w / 2);
  const begins = { with: { x: mid, y: h - 3 }, against: { x: mid, y: small && kind.kind === "room" ? 2 : 3 } };
  const isIn = (x: number, y: number): boolean => y >= 0 && x >= 0 && y < h && x < w;
  /** Kept free: about where each side begins. */
  const kept = (x: number, y: number): boolean => Object.values(begins).some((b) => Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) <= 1);
  const draw = (x: number, y: number, letter: string): void => {
    if (isIn(x, y) && !kept(x, y)) rows[y]![x] = letter;
  };

  if (kind.kind === "room" || kind.kind === "yard") {
    for (let x = 0; x < w; x++) for (const y of [0, h - 1]) draw(x, y, "#");
    for (let y = 0; y < h; y++) for (const x of [0, w - 1]) draw(x, y, "#");
    const door = 2 + pick(w - 5);
    for (const x of [door, door + 1]) rows[h - 1]![x] = ".";
    if (kind.kind === "yard" || rand() < 0.5) rows[2 + pick(h - 5)]![rand() < 0.5 ? 0 : w - 1] = ".";
  }
  if (kind.kind === "street") {
    const side = small ? 2 : 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < side; x++) for (const at of [x, w - 1 - x]) draw(at, y, "#");
    // Doorways to stand in.
    for (let n = 0; n < 4; n++) rows[2 + pick(h - 4)]![rand() < 0.5 ? side - 1 : w - side] = ".";
  }
  if (kind.kind === "road") {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (Math.abs(x + 0.5 - w / 2) < 4) continue;
        const n = rand();
        draw(x, y, n < 0.13 ? "T" : n < 0.36 ? "~" : ".");
      }
  }
  if (kind.kind === "ford") {
    const top = Math.floor(h / 2) - 2;
    const cross = 2 + pick(w - 5);
    for (let y = top; y < top + 4; y++) for (let x = 0; x < w; x++) if (x < cross || x > cross + 1) draw(x, y, "w");
  }
  if (kind.kind === "shore") {
    // The water lies on one side, its edge in and out a little.
    const left = rand() < 0.5;
    let edge = Math.floor(w * 0.4);
    for (let y = 0; y < h; y++) {
      edge = Math.max(Math.floor(w / 4), Math.min(mid - 3, edge + pick(3) - 1));
      for (let x = 0; x < edge + 2; x++) draw(left ? x : w - 1 - x, y, x < edge ? "D" : "w");
    }
  }
  if (kind.kind === "cave") {
    let solid = rows.map((r, y) => r.map((_, x) => x === 0 || y === 0 || x === w - 1 || y === h - 1 || rand() < 0.4));
    for (let n = 0; n < 4; n++)
      solid = solid.map((r, y) =>
        r.map((_, x) => {
          let walls = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!isIn(x + dx, y + dy) || solid[y + dy]![x + dx]) walls++;
          return walls >= 5;
        }),
      );
    solid.forEach((r, y) => r.forEach((s, x) => s && draw(x, y, "#")));
  }

  // What stands in it. Of a kind of place that has things of its own, some are there unsaid.
  const deep = kind.kind === "under";
  const fits = (t: Thing): boolean => !deep || !["a fire", "a hearth", "a pool", "trees", "undergrowth", "mud", "snow", "ice"].includes(t.is);
  const named = thingsIn(near).filter(fits);
  const more = thingsIn(said.told ?? "").filter((t) => fits(t) && !named.includes(t));
  const usual: Partial<Record<Kind, string[]>> = { room: ["tables"], yard: ["barrels and crates"], open: ["boulders"], cave: ["rubble"], street: ["barrels and crates"], ford: ["boulders"], shore: ["boulders"], under: ["boulders", "weed"] };
  const chosen = [...named, ...more].slice(0, 5);
  const unsaid = chosen.length < 2 ? THINGS.filter((t) => usual[kind.kind]?.includes(t.is) && !chosen.includes(t)) : [];
  const fires: Square[] = [];
  for (const t of [...chosen, ...unsaid]) {
    const found = t.words.exec(all)?.[0] ?? "";
    const many = /s$/i.test(found) && !/ss$/i.test(found) ? t.many : t.one;
    let left = unsaid.includes(t) ? Math.min(3, t.many) : many;
    for (let tries = 0; left > 0 && tries < 80; tries++) {
      const [tw, th] = rand() < 0.5 || t.w === t.h ? [t.w, t.h] : [t.h, t.w];
      const [x, y] = [pick(w - tw + 1), pick(h - th + 1)];
      const squares: Square[] = Array.from({ length: tw * th }, (_, i) => ({ x: x + (i % tw), y: y + Math.floor(i / tw) }));
      if (!squares.every((s) => rows[s.y]![s.x] === "." && !kept(s.x, s.y))) continue;
      // Things that fill their space stand apart from each other, so that nobody is walled in by them.
      if (!"~w".includes(t.letter) && squares.some((s) => [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dx, dy]) => isIn(s.x + dx!, s.y + dy!) && "oT".includes(rows[s.y + dy!]![s.x + dx!]!) && !squares.some((q) => q.x === s.x + dx! && q.y === s.y + dy!)))) continue;
      squares.forEach((s, i) => {
        // A patch has a ragged edge.
        if (!"~w".includes(t.letter) || t.w * t.h < 4 || i % (tw * th - 1) !== 0 || rand() < 0.4) rows[s.y]![s.x] = t.letter;
      });
      if (t.is === "a fire") fires.push({ x, y });
      left--;
    }
  }

  open(rows, begins.with, begins.against);
  const what = chosen.map((t) => t.is);
  return {
    id: STORY_GROUND,
    name: place.slice(0, 60) || kind.is.charAt(0).toUpperCase() + kind.is.slice(1),
    says: `Drawn from the story's words: ${kind.is}${what.length > 0 ? `, with ${listed(what)}` : ""}.`,
    begins,
    words: /(?!)/,
    rows: rows.map((r) => r.join("")),
    ...(deep ? { deep: true as const } : {}),
    ...(fires.length > 0 ? { fires } : {}),
  };
}

/** Whoever walks gets from one place to the other: where the drawing has shut them off, a way two squares wide is opened. */
function open(rows: string[][], from: Square, to: Square): void {
  if (reaches(rows, from, to)) return;
  let { x, y } = from;
  const clear = (): void => {
    for (const [dx, dy] of [[0, 0], [1, 0]] as const) if (rows[y + dy]?.[x + dx] !== undefined && "#T".includes(rows[y + dy]![x + dx]!)) rows[y + dy]![x + dx] = ".";
  };
  for (clear(); x !== to.x || y !== to.y; clear()) {
    if (y !== to.y) y += Math.sign(to.y - y);
    else x += Math.sign(to.x - x);
  }
}

/** Whether there is a way between two squares that goes round no corner of anything solid. */
export function reaches(rows: readonly (readonly string[] | string)[], from: Square, to: Square): boolean {
  const seen = new Set([`${from.x},${from.y}`]);
  const next = [from];
  while (next.length > 0) {
    const { x, y } = next.pop()!;
    if (x === to.x && y === to.y) return true;
    for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
      const c = rows[y + dy]?.[x + dx];
      const key = `${x + dx},${y + dy}`;
      if (c === undefined || "#T".includes(c) || seen.has(key)) continue;
      seen.add(key);
      next.push({ x: x + dx, y: y + dy });
    }
  }
  return false;
}
