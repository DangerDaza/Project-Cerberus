// The Grapple and Shove options of an Unarmed Strike, and getting out of a grip (docs/rulebook.md R82).
//
// rules-glossary/rules-definitions/unarmed-strike: "The target must succeed on a Strength or Dexterity saving throw (it
// chooses which), or it has the Grappled condition. The DC for the saving throw and any escape attempts equals 8 plus
// your Strength modifier and Proficiency Bonus. This grapple is possible only if the target is no more than one size
// larger than you and if you have a hand free to grab it."
//
// Who holds whom is read back from the lines like everything else a fight leaves on somebody (rulebook-lasting.ts):
// `escape` on what was given says that it is a grip, and what getting out of it is rolled against.

import { inHand } from "./rulebook-lamps.ts";
import { firesOf } from "./rulebook-wield.ts";
import { martialArtsEnded, type Worn } from "./rulebook-armor.ts";
import { weaponOf } from "./rulebook-mastery.ts";
import { twoHands } from "./rulebook-hits.ts";
import { tiedUp } from "./rulebook-clings.ts";
import type { Attack } from "./rulebook-attack.ts";
import type { Given, GivenCondition } from "./rulebook-lasting.ts";
import type { ReadyOn } from "./rulebook-ready.ts";
import { CREATURE_SIZES, abilityModifier, type CreatureSize, type Sheet } from "./rulebook-play.ts";
import { classLevel } from "./rulebook-multi.ts";

/** What can be asked for: the three ways an Unarmed Strike does something other than harm, getting out of a grip, and letting go. */
export const GRABS = [
  { id: "grapple", name: "Grapple", does: "They are held: their Speed is 0, and they fight worse against anyone but whoever holds them" },
  { id: "prone", name: "Shove down", does: "They are on the ground" },
  { id: "push", name: "Shove back", does: "They are pushed 5 feet away" },
  { id: "escape", name: "Get free", does: "An action: Athletics or Acrobatics against the grip" },
  { id: "release", name: "Let go", does: "It takes no action" },
] as const;
export type Grab = (typeof GRABS)[number]["id"];

export interface GrabRequest {
  personId: number;
  /** Whom it is done to; for "escape", whose grip it is; for "break", who is held, which is themselves unless they free somebody beside them. */
  targetId: number;
  /**
   * "break": a Strength (Athletics) check against what a spell holds someone with (src/shared/rulebook-breakfree.ts).
   * "leave": they walk out of a spell's area they stand in (src/shared/rulebook-area.ts), which rolls nothing.
   * "help": the Help action against an enemy within 5 feet (src/shared/rulebook-help.ts), which rolls nothing.
   * "height": they rise or come down to `feet`, or have whoever they levitate do so (src/shared/rulebook-aloft.ts).
   * "order": a word to somebody they rule, or the way everybody their Compulsion has is to go. "wake": they shake somebody
   * out of a spell's sleep (src/shared/rulebook-mind.ts). Neither rolls anything.
   * "douse": they put out the fire on themselves, or on somebody beside them (src/shared/rulebook-fire.ts), which rolls nothing.
   * "stanch": they close a wound that bleeds on, their own or that of somebody beside them (src/shared/rulebook-wound.ts).
   * "cut": an attack at the web that holds them, or somebody beside them (src/shared/rulebook-web.ts); `attack` is what they
   * strike it with, and left out it is whichever of theirs harms it most.
   * "hide": the Hide action (src/shared/rulebook-hide.ts): a Dexterity (Stealth) check, done to nobody.
   * "search": the Search action (src/shared/rulebook-search.ts): a Wisdom (Perception) check for every enemy who is hidden.
   * "ready": the Ready action (src/shared/rulebook-ready.ts), which rolls nothing until what it waits for happens.
   */
  does: Grab | "break" | "leave" | "help" | "hide" | "search" | "ready" | "height" | "order" | "wake" | "douse" | "stanch" | "cut";
  /** For "ready": what they wait for, the one enemy it is about (left out: any), and what they do then: an attack of theirs, or a spell. */
  on?: ReadyOn;
  of?: number;
  attack?: string;
  how?: "melee" | "ranged";
  spell?: string;
  slot?: number;
  free?: boolean;
  /** For "order": what somebody ruled is to do, or which way a Compulsion points; and whom they are to go for (src/shared/rulebook-mind.ts). */
  word?: string;
  at?: number;
  /** For "height": how high they are to be. */
  feet?: number;
  /** For "break" and "leave": whose spell it is, and which. */
  by?: number;
  source?: string;
  /** For "leave": the Dash action may pay for the way where their feet alone do not. */
  dash?: boolean;
}

/** The name an Unarmed Strike's own grip goes by. A grip by any other name is a stat block's: a claw, a tentacle, a jaw. */
export const GRAPPLE = "Grapple";

