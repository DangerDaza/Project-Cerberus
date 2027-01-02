// The sheet of somebody with levels in more than one class (character-creation/multiclassing). Shared by the server and
// the screen. Pure.
//
// Each class is worked out by the steps of the maker (rulebook-maker.ts), as they work out the one class of anyone else,
// and the sheets are put together here: what the book adds up by class is added up, and what it counts by the whole
// character, such as the Proficiency Bonus, is counted so. Somebody of one class goes straight to the maker.

import type { BackgroundEntry, ClassEntry, SpeciesEntry, WeaponEntry } from "./rulebook.ts";
import { armorClassOf, hindersOf } from "./rulebook-armor.ts";
import { fasterBy, readSkills, speciesKey } from "./rulebook-character.ts";
import { featEntry, featFeatures } from "./rulebook-featlist.ts";
import { hitPointsAt, pooledDice } from "./rulebook-full.ts";
import type { Character } from "./rulebook-levels.ts";
import { makeCharacter, makerPlan, proficientWith, settleScores, type MadeCharacter, type MakerBook, type MakerChoices, type PartIn, type ScorePart } from "./rulebook-maker.ts";
import { asOther, keyOfClass, orderOf, partsOf, totalLevel } from "./rulebook-multi.ts";
import { giftsOf } from "./rulebook-picks.ts";
import { ABILITIES, ABILITY_NAME, SKILLS, TOOLS, abilityModifier, type Sheet, type SkillId } from "./rulebook-play.ts";
import { slotWords, slotsOfAll, type Casting, type SheetSpell } from "./rulebook-spells.ts";
import type { ClassKey } from "./rulebook-classkeys.ts";

export interface MadeWhole extends MadeCharacter {
  /** What each of their classes came to, the one they began with first. One, for somebody of one class. */
  parts: MadeCharacter[];
}

const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];
/** Lines of one class that say a number only the whole character has. They are written again below. */
const WHOLE_LINES = /^(Hit Points are|Armor Class is|Speed is|They cast spells with|Wearing|They wear|What their class lets them use)/;

/** The classes of the book a character has, as each reads for them: the ones they did not begin with hold only what they gain. */
export function entriesOf(c: Pick<Character, "cls" | "also">, classes: readonly ClassEntry[]): ClassEntry[] {
  return partsOf(c as Character).flatMap((p, i) => {
    const found = classes.find((x) => keyOfClass(x.id) === keyOfClass(p.cls));
    return found ? [i === 0 ? found : asOther(found)] : [];
  });
}

/**
 * The sheet a character comes to by the classes they have and the choices kept for each. `classes`: the classes of the
 * book, where those beside the first are found.
 */
