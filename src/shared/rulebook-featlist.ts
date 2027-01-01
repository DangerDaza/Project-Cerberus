// Playing by the rule book: the feats somebody takes as they gain levels (docs/rulebook.md R185).
//
// Each class has the Ability Score Improvement feature at some of its levels: "You gain the Ability Score Improvement
// feat or another feat of your choice for which you qualify." At level 19 every class has Epic Boon: "You gain an Epic
// Boon feat or another feat of your choice for which you qualify." The rule book prints seventeen feats: four of an
// origin, two general ones, four Fighting Styles and seven boons (feats/feat-descriptions).
//
// What was taken is kept with the choices of the steps, by the level it was taken at (`MakerChoices.feats`). A level
// with nothing kept is the Ability Score Improvement itself, whose points are kept where they always were. What a feat
// gives is written as the features of a subclass of a world's own are (rulebook-subclass.ts), and played by the same
// lines. None of it is saved into the numbers of a sheet but the score it raises.

import { isMulti, keyOfClass, orderOf, partsOf, reachedAt } from "./rulebook-multi.ts";
import { trainingOf, type WearerClass } from "./rulebook-armor.ts";
import type { OwnBackground } from "./rulebook-background.ts";
import { BOON_LEVEL, CLASS_KEYS, LESSONS_MOST, type ClassKey } from "./rulebook-classkeys.ts";
import { OWN_FEAT, isOwnFeat, ownFeatEntry, type OwnFeat } from "./rulebook-own-feat.ts";
import { STYLES, lessonsId, type PickOption, type Picks } from "./rulebook-picks.ts";
import { ABILITIES, ABILITY_NAME } from "./rulebook-play.ts";
import type { OwnSubclass, SubFeature, SubGift } from "./rulebook-subclass.ts";
import { DAMAGE_TYPES } from "./rulebook-full.ts";
import type { Ability } from "./rulebook.ts";

export { BOON_LEVEL };
/** What an Ability Score Improvement and most feats raise a score to at most, and what a boon does. */
export const FEAT_SCORE_MOST = 20;
export const BOON_SCORE_MOST = 30;
export const IMPROVE = "ability-score-improvement";

/** One feat taken with a level. */
export interface TakenFeat {
  id: string;
  /** The score it raises by 1, where it raises one. */
  ability?: Ability;
  /** For the Ability Score Improvement taken in place of a boon: where its two points go. */
  points?: (Ability | null)[];
}
/** By the level each was taken at. */
export type TakenFeats = Partial<Record<string, TakenFeat>>;

export type FeatKind = "origin" | "general" | "style" | "boon";
export const FEAT_KINDS: Readonly<Record<FeatKind, string>> = { origin: "Origin feat", general: "General feat", style: "Fighting Style feat", boon: "Epic Boon feat" };

/** What a feat can ask for besides a level and a score: a feature, or the training with a kind of armor. "magic": Spellcasting or Pact Magic. */
export type FeatNeed = "style" | "spells" | "magic" | "light" | "medium" | "heavy" | "shield";

export interface FeatEntry {
  id: string;
  name: string;
  kind: FeatKind;
  does: string;
  /** The character level it asks for. Left out: any. */
  from?: number;
  /** One of these scores has to be at least this. */
  least?: { among: readonly Ability[]; score: number };
  /** The class feature or the training it asks for. */
  needs?: FeatNeed;
  /** It raises one of these scores by 1, to this at most. */
  raises?: { among: readonly Ability[]; most: number; /** Only one whose saving throw their class does not give. */ lacking?: true };
  /** "You can take this feat more than once." */
  again?: true;
  /** What the app plays of it, worked out with the ability it raised. */
  features?: (ability: Ability | undefined) => (Omit<SubFeature, "level"> & { level?: number })[];
  /** One of the world's own, as its file has it. */
  own?: OwnFeat;
}

