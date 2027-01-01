// The gate of the Underworld and the dog in front of it, drawn one pixel at a
// time into a small picture that the page then shows large. The pictures
// themselves are flat; the dark, the firelight, the fire, the shaking and the
// way it all melts at the end are made here.
//
// Nothing of it needs a graphics card, so there is no device it can fail on,
// only ones where it is slower (Opening.tsx ends it by the clock).

import { BARKS, closeness, dogFrame, lightAt, TIMES } from "./times.ts";

const DOG = 256;
const DOG_COLUMNS = 8;
/** The dog's paws end here in his frame. */
const PAWS = 251;
const EYES = [
  { x0: 46, x1: 76, y0: 46, y1: 74 },
  { x0: 104, x1: 160, y0: 36, y1: 60 },
  { x0: 190, x1: 222, y0: 46, y1: 76 },
];
/** Where sparks fly from as each head barks. */
const MOUTHS = [
  { x: 26, y: 92, out: -1 },
  { x: 132, y: 84, out: 0 },
  { x: 236, y: 92, out: 1 },
];

interface Place {
  width: number;
  height: number;
  /** The seam between the two doors. */
  seam: number;
  /** Where the doors meet the ground. */
  sill: number;
  /** Half the width of the doorway at each height, top down. */
  arch: readonly (readonly [y: number, half: number])[];
  /** Each fire's basket: left edge, right edge, rim and bottom. */
  baskets: readonly (readonly [x0: number, x1: number, rim: number, base: number])[];
  /** Where his paws stand. */
  ground: number;
}

/** One for a screen that lies, one for a screen that stands. */
export const WIDE: Place = {
  width: 688,
  height: 384,
  seam: 343,
  sill: 318,
  arch: [[62, 2], [65, 12], [72, 22], [80, 41], [100, 62], [120, 76], [140, 86], [160, 93], [175, 96], [318, 96]],
  baskets: [[135, 186, 262, 296], [500, 552, 262, 296]],
  ground: 374,
};
export const TALL: Place = {
  width: 384,
  height: 688,
  seam: 191,
  sill: 551,
  arch: [[174, 3], [180, 30], [200, 52], [220, 70], [240, 86], [260, 95], [280, 104], [300, 110], [320, 114], [551, 114]],
  baskets: [[-2, 51, 486, 526], [332, 385, 486, 526]],
  ground: 654,
};

export const placeFor = (width: number, height: number): Place => (width / height < 0.9 ? TALL : WIDE);

// ---- fire -----------------------------------------------------------------------------

/** From nothing, through red and orange, to nearly white. */
const FIRE: readonly (readonly [number, number, number])[] = (() => {
  const stops = [[0, 20, 4, 6], [6, 70, 10, 8], [14, 160, 28, 10], [22, 224, 84, 16], [29, 246, 158, 40], [34, 255, 220, 120], [36, 255, 246, 214]] as const;
  return Array.from({ length: 37 }, (_, i) => {
    const n = stops.findIndex((s) => s[0] >= i);
    const b = stops[n]!;
    const a = stops[Math.max(0, n - 1)]!;
    const k = b[0] === a[0] ? 0 : (i - a[0]) / (b[0] - a[0]);
    return [1, 2, 3].map((c) => Math.round(a[c]! + (b[c]! - a[c]!) * k)) as [number, number, number];
  });
})();

