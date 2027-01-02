// A sheet taken from one of the rule book's stat blocks, so that the numbers
// of a Spy, a Guard or a Wolf need not be typed by hand. Shared by the server
// and the screen. Nothing here touches a world.
//
// A stat block prints its numbers worked out: "Stealth +6", a saving throw of
// "+5". A sheet keeps what those are made of: the score, the Proficiency
// Bonus, and whether the creature is proficient. So each printed number is
// taken apart again, by the book's own sums
// (monsters/parts-of-a-stat-block/challenge-rating/proficiency-bonus:
// the bonus "is reflected in saving throws, skills, and other statistics").

import { listed } from "./rulebook-aura.ts";
import type { Ability, CreatureEntry, RuleStatBlock } from "./rulebook.ts";
import { attacksFromStatBlock } from "./rulebook-attack.ts";
import { castingFromStatBlock } from "./rulebook-spells.ts";
import { CHALLENGE_RATINGS } from "./rulebook-encounter.ts";
import { featureOf, featuresFromStatBlock } from "./rulebook-features.ts";
import { vitalsFromStatBlock } from "./rulebook-full.ts";
import { kindFrom } from "./rulebook-kind.ts";
import type { BeastForm } from "./rulebook-shape.ts";
import { TRAIN_ASKS, traitOf, traitsOf } from "./rulebook-traits.ts";
import {
  ABILITIES,
  ABILITY_NAME,
  CREATURE_SIZES,
  PROFICIENCY_MAX,
  PROFICIENCY_MIN,
  SCORE_MAX,
  SCORE_MIN,
  SKILLS,
  TOOLS,
  abilityModifier,
  signed,
  skillFrom,
  skillOf,
  toolFrom,
  type CreatureSize,
  type Sheet,
  type SkillId,
  type ToolId,
} from "./rulebook-play.ts";

/** The parts of a stat block a sheet is made from. */
export type StatBlockNumbers = Pick<CreatureEntry, "name" | "abilities" | "challenge" | "fields" | "armorClass" | "hitPoints" | "initiative"> & Partial<Pick<CreatureEntry, "sizes" | "type">>;

export interface SheetFromBook {
  sheet: Sheet;
  /**
   * Whatever the sheet could not take over exactly, in plain words: a bonus
   * the book prints that its own sums do not give, or a Proficiency Bonus the
   * book leaves to somebody else. Empty for nearly every stat block.
   */
  notes: string[];
  /** The same for Hit Points, Armor Class and Initiative. Shown only where a fight is counted. */
  fightNotes?: string[];
}

const within = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, Math.round(n)));

/** "Perception +10, Stealth +5" as skills and the bonus printed for each. Anything that is no skill of the book's is left out. */
export function readSkillsLine(line: string): { skill: SkillId; bonus: number }[] {
  const out: { skill: SkillId; bonus: number }[] = [];
  for (const part of line.split(",")) {
    const m = /^\s*([A-Za-z][A-Za-z ]*?)\s*([+\u2212\u2013-])\s*(\d+)\s*$/.exec(part);
    const skill = m ? skillFrom(m[1] ?? "") : undefined;
    if (!m || !skill) continue;
    out.push({ skill, bonus: Number(m[3]) * (m[2] === "+" ? 1 : -1) });
  }
  return out;
}

/**
 * The tools among a stat block's gear: "Hand Crossbow, Thieves’ Tools" gives
 * Thieves' Tools. By equipment/tools/tool-proficiency, "a monster has
 * proficiency with any tool in its stat block". Anything else it carries is
 * left out.
 */
export function readGearLine(line: string): ToolId[] {
  const found = new Set<ToolId>();
  for (const piece of line.split(/[,;]/)) {
    const tool = toolFrom(piece.replace(/\(.*?\)/g, " ").replace(/\*/g, "").trim());
    if (tool) found.add(tool);
  }
  return TOOLS.map((t) => t.id).filter((id) => found.has(id));
}

/**
 * The sheet a stat block works out to.
 *
 * - Scores are the block's own.
 * - The Proficiency Bonus is the one beside its Challenge Rating. A few
 *   summoned creatures have none of their own ("PB equals your Proficiency
 *   Bonus"); those start at the lowest and a note says so.
 * - A saving throw printed higher than the score alone gives is one the
 *   creature is proficient in.
 * - A skill the block lists is one it is proficient in. Where the number
 *   printed is nearer to twice the Proficiency Bonus than to once, it has
 *   Expertise in it.
 * - A tool among its gear is one it is proficient with.
 * - Where the sheet's number then differs from the one printed, a note says
 *   both. The sheet keeps to the book's rules, not to the slip.
 */
