// What the doors do, and when. shader.ts draws one moment of it; this decides
// which moment.
//
// They are heavy and have not been opened for a long time. Something strikes
// them, they give and stick, give and stick, and then go all at once. The one on
// the right is always a little ahead.
//
// Time is handed in, so a test or a picture can ask for any moment.

import { FRAGMENT, SPECK_FRAGMENT, SPECK_VERTEX, VERTEX } from "./shader.ts";

type Ease = (x: number) => number;
const soft: Ease = (x) => x * x * (3 - 2 * x);
const out: Ease = (x) => 1 - (1 - x) ** 3;
const into: Ease = (x) => x * x * x;
/** Off slowly, and still fast when it arrives: a weight that has got going. */
const heavy: Ease = (x) => x ** 2.1 * (1.55 - 0.55 * x);

/** How long it all takes, in seconds. */
export const TIMES = {
  /** What is behind strikes the doors. */
  strike: 0.5,
  /** They begin to give. */
  creak: 0.9,
  /** They go. */
  swing: 1.85,
  /** The way in. */
  enter: 2.2,
  /** You are in. */
  done: 3.5,
} as const;

interface Leg {
  at: number;
  for: number;
  to: number;
  ease: Ease;
}

/** Where something is at a moment, from a list of where it goes. Before the first it is at `from`. */
export function along(from: number, legs: readonly Leg[], now: number): number {
  let value = from;
  for (const leg of legs) {
    if (now < leg.at) break;
    value += (leg.to - value) * leg.ease(Math.min(1, (now - leg.at) / leg.for));
  }
  return value;
}

const C = TIMES.creak;
const S = TIMES.swing;
/** How far a door has swung, in degrees: three times it gives a little and sticks, then it goes, strikes the wall and comes off it. */
const SWING: readonly Leg[] = [
  { at: C, for: 0.13, to: 2.2, ease: out },
  { at: C + 0.3, for: 0.1, to: 3.6, ease: out },
  { at: C + 0.5, for: 0.2, to: 7.5, ease: out },
  { at: C + 0.8, for: 0.16, to: 9.5, ease: soft },
  { at: S, for: 0.85, to: 101, ease: heavy },
  { at: S + 0.85, for: 0.16, to: 95, ease: out },
  { at: S + 1.01, for: 0.2, to: 98, ease: soft },
];
/** When each of those gives begins. A door that sticks trembles after it. */
const GIVES = [C, C + 0.3, C + 0.5, C + 0.8] as const;

const FIRE: readonly Leg[] = [
  { at: 0, for: 0.4, to: 0.5, ease: soft },
  { at: TIMES.strike, for: 0.05, to: 1.25, ease: out },
  { at: TIMES.strike + 0.06, for: 0.3, to: 0.65, ease: soft },
  { at: C, for: 0.9, to: 0.95, ease: soft },
  { at: S + 0.15, for: 0.5, to: 1.25, ease: soft },
];
const EYES: readonly Leg[] = [
  { at: 0.18, for: 0.12, to: 0.8, ease: out },
  { at: TIMES.strike, for: 0.05, to: 1.6, ease: out },
  { at: TIMES.strike + 0.1, for: 0.4, to: 0.9, ease: soft },
];
/** How far from the wall you stand. */
const STANDS = 300;
const WALK: readonly Leg[] = [
  { at: 0.3, for: 1.7, to: STANDS - 12, ease: soft },
  { at: TIMES.enter - 0.2, for: TIMES.done - TIMES.enter + 0.2, to: 4, ease: (x) => soft(x) * 0.55 + into(x) * 0.45 },
];
const GONE: readonly Leg[] = [{ at: TIMES.enter + 0.3, for: TIMES.done - TIMES.enter - 0.3, to: 1, ease: (x) => x ** 1.3 }];

/** A blow, and the trembling after it. */
const shiver = (since: number, fast: number, fades: number): number => (since < 0 ? 0 : Math.sin(since * fast) * Math.exp(-since * fades));

/** Everything that moves, at one moment. */
export interface Moment {
  /** How far each door has swung, in radians. */
  left: number;
  right: number;
  fire: number;
  eyes: number;
  /** How far off the wall, and how the blow shakes what you see, in squares. */
  away: number;
  shake: [number, number];
  /** How much of the fire has burnt away in front of the room. */
  gone: number;
}

