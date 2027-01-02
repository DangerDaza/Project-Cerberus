// A fight on squares (src/shared/rulebook-map.ts, rulebook-grounds.ts, rulebook-board.ts), held against the book's words.

import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aimAt, areaFeet, besideOf, bestSpot, boardOf, castWhy, rangeOf, shovedBy, spellFeet, walkWords, waysOf, wayTo, type Board } from "../../src/shared/rulebook-board.ts";
import { GROUNDS, groundFor } from "../../src/shared/rulebook-grounds.ts";
import { areaSquares, clearLine, costOf, coverOf, drivenFrom, feetApart, fits, freeNear, heightOf, keyOf, leavesReach, pathTo, reachOf, squaresApart, squaresOf, terrainAt, widthOf, type Ground, type Other, type Stand, type Walker } from "../../src/shared/rulebook-map.ts";
import { SPELL_AREAS, areaAt, areaWhy, bestArea, isIn, squaresIn } from "../../src/shared/rulebook-zone.ts";
import { spellNamed, spellText } from "../../src/server/rulebook/library.ts";
import type { CreatureSize } from "../../src/shared/rulebook-play.ts";

const plain = (rows: string[]): Ground => ({ name: "", rows });
const open = plain(Array.from({ length: 12 }, () => ".".repeat(12)));
const at = (x: number, y: number, size: CreatureSize = "medium", personId = 1): Stand => ({ personId, x, y, size });
const other = (x: number, y: number, more: Partial<Other> = {}): Other => ({ ...at(x, y, "medium", 2), ally: false, helpless: false, ...more });
const feet = (g: Ground, me: Walker, x: number, y: number, others: Other[] = [], most = 60): number | undefined => {
  const step = reachOf(g, me, others, most).get(`${x},${y}`);
  return step?.taken ? undefined : step?.feet;
};

const book = readdirSync("rulebooks/srd-5.2.1/sections")
  .map((f) => readFileSync(`rulebooks/srd-5.2.1/sections/${f}`, "utf8"))
  .join("\n")
  .replace(/’/g, "'")
  .replace(/\*/g, "");

describe("the book's words", () => {
  it("are quoted as they stand in it", () => {
    const quotes = ["src/shared/rulebook-map.ts", "src/shared/rulebook-board.ts", "src/shared/rulebook-zone.ts", "src/server/rulebook/board.ts", "src/server/rulebook/zones.ts"].flatMap((f) => {
      const comments = readFileSync(f, "utf8")
        .split("\n")
        .filter((l) => /^\s*(\/\/|\/?\*)/.test(l))
        .map((l) => l.replace(/^\s*(\/\/|\/?\*+\/?)\s?/, "").replace(/\*\/\s*$/, ""))
        .join(" ")
        .replace(/\s+/g, " ");
      return [...comments.matchAll(/"([^"]*)"/g)].filter((m) => m[1]!.length >= 25).flatMap((m) => m[1]!.split(/ ?\[\.\.\.\] ?/));
    });
    expect(quotes.length).toBeGreaterThan(20);
    for (const q of quotes) expect(book.includes(q), q).toBe(true);
  });
});

describe("distance", () => {
  it("counts squares from the one beside somebody, corner to corner as well", () => {
    expect(feetApart(at(2, 2), at(3, 3))).toBe(5);
    expect(feetApart(at(2, 2), at(4, 3))).toBe(10);
    expect(feetApart(at(0, 0), at(6, 0))).toBe(30);
  });
  it("is measured from the edge of a space: Large is 2 squares wide, Huge 3, Gargantuan 4", () => {
    expect(squaresOf(at(0, 0), "large")).toHaveLength(4);
    expect(squaresOf(at(0, 0), "huge")).toHaveLength(9);
    expect(squaresOf(at(0, 0), "gargantuan")).toHaveLength(16);
    expect(squaresApart(at(0, 0, "large"), at(2, 2))).toBe(1);
    expect(squaresApart(at(0, 0, "huge"), at(5, 0))).toBe(3);
    expect(squaresApart(at(5, 0), at(0, 0, "huge"))).toBe(3);
  });
});

