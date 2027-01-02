// What people carry, in a world played by the rule book: things and coins.
// The words and the sums, with no screen and no server in them.
//
// A pack is what was set down on the person's own page (or, before anyone
// has, the starting equipment they took in the steps) and every change since:
// a line in a story, or something the narrator wrote that the player said yes
// to. A change is kept as a change and never as a new total, so Undo gives
// back exactly what it took and nothing else.
//
// Coins are kept as Copper Pieces, by the book's own table (equipment/coins):
// 10 CP to 1 SP, 10 SP to 1 GP, 10 GP to 1 PP, and 5 SP to 1 EP.

/** One thing carried, and how many of it. */
export interface Thing {
  name: string;
  count: number;
}

/** What someone carries. */
export interface Goods {
  things: Thing[];
  /** Every coin they have, in Copper Pieces. */
  copper: number;
}

/** One change to what someone carries. Counts below 0 are taken away. */
export interface GoodsChange extends Goods {
  personId: number;
  who: string;
  /** They gathered the ammunition they shot in the fight that ended last (src/shared/rulebook-wield.ts): that fight gives no more. */
  gathered?: true;
}

export const THING_MOST = 80;
export const THINGS_MOST = 100;
export const COUNT_MOST = 100_000;
export const COPPER_MOST = 1_000_000_000;

const COINS: readonly { id: string; copper: number; words: RegExp }[] = [
  { id: "pp", copper: 1000, words: /^(?:pp|platinum)$/ },
  { id: "gp", copper: 100, words: /^(?:gp|gold|golds)$/ },
  { id: "ep", copper: 50, words: /^(?:ep|electrum)$/ },
  { id: "sp", copper: 10, words: /^(?:sp|silver|silvers)$/ },
  { id: "cp", copper: 1, words: /^(?:cp|copper|coppers)$/ },
];

const NUMBER_WORDS: Record<string, number> = { a: 1, an: 1, the: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20 };

const tidy = (text: string): string => text.replace(/\u2019/g, "'").replace(/[<>\s]+/g, " ").trim().replace(/[.,;:]+$/, "").trim();

/** One word as it is compared: without the ending that says there are several. */
function stem(word: string): string {
  if (/ss$/.test(word)) return word;
  return word.replace(/(?:es|s|e)$/, "").replace(/v$/, "f");
}

/**
 * What a thing is known by, so that "2 torches" and "a Torch" are the same
 * thing: small letters, no article, and the word that is counted (the last,
 * or the last before "of") without its plural ending.
 */
export function thingKey(name: string): string {
  const words = tidy(name).toLowerCase().replace(/^(?:an?|the)\s+/, "");
  const at = words.search(/\s+of\s+/);
  const head = at < 0 ? words : words.slice(0, at);
  const rest = at < 0 ? "" : words.slice(at);
  return `${head.replace(/\S+$/, stem)}${rest}`;
}

const countOf = (word: string): number | undefined => {
  if (/^\d{1,3}(?:,\d{3})+$|^\d{1,7}$/.test(word)) return Number(word.replace(/,/g, ""));
  return NUMBER_WORDS[word.toLowerCase()];
};