export function momentAt(now: number): Moment {
  const door = (late: number, turn: number): number => {
    let deg = 0.12 + along(0, SWING, now - late);
    deg += 0.5 * shiver(now - TIMES.strike, 62 + turn, 9) * (now < C + 0.2 ? 1 : 0);
    if (now < S) for (const g of GIVES) deg += 0.16 * shiver(now - late - g - 0.1, 88 + turn, 13);
    return (Math.max(0.05, deg) * Math.PI) / 180;
  };
  const hit = now - TIMES.strike;
  const slam = now - S - 0.85;
  return {
    left: door(0.07, 5),
    right: door(0, 0),
    fire: along(0, FIRE, now),
    eyes: along(0, EYES, now),
    away: along(STANDS, WALK, now),
    shake: [1.6 * shiver(hit, 71, 8) + 1.2 * shiver(slam, 83, 8), 2.4 * shiver(hit, 58, 7) + 2.2 * shiver(slam, 66, 7)],
    gone: along(0, GONE, now),
  };
}

// ---- what flies ----

interface Speck {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  born: number;
  life: number;
  spark: boolean;
}

/** The same every time: what is random in it is settled here. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const x = Math.imul(s ^ (s >>> 15), 2246822519);
    return ((x ^ (x >>> 13)) >>> 0) / 4294967296;
  };
}

function noiseTexels(): Uint8Array {
  const n = 256;
  const roll = dice(20270101);
  const v = Uint8Array.from({ length: n * n }, () => Math.floor(roll() * 256));
  const at = (x: number, y: number): number => v[(y & 255) * n + (x & 255)]!;
  const four = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) four.set([at(x, y), at(x + 1, y), at(x, y + 1), at(x + 1, y + 1)], (y * n + x) * 4);
  return four;
}

/** How high your eyes are over the floor. */
const EYE = 105;
/** The same as DEEP in shader.ts. */
const DEEP = 300;
const MOST = 260;
const NAMES = ["noiseTex", "art", "size", "mid", "time", "eye", "open", "fire", "eyes", "gone"] as const;

export class Stage {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly scene: WebGLProgram;
  private readonly flying: WebGLProgram;
  private readonly whole: WebGLVertexArrayObject;
  private readonly dots: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private readonly where = new Map<string, WebGLUniformLocation | null>();
  private readonly roll = dice(7);
  private specks: Speck[] = [];
  private owed = 0;
  private now = 0;
  private struck = false;
  private slammed = false;
  private mid: [number, number] = [0, 0];

  /** Throws when this device cannot draw it. The fight then opens without. */
  constructor(canvas: HTMLCanvasElement, art: TexImageSource) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no webgl2");
    this.gl = gl;
    this.scene = this.program(VERTEX, FRAGMENT);
    this.flying = this.program(SPECK_VERTEX, SPECK_FRAGMENT);
    for (const name of NAMES) this.where.set(name, gl.getUniformLocation(this.scene, name));

    this.whole = gl.createVertexArray();
    gl.bindVertexArray(this.whole);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(this.scene, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);