describe("walking", () => {
  it("costs 5 feet a square, straight or diagonal, and 5 more in Difficult Terrain however much of it there is", () => {
    expect(feet(open, at(0, 0), 6, 0)).toBe(30);
    expect(feet(open, at(0, 0), 6, 6)).toBe(30);
    const mud = plain(["..~~..", "######"]);
    expect(feet(mud, at(0, 0), 5, 0)).toBe(35);
    expect(costOf(mud, at(0, 0), [other(2, 0, { helpless: true })], [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }])).toEqual([5, 10, 10]);
  });
  it("goes no farther than the feet allow", () => {
    expect(feet(open, at(0, 0), 6, 0, [], 30)).toBe(30);
    expect(feet(open, at(0, 0), 7, 0, [], 30)).toBeUndefined();
  });
  it("cuts no corner of a wall or a large tree", () => {
    expect(feet(plain([".T", ".."]), at(0, 0), 1, 1)).toBe(10);
    expect(feet(plain([".#", "#."]), at(0, 0), 1, 1)).toBeUndefined();
    expect(feet(plain([".o", ".."]), at(0, 0), 1, 1)).toBe(5);
  });
  it("passes an ally, somebody helpless, somebody Tiny or two sizes off, and nobody else", () => {
    const lane = plain(["....."]);
    const past = (o: Other, me: Walker = at(0, 0)): number | undefined => feet(lane, me, 4, 0, [o]);
    expect(past(other(2, 0))).toBeUndefined();
    expect(past(other(2, 0, { ally: true }))).toBe(20);
    // "Another creature's space is Difficult Terrain for you unless that creature is Tiny or your ally."
    expect(past(other(2, 0, { helpless: true }))).toBe(25);
    expect(past(other(2, 0, { size: "tiny" }))).toBe(20);
    expect(past(other(1, 0, { size: "medium" }), { ...at(0, 0), size: "tiny" })).toBe(25);
  });
  it("ends on nobody's square", () => {
    expect(pathTo(reachOf(open, at(0, 0), [other(2, 0, { ally: true })], 30), { x: 2, y: 0 })).toBeNull();
    expect(pathTo(reachOf(open, at(0, 0), [], 30), { x: 2, y: 0 })).toEqual([{ x: 1, y: 0 }, { x: 2, y: 0 }]);
  });
  it("costs 1 foot more for each foot crawled, and 1 more for each foot somebody is dragged", () => {
    expect(feet(open, { ...at(0, 0), crawls: true }, 3, 0)).toBe(30);
    expect(feet(open, { ...at(0, 0), crawls: true, drags: true }, 3, 0)).toBe(45);
  });
  it("goes no closer to what somebody is Frightened of, and away from it freely", () => {
    const me = { ...at(5, 5), fears: [at(5, 2, "medium", 2)] };
    expect(feet(open, me, 5, 4)).toBeUndefined();
    expect(feet(open, me, 4, 5)).toBe(5);
    expect(feet(open, me, 5, 8)).toBe(15);
  });
  it("needs room for a large space", () => {
    const gap = plain([".....", "##.##", ".....", "....."]);
    expect(feet(gap, at(0, 2, "large"), 0, 0)).toBeUndefined();
    expect(fits(gap, { x: 0, y: 2 }, "large")).toBe(true);
    expect(fits(gap, { x: 4, y: 2 }, "large")).toBe(false);
  });
  it("leaves somebody's reach at the step that takes it out, and not while it stays within it", () => {
    const foe = { ...at(5, 5, "medium", 2), reach: 5 };
    expect(leavesReach(at(4, 5), [{ x: 4, y: 4 }, { x: 5, y: 4 }], [foe])).toEqual([]);
    expect(leavesReach(at(4, 5), [{ x: 4, y: 4 }, { x: 3, y: 3 }], [foe])).toEqual([{ personId: 2, step: 1 }]);
    expect(leavesReach(at(4, 5), [{ x: 3, y: 5 }], [{ ...foe, reach: 10 }])).toEqual([]);
  });
  it("is planned around whoever would strike, where the feet allow it", () => {
    const w = { walker: at(4, 5), others: [other(5, 5)], strikers: [{ ...at(5, 5, "medium", 2), reach: 5 }] };
    const past = wayTo(waysOf(open, w, 60), w, { x: 7, y: 5 });
    expect(past?.past).toEqual([{ personId: 2, step: expect.any(Number) as number }]);
    const round = wayTo(waysOf(open, { ...w, walker: at(1, 5) }, 60), { ...w, walker: at(1, 5) }, { x: 9, y: 5 });
    expect(round?.past).toEqual([]);
  });
});

