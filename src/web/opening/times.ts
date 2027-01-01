// What happens at the gate, and when. Everything here is worked out from the
// clock alone, so that a test can ask what any moment looks like.

/** Frames of the dog in dog.webp, eight to a row. */
const LEFT = [0, 1, 2, 3, 4, 5];
const RIGHT = [6, 7, 8, 9, 10, 11];
const ALL = [12, 13, 14, 15, 16, 17, 18];
const GROWL = [19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 30, 19, 19];
const REAR = 31;
const ROAR = [32, 33, 34, 35, 36, 37, 38, 39];

/** In seconds. */
export const TIMES = {
  /** The three pairs of eyes, one head after another. */
  eyes: [0.25, 0.6, 0.95],
  /** The embers under his hide, and the light in the seam of the gate. */
  wake: 1.3,
  /** The two fires, left and right. */
  fires: [1.75, 1.95],
  left: 2.95,
  right: 3.5,
  all: 4.05,
  rear: 4.85,
  roar: 5.1,
  /** The picture starts to run down the screen, and the front page is behind it. */
  melt: 6.35,
  /** However slow the device, it is gone by now. */
  done: 7.6,
};

/** Each bark, when it lands, how hard it shakes the picture (in its own pixels) and which way it blows the fires. */
export const BARKS = [
  { at: TIMES.left + 0.03, shake: 3, wind: -1, heads: [0] },
  { at: TIMES.right + 0.03, shake: 3, wind: 1, heads: [2] },
  { at: TIMES.all + 0.07, shake: 5, wind: 0, heads: [0, 1, 2] },
  { at: TIMES.roar, shake: 8, wind: 0, heads: [0, 1, 2] },
] as const;

const at = (frames: readonly number[], since: number, rate: number): number => frames[Math.min(frames.length - 1, Math.max(0, Math.floor(since * rate)))]!;
const round = (frames: readonly number[], since: number, rate: number): number => frames[Math.floor(Math.max(0, since) * rate) % frames.length]!;
const ease = (from: number, to: number, t: number): number => {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/** Which frame of the dog is shown. */
export function dogFrame(t: number): number {
  if (t < TIMES.left) return round(GROWL, t, 10);
  if (t < TIMES.right) return at(LEFT, t - TIMES.left, 12);
  if (t < TIMES.all) return at(RIGHT, t - TIMES.right, 12);
  if (t < TIMES.all + 0.55) return at(ALL, t - TIMES.all, 13);
  if (t < TIMES.rear) return round(GROWL, t - TIMES.all, 12);
  if (t < TIMES.roar) return REAR;
  return round(ROAR, t - TIMES.roar, 14);
}

export interface Light {
  /** Each pair of eyes, 0 to 1: left, middle, right. */
  eyes: [number, number, number];
  /** The embers under his hide. */
  embers: number;
  /** The light in the seam of the closed gate. */
  seam: number;
  /** The two fires. They flare as they catch. */
  fires: [number, number];
  /** How far the gate stands open. */
  gate: number;
}

const caught = (t: number, when: number): number => (t < when ? 0 : 1 + 0.9 * Math.exp((when - t) * 5));

export function lightAt(t: number): Light {
  const eye = (when: number): number => ease(when, when + 0.16, t);
  return {
    eyes: [eye(TIMES.eyes[0]!), eye(TIMES.eyes[2]!), eye(TIMES.eyes[1]!)],
    embers: ease(TIMES.wake, TIMES.wake + 0.5, t),
    seam: ease(TIMES.wake, TIMES.wake + 0.7, t),
    fires: [caught(t, TIMES.fires[0]!), caught(t, TIMES.fires[1]!)],
    // Thrown, not pushed: most of the way at once.
    gate: t < TIMES.roar ? 0 : 1 - Math.exp((TIMES.roar - t) * 6),
  };
}

/** How many times nearer than the whole picture it is seen. */
export const closeness = (t: number): number => 2 - ease(TIMES.wake, TIMES.fires[0]!, t);
