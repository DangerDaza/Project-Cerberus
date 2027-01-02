// What the picture of a world's web can show, and what is left of it once a
// player has filtered it. No drawing here, and nothing asked of the server:
// it works on what the web page was given, which has nothing sealed in it.

import { kindInfo, type Bond, type BondType, type EndKind, type WebView } from "../shared/links.ts";

export type NodeKind = EndKind | "story" | "world";
export interface Node {
  kind: NodeKind;
  id: number;
  name: string;
}

/** The sorts of thing on the picture, in the order they are offered. */
export const NODE_KINDS: readonly { kind: NodeKind; word: string; one: string }[] = [
  { kind: "person", word: "Characters", one: "a character" },
  { kind: "faction", word: "Factions", one: "a faction" },
  { kind: "place", word: "Places", one: "a place" },
  { kind: "world", word: "The world", one: "the world" },
  { kind: "item", word: "Things", one: "a thing" },
  { kind: "story", word: "Stories", one: "a story" },
];

/** The sorts of link, as a player would ask for them. */
export const SORTS = [
  { sort: "close", word: "Family and love" },
  { sort: "friends", word: "Friends and trust" },
  { sort: "bad", word: "Bad blood" },
  { sort: "work", word: "Work and debts" },
  { sort: "sides", word: "Factions" },
  { sort: "homes", word: "Homes and seats" },
  { sort: "inside", word: "Where places are" },
  { sort: "has", word: "Who has what" },
  { sort: "knows", word: "Only know each other" },
  { sort: "told", word: "Who was in which story" },
] as const;
export type Sort = (typeof SORTS)[number]["sort"];

const TIE_SORT: Record<string, Sort> = {
  family: "close",
  partner: "close",
  loves: "close",
  friend: "friends",
  protects: "friends",
  trusts: "friends",
  serves: "work",
  owes: "work",
  distrusts: "bad",
  fears: "bad",
  rival: "bad",
  enemy: "bad",
  knows: "knows",
};

export function sortOfBond(type: BondType, kind: string): Sort {
  if (type === "TIE") return TIE_SORT[kind] ?? "knows";
  if (type === "HOLDS") return "has";
  if (type === "HOME" || type === "SEAT") return "homes";
  return kind === "against" ? "bad" : "sides";
}

/** One line of the picture: a link of the world's, a death by someone's hand, or a story and who or where it was about. */
export interface Line {
  key: string;
  sort: Sort;
  kind: string;
  from: Node;
  to: Node;
  /** Between the two names, from each end. */
  word: string;
  back: string;
  words: string;
  ended: boolean;
  until: string;
  /** The story that showed it, if one did. */
  storyId: number | null;
  /** The link itself, when it is one that can be mended. */
  bond: Bond | null;
}

export const nodeKey = (n: Pick<Node, "kind" | "id">): string => `${n.kind}-${n.id}`;

export function linesOf(web: WebView): Line[] {
  const out: Line[] = web.bonds.map((b) => {
    const info = kindInfo(b.type, b.kind);
    const word = info?.words ?? b.kind;
    return { key: b.key, sort: sortOfBond(b.type, b.kind), kind: b.kind, from: b.from, to: b.to, word, back: info?.back ?? word, words: b.words, ended: b.ended, until: b.until, storyId: b.storyId, bond: b };
  });
  const plain = { words: "", ended: false, until: "", bond: null };
  for (const d of web.deaths) if (d.by?.name && d.who.name && d.by.id !== d.who.id) out.push({ ...plain, key: `death-${d.id}`, sort: "bad", kind: "killed", from: d.by, to: d.who, word: "killed", back: "was killed by", storyId: d.storyId });
  const people = new Map(web.people.map((p) => [p.id, p.name]));
  const places = new Map(web.places.map((p) => [p.id, p.name]));
  // Every place is in the next bigger one, and the outermost are in the world.
  for (const p of web.places) {
    const outer = p.inside === null ? undefined : places.get(p.inside);
    const to: Node = outer === undefined ? { kind: "world", id: 0, name: web.name } : { kind: "place", id: p.inside!, name: outer };
    out.push({ ...plain, key: `inside-${p.id}`, sort: "inside", kind: "inside", from: { kind: "place", id: p.id, name: p.name }, to, word: "is in", back: "has in it", storyId: null });
  }
  for (const s of web.stories) {
    const to: Node = { kind: "story", id: s.id, name: s.title };
    for (const id of s.people) if (people.has(id)) out.push({ ...plain, key: `story-${s.id}-person-${id}`, sort: "told", kind: "in", from: { kind: "person", id, name: people.get(id)! }, to, word: "is in", back: "has in it", storyId: s.id });
    for (const id of s.places) if (places.has(id)) out.push({ ...plain, key: `story-${s.id}-place-${id}`, sort: "told", kind: "visits", from: to, to: { kind: "place", id, name: places.get(id)! }, word: "visits", back: "is visited in", storyId: s.id });
  }
  return out;
}