export function makeWhole(
  c: Character & { choices: MakerChoices },
  origin: { cls: ClassEntry; classes?: readonly ClassEntry[]; background: BackgroundEntry | null; species: SpeciesEntry | null; book: MakerBook },
  opts: { full: boolean; had?: readonly string[] },
): MadeWhole {
  const { background, species, book } = origin;
  const { full } = opts;
  const views = partsOf<Character>(c);
  if (views.length === 1) {
    const one = makeCharacter(origin.cls, c.level, background, species, c.choices, book, { full, ...(opts.had ? { had: opts.had } : {}), ...(c.own ? { own: c.own } : {}) });
    return { ...one, parts: [one] };
  }
  const entries = entriesOf(c, [origin.cls, ...(origin.classes ?? [])]);
  if (entries.length !== views.length) throw new Error("A class on the sheet is not in the rule book.");
  const total = totalLevel(c);
  const parts = views.map((v, i) => {
    const cls = entries[i]!;
    const plan = makerPlan(cls, v.level, i === 0 ? background : null, i === 0 ? species : null, book);
    const choices = v.choices!;
    return { cls, key: keyOfClass(cls.id) as ClassKey, level: v.level, plan, choices, own: v.own } satisfies ScorePart & { key: ClassKey; level: number };
  });
  const settled = settleScores(parts, orderOf(c), background, book, opts.had);

  // What each class gives that another has to know of: its skills, what its choices add to an attack, and its training.
  const gifts = parts.map((p, i) => {
    const styles = settled.feats[i]!.flatMap((s) => (s.taken && featEntry(s.taken.id, book.feats)?.kind === "style" ? [s.taken.id] : []));
    return giftsOf({ cls: p.cls.id, level: p.level, sub: p.plan.subclass !== null && p.choices.subclass, picks: styles.length > 0 ? { ...p.choices.picks, style: [...(p.choices.picks.style ?? []), ...styles] } : p.choices.picks }, book);
  });
  const skills = parts.map((p, i): SkillId[] => [
    ...p.choices.classSkills,
    ...(i === 0 ? [...(background ? readSkills(background.skillProficiencies) : []), ...(p.choices.speciesSkill ? [p.choices.speciesSkill] : [])] : []),
    ...(gifts[i]!.skills as SkillId[]),
  ]);
  const martial = gifts.some((g) => g.martial) || parts.some((p) => featFeatures({ cls: p.cls.id, level: p.level, choices: p.choices, ownFeats: book.feats }).some((f) => f.gives?.martial && f.level <= p.level));
  const proficient = (w: WeaponEntry): boolean => parts.some((p) => proficientWith(p.cls, w)) || (martial && /^Martial/i.test(w.category));
  const masteries = Object.assign({}, ...gifts.map((g) => g.masteries)) as PartIn["masteries"];

  const made = parts.map((p, i) =>
    makeCharacter(p.cls, p.level, i === 0 ? background : null, i === 0 ? species : null, p.choices, book, {
      full,
      ...(p.own ? { own: p.own } : {}),
      part: {
        at: i,
        total,
        settled,
        known: unique(skills.flatMap((s, j) => (j === i ? [] : s))),
        taken: unique(skills.slice(0, i).flat()),
        expert: unique(parts.slice(0, i).flatMap((x) => x.choices.expertise)),
        proficient,
        ranged: Math.max(...gifts.map((g) => g.ranged)),
        masteries,
        monk: parts.find((x) => x.key === "monk")?.level ?? 0,
      },
    }),
  );

  const first = made[0]!;
  const final = settled.final;
  const sheets = made.map((m) => m.sheet);
  const all = <T>(of: (s: Sheet) => readonly T[] | undefined): T[] => unique(sheets.flatMap((s) => [...(of(s) ?? [])]));
  const has = { saves: all((s) => s.saves), skills: all((s) => s.skills), expertise: all((s) => s.expertise), tools: all((s) => s.tools), features: all((s) => s.features) };
  const sheet: Sheet = {
    ...first.sheet,
    saves: ABILITIES.filter((a) => has.saves.includes(a)),
    skills: SKILLS.map((s) => s.id).filter((id) => has.skills.includes(id)),
    expertise: SKILLS.map((s) => s.id).filter((id) => has.expertise.includes(id)),
    tools: TOOLS.map((t) => t.id).filter((id) => has.tools.includes(id)),
    ...(has.features.length > 0 ? { features: has.features } : {}),
  };
  const lines: string[] = [];
  if (full && first.sheet.vitals) {
    const con = final.con;
    const dwarf = species !== null && speciesKey(species) === "dwarf";
    const dice = sheets.map((s) => ({ count: s.vitals!.hitDice!.count, die: s.vitals!.hitDice!.die }));
    // "You gain the level 1 Hit Points for a class only when your total character level is 1": of every other class
    // each level gives what its later levels do.
    const hpMax = sheets.reduce((n, s, i) => {
      if (i === 0) return s.vitals!.hpMax;
      const { count, die } = dice[i]!;
      const beyond = s.vitals!.hpMax - hitPointsAt(die, count, con);
      return n + hitPointsAt(die, count + 1, con) - hitPointsAt(die, 1, con) + beyond + (dwarf ? count : 0);
    }, 0);
    const worn = first.sheet.worn ?? { armor: "", shield: false };
    const who = { scores: final, worn, character: { cls: c.cls, level: c.level, choices: c.choices, also: views.slice(1).map((v) => ({ cls: v.cls, level: v.level, choices: v.choices })) } };
    const ac = armorClassOf(who, worn, { defense: gifts.some((g) => (g.acInArmor ?? 0) > 0), draconic: parts.some((p) => p.key === "sorcerer" && p.plan.subclass !== null && p.choices.subclass) });
    // The features of two classes that make somebody faster have names of their own, so both count, each by what is worn.
    const heavy = first.sheet.worn?.armor ? hindersOf(who).heavy : false;
    const wornAs = { armor: worn.armor ? { name: worn.armor, armorClass: "", category: heavy ? "Heavy Armor" : "" } : null, shield: worn.shield ? { name: "Shield", armorClass: "+2" } : null };
    const faster = parts.slice(1).reduce((n, p) => n + fasterBy(p.key, p.level, wornAs), 0);
    sheet.vitals = {
      ...first.sheet.vitals,
      hpMax,
      ac: ac.ac,
      speed: first.sheet.vitals.speed + faster,
      resist: all((s) => s.vitals?.resist),
      hitDice: pooledDice(dice)!,
    };
    lines.push(`Hit Points are ${hpMax}: ${listed(dice.map((d, i) => `${d.count}d${d.die} as a ${parts[i]!.cls.name}`))}, counted the fixed way after the first level, with Constitution ${con}. If Constitution is raised, they rise by ${total} for each step its modifier gains.`);
    lines.push(`Armor Class is ${ac.ac}. ${ac.why.join(" ")}`);
    lines.push(`Speed is ${sheet.vitals.speed} feet.`);
    const costs = hindersOf({ ...sheet, character: who.character });
    if (costs.slowerWhy) lines.push(costs.slowerWhy);

    const attacks = sheets.flatMap((s, i) => (s.attacks ?? []).filter((a) => i > 0 || !sheets.slice(1).some((o) => (o.attacks ?? []).some((x) => x.name === a.name))));
    if (attacks.length > 0) sheet.attacks = attacks;
    const casting = castingOf(c, parts, sheets, final);
    if (casting) {
      sheet.casting = casting;
      lines.push(
        `${slotWords(casting)} ${listed(parts.flatMap((p, i) => (sheets[i]!.casting ? [`A ${p.cls.name}'s spells are cast with ${ABILITY_NAME[sheets[i]!.casting!.ability]}`] : [])))}.`,
      );
    }
  }
  lines.push("What their classes let them use while playing, such as the features that are spent or switched on, is under Features on the play screen, and the app counts it.");

  // "Rogue. Skills: 1 more skill from the class's list.": which class still asks.
  const named = (i: number, line: string): string => `${parts[i]!.cls.name}. ${line}`;
  const open = [...settled.open, ...made.flatMap((m, i) => m.open.map((line) => named(i, line)))];
  const problems = [...settled.problems, ...made.flatMap((m, i) => m.problems.map((line) => named(i, line)))];
  const said = unique(made.flatMap((m) => m.left.filter((line) => !line.startsWith("Still to choose. ") && !WHOLE_LINES.test(line))));
  return {
    sheet,
    left: [...open.map((line) => `Still to choose. ${line}`), ...said, ...lines],
    open,
    problems,
    scores: final,
    feats: first.feats,
    picks: first.picks,
    always: made.flatMap((m) => m.always),
    cantrips: made.reduce((n, m) => n + m.cantrips, 0),
    parts: made,
  };
}