/** Fire as old games made it: each point takes its heat from the one below, a little cooler and a little to one side. */
class Fire {
  readonly heat: Uint8Array;
  private age = 0;
  readonly w: number;
  readonly h: number;
  /** How much is lost on the way up, in parts of a whole step. */
  private readonly loss: number;
  /** Whether it comes to a point, or stands as a wall. */
  private readonly pointed: boolean;
  constructor(w: number, h: number, loss: number, pointed: boolean) {
    this.w = w;
    this.h = h;
    this.loss = loss;
    this.pointed = pointed;
    this.heat = new Uint8Array(w * h);
  }
  step(fuel: number, wind: number): void {
    const { w, h, heat, loss } = this;
    const foot = (h - 1) * w;
    this.age++;
    for (let x = 0; x < w; x++) {
      // Thinner at the sides, so that it comes to a point.
      const side = this.pointed ? Math.min(1, (Math.min(x, w - 1 - x) / w) * 4) : 1;
      // The wide one burns in tongues, which wander.
      const tongue = this.pointed ? 1 : 0.8 + 0.2 * Math.sin(x * 0.21 + this.age * 0.05) * Math.sin(x * 0.09 - this.age * 0.031);
      heat[foot + x] = Math.min(36, Math.max(0, fuel * 38 * (0.3 + 0.7 * side) * tongue - Math.random() * 5));
    }
    for (let y = 1; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const from = heat[y * w + x]!;
        const to = x + Math.floor(Math.random() * 3) - 1 + Math.round(wind * Math.random() * 1.6);
        if (to < 0 || to >= w) continue;
        heat[(y - 1) * w + to] = Math.max(0, from - (Math.random() < loss ? 1 + Math.floor(Math.random() * 2) : 0));
      }
    }
  }
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  age: number;
}

// ---- the picture ------------------------------------------------------------------------

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16);
const STEPS = 7;

function pixelsOf(picture: HTMLImageElement): Uint8ClampedArray {
  const c = document.createElement("canvas");
  c.width = picture.naturalWidth;
  c.height = picture.naturalHeight;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No canvas to draw on.");
  ctx.drawImage(picture, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height).data;
}

const glows = (r: number, g: number, b: number): boolean => r > 120 && r > 1.9 * g && r > 1.9 * b;

export class Scene {
  /** Seconds since it began. */
  t = 0;
  /** Seconds since it began to melt, or null. */
  private melting: number | null = null;
  private readonly wall: Uint8ClampedArray;
  private readonly dog: Uint8ClampedArray;
  /** How much of each fire's light reaches each point, and of the light from the gate. */
  private readonly reach: [Float32Array, Float32Array, Float32Array];
  private readonly doorway: Int16Array;
  private readonly torches: Fire[];
  private readonly hell: Fire;
  private sparks: Spark[] = [];
  private barked = 0;
  private shake = 0;
  private wind = 0;
  private readonly small = document.createElement("canvas");
  private image: ImageData | null = null;
  private runs: Float32Array = new Float32Array(0);
  private beat = 0;

  private readonly canvas: HTMLCanvasElement;
  private readonly place: Place;