const PHYSICAL = ["Bludgeoning", "Piercing", "Slashing"] as const;
const ANY: readonly Ability[] = ABILITIES;
const boon = (id: string, name: string, does: string, features: FeatEntry["features"], more: Partial<FeatEntry> = {}): FeatEntry => ({
  id,
  name,
  kind: "boon",
  from: BOON_LEVEL,
  does,
  raises: { among: ANY, most: BOON_SCORE_MOST },
  ...(features ? { features } : {}),
  ...more,
});

/** Every feat of the book but the improvement itself: feats/feat-descriptions, in the order the book has its categories. */
const list = (): FeatEntry[] => [
  {
    id: "grappler",
    name: "Grappler",
    kind: "general",
    from: 4,
    least: { among: ["str", "dex"], score: 13 },
    raises: { among: ["str", "dex"], most: FEAT_SCORE_MOST },
    does: "Strength or Dexterity goes up by 1. A hit with an Unarmed Strike of the Attack action can also grapple, once a turn. Advantage on attack rolls against whoever they grapple, and dragging one of their own size or smaller costs no extra movement.",
    features: () => [
      {
        name: "Grappler",
        does: "Once a turn, a hit with an Unarmed Strike of the Attack action can also grapple: tick Punch and Grab. They have Advantage on attack rolls against whoever they grapple, and drag one of their own size or smaller at no extra cost.",
        hits: [{ id: "feat-punch-and-grab", name: "Punch and Grab", says: "Once a turn, with a hit of an Unarmed Strike of the Attack action: the target is grappled as well unless it makes the saving throw.", when: "hit", with: "unarmed", once: true, mine: true, grabs: true }],
        aims: [{ holds: true }],
        gives: { drags: true },
      },
    ],
  },
  { id: "alert", name: "Alert", kind: "origin", does: "Their Proficiency Bonus is added to Initiative." },
  { id: "magic-initiate", name: "Magic Initiate", kind: "origin", again: true, does: "Two cantrips and a level 1 spell from the Cleric, the Druid or the Wizard list. Each time it is taken, another list." },
  { id: "savage-attacker", name: "Savage Attacker", kind: "origin", does: "Once a turn, a weapon's damage dice are rolled twice and the better roll counts." },
  { id: "skilled", name: "Skilled", kind: "origin", again: true, does: "Proficiency in three more skills or tools." },
  ...STYLES.map((s): FeatEntry => ({ id: s.id, name: s.name, kind: "style", needs: "style", does: s.does })),
  boon("boon-of-combat-prowess", "Boon of Combat Prowess", "A score goes up by 1, to 30 at most. When an attack of theirs misses it can hit instead, once until their next turn starts.", () => [
    {
      name: "Boon of Combat Prowess",
      does: "When an attack of theirs misses, it can hit instead. It is a tick on the attack, spent only by a miss, and it is there again when their next turn starts.",
      counts: [{ id: "feat-peerless-aim", name: "Peerless Aim", max: 1, unit: "use", back: "turn" }],
      hits: [{ id: "feat-peerless-aim", name: "Peerless Aim", says: "Should the attack miss, it hits instead. Then not again until their next turn starts.", when: "miss", sure: true, start: true, cost: { id: "feat-peerless-aim", by: 1 } }],
    },
  ]),
  boon("boon-of-dimensional-travel", "Boon of Dimensional Travel", "A score goes up by 1, to 30 at most. Right after the Attack action or the Magic action they can teleport up to 30 feet.", () => [
    {
      name: "Boon of Dimensional Travel",
      does: "Right after they take the Attack action or the Magic action, they can teleport up to 30 feet to an empty space they can see.",
      uses: [{ id: "feat-blink-steps", name: "Blink Steps", takes: "free", mine: true, acted: true, says: "right after the Attack action or the Magic action, they teleport up to 30 feet to an empty space they can see.", line: "{who} is gone, and stands somewhere else.", away: "self" }],
    },
  ]),
  boon("boon-of-fate", "Boon of Fate", "A score goes up by 1, to 30 at most. When anyone within 60 feet succeeds or fails on a d20 roll, 2d4 is added to it or taken off it. Back with Initiative and with any rest.", () => [
    {
      name: "Boon of Fate",
      does: "When they or another creature within 60 feet fails a d20 roll, 2d4 can be added to it, and when an enemy succeeds on one, 2d4 can be taken off it. It is offered at the roll. It is there again when they roll Initiative and with any rest.",
      counts: [{ id: "feat-improve-fate", name: "Improve Fate", max: 1, unit: "use", back: "short", fight: true }],
      uses: [
        { id: "feat-better-fate", name: "Improve Fate", takes: "free", who: "any", within: 60, says: "2d4 is added to a roll that has just failed.", line: "{who} bends fate.", cost: { id: "feat-improve-fate", by: 1 }, roll: { count: 2, sides: 4, plus: 0 }, mends: "spent", rolls: ["check", "save", "attack"] },
        { id: "feat-worse-fate", name: "Improve Fate", takes: "free", who: "any", within: 60, says: "2d4 is taken off an enemy's roll that has just succeeded.", line: "{who} bends fate.", cost: { id: "feat-improve-fate", by: 1 }, roll: { count: 2, sides: 4, plus: 0 }, mends: "spent", spoils: true, rolls: ["check", "save", "attack"] },
      ],
    },
  ]),
  boon(
    "boon-of-irresistible-offense",
    "Boon of Irresistible Offense",
    "Strength or Dexterity goes up by 1, to 30 at most. Their Bludgeoning, Piercing and Slashing damage ignores Resistance, and a 20 on the die of an attack deals that score as extra damage.",
    (ability) => [
      {
        name: "Boon of Irresistible Offense",
        does: `The Bludgeoning, Piercing and Slashing damage they deal ignores Resistance. When the d20 of an attack roll shows a 20, the hit deals extra damage equal to their ${ability ? `${ABILITY_NAME[ability]} score` : "raised score"}. The app does both.`,
        gives: { pierces: [...PHYSICAL], ...(ability ? { fury: ability } : {}) },
      },
    ],
    { raises: { among: ["str", "dex"], most: BOON_SCORE_MOST } },
  ),
  boon(
    "boon-of-spell-recall",
    "Boon of Spell Recall",
    "Intelligence, Wisdom or Charisma goes up by 1, to 30 at most. A spell cast with a slot of level 1 to 4 can leave the slot unspent: a d4 that shows the slot's level.",
    () => [{ name: "Boon of Spell Recall", does: "Whenever they cast a spell with a spell slot of level 1 to 4, a d4 is rolled, and when it shows the slot's level the slot is not spent. The app rolls it.", gives: { recalls: true } }],
    { needs: "spells", raises: { among: ["int", "wis", "cha"], most: BOON_SCORE_MOST } },
  ),
  boon("boon-of-the-night-spirit", "Boon of the Night Spirit", "A score goes up by 1, to 30 at most. In Dim Light or Darkness: Invisible as a Bonus Action, and Resistance to all damage but Psychic and Radiant.", () => [
    {
      name: "Boon of the Night Spirit",
      does: "While they are in Dim Light or Darkness they have Resistance to all damage but Psychic and Radiant, and a Bonus Action makes them Invisible until right after they take an action, a Bonus Action or a Reaction. Say under Features when they are in the dark and when they leave it.",
      states: [{ id: "feat-in-the-dark", name: "In Dim Light or Darkness", ends: ["scene"], resist: DAMAGE_TYPES.filter((t) => t !== "Psychic" && t !== "Radiant") }],
      uses: [
        { id: "feat-into-the-dark", name: "They are in Dim Light or Darkness", takes: "free", not: ["feat-in-the-dark"], says: "Resistance to all damage but Psychic and Radiant for as long as they stay in it.", line: "{who} is one with the dark.", starts: "feat-in-the-dark" },
        { id: "feat-out-of-the-dark", name: "They leave the dark", takes: "free", on: "feat-in-the-dark", says: "the Resistance ends.", line: "{who} steps out of the dark.", stops: "feat-in-the-dark" },
        { id: "feat-merge-with-shadows", name: "Merge with Shadows", takes: "bonus", on: "feat-in-the-dark", says: "they are Invisible until right after they take an action, a Bonus Action or a Reaction.", line: "{who} melts into the shadows.", gives: [{ what: "invisible", to: "self", until: "fight", stirs: true }] },
      ],
    },
  ]),
  boon("boon-of-truesight", "Boon of Truesight", "A score goes up by 1, to 30 at most. Truesight with a range of 60 feet.", () => [
    { name: "Boon of Truesight", does: "Truesight with a range of 60 feet: they see in Darkness, see whoever is Invisible, and are not fooled by a Mirror Image.", gives: { features: ["true-senses"], told: "sees through darkness, illusions and invisibility within 60 feet" } },
  ]),
];
let all: readonly FeatEntry[] | undefined;
/** Made when it is first asked for: the styles are written where a class's choices are, and that file reads this one. */
export const bookFeats = (): readonly FeatEntry[] => (all ??= list());
/** A feat by its id: one of the book's, or one of those the world has of its own. */
export function featEntry(id: string | undefined, own?: readonly OwnFeat[]): FeatEntry | undefined {
  if (!isOwnFeat(id)) return bookFeats().find((f) => f.id === id);
  const mine = own?.find((f) => `${OWN_FEAT}:${f.id}` === id);
  return mine && ownFeatEntry(mine);
}
/** Every feat there is in a world: the book's, then its own by name. */
export const featsIn = (own: readonly OwnFeat[] | undefined): readonly FeatEntry[] => (own && own.length > 0 ? [...bookFeats(), ...own.map(ownFeatEntry)] : bookFeats());
/** The Origin feat the rule book prints under this id: it asks questions of its own (rulebook-born.ts). */
export const isOrigin = (id: string | undefined, own?: readonly OwnFeat[]): boolean => featEntry(id, own)?.kind === "origin";

