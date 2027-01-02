// The spells that make somebody something else (docs/rulebook.md R289 to R291): Polymorph, True Polymorph, Shapechange
// and Animal Shapes.
//
// Pure rules, held against the book's sentences by tests/unit/rulebook-polymorph.test.ts. What each spell lets somebody
// become is here, what of their own they keep, and the sheet that comes of it. Who is what now is read back from the
// lines of the story (the Given "reshaped"), and src/server/rulebook/curses.ts lays the sheet over their own for as long
// as that lasts, so nothing has to be put on a sheet or taken off one again.

import type { Given } from "./rulebook-lasting.ts";
import type { Leaves } from "./rulebook-leaves.ts";
import { CHALLENGE_RATINGS, levelOf } from "./rulebook-encounter.ts";
import { vitalsOf } from "./rulebook-full.ts";
import { ABILITIES, SKILLS, type Sheet, type SkillId } from "./rulebook-play.ts";
import type { Ability } from "./rulebook.ts";

/** What one of these spells makes of somebody. */
export interface Shaper {
  spell: string;
  /** What the new form is a form of: a Beast, whatever there is, or whatever lives ("it can't be a Construct or an Undead"). */
  of: "Beast" | "any" | "living" | "guise";
  /** "Large or smaller". */
  upTo?: "Large";
  /** The highest Challenge Rating the spell's own words name. Left out, it goes by the Challenge Rating or level of whoever it is cast on. */
  most?: number;
  /** What of their own they keep, beside their Hit Points and Hit Point Dice, which all four leave them. */
  keeps: {
    /** "Intelligence, Wisdom, and Charisma scores". */
    mind?: true;
    /** Their creature type. */
    kind?: true;
    /** Their skills and saving throws: "proficiencies". */
    skills?: true;
    /** "If you have the Spellcasting feature, you retain it too." */
    casts?: true;
    /** The "ability to communicate". */
    speaks?: true;
    /** What they wear and carry may change with them, in place of melding into the form. */
    gear?: true;
  };
  minutes: number;
  /** "The spell ends early on the target if it has no Temporary Hit Points left." */
  frail?: true;
  /** "if you maintain Concentration on this spell for the full duration, the spell lasts until dispelled." */
  endures?: true;
  /** What another form takes later: "you can take a Magic action to transform the targets again". */
  again?: "self" | "others";
  /** "until the target ends it as a Bonus Action". */
  ends?: true;
  /** It gives no Temporary Hit Points, and nobody concentrates on it. */
  plain?: true;
}

export const POLYMORPH = "Polymorph";
export const TRUE_POLYMORPH = "True Polymorph";
export const SHAPECHANGE = "Shapechange";
export const ANIMAL_SHAPES = "Animal Shapes";

export const SHAPERS: readonly Shaper[] = [
  { spell: POLYMORPH, of: "Beast", keeps: { kind: true }, minutes: 60, frail: true },
  { spell: TRUE_POLYMORPH, of: "any", keeps: {}, minutes: 60, endures: true },
  { spell: SHAPECHANGE, of: "living", keeps: { mind: true, kind: true, skills: true, casts: true, speaks: true, gear: true }, minutes: 60, again: "self" },
  { spell: ANIMAL_SHAPES, of: "Beast", upTo: "Large", most: 4, keeps: { mind: true, kind: true, speaks: true }, minutes: 24 * 60, again: "others", ends: true },
];

export const shaperOf = (spell: string): Shaper | undefined => SHAPERS.find((s) => s.spell === spell);

/**
 * A creature of the book that casts Shapechange casts it in its own way, every one of them (monsters-a-z/deva and the
 * others): "(Beast or Humanoid form only, no Temporary Hit Points gained from the spell, and no Concentration or
 * Temporary Hit Points required to maintain the spell)".
 */
export const GUISE: Shaper = { ...shaperOf(SHAPECHANGE)!, of: "guise", plain: true };
/** The spell as somebody casts it: a creature by its stat block, and everybody else as it is written. */
export const shaperBy = (spell: string, caster: Pick<Sheet, "challenge" | "character">): Shaper | undefined =>
  spell === SHAPECHANGE && caster.challenge !== undefined && !caster.character ? GUISE : shaperOf(spell);

/** Something there is to become. */
export interface Shape {
  name: string;
  /** Its Challenge Rating as printed, and as a number. */
  cr: string;
  value: number;
}

