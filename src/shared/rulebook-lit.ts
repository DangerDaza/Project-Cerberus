// How light it is where a fight is fought, and who sees whom by it (docs/rulebook.md R244).
//
// playing-the-game/exploration/vision-and-light/light: "The presence or absence of light determines the category of
// illumination in an area, as defined below." The three are Bright Light, Dim Light and Darkness.
// rules-glossary/rules-definitions/darkness: "An area of Darkness is Heavily Obscured." So nobody sees whoever stands
// in it, and what follows from not seeing somebody is the same as in fog (rulebook-sight.ts). One thing is not: fog hides
// whoever looks out of it as well, and somebody in the dark sees whoever stands in the light.
//
// rules-glossary/rules-definitions/darkvision: "If you have Darkvision, you can see in Dim Light within a specified
// range as if it were Bright Light and in Darkness within that range as if it were Dim Light."
//
// A fight's line keeps the light of its ground beside the ground itself. A fight on no map has none, and neither has one
// begun before the app asked: everybody sees there.
//
// Pure: no database, no AI.

import { SQUARE_FEET, clearLine, feetApart, heightOf, squaresApart, squaresOf, widthOf, type Ground, type Square, type Stand } from "./rulebook-map.ts";
import type { CreatureSize } from "./rulebook-play.ts";

export type Level = "bright" | "dim" | "dark";

/** The light of a ground. */
export interface Lighting {
  level: Level;
  /** The Bright Light is the sun's. */
  sun?: true;
  /** Fires that burn where they are: a campfire, a torch on a wall. */
  fires?: Square[];
  /** The narrator or the player said so, and it was not worked out from the hour and the place. */
  said?: true;
}

/** What can be picked for it. */
export const LIGHTS = ["sun", "bright", "dim", "dark"] as const;
export type LightPick = (typeof LIGHTS)[number];

export const LIGHT_NAME: Readonly<Record<LightPick, string>> = { sun: "Sunlight", bright: "Bright light", dim: "Dim light", dark: "Darkness" };
export const LIGHT_SAYS: Readonly<Record<LightPick, string>> = {
  sun: "Everybody sees, and whoever cannot bear the sun fights worse.",
  bright: "A room with its lamps lit, or a grey day. Everybody sees.",
  dim: "Dusk, dawn, a full moon or a few lanterns. Everybody sees, and it is harder to find somebody hidden.",
  dark: "Night, or a place with no light. Nobody sees whoever stands in it, save those who see in the dark.",
};

export const pickOf = (l: Lighting): LightPick => (l.sun ? "sun" : l.level);
export const pickedLight = (raw: unknown): LightPick | undefined => LIGHTS.find((l) => l === raw);
export const lightingOf = (pick: LightPick): Lighting => (pick === "sun" ? { level: "bright", sun: true, said: true } : { level: pick, said: true });

// ---- read off the story -----------------------------------------------------------------------

/** Where the story is, for the light there. */
export interface LightWords {
  /** The kind of ground (rulebook-ground-make.ts), when anything says it. */
  kind?: string;
  place: string;
  why?: string;
  told?: string;
  weather?: string;
  /** How many minutes into the day it is, when the story has a clock that says. */
  minute: number | null;
}

// The place's own words say the most. "Dark" by itself is a name or a mood as often as it is a want of light.
const DARK = /\b(?:in (?:the|total|complete|utter) dark|darkness|blackness|pitch[- ](?:dark|black)|unlit|lightless|without (?:a |any )?light|moonlit|moonlight|at night|by night|night-?time|midnight|dead of night|after dark|dark (?:cell|cellar|cave|cavern|tunnel|passage|corridor|hall|hallway|room|crypt|tomb|mine|sewer|stairwell|basement|attic|warehouse|chamber|shed|barn))\b/i;
const DIM = /\b(?:full moon|twilight|(?:at|near|before|after|by) (?:dusk|dawn|sunset|sunrise)|gloom|gloomy|half-?light|dim|dimly|candle-?lit|candlelight)\b/i;
// Dim while there is any sun, and at night as dark as the rest.
const SHADE = /\b(?:dark|shadowy) (?:alley|alleyway|street|lane|wood|woods|forest)\b/i;
const LIT = /\b(?:lit|well-lit|lamplit|torchlit|torchlight|lamplight|firelight|lamps?|lanterns?|torches|sconces?|chandeliers?|candles|braziers?|campfire|bonfire|street ?lights?|floodlights?)\b/i;
const NO_SUN = /\b(?:overcast|cloud|clouds|cloudy|rain|rains|raining|rainy|drizzle|downpour|storm|storms|stormy|thunderstorm|snow|snowing|snowfall|sleet|hail|fog|foggy|mist|misty|grey|gray|sunless|smog|blizzard)\b/i;