// ---- reading what came in -----------------------------------------------------------------------------

const abilityOf = (v: unknown): Ability | null => ABILITIES.find((a) => a === v) ?? null;

/** The feats kept with the choices. A level or a feat the book does not know is dropped; one of the world's own is kept by its name, since only the world can say whether it has it. */
export function readTaken(raw: unknown): TakenFeats | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: TakenFeats = {};
  for (let level = 4; level <= BOON_LEVEL; level += 1) {
    const r = (raw as Record<string, unknown>)[String(level)];
    if (!r || typeof r !== "object" || Array.isArray(r)) continue;
    const { id, ability, points } = r as Record<string, unknown>;
    if (id === IMPROVE && level === BOON_LEVEL) {
      const p = Array.isArray(points) ? points : [];
      out[level] = { id: IMPROVE, points: [abilityOf(p[0]), abilityOf(p[1])] };
      continue;
    }
    const raised = abilityOf(ability);
    if (isOwnFeat(id)) {
      out[level] = { id, ...(raised ? { ability: raised } : {}) };
      continue;
    }
    const feat = typeof id === "string" ? featEntry(id) : undefined;
    if (!feat) continue;
    out[level] = { id: feat.id, ...(raised && feat.raises?.among.includes(raised) ? { ability: raised } : {}) };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The feats with one level's changed. Nothing takes it off. */
export function takenWith(feats: TakenFeats | undefined, level: number, taken: TakenFeat | undefined): TakenFeats | undefined {
  const { [String(level)]: _was, ...rest } = feats ?? {};
  const next: TakenFeats = taken ? { ...rest, [String(level)]: taken } : rest;
  return Object.keys(next).length > 0 ? next : undefined;
}

// ---- who may take which ---------------------------------------------------------------------------------

/** What decides whether somebody qualifies for a feat. */
export interface FeatHolder {
  cls: ClassKey | null;
  /** The level it is taken at. */
  level: number;
  /** Their scores as they were just before it. */
  scores: Readonly<Record<Ability, number>>;
  /** The feats they have already, from anywhere, by id. */
  had: readonly string[];
  /** A subclass of their world's that casts spells. */
  own?: OwnSubclass | undefined;
  /** The feats their world has of its own. */
  feats?: readonly OwnFeat[] | undefined;
  /** The class's choices so far, for the armor they are trained with. */
  picks?: Picks | undefined;
  /** Every class they had by then, with their level in it, where there is more than one. `cls` is the one they began with, and `level` the character's. */
  classes?: readonly { cls: ClassKey; level: number; own?: OwnSubclass | undefined; picks?: Picks | undefined }[] | undefined;
}
const classesOf = (h: FeatHolder): { cls: ClassKey | null; level: number; own?: OwnSubclass | undefined; picks?: Picks | undefined }[] => (h.classes ? [...h.classes] : [{ cls: h.cls, level: h.level, own: h.own, picks: h.picks }]);

/** "Fighting Style Feature": a Fighter's from level 1, a Paladin's and a Ranger's from level 2. */
export const styleFrom = (cls: ClassKey | null): number => (cls === "fighter" ? 1 : cls === "paladin" || cls === "ranger" ? 2 : 0);
/** The classes with the Spellcasting feature. A Warlock has Pact Magic, which is another feature. */
const CASTERS: readonly ClassKey[] = ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "wizard"];
const casts = (h: FeatHolder): boolean => classesOf(h).some((c) => (c.cls !== null && CASTERS.includes(c.cls)) || c.own?.casting !== undefined);
const pacts = (h: FeatHolder): boolean => classesOf(h).some((c) => c.cls === "warlock");
const styled = (h: FeatHolder): boolean => classesOf(h).some((c) => styleFrom(c.cls) > 0 && c.level >= styleFrom(c.cls));