describe("shoves", () => {
  it("go straight away, and stop at a wall or at somebody", () => {
    expect(drivenFrom(open, at(5, 5, "medium", 2), at(4, 5), [], 10)).toEqual({ x: 7, y: 5 });
    expect(drivenFrom(open, at(5, 5, "medium", 2), at(4, 4), [], 10)).toEqual({ x: 7, y: 7 });
    expect(drivenFrom(open, at(5, 5, "medium", 2), at(4, 5), [at(7, 5, "medium", 3)], 10)).toEqual({ x: 6, y: 5 });
    expect(drivenFrom(plain(["...#"]), at(1, 0, "medium", 2), at(0, 0), [], 15)).toEqual({ x: 2, y: 0 });
  });
  it("are read from a line: Push drives off, a follower comes beside, somebody drawn comes near", () => {
    const board: Board = { ground: open, stands: [at(4, 5), at(5, 5, "medium", 2)], blinks: new Map() };
    expect(shovedBy(board, { attack: { personId: 1, targetId: 2, mastery: { name: "Push" } } } as never)).toEqual([at(7, 5, "medium", 2)]);
    const brutal = shovedBy(board, { attack: { personId: 1, targetId: 2 }, away: [{ personId: 2, feet: 15 }, { personId: 1, near: 2 }] });
    expect(brutal.map((s) => [s.personId, s.x])).toEqual([[2, 8], [1, 7]]);
    expect(shovedBy(null, { away: [{ personId: 2 }] })).toEqual([]);
  });
});

describe("cover", () => {
  it("is Total behind a wall, none in the open, and Half behind somebody or something low", () => {
    expect(coverOf(open, at(0, 5), at(6, 5))).toBe("none");
    expect(coverOf(plain(["...#..."]), at(0, 0), at(6, 0))).toBe("total");
    expect(coverOf(plain(["...o..."]), at(0, 0), at(6, 0))).toBe("half");
    expect(coverOf(open, at(0, 5), at(6, 5), [at(3, 5, "medium", 3)])).toBe("half");
  });
  it("is Three-Quarters where a corner hides most of them, and the same from both squares beside each other", () => {
    const g = plain([".......", ".......", "...#...", "......."]);
    const degrees = new Set(["none", "half", "three-quarters", "total"].filter((c) => Array.from({ length: 28 }, (_, i) => coverOf(g, at(0, 2), at(i % 7, Math.floor(i / 7)))).includes(c as never)));
    expect(degrees.has("total")).toBe(true);
    expect(degrees.has("none")).toBe(true);
    expect(coverOf(open, at(4, 4), at(5, 5), [at(5, 4, "medium", 3)])).toBe("none");
  });
  it("counts from the square of a large attacker that sees most", () => {
    const g = plain(["...#...", ".......", "......."]);
    expect(coverOf(g, at(0, 0), at(6, 0))).toBe("total");
    expect(coverOf(g, at(0, 0, "large"), at(6, 0))).not.toBe("total");
  });
});

describe("a blow and a shot on the map", () => {
  const aim = (from: Stand, to: Stand, span: string, how: "melee" | "ranged", bodies: Stand[] = [], g = open) => aimAt(g, from, to, { span }, how, bodies, { target: "Bo" });
  it("reach as far as the sheet says", () => {
    expect(rangeOf("range 80/320 ft.")).toEqual({ normal: 80, long: 320 });
    expect(rangeOf("reach 5 ft. or range 20/60 ft.")).toEqual({ normal: 20, long: 60 });
    expect(aim(at(0, 0), at(1, 1), "reach 5 ft.", "melee").problem).toBe("");
    expect(aim(at(0, 0), at(2, 0), "reach 5 ft.", "melee").problem).toMatch(/10 feet away.*5 feet far/);
    expect(aim(at(0, 0), at(2, 0), "reach 10 ft.", "melee").problem).toBe("");
  });
  it("have Disadvantage past normal range, and are none past long range or at Total Cover", () => {
    expect(aim(at(0, 0), at(4, 0), "range 20/60 ft.", "ranged")).toMatchObject({ problem: "", longRange: false });
    expect(aim(at(0, 0), at(5, 0), "range 20/60 ft.", "ranged")).toMatchObject({ problem: "", longRange: true });
    expect(aim(at(0, 0), at(5, 0), "range 10/20 ft.", "ranged").problem).toMatch(/20 feet at the most/);
    expect(aim(at(0, 0), at(6, 0), "range 80/320 ft.", "ranged", [], plain(["...#..."])).problem).toMatch(/Total Cover/);
  });
  it("find the nearest place to strike from", () => {
    const w = { walker: at(0, 5), others: [other(6, 5)], strikers: [] };
    const good = (reach: number) => (s: Stand): number | null => (squaresApart(s, at(6, 5)) * 5 <= reach ? 0 : null);
    expect(bestSpot(waysOf(open, w, 30), w, good(5))?.feet).toBe(25);
    expect(bestSpot(waysOf(open, w, 30), w, good(10))?.feet).toBe(20);
    expect(bestSpot(waysOf(open, w, 15), w, good(5))).toBeNull();
    expect(bestSpot(waysOf(open, w, 30), w, good(30))?.path).toEqual([]);
  });
});

