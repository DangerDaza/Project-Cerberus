// The backgrounds a world has beside the four the rule book prints.
//
// Like a subclass (rulebook-subclass.ts) a background is data and nothing else, brought in from a file and read here,
// piece by piece, into exactly the shape below. It holds what the book's own say: three abilities, two skills, a tool,
// two lots of equipment and a feat. The feat is one of the book's Origin feats, or one of the world's own, written as a
// subclass's features are and played by the same lines (rulebook-subplay.ts). The app ships none.

import type { Ability, BackgroundEntry } from "./rulebook.ts";
import { FEAT_OF_BACKGROUND, LIST_OF_BACKGROUND, ORIGIN_FEATS, SPELL_LISTS, type OriginFeat, type SpellListName } from "./rulebook-born.ts";
import { ABILITIES, ABILITY_NAME, SKILLS, TOOLS, TOOL_GROUPS, skillOf, toolOf, type SkillId } from "./rulebook-play.ts";
import { Bad, bad, featureFrom, idAt, joined, known, listAt, objectAt, oneOf, whole, words, type Raw, type SubFeature, type SubGift, type ToolGroup } from "./rulebook-subclass.ts";

/** What a file says it is, and the version of the shape. A later version is refused by name. */
export const BACKGROUND_FILE = "cerberus-background";
export const BACKGROUND_FORMAT = 1;
export const BACKGROUNDS_MOST = 80;
/** The most a file may weigh, in letters. */
export const BACKGROUND_FILE_MOST = 100_000;
/** What a sheet's background begins with when it is one of the world's own. */
export const OWN_GROUND = "own-background";

/** The feat a background gives: one the rule book prints, with its spell list where it has one, or one of the world's own. */
export type GroundFeat = { book: OriginFeat; list?: SpellListName } | { name: string; about: string; features: SubFeature[] };

export interface OwnBackground {
  /** "lamplighter": small letters, digits and dashes. */
  id: string;
  name: string;
  about: string;
  abilities: Ability[];
  skills: SkillId[];
  /** One tool by its id, or one of a kind that the player chooses. */
  tool: { id: string } | { group: ToolGroup };
  /** Two lots to choose from: things and some gold, or gold alone. */
  equipment: { things: string[]; gold: number; instead: number };
  feat: GroundFeat;
}

/** What a feat can give. The rest of what a subclass can is of a class, and a feat has none. */
const FEAT_GIVES: readonly (keyof SubGift)[] = ["skills", "tools", "hp", "speed", "initiative", "saves", "resist", "features", "armor", "strikes", "rethrows", "heartens", "told", "drags", "pierces", "fury", "recalls", "shots", "loads", "adds", "soaks", "lighter", "every", "expert", "taught", "learns", "types", "masters", "martial", "dogged", "breaks", "fleet"];
/** What only a feat taken with a level can give, since what it asks is kept with the level. */
export const LEVEL_GIVES: readonly (keyof SubGift)[] = ["expert", "learns", "types", "masters"];
/** How a feat's own ids begin, so that none of them can be a subclass's. */
const FEAT_ID = "feat-";
/** How many skills or tools a feat can have someone choose: what the sheet keeps of an answer. */
const CHOSEN_MOST = 3;

function featAt(raw: unknown, where: string): GroundFeat {
  const r = objectAt(raw, where);
  if ("book" in r) {
    known(r, where, ["book", "list"]);
    const book = oneOf<OriginFeat>(r.book, ORIGIN_FEATS.map((f) => f.id), where);
    if (book !== "magic-initiate") return r.list === undefined ? { book } : bad(where, "only Magic Initiate has a spell list.");
    return { book, list: oneOf(r.list, SPELL_LISTS, where) };
  }
  known(r, where, ["name", "about", "features"]);
  const name = words(r.name, where, 80);
  const features = featFeaturesAt(r.features, name);
  if (features.length === 0) return bad(name, "it has no features.");
  return { name, about: words(r.about ?? "", name, 600, true), features };
}

