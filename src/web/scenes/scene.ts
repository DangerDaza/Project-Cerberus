// A moving scene behind the story, one square of pixel art at a time. Pure:
// it is handed a decoded sheet and a size, and answers the colours of every
// square at a moment. SceneBehind.tsx puts them on the page.
//
// The fire is drawn, frame by frame. Its light is not: each square of the wall
// moves up or down the picture's own colours as the fire does, and a fixed
// weave settles the squares that fall between two of them. So no colour is ever
// on the screen that is not in the picture.

/** What a scene is made of. Places are in squares of its picture. */
export interface Scene {
  /** The picture's colours, dark to light. */
  colours: readonly number[];
  /** How many of them, from the dark end, are things that light falls on. The rest are fire. */
  lit: number;
  /** The place itself: at the sheet's top left, this large. */
  width: number;
  height: number;
  /** What stands in front at each side: where it is on the sheet, its width, and where its fire is, across from its own left. */
  sides: readonly [Side, Side];
  /** The fires' frames: `count` of them, `size` squares each way, one row of the sheet for each side. */
  fire: { top: number; size: number; count: number; /** The fire's middle and top in a frame. */ x: number; y: number };
  /** Where each side's fire burns, down from the top. */
  fireY: number;
  /** Small fires far away, in the place itself. */
  far: readonly (readonly [x: number, y: number])[];
  /** Places dark enough for something to look out of. */
  eyes: readonly (readonly [x: number, y: number])[];
  eyeColours: readonly [number, number];
}

interface Side {
  sheetX: number;
  width: number;
  fireX: number;
  /** Where its frames begin, across from its own left. */
  framesX: number;
}

export const DUNGEON: Scene = {
  colours: [
    0x050212, 0x0b051a, 0x110822, 0x180d29, 0x1d1032, 0x251639, 0x322046, 0x351f39, 0x41263e, 0x3f2745, 0x4e2c40, 0x563245, 0x5e3443, 0x67363f, 0x79403f, 0x93483a, 0xae5236, 0xce6232,
    0xf97f2f, 0xf04b23, 0xfcda69, 0xfdfcee,
  ],
  lit: 19,
  width: 688,
  height: 384,
  sides: [
    { sheetX: 688, width: 128, fireX: 74, framesX: 44 },
    { sheetX: 816, width: 128, fireX: 54, framesX: 20 },
  ],
  fire: { top: 384, size: 64, count: 16, x: 30, y: 92 },
  fireY: 130,
  far: [
    [316, 235],
    [372, 235],
  ],
  eyes: [
    [338, 256],
    [349, 247],
  ],
  eyeColours: [0x58c8ff, 0xb070ff],
};

/** The sheet as colour numbers, one to a square, and 255 where there is nothing. */
export function readSheet(scene: Scene, rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  const known = new Map<number, number>();
  for (let i = 0; i < out.length; i++) {
    const p = i * 4;
    if (rgba[p + 3]! < 128) {
      out[i] = 255;
      continue;
    }
    const c = (rgba[p]! << 16) | (rgba[p + 1]! << 8) | rgba[p + 2]!;
    let n = known.get(c);
    if (n === undefined) {
      // A browser that blurs what a page may read of a picture is a shade out: the nearest colour is the one.
      let best = Infinity;
      n = 0;
      scene.colours.forEach((k, j) => {
        const d = ((k >> 16) - (c >> 16)) ** 2 + (((k >> 8) & 255) - ((c >> 8) & 255)) ** 2 + ((k & 255) - (c & 255)) ** 2;
        if (d < best) [best, n] = [d, j];
      });
      known.set(c, n!);
    }
    out[i] = n!;
  }
  return out;
}

const WEAVE = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16);
/** Pictures in a second. */
export const PACE = 12;

/** A number from 0 to 1 that is always the same for the same n. */
const chance = (n: number): number => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/** How a fire's light stands at a moment: about 0, now and then well under. */
function flicker(t: number, seed: number): number {
  const at = t * 7 + seed * 31;
  const i = Math.floor(at);
  const x = at - i;
  const rough = chance(i + seed * 97) * (1 - x) + chance(i + 1 + seed * 97) * x;
  return 0.35 * Math.sin(t * 2.1 + seed * 4) + (rough - 0.5) * 1.5;
}