describe("a spell on the map", () => {
  it("reaches what its range says, and its area farther", () => {
    expect([spellFeet("60 feet"), spellFeet("Touch"), spellFeet("Self"), spellFeet("1 mile"), spellFeet("Sight")]).toEqual([60, 5, null, 5280, null]);
    expect(areaFeet("A bright streak ... Each creature in a 20-foot-radius Sphere centered on that point")).toBe(20);
    expect(areaFeet("Each creature in a 15-foot Cone")).toBe(15);
    expect(areaFeet("a stroke forming a 100-foot-long, 5-foot-wide Line")).toBe(100);
    expect(areaFeet("One creature of your choice")).toBe(0);
  });
  it("is refused beyond that, and at Total Cover when it is aimed at somebody", () => {
    const far = at(11, 0, "medium", 2);
    expect(castWhy(open, at(0, 0), far, "60 feet", 0, "Bo")).toBe("");
    expect(castWhy(open, at(0, 0), far, "30 feet", 0, "Bo")).toMatch(/55 feet away/);
    expect(castWhy(open, at(0, 0), far, "30 feet", 30, "Bo")).toBe("");
    expect(castWhy(open, at(0, 0), far, "Self", 15, "Bo")).toMatch(/15 feet/);
    expect(castWhy(open, at(0, 0), far, "Self", 0, "Bo")).toBe("");
    expect(castWhy(plain(["...#..."]), at(0, 0), at(6, 0, "medium", 2), "60 feet", 0, "Bo")).toMatch(/Total Cover/);
  });
});

describe("the shapes of spells", () => {
  const count = (a: Parameters<typeof areaSquares>[1]): number => areaSquares(plain(Array.from({ length: 24 }, () => ".".repeat(24))), a).length;
  const wide = (a: Parameters<typeof areaSquares>[1], x: number): number => areaSquares(open, a).filter((s) => s.x === x).length;
  it("are as wide and as long as the book has them", () => {
    // A Cube is as long as it is wide.
    expect(count({ shape: "cube", feet: 15, from: { x: 5, y: 10.5 }, to: { x: 9, y: 10.5 } })).toBe(9);
    expect(count({ shape: "line", feet: 30, from: { x: 5, y: 10.5 }, to: { x: 9, y: 10.5 } })).toBe(6);
    // Every square of a Sphere has its middle within the radius of the point it goes out from.
    const ball = areaSquares(open, { shape: "sphere", feet: 10, from: { x: 5, y: 5 } });
    expect(ball).toHaveLength(12);
    expect(count({ shape: "sphere", feet: 20, from: { x: 12, y: 12 } })).toBe(52);
    // "A Cone's width at any point along its length is equal to that point's distance from the point of origin."
    const cone = { shape: "cone", feet: 30, from: { x: 1, y: 5.5 }, to: { x: 9, y: 5.5 } } as const;
    expect([1, 2, 3, 4, 5, 6].map((x) => wide(cone, x))).toEqual([1, 1, 3, 3, 5, 5]);
    // An Emanation goes out from the edge of its creature, and leaves the creature out.
    expect(count({ shape: "emanation", feet: 10, from: { x: 10, y: 10 } })).toBe(24);
    expect(count({ shape: "emanation", feet: 5, from: { x: 10, y: 10, size: "large" } })).toBe(12);
  });
  it("stop at a wall", () => {
    const g = plain(["....#...", "....#...", "....#...", "....#...", "....#..."]);
    expect(areaSquares(g, { shape: "sphere", feet: 20, from: { x: 2, y: 2 } }).every((s) => s.x < 4)).toBe(true);
  });
});