/** Reads one thing or one sum of money: "a silver key", "3 torches", "Rations x5", "12 GP", "twelve gold pieces". Nothing for no words. */
export function readThing(text: string): Thing | { copper: number } | undefined {
  const said = tidy(text);
  if (!said) return undefined;
  const lead = /^(\S+)\s+(.+)$/.exec(said);
  const led = lead ? countOf(lead[1]!) : undefined;
  if (lead && led !== undefined) {
    const coin = /^(\S+?)(?:\s+(?:pieces?|coins?))?$/i.exec(lead[2]!)?.[1]?.toLowerCase() ?? "";
    // "a gold coin" is money. "a silver" alone could be anything, so an article with no "piece" or "coin" after it is not.
    const plain = /^\d/.test(lead[1]!) || /\s(?:pieces?|coins?)$/i.test(lead[2]!) || NUMBER_WORDS[lead[1]!.toLowerCase()]! > 1;
    const found = plain ? COINS.find((c) => c.words.test(coin)) : undefined;
    if (found) return { copper: led * found.copper };
    // "300 GP diamond": one of them, and what it is worth.
    const priced = /^(pp|gp|ep|sp|cp)\s+(?!pieces?\b|coins?\b)(\S.*)$/i.exec(lead[2]!);
    if (priced && /^\d/.test(lead[1]!)) return { name: `${priced[2]!} worth ${led.toLocaleString("en-US")} ${priced[1]!.toUpperCase()}`.slice(0, THING_MOST), count: 1 };
    return led > 0 ? { name: lead[2]!.slice(0, THING_MOST), count: Math.min(led, COUNT_MOST) } : undefined;
  }
  const short = /^(\d{1,7})(pp|gp|ep|sp|cp)$/i.exec(said);
  if (short) return { copper: Number(short[1]) * COINS.find((c) => c.id === short[2]!.toLowerCase())!.copper };
  const after = /^(.+?)\s*(?:[x\u00d7]\s*(\d{1,7})|\((\d{1,7})\))$/i.exec(said);
  const many = after ? Number(after[2] ?? after[3]) : 0;
  if (after && many > 0) return { name: after[1]!.slice(0, THING_MOST), count: Math.min(many, COUNT_MOST) };
  return { name: said.slice(0, THING_MOST), count: 1 };
}

/** Reads a list with a comma, a semicolon or a new line between its things. The same thing said twice is counted together. */
export function readGoods(text: string): Goods {
  const out: Goods = { things: [], copper: 0 };
  // A comma inside a number ("1,200 GP") parts nothing.
  for (const piece of text.split(/[;\n]|,(?!\d{3}\b)/)) {
    const read = readThing(piece.replace(/^\s*(?:and\s+|[-*\u2022]\s+)/i, ""));
    if (!read) continue;
    if ("copper" in read) out.copper += read.copper;
    else addThing(out.things, read);
  }
  return out;
}

function addThing(things: Thing[], t: Thing): void {
  const had = things.find((x) => thingKey(x.name) === thingKey(t.name));
  if (had) had.count += t.count;
  else things.push({ ...t });
}

/** Several changes added up. Counts may come out below 0 on the way: only what is shown is cut off at nothing. */
export function sumGoods(list: readonly Goods[]): Goods {
  const out: Goods = { things: [], copper: 0 };
  for (const g of list) {
    for (const t of g.things) addThing(out.things, t);
    out.copper += g.copper;
  }
  return out;
}

/** What is there to see: nothing below 0, and nothing there is none of. */
export function heldGoods(sum: Goods): Goods {
  return { things: sum.things.filter((t) => t.count > 0), copper: Math.max(0, sum.copper) };
}

export const lessGoods = (g: Goods): Goods => ({ things: g.things.map((t) => ({ ...t, count: -t.count })), copper: -g.copper });

export const noGoods = (g: Goods): boolean => g.copper === 0 && g.things.length === 0;

/** The first thing someone would have to give up that they do not have so many of, in words. Empty when they have it all. */
export function shortOf(held: Goods, want: Goods): string {
  for (const t of want.things) {
    const had = held.things.find((x) => thingKey(x.name) === thingKey(t.name))?.count ?? 0;
    if (had < t.count) return had === 0 ? thingWords(t) : `${t.count} ${t.name}, only ${had}`;
  }
  if (want.copper > held.copper) return held.copper === 0 ? "any money" : `${coinWords(want.copper)}, only ${coinWords(held.copper)}`;
  return "";
}

const each = (copper: number): { gold: number; silver: number; copper: number } => ({ gold: Math.floor(copper / 100), silver: Math.floor((copper % 100) / 10), copper: copper % 10 });

/** Money for the player's screen: "12 GP, 3 SP". */
export function coinWords(copper: number): string {
  const c = each(Math.abs(copper));
  const parts = [c.gold && `${c.gold.toLocaleString("en-US")} GP`, c.silver && `${c.silver} SP`, c.copper && `${c.copper} CP`].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "no coins";
}

