// What people carry to see by, and the spells that give light (docs/rulebook.md R245): how far each one shines, how long
// it burns, and what becomes of it in somebody's hand. What the light then does is rulebook-lit.ts.
//
// A light is kept as what lasts on somebody ("glows"), by the name of what gives it, so how long it burns, Undo and the
// story's clock are the same as for anything else that lasts. One that somebody has set down says where it stands.
//
// Pure: no database, no AI.

import type { Given } from "./rulebook-lasting.ts";
import { fireInHand } from "./rulebook-goes-on.ts";
import type { Glow } from "./rulebook-lit.ts";
import { TORCH } from "./rulebook-lit.ts";
import { thingKey, type Thing } from "./rulebook-goods.ts";
import type { Square } from "./rulebook-map.ts";

/** A light out of a pack. */
export interface Lamp {
  name: string;
  /** Other words for the same thing in somebody's belongings. */
  also: readonly string[];
  /** How it is called in the middle of a sentence. */
  the: string;
  glow: Glow;
  /** The Bright Light is a Cone, so many feet long, and the Dim Light goes on from it. */
  cone?: true;
  /** What is left of it with the hood lowered. */
  low?: Glow;
  /** How many minutes it burns. */
  minutes: number;
  /** It burns a flask of Oil, and is still there when that is gone. */
  oil?: true;
}

const HOURS = 60;
/** The minutes of a spell whose Duration is "Until dispelled": a year of them. */
export const UNTIL_DISPELLED = 365 * 24 * HOURS;

/**
 * equipment/adventuring-gear: "For 1 hour, a lit Candle sheds Bright Light in a 5-foot radius and Dim Light for an
 * additional 5 feet." "A Torch burns for 1 hour". A flask of Oil is as much as a Lamp or a Lantern burns in 6 hours.
 */
export const LAMPS: readonly Lamp[] = [
  { name: "Torch", also: ["Torches"], the: "the torch", glow: TORCH, minutes: HOURS },
  { name: "Lamp", also: ["Oil Lamp"], the: "the lamp", glow: { bright: 15, dim: 30 }, minutes: 6 * HOURS, oil: true },
  // "As a Bonus Action, you can lower the hood, reducing the light to Dim Light in a 5-foot radius, or raise it again."
  { name: "Hooded Lantern", also: ["Lantern, Hooded", "Lantern"], the: "the hooded lantern", glow: { bright: 30, dim: 30 }, low: { bright: 0, dim: 5 }, minutes: 6 * HOURS, oil: true },
  { name: "Bullseye Lantern", also: ["Lantern, Bullseye"], the: "the bullseye lantern", glow: { bright: 60, dim: 60 }, cone: true, minutes: 6 * HOURS, oil: true },
  { name: "Candle", also: ["Candles"], the: "the candle", glow: { bright: 5, dim: 5 }, minutes: HOURS },
];

export const TINDERBOX = "Tinderbox";

const isIt = (t: Thing, l: Lamp): boolean => t.count > 0 && [l.name, ...l.also].some((n) => thingKey(n) === thingKey(t.name));
/** Which of these a name means. */
export const lampNamed = (name: string): Lamp | undefined => LAMPS.find((l) => isIt({ name, count: 1 }, l));
/** The one of them among somebody's belongings. */
export const lampIn = (things: readonly Thing[], l: Lamp): Thing | undefined => things.find((t) => isIt(t, l));
/** Whether there is anything to see by among them. */
export const hasLamp = (things: readonly Thing[]): boolean => LAMPS.some((l) => lampIn(things, l) !== undefined);

/** Where a light out of a pack is: in hand, in hand with its hood lowered, or set down. */
export type Held = "up" | "low" | "down";

/** A light of somebody's own that burns now. */
export interface LampNow {
  name: string;
  held: Held;
  /** It stands within their reach, when it is set down. */
  near?: true;
}