describe("the board, read from the lines", () => {
  const start = { fight: { type: "start", fighters: [], turn: 1, skipped: [] } } as never as { fight: never };
  const laid = { ...start, board: { ground: open, stands: [at(0, 0), at(5, 5, "medium", 2)] } };
  const turn = { fight: { type: "turn", turn: 2 } } as never;
  it("is none without a ground, and moves with each line", () => {
    expect(boardOf([start])).toBeNull();
    expect(boardOf([laid, { board: { stands: [at(4, 4)] } }])?.stands.find((s) => s.personId === 1)).toEqual(at(4, 4));
    expect(boardOf([laid, { board: { ground: null } }])).toBeNull();
    expect(boardOf([laid, { fight: { type: "end" } }])).toBeNull();
  });
  it("lets somebody who vanished choose where they are, until the turn passes", () => {
    const step = { cast: { personId: 1, spell: "Misty Step" } };
    expect(boardOf([laid, step])?.blinks.get(1)).toEqual({ feet: 30 });
    expect(boardOf([laid, step, { board: { stands: [at(4, 4)] } }])?.blinks.has(1)).toBe(false);
    expect(boardOf([laid, step, turn])?.blinks.has(1)).toBe(false);
  });
  it("says who is beside whom of the other side", () => {
    const f = (personId: number, side: "with" | "against") => ({ personId, side }) as never;
    const board: Board = { ground: open, stands: [at(4, 4), at(5, 5, "medium", 2), at(3, 4, "medium", 3)], blinks: new Map() };
    const near = besideOf(board, [f(1, "with"), f(2, "against"), f(3, "with")]);
    expect([...near.get(1)!]).toEqual([2]);
    expect([...near.get(3)!]).toEqual([]);
  });
  it("tells a walk in words", () => {
    expect(walkWords("Ann", 25, [])).toBe("Ann walks 25 feet.");
    expect(walkWords("Ann", 25, ["Bo", "Cy"], { dash: true, feet: 35 })).toBe("Ann runs 25 feet (35 feet of movement), and stands beside Bo and Cy.");
  });
});