const either = (among: readonly Ability[]): string => {
  const names = among.map((a) => ABILITY_NAME[a]);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
};

/** What a feat asks for, in a sentence. Nothing for one that asks for nothing. */
export function featAsks(f: FeatEntry): string {
  const need = f.needs === "style" ? "the Fighting Style feature" : f.needs === "spells" ? "the Spellcasting feature" : f.needs === "magic" ? "the Spellcasting or the Pact Magic feature" : f.needs ? `training with ${TRAINING[f.needs]}` : "";
  const asks = [f.from ? `level ${f.from}` : "", need, f.least ? `${either(f.least.among)} of ${f.least.score} or more` : ""].filter(Boolean);
  return asks.length > 0 ? `It asks for ${asks.join(", and ")}.` : "";
}

const TRAINING: Readonly<Record<"light" | "medium" | "heavy" | "shield", string>> = { light: "Light armor", medium: "Medium armor", heavy: "Heavy armor", shield: "Shields" };
/** Whether they are trained with a kind of armor at that level: by their class, its choices, a subclass or a feat they had. */
const worn = (h: FeatHolder): WearerClass => {
  const [first, ...also] = classesOf(h).map((c): WearerClass => ({ cls: c.cls ?? "", level: c.level, choices: { picks: c.picks ?? {} }, ...(c.own ? { own: c.own } : {}) }));
  return { ...first!, ...(also.length > 0 ? { also } : {}) };
};
const trains = (h: FeatHolder, kind: keyof typeof TRAINING): boolean =>
  trainingOf({ character: worn(h) })[kind] ||
  h.had.some((id) => featEntry(id, h.feats)?.features?.(undefined).some((f) => f.gives?.armor?.includes(kind)) ?? false);

