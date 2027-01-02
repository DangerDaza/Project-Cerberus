// Draws a dungeon: floor, walls, what stands there, the party, and the dark over what nobody has seen.
//
// The ground is put together once from a sheet of tiles (public/dungeon/crypt.png or cave.png) and kept as a picture, so a frame is
// one large picture, a few small ones and the light. Tiles are 16 pixels, a quarter of a square. Which one goes where
// is worked out from the plan: wall with floor under it shows its bricks, wall beside floor shows its top, and wall with
// no floor near it is dark.

import { BEASTS, beastWide, isKnown, isLive, roomAt, squaresOfThing, wallsOf, type Dungeon, type DungeonRun, type DungeonStone, type DungeonTrap, type Beast, type Figure, type ThingLook } from "../../shared/dungeon.ts";
import { solidAt, type Square } from "../../shared/rulebook-map.ts";

/** Pixels of a square in the pictures. */
export const TILE = 32;
const Q = 16;
/** How many quarters of a square the bricks of a wall are high. */
const FACE = 4;
const DARK = "#07080c";

/** Where each thing is on public/dungeon/things.png: left, top, width, height. */
const THINGS: Record<Exclude<ThingLook, "stairs"> | "chest-open" | "tomb-open" | "wire" | "plate" | "rubble", [number, number, number, number]> = {
  chest: [0, 0, 28, 24],
  "chest-open": [29, 0, 28, 32],
  tomb: [58, 0, 49, 35],
  "tomb-open": [108, 0, 49, 35],
  pots: [158, 0, 40, 44],
  bones: [199, 0, 52, 36],
  mound: [0, 45, 56, 32],
  statue: [57, 45, 24, 58],
  lectern: [82, 45, 24, 35],
  brazier: [107, 45, 24, 35],
  blood: [132, 45, 38, 28],
  wire: [0, 104, 2, 21],
  plate: [3, 104, 28, 27],
  rubble: [32, 104, 58, 35],
  crates: [0, 140, 57, 63],
  sacks: [58, 140, 39, 63],
  mushrooms: [98, 140, 31, 60],
  campfire: [130, 140, 40, 31],
};

/** Whoever can be drawn: somebody of the party, or an enemy. */
export type Look = Figure | Beast;
const isBeast = (look: Look): look is Beast => (BEASTS as readonly string[]).includes(look);

/** The sheets by their names: the ground, the things, and everyone who is down there. */
export type Pictures = Readonly<Record<string, HTMLImageElement>>;

const load = (name: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`The picture ${name} could not be loaded.`));
    img.src = `/dungeon/${name}.png`;
  });

/** The sheet a dungeon's floor, walls and doors are on. */
export const stoneOf = (d: Dungeon): DungeonStone => d.stone ?? "crypt";

/** Everything that is needed to draw these people. `fights`: as they strike and fall, too. */
export async function loadPictures(d: Dungeon, looks: readonly Look[], fights = false): Promise<Pictures> {
  const names = [stoneOf(d), "things", ...new Set(looks.flatMap((l) => (fights && !isBeast(l) ? [l, `${l}-fight`] : [l])))];
  return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await load(n)] as const)));
}

function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  [c.width, c.height] = [w, h];
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

