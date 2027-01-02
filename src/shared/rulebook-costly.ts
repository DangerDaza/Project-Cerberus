// What a spell asks for in its caster's hands (docs/rulebook.md R267 and R269), with no screen and no server in it.
//
// spells/casting-spells/components/material-m: "If a spell doesn't consume its materials and doesn't specify a cost for
// them, a spellcaster can use a Component Pouch (see "Equipment") instead of providing the materials specified in the
// spell, or the spellcaster can substitute a Spellcasting Focus". One that has a price, or that the spell uses up, has
// to be there itself: among the caster's belongings, with what it is worth said in its name.

import { classKeyOf, classStateOf, levelIn, statesOf, type ClassKey, type ClassState } from "./rulebook-classes.ts";
import { coinWords, sumGoods, thingKey, type Goods, type Thing } from "./rulebook-goods.ts";
import { takesOne, withPacks } from "./rulebook-packs.ts";
import type { SpellEntry } from "./rulebook.ts";

/** One thing a spell asks for that has a price. */
export interface Ask {
  /** In the spell's own words: "a diamond". */
  what: string;
  /** What each of them is worth at the least, in Copper Pieces. */
  worth: number;
  /** "which the spell consumes" */
  uses: boolean;
  /** Whether a thing by that name is one of them. */
  is: (name: string) => boolean;
  /** How many of them it takes. One where nothing is said. */
  count?: number;
  /** As many again for everybody it is cast at. */
  each?: true;
  /** Several of them make up the price together: "diamonds worth 25,000+ GP". */
  adds?: true;
  /** And it is dust, incense, ink or oil: of one that is worth more, the rest stays. */
  pours?: true;
  /** It is that many coins, out of the caster's purse. */
  coins?: true;
}

// ---- what each spell of the book asks for ----------------------------------------------------------

const like = (...words: RegExp[]) => (name: string): boolean => words.every((w) => w.test(name));
const FINE = /\b(?:dust|powder(?:ed)?|crushed|ground)\b/i;
/** The stone itself, and not the dust of one. */
const whole = (stone: RegExp) => (name: string): boolean => stone.test(name) && !FINE.test(name);
/** The dust of a stone or a metal, however it is called: "diamond dust", "powdered diamond". */
const dustOf = (stone: RegExp) => like(stone, FINE);
const GEMS = /\b(?:gems?|gemstones?|jewels?|crystals?|diamonds?|rub(?:y|ies)|sapphires?|emeralds?|pearls?|opals?|topaz(?:es)?|jacinths?|amethysts?|garnets?|onyx(?:es)?|agates?|jade|amber|aquamarines?|peridots?|spinels?|moonstones?|bloodstones?|tourmalines?|quartz|zircons?)\b/i;
const IMAGE = /\b(?:statuettes?|statues?|figurines?|effig(?:y|ies))\b/i;
const TOKENS = /\bdivin|\btarot\b|\brunes?\b|\bmarked (?:sticks?|bones?|cards?)\b|\bcasting bones?\b|\boracle\b|\bfortune\b/i;
const gp = (n: number): number => n * 100;

const ask = (what: string, worth: number, is: Ask["is"], more: Partial<Ask> = {}): Ask => ({ what, worth: gp(worth), uses: false, is, ...more });
const used = (what: string, worth: number, is: Ask["is"], more: Partial<Ask> = {}): Ask => ask(what, worth, is, { uses: true, ...more });
const POURS = { adds: true, pours: true } as const;

/**
 * Every spell of the book whose Material component has a price or is used up, by what its Components entry says.
 * True Strike's is the weapon it is cast with, which is chosen with the casting.
 */