    this.dots = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.dots);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, MOST * 20, gl.DYNAMIC_DRAW);
    const speck = gl.getAttribLocation(this.flying, "speck");
    const kind = gl.getAttribLocation(this.flying, "kind");
    gl.enableVertexAttribArray(speck);
    gl.vertexAttribPointer(speck, 4, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(kind);
    gl.vertexAttribPointer(kind, 1, gl.FLOAT, false, 20, 16);

    const texture = (unit: number): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const how of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, how, gl.NEAREST);
      for (const how of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, how, gl.CLAMP_TO_EDGE);
    };
    texture(0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noiseTexels());
    texture(1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, art);
    gl.useProgram(this.scene);
    gl.uniform1i(this.where.get("noiseTex")!, 0);
    gl.uniform1i(this.where.get("art")!, 1);
  }

  private program(vertex: string, fragment: string): WebGLProgram {
    const gl = this.gl;
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "program");
    return program;
  }

  /** The screen, in the page's pixels. The whole arch is always in it. */
  lay(width: number, height: number): void {
    const square = Math.max(1, Math.min(height / 322, width / 190));
    this.canvas.width = Math.ceil(width / square);
    this.canvas.height = Math.ceil(height / square);
    // A whole number of squares, so the last of them may hang over the edge.
    this.canvas.style.width = `${this.canvas.width * square}px`;
    this.canvas.style.height = `${this.canvas.height * square}px`;
    // On a tall screen there is more floor to see, and more wall.
    const floor = 56 + Math.max(0, this.canvas.height - 322) * 0.6;
    this.mid = [Math.round(this.canvas.width / 2), Math.round(floor + EYE)];
  }

  get over(): boolean {
    return this.now >= TIMES.done;
  }

  step(dt: number): void {
    const before = this.now;
    this.now += dt;
    if (!this.struck && this.now >= TIMES.strike) {
      this.struck = true;
      this.grit(70);
      this.sparks(26, 1.4);
    }
    for (const g of GIVES) if (before < g && this.now >= g) { this.grit(9); this.sparks(7, 0.8); }
    if (!this.slammed && this.now >= TIMES.swing + 0.85) {
      this.slammed = true;
      this.grit(40);
    }
    if (this.now > TIMES.creak && this.now < TIMES.done - 0.5) {
      this.owed += dt * (this.now > TIMES.swing ? 95 : 22);
      this.sparks(Math.floor(this.owed), this.now > TIMES.swing ? 1.5 : 0.7);
      this.owed %= 1;
    }
    for (const s of this.specks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.spark) {
        // Hot air takes them up and about.
        s.vy += 30 * dt;
        s.vx += Math.sin(this.now * 7 + s.born * 91) * 90 * dt;
      } else {
        s.vy -= 420 * dt;
        if (s.y < 0) {
          s.y = 0;
          s.vy *= -0.3;
          s.vx *= 0.5;
          s.vz *= 0.5;
        }
      }
    }
    this.specks = this.specks.filter((s) => this.now - s.born < s.life);
  }

  /** Off the arch and the wall over it, when something strikes. */
  private grit(n: number): void {
    const r = this.roll;
    for (let i = 0; i < n && this.specks.length < MOST; i++) {
      const a = r() * Math.PI;
      const wide = 84 + r() * 26;
      this.specks.push({ x: Math.cos(a) * wide, y: 145 + Math.sin(a) * wide * 0.87, z: -2 - r() * 10, vx: (r() - 0.5) * 24, vy: -r() * 30, vz: -r() * 26, born: this.now + r() * 0.12, life: 1.1 + r() * 0.7, spark: false });
    }
  }

  /** Out through the gap, on the draught. */
  private sparks(n: number, hard: number): void {
    const r = this.roll;
    const m = momentAt(this.now);
    const gap = Math.max(1, 80 * (1 - Math.cos(Math.min(m.left, Math.PI / 2))));
    for (let i = 0; i < n && this.specks.length < MOST; i++) {
      this.specks.push({ x: (r() * 2 - 1) * gap, y: 4 + r() * 175, z: -1, vx: (r() - 0.5) * 120 * hard, vy: (r() - 0.25) * 70 * hard, vz: -(40 + r() * 150) * hard, born: this.now, life: 0.5 + r() * 1.1, spark: true });
    }
  }

  draw(): void {
    const { gl, canvas } = this;
    const m = momentAt(this.now);
    const eye = [m.shake[0], EYE + m.shake[1], -m.away] as const;
    const set = (name: (typeof NAMES)[number]): WebGLUniformLocation | null => this.where.get(name) ?? null;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.useProgram(this.scene);
    gl.bindVertexArray(this.whole);
    gl.uniform2f(set("size"), canvas.width, canvas.height);
    gl.uniform2f(set("mid"), this.mid[0], this.mid[1]);
    gl.uniform1f(set("time"), this.now);
    gl.uniform3f(set("eye"), ...eye);
    gl.uniform2f(set("open"), m.left, m.right);
    gl.uniform1f(set("fire"), m.fire);
    gl.uniform1f(set("eyes"), m.eyes);
    gl.uniform1f(set("gone"), m.gone);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const list: number[] = [];
    for (const s of this.specks) {
      const near = s.z - eye[2];
      const age = (this.now - s.born) / s.life;
      if (near < 12 || age < 0) continue;
      const big = DEEP / near;
      const bright = s.spark ? (1 - age) * (0.75 + 0.25 * Math.sin(this.now * 31 + s.born * 400)) : 1 - age * age;
      list.push(((Math.round(this.mid[0] + (s.x - eye[0]) * big) + 0.5) / canvas.width) * 2 - 1, ((Math.round(this.mid[1] + (s.y - eye[1]) * big) + 0.5) / canvas.height) * 2 - 1, Math.max(1, Math.min(5, Math.round(big * 0.9))), bright * (1 - m.gone), s.spark ? 1 : 0);
    }
    if (list.length === 0) return;
    gl.useProgram(this.flying);
    gl.bindVertexArray(this.dots);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(list));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.POINTS, 0, list.length / 5);
  }

  /** Give the graphics card back what it was lent. */
  end(): void {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