/** The floor and the walls, as one picture. Doors are drawn over it: they change. */
export function paintGround(d: Dungeon, tiles: HTMLImageElement): HTMLCanvasElement {
  const [canvas, g] = sheet(d.wide * TILE, d.high * TILE);
  const plan = wallsOf(d);
  const floor = (qx: number, qy: number): boolean => !solidAt(plan, { x: Math.floor(qx / 2), y: Math.floor(qy / 2) });
  const face = (qx: number, qy: number): boolean => {
    if (floor(qx, qy)) return false;
    for (let n = 1; n <= FACE; n++) if (floor(qx, qy + n)) return true;
    return false;
  };
  const open = (qx: number, qy: number): boolean => floor(qx, qy) || face(qx, qy);
  const put = (sx: number, sy: number, qx: number, qy: number): void => g.drawImage(tiles, sx, sy, Q, Q, qx * Q, qy * Q, Q, Q);
  g.fillStyle = DARK;
  g.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < d.high * 2; y++) {
    for (let x = 0; x < d.wide * 2; x++) {
      if (floor(x, y)) put((x % 8) * Q, (y % 4) * Q, x, y);
      else if (face(x, y)) {
        let down = 1;
        while (!floor(x, y + down)) down++;
        put((x % 5) * Q, 64 + (FACE - down) * Q, x, y);
      } else if (open(x, y - 1)) put(160 + (x % 6) * Q, 0, x, y);
      else if (open(x + 1, y)) put(128, (y % 3) * Q, x, y);
      else if (open(x - 1, y)) put(144, (y % 3) * Q, x, y);
      else if (open(x + 1, y - 1)) put(160, 16, x, y);
      else if (open(x - 1, y - 1)) put(176, 16, x, y);
    }
  }
  for (const t of d.torches) g.drawImage(tiles, 80, 64, TILE, FACE * Q, t.x * TILE, (t.y + 1) * TILE - FACE * Q, TILE, FACE * Q);
  // Floor right under a wall, or beside one, lies in its shadow.
  for (let y = 0; y < d.high * 2; y++) {
    for (let x = 0; x < d.wide * 2; x++) {
      if (!floor(x, y)) continue;
      const shade = (x0: number, y0: number, x1: number, y1: number, dark: number): void => {
        const s = g.createLinearGradient(x0, y0, x1, y1);
        s.addColorStop(0, `rgba(8,10,18,${dark})`);
        s.addColorStop(1, "rgba(8,10,18,0)");
        g.fillStyle = s;
        g.fillRect(x * Q, y * Q, Q, Q);
      };
      if (!floor(x, y - 1)) shade(0, y * Q, 0, (y + 1) * Q, 0.55);
      if (!floor(x - 1, y)) shade(x * Q, 0, (x + 1) * Q, 0, 0.35);
      if (!floor(x + 1, y)) shade((x + 1) * Q, 0, x * Q, 0, 0.35);
    }
  }
  return canvas;
}

/** How bright each quarter of a square is: 1 where the party is, less where it has been, 0 where it never was. */
export function lightOf(d: Dungeon, run: Pick<DungeonRun, "rooms" | "open">, here: string | undefined): Float32Array {
  const [w, h] = [d.wide * 2, d.high * 2];
  const out = new Float32Array(w * h);
  const lay = (b: { x: number; y: number; w: number; h: number }, up: number, round: number, bright: number): void => {
    for (let y = Math.max(0, b.y * 2 - up); y < Math.min(h, (b.y + b.h) * 2 + round); y++) {
      for (let x = Math.max(0, b.x * 2 - round); x < Math.min(w, (b.x + b.w) * 2 + round); x++) out[y * w + x] = Math.max(out[y * w + x]!, bright);
    }
  };
  const seen = (id: string): boolean => run.rooms.includes(id);
  for (const r of d.rooms) if (seen(r.id)) lay(r, FACE, 1, r.id === here ? 1 : 0.5);
  for (const way of d.ways) {
    if (way.door && !run.open.includes(way.door)) continue;
    if (!way.joins.some(seen)) continue;
    const bright = way.joins.includes(here ?? "") || !here ? 0.8 : 0.45;
    // A way that runs across shows its bricks above it. One that runs up lies between two walls.
    lay(way, way.w > way.h ? FACE : 0, 1, bright);
  }
  return out;
}

/** The dark, as a picture of one pixel to a quarter of a square. Drawn larger and smoothed, its edges are soft. */
export function paintDark(d: Dungeon, light: Float32Array): HTMLCanvasElement {
  const [canvas, g] = sheet(d.wide * 2, d.high * 2);
  const data = g.createImageData(canvas.width, canvas.height);
  light.forEach((v, i) => data.data.set([7, 8, 12, Math.round(255 * (1 - v))], i * 4));
  g.putImageData(data, 0, 0);
  return canvas;
}

/** Somebody on the map, as they are just now. `x` and `y` are in squares and need not be whole while they walk. */
export interface Walker {
  personId: number;
  look: Look;
  x: number;
  y: number;
  /** 0 to us, 1 to the right, 2 away, 3 to the left: the rows of a figure's sheet. */
  facing: 0 | 1 | 2 | 3;
  walking: boolean;
  /** What they are in the middle of in a fight, and how far into it, from 0 to 1. Whoever fell stays at 1. */
  does?: { what: "strike" | "fall"; part: number };
}