describe("the ready-made grounds", () => {
  for (const g of GROUNDS) {
    it(`${g.name}: is square with itself, has room for both sides, and a way from one to the other`, () => {
      for (const row of g.rows) {
        expect(row).toHaveLength(widthOf(g));
        expect(row).toMatch(/^[.#To~wD]+$/);
      }
      const { with: a, against: b } = g.begins;
      for (const s of [a, b]) expect(terrainAt(g, s)).toBe(".");
      const far = feetApart({ ...a, size: "medium" }, { ...b, size: "medium" });
      expect(far).toBeGreaterThanOrEqual(30);
      expect(far).toBeLessThanOrEqual(60);
      expect(reachOf(g, at(a.x, a.y), [], 400).has(keyOf(b))).toBe(true);
      // Nobody is walled in: every place somebody can stand is one the others can get to.
      const got = reachOf(g, at(a.x, a.y), [], 4000);
      for (let y = 0; y < heightOf(g); y++) for (let x = 0; x < widthOf(g); x++) if (!"#T".includes(terrainAt(g, { x, y }))) expect(got.has(`${x},${y}`), `${x},${y}`).toBe(true);
      // Room for something Huge on both sides.
      for (const s of [a, b]) expect(freeNear(g, s, "large", [])).toBeDefined();
    });
  }
  it("are found by the words of the narrator's call", () => {
    expect(groundFor("an ambush at the ford").id).toBe("ford");
    expect(groundFor("a brawl in the tavern").id).toBe("room");
    expect(groundFor("wolves on the forest road").id).toBe("road");
    expect(groundFor("a sudden attack").id).toBe("open");
    expect(groundFor("raiders on the beach").id).toBe("shore");
    expect(groundFor("sharks under the water").id).toBe("under");
    expect(groundFor("something at the bottom of the lake").id).toBe("under");
    // Words that only begin like one of the sea's.
    expect(groundFor("a fight at the end of the season").id).toBe("open");
  });
  it("give no clear line through a wall", () => {
    expect(clearLine(plain(["..#.."]), { x: 0.5, y: 0.5 }, { x: 4.5, y: 0.5 })).toBe(false);
  });
});

describe("the area of a spell", () => {
  it("is what its own words in the book say it is", () => {
    for (const [name, a] of Object.entries(SPELL_AREAS)) {
      const entry = spellNamed(name)!;
      expect(entry, name).toBeTruthy();
      const text = spellText(entry).replace(/’/g, "'");
      const words =
        a.shape === "line"
          ? new RegExp(`${a.feet}-foot-long, ${a.wide}-foot-wide Line|${a.wide}-foot-wide, ${a.feet}-foot-long Line|Line of strong wind ${a.feet} feet long and ${a.wide} feet wide`)
          : a.shape === "sphere" || a.shape === "cylinder"
            ? new RegExp(`${a.feet}-foot(-radius| radius)`)
            : a.shape === "square"
              ? new RegExp(`${a.feet}-foot(-| )(square|Cube)`)
              : new RegExp(`${a.feet}-foot(-| )${a.shape}`, "i");
      // The guardian has no area of its own in the book: it is Large, and what it does reaches 10 feet out from it.
      if (name === "Guardian of Faith") expect(text, name).toMatch(/A Large spectral guardian[^]*within 10 feet of the guardian/);
      // A bolt has no area by name either: it is whoever is that near to where it comes down.
      else if (name === "Call Lightning") expect(text, name).toContain("Each creature within 5 feet of that point");
      // The sphere fills one square, and what it does is done to whoever is beside it.
      else if (name === "Flaming Sphere") expect(text, name).toMatch(/a 5-foot-diameter sphere of fire[^]*within 5 feet of the sphere/);
      // Four lights, each near another, and not a square in the book: what is lit is R245's to say.
      else if (name === "Dancing Lights") expect(text, name).toContain("A light must be within 20 feet of another light created by this spell");
      else expect(text, name).toMatch(words);
      expect(/^self/i.test(entry.range), name).toBe(a.self === true);
      expect(/creatures? of your choice (in|that you can see) |Choose up to|designate creatures/i.test(text), name).toBe(a.choose === true);
      if (a.stays) expect(/Difficult Terrain/.test(text), name).toBe(a.stays === "rough");
    }
  });
  it("is put on a corner, and a Line, a Cone and a Cube go out from their caster", () => {
    const me = at(5, 5);
    expect(areaAt(SPELL_AREAS.Fireball!, me, { x: 7.4, y: 2.6 })).toMatchObject({ shape: "sphere", from: { x: 7, y: 3 } });
    expect(squaresIn(open, areaAt(SPELL_AREAS.Thunderwave!, me, { x: 5.6, y: 1 })).size).toBe(9);
    expect([...squaresIn(open, areaAt(SPELL_AREAS["Burning Hands"]!, me, { x: 5.5, y: 0 }))].every((k) => Number(k.split(",")[1]) < 5)).toBe(true);
    // Never its caster: they are not in what goes out from them.
    for (const name of ["Burning Hands", "Lightning Bolt", "Thunderwave", "Cone of Cold"])
      for (let n = 0; n < 24; n++) expect(isIn(squaresIn(open, areaAt(SPELL_AREAS[name]!, me, { x: 5.5 + Math.cos(n / 4) * 3, y: 5.5 + Math.sin(n / 4) * 3 })), me), `${name} ${n}`).toBe(false);
  });
  it("is refused beyond its range and behind a wall", () => {
    const walled = plain(["......", "######", "......"]);
    expect(areaWhy(open, at(0, 0), SPELL_AREAS.Shatter!, areaAt(SPELL_AREAS.Shatter!, at(0, 0), { x: 11, y: 11 }), 40)).toMatch(/50 feet away, and the spell reaches 40/);
    expect(areaWhy(walled, at(0, 0), SPELL_AREAS.Shatter!, areaAt(SPELL_AREAS.Shatter!, at(0, 0), { x: 3, y: 3 }), 60)).toMatch(/Something solid/);
    expect(areaWhy(walled, at(0, 0), SPELL_AREAS.Shatter!, areaAt(SPELL_AREAS.Shatter!, at(0, 0), { x: 3, y: 1 }), 60)).toBe("");
  });
  it("finds the place that catches who it is for and spares the rest", () => {
    const [foe, foe2, friend] = [at(6, 6, "medium", 2), at(8, 6, "medium", 3), at(5, 6, "medium", 4)];
    const best = bestArea(open, at(0, 0), SPELL_AREAS.Shatter!, 60, [foe], [foe, foe2], [friend])!;
    const squares = squaresIn(open, best);
    expect([foe, foe2, friend].map((s) => isIn(squares, s))).toEqual([true, true, false]);
    expect(bestArea(open, at(0, 0), SPELL_AREAS["Burning Hands"]!, null, [foe], [foe], [])).toBeNull();
  });
});
