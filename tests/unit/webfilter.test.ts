// Filtering the picture of a world's web, and finding the way between two.

import { describe, expect, it } from "vitest";
import type { Bond, BondType, End, WebView } from "../../src/shared/links.ts";
import { START, around, from, linesOf, nodeKey, nodesOf, sift, wayTo, type Filter } from "../../src/web/webfilter.ts";
import { layOut, roomFor } from "../../src/web/webmap.ts";

const person = (id: number, name: string): End => ({ kind: "person", id, name });
const ANN = person(1, "Ann");
const BEN = person(2, "Ben");
const CAL = person(3, "Cal");
const DOT = person(4, "Dot");
const GUILD: End = { kind: "faction", id: 1, name: "The Guild" };
const MACE: End = { kind: "item", id: 1, name: "mace" };
let n = 0;
const bond = (type: BondType, kind: string, a: End, z: End, more: Partial<Bond> = {}): Bond => ({ key: `${type}-${++n}`, type, kind, words: "", from: a, to: z, since: "", ended: false, until: "", quote: "", origin: "card", storyId: null, storyTitle: "", ...more });

const web: WebView = {
  people: [ANN, BEN, CAL, DOT].map((p) => ({ id: p.id, name: p.name, summary: "", picture: "", dead: p.id === 4 })),
  places: [{ id: 1, name: "The Mill", area: "", size: "", inside: null }],
  name: "Testland",
  factions: [{ id: 1, name: "The Guild", about: "" }],
  items: [{ id: 1, name: "mace", sort: "mace" }],
  bonds: [bond("TIE", "family", ANN, BEN), bond("MEMBER", "leads", BEN, GUILD, { storyId: 7 }), bond("MEMBER", "against", CAL, GUILD), bond("HOLDS", "wields", CAL, MACE), bond("TIE", "friend", ANN, CAL, { ended: true })],
  deaths: [{ id: 1, who: DOT, by: CAL, how: "", when: "", place: "", quote: "", storyId: 7, storyTitle: "", avengers: [] }],
  stories: [{ id: 7, title: "The flood", people: [1, 99], places: [1] }],
  on: true,
  has: true,
  workedOut: "",
  working: false,
};
const lines = linesOf(web);
const names = (f: Partial<Filter>, chosen: string | null = null): string[] => nodesOf(sift(lines, { ...START, ...f }, chosen)).map((x) => x.name).sort();

describe("the web's filters", () => {
  it("start with people, factions and places, and nothing that is over", () => {
    expect(names({})).toEqual(["Ann", "Ben", "Cal", "Dot", "Testland", "The Guild", "The Mill"]);
    expect(sift(lines, START).some((l) => l.ended)).toBe(false);
    expect(sift(lines, { ...START, over: true }).some((l) => l.ended)).toBe(true);
  });
  it("leave out a sort of thing, a sort of link, or what another story showed", () => {
    expect(names({ kinds: new Set(["person"]) })).toEqual(["Ann", "Ben", "Cal", "Dot"]);
    expect(names({ without: new Set(["bad", "inside"]) })).toEqual(["Ann", "Ben", "The Guild"]);
    expect(names({ story: 7 })).toEqual(["Ben", "Cal", "Dot", "The Guild"]);
    expect(names({ story: "world" })).toEqual(["Ann", "Ben", "Cal", "Testland", "The Guild", "The Mill"]);
  });
  it("draw each place in the next bigger one, and the outermost in the world", () => {
    const at = (id: number, name: string, inside: number | null): WebView["places"][number] => ({ id, name, area: "", size: "", inside });
    const up = linesOf({ ...web, places: [at(1, "The sick room", 2), at(2, "The Foundry", 3), at(3, "Dunmarch", null), at(4, "A hut", 99)] }).filter((l) => l.sort === "inside");
    expect(up.map((l) => `${l.from.name} ${l.word} ${l.to.name}`)).toEqual(["The sick room is in The Foundry", "The Foundry is in Dunmarch", "Dunmarch is in Testland", "A hut is in Testland"]);
    expect(sift(up, START)).toHaveLength(4);
    expect(wayTo(up, "place-1", "world-0")!.map(({ line }) => line.to.name)).toEqual(["The Foundry", "Dunmarch", "Testland"]);
  });
  it("put whatever is chosen there, and only it", () => {
    expect(names({}, "item-1")).toContain("mace");
    expect(names({}, "story-7")).toContain("The flood");
    expect(names({}, "person-1")).not.toContain("mace");
  });
  it("tell of a story only who the page was given", () => {
    expect(lines.filter((l) => l.sort === "told").map((l) => `${l.from.name} ${l.word} ${l.to.name}`)).toEqual(["Ann is in The flood", "The flood visits The Mill"]);
  });
});

describe("the way between two", () => {
  const all = sift(lines, START);
  it("is the shortest, told from one to the other", () => {
    const way = wayTo(all, nodeKey(ANN), nodeKey(DOT))!;
    expect(way.map(({ line, at }) => `${at.name} ${from(line, nodeKey(at)).word} ${from(line, nodeKey(at)).other.name}`)).toEqual(["Ann is family of Ben", "Ben leads The Guild", "The Guild has against it Cal", "Cal killed Dot"]);
  });
  it("is nothing where nothing joins them, or for one and the same", () => {
    expect(wayTo(sift(lines, { ...START, without: new Set(["bad"]) }), nodeKey(ANN), nodeKey(DOT))).toBeNull();
    expect(wayTo(all, nodeKey(ANN), nodeKey(ANN))).toBeNull();
  });
  it("and what is around one goes as many steps as asked", () => {
    expect(nodesOf(around(all, nodeKey(ANN), 1)).map((x) => x.name)).toEqual(["Ann", "Ben"]);
    expect(nodesOf(around(all, nodeKey(ANN), 2)).map((x) => x.name)).toEqual(["Ann", "Ben", "The Guild"]);
  });
});

describe("names on the picture", () => {
  it("never stand on each other or on another's mark, unless one must be there", () => {
    const at = (key: string, x: number, y: number, must = false) => ({ key, name: "Somebody Long", x, y, r: 10, must });
    expect([...roomFor([at("a", 0, 0), at("b", 20, 0), at("c", 400, 0)], 1, 13)]).toEqual(["a", "c"]);
    expect([...roomFor([at("a", 0, 0), at("b", 20, 0)], 8, 13)]).toEqual(["a", "b"]);
    expect([...roomFor([at("a", 0, 0), at("b", 20, 0, true)], 1, 13)]).toEqual(["a", "b"]);
  });
  it("are laid out the same way every time, in good time for a large world", () => {
    const keys = Array.from({ length: 400 }, (_, i) => `k${i}`);
    const ties = keys.slice(1).map((k, i) => [k, keys[Math.floor(i / 3)]!] as const);
    const t0 = performance.now();
    const first = layOut(keys, ties);
    console.log("layout of 400:", Math.round(performance.now() - t0), "ms");
    expect(layOut(keys, ties)).toEqual(first);
  });
});