const DAWN = 6 * 60;
const DAY = 7 * 60;
const DUSK = 19 * 60;
const NIGHT = 21 * 60;

/**
 * The light out of doors at an hour: "The soft light of twilight and dawn also counts as Dim Light", and "Characters face
 * Darkness outdoors at night (even most moonlit nights)". Which hours those are the book leaves open. They are the ones
 * the app gives a story that begins at dawn, at dusk or at night (time.ts).
 */
export const lightAtHour = (minute: number): Level => (minute < DAWN || minute >= NIGHT ? "dark" : minute < DAY || minute >= DUSK ? "dim" : "bright");

/** Whether the sky is over a kind of ground. */
const underSky = (kind: string | undefined): boolean => kind !== "room" && kind !== "cave";

/** How light it is there, by what the story says: the place's own words first, then the kind of place and the hour. */
export function lightFrom(w: LightWords): Lighting {
  const near = `${w.place}. ${w.why ?? ""}`;
  const outside = underSky(w.kind);
  const hour = outside ? (w.minute === null ? "bright" : lightAtHour(w.minute)) : w.kind === "cave" ? "dark" : "bright";
  const lit = LIT.test(near);
  const level: Level =
    // Lanterns in a street light some of it, and those in a room all of it.
    lit ? (w.kind === "room" || hour === "bright" ? "bright" : "dim")
    : DIM.test(near) && !DARK.test(near) ? "dim"
    // A room has lamps at night as well: it takes more than the hour to darken one.
    : DARK.test(near) && !(w.kind === "room" && !DARK.test(near.replace(/\b(?:at|by|dead of) night\b|\bnight-?time\b|\bmidnight\b|\bafter dark\b|\bmoonlit\b|\bmoonlight\b/gi, ""))) ? "dark"
    : hour === "dark" && LIT.test(w.told ?? "") ? "dim"
    : hour === "bright" && SHADE.test(near) ? "dim"
    : hour;
  const sunny = outside && level === "bright" && w.minute !== null && hour === "bright" && !NO_SUN.test(`${near} ${w.weather ?? ""} ${w.told ?? ""}`);
  return { level, ...(sunny ? { sun: true as const } : {}) };
}

/** What the narrator wrote of it beside a fight: "dark", "moonlight", "broad daylight". Moonlight is darkness, unless the moon is full. Nothing when it is none of these. */
export function lightSaid(words: string): LightPick | undefined {
  const said = words.toLowerCase();
  return /\b(?:sun|sunlight|sunny|sunlit|daylight)\b/.test(said) ? "sun"
    : /\bfull moon\b/.test(said) ? "dim"
    : /\b(?:dark|darkness|none|unlit|black|night|moon|moonlight|moonlit)\b/.test(said) ? "dark"
    : /\b(?:dim|dusk|dawn|twilight|gloom|shadows?|half-?light|candle-?light)\b/.test(said) ? "dim"
    : /\b(?:bright|lit|light|lamps?|lanterns?|torches|torchlight|firelight|day)\b/.test(said) ? "bright"
    : undefined;
}

// ---- what sheds light -------------------------------------------------------------------------

/** How far a light goes: Bright Light so many feet round, and Dim Light for so many more. */
export interface Glow {
  bright: number;
  dim: number;
  /** It is sunlight. */
  sun?: true;
}

