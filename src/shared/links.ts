// What ties a world together: who is what to whom, who belongs where, who has
// what, and who died by whose hand. Kept as links between things, for every
// story of the world alike. The kinds are here because the screens name them,
// the reader is told them and the code decides by them.

import type { Place } from "./types.ts";

/** The six sorts of link a player can see and mend, by the two things each is between. */
export const BOND_TYPES = ["TIE", "MEMBER", "HOME", "HOLDS", "SIDE", "SEAT"] as const;
export type BondType = (typeof BOND_TYPES)[number];
export type EndKind = "person" | "faction" | "place" | "item";

export const BOND_ENDS: Record<BondType, readonly [EndKind, EndKind]> = {
  TIE: ["person", "person"],
  MEMBER: ["person", "faction"],
  HOME: ["person", "place"],
  HOLDS: ["person", "item"],
  SIDE: ["faction", "faction"],
  SEAT: ["faction", "place"],
};

interface KindInfo {
  /** Between the two names, as in "Edda ... Bram". */
  words: string;
  /** The same link told from the other end. Left out when it reads the same both ways. */
  back?: string;
}

export const BOND_KINDS = {
  TIE: {
    family: { words: "is family of" },
    partner: { words: "is the partner of" },
    loves: { words: "loves", back: "is loved by" },
    friend: { words: "is a friend of" },
    protects: { words: "looks after", back: "is looked after by" },
    serves: { words: "works for", back: "has working for them" },
    owes: { words: "owes", back: "is owed by" },
    trusts: { words: "trusts", back: "is trusted by" },
    distrusts: { words: "does not trust", back: "is not trusted by" },
    fears: { words: "fears", back: "is feared by" },
    rival: { words: "is a rival of" },
    enemy: { words: "is an enemy of" },
    knows: { words: "knows" },
  },
  MEMBER: {
    member: { words: "belongs to", back: "counts among its people" },
    leads: { words: "leads", back: "is led by" },
    against: { words: "is against", back: "has against it" },
  },
  HOME: {
    lives: { words: "lives at", back: "is home to" },
    works: { words: "works at", back: "is where they work:" },
    owns: { words: "owns", back: "is owned by" },
  },
  HOLDS: {
    wields: { words: "wields", back: "is wielded by" },
    wears: { words: "wears", back: "is worn by" },
    carries: { words: "carries", back: "is carried by" },
    owns: { words: "owns", back: "is owned by" },
  },
  SIDE: {
    allied: { words: "is allied with" },
    against: { words: "is against" },
    part: { words: "is part of", back: "includes" },
  },
  SEAT: {
    seat: { words: "has its seat at", back: "is the seat of" },
    rules: { words: "rules", back: "is ruled by" },
  },
} as const satisfies Record<BondType, Record<string, KindInfo>>;

export const kindsOf = (type: BondType): string[] => Object.keys(BOND_KINDS[type]);
export const kindInfo = (type: BondType, kind: string): KindInfo | undefined => (BOND_KINDS[type] as Record<string, KindInfo>)[kind];
/** Whether a kind says the same from either end, so that one link stands for both. */
export const isMutual = (type: BondType, kind: string): boolean => kindInfo(type, kind)?.back === undefined;

/** Ties that would make someone want an answer for a death, the closest first. */
export const CLOSE_TIES = ["partner", "family", "loves", "protects", "friend"] as const;

export const LINK_LIMITS = { name: 120, words: 90, about: 400, quote: 400, bonds: 1200 } as const;

/** One end of a link. */
export interface End {
  kind: EndKind;
  id: number;
  name: string;
}

export interface Bond {
  /** Its own name for the server: the sort of link and its number. */
  key: string;
  type: BondType;
  kind: string;
  /** In the world's own words, such as "older sister". May be empty. */
  words: string;
  from: End;
  to: End;
  since: string;
  /** Over: the day it ended, when that is known. */
  ended: boolean;
  until: string;
  /** The words it was read from. */
  quote: string;
  origin: "hand" | "card" | "story" | "book";
  /** The story that showed it, when one did. */
  storyId: number | null;
  storyTitle: string;
}

/** Someone who would want an answer for a death. */
export interface Avenger {
  personId: number;
  name: string;
  /** "her sister", "led by them", in words. */
  why: string;
  /** 3 for the closest, 1 for the furthest. */
  strength: number;
  heard: boolean;
  /** How word came to them, or why it has not. */
  how: string;
  /** Whether they know by whose hand. */
  knowsWho: boolean;
  /** Something also ties them to whoever did it. */
  torn: string;
}

export interface DeathView {
  id: number;
  who: End;
  by: End | null;
  how: string;
  when: string;
  place: string;
  quote: string;
  storyId: number | null;
  storyTitle: string;
  avengers: Avenger[];
}

export interface WebView {
  people: { id: number; name: string; summary: string; picture: string; dead: boolean }[];
  places: Pick<Place, "id" | "name" | "area" | "size" | "inside">[];
  /** What the world is called. Whatever is inside nothing else is in it. */
  name: string;
  factions: { id: number; name: string; about: string }[];
  items: { id: number; name: string; sort: string }[];
  /** Everything that holds, and what is over, marked so. */
  bonds: Bond[];
  deaths: DeathView[];
  /** The stories of this world, and which of its people and listed places each has shown. */
  stories: { id: number; title: string; people: number[]; places: number[] }[];
  /** Whether who is what to whom is kept from what stories show: Relationships, in Settings. */
  on: boolean;
  /** Whether what people have on them is kept from what stories show: Inventory, in Settings. */
  has: boolean;
  /** When the relationships were last worked out from what is written about this world. Empty for never. */
  workedOut: string;
  /** Being worked out right now. */
  working: boolean;
}

/** One line of what happened to someone, or somewhere. */
export interface PastLine {
  when: string;
  text: string;
  /** "scene", "note", "news", "death" or "state". */
  sort: "scene" | "note" | "news" | "death" | "state";
  storyId: number | null;
  storyTitle: string;
  messageId: number | null;
}

/** Everything that ever happened to a person or in a place, oldest first, across every story. */
export interface PastView {
  name: string;
  lines: PastLine[];
}