const isLamp = (g: Given): boolean => g.what === "glows" && !g.cast && lampNamed(g.source) !== undefined;
export const heldOf = (g: Pick<Given, "word">): Held => (g.word === "low" || g.word === "down" ? g.word : "up");
/** The lights out of a pack that somebody has burning. */
export const lampsOf = (on: readonly Given[], personId: number): Given[] => on.filter((g) => isLamp(g) && g.personId === personId);
/** What of theirs burns in a hand: a light that is not set down, and the fire of a spell that is held in one (docs/rulebook.md R246). */
export const inHand = (on: readonly Given[], personId: number): Given[] => on.filter((g) => g.personId === personId && ((isLamp(g) && heldOf(g) !== "down") || fireInHand(g)));
/**
 * The areas that put out what burns in the open. spells/spell-descriptions/sleet-storm: "exposed flames in the area are
 * doused"; spells/spell-descriptions/gust-of-wind: "it extinguishes candles and similar unprotected flames in the area".
 */
export const DOUSED_BY: ReadonlySet<string> = new Set(["Sleet Storm", "Gust of Wind"]);
/** Whether such a light is a flame in the open: a torch or a candle. A lantern keeps the weather off its own. */
export const douses = (g: Given): boolean => isLamp(g) && !lampNamed(g.source)!.oil;
/** Two of these are the same light: what is in a hand, or what stands on one square. */
export const sameLight = (a: Pick<Given, "word" | "lies">, b: Pick<Given, "word" | "lies">): boolean => (heldOf(a) === "down") === (heldOf(b) === "down") && a.lies?.x === b.lies?.x && a.lies?.y === b.lies?.y;

/** What becomes of a light as somebody does something with it. `from`: how it was, when it was burning already. */
export interface LampTurn {
  name: string;
  from?: Held;
  to?: Held;
}

// ---- what else gives light ----------------------------------------------------------------------

/** A spell or a feature that lights up whoever it is on. */
export interface SpellGlow extends Glow {
  /** Whoever it is on "can't benefit from the Invisible condition". */
  shows?: true;
}

/** By the name of what left it on them, each in the book's own words (spells/spell-descriptions). */
export const SPELL_GLOWS: Readonly<Record<string, SpellGlow>> = {
  // "the object sheds Bright Light in a 20-foot radius and Dim Light for an additional 20 feet"
  Light: { bright: 20, dim: 20 },
  // "casts Bright Light in a 20-foot radius and Dim Light for an additional 20 feet"
  "Continual Flame": { bright: 20, dim: 20 },
  // "it sheds Bright Light in a 20-foot radius and Dim Light for an additional 20 feet"
  "Produce Flame": { bright: 20, dim: 20 },
  // "it emits Dim Light in a 10-foot radius and can't benefit from the Invisible condition"
  "Starry Wisp": { bright: 0, dim: 10, shows: true },
  // "objects and affected creatures shed Dim Light in a 10-foot radius and can't benefit from the Invisible condition"
  "Faerie Fire": { bright: 0, dim: 10, shows: true },
  // "the target sheds Bright Light in a 5-foot radius, attack rolls against it have Advantage, and it can't benefit from the Invisible condition"
  "Shining Smite": { bright: 5, dim: 0, shows: true },
  // "shedding Bright Light in a 10-foot radius and Dim Light for an additional 10 feet"
  "Fire Shield": { bright: 10, dim: 10 },
  // "The flaming blade sheds Bright Light in a 10-foot radius and Dim Light for an additional 10 feet."
  "Flame Blade": { bright: 10, dim: 10 },
  // "It sheds Bright Light in a 30-foot radius and Dim Light for an additional 30 feet. This light is sunlight."
  Sunbeam: { bright: 30, dim: 30, sun: true },
};
/** What a spell leaves on somebody that lights them up, whatever else it does to them. */
const LIGHTS_UP: ReadonlySet<string> = new Set(["glows", "lit", "flames"]);
export const glowOf = (g: Pick<Given, "what" | "source" | "glow">): SpellGlow | undefined => g.glow ?? (LIGHTS_UP.has(g.what) ? SPELL_GLOWS[g.source] : undefined);

