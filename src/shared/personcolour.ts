// The colour a person of the story is drawn in: their name, their words and
// the edge of their row. They can be given one. Whoever has none gets one by
// themselves, always the same one, and never one that could be taken for
// something Evil or Chaos did.

import { apart, cleanHex, contrast, mix, toHex, type Rgb } from "./colour.ts";

/** The parts of a theme a person's colour has to get along with. */
export interface ColourGround {
  ground: string;
  evil: string;
  chaos: string;
}

/** The least a person's words stand off the ground: what it takes to read with ease. */
export const PERSON_READABLE = 4.5;

/** The least a picked colour looks different from what either head did (see `apart`). */
const KEEP_OFF = 0.095;

/** Steps of this many degrees land as far as they can from the ones before, however many there are. */
const GOLDEN = 137.508;

/** A colour from its lightness, strength and hue (OKLCH), the way back from `seen`. */
function fromSeen(light: number, strength: number, hue: number): string {
  const h = (hue * Math.PI) / 180;
  const a = strength * Math.cos(h);
  const b = strength * Math.sin(h);
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return toHex(
    linear.map((v) => {
      const c = Math.min(1, Math.max(0, v));
      return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
    }) as unknown as Rgb,
  );
}

/** The colour itself where it can be read on this ground; otherwise the nearest shade of it that can. */
export function readableOn(colour: string, ground: string, ratio = PERSON_READABLE): string {
  const own = cleanHex(colour) ?? "#808080";
  if (contrast(own, ground) >= ratio) return own;
  const end = contrast("#ffffff", ground) >= contrast("#000000", ground) ? "#ffffff" : "#000000";
  let near = 0;
  let far = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (near + far) / 2;
    if (contrast(mix(own, end, mid), ground) >= ratio) far = mid;
    else near = mid;
  }
  return mix(own, end, far);
}

/** A number that is always the same for the same name, whatever its capitals. */
function ofName(name: string): number {
  let n = 7;
  for (const c of name.trim().toLowerCase()) n = (n * 31 + c.codePointAt(0)!) % 100_003;
  return n;
}

/** The colours there are to pick from on each theme, worked out once. */
const freeOn = new Map<string, readonly string[]>();

function free(on: ColourGround): readonly string[] {
  const key = `${on.ground} ${on.evil} ${on.chaos}`;
  const known = freeOn.get(key);
  if (known) return known;
  const dark = contrast("#ffffff", on.ground) >= contrast("#000000", on.ground);
  const all = Array.from({ length: 360 }, (_, hue) => fromSeen(dark ? 0.8 : 0.5, 0.115, hue));
  const off = all.filter((c) => apart(c, on.evil) > KEEP_OFF && apart(c, on.chaos) > KEEP_OFF);
  const from = off.length > 0 ? off : all;
  // A theme being made changes with every key pressed, so the list is not left to grow.
  if (freeOn.size > 40) freeOn.clear();
  freeOn.set(key, from);
  return from;
}

/** The colour someone gets by themselves: the same for the same number, and not near either head's. */
export function pickedColour(n: number, on: ColourGround): string {
  const from = free(on);
  return from[Math.floor((((n * GOLDEN) % 360) / 360) * from.length)]!;
}

/**
 * The colour someone is drawn in, readable on the theme's ground: the one they
 * were given, or one picked by the app. `person` is left out for a name in the
 * story that nobody in the world goes by.
 */
export function colourOf(person: { id: number; colour: string } | undefined, name: string, on: ColourGround): string {
  const own = person ? cleanHex(person.colour) : null;
  return readableOn(own ?? pickedColour(person ? person.id : ofName(name), on), on.ground);
}
