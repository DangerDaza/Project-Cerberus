// The narrator calls a fight, in a world played the Full way.
//
// When the story comes to blows, the narrator ends its reply with one line
// that says who is in it, and the app does the rest: brings in whoever is not
// here yet, rolls Initiative, and the player goes to the fight. This file only
// reads that line. Who the names are is worked out on the server, in
// src/server/rulebook/callfight.ts.
//
//   <fight against="Goblin Warrior x3, Sable (Spy)" beside="Nettle" surprised="Nettle">an ambush at the ford</fight>

/** One name in a call, with how many of them and the stat block it asked for. */
export interface CalledFighter {
  name: string;
  count: number;
  /** The rule book's creature whose numbers they are to have, when the narrator said. */
  block: string;
}

/** What the narrator's line says, before anyone has looked the names up. */
export interface RawFightCall {
  against: CalledFighter[];
  beside: CalledFighter[];
  /** The names of those caught unawares. */
  surprised: string[];
  /** What it is, in the narrator's few words. */
  why: string;
  /** How light it is there, in a word of the narrator's (rulebook-lit.ts). Left out when it said nothing of it. */
  light?: string;
}

/** A fight the narrator has called that has not begun, as the play screen is told of it. */
export interface FightCall {
  id: number;
  why: string;
  /** Who it is against, in the narrator's words: "Goblin Warrior, 3 of them". */
  against: string[];
}

const FIGHT_TAG = /<fight\b[^>]*?(?:\/>|>[\s\S]*?<\/fight\s*>)/gi;
/** A call the narrator has begun and not finished, at the very end of what it has written so far. */
const HALF_TAG = /<(?:f(?:i(?:g(?:h(?:t(?:\b[\s\S]*)?)?)?)?)?)?$/i;

/** A reply without any call for a fight in it, finished or half written. */
export function withoutFightTag(text: string): string {
  return text.replace(FIGHT_TAG, "").replace(HALF_TAG, "").trimEnd();
}

const WHY_MOST = 120;
const COUNT_MOST = 12;
const NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** "Goblin Warrior x3", "3 goblin warriors", "two guards", "Sable (Spy)", "the guard captain". */
function readOne(raw: string): CalledFighter | undefined {
  let name = raw.replace(/\s+/g, " ").trim();
  let block = "";
  let count = 1;
  const times = /\s*(?:[x×]\s*(\d+)|(\d+)\s*[x×])\s*(?=\(|$)/i.exec(name);
  if (times) {
    count = Number(times[1] ?? times[2]);
    name = `${name.slice(0, times.index)} ${name.slice(times.index + times[0].length)}`.trim();
  }
  const inside = /\(([^()]*)\)\s*$/.exec(name);
  if (inside) {
    block = inside[1]!.trim();
    name = name.slice(0, inside.index).trim();
  }
  const first = /^(\d+|[a-z]+)\s*(?:[x×]\s*)?(?=\s|$)/i.exec(name);
  const said = first ? (/^\d+$/.test(first[1]!) ? Number(first[1]) : NUMBERS.indexOf(first[1]!.toLowerCase()) + 1) : 0;
  if (first && said > 0 && name.length > first[0].length) {
    if (!times) count = said;
    name = name.slice(first[0].length).trim();
  }
  name = name.replace(/^(?:an?|the)\s+/i, "").replace(/[.\s]+$/, "");
  if (name === "") return undefined;
  return { name: name.slice(0, 80), count: Math.min(COUNT_MOST, Math.max(1, count)), block };
}

const readList = (text: string): CalledFighter[] =>
  text
    .split(/[,;]|\s+and\s+/i)
    .map(readOne)
    .filter((x): x is CalledFighter => x !== undefined);

/** Reads the last call for a fight in a reply. Nothing when there is none, or when it does not say who the fight is against. */
export function readFightTag(text: string): RawFightCall | undefined {
  const found = [...text.matchAll(/<fight\b([^>]*?)(?:\/>|>([\s\S]*?)(?:<\/fight\s*>|$))/gi)].at(-1);
  if (!found) return undefined;
  const given = new Map<string, string>();
  for (const m of found[1]!.matchAll(/([a-z]+)\s*=\s*(?:"([^"]*)"|“([^”]*)”|'([^']*)')/gi)) given.set(m[1]!.toLowerCase(), m[2] ?? m[3] ?? m[4] ?? "");
  const against = readList(given.get("against") ?? "");
  if (against.length === 0) return undefined;
  const why = (found[2] ?? "").replace(/\s+/g, " ").trim();
  const light = (given.get("light") ?? "").trim().slice(0, 40);
  return {
    against,
    beside: readList(given.get("beside") ?? ""),
    surprised: readList(given.get("surprised") ?? "").map((f) => f.name),
    why: why.length > WHY_MOST ? `${why.slice(0, WHY_MOST - 1).trimEnd()}…` : why,
    ...(light ? { light } : {}),
  };
}

/** "Goblin Warrior, 3 of them", for the card that asks. */
export const calledWords = (f: CalledFighter): string => (f.count > 1 ? `${f.name}, ${f.count} of them` : f.name);