/** What keeps somebody from being unseen, whatever hides them: the light that clings to them. Nothing where there is none. */
export const shownBy = (on: readonly Given[], personId: number): string | undefined => on.find((g) => g.personId === personId && glowOf(g)?.shows)?.source;
/** Why hiding does nothing for them. */
export const shownWhy = (who: string, source: string): string => `${source} clings to ${who}, and nobody loses sight of them while it does.`;

/** classes/paladin/paladin-subclass-oath-of-devotion/level-3-sacred-weapon: "The weapon also emits Bright Light in a 20-foot radius and Dim Light 20 feet beyond that." */
export const SACRED_WEAPON: Glow = { bright: 20, dim: 20 };

/** An area that is lit: so many feet of it are bright, and as the book has it dim for so many more. */
export const AREA_GLOWS: Readonly<Record<string, Glow>> = {
  // "The sunlight's area is Bright Light and sheds Dim Light for an additional 60 feet."
  Daylight: { bright: 60, dim: 60, sun: true },
  // "Until the spell ends, Dim Light fills the Cylinder"
  Moonbeam: { bright: 0, dim: 5 },
  // "it sheds Bright Light in a 20-foot radius and Dim Light for an additional 20 feet"
  "Flaming Sphere": { bright: 20, dim: 20 },
  // "each light sheds Dim Light in a 10-foot radius"
  "Dancing Lights": { bright: 0, dim: 10 },
};

/**
 * spells/spell-descriptions/darkness: "If any of this spell's area overlaps with an area of Bright Light or Dim Light
 * created by a spell of level 2 or lower, that other spell is dispelled." spells/spell-descriptions/daylight: "If any of
 * this spell's area overlaps with an area of Darkness created by a spell of level 3 or lower, that other spell is
 * dispelled."
 */
export const DARK_ENDS = 2;
export const DAY_ENDS = 3;

// ---- what is said of it ---------------------------------------------------------------------------

const feet = (g: Glow): string =>
  [g.bright > 0 ? `${g.sun ? "sunlight" : "Bright Light"} for ${g.bright} feet` : "", g.dim > 0 ? `Dim Light for ${g.dim}${g.bright > 0 ? " more" : " feet"}` : ""].filter(Boolean).join(" and ");

/** How far it goes, in words: bright for so many feet, and dim for so many more. */
export const glowWords = (g: Glow, cone?: boolean): string => (cone ? `${feet(g)}, in a Cone` : feet(g));

/** What somebody has who has a light about them, for the lists. */
export function glowsWords(g: Pick<Given, "who" | "source" | "word" | "what" | "cast" | "glow">): string {
  if (g.glow) return `${g.who} is ablaze, and gives light: ${g.source}`;
  const lamp = g.cast ? undefined : lampNamed(g.source);
  if (!lamp) return `${g.who} sheds light (${g.source}): ${glowWords(SPELL_GLOWS[g.source] ?? { bright: 0, dim: 0 })}`;
  const held = heldOf(g);
  const shed = glowWords(held === "low" ? lamp.low! : lamp.glow, lamp.cone);
  return held === "down" ? `${g.who}'s ${lamp.name} burns where they set it down: ${shed}` : `${g.who} has a lit ${lamp.name} in hand${held === "low" ? ", its hood lowered" : ""}: ${shed}`;
}

/** The line of what somebody does with a light. */
export function lampLine(who: string, l: Lamp, t: LampTurn): string {
  if (!t.to) return `${who} puts out ${l.the}.`;
  if (!t.from) return `${who} lights a ${l.name.toLowerCase()}.`;
  if (t.to === "down") return `${who} sets ${l.the} down, still burning.`;
  if (t.from === "down") return `${who} takes up ${l.the} again.`;
  return t.to === "low" ? `${who} lowers the hood of ${l.the}.` : `${who} raises the hood of ${l.the}.`;
}

/** As magical Darkness takes a spell's light, and as Daylight takes the Darkness. */
export const darkTakes = (spell: string, dark: string): string => `The magical ${dark.toLowerCase()} swallows the light of ${spell}, and that spell ends.`;
export const dayTakes = (spell: string, day: string): string => `${day} falls on the ${spell.toLowerCase()}, and that spell ends.`;