/** A light and the space it comes from. */
export interface Shine extends Glow {
  at: Square & { size?: CreatureSize };
}

/** equipment/adventuring-gear/torch-1-cp: "casting Bright Light in a 20-foot radius and Dim Light for an additional 20 feet". The book gives a campfire no radius; it is taken to be a torch's. */
export const TORCH: Glow = { bright: 20, dim: 20 };

const middle = (s: Square): Square => ({ x: s.x + 0.5, y: s.y + 0.5 });
const BETTER: Readonly<Record<Level, number>> = { dark: 0, dim: 1, bright: 2 };
const better = (a: Level, b: Level): Level => (BETTER[a] >= BETTER[b] ? a : b);

/** The light of every square of a ground. */
export interface Lit {
  /** By the square, "x,y": only where it is not the ground's own. */
  squares: ReadonlyMap<string, Level>;
  /** The squares a light that is the sun's falls on, where the sun is not over all of it. */
  sunny: ReadonlySet<string>;
  ground: Lighting;
}

/** Squares that are lit all over, whatever it is that lights them: a spell's area, the Cone of a lantern. */
export interface Patch {
  squares: Iterable<string>;
  level: Exclude<Level, "dark">;
  sun?: true;
}

/**
 * What all the lights on a ground come to. No light goes through what is solid. `gloom`: the squares of a magical
 * Darkness, and no light gets in there.
 */
export function litBy(g: Ground, light: Lighting, shines: readonly Shine[], patches: readonly Patch[] = [], gloom: ReadonlySet<string> = new Set()): Lit {
  const squares = new Map<string, Level>();
  const sunny = new Set<string>();
  const all: Shine[] = [...(light.fires ?? []).map((at) => ({ at, ...TORCH })), ...shines];
  if (light.level === "bright" && !all.some((s) => s.sun) && !patches.some((p) => p.sun)) return { squares, sunny, ground: light };
  const lights = (key: string, level: Level, sun: boolean): void => {
    if (gloom.has(key)) return;
    const was = squares.get(key) ?? light.level;
    if (better(level, was) !== was) squares.set(key, level);
    if (sun && level === "bright") sunny.add(key);
  };
  for (const s of all) {
    const from = { x: s.at.x, y: s.at.y, size: s.at.size ?? ("medium" as const) };
    const own = squaresOf(from, from.size);
    const far = (s.bright + s.dim) / SQUARE_FEET;
    for (let y = Math.max(0, from.y - far); y < Math.min(heightOf(g), from.y + far + 4); y++) {
      for (let x = Math.max(0, from.x - far); x < Math.min(widthOf(g), from.x + far + 4); x++) {
        const feet = squaresApart(from, { x, y, size: "medium" }) * SQUARE_FEET;
        if (feet > s.bright + s.dim || (feet > 0 && !own.some((o) => clearLine(g, middle(o), middle({ x, y }))))) continue;
        lights(`${x},${y}`, feet <= s.bright && s.bright > 0 ? "bright" : "dim", s.sun === true);
      }
    }
  }
  for (const p of patches) for (const key of p.squares) lights(key, p.level, p.sun === true);
  if (light.level === "dim") for (const key of gloom) squares.set(key, "dark");
  return { squares, sunny, ground: light };
}

/** How light it is where somebody stands: of a larger one's squares the best lit. */
export const lightOn = (lit: Lit, at: Square & { size?: CreatureSize }): Level =>
  squaresOf(at, at.size ?? "medium").reduce<Level>((best, s) => better(best, lit.squares.get(`${s.x},${s.y}`) ?? lit.ground.level), "dark");

/** Whether somebody stands in the sun, or in light that is as good as the sun's. */
export const sunOn = (lit: Lit, at: Square & { size?: CreatureSize }): boolean => lit.ground.sun === true || squaresOf(at, at.size ?? "medium").some((s) => lit.sunny.has(`${s.x},${s.y}`));

