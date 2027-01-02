// What moves in the smoke, and when. shader.ts draws one moment of it; this
// decides which moment.
//
// Three ways of moving. A `Track` goes from where it is to somewhere else in a
// set time, for what is staged: the smoke coming in, a card burning. A `Spring`
// runs after something and is late, for light that follows what you look at.
// And the demon is drawn, so it goes frame by frame (`Shot`).
//
// Time is handed in, so a test or a picture can ask for any moment.

import { FRAGMENT, VERTEX } from "./shader.ts";

export type Ease = (x: number) => number;
const soft: Ease = (x) => x * x * (3 - 2 * x);
const out: Ease = (x) => 1 - (1 - x) ** 3;
const into: Ease = (x) => x * x * x;

class Track {
  value: number;
  private plan: { at: number; for: number; to: number; ease: Ease; from?: number }[] = [];
  constructor(value: number) {
    this.value = value;
  }
  to(to: number, at: number, seconds: number, ease: Ease = soft): this {
    this.plan.push({ at, for: seconds, to, ease });
    return this;
  }
  clear(): this {
    this.plan = [];
    return this;
  }
  step(now: number): void {
    while (this.plan.length > 0) {
      const p = this.plan[0]!;
      if (now < p.at) return;
      p.from ??= this.value;
      const x = p.for <= 0 ? 1 : Math.min(1, (now - p.at) / p.for);
      this.value = p.from + (p.to - p.from) * p.ease(x);
      if (x < 1) return;
      this.plan.shift();
    }
  }
}

class Spring {
  value: number;
  target: number;
  private speed = 0;
  private readonly stiff: number;
  private readonly damp: number;
  constructor(value: number, stiff: number, damp: number) {
    this.stiff = stiff;
    this.damp = damp;
    this.value = value;
    this.target = value;
  }
  step(dt: number): void {
    // Small steps, so that a slow frame cannot throw it.
    for (let left = dt; left > 0; left -= 1 / 120) {
      const d = Math.min(left, 1 / 120);
      this.speed += ((this.target - this.value) * this.stiff - this.speed * this.damp) * d;
      this.value += this.speed * d;
    }
  }
}

/** A box on the screen, in the page's pixels, from its top left. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Colour = readonly [number, number, number];

/** How long each part takes, in seconds. The screen's own words keep to the same numbers. */
export const TIMES = {
  /** From nothing to a screen full of smoke. */
  smoke: 2.6,
  /** When the two offers can be read. */
  offers: 5.4,
  /** From the choice to the price. */
  price: 2.9,
  /** From the last press to the story. */
  leave: 2.1,
} as const;

// ---- the demon's frames ----

/** demon.png is eight frames across, each this many squares a side. */
const FRAME = 256;
const ACROSS = 8;
/** Where its hands are in a frame: the offers hang from them. */
const HANDS = 234;
/** And where its chin is once it has come close: the price is written under that. */
const CHIN = 214;

/** Where each run of frames begins in demon.png. */
const WRAP = 0; // 13: arms out, arms crossed, shut in its wings
const IDLE = 13; // 10: breathing, the last as the first
const LEFT = 23; // 5: its right hand comes up, on the left of the screen
const RIGHT = 28; // 6
const GRIN = 34; // 12: draws back, comes close, and the last five are the grin

/** Its eyes in every frame, across and down, and how much they light. Shut is 0. */
const EYES: readonly (readonly [number, number, number])[] = [
  [128, 65, 1], [127, 65, 1], [129, 67, 0.9], [128, 72, 0.3], [126, 76, 0], [128, 85, 0], [128, 85, 0], [128, 85, 0], [128, 85, 0], [128, 85, 0], [128, 85, 0], [128, 85, 0], [128, 85, 0],
  [128, 65, 1], [126, 65, 1], [127, 65, 1], [128, 65, 1], [129, 65, 1], [127, 65, 1], [128, 66, 1], [127, 66, 1], [127, 65, 1], [128, 65, 1],
  [123, 70, 1], [122, 73, 1], [122, 73, 1], [121, 73, 1], [122, 73, 1],
  [134, 69, 1], [138, 72, 1], [138, 72, 1], [133, 72, 1], [132, 72, 1], [132, 72, 1],
  [128, 65, 1], [129, 65, 1], [126, 65, 0.8], [129, 72, 0.6], [127, 85, 1.3], [127, 107, 1.6], [128, 150, 2.1], [128, 165, 2.4], [128, 165, 2.4], [127, 165, 2.4], [128, 165, 2.4], [127, 165, 2.4],
];