/** What a creature's entry in the book has to say of itself to be a form. */
export interface ShapeOf {
  name: string;
  /** False for the few stat blocks printed with a spell or a magic item, whose numbers hang on who called them. */
  bestiary: boolean;
  type: string;
  sizes: readonly string[];
  challenge: { rating?: string };
}

const SIZES = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];
/** A Challenge Rating as a number: 0.25 for "1/4". */
export const ratingValue = (rating: string): number => (rating.includes("/") ? 1 / Number(rating.split("/")[1]) : Number(rating));

/** Whether a spell can make that of somebody, whoever they are. A swarm is many creatures in one stat block, and nobody becomes many. */
export function canBe(shaper: Shaper, c: ShapeOf): boolean {
  if (!c.bestiary || c.challenge.rating === undefined || !CHALLENGE_RATINGS.includes(c.challenge.rating) || /^swarm\b/i.test(c.type)) return false;
  const type = c.type.split(" ")[0];
  if (shaper.of === "Beast" && type !== "Beast") return false;
  if (shaper.of === "guise" && type !== "Beast" && type !== "Humanoid") return false;
  if (shaper.of === "living" && (type === "Construct" || type === "Undead")) return false;
  if (shaper.upTo && Math.min(...c.sizes.map((s) => SIZES.indexOf(s))) > SIZES.indexOf(shaper.upTo)) return false;
  return shaper.most === undefined || ratingValue(c.challenge.rating) <= shaper.most;
}

/**
 * The highest Challenge Rating somebody can be given the shape of: "a Challenge Rating equal to or less than the
 * target's (or the target's level if it doesn't have a Challenge Rating)". Somebody whose sheet has neither is worth
 * what a commoner is, whose stat block has a Challenge Rating of 0.
 */
export const shapeRank = (sheet: Sheet | undefined): number => (sheet?.challenge ? ratingValue(sheet.challenge.rating) : (levelOf(sheet) ?? 0));
export const shapeLimit = (shaper: Shaper, sheet: Sheet | undefined): number => shaper.most ?? shapeRank(sheet);

const rating = (value: number): string => CHALLENGE_RATINGS.find((r) => ratingValue(r) === value) ?? String(value);
export const tooMuch = (shape: Shape, who: string, sheet: Sheet | undefined): string =>
  `${shape.name} has a Challenge Rating of ${shape.cr}, and ${who} can become nothing above ${rating(shapeRank(sheet))}, ${sheet?.challenge ? "their own" : levelOf(sheet) ? "their level" : "having no Challenge Rating and no level on their sheet"}.`;

/** What a casting leaves on somebody it makes something of. */
export const shapeLeaves = (shaper: Shaper) => (form = ""): readonly Leaves[] => [
  { what: "reshaped", until: "fight", minutes: shaper.minutes, word: form, ...(shaper.frail ? { frail: true as const } : {}), ...(shaper.endures ? { endures: true as const } : {}) },
];

/** A form of the book: the sheet it works out to, and the modifiers its stat block prints. */
export interface ShapeForm {
  id: string;
  name: string;
  sheet: Sheet;
  saves: Record<Ability, number>;
  skills: Partial<Record<SkillId, number>>;
}

/**
 * Somebody's sheet as the one a spell made of them.
 *
 * spells/spell-descriptions/polymorph: "The target's game statistics are replaced by the stat block of the chosen Beast,
 * but the target retains its alignment, personality, creature type, Hit Points, and Hit Point Dice." So everything is the
 * form's: its scores, its Armor Class and Speeds, its attacks and actions, what it is proof against, and nothing of a
 * class or a species is left. What the spell lets them keep is put back.
 *
 * Their spellcasting stays on the sheet, since what they hold and the slots they have spent are theirs still; whether
 * they can cast anything is asked of the spell (`keeps.casts`). Never save this one.
 */