/** The features of a feat, a background's or one of the world's own (rulebook-own-feat.ts): what of a subclass a feat can have, and nothing else. */
export function featFeaturesAt(raw: unknown, name: string): SubFeature[] {
  const features = listAt(raw, name, 12, featureFrom(1)).sort((a, b) => a.level - b.level);
  for (const f of features) {
    if (f.picks || f.companions) return bad(f.name, "a feat has nobody choose among features, and brings no companion.");
    const more = Object.keys(f.gives ?? {}).find((k) => !(FEAT_GIVES as readonly string[]).includes(k));
    if (more) return bad(f.name, `a feat cannot give "${more}".`);
    if (f.gives?.strikes?.some((s) => s.unclad || s.mastery)) return bad(f.name, "an attack a feat gives has no mastery and does not go by armor.");
    for (const list of Object.values(f)) {
      if (!Array.isArray(list)) continue;
      const id = list.map((x: { id?: unknown }) => x.id).find((x) => typeof x === "string" && !x.startsWith(FEAT_ID));
      if (id !== undefined) return bad(f.name, `what a feat has begins with "${FEAT_ID}", and "${String(id)}" does not.`);
    }
  }
  const chosen = features.flatMap((f) => [f.gives?.skills, f.gives?.tools].filter((x) => x !== undefined));
  if (chosen.length > 1 || (chosen[0]?.count ?? 0) > CHOSEN_MOST) return bad(name, `a feat has someone choose skills or tools once, and ${CHOSEN_MOST} of them at most.`);
  if (chosen.length === 1 && features.some((f) => (f.gives?.skills ?? f.gives?.tools) && f.level > 1)) return bad(name, "what a feat has someone choose is chosen from level 1.");
  // A feat can only name what it brings itself, as a subclass of a class that counts nothing would.
  joined({ id: "feat", name, cls: "ranger", about: "", features });
  return features;
}

const thingAt = (raw: unknown, where: string): string => {
  const said = words(raw, where, 60);
  if (/[,;]|\([A-C]\)/.test(said)) return bad(where, `"${said}" is more than one thing. Each stands by itself.`);
  if (/^\d+ GP$/i.test(said)) return bad(where, "gold is told apart from the things.");
  return said;
};

/** Reads one background. Says in plain words what is wrong with it, and where. */
export function readBackground(raw: unknown): { background?: OwnBackground; error?: string } {
  try {
    const r = known(objectAt(raw, "The background"), "The background", ["id", "name", "about", "abilities", "skills", "tool", "equipment", "feat"]);
    const name = words(r.name, "The background's name", 80);
    const abilities = [...new Set(listAt(r.abilities, name, 3, (x, w) => oneOf(x, ABILITIES, w)))];
    if (abilities.length !== 3) bad(name, "a background raises among three different abilities.");
    const skills = [...new Set(listAt(r.skills, name, 2, (x, w) => oneOf<SkillId>(x, SKILLS.map((s) => s.id), w)))];
    if (skills.length !== 2) bad(name, "a background gives two different skills.");
    const t = known(objectAt(r.tool, name), name, ["id", "group"]);
    if ((t.id === undefined) === (t.group === undefined)) bad(name, "a background gives one tool, or one of a kind to choose.");
    const kinds = TOOL_GROUPS.map((g) => g.id).filter((g) => g !== "other");
    const tool: OwnBackground["tool"] = t.id !== undefined ? { id: oneOf<string>(t.id, TOOLS.map((x) => x.id), name) } : { group: oneOf(t.group, kinds, name) };
    const e = known(objectAt(r.equipment, name), name, ["things", "gold", "instead"]);
    const things = listAt(e.things, name, 20, thingAt);
    if (things.length === 0) bad(name, "its equipment has nothing in it.");
    return {
      background: {
        id: idAt(r.id, name),
        name,
        about: words(r.about ?? "", name, 600, true),
        abilities: ABILITIES.filter((a) => abilities.includes(a)),
        skills,
        tool,
        equipment: { things, gold: whole(e.gold, name, 0, 1000), instead: whole(e.instead, name, 0, 1000) },
        feat: featAt(r.feat, `${name}, its feat`),
      },
    };
  } catch (e) {
    if (e instanceof Bad) return { error: e.message };
    throw e;
  }
}

/** Reads the text of a file. */
export function readBackgroundFile(text: string): { background?: OwnBackground; error?: string } {
  if (text.length > BACKGROUND_FILE_MOST) return { error: "That file is too large to be a background." };
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { error: "That file could not be read. A background file is made by Cerberus, with \"Save as a file\"." };
  }
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Raw) : {};
  if (r.kind !== BACKGROUND_FILE) return { error: "That file is not a Cerberus background." };
  if (typeof r.format !== "number" || r.format < 1) return { error: "That file does not say which form it has." };
  if (r.format > BACKGROUND_FORMAT) return { error: "That file was made by a newer Cerberus. Update this one, then bring it in again." };
  return readBackground(r.background);
}

export const backgroundFile = (background: OwnBackground): string => `${JSON.stringify({ kind: BACKGROUND_FILE, format: BACKGROUND_FORMAT, background }, null, 2)}\n`;
export const backgroundFileName = (background: Pick<OwnBackground, "id">): string => `${background.id}.cerberus-background.json`;

/** Reads a world's whole list. */
export function readOwnBackgrounds(raw: unknown): { backgrounds: OwnBackground[]; error?: string } {
  if (!Array.isArray(raw)) return { backgrounds: [], error: "The backgrounds should come as a list." };
  if (raw.length > BACKGROUNDS_MOST) return { backgrounds: [], error: `A world holds up to ${BACKGROUNDS_MOST} backgrounds of its own.` };
  const backgrounds: OwnBackground[] = [];
  for (const x of raw) {
    const read = readBackground(x);
    if (!read.background) return { backgrounds: [], error: read.error ?? "A background was not understood." };
    if (backgrounds.some((b) => b.id === read.background!.id)) return { backgrounds: [], error: `Two backgrounds have the id "${read.background.id}".` };
    backgrounds.push(read.background);
  }
  return { backgrounds };
}