type Shot = readonly [frame: number, seconds: number];
const run = (from: number, to: number, each: number): Shot[] => {
  const shots: Shot[] = [];
  for (let f = from; f !== to; f += Math.sign(to - from)) shots.push([f, each]);
  return [...shots, [to, each]];
};

const OPENS: Shot[] = [[WRAP + 12, 0.1], ...run(WRAP + 11, WRAP + 8, 0.075), [WRAP + 6, 0.5], ...run(WRAP + 4, WRAP + 1, 0.085)];
const SHUTS: Shot[] = [...run(WRAP + 1, WRAP + 4, 0.06), [WRAP + 6, 0.12], ...run(WRAP + 8, WRAP + 12, 0.065)];
const BREATHES = run(IDLE, IDLE + 8, 0.14);
const GRINS = run(GRIN + 7, GRIN + 11, 0.13);

/** The same smoke every time: what is random in it is settled here. */
function noiseTexels(): Uint8Array {
  const n = 256;
  const v = new Uint8Array(n * n);
  let seed = 20261230;
  for (let i = 0; i < v.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    let x = seed;
    x = Math.imul(x ^ (x >>> 15), 2246822519);
    v[i] = (x ^ (x >>> 13)) >>> 24;
  }
  const at = (x: number, y: number): number => v[(y & 255) * n + (x & 255)]!;
  const out4 = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out4.set([at(x, y), at(x + 1, y), at(x, y + 1), at(x + 1, y + 1)], (y * n + x) * 4);
  return out4;
}

const NAMES = ["noiseTex", "demonTex", "size", "lamp", "unit", "time", "dusk", "spark", "cover", "hole", "light", "form", "stand", "near", "cell", "gaze", "cards", "card"] as const;
const linear = (c: Colour): [number, number, number] => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];

export class Stage {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly where = new Map<string, WebGLUniformLocation | null>();
  private readonly dusk: [number, number, number];
  private readonly spark: [number, number, number];
  private width = 1;
  private height = 1;
  /** The page's pixels to one square. */
  private square = 2;
  private boxes: Box[] = [];
  private now = 0;

  private readonly cover = new Track(0);
  private readonly hole = new Track(0);
  private readonly form = new Track(0);
  private readonly light = new Track(0);
  private readonly laugh = new Track(0);
  private readonly drawn = [new Track(0), new Track(0)] as const;
  private readonly burnt = [new Track(0), new Track(0)] as const;
  private readonly lit = [new Spring(0, 60, 13), new Spring(0, 60, 13)] as const;
  private readonly gaze = new Spring(0, 120, 16);

  private frame = WRAP + 12;
  private shots: Shot[] = [];
  private round: Shot[] = [];
  /** When the next frame is due. */
  private due = Infinity;
  /** What it does later, by when. */
  private later: { at: number; then: () => void }[] = [];
  private held: 0 | 1 | null = null;
  private ready = false;
  private settled = false;