/** How many pictures a walk, a blow and a fall have. */
const STEPS = 6;
/** The largest of them, and whatever goes on four legs, need more room on their sheet. */
const BROAD: readonly Look[] = ["ogre", "wolf", "spider"];
/** Which picture of which sheet somebody is just now: its name, its column and row, how large its cells are, and how far down in one the feet are. */
function pictureOf(w: Walker, ms: number): { sheet: string; col: number; row: number; cell: number; foot: number } {
  const beast = isBeast(w.look);
  const room = BROAD.includes(w.look) ? { cell: 96, foot: 87 } : { cell: 80, foot: 71 };
  if (w.does) {
    const col = Math.min(STEPS - 1, Math.floor(w.does.part * STEPS));
    // An enemy has it all on one sheet, under its walk.
    const row = (beast ? 4 : 0) + (w.does.what === "fall" ? 4 : w.facing);
    return { sheet: beast ? w.look : `${w.look}-fight`, col, row, ...room };
  }
  const col = w.walking ? Math.floor(ms / 105) % STEPS : 0;
  return beast ? { sheet: w.look, col, row: w.facing, ...room } : { sheet: w.look, col, row: w.facing, cell: 64, foot: 59 };
}

export interface Frame {
  d: Dungeon;
  run: Pick<DungeonRun, "open" | "used" | "noticed" | "sprung" | "safe">;
  pictures: Pictures;
  ground: HTMLCanvasElement;
  dark: HTMLCanvasElement;
  light: Float32Array;
  walkers: readonly Walker[];
  /** What can be reached from here, lit round its foot. */
  near: Square[];
  /** Where the party is going. */
  goal: Square | null;
  ms: number;
  /** Nothing flickers. */
  still: boolean;
}