interface Spark {
  born: number;
  x: number;
  y: number;
  sway: number;
  life: number;
}

/** One scene at one size. */
export class Painter {
  readonly width: number;
  readonly height: number;
  private readonly scene: Scene;
  private readonly sheet: Uint8Array;
  private readonly still: Uint8Array;
  private readonly rgba: Uint32Array;
  /** The squares some fire's light reaches, and how strongly each fire does. */
  private readonly reach: Uint32Array;
  private readonly light: Float32Array[];
  private readonly top: number;
  private readonly left: number;
  private readonly sideX: readonly [number, number];

  /** `gutter` is the room beside the story's words, in squares: each side's fire stands in the middle of it, or half out of sight where there is none. */
  constructor(scene: Scene, sheet: Uint8Array, width: number, height: number, gutter: number) {
    this.scene = scene;
    this.sheet = sheet;
    this.width = width;
    this.height = height;
    // Where there is less height than the picture has, more is lost of the vault than of the floor.
    this.top = Math.round((scene.height - height) * 0.55);
    this.left = Math.round((scene.width - width) / 2);
    const [l, r] = scene.sides;
    const at = Math.round(Math.min(gutter < 20 ? 1 : gutter / 2, width / 2 - 40));
    this.sideX = [at - l.fireX, width - at - r.fireX];
    this.rgba = Uint32Array.from(scene.colours, pack);
    this.still = this.compose();

    const fires = [
      [this.sideX[0] + l.fireX, scene.fireY - this.top, 120, 2.3],
      [this.sideX[1] + r.fireX, scene.fireY - this.top, 120, 2.3],
      ...scene.far.map(([x, y]) => [x - this.left, y - this.top, 20, 1.8]),
    ] as [number, number, number, number][];
    const reach: number[] = [];
    const light = fires.map((): number[] => []);
    for (let i = 0; i < this.still.length; i++) {
      if (this.still[i]! >= scene.lit || this.still[i] === 0) continue;
      const x = i % width;
      const y = Math.floor(i / width);
      const each = fires.map(([fx, fy, far, strong]) => strong * Math.max(0, 1 - Math.hypot(x - fx, (y - fy) * 0.8) / far));
      if (each.every((v) => v < 0.04)) continue;
      reach.push(i);
      each.forEach((v, n) => light[n]!.push(v));
    }
    this.reach = Uint32Array.from(reach);
    this.light = light.map((l2) => Float32Array.from(l2));
  }

  private of(x: number, y: number): number {
    return this.sheet[y * SHEET + x]!;
  }