const ASKS: Readonly<Record<string, readonly Ask[]>> = {
  "Arcane Lock": [used("gold dust", 25, dustOf(/\bgold\b/i), POURS)],
  "Arcane Sword": [ask("a miniature sword", 250, like(/\bswords?\b/i, /\b(?:miniature|tiny|small|toy)\b/i))],
  "Astral Projection": [used("one jacinth", 1000, whole(/\bjacinths?\b/i), { each: true }), used("one silver bar", 100, like(/\bsilver\b/i, /\b(?:bars?|ingots?)\b/i), { each: true })],
  Augury: [ask("specially marked sticks, bones, cards, or other divinatory tokens", 25, like(TOKENS))],
  Awaken: [used("an agate", 1000, whole(/\bagates?\b/i))],
  Bless: [ask("a Holy Symbol", 5, like(/\bholy symbols?\b|\bamulets?\b|\bemblems?\b|\breliquar(?:y|ies)\b|\btalismans?\b/i))],
  "Chromatic Orb": [ask("a diamond", 50, whole(/\bdiamonds?\b/i))],
  "Circle of Death": [ask("the powder of a crushed black pearl", 500, like(/\bblack\b/i, /\bpearls?\b/i))],
  Clairvoyance: [ask("a focus", 100, like(/\bjewel+ed horn\b|\bglass eye\b|\bclairvoyan/i))],
  Clone: [used("a diamond", 1000, whole(/\bdiamonds?\b/i)), ask("a sealable vessel", 2000, like(/\b(?:vessel|urn|coffin|vat|sarcophagus|casket|tank|jar)\b/i))],
  Contingency: [ask("a gem-encrusted statuette of yourself", 1500, like(IMAGE))],
  "Continual Flame": [used("ruby dust", 50, dustOf(/\brub(?:y|ies)\b/i), POURS)],
  "Create Undead": [ask("black onyx stone", 150, whole(/\bonyx\b/i))],
  Divination: [used("incense", 25, like(/\bincense\b/i), POURS)],
  "Find Familiar": [used("burning incense", 10, like(/\bincense\b/i), POURS)],
  "Find the Path": [ask("a set of divination tools", 100, like(TOKENS))],
  Forbiddance: [ask("ruby dust", 1000, dustOf(/\brub(?:y|ies)\b/i), POURS)],
  Forcecage: [used("ruby dust", 1500, dustOf(/\brub(?:y|ies)\b/i), POURS)],
  Gate: [ask("a diamond", 5000, whole(/\bdiamonds?\b/i))],
  "Gentle Repose": [{ what: "2 Copper Pieces", worth: 2, uses: true, is: () => false, coins: true }],
  "Glyph of Warding": [used("powdered diamond", 200, dustOf(/\bdiamonds?\b/i), POURS)],
  "Greater Restoration": [used("diamond dust", 100, dustOf(/\bdiamonds?\b/i), POURS)],
  "Guards and Wards": [ask("a silver rod", 10, like(/\bsilver\b/i, /\brods?\b/i))],
  Hallow: [used("incense", 1000, like(/\bincense\b/i), POURS)],
  "Heroes\u2019 Feast": [used("a gem-encrusted bowl", 1000, like(/\bbowls?\b/i))],
  "Holy Aura": [ask("a reliquary", 1000, like(/\breliquar(?:y|ies)\b/i))],
  Identify: [ask("a pearl", 100, whole(/\bpearls?\b/i))],
  "Illusory Script": [used("ink", 10, like(/\binks?\b/i), POURS)],
  Imprisonment: [ask("a statuette of the target", 5000, like(IMAGE))],
  "Instant Summons": [ask("a sapphire", 1000, whole(/\bsapphires?\b/i))],
  "Legend Lore": [used("incense", 250, like(/\bincense\b/i), POURS), ask("four ivory strips", 50, like(/\bivory\b/i), { count: 4 })],
  "Magic Circle": [used("salt and powdered silver", 100, dustOf(/\bsilver\b/i), POURS)],
  "Magic Jar": [ask("a gem, crystal, or reliquary", 500, (name) => whole(GEMS)(name) || /\breliquar(?:y|ies)\b/i.test(name))],
  "Magic Mouth": [used("jade dust", 10, dustOf(/\bjade\b/i), POURS)],
  "Magnificent Mansion": [ask("a miniature door", 15, like(/\bdoors?\b/i))],
  Nondetection: [used("a pinch of diamond dust", 25, dustOf(/\bdiamonds?\b/i), POURS)],
  "Planar Binding": [used("a jewel", 1000, whole(GEMS))],
  "Plane Shift": [ask("a forked, metal rod", 250, like(/\brods?\b|\btuning forks?\b/i))],
  "Programmed Illusion": [ask("jade dust", 25, dustOf(/\bjade\b/i), POURS)],
  "Project Image": [ask("a statuette of yourself", 5, like(IMAGE))],
  "Protection from Evil and Good": [used("a flask of Holy Water", 25, like(/\bholy water\b/i))],
  "Raise Dead": [used("a diamond", 500, whole(/\bdiamonds?\b/i))],
  Reincarnate: [used("rare oils", 1000, like(/\boils?\b/i), POURS)],
  Resurrection: [used("a diamond", 1000, whole(/\bdiamonds?\b/i))],
  Revivify: [used("a diamond", 300, whole(/\bdiamonds?\b/i))],
  Scrying: [ask("a focus", 1000, like(/\bcrystal balls?\b|\bmirrors?\b|\bfonts?\b|\bscrying\b/i))],
  "Secret Chest": [
    ask("a chest", 5000, (name) => /\bchests?\b/i.test(name) && !/\b(?:replica|tiny|miniature)\b/i.test(name)),
    ask("a Tiny replica of the chest", 50, like(/\bchests?\b/i, /\b(?:replica|tiny|miniature)\b/i)),
  ],
  Sequester: [used("gem dust", 5000, dustOf(GEMS), POURS)],
  Shapechange: [ask("a jade circlet", 1500, like(/\bcirclets?\b/i))],
  Simulacrum: [used("powdered ruby", 1500, dustOf(/\brub(?:y|ies)\b/i), POURS)],
  Stoneskin: [used("diamond dust", 100, dustOf(/\bdiamonds?\b/i), POURS)],
  "Summon Dragon": [ask("an object with the image of a dragon engraved on it", 500, like(/\bdragons?\b/i))],
  Symbol: [used("powdered diamond", 1000, dustOf(/\bdiamonds?\b/i), POURS)],
  "Teleportation Circle": [used("rare inks", 50, like(/\binks?\b/i), POURS)],
  "True Resurrection": [used("diamonds", 25_000, whole(/\bdiamonds?\b/i), { adds: true })],
  "True Seeing": [used("mushroom powder", 25, like(/\bmushrooms?\b/i), POURS)],
  "True Strike": [],
  "Warding Bond": [ask("a pair of platinum rings", 50, like(/\brings?\b/i, /\bplatinum\b/i), { count: 2 })],
};