  constructor(canvas: HTMLCanvasElement, place: Place, wall: HTMLImageElement, dog: HTMLImageElement) {
    this.canvas = canvas;
    this.place = place;
    this.wall = pixelsOf(wall);
    this.dog = pixelsOf(dog);
    const { width: w, height: h, baskets, seam, sill, arch } = place;
    const from = (cx: number, cy: number, size: number, flat = 1): Float32Array => {
      const out = new Float32Array(w * h);
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) out[i] = 1 / (1 + ((x - cx) ** 2 + ((y - cy) * flat) ** 2) / (size * size));
      return out;
    };
    const [a, b] = baskets.map(([x0, x1, rim]) => from((x0 + x1) / 2, rim - 16, 92)) as [Float32Array, Float32Array];
    this.reach = [a, b, from(seam, sill, 120, 1.5)];
    this.doorway = new Int16Array(h).fill(-1);
    for (let y = arch[0]![0]; y <= sill; y++) {
      const n = Math.max(1, arch.findIndex((p) => p[0] >= y));
      const [y0, h0] = arch[n - 1]!;
      const [y1, h1] = arch[n]!;
      this.doorway[y] = Math.round(h0 + ((h1 - h0) * (y - y0)) / (y1 - y0));
    }
    this.torches = baskets.map(([x0, x1]) => new Fire(x1 - x0, 110, 0.24, true));
    const half = arch[arch.length - 1]![1];
    this.hell = new Fire(half + 2, Math.ceil((sill - arch[0]![0]) / 2) + 2, 0.085, false);
  }

  get over(): boolean {
    return this.melting !== null && this.melting > 1.05;
  }

  /** On to the front page, from wherever it is. */
  leave(): void {
    if (this.melting === null) this.melting = 0;
  }

  get leaving(): boolean {
    return this.melting !== null;
  }

  /** Fit the picture to a screen of this size. */
  lay(width: number, height: number, dense: number): void {
    const { place } = this;
    // A few pixels over on every side, for the shaking.
    const scale = Math.max(width / (place.width - 12), height / (place.height - 12));
    const w = Math.max(1, Math.min(place.width, Math.ceil(width / scale)));
    const h = Math.max(1, Math.min(place.height, Math.ceil(height / scale)));
    this.small.width = w;
    this.small.height = h;
    this.image = new ImageData(w, h);
    // Every pixel is first drawn as a whole number of the screen's own, and only then fitted.
    const up = Math.min(6, Math.max(1, Math.ceil(scale * dense)));
    this.canvas.width = w * up;
    this.canvas.height = h * up;
    const columns = Math.ceil(w / 2);
    this.runs = new Float32Array(columns);
    let lag = Math.random() * 15;
    for (let i = 0; i < columns; i++) {
      lag = Math.min(15, Math.max(0, lag + Math.floor(Math.random() * 3 - 1) * 1.6));
      this.runs[i] = lag / 15;
    }
  }

  step(dt: number): void {
    this.t += dt;
    if (this.melting !== null) this.melting += dt;
    else if (this.t >= TIMES.melt) this.melting = 0;
    const { place, t } = this;
    const dogX = place.seam - DOG / 2;
    const dogY = place.ground - PAWS;

    while (this.barked < BARKS.length && t >= BARKS[this.barked]!.at) {
      const bark = BARKS[this.barked++]!;
      this.shake = bark.shake;
      this.wind = bark.wind;
      for (const head of bark.heads) {
        const m = MOUTHS[head]!;
        for (let i = 0; i < 16; i++) this.spark(dogX + m.x, dogY + m.y, m.out * (30 + Math.random() * 90) + (Math.random() - 0.5) * 60, (Math.random() - 0.4) * 70, 0.3 + Math.random() * 0.5);
      }
      if (bark.at === TIMES.roar) {
        for (let i = 0; i < 130; i++) {
          const side = Math.random() - 0.5;
          this.spark(place.seam + side * 150, place.sill - Math.random() * 190, side * 420, -40 - Math.random() * 130, 0.6 + Math.random() * 0.9);
        }
      }
    }
    this.shake *= Math.exp(-dt * (t > TIMES.roar ? 1.6 : 7));
    this.wind *= Math.exp(-dt * 4);

    for (const s of this.sparks) {
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.exp(-dt * 2.2);
      s.vy += (-38 - s.vy) * Math.min(1, dt * 1.8);
    }
    this.sparks = this.sparks.filter((s) => s.age < s.life);

    // The fires move to a beat of their own, whatever the screen's.
    this.beat += dt * 40;
    const light = lightAt(t);
    for (; this.beat >= 1; this.beat--) {
      this.torches.forEach((fire, i) => {
        const lit = light.fires[i]!;
        // It shoots up as it catches.
        for (let n = lit > 1.1 ? 3 : 1; n > 0; n--) fire.step(lit === 0 ? 0 : Math.min(1, 0.8 + 0.3 * (lit - 1) + 0.4 * light.gate), this.wind);
        if (lit > 0 && Math.random() < 0.16) {
          const [x0, x1, rim] = place.baskets[i]!;
          this.spark(x0 + Math.random() * (x1 - x0), rim - 10, (Math.random() - 0.5) * 24 + this.wind * 60, -50 - Math.random() * 40, 0.7 + Math.random() * 0.9);
        }
      });
      // What burns behind the gate has burned all along.
      if (t > TIMES.wake) for (let n = 0; n < 2; n++) this.hell.step(1, 0);
    }
  }

  private spark(x: number, y: number, vx: number, vy: number, life: number): void {
    this.sparks.push({ x, y, vx, vy, life, age: 0 });
  }

  draw(): void {
    const { image, place, wall, dog, doorway, t } = this;
    if (!image) return;
    const { width: w, height: h, data: out } = image;
    const W = place.width;
    const light = lightAt(t);
    const shakeX = Math.round((Math.random() - 0.5) * 2 * this.shake);
    const shakeY = Math.round((Math.random() - 0.5) * 2 * this.shake);
    const left = Math.min(W - w, Math.max(0, Math.round(place.seam - w / 2) + shakeX));
    // Where the screen is less tall than the picture, the sky goes first.
    const top = Math.min(place.height - h, Math.max(0, place.height - 6 - h + shakeY));
    const flick = (n: number): number => 0.92 + 0.08 * Math.sin(t * 23 + n * 9) * Math.sin(t * 37 + n);
    const fireA = light.fires[0] * flick(1);
    const fireB = light.fires[1] * flick(2);
    const gate = light.gate * flick(3);
    const [reachA, reachB, reachG] = this.reach;
    const pulse = 0.85 + 0.15 * Math.sin(t * 5) + 0.35 * Math.min(1, this.shake / 4);
    // Until there is a fire, only what glows is seen.
    const night = 0.05 * light.seam + 0.1 * Math.min(1, light.fires[0]) + 0.1 * Math.min(1, light.fires[1]);

    const frame = dogFrame(t);
    const sheet = DOG * DOG_COLUMNS;
    const frameX = (frame % DOG_COLUMNS) * DOG;
    const frameY = Math.floor(frame / DOG_COLUMNS) * DOG;
    const dogX = place.seam - DOG / 2;
    const dogY = place.ground - PAWS;
    const solid = (x: number, y: number): boolean => x >= 0 && x < DOG && y >= 0 && y < DOG && dog[((frameY + y) * sheet + frameX + x) * 4 + 3]! > 0;
    // How much of its width each door still shows.
    const shut = Math.max(0.16, 1 - light.gate * 0.84);
    const hell = this.hell;
    const archTop = place.arch[0]![0];

    const melt = this.melting;
    const run = melt === null ? 0 : melt * 35;

    for (let sx = 0; sx < w; sx++) {
      const x = left + sx;
      // The picture runs down the screen in strips, each a moment after its neighbour.
      let drop = 0;
      if (melt !== null) {
        const since = run - this.runs[sx >> 1]! * 9;
        drop = since <= 0 ? 0 : Math.round(since < 5 ? (since * since * h) / 900 : (25 * h) / 900 + ((since - 5) * h) / 17);
      }
      for (let sy = 0; sy < h; sy++) {
        const o = (sy * w + sx) * 4;
        if (sy < drop) {
          out[o + 3] = 0;
          continue;
        }
        const y = top + sy - drop;
        const i = y * W + x;
        const grain = BAYER[(sy & 3) * 4 + (sx & 3)]!;
        let r = 0;
        let g = 0;
        let b = 0;

        const dx = x - dogX;
        const dy = y - dogY;
        if (solid(dx, dy)) {
          // ---- the dog
          const d = ((frameY + dy) * sheet + frameX + dx) * 4;
          const dr = dog[d]!;
          const dg = dog[d + 1]!;
          const db = dog[d + 2]!;
          if (glows(dr, dg, db)) {
            let lit = light.embers * pulse;
            for (let e = 0; e < 3; e++) {
              const eye = EYES[e]!;
              if (dx >= eye.x0 && dx <= eye.x1 && dy >= eye.y0 && dy <= eye.y1) lit = Math.max(lit, light.eyes[e]! * 1.15);
            }
            r = dr * lit;
            g = dg * lit;
            b = db * lit;
          } else {
            const fire = Math.floor((fireA * reachA[i]! + fireB * reachB[i]!) * 1.5 * STEPS + grain) / STEPS;
            r = dr * (night * 1.3 + 1.5 * fire);
            g = dg * (night * 1.3 + 1.05 * fire);
            b = db * (night * 1.5 + 0.8 * fire);
            // Light catches his edges: from each fire on its own side, and from the gate all round.
            const edgeA = !solid(dx - 1, dy) || !solid(dx - 2, dy);
            const edgeB = !solid(dx + 1, dy) || !solid(dx + 2, dy);
            const rim = (edgeA ? fireA * reachA[i]! * 1.5 : 0) + (edgeB ? fireB * reachB[i]! * 1.5 : 0) + (gate > 0 && (edgeA || edgeB || !solid(dx, dy - 1) || !solid(dx, dy - 2)) ? gate * 1.2 : 0);
            if (rim > 0) {
              const k = Math.min(1, Math.floor(rim * 5 + grain) / 5);
              r += 190 * k;
              g += 74 * k;
              b += 18 * k;
            }
          }
        } else {
          // ---- the gate and the walls
          const half = doorway[y]!;
          const off = x - place.seam;
          const reachOfDoor = half < 0 ? -1 : half;
          let from = i * 4;
          let hot = false;
          if (gate > 0 && reachOfDoor >= 0 && Math.abs(off) <= reachOfDoor) {
            // Each door is drawn in towards its hinge as it swings; between them is what was behind.
            const wide = place.arch[place.arch.length - 1]![1];
            const fromHinge = wide - Math.abs(off);
            if (fromHinge <= wide * shut) from = (y * W + place.seam + Math.sign(off) * Math.max(3, Math.round(wide - fromHinge / shut))) * 4;
            else {
              hot = true;
              const fx = Math.min(hell.w - 1, (off + wide + 2) >> 1);
              const fy = Math.min(hell.h - 1, (y - archTop) >> 1);
              const c = FIRE[Math.max(7, hell.heat[fy * hell.w + fx]!)]!;
              r = c[0];
              g = c[1];
              b = c[2];
            }
          }
          if (!hot) {
            const wr = wall[from]!;
            const wg = wall[from + 1]!;
            const wb = wall[from + 2]!;
            const red = wr > 1.5 * wb && wr > 1.5 * wg && wr > 40;
            const fire = Math.floor((fireA * reachA[i]! + fireB * reachB[i]!) * 1.35 * STEPS + grain) / STEPS;
            const open = gate === 0 ? 0 : Math.floor(gate * reachG[i]! * 2.2 * STEPS + grain) / STEPS;
            const seam = red ? light.seam * (0.9 + 0.1 * pulse) : 0;
            r = wr * (Math.max(night, seam) + 1.55 * fire + 2.6 * open) + 26 * open;
            g = wg * (Math.max(night, seam) + 0.98 * fire + 1.1 * open);
            b = wb * (Math.max(night * 1.3, seam) + 0.66 * fire + 0.5 * open);
            // He stands on the ground: it is darker under him.
            if (y > place.ground - 16) {
              const s = ((x - place.seam) / 118) ** 2 + ((y - place.ground + 2) / 13) ** 2;
              if (s < 1 && grain > s * s) {
                r *= 0.35;
                g *= 0.35;
                b *= 0.35;
              }
            }
          }
          // ---- the fires in their baskets: behind the bars, over the rim
          for (let n = 0; n < 2; n++) {
            const [x0, x1, rim, base] = place.baskets[n]!;
            if (x < x0 || x >= x1) continue;
            const fire = this.torches[n]!;
            const fy = fire.h - (base - y);
            if (fy < 0 || fy >= fire.h) continue;
            const heat = fire.heat[fy * fire.w + x - x0]!;
            if (heat < 5) continue;
            if (y > rim && wall[i * 4]! + wall[i * 4 + 1]! + wall[i * 4 + 2]! > 84) continue;
            const c = FIRE[heat]!;
            r = c[0];
            g = c[1];
            b = c[2];
          }
        }
        out[o] = r;
        out[o + 1] = g;
        out[o + 2] = b;
        out[o + 3] = 255;
      }
    }

    if (melt === null) {
      for (const s of this.sparks) {
        const sx = Math.round(s.x) - left;
        const sy = Math.round(s.y) - top;
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
        const c = FIRE[Math.round(36 - 20 * (s.age / s.life))]!;
        const o = (sy * w + sx) * 4;
        out[o] = c[0];
        out[o + 1] = c[1];
        out[o + 2] = c[2];
      }
    }

    const small = this.small.getContext("2d");
    const big = this.canvas.getContext("2d");
    if (!small || !big) throw new Error("No canvas to draw on.");
    small.putImageData(image, 0, 0);
    big.imageSmoothingEnabled = false;
    big.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // In the dark it is close to his faces; by the time there is light it has drawn back.
    const near = Math.min(closeness(t), Math.max(1, w / 184));
    const midY = Math.min(h, Math.max(0, dogY + 62 - top));
    big.drawImage(this.small, (w / 2) * (1 - 1 / near), midY * (1 - 1 / near), w / near, h / near, 0, 0, this.canvas.width, this.canvas.height);
  }
}