const sizeAt = (size: CreatureSize | undefined): number => CREATURE_SIZES.indexOf(size ?? "medium");
/** How many sizes larger the first is than the second. A sheet that does not say is taken to be Medium. */
export const sizesOver = (a: Pick<Sheet, "size">, b: Pick<Sheet, "size">): number => sizeAt(a.size) - sizeAt(b.size);

/**
 * What the saving throw and every try at getting free are rolled against. classes/monk/monk-class-features/
 * level-1-martial-arts: "when you use the Grapple or Shove option of your Unarmed Strike, you can use your Dexterity
 * modifier instead of your Strength modifier to determine the save DC".
 */
export function grabDc(sheet: Pick<Sheet, "scores" | "proficiency" | "character" | "worn">): number {
  const str = abilityModifier(sheet.scores.str);
  const dex = classLevel(sheet.character, "monk") > 0 && !martialArtsEnded(sheet) ? abilityModifier(sheet.scores.dex) : str;
  return 8 + Math.max(str, dex) + sheet.proficiency;
}

// ---- who holds whom ----------------------------------------------------------------------------

/** The grips somebody is in, and those they have on others. */
export const heldBy = (on: readonly Given[], personId: number): Given[] => on.filter((g) => g.what === "grappled" && g.escape !== undefined && g.personId === personId);
export const holding = (on: readonly Given[], personId: number): Given[] => on.filter((g) => g.what === "grappled" && g.escape !== undefined && g.by === personId);

// ---- hands ---------------------------------------------------------------------------------------

/** A shield takes a hand, and so does everybody they hold and every light they carry (docs/rulebook.md R245). */
export const freeHands = (worn: Worn | undefined, on: readonly Given[], personId: number): number => 2 - (worn?.shield ? 1 : 0) - holding(on, personId).filter((g) => g.source === GRAPPLE).length - inHand(on, personId).length;

/** Why somebody has no hand for a weapon while they hold somebody or a light, or nothing. A blow with the body needs none. */
export function handsWhy(sheet: Pick<Sheet, "worn">, on: readonly Given[], personId: number, attack: Pick<Attack, "name" | "damage">, how: "melee" | "ranged"): string {
  // What clings to somebody, or has closed around them, can make no such attack meanwhile (docs/rulebook.md R222).
  const tied = tiedUp(on, personId, attack.name);
  if (tied) return tied;
  const held = holding(on, personId).filter((g) => g.source === GRAPPLE);
  const lamps = inHand(on, personId);
  const weapon = weaponOf(attack);
  if ((held.length === 0 && lamps.length === 0) || !weapon) return "";
  // A shot takes both: "you need a free hand to load a one-handed weapon" (R81).
  const needs = twoHands(attack, how) || firesOf(attack, how) ? 2 : 1;
  const free = freeHands(sheet.worn, on, personId);
  if (needs <= free) return "";
  return `${attack.name} takes ${needs === 2 ? "two hands" : "a hand"}, and ${free <= 0 ? "none is" : "only one is"} free while they hold ${[...held.map((g) => g.who), ...lamps.map((g) => (g.cast ? g.source : `a lit ${g.source.toLowerCase()}`))].join(" and ")}. ${held.length > 0 ? "Let go first" : lamps[0]!.cast ? "End it first" : "Set it down first"}, or use something else.`;
}

/** Why a Grapple or a Shove cannot be tried on somebody, or nothing. */
export function grabWhy(does: "grapple" | "prone" | "push", by: Pick<Sheet, "size" | "worn">, target: { sheet: Pick<Sheet, "size">; name: string; personId: number; prone: boolean }, on: readonly Given[], personId: number): string {
  // "possible only if the target is no more than one size larger than you", of both options.
  if (sizesOver(target.sheet, by) > 1) return `${target.name} is too large for it: one size larger is the most.`;
  if (does === "prone" && target.prone) return `${target.name} is on the ground already.`;
  if (does !== "grapple") return "";
  if (holding(on, personId).some((g) => g.personId === target.personId)) return `They hold ${target.name} already.`;
  return freeHands(by.worn, on, personId) > 0 ? "" : "They have no hand free to grab with.";
}

// ---- dragging --------------------------------------------------------------------------------------

/**
 * How many feet of moving one foot costs somebody who drags whom they hold (grappled-condition): "every foot of movement
 * costs it 1 extra foot unless you are Tiny or two or more sizes smaller than it".
 * `fast`: they are a Grappler, for whom one of their own size or smaller costs nothing extra (docs/rulebook.md R186).
 */
export const dragCost = (by: Pick<Sheet, "size">, held: readonly Pick<Sheet, "size">[], fast = false): 1 | 2 => (held.some((h) => h.size !== "tiny" && sizesOver(by, h) < (fast ? 0 : 2)) ? 2 : 1);

// ---- what a stat block's own attack does ------------------------------------------------------------