  /** Throws when this device cannot draw it. The caller then shows the offers without. */
  constructor(canvas: HTMLCanvasElement, look: { dusk: Colour; spark: Colour; demon: TexImageSource }) {
    this.canvas = canvas;
    this.dusk = linear(look.dusk);
    this.spark = linear(look.spark);
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no webgl2");
    this.gl = gl;
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "program");
    gl.useProgram(program);
    for (const name of NAMES) this.where.set(name, gl.getUniformLocation(program, name));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const texture = (unit: number): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const how of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, how, gl.NEAREST);
      for (const how of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, how, gl.CLAMP_TO_EDGE);
    };
    texture(0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noiseTexels());
    texture(1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, look.demon);
    gl.uniform1i(this.where.get("noiseTex")!, 0);
    gl.uniform1i(this.where.get("demonTex")!, 1);
  }

  /** The screen, and where the two offers stand on it, in the page's pixels. They hang from its hands. */
  lay(width: number, height: number, boxes: Box[]): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.boxes = boxes;
    // One square of the demon is one of the smoke: as large as the room over the offers lets it be.
    this.square = Math.max(0.9, Math.min(this.top() / (HANDS + 4), this.width / 250));
    this.canvas.width = Math.ceil(this.width / this.square);
    this.canvas.height = Math.ceil(this.height / this.square);
    // A whole number of squares, so the last of them may hang over the edge.
    this.canvas.style.width = `${this.canvas.width * this.square}px`;
    this.canvas.style.height = `${this.canvas.height * this.square}px`;
    this.ready = true;
  }

  private top(): number {
    return this.boxes.length > 0 ? Math.min(...this.boxes.map((b) => b.y)) : this.height * 0.6;
  }

  // ---- the demon ----

  /** Goes through these frames once, and then round and round the others. */
  private play(once: Shot[], round: Shot[]): void {
    this.shots = [...once];
    this.round = round;
    this.due = this.now;
  }

  private turnFrames(): void {
    while (this.now >= this.due) {
      if (this.shots.length === 0) this.shots = [...this.round];
      const next = this.shots.shift();
      if (!next) {
        this.due = Infinity;
        return;
      }
      this.frame = next[0];
      this.due += next[1];
    }
  }

  private then(seconds: number, then: () => void): void {
    this.later.push({ at: this.now + seconds, then });
  }

  // ---- what happens ----

  /** The smoke comes in, and something is standing in it. */
  arrive(): void {
    const t = this.now;
    this.cover.to(0.34, t, 1.0, out).to(1, t + 0.9, TIMES.smoke - 0.9, soft);
    this.light.to(0.35, t + 1.2, 1.4).to(0.5, t + 2.6, 0.6).to(1.35, t + 3.2, 0.25, out).to(1, t + 3.5, 1.2);
    // Shut in its wings, first. Then it opens them, all at once.
    this.form.to(1, t + 1.6, 1.6, soft);
    this.then(3.2, () => this.play(OPENS, BREATHES));
    for (const i of [0, 1] as const) this.drawn[i].to(1, t + 4.45 + i * 0.16, 0.8, soft);
    this.then(4.6, () => {
      this.settled = true;
      if (this.held !== null) this.regard(this.held);
    });
  }

  /** Which offer you are looking at, if either. It holds that one out. */
  regard(i: 0 | 1 | null): void {
    const was = this.held;
    this.held = i;
    this.lit[0].target = i === 0 ? 1 : 0;
    this.lit[1].target = i === 1 ? 1 : 0;
    if (!this.settled || (was === i && this.frame >= LEFT)) return;
    if (i === 0) this.play(run(LEFT, LEFT + 4, 0.07), run(LEFT + 2, LEFT + 4, 0.2));
    else if (i === 1) this.play(run(RIGHT, RIGHT + 5, 0.06), run(RIGHT + 4, RIGHT + 5, 0.24));
    else if (this.frame >= LEFT) this.play(this.back(), BREATHES);
  }

  /** From a hand held out, to both down. */
  private back(): Shot[] {
    if (this.frame >= LEFT && this.frame < RIGHT) return run(this.frame, LEFT, 0.05);
    if (this.frame >= RIGHT && this.frame < GRIN) return run(this.frame, RIGHT, 0.045);
    return [];
  }

  /** One is taken. The other burns, and the demon comes close to say what it costs. */
  take(i: 0 | 1): void {
    const t = this.now;
    const j = i === 0 ? 1 : 0;
    this.settled = true;
    this.regard(i);
    this.settled = false;
    this.lit[i].target = 1.7;
    this.burnt[j].to(1, t + 0.15, 1.5, soft);
    this.burnt[i].to(1, t + 0.95, 1.2, soft);
    this.light.to(0.5, t + 0.9, 0.6).to(1.5, t + 1.75, 0.35, out).to(1.1, t + 2.2, 1.5);
    this.then(1.0, () => this.play([...this.back(), ...run(GRIN, GRIN + 3, 0.11), [GRIN + 3, 0.22], ...run(GRIN + 4, GRIN + 6, 0.06)], GRINS));
  }

  /** After the price is read it is still looking at you. Then it is not there, and its grin goes last. */
  leave(): void {
    const t = this.now;
    this.laugh.to(1, t, 0.12).to(0, t + 0.6, 0.45);
    this.form.clear().to(0, t + 0.3, 1.25, soft);
    this.light.clear().to(0, t + 0.5, 1.0);
    this.hole.to(0.35, t + 0.75, 0.5).to(5.5, t + 1.25, TIMES.leave - 1.25, into);
  }

  /** You said no. It shuts its wings, and the smoke goes back the way it came. */
  refused(): void {
    const t = this.now;
    this.play([...this.back(), ...SHUTS], []);
    this.held = null;
    this.settled = false;
    for (const i of [0, 1] as const) {
      this.lit[i].target = 0;
      this.burnt[i].to(1, t + i * 0.1, 0.7);
    }
    this.form.clear().to(0, t + 0.85, 0.7, into);
    this.light.clear().to(0, t + 0.7, 0.9);
    this.cover.clear().to(0, t + 0.9, TIMES.leave - 0.9, soft);
  }

  /** Everything as it stands once the offers are out, with nothing moving to get there. For whoever asked for less motion. */
  still(price: boolean): void {
    for (const x of [this.cover, this.form, this.light]) x.clear().value = 1;
    for (const x of this.drawn) x.clear().value = price ? 0 : 1;
    this.frame = price ? GRIN + 7 : IDLE;
    this.gaze.value = EYES[this.frame]![2];
  }

  /** Move on by so many seconds, and draw. */
  step(dt: number): void {
    const d = Math.min(dt, 0.1);
    this.now += d;
    const due = this.later.filter((x) => x.at <= this.now);
    this.later = this.later.filter((x) => x.at > this.now);
    for (const x of due) x.then();
    this.turnFrames();
    for (const x of [this.cover, this.hole, this.form, this.light, this.laugh, ...this.drawn, ...this.burnt]) x.step(this.now);
    this.gaze.target = EYES[this.frame]![2];
    for (const s of [this.gaze, ...this.lit]) s.step(d);
    if (this.ready) this.draw();
  }

  private draw(): void {
    const gl = this.gl;
    const k = 1 / this.square;
    const t = this.now;
    const middle = this.boxes.length > 1 ? (this.boxes[0]!.x + this.boxes[1]!.x + this.boxes[1]!.w) / 2 : this.width / 2;
    // A laugh shakes it by whole squares, as everything here goes.
    const shake = Math.round(Math.sin(t * 46) * 2 * this.laugh.value);
    // The last step it takes is a large one, where there is room for it.
    const close = this.frame >= GRIN + 6;
    const size = close && this.canvas.width >= 420 ? 2 : 1;
    const x = Math.round(middle * k - (FRAME / 2) * size);
    const y = Math.round(this.top() * k - (close ? CHIN : HANDS) * size) + shake;
    const eyes = EYES[this.frame]!;
    const cards: number[] = [];
    const card: number[] = [];
    for (const i of [0, 1] as const) {
      const b = this.boxes[i] ?? { x: middle, y: this.top(), w: 1, h: 1 };
      cards.push(Math.round((b.x + b.w / 2) * k), Math.round((b.y + b.h / 2) * k), Math.round((b.w / 2) * k), Math.round((b.h / 2) * k));
      card.push(this.drawn[i].value, this.burnt[i].value, this.lit[i].value);
    }
    const u = (name: (typeof NAMES)[number]): WebGLUniformLocation | null => this.where.get(name) ?? null;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(u("size"), this.canvas.width, this.canvas.height);
    gl.uniform2f(u("lamp"), x + (FRAME / 2) * size, y + (close ? 120 : 84) * size);
    gl.uniform1f(u("unit"), 168);
    gl.uniform1f(u("time"), t);
    // Light is added up as light, not as the numbers a screen is given.
    gl.uniform3f(u("dusk"), ...this.dusk);
    gl.uniform3f(u("spark"), ...this.spark);
    gl.uniform1f(u("cover"), this.cover.value);
    gl.uniform1f(u("hole"), this.hole.value);
    gl.uniform1f(u("form"), Math.max(0, Math.min(1, this.form.value)));
    gl.uniform1f(u("light"), this.light.value * (0.94 + 0.06 * Math.sin(t * 2.3) * Math.sin(t * 5.1)));
    gl.uniform3f(u("stand"), x, y, size);
    // Close to, its picture is cut off at the sides and the foot, and the smoke has to hide that.
    gl.uniform1f(u("near"), Math.max(0, Math.min(1, (this.frame - GRIN - 3) / 3)));
    gl.uniform2f(u("cell"), (this.frame % ACROSS) * FRAME, Math.floor(this.frame / ACROSS) * FRAME);
    gl.uniform3f(u("gaze"), x + eyes[0] * size, y + eyes[1] * size, this.gaze.value);
    gl.uniform4fv(u("cards"), cards);
    gl.uniform3fv(u("card"), card);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