/** A line as it reads from one of its ends. */
export function from(l: Line, key: string): { word: string; other: Node } {
  return nodeKey(l.from) === key ? { word: l.word, other: l.to } : { word: l.back, other: l.from };
}

export interface Filter {
  kinds: ReadonlySet<NodeKind>;
  /** Sorts of link that are left out. */
  without: ReadonlySet<Sort>;
  /** Only what this story showed, only what no story did ("world"), or both. */
  story: number | "world" | null;
  /** Also what is over. */
  over: boolean;
}

/** What it starts as: who and where, and nothing that would bury them. */
export const START: Filter = { kinds: new Set<NodeKind>(["person", "faction", "place", "world"]), without: new Set<Sort>(), story: null, over: false };

/**
 * The lines a filter leaves. Whatever is chosen is always on the picture,
 * whatever sort of thing it is, so that pressing a mace shows who has it
 * without putting everyone's belongings there too.
 */
export function sift(lines: readonly Line[], f: Filter, chosen: string | null = null): Line[] {
  const seen = (n: Node): boolean => f.kinds.has(n.kind) || nodeKey(n) === chosen;
  return lines.filter((l) => (f.over || !l.ended) && !f.without.has(l.sort) && (f.story === null || l.storyId === (f.story === "world" ? null : f.story)) && seen(l.from) && seen(l.to));
}

/** Everything on some lines, each once. */
export function nodesOf(lines: readonly Line[]): Node[] {
  const out = new Map<string, Node>();
  for (const l of lines) for (const n of [l.from, l.to]) if (!out.has(nodeKey(n))) out.set(nodeKey(n), n);
  return [...out.values()];
}

/** Only the lines within so many steps of one of them. */
export function around(lines: readonly Line[], key: string, steps: number): Line[] {
  const near = new Set([key]);
  for (let i = 0; i < steps; i++) {
    const before = new Set(near);
    for (const l of lines) {
      const [a, z] = [nodeKey(l.from), nodeKey(l.to)];
      if (before.has(a)) near.add(z);
      if (before.has(z)) near.add(a);
    }
  }
  return lines.filter((l) => near.has(nodeKey(l.from)) && near.has(nodeKey(l.to)));
}

/**
 * The way from one to another that says most: everybody lives somewhere in the
 * same world, so where places lie is only gone by when nothing else joins them.
 */
export const wayTo = (lines: readonly Line[], start: string, end: string): { line: Line; at: Node }[] | null =>
  shortest(lines.filter((l) => l.sort !== "inside"), start, end) ?? shortest(lines, start, end);

/** The shortest way from one to another, a line at a time and each from the end it is come to. Null when nothing joins them. */
function shortest(lines: readonly Line[], start: string, end: string): { line: Line; at: Node }[] | null {
  if (start === end) return null;
  const next = new Map<string, Line[]>();
  for (const l of lines) for (const n of [l.from, l.to]) (next.get(nodeKey(n)) ?? next.set(nodeKey(n), []).get(nodeKey(n))!).push(l);
  const came = new Map<string, { line: Line; at: Node } | null>([[start, null]]);
  const queue = [start];
  for (let i = 0; i < queue.length && !came.has(end); i++) {
    for (const line of next.get(queue[i]!) ?? []) {
      const { other } = from(line, queue[i]!);
      const key = nodeKey(other);
      if (came.has(key)) continue;
      came.set(key, { line, at: nodeKey(line.from) === queue[i] ? line.from : line.to });
      queue.push(key);
    }
  }
  const way: { line: Line; at: Node }[] = [];
  for (let step = came.get(end); step; step = came.get(nodeKey(step.at))) way.unshift(step);
  return way.length > 0 ? way : null;
}