/** One frame, in the pixels of the pictures, moved and made larger by whoever calls. */
export function drawFrame(g: CanvasRenderingContext2D, f: Frame): void {
  const { d, pictures, run } = f;
  const tiles = pictures[stoneOf(d)]!;
  g.imageSmoothingEnabled = false;
  g.drawImage(f.ground, 0, 0);
  const door = (at: Square, which: number): void => g.drawImage(tiles, which * 40, 136, 34, 51, at.x * TILE - 1, (at.y + 1) * TILE - 51, 34, 51);
  for (const x of d.doors) door(x, run.open.includes(x.id) ? 1 : x.needs ? 2 : 0);

  for (const t of d.traps) if (!t.on && isKnown(run, t)) drawTrap(g, pictures.things!, t, run);
  const flat = d.things.filter((t) => t.flat);
  const standing: { foot: number; draw: () => void }[] = [];
  for (const t of [...flat, ...d.things.filter((x) => !x.flat)]) {
    if (t.look === "stairs") {
      door(t, 3);
      continue;
    }
    const used = run.used.includes(t.id);
    const [sx, sy, w, h] = THINGS[used && t.look === "chest" ? "chest-open" : used && t.look === "tomb" ? "tomb-open" : t.look];
    const mid = (t.x + (t.w ?? 1) / 2) * TILE;
    const foot = (t.y + 1) * TILE - 2;
    const draw = (): void => {
      if (!t.flat) shadow(g, mid, foot - 2, w * 0.5, 4);
      g.drawImage(pictures.things!, sx, sy, w, h, Math.round(mid - w / 2), Math.round(t.flat ? t.y * TILE + (TILE - h) / 2 : foot - h), w, h);
    };
    if (t.flat) draw();
    else standing.push({ foot, draw });
  }
  const pulse = f.still ? 0.5 : 0.5 + 0.5 * Math.sin(f.ms / 350);
  for (const s of f.near) ring(g, s, `rgba(255,214,120,${0.45 + 0.4 * pulse})`);
  if (f.goal) ring(g, f.goal, "rgba(190,225,255,0.8)");

  f.walkers.forEach((w) => {
    const wide = beastWide(w.look);
    const [mid, foot] = [(w.x + wide / 2) * TILE, (w.y + wide) * TILE - 5 * wide];
    const img = pictureOf(w, f.ms);
    const lies = w.does?.what === "fall" && w.does.part >= 1;
    standing.push({
      // Whoever lies there is stepped over.
      foot: lies ? foot - TILE / 2 : foot,
      draw: () => {
        const sheet = pictures[img.sheet];
        if (!sheet) return;
        if (!lies) shadow(g, mid, foot, wide > 1 ? 20 : 10, wide > 1 ? 7 : 4);
        g.drawImage(sheet, img.col * img.cell, img.row * img.cell, img.cell, img.cell, Math.round(mid - img.cell / 2), Math.round(foot - img.foot), img.cell, img.cell);
      },
    });
  });
  standing.sort((a, b) => a.foot - b.foot).forEach((s) => s.draw());

  // The chill of the place, then firelight, warm, over everything it falls on. Then the dark.
  g.fillStyle = "rgba(9,13,38,0.3)";
  g.fillRect(0, 0, d.wide * TILE, d.high * TILE);
  g.save();
  g.beginPath();
  g.rect(0, 0, d.wide * TILE, d.high * TILE);
  g.clip();
  g.globalCompositeOperation = "lighter";
  const lit = (x: number, y: number): number => f.light[Math.floor(y / Q) * d.wide * 2 + Math.floor(x / Q)] ?? 0;
  const glow = (x: number, y: number, r: number, strong: number, n: number): void => {
    const seen = lit(x, y);
    if (seen === 0) return;
    const a = strong * seen * (f.still ? 1 : 0.88 + 0.12 * Math.sin(f.ms / 90 + n * 1.7) * Math.sin(f.ms / 230 + n));
    const c = g.createRadialGradient(x, y, 0, x, y, r);
    c.addColorStop(0, `rgba(255,150,60,${a})`);
    c.addColorStop(0.35, `rgba(255,110,40,${a * 0.38})`);
    c.addColorStop(1, "rgba(255,90,20,0)");
    g.fillStyle = c;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  d.torches.forEach((t, i) => glow((t.x + 0.5) * TILE, (t.y + 1) * TILE - 46, 84, 0.62, i));
  d.things.filter((t) => t.look === "brazier" || t.look === "campfire").forEach((t, i) => glow((t.x + 0.5) * TILE, t.y * TILE + (t.look === "brazier" ? 4 : 14), 104, 0.62, i + 40));
  g.restore();
  g.imageSmoothingEnabled = true;
  g.drawImage(f.dark, 0, 0, d.wide * TILE, d.high * TILE);
  g.imageSmoothingEnabled = false;
}

/** A trap the party knows of, on the floor: a wire across the passage or what it brought down, or a loose slab. */
function drawTrap(g: CanvasRenderingContext2D, things: HTMLImageElement, t: DungeonTrap, run: Frame["run"]): void {
  const put = (look: "wire" | "plate" | "rubble", mid: number, over: number, high?: number): void => {
    const [sx, sy, w, h] = THINGS[look];
    // A wire goes from wall to wall, and is drawn twice as thick as it is so that it can be seen.
    const [broad, tall] = high ? [w * 2, high] : [w, h];
    g.drawImage(things, sx, sy, w, h, Math.round(mid - broad / 2), Math.round(over + (TILE - tall) / 2), broad, tall);
  };
  const [mid, top] = [(t.x + 0.5) * TILE, t.y * TILE];
  if (t.trap === "darts") put("plate", mid, top);
  else if (t.trap === "roof" && isLive(run, t)) put("wire", mid, top, TILE);
  else if (t.trap === "roof" && run.sprung.includes(t.id)) {
    const b = t.under ?? { ...t, w: 1, h: 1 };
    // One heap for about a square and a half of what came down.
    const heaps = Math.max(1, Math.round(b.w / 1.5));
    for (let i = 0; i < heaps; i++) put("rubble", (b.x + ((i + 0.5) * b.w) / heaps) * TILE, top);
  }
}

function shadow(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  g.fillStyle = "rgba(5,7,14,0.42)";
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

/** Four corners round a square. */
function ring(g: CanvasRenderingContext2D, s: Square, colour: string): void {
  const [x, y, e, l] = [s.x * TILE + 1, s.y * TILE + 1, TILE - 2, 7];
  g.fillStyle = colour;
  for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + e, y, -1, 1], [x, y + e, 1, -1], [x + e, y + e, -1, -1]] as const) {
    g.fillRect(Math.min(cx, cx + dx * l), Math.min(cy, cy + dy * 2), l, 2);
    g.fillRect(Math.min(cx, cx + dx * 2), Math.min(cy, cy + dy * l), 2, l);
  }
}

export const squaresLit = (d: Dungeon, id: string): Square[] => {
  const t = d.things.find((x) => x.id === id);
  const trap = d.traps.find((x) => x.id === id);
  if (trap) return trap.on ? squaresLit(d, trap.on) : [{ x: trap.x, y: trap.y }];
  return t ? squaresOfThing(t) : d.doors.filter((x) => x.id === id).map(({ x, y }) => ({ x, y }));
};
export const roomIdAt = (d: Dungeon, s: Square): string | undefined => roomAt(d, s)?.id;