/**
 * One list of spells for all their classes. "Each spell you prepare is associated with one of your classes, and you use
 * the spellcasting ability of that class when you cast the spell": a spell two classes give is there once, under the
 * class that casts it better.
 */
function castingOf(c: Character, parts: readonly { key: ClassKey }[], sheets: readonly Sheet[], scores: Sheet["scores"]): Casting | undefined {
  const casters = sheets.flatMap((s, i) => (s.casting ? [{ key: parts[i]!.key, casting: s.casting }] : []));
  const main = casters[0];
  if (!main) return undefined;
  const spells: SheetSpell[] = [];
  for (const { key } of [...casters]) {
    const mine = casters.find((x) => x.key === key)!.casting;
    for (const spell of mine.spells) {
      const at = spells.findIndex((s) => s.name.toLowerCase() === spell.name.toLowerCase());
      if (at < 0) {
        spells.push({ ...spell, of: [key] });
        continue;
      }
      const there = spells[at]!;
      const skill = (k: ClassKey): number => abilityModifier(scores[casters.find((x) => x.key === k)!.casting.ability]);
      const of = skill(key) > skill(there.of![0]!) ? [key, ...there.of!] : [...there.of!, key];
      // A Warlock's Mage Armor is for themselves alone; a Wizard's beside it is cast on anybody (docs/rulebook.md R255).
      const both = (there.per === 0) !== (spell.per === 0);
      const free = Math.max(there.free ?? 0, spell.free ?? 0, both ? Math.max(there.per, spell.per) : 0);
      spells[at] = { ...there, ...(both ? { per: 0, asLevel: 0 } : {}), of, ...(free > 0 ? { free } : {}) };
    }
  }
  const book = casters.find((x) => x.casting.spellbook)?.casting.spellbook;
  return { ability: main.casting.ability, level: totalLevel(c), ...slotsOfAll(c), dc: null, attack: null, spells, ...(book ? { spellbook: book } : {}) };
}