export function reshapedSheet(own: Sheet, form: ShapeForm, shaper: Shaper): Sheet {
  const mine = vitalsOf(own);
  const theirs = form.sheet;
  const { kind, challenge: _worth, casting: _spells, ...its } = theirs;
  const keeps = shaper.keeps;
  return {
    ...its,
    ...(keeps.mind ? { scores: { ...theirs.scores, int: own.scores.int, wis: own.scores.wis, cha: own.scores.cha } } : {}),
    ...(keeps.skills
      ? {
          proficiency: own.proficiency,
          skills: SKILLS.map((s) => s.id).filter((id) => own.skills.includes(id) || theirs.skills.includes(id)),
          expertise: own.expertise,
          saves: ABILITIES.filter((a) => own.saves.includes(a) || theirs.saves.includes(a)),
          tools: own.tools,
          shape: { id: form.id, name: form.name, saves: form.saves, skills: form.skills },
        }
      : {}),
    vitals: { ...vitalsOf(theirs), hpMax: mine.hpMax, hitDice: mine.hitDice, deathSaves: mine.deathSaves },
    ...(keeps.kind ? (own.kind ? { kind: own.kind } : {}) : kind ? { kind } : {}),
    // What they are worth to whoever beats them is what they are.
    ...(own.challenge ? { challenge: own.challenge } : {}),
    ...(own.casting ? { casting: own.casting } : {}),
    ...(own.experience !== undefined ? { experience: own.experience } : {}),
    ...(own.companion ? { companion: own.companion } : {}),
    ...(own.called ? { called: own.called } : {}),
    ...(own.familiar ? { familiar: own.familiar } : {}),
  };
}

// ---- in words --------------------------------------------------------------------------------------

const a = (name: string): string => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;

/** What somebody is now, by the last of these spells that took hold of them. */
export const reshapedOf = (on: readonly Given[], personId: number): Given | undefined => on.findLast((g) => g.what === "reshaped" && g.personId === personId);
/** What a casting says of somebody it made something of. */
export const becomesSays = (who: string, form: string): string => `${who} becomes ${a(form)}.`;
export const ownAgainSays = (who: string): string => `${who} has their own shape again.`;
export const staysSays = (who: string, form: string, spell: string): string => `${spell} was held for its whole hour: ${who} stays ${a(form)} until the spell is dispelled.`;
/** Why somebody in such a shape casts nothing. */
export const mutedWhy = (who: string, form: string): string => `${who} is ${a(form)} by a spell, and casts nothing in that shape.`;
export const meldedWhy = (who: string, form: string): string => `${who} is ${a(form)} by a spell: what they wear and carry has melded into that shape, and they cannot use it.`;
/** What the narrator is told of them. */
export function reshapedTold(g: Pick<Given, "word" | "source">): string {
  const keeps = shaperOf(g.source)?.keeps ?? {};
  const mute = keeps.speaks ? "" : ", and cannot speak";
  return `${a(g.word ?? "something else")} now, by a spell, in body${keeps.mind ? "" : " and in wits"}. They are still who they are at heart, and know their friends${mute}${keeps.gear ? "" : ". What they wore and carried is gone into that shape"}`;
}

// ---- later ------------------------------------------------------------------------------------------

export const SHAPE_AGAIN = "Another shape";
export const SHAPE_BACK = "Own shape again";
export const againText = (shaper: Shaper): string =>
  shaper.again === "self" ? "They shape-shift into a different form. The Temporary Hit Points they have stay as they are." : "Those under the spell are transformed again. The Temporary Hit Points they have stay as they are.";

export const keepsOfShaper: Readonly<Record<string, string>> = {
  [POLYMORPH]:
    "For an hour at most, while Polymorph is held, they are that Beast: its scores, Armor Class, Speeds, attacks and actions, with nothing of a class or a species. They keep their own Hit Points, and have Temporary Hit Points equal to the Beast's. The spell ends when those are gone, and they cast nothing and cannot use what they carry.",
  [TRUE_POLYMORPH]:
    "For an hour at most, while True Polymorph is held, they are that creature, with nothing of a class or a species. They keep their own Hit Points, and have Temporary Hit Points equal to the creature's, which go with the spell. They cast nothing and cannot use what they carry. Held for the whole hour, it lasts until it is dispelled. Turning somebody into an object, or an object into a creature, is yours to tell.",
  [SHAPECHANGE]:
    "For an hour at most, while Shapechange is held, its caster is that creature, and keeps their Hit Points, Intelligence, Wisdom, Charisma, proficiencies and spells. They have Temporary Hit Points equal to the first form's, which go with the spell. Another shape takes a Magic action, under Features. The form has to be of a sort they have seen.",
  [ANIMAL_SHAPES]:
    "For 24 hours they are that Beast, and keep their Hit Points, Intelligence, Wisdom and Charisma. They have Temporary Hit Points equal to the first form's, which go with the spell. They cast nothing and cannot use what they carry. Under Features, its caster gives them another shape with a Magic action, and each of them ends it for themselves with a Bonus Action.",
};