const COIN = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1, platinum: 1000, gold: 100, electrum: 50, silver: 10, copper: 1 } as const;
const SAID = /(\d[\d,]*)\s*\+?\s*(pp|gp|ep|sp|cp|platinum|gold|electrum|silver|copper)\b/i;
const copperIn = (m: RegExpExecArray): number => Number(m[1]!.replace(/,/g, "")) * COIN[m[2]!.toLowerCase() as keyof typeof COIN];

/** What a spell of a world's own asks for: each thing in its words that has a price, known again by the word the price is said of. */
function readAsks(materials: string): Ask[] {
  const out: Ask[] = [];
  for (const m of materials.matchAll(/([^,;]+?),?\s+worth\s+(?:at least\s+)?(\d[\d,]*\s*\+?\s*(?:pp|gp|ep|sp|cp)\b)([^;]*?)(?=,?\s+and\s+[^,;]+?\s+worth\s|;|$)/gi)) {
    const what = m[1]!.replace(/^\s*(?:and|or)\s+/i, "").trim();
    const head = what.split(/\s+(?:of|with|from|made|set|that|which|for|in|inside|containing)\s/i)[0]!;
    const word = thingKey(head.split(/\s+/).at(-1)!);
    const price = SAID.exec(m[2]!);
    if (what === "" || word === "" || !price) continue;
    const pours = /\b(?:dust|powder|incense|inks?|oils?)\b/i.test(head);
    out.push({
      what,
      worth: copperIn(price),
      uses: /\bconsum|\bused up\b|\buses up\b/i.test(m[3]!),
      is: (name) => thingKey(name.replace(SAID, "").replace(/\bworth\b.*$/i, "")).split(/[^a-z'-]+/).some((w) => thingKey(w) === word),
      ...(pours ? POURS : {}),
    });
  }
  return out;
}

const curled = (name: string): string => name.replace(/'/g, "\u2019");

/** Every thing with a price that a spell asks for. None for most. */
export const asksOf = (spell: Pick<SpellEntry, "name" | "components">): readonly Ask[] =>
  spell.components.material ? (ASKS[spell.name] ?? ASKS[curled(spell.name)] ?? readAsks(spell.components.materials ?? "")) : [];

/** The spells of the book that stand here with what they ask for, for a test to hold against the book. */
export const askedSpells = (): string[] => Object.keys(ASKS);

// ---- what a thing is worth ---------------------------------------------------------------------------

/** equipment/adventuring-gear: what the ordinary ones cost, for a thing that says nothing of its price itself. */
export const BOOK_COSTS: Readonly<Record<string, number>> = { "Holy Symbol": 500, Amulet: 500, Emblem: 500, Reliquary: 500, Crystal: 1000, Orb: 2000, "Holy Water": 2500, Ink: 1000, Mirror: 500, Chest: 500, Oil: 10 };
const COSTS = new Map(Object.entries(BOOK_COSTS).map(([name, copper]) => [thingKey(name), copper]));

/** What one of a thing is worth in Copper Pieces, by its own name or by the book's price, or undefined where neither says. */
export function worthOf(name: string): number | undefined {
  const said = SAID.exec(name);
  if (said) return copperIn(said);
  const plain = /\bworth\s+(\d[\d,]*)\s*$/i.exec(name);
  if (plain) return gp(Number(plain[1]!.replace(/,/g, "")));
  return COSTS.get(thingKey(name.replace(/\s*\(.*$/, "").replace(/^(?:flasks?|bottles?|vials?|sheets?)\s+of\s+/i, "")));
}

/** The name of what is left of a thing when some of it is used up: "Diamond dust worth 400 GP" of one worth 500. */
function leftOf(name: string, copper: number): string | undefined {
  const m = SAID.exec(name) ?? /\bworth\s+(\d[\d,]*)\s*$/i.exec(name);
  return m && copper > 0 ? `${name.slice(0, m.index)}${m[2] === undefined ? `worth ${coinWords(copper)}` : coinWords(copper)}${name.slice(m.index + m[0].length)}` : undefined;
}

/** A thing's name without what it says it is worth: "Diamond dust" of one worth 500 GP. */
const bareName = (name: string): string => name.replace(SAID, "").replace(/[\s,(]*\b(?:worth|of)\b[\s)]*$/i, "").replace(/[\s,()]+$/, "").trim() || name;

// ---- whether they have it ------------------------------------------------------------------------------

/** What somebody has for a spell. */
export interface Provided {
  /** Why it is not cast, in words. Empty when everything is there. */
  why: string;
  /** What using it up changes in their belongings. Left out where nothing is. */
  takes?: Goods;
  /** What goes with the casting, for the screen: "Diamond worth 300 GP, which it uses up". */
  says: string;
  /** What of it is used up, each by name. */
  gone: string[];
  /** The packs that were opened for it. */
  opened: string[];
}

const wanted = (a: Ask, n: number): string => (a.coins ? a.what : `${n > 1 && !/^(?:four|a pair)\b/.test(a.what) ? `${n} times ${a.what}` : a.what} worth ${coinWords(a.worth)} or more${a.count ? " each" : ""}`);

/**
 * Whether the things a spell asks for are among somebody's, and what becomes of them. A thing whose worth neither its
 * name nor the book says is not taken for one: nobody but whoever gave it to them can say what it is worth.
 */
export function provide(who: string, spell: string, asks: readonly Ask[], goods: Goods, targets = 1): Provided {
  let held: Goods = { things: goods.things.map((t) => ({ ...t })), copper: goods.copper };
  const takes: Goods[] = [];
  const says: string[] = [];
  const opened: string[] = [];
  const gone: string[] = [];
  const no = (why: string): Provided => ({ why, says: "", gone: [], opened: [] });
  const take = (g: Goods): void => {
    takes.push(g);
    held = sumGoods([held, g]);
  };
  for (const a of asks) {
    const need = (a.count ?? 1) * (a.each ? Math.max(1, targets) : 1);
    const lead = `${spell} asks for ${wanted(a, need)}${a.uses ? ", and uses it up" : ""}`;
    if (a.coins) {
      if (held.copper < a.worth) return no(`${lead}, and ${who} has no such coins.`);
      take({ things: [], copper: -a.worth });
      says.push(`${a.what}, used up`);
      gone.push(a.what);
      continue;
    }
    const found = withPacks(held.things).filter((t) => t.count > 0 && a.is(t.name));
    const priced = found.flatMap((t) => {
      const worth = worthOf(t.name);
      return worth === undefined ? [] : [{ ...t, worth, pieces: a.count === 2 && /\bpairs?\b/i.test(t.name) ? 2 : 1 }];
    });
    // The least that will do goes first, so that a stone for a greater spell is kept for it.
    const enough = priced.filter((t) => t.worth >= a.worth).sort((x, y) => x.worth - y.worth);
    const picked: { name: string; rest?: string }[] = [];
    let short = need;
    for (const t of enough) for (let n = t.count; n > 0 && short > 0; n--, short -= t.pieces) picked.push({ name: t.name, ...(a.pours ? { rest: leftOf(t.name, t.worth - a.worth) } : {}) });
    if (short > 0 && a.adds) {
      picked.length = 0;
      let sum = 0;
      for (const t of [...priced].sort((x, y) => y.worth - x.worth)) {
        for (let n = t.count; n > 0 && sum < a.worth; n--) {
          sum += t.worth;
          picked.push({ name: t.name, ...(a.pours ? { rest: leftOf(t.name, Math.min(t.worth, sum - a.worth)) } : {}) });
        }
      }
      if (sum >= a.worth) short = 0;
    }
    if (short > 0) {
      const unsaid = found.find((t) => worthOf(t.name) === undefined);
      if (unsaid) return no(`${lead}. ${who} has ${unsaid.name}, and nothing says what it is worth. Write that beside it in their Belongings, such as ${unsaid.name} worth ${coinWords(a.worth)}.`);
      const less = priced[0];
      return no(less ? `${lead}, and the ${less.name} ${who} has ${less.worth < a.worth ? "is worth too little" : "is not enough of them"}.` : `${lead}, and ${who} has none. It has to be among their Belongings.`);
    }
    const names = [...new Set(picked.map((p) => p.name))].map((name) => {
      const n = picked.filter((p) => p.name === name).length;
      return n > 1 ? `${n} ${name}` : name;
    });
    // Of a dust or an oil that was worth more than it takes, what goes is that much of it.
    const goes = a.uses && picked.some((p) => p.rest) ? [`${coinWords(a.worth)} worth of ${[...new Set(picked.map((p) => bareName(p.name)))].join(" and ")}`] : names;
    says.push(`${goes.join(" and ")}${a.uses ? ", used up" : ""}`);
    if (!a.uses) continue;
    gone.push(...goes);
    for (const p of picked) {
      const one = takesOne(held.things, p.name);
      if (one.opens) opened.push(one.opens);
      take({ things: [...one.things, ...(p.rest ? [{ name: p.rest, count: 1 }] : [])], copper: 0 });
    }
  }
  const change = sumGoods(takes);
  const things = change.things.filter((t) => t.count !== 0);
  return { why: "", says: says.join("; "), gone, opened, ...(things.length > 0 || change.copper !== 0 ? { takes: { things, copper: change.copper } } : {}) };
}

// ---- a focus or a pouch for everything else -----------------------------------------------------------

type Focus = "arcane" | "druidic" | "holy" | "instrument";
const FOCUS: Readonly<Record<Focus, { name: string; is: RegExp }>> = {
  // equipment/adventuring-gear: an Arcane Focus is a crystal, an orb, a rod, a staff or a wand, and so is every magic item of the last three kinds.
  arcane: { name: "an Arcane Focus", is: /\barcane focus\b|\b(?:crystal|orb|rod|staff|wand)\b/i },
  druidic: { name: "a Druidic Focus", is: /\bdruidic focus\b|\bmistletoe\b|\bwooden staff\b|\byew wand\b/i },
  holy: { name: "a Holy Symbol", is: /\bholy symbols?\b|\bamulet\b|\bemblem\b|\breliquary\b|\btalisman\b/i },
  instrument: { name: "a Musical Instrument", is: /\binstrument\b|\b(?:bagpipes|drum|dulcimer|flute|horn|lute|lyre|shawm|viol)\b/i },
};
/** The level 1 and level 2 Spellcasting features: "You can use an Arcane Focus as a Spellcasting Focus for your Sorcerer spells." */
const OF_CLASS: Partial<Record<ClassKey, Focus>> = { bard: "instrument", cleric: "holy", druid: "druidic", paladin: "holy", ranger: "druidic", sorcerer: "arcane", warlock: "arcane", wizard: "arcane" };
const POUCH = /\bcomponent pouch(?:es)?\b/i;

/**
 * Why a spell whose Material component has no price is not cast for want of it, or "". A Component Pouch stands for all
 * of them, and a Spellcasting Focus of one of their classes does. So does the very thing, by its name.
 */
export function focusWhy(who: string, spell: Pick<SpellEntry, "name" | "components">, sheet: Parameters<typeof classStateOf>[0], things: readonly Thing[]): string {
  if (!spell.components.material) return "";
  const state = classStateOf(sheet);
  const own: readonly ClassState[] = statesOf(state);
  // classes/warlock/eldritch-invocation-options: a pact weapon and a Book of Shadows are each a focus, and come when they are called.
  if (own.some((p) => ["pact-of-the-blade", "pact-of-the-tome"].some((i) => (p.picks?.invocations ?? []).includes(i)))) return "";
  const kinds = [...new Set(own.flatMap((p): Focus[] => {
    const focus = OF_CLASS[classKeyOf(p.cls) as ClassKey];
    return focus ? [focus] : [];
  }))];
  // Somebody of no class, or of one the book gives no spells, goes by whatever they have.
  const may = kinds.length > 0 ? kinds : (Object.keys(FOCUS) as Focus[]);
  const had = withPacks(things).filter((t) => t.count > 0);
  const asked = ` ${(spell.components.materials ?? "").toLowerCase().replace(/[^a-z]+/g, " ")} `;
  const itself = (t: Thing): boolean => {
    const word = thingKey(t.name.replace(/\s*\(.*$/, "")).split(" of ")[0]!.split(/\s+/).at(-1)!;
    return word.length > 2 && asked.split(" ").some((w) => w.length > 2 && thingKey(w) === word);
  };
  if (had.some((t) => POUCH.test(t.name) || may.some((k) => FOCUS[k].is.test(t.name)) || itself(t) || (levelIn(state, "wizard") > 0 && /\bspellbook\b/i.test(t.name)))) return "";
  const stands = [...(kinds.length > 0 ? kinds.map((k) => FOCUS[k].name) : ["a Spellcasting Focus"]), "a Component Pouch"].join(" or ");
  return `${spell.name} asks for ${spell.components.materials || "a Material component"}, or ${stands} in its place, and ${who} has none of them among their Belongings.`;
}