/** Why somebody cannot take a feat, or nothing. */
export function featWhy(feat: FeatEntry, h: FeatHolder): string {
  if (feat.from && h.level < feat.from) return `It asks for level ${feat.from}.`;
  if (feat.needs === "style" && !styled(h)) return "It asks for the Fighting Style feature, which their class does not have.";
  if (feat.needs === "spells" && !casts(h)) return pacts(h) ? "It asks for the Spellcasting feature, and a Warlock has Pact Magic." : "It asks for the Spellcasting feature, which their class does not have.";
  if (feat.needs === "magic" && !casts(h) && !pacts(h)) return "It asks for the Spellcasting or the Pact Magic feature, which their class does not have.";
  if (feat.needs && feat.needs in TRAINING && !trains(h, feat.needs as keyof typeof TRAINING)) return `It asks for training with ${TRAINING[feat.needs as keyof typeof TRAINING]}.`;
  if (feat.least && !feat.least.among.some((a) => h.scores[a] >= feat.least!.score)) return `It asks for ${either(feat.least.among)} of ${feat.least.score} or more.`;
  // feats/feat-descriptions/parts-of-a-feat: "A feat can be taken only once unless its description states otherwise".
  if (!feat.again && h.had.includes(feat.id)) return "They have it already, and it is taken once.";
  return "";
}