  /** The place and what stands in front of it, as they are without any fire moving. */
  private compose(): Uint8Array {
    const { scene, width, height } = this;
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      const sy = fold(y + this.top, scene.height);
      for (let x = 0; x < width; x++) {
        let n = this.of(fold(x + this.left, scene.width), sy);
        scene.sides.forEach((side, s) => {
          let sx = x - this.sideX[s]!;
          // Further out than it was drawn, its wall goes on.
          if (s === 0 && sx < 0) sx = -1 - sx;
          if (s === 1 && sx >= side.width) sx = 2 * side.width - 1 - sx;
          if (sx < 0 || sx >= side.width) return;
          const c = this.of(side.sheetX + sx, sy);
          if (c !== 255) n = c;
        });
        out[y * width + x] = n;
      }
    }
    return out;
  }

  /** Every square at `t` seconds. `into` is as long as the scene has squares. */
  paint(t: number, into: Uint32Array): void {
    const { scene, still, rgba, width } = this;
    for (let i = 0; i < still.length; i++) into[i] = rgba[still[i]!]!;
    const level = this.light.map((_, n) => flicker(t, n + 1));
    for (let k = 0; k < this.reach.length; k++) {
      const i = this.reach[k]!;
      let by = 0;
      for (let n = 0; n < level.length; n++) by += this.light[n]![k]! * level[n]!;
      const weave = WEAVE[(Math.floor(i / width) & 3) * 4 + ((i % width) & 3)]!;
      // Woven only where two of the picture's colours meet, or a whole wall would look like cloth.
      const up = Math.round(by + (weave - 0.5) * 0.3);
      if (up !== 0) into[i] = rgba[Math.max(0, Math.min(scene.lit - 1, still[i]! + up))]!;
    }
    const tick = Math.floor(t * PACE);
    this.fires(tick, into);
    this.farFires(tick, into);
    this.sparks(t, into);
    this.eyes(t, into);
  }

  private dot(x: number, y: number, colour: number, into: Uint32Array): void {
    if (x >= 0 && x < this.width && y >= 0 && y < this.height) into[y * this.width + x] = colour;
  }

  private fires(tick: number, into: Uint32Array): void {
    const { fire, sides } = this.scene;
    sides.forEach((side, s) => {
      // The two never burn in step.
      const frame = (tick + s * 7) % fire.count;
      for (let y = 0; y < fire.size; y++) {
        for (let x = 0; x < fire.size; x++) {
          const c = this.of(frame * fire.size + x, fire.top + s * fire.size + y);
          if (c !== 255) this.dot(this.sideX[s]! + side.framesX + x, fire.y + y - this.top, this.rgba[c]!, into);
        }
      }
    });
  }

  private farFires(tick: number, into: Uint32Array): void {
    const last = this.rgba.length - 1;
    this.scene.far.forEach(([x, y], n) => {
      const tall = Math.floor(chance(Math.floor(tick / 2) + n * 50) * 3);
      const lean = chance(Math.floor(tick / 3) + n * 70) > 0.5 ? 1 : 0;
      for (let k = 0; k <= tall; k++) this.dot(x - this.left + lean, y - this.top - 4 - k, this.rgba[k === tall ? last - 2 : last - 3]!, into);
    });
  }

  /** Sparks go up from both fires, cool as they climb, and are gone. */
  private sparks(t: number, into: Uint32Array): void {
    const { scene } = this;
    const cooling = [scene.lit, scene.lit - 1, scene.lit - 2, scene.lit - 3, scene.lit - 4, scene.lit - 6];
    scene.sides.forEach((side, s) => {
      for (let n = 0; n < 7; n++) {
        const spark = this.spark(t, s * 20 + n, this.sideX[s]! + side.fireX);
        const age = (t - spark.born) / spark.life;
        if (age < 0 || age >= 1) continue;
        const y = spark.y - age * spark.life * 17;
        const x = spark.x + Math.sin(age * 7 + spark.sway) * (2 + age * 7);
        this.dot(Math.round(x), Math.round(y), this.rgba[cooling[Math.floor(age * cooling.length)]!]!, into);
      }
    });
  }

  private spark(t: number, n: number, x: number): Spark {
    const every = 3.1 + chance(n) * 2.6;
    const turn = Math.floor(t / every + chance(n + 500));
    const c = (k: number): number => chance(n * 13 + turn * 7 + k);
    return { born: (turn - chance(n + 500)) * every + c(1) * 0.8, x: x + (c(2) - 0.5) * 12, y: this.scene.fireY - 24 - this.top, sway: c(3) * 6, life: 1.4 + c(4) * 1.9 };
  }

  /** Now and then something looks out of the dark, blinks, and is not there. */
  private eyes(t: number, into: Uint32Array): void {
    const { eyes, eyeColours } = this.scene;
    const every = 17;
    const turn = Math.floor(t / every);
    const at = t - turn * every - 6;
    if (at < 0 || at > 5.5 || (at > 2.2 && at < 2.4) || (at > 2.7 && at < 2.85)) return;
    const [x, y] = eyes[Math.floor(chance(turn) * eyes.length)]!;
    const colour = pack(eyeColours[Math.floor(chance(turn + 40) * 2)]!);
    for (const dx of [0, 1, 5, 6]) this.dot(x - this.left + dx, y - this.top, colour, into);
  }
}

/** How wide every scene's sheet is. */
export const SHEET = 1024;

/** Past an edge the picture goes on as in a mirror. */
function fold(n: number, size: number): number {
  const m = ((n % (2 * size)) + 2 * size) % (2 * size);
  return m < size ? m : 2 * size - 1 - m;
}

/** A colour as a canvas keeps it: red in the lowest byte. */
const pack = (c: number): number => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0;

/**
 * How many of the page's pixels one square takes: a whole number of the
 * screen's own, so that every square is the same size, and enough of them for
 * the picture to reach from top to bottom.
 */
export const squareFor = (height: number, scene: Scene, ratio: number): number => Math.ceil((height * ratio) / scene.height - 0.02) / ratio;