export function sheetFromStatBlock(block: StatBlockNumbers, asPrinted?: Pick<RuleStatBlock, "name" | "sections">): SheetFromBook {
  const notes: string[] = [];
  const scores = Object.fromEntries(ABILITIES.map((a) => [a, within(block.abilities[a].score, SCORE_MIN, SCORE_MAX)])) as Record<Ability, number>;

  const printed = block.challenge.proficiencyBonus;
  const proficiency = within(printed ?? PROFICIENCY_MIN, PROFICIENCY_MIN, PROFICIENCY_MAX);
  if (printed === undefined) {
    notes.push(
      `The rule book gives ${block.name} no Proficiency Bonus of its own: it takes the bonus of whoever called it up. This sheet starts it at ${signed(PROFICIENCY_MIN)}.`,
    );
  }

  const saves: Ability[] = [];
  for (const a of ABILITIES) {
    const mod = abilityModifier(scores[a]);
    const save = block.abilities[a].save;
    if (save > mod) saves.push(a);
    const gives = mod + (save > mod ? proficiency : 0);
    if (printed !== undefined && gives !== save) {
      notes.push(`The rule book prints its ${ABILITY_NAME[a]} saving throw as ${signed(save)}. By the book's own sums it is ${signed(gives)}, and that is what this sheet gives.`);
    }
  }

  const onLine = new Map<SkillId, number>();
  for (const { skill, bonus } of readSkillsLine(block.fields.Skills ?? "")) onLine.set(skill, bonus);
  const skills: SkillId[] = [];
  const expertise: SkillId[] = [];
  for (const s of SKILLS) {
    const bonus = onLine.get(s.id);
    if (bonus === undefined) continue;
    const mod = abilityModifier(scores[s.ability]);
    const over = bonus - mod;
    const twice = Math.abs(over - 2 * proficiency) < Math.abs(over - proficiency);
    skills.push(s.id);
    if (twice) expertise.push(s.id);
    const gives = mod + proficiency * (twice ? 2 : 1);
    if (printed !== undefined && gives !== bonus) {
      notes.push(`The rule book prints its ${skillOf(s.id)?.name ?? s.id} as ${signed(bonus)}. By the book's own sums it is ${signed(gives)}, and that is what this sheet gives.`);
    }
  }

  // What a fight needs: read off the same stat block. A world played the Light
  // way keeps it and does not use it.
  const fight = vitalsFromStatBlock(block);
  // Its attacks are in the stat block as printed, under Actions, when that was handed over too.
  const struck = asPrinted ? attacksFromStatBlock(asPrinted) : { attacks: [], notes: [], acts: [], unplayed: [] };
  // So is its Spellcasting: the ability, the numbers it states and its spells by how often each is cast.
  const cast = asPrinted ? castingFromStatBlock(asPrinted) : { notes: [] };
  // And the traits of its that are always on and change a roll: Magic Resistance and Evasion are the two the app plays.
  const features = featuresFromStatBlock(asPrinted, block.fields.Senses);
  // And those that do something by themselves (rulebook-traits.ts).
  const played = traitsOf(struck);
  // What it is worth as an opponent: the Challenge Rating and XP of its own Challenge line. Its XP in a lair is not taken.
  const rating = block.challenge.rating;
  const challenge = rating !== undefined && CHALLENGE_RATINGS.includes(rating) && block.challenge.xp !== undefined ? { rating, xp: block.challenge.xp } : undefined;
  // "Medium or Small" is a choice the book leaves open; the bigger of the two is taken.
  const sizes = (block.sizes ?? []).map((s) => CREATURE_SIZES.indexOf(s.toLowerCase() as CreatureSize)).filter((i) => i >= 0);
  const size = CREATURE_SIZES[Math.max(...sizes, -1)];
  // What kind of creature it is: the type its heading names.
  const kind = kindFrom(block.type);
  return {
    sheet: {
      scores,
      proficiency,
      skills,
      expertise,
      saves,
      tools: readGearLine(block.fields.Gear ?? ""),
      vitals: fight.vitals,
      ...(struck.attacks.length > 0 ? { attacks: struck.attacks } : {}),
      ...(struck.multiattack ? { multiattack: struck.multiattack } : {}),
      ...(struck.acts.length > 0 ? { acts: struck.acts } : {}),
      ...(cast.casting ? { casting: cast.casting } : {}),
      ...(features.length > 0 ? { features } : {}),
      ...(challenge ? { challenge } : {}),
      ...(size ? { size } : {}),
      ...(kind ? { kind } : {}),
      ...(kind === "Fiend" && /\bDemon\b/.test(block.type ?? "") ? { demon: true as const } : {}),
    },
    notes,
    fightNotes: [
      ...fight.notes,
      ...struck.notes,
      ...(struck.unplayed.length > 0 ? [`The app does not play all that ${listed(struck.unplayed)} ${struck.unplayed.length === 1 ? "does" : "do"}, so ${struck.unplayed.length === 1 ? "it is" : "they are"} left to the story.`] : []),
      ...cast.notes,
      ...(traitOf(struck, "trained") ? [TRAIN_ASKS] : []),
      ...(played.length > 0 ? [`Of its traits the app plays by itself: ${listed(played.map((t) => t.name))}.`] : []),
      ...(features.length > 0 ? [`Ticked under Features, from its traits: ${features.map((id) => featureOf(id)?.name ?? id).join(", ")}.`] : []),
    ],
  };
}

/**
 * A stat block as a Druid's Wild Shape takes it (src/shared/rulebook-shape.ts):
 * the sheet it works out to, and the saving throw and skill modifiers it
 * prints, as printed. A stat block prints a saving throw for every ability,
 * and a modifier only for the skills on its Skills line.
 */
export function formFromStatBlock(block: StatBlockNumbers & Pick<CreatureEntry, "id">, asPrinted?: Pick<RuleStatBlock, "name" | "sections">): BeastForm {
  const saves = Object.fromEntries(ABILITIES.map((a) => [a, block.abilities[a].save])) as Record<Ability, number>;
  const skills: Partial<Record<SkillId, number>> = {};
  for (const { skill, bonus } of readSkillsLine(block.fields.Skills ?? "")) skills[skill] = bonus;
  return { id: block.id, name: block.name, saves, skills, sheet: sheetFromStatBlock(block, asPrinted).sheet };
}