/** Why a feat cannot raise this score for them, or nothing. */
export const raiseWhy = (feat: FeatEntry, ability: Ability | undefined, cls: ClassKey | null): string =>
  ability && feat.raises?.lacking && cls && CLASS_SAVES[cls].includes(ability) ? `${feat.name} asks for a saving throw they lack, and they are proficient in ${ABILITY_NAME[ability]} saving throws.` : "";
/** classes: the "Saving Throw Proficiencies" line of each. */
export const CLASS_SAVES: Readonly<Record<ClassKey, readonly Ability[]>> = {
  barbarian: ["str", "con"],
  bard: ["dex", "cha"],
  cleric: ["wis", "cha"],
  druid: ["int", "wis"],
  fighter: ["str", "con"],
  monk: ["str", "dex"],
  paladin: ["wis", "cha"],
  ranger: ["str", "dex"],
  rogue: ["dex", "int"],
  sorcerer: ["con", "cha"],
  warlock: ["wis", "cha"],
  wizard: ["int", "wis"],
};

/** Every feat they are asked to choose among at a level, those they do not qualify for with the reason. The improvement itself comes first; at level 19 the boons do. */
export function featOptions(h: FeatHolder): PickOption[] {
  const improve: PickOption = { id: IMPROVE, name: "Ability Score Improvement", does: "One score goes up by 2, or two scores by 1. None above 20." };
  const order: readonly FeatKind[] = h.level >= BOON_LEVEL ? ["boon", "general", "origin", "style"] : ["general", "origin", "style", "boon"];
  const feats = order.flatMap((kind) =>
    // A boon is years away from most of the levels that ask: it is listed where it can be taken.
    featsIn(h.feats).filter((f) => f.kind === kind && (kind !== "boon" || h.level >= BOON_LEVEL)).map((f): PickOption => {
      const why = featWhy(f, h);
      return { id: f.id, name: `${f.name} (${FEAT_KINDS[f.kind]})`, does: f.does, ...(why ? { why } : {}) };
    }),
  );
  return h.level >= BOON_LEVEL ? [...feats.filter((f) => featEntry(f.id, h.feats)?.kind === "boon"), improve, ...feats.filter((f) => featEntry(f.id, h.feats)?.kind !== "boon")] : [improve, ...feats];
}

// ---- what they have of it -------------------------------------------------------------------------------

type Of = {
  cls: string;
  level: number;
  also?: readonly (Omit<Of, "also"> & { cls: string })[];
  total?: number;
  choices: { feats?: TakenFeats; picks?: Picks } | null;
  ground?: OwnBackground;
  species?: string | null;
  kin?: string;
  born?: { feat?: string };
  own?: OwnSubclass;
  feats?: Readonly<Partial<Record<string, { feat?: string; types?: string[] }>>>;
  ownFeats?: readonly OwnFeat[];
};

/** The feats taken with their levels, those of a level they have reached. Of somebody with more than one class those of each, `level` being the one in that class. */
export const takenFeats = (whole: Of): { level: number; taken: TakenFeat; feat: FeatEntry }[] => partsOf(whole).flatMap((c) =>
  Object.entries(c.choices?.feats ?? {}).flatMap(([at, taken]) => {
    const feat = featEntry(taken?.id, c.ownFeats);
    const level = Number(at);
    return taken && feat && level <= c.level ? [{ level, taken, feat }] : [];
  }));

