// Sums on colours: how bright one is, how well two can be told apart, and a
// colour part of the way between two others. Used to check that a theme can
// be read, on the server and on the screen alike.

export type Rgb = readonly [number, number, number];

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** True for "#rgb" or "#rrggbb". Nothing else is taken as a colour anywhere in a theme. */
export function isHex(value: unknown): value is string {
  return typeof value === "string" && HEX.test(value.trim());
}

/** "#ABC" and " #aabbcc " both become "#aabbcc". Anything else becomes null. */
export function cleanHex(value: unknown): string | null {
  if (!isHex(value)) return null;
  const v = value.trim().toLowerCase();
  if (v.length === 7) return v;
  return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
}

export function toRgb(hex: string): Rgb {
  const v = cleanHex(hex) ?? "#000000";
  return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
}

export function toHex(rgb: Rgb): string {
  return `#${rgb.map((n) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, "0")).join("")}`;
}

const linear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** How bright a colour is, from 0 (black) to 1 (white), the way the reading rules for the web measure it. */
export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** How far apart two colours are in brightness: 1 (the same) to 21 (black on white). 4.5 is the least for words to be read with ease. */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The colour `share` of the way from `a` to `b`, mixed the way the stylesheet's own color-mix(in srgb) mixes. */
export function mix(a: string, b: string, share: number): string {
  const x = toRgb(a);
  const y = toRgb(b);
  const t = Math.min(1, Math.max(0, share));
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/** A colour as lightness, strength of colour and hue (0 to 360), in a space where equal steps look equal (OKLCH). */
export interface Seen {
  light: number;
  strength: number;
  hue: number;
  a: number;
  b: number;
}

export function seen(hex: string): Seen {
  const [r, g, b] = toRgb(hex).map(linear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const light = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { light, strength: Math.hypot(A, B), hue, a: A, b: B };
}

/** How different two colours look. Under about 0.05 they are hard to tell apart; black to white is 1. */
export function apart(x: string, y: string): number {
  const p = seen(x);
  const q = seen(y);
  return Math.hypot(p.light - q.light, p.a - q.a, p.b - q.b);
}

/** How different two colours are in colour alone, with their brightness left out. */
export function apartInColour(x: string, y: string): number {
  const p = seen(x);
  const q = seen(y);
  return Math.hypot(p.a - q.a, p.b - q.b);
}

/**
 * The colour between `ink` and `ground` that stands off the ground by `ratio`.
 * When the ink itself does not stand off that far, the ink is the answer.
 */
export function standingOff(ground: string, ink: string, ratio: number): string {
  if (contrast(ink, ground) <= ratio) return cleanHex(ink) ?? ink;
  let near = 0; // share of the way from ink to ground that still stands off enough
  let far = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (near + far) / 2;
    if (contrast(mix(ink, ground, mid), ground) >= ratio) near = mid;
    else far = mid;
  }
  return mix(ink, ground, near);
}