// ---- beside the book's -----------------------------------------------------------------------------

const upper = (word: string): string => `${word[0]!.toUpperCase()}${word.slice(1)}`;
const TOOL_WORDS: Record<ToolGroup, string> = { artisan: "Choose one type of Artisan's Tools", game: "Choose one kind of Gaming Set", instrument: "Choose one type of Musical Instrument", other: "" };

/** The feat's name as the book prints it: "Alert", "Magic Initiate (Cleric)". */
export const groundFeatName = (feat: GroundFeat): string => ("book" in feat ? `${ORIGIN_FEATS.find((f) => f.id === feat.book)!.name}${feat.list ? ` (${upper(feat.list)})` : ""}` : feat.name);
/** What the feat gives, in a few sentences. */
export const groundFeatWords = (feat: GroundFeat): string =>
  "book" in feat ? ORIGIN_FEATS.find((f) => f.id === feat.book)!.does : [feat.about, ...feat.features.map((f) => `${f.name}: ${f.does}`)].filter(Boolean).join(" ");

/** One of the world's own in the shape the rule book's have, so that whatever reads a background reads it too. */
export function backgroundEntry(own: OwnBackground): BackgroundEntry {
  return {
    id: `${OWN_GROUND}:${own.id}`,
    kind: "background",
    name: own.name,
    section: "",
    page: 0,
    abilityScores: own.abilities.map((a) => ABILITY_NAME[a]),
    feat: groundFeatName(own.feat),
    skillProficiencies: own.skills.map((s) => skillOf(s)!.name).join(" and "),
    toolProficiency: "id" in own.tool ? toolOf(own.tool.id)!.name : TOOL_WORDS[own.tool.group],
    equipment: `Choose A or B: (A) ${[...own.equipment.things, `${own.equipment.gold} GP`].join(", ")}; or (B) ${own.equipment.instead} GP`,
    ...(own.about ? { about: own.about } : {}),
    featWords: groundFeatWords(own.feat),
    own,
  };
}

/** The backgrounds a character can have in a world: the rule book's, then the world's own by name. */
export const backgroundsIn = (book: readonly BackgroundEntry[], own: readonly OwnBackground[]): BackgroundEntry[] => [...book, ...own.map(backgroundEntry)];

/** The world's own background a sheet names, as the world has it now. */
export const groundOf = (id: string | null, own: () => readonly OwnBackground[]): OwnBackground | undefined => (id?.startsWith(`${OWN_GROUND}:`) ? own().find((b) => `${OWN_GROUND}:${b.id}` === id) : undefined);

// ---- the feat of a sheet's background, whoever it is of ------------------------------------------------

type Of = { background: string | null; ground?: OwnBackground };

/** The rule book's feat a background gives. Nothing for one of the world's own, or for no background. */
export function bookFeat(c: Of): { book: OriginFeat; list?: SpellListName } | undefined {
  if (c.ground) return "book" in c.ground.feat ? c.ground.feat : undefined;
  const id = c.background ?? "";
  const list = LIST_OF_BACKGROUND[id];
  if (list) return { book: "magic-initiate", list };
  const book = FEAT_OF_BACKGROUND[id];
  return book && { book };
}
/** The features of a feat of the world's own. */
export const ownFeat = (c: Of): { name: string; about: string; features: SubFeature[] } | undefined => (c.ground && "features" in c.ground.feat ? c.ground.feat : undefined);

/** What a feat of the world's own has someone choose: so many of these skills or tools. */
export const ownFeatChoice = (c: Of): FeatChoiceOf | undefined => choiceIn(ownFeat(c)?.features ?? []);
export type FeatChoiceOf = { count: number; label: string; among: { id: string; name: string }[]; deepen?: true };
/** The same, of any list of features. */
export function choiceIn(features: readonly SubFeature[]): FeatChoiceOf | undefined {
  for (const f of features) {
    const { skills, tools } = f.gives ?? {};
    const gift = skills ?? tools;
    if (!gift) continue;
    const all: readonly { id: string; name: string }[] = skills ? SKILLS : TOOLS;
    const from = gift.from as readonly string[] | undefined;
    const what = skills ? (gift.count === 1 ? "skill" : "skills") : gift.count === 1 ? "tool" : "tools";
    return { count: gift.count, label: `${f.name}: ${gift.count} ${what}`, among: all.filter((x) => !from || from.includes(x.id)).map(({ id, name }) => ({ id, name })), ...(skills?.deepen ? { deepen: true as const } : {}) };
  }
  return undefined;
}