/** What an attack's own words do to whoever it hits, that the app can do by itself. */
export interface RiderDone {
  what: "grappled" | "prone";
  /** The largest it does it to. */
  size?: CreatureSize;
  escape?: number;
  /** "and it has the Restrained condition until the grapple ends". */
  restrained?: true;
  /** The attack of its own that it cannot aim at them meanwhile: "can't be targeted by the crocodile's Tail" (docs/rulebook.md R222). */
  bars?: string;
  /** "Until the grapple ends, the target has the Restrained condition and can't teleport" (the Tarrasque's; docs/rulebook.md R263). */
  stays?: true;
  /** How many it can hold so at once: "from one of two claws". */
  most?: number;
  /** "and the target has the Poisoned condition until the grapple ends" (a Roper's; docs/rulebook.md R273). */
  also?: GivenCondition;
  /** What holds them can be struck by itself, and lets go once it is destroyed: a Roper's tentacle, and how many of them it has is `most`. */
  limb?: { name: string; ac: number; hp: number; immune: readonly string[] };
}

const HOLDS = /(?:If the target is an? (\w+) or smaller creature, it|(?:And the|The) target) has the (?:Grappled condition \(escape DC (\d+)\)(, and it has the Restrained condition until the grapple ends)?(?: from (one of|both|all)\b[^.]*?(two|four|six|eight|ten)?[^.]*)?|Prone condition)\./;
// Said after what holds them, a Kraken's and a Roc's: "from one of ten tentacles, and it has the Restrained condition until the grapple ends."
const FAST_TOO = /, and it has the Restrained condition until the grapple ends\.$/;
const ALSO = /, and the target has the (\w+) condition until the grapple ends\.$/;
const LIMB = /^The (\w+) can be damaged, freeing a creature it has Grappled when destroyed \(AC (\d+), HP (\d+), Immunity to ([\w, ]+?) damage\)\. Damaging the \1 deals no damage to the [\w ]+?, and a destroyed \1 regrows at the start of the [\w ]+?[\u2019']s next turn\.$/;
const NUMBERS: Readonly<Record<string, number>> = { two: 2, four: 4, six: 6, eight: 8, ten: 10 };
/** The same said in a sentence of its own, the Crocodile's: "While Grappled, the target has the Restrained condition and can't be targeted by the crocodile's Tail." What follows the "and" is an attack it cannot aim at them, and anything else stays words. */
const BARS = /^can[\u2019']t be targeted by the [\w ]+?[\u2019']s (\w+)$/;
const HELD_FAST = /^(While Grappled|Until the grapple ends), the target has the Restrained condition(?: and (can[\u2019']t [^.]+))?\./;

/** Reads one of the two from an attack's rider, and what of the rider is left to the player. Nothing when it says neither plainly. */
export function riderDone(rider: string): { does: RiderDone; left: string; words: string } | null {
  const m = HOLDS.exec(rider);
  if (!m) return null;
  const size = CREATURE_SIZES.find((s) => s === m[1]?.toLowerCase());
  // A size the app does not know, or a condition before it ("moved 20+ feet straight toward it"), stays with the player.
  if (m[1] && !size) return null;
  const grip = m[2] !== undefined;
  const after = rider.slice(m.index + m[0].length).trim();
  const fast = grip ? HELD_FAST.exec(after) : null;
  const bars = fast?.[2] ? BARS.exec(fast[2])?.[1] : undefined;
  const stays = /^can[\u2019']t teleport$/.test(fast?.[2] ?? "");
  const also = grip ? ALSO.exec(m[0])?.[1]?.toLowerCase() : undefined;
  const limb = grip && !fast ? LIMB.exec(after) : null;
  const rest = limb ? "" : fast ? `${fast[2] && !bars && !stays ? `${fast[1]}, the target ${fast[2]}.` : ""}${after.slice(fast[0].length)}` : after;
  const count = NUMBERS[/\b(two|four|six|eight|ten)\b/.exec(m[0].split(" from ")[1] ?? "")?.[1] ?? ""];
  return {
    does: { what: grip ? "grappled" : "prone", ...(size ? { size } : {}), ...(grip ? { escape: Number(m[2]) } : {}), ...(m[3] || fast || FAST_TOO.test(m[0]) ? { restrained: true as const } : {}), ...(also === "poisoned" ? { also } : {}), ...(limb ? { limb: { name: limb[1]!, ac: Number(limb[2]), hp: Number(limb[3]), immune: limb[4]!.split(/,? and |, /) } } : {}), ...(bars ? { bars } : {}), ...(stays ? { stays: true as const } : {}), ...(m[4] ? { most: m[4] === "one of" ? (count ?? 1) : 1 } : {}) },
    left: `${rider.slice(0, m.index)} ${rest}`.replace(/\s+/g, " ").trim(),
    words: `${m[0]}${limb ? ` ${after}` : fast ? (bars || stays ? ` ${fast[0]}` : ` ${fast[1]}, the target has the Restrained condition.`) : ""}`,
  };
}