/** Money for the narrator, in the story's kind of words: "12 gold and 3 silver coins". */
export function coinsTold(copper: number): string {
  const c = each(Math.abs(copper));
  const parts = [c.gold && `${c.gold} gold`, c.silver && `${c.silver} silver`, c.copper && `${c.copper} copper`].filter(Boolean) as string[];
  if (parts.length === 0) return "no coins";
  return `${listed(parts)} ${c.gold + c.silver + c.copper === 1 ? "coin" : "coins"}`;
}

export const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** "Silver Key", "3 torches". */
export const thingWords = (t: Thing): string => (Math.abs(t.count) === 1 ? t.name : `${Math.abs(t.count)} ${t.name}`);

/** Whether there is any of this thing among them. */
export const packHas = (things: readonly Thing[], name: string): boolean => things.some((t) => t.count > 0 && thingKey(t.name) === thingKey(name));

/** Everything in a list, in words, coins last. `told` is for the narrator. */
export function goodsWords(g: Goods, told = false): string {
  const parts = g.things.map(thingWords);
  if (g.copper !== 0) parts.push(told ? coinsTold(g.copper) : coinWords(g.copper));
  return listed(parts);
}

/** The line a change leaves in the story. The narrator reads the same words. */
export function changeLine(who: string, gains: Goods, loses: Goods): string {
  const out: string[] = [];
  if (!noGoods(gains)) out.push(`${who} now carries, besides what they had: ${goodsWords(gains, true)}.`);
  if (!noGoods(loses)) out.push(`${who} no longer has: ${goodsWords(loses, true)}.`);
  return out.join(" ");
}

// ---- what the narrator writes ----------------------------------------------------------

const GOODS_TAG = /[ \t]*<(gets|gives)\b([^>]*)>([\s\S]*?)<\/\1\s*>[ \t]*\n?/gi;
/** One that was begun and not finished, at the very end of what has been written so far. */
const HALF_GOODS = /<(?:g(?:e(?:t(?:s(?:\b[\s\S]*)?)?)?|i(?:v(?:e(?:s(?:\b[\s\S]*)?)?)?)?)?)$/i;

/** A reply without any word on what changed hands, finished or half written. */
export function withoutGoodsTags(text: string): string {
  if (!text.includes("<")) return text;
  const kept = text.replace(GOODS_TAG, "").replace(HALF_GOODS, "");
  return kept === text ? text : kept.trimEnd();
}

export interface RawGoods {
  who: string;
  /** They come to have it, or they no longer do. */
  way: "gets" | "gives";
  goods: Goods;
}

/** What a reply says changed hands, in the order it was written. A tag with nothing in it is passed over. */
export function readGoodsTags(text: string): RawGoods[] {
  const out: RawGoods[] = [];
  for (const m of text.matchAll(GOODS_TAG)) {
    const goods = readGoods(m[3] ?? "");
    if (noGoods(goods)) continue;
    out.push({ who: /\bwho\s*=\s*["']([^"']*)["']/i.exec(m[2] ?? "")?.[1]?.trim() ?? "", way: m[1]!.toLowerCase() as RawGoods["way"], goods });
  }
  return out;
}

// ---- what the screens are told ---------------------------------------------------------

/** What one person in the scene carries. */
export interface GoodsView extends Goods {
  personId: number;
  name: string;
  own: boolean;
  /** Something was written down for them at some time: what they shoot is counted. */
  kept?: true;
  /** The ammunition they shot in the fight that ended last and can still gather: how many of each, and how many come back. */
  gather?: { thing: string; shot: number; back: number }[];
}

/** Something the latest reply says changed hands, waiting for the player to say whether it did. */
export interface GoodsOffer {
  id: number;
  personId: number;
  who: string;
  way: RawGoods["way"];
  goods: Goods;
}

export interface GoodsRequest {
  personId: number;
  /** What they come to have, as typed. */
  gains?: string;
  /** What they give up, spend or use, as typed. */
  loses?: string;
}