/** The Fighting Styles taken as feats, which count beside the one of their class. */
export const stylesTaken = (c: Of): string[] => takenFeats(c).flatMap((t) => (t.feat.kind === "style" ? [t.feat.id] : []));

const NONE: readonly SubFeature[] = [];
const made = new Map<string, readonly SubFeature[]>();
const joined = new WeakMap<readonly SubFeature[], Map<string, readonly SubFeature[]>>();

/** The feats of the world's own they have from anywhere but a level: a Human's, those of Lessons of the First Ones, and their class's Fighting Style. */
function ownBeside(c: Of): FeatEntry[] {
  if (!c.ownFeats || c.ownFeats.length === 0) return [];
  const picks = c.choices?.picks ?? {};
  const kin = c.kin ?? (c.species?.startsWith("species:") ? c.species.slice("species:".length) : undefined);
  const ids: (string | undefined)[] = [kin === "human" ? c.born?.feat : undefined];
  for (let n = 1; n <= LESSONS_MOST; n += 1) if (picks.invocations?.includes(lessonsId(n))) ids.push(c.feats?.[n === 1 ? "lessons" : `lessons-${n}`]?.feat);
  ids.push(...(picks.style ?? []));
  return ids.flatMap((id) => (isOwnFeat(id) ? (featEntry(id, c.ownFeats) ?? []) : []));
}

type Had = { level: number; feat: FeatEntry; ability?: Ability | undefined; types?: readonly string[] | undefined };
const hadOf = (whole: Of): Had[] => partsOf(whole).flatMap((c) => [...ownBeside(c).map((feat) => ({ level: 1, feat })), ...takenFeats(c).map((t) => ({ level: t.level, feat: t.feat, ability: t.taken.ability, types: c.feats?.[`level-${t.level}`]?.types }))]).filter((t) => t.feat.features);
const keyOf = (had: readonly Had[]): string => had.map((t) => `${t.level}:${t.feat.id}:${t.ability ?? ""}:${(t.types ?? []).join()}${t.feat.own ? `:${JSON.stringify(t.feat.own)}` : ""}`).join("|");

/** What a feature gives, with the damage types that were chosen for it in their place. */
function withTypes(gives: SubGift, types: NonNullable<SubGift["types"]>, chosen: readonly string[] | undefined): SubGift {
  const mine = types.from.filter((k) => chosen?.includes(k)).slice(0, types.count);
  return { ...gives, types: { ...types, from: mine }, ...(types.does === "resist" && mine.length > 0 ? { resist: [...(gives.resist ?? []), ...mine] } : {}) };
}
/** The features of the feats taken with their levels and of the world's own they have. The same feats always give the same list, since what reads it remembers by it. */
function takenFeatures(had: readonly Had[], key: string): readonly SubFeature[] {
  let out = made.get(key);
  // One taken twice is played once: what a feat gives again is its answers, which are kept by the place it came from.
  if (!out) made.set(key, (out = had.filter((t, i) => had.findIndex((x) => x.feat.id === t.feat.id && (x.types ?? []).join() === (t.types ?? []).join()) === i).flatMap((t) => t.feat.features!(t.ability).map((f): SubFeature => ({ ...f, ...(f.gives?.types ? { gives: withTypes(f.gives, f.gives.types, t.types) } : {}), level: Math.max(t.level, f.level ?? 1) })))));
  return out;
}

/** What every feat of theirs that is written as features gives: the one a background of the world's own has, and those taken with levels. */
export function featFeatures(c: Of): readonly SubFeature[] {
  const ground = c.ground && "features" in c.ground.feat ? c.ground.feat.features : NONE;
  const had = hadOf(c);
  if (had.length === 0) return ground;
  const key = keyOf(had);
  const taken = takenFeatures(had, key);
  if (ground.length === 0) return taken;
  const by = joined.get(ground) ?? new Map<string, readonly SubFeature[]>();
  joined.set(ground, by);
  let out = by.get(key);
  if (!out) by.set(key, (out = [...ground, ...taken]));
  return out;
}