/** Whether the dark keeps somebody from seeing another, who sees so many feet in it. */
export const lostInDark = (lit: Lit, looker: Stand, seen: Stand, darkvision: number): boolean => lightOn(lit, seen) === "dark" && feetApart(looker, seen) > darkvision;

/** The light where somebody stands as another sees it: "in Dim Light within a specified range as if it were Bright Light and in Darkness within that range as if it were Dim Light". */
export function lightFor(lit: Lit, looker: Stand, seen: Stand, darkvision: number): Level {
  const level = lightOn(lit, seen);
  return level === "bright" || feetApart(looker, seen) > darkvision ? level : level === "dark" ? "dim" : "bright";
}

// ---- who sees in it ---------------------------------------------------------------------------

export interface Darkvision {
  feet: number;
  /** "(unimpeded by magical Darkness)": a devil's goes through a Darkness spell as well. */
  magic?: true;
}

export const DARKVISION_HIGH = 1000;

/** The Darkvision of a stat block's Senses line ("Darkvision 60 ft.; Passive Perception 9"), or of a trait ("You have Darkvision with a range of 60 feet."). */
export function readDarkvision(text: string): Darkvision | undefined {
  const m = /\bDarkvision\b[^.;,\d]*?(\d+)(?:[ -]f(?:ee)?t\b\.?)?( \(unimpeded by magical Darkness\))?/i.exec(text);
  const feet = Number(m?.[1] ?? 0);
  return m && feet > 0 && feet <= DARKVISION_HIGH ? { feet, ...(m[2] ? { magic: true as const } : {}) } : undefined;
}

export const darkvisionWords = (d: Darkvision): string => `Darkvision ${d.feet} feet${d.magic ? ", through magical Darkness as well" : ""}`;

/** The light as the screen has it: what it is on the whole, the squares that are brighter, and who sees in the dark. */
export interface LightView {
  pick: LightPick;
  /** "x,y" of the squares that are brighter than the rest. */
  bright: string[];
  dim: string[];
  /** Who of those in the fight sees in the dark, by name. Only where it is dark. */
  seers: string[];
  /** The lights that somebody has set down, where they stand (rulebook-lamps.ts). */
  lies?: (Square & { name: string })[];
}

// ---- what is said of it -----------------------------------------------------------------------

/** Of a fight's ground, over its map. `seers`: who of those in it sees in the dark. */
export const lightLine = (pick: LightPick, seers: readonly string[] = []): string =>
  pick === "dark" ? `Darkness. ${seers.length === 0 ? "Nobody here sees in it without a light." : `${listed(seers)} ${seers.length === 1 ? "sees" : "see"} in the dark.`}`
  : pick === "dim" ? "Dim light. Everybody sees, and somebody hidden is harder to find."
  : pick === "sun" ? "Sunlight."
  : "Bright light.";

const listed = (names: readonly string[]): string => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The same in a few words, for a corner of the map, and what it is to one of those in it: "you", or a name. */
export function lightHere(light: LightView, who: string, name: string, at?: Square): string {
  if (light.pick !== "dark") return LIGHT_NAME[light.pick];
  const key = at ? `${at.x},${at.y}` : "";
  if (light.bright.includes(key) || light.dim.includes(key)) return `${LIGHT_NAME.dark}: ${who} ${who === "you" ? "have" : "has"} light where ${who === "you" ? "you stand" : "they stand"}`;
  const sees = light.seers.includes(name);
  return `${LIGHT_NAME.dark}: ${who} ${sees ? (who === "you" ? "see" : "sees") : "cannot see"} in it`;
}

/** The line a change of it writes in the fight. */
export const lightChanges = (pick: LightPick): string => ({ sun: "The sun is on them now.", bright: "It is bright where they fight now.", dim: "There is only a dim light where they fight now.", dark: "It is dark where they fight now." })[pick];

/** Under a roll to find somebody: "Disadvantage on Wisdom (Perception) checks to see something in a Lightly Obscured space". */
export const dimWhy = (names: readonly string[]): string => `${listed(names)} ${names.length === 1 ? "is" : "are"} in dim light: Disadvantage.`;