// ---- a sheet that is saved ---------------------------------------------------------------------------------

const sameTaken = (a: TakenFeat | undefined, b: TakenFeat | undefined): boolean => a?.id === b?.id && a?.ability === b?.ability && (a?.points ?? []).join() === (b?.points ?? []).join();

/**
 * Why the feats of a sheet cannot be what was sent, or nothing. A feat is taken for good: the book has no way to change
 * one. What was left open is filled at any time. Each one new to the sheet has to be one they qualify for.
 * `improves`: the levels at which their class gives the feature. `had`: their feats from anywhere but their levels.
 */
export function takenProblem(saved: Of | undefined, next: Of, scores: FeatHolder["scores"], improves: readonly number[], had: readonly string[], own?: OwnSubclass, /** `next` is one of several classes: the character as it would be. */ whole?: Of): string {
  const was = saved && saved.cls === next.cls && saved.choices ? saved : undefined;
  const levels = [...new Set([...Object.keys(was?.choices?.feats ?? {}), ...Object.keys(next.choices?.feats ?? {})])].map(Number).sort((a, b) => a - b);
  const cls = CLASS_KEYS.find((k) => k === next.cls.toLowerCase().replace(/^class:/, "")) ?? null;
  const many = whole && isMulti(whole) ? whole : undefined;
  const order = many ? orderOf(many) : [];
  for (const at of levels) {
    const old = was?.choices?.feats?.[at];
    const now = next.choices?.feats?.[at];
    if (sameTaken(old, now)) continue;
    const name = featEntry(now?.id, next.ownFeats)?.name ?? "The Ability Score Improvement";
    // One kept from a level they are not at counts for nothing.
    if (at > next.level) continue;
    if (now && !(at === BOON_LEVEL || improves.includes(at))) return `${name}: level ${at} gives them no feat.`;
    if (was && at <= was.level) {
      const open = at === BOON_LEVEL ? !old || (old.id === now?.id && !old.ability && (old.points ?? []).every((p, i) => p === null || p === now?.points?.[i])) : old !== undefined && old.id === now?.id && !old.ability;
      if (!open) return `The feat of level ${at} was taken for good. To choose another, make the character anew.`;
    }
    const feat = featEntry(now?.id, next.ownFeats);
    if (!feat && isOwnFeat(now?.id)) return `The feat of level ${at} is one this world does not have.`;
    if (!feat) continue;
    // "level" is the character's, and what they had by then is what any class of theirs had given.
    const level = many ? reachedAt(order, keyOfClass(next.cls), at) : at;
    const byThen = (many ? partsOf(many) : [next]).flatMap((p) => {
      const key = CLASS_KEYS.find((k) => k === keyOfClass(p.cls));
      const there = many ? order.slice(0, level).filter((k) => k === key).length : at;
      return key && there > 0 ? [{ cls: key, level: there, own: p === next ? own : p.own, picks: p.choices?.picks, part: p }] : [];
    });
    const others = byThen.flatMap((p) => takenFeats(p.part).flatMap((t) => (t.level < p.level || (t.level === p.level && p.cls !== cls) ? [t.feat.id] : [])));
    const style = byThen.flatMap((p) => (styleFrom(p.cls) > 0 ? (p.picks?.style ?? []) : []));
    const why = featWhy(feat, { cls, level, scores, had: [...had, ...style, ...others], own, feats: next.ownFeats, picks: next.choices?.picks, ...(many ? { classes: byThen.map(({ part: _part, ...p }) => p) } : {}) });
    if (why) return `${feat.name}: ${why}`;
    const held = raiseWhy(feat, now?.ability, many ? (CLASS_KEYS.find((k) => k === keyOfClass(many.cls)) ?? null) : cls);
    if (held) return held;
  }
  return "";
}
