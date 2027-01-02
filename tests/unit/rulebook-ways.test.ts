// How monsters get about (docs/rulebook.md R243): what the book says of each Trait, what the app reads of it, what it
// does to a way over squares, and then in a fight.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf } from "../../src/shared/rulebook-acts.ts";
import { standOf, waysOf, wayTo, type Board } from "../../src/shared/rulebook-board.ts";
import { costOf, drivenFrom, keyOf, overlap, reachOf, type Ground, type Other, type Stand, type Walker } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf, type Does } from "../../src/shared/rulebook-traits.ts";
import { isCaught, squaresIn, standsAround, zonesOf } from "../../src/shared/rulebook-zone.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import { actWants } from "../../src/server/rulebook/acts.ts";
import { boardNow, spotFor, walkOf, walkTo, walkWay } from "../../src/server/rulebook/board.ts";
import { changeHitPoints, standingView } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const quiet = { writing: false };
const beasts = book.ofKind("creature") as CreatureEntry[];
const entry = (name: string): CreatureEntry => beasts.find((x) => x.name.replace(/\u2019/g, "'") === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const plain = (text: string): string => text.replace(/\u2019/g, "'").replace(/\*/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
const printed = (name: string, trait: string): string =>
  plain(book.entry(entry(name).id)!.statBlock!.sections.find((s) => s.title === "Traits")!.entries.find((e) => e.name.startsWith(trait))!.text);
/** Who of the book has a Trait that does this. */
const have = (is: Does["is"]): string[] => beasts.filter((c) => traitOf(beast(plain(c.name)), is)).map((c) => plain(c.name)).sort();
const does = (name: string, is: Does["is"]): Does | undefined => traitOf(beast(name), is)?.does;

describe("what the book says", () => {
  it("who gets about in a way of its own, and nobody with one of these names is passed over", () => {
    expect(have("agile")).toEqual(["Deer", "Rat"]);
    expect(have("passes")).toEqual(["Avatar of Death", "Ghost", "Specter", "Will-o'-Wisp", "Wraith"]);
    expect(have("webs")).toEqual(["Drider", "Ettercap", "Giant Spider", "Phase Spider", "Spider"]);
    expect(have("hauls")).toEqual(["Bugbear Stalker", "Bugbear Warrior"]);
    expect(have("shares")).toEqual([
      ...["Air Elemental", "Fire Elemental", "Invisible Stalker", "Swarm of Bats", "Swarm of Crawling Claws", "Swarm of Insects", "Swarm of Piranhas", "Swarm of Rats", "Swarm of Ravens"],
      ...["Swarm of Venomous Snakes", "Water Elemental"],
    ]);
    const named = beasts.filter((c) => book.entry(c.id)!.statBlock!.sections.some((s) => s.title === "Traits" && s.entries.some((e) => /^(?:Agile|Incorporeal Movement|Web Walker|Abduct|Swarm|(?:Air|Water|Fire) Form)$/.test(e.name))));
    expect(named.map((c) => plain(c.name)).sort()).toEqual([...have("agile"), ...have("passes"), ...have("webs"), ...have("hauls"), ...have("shares")].sort());
  });

  it("each in its own words", () => {
    expect(printed("Deer", "Agile")).toBe("The deer doesn't provoke an Opportunity Attack when it moves out of an enemy's reach.");
    expect(printed("Specter", "Incorporeal")).toBe("The specter can move through other creatures and objects as if they were Difficult Terrain. It takes 5 (1d10) Force damage if it ends its turn inside an object.");
    expect(does("Specter", "passes")).toEqual({ is: "passes", part: { count: 1, sides: 10, plus: 0, kind: "Force" } });
    expect(printed("Giant Spider", "Web Walker")).toMatch(/^The spider ignores movement restrictions caused by webs/);
    expect(printed("Bugbear Warrior", "Abduct")).toBe("The bugbear needn't spend extra movement to move a creature it is grappling.");
    expect(printed("Swarm of Rats", "Swarm")).toBe(
      "The swarm can occupy another creature's space and vice versa, and the swarm can move through any opening large enough for a Tiny rat. The swarm can't regain Hit Points or gain Temporary Hit Points.",
    );
    expect(does("Swarm of Rats", "shares")).toEqual({ is: "shares", swarm: true });
    expect(printed("Air Elemental", "Air Form")).toMatch(/^The elemental can enter a creature's space and stop there\./);
    expect(does("Air Elemental", "shares")).toEqual({ is: "shares" });
    expect(printed("Water Elemental", "Water Form")).toMatch(/^The elemental can enter an enemy's space and stop there\./);
    expect(does("Water Elemental", "shares")).toEqual({ is: "shares", foes: true });
    expect(printed("Fire Elemental", "Fire Form")).toContain("The first time it enters a creature's space on a turn, that creature takes 5 (1d10) Fire damage.");
    expect(does("Fire Elemental", "shares")).toEqual({ is: "shares", sears: { count: 1, sides: 10, plus: 0, kind: "Fire" } });
  });

  it("what it does to somebody in its own space is for nobody else", () => {
    for (const [name, act] of [["Air Elemental", "Whirlwind"], ["Invisible Stalker", "Vortex"], ["Swarm of Ravens", "Cacophony"]] as const)
      expect(actsOf(beast(name)).find((a) => a.name === act)?.who, name).toMatchObject({ is: "one", space: true });
  });
});

describe("a way over squares", () => {
  const rows = (...r: string[]): Ground => ({ name: "", rows: r });
  const open = rows(...Array.from({ length: 9 }, () => ".........."));
  const wall = rows(...Array.from({ length: 9 }, () => "....##...."));
  const me: Walker = { personId: 1, x: 2, y: 4, size: "medium" };
  const other = (x: number, y: number, more: Partial<Other> = {}): Other => ({ personId: 2, x, y, size: "medium", ally: false, helpless: false, ...more });
  const at = (g: Ground, more: Partial<Walker>, x: number, y: number, others: Other[] = []) => reachOf(g, { ...me, ...more }, others, 60).get(`${x},${y}`);

  it("goes through a wall as over Difficult Terrain, and past its corner", () => {
    expect(at(wall, {}, 7, 4)).toBeUndefined();
    expect(at(wall, { through: true }, 6, 4)).toMatchObject({ feet: 5 + 10 + 10 + 5, taken: false });
    expect(at(wall, { through: true }, 6, 4)?.inside).toBeUndefined();
    expect(at(wall, { through: true }, 4, 4)).toMatchObject({ feet: 15, inside: true });
    expect(at(rows("....", ".#..", "...."), { through: true, x: 0, y: 1 }, 1, 0)?.feet).toBe(5);
    // Not off the ground there is.
    expect(at(wall, { through: true }, 2, -1)).toBeUndefined();
  });

  it("goes through an enemy without stopping in their space", () => {
    const pen = rows("..........");
    const row = (more: Partial<Walker>, x: number, o: Other) => at(pen, { y: 0, ...more }, x, 0, [o]);
    expect(row({}, 5, other(4, 0))).toBeUndefined();
    expect(row({ through: true }, 5, other(4, 0))).toMatchObject({ feet: 5 + 10 + 5 });
    expect(row({ through: true }, 4, other(4, 0))).toMatchObject({ taken: true });
  });

  it("stops in the space of whoever it may, and of an enemy alone where the book says so", () => {
    expect(at(open, {}, 4, 4, [other(4, 4)])?.taken).not.toBe(false);
    expect(at(open, { shares: "all" }, 4, 4, [other(4, 4)])).toMatchObject({ taken: false });
    expect(at(open, { shares: "all" }, 4, 4, [other(4, 4, { ally: true })])).toMatchObject({ taken: false });
    expect(at(open, { shares: "foes" }, 4, 4, [other(4, 4)])).toMatchObject({ taken: false });
    expect(at(open, { shares: "foes" }, 4, 4, [other(4, 4, { ally: true })])).toMatchObject({ taken: true });
    // Anybody can stop among a swarm.
    expect(at(open, {}, 4, 4, [other(4, 4, { swarm: true })])).toMatchObject({ taken: false });
    expect(costOf(open, me, [other(4, 4, { swarm: true })], [{ x: 3, y: 4 }, { x: 4, y: 4 }])).not.toBeNull();
    expect(costOf(open, me, [other(4, 4)], [{ x: 3, y: 4 }, { x: 4, y: 4 }])).toBeNull();
  });

  it("keeps out of a space that is shut to it", () => {
    expect(at(open, { shares: "all" }, 4, 4, [other(4, 4, { ally: true, shut: true })])).toBeUndefined();
  });

  it("and whoever is driven out of a space they share goes where there is room", () => {
    const to = drivenFrom(wall, { ...me, x: 3 }, { ...me, personId: 2, x: 3 }, [], 10);
    expect(to).toEqual({ x: 1, y: 4 });
  });
});

describe("an area around somebody", () => {
  it("has whoever is in their space in it, and not themself", () => {
    const ground: Ground = { name: "", rows: Array.from({ length: 6 }, () => "........") };
    const who = (personId: number, x: number, y: number, size: Stand["size"] = "medium"): Stand => ({ personId, x, y, size });
    const big = who(1, 2, 2, "large");
    const around = { shape: "emanation" as const, feet: 5, from: { x: 2, y: 2, size: "large" as const } };
    const squares = squaresIn(ground, around);
    expect(isCaught(around, squares, big, 1)).toBe(false);
    for (const s of [who(2, 3, 3), who(2, 1, 1), who(2, 4, 4)]) expect(isCaught(around, squares, s, 1)).toBe(true);
    expect(isCaught(around, squares, who(2, 5, 5), 1)).toBe(false);
    const board: Board = { ground, stands: [big, who(2, 3, 3)], blinks: new Map() };
    expect(standsAround(board, [], big, board.stands[1]!, 5)).toBe(true);
    // The same of one that goes along with its caster.
    const [zone] = zonesOf([{ what: "emanates", personId: 1, who: "", by: 1, source: "Spirit Guardians", until: "minute", out: 20 } as Given], board);
    expect(zone!.squares.has("3,3")).toBe(true);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Web", "Cure Wounds", "False Life", "Fire Bolt"]);
    for (const who of ["sarah", "walter"] as const) f.sheet(who, { attacks: [blow("Fists", 4, "Bludgeoning")] });
  });
  afterEach(() => f.done());

  const at = (who: number): Stand => standOf(boardNow(f.t.world, f.storyId)!, who)!;
  const is = (who: "sam" | "sarah" | "walter", name: string, hpMax = 200): void => {
    const c = beast(name);
    f.sheet(who, { ...c, vitals: { ...c.vitals!, hpMax, initiative: who === "walter" ? 0 : c.vitals!.initiative } } as never);
  };
  const walks = (who: number, x: number, y: number, more: object = {}): unknown => walkTo(f.t.world, f.storyId, { personId: who, to: { x, y }, ...more }, quiet);
  /** One of the app's own side goes there by the way it would take. */
  const goes = (who: number, x: number, y: number): boolean => {
    const v = walkOf(f.t.world, f.storyId, who)!;
    return walkWay(f.t.world, f.storyId, who, wayTo(waysOf(boardNow(f.t.world, f.storyId)!.ground, v, v.feet), v, { x, y })!);
  };
  const words = (): string => f.lines().map((l) => l.text).join("\n");
  const feet = (who: number, x: number, y: number): number | undefined => {
    const v = walkOf(f.t.world, f.storyId, who)!;
    const s = waysOf(boardNow(f.t.world, f.storyId)!.ground, v, 200).any.get(keyOf({ x, y }));
    return s?.taken ? undefined : s?.feet;
  };
  const together = (a: number, b: number): boolean => overlap(at(a), at(b));

  describe("a Deer slips away", () => {
    it("on a map nobody strikes as it goes, and somebody else is struck", async () => {
      is("sam", "Deer", 60);
      await f.begin("open");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 5, 4);
      f.put(f.sarah, 5, 5);
      f.until(f.sam);
      const hp = f.hp(f.sam);
      f.d20s(19);
      walks(f.sam, 1, 4);
      expect(f.hp(f.sam)).toBe(hp);
      f.next();
      const was = f.hp(f.sarah);
      walks(f.sarah, 5, 8);
      expect(f.hp(f.sarah)).toBeLessThan(was);
    });
  });

  describe("a Specter goes through walls", () => {
    it("and is hurt when its turn ends inside one", async () => {
      is("sam", "Specter", 60);
      await f.begin("yard");
      f.put(f.walter, 15, 13);
      f.put(f.sarah, 14, 13);
      f.put(f.sam, 10, 7);
      f.until(f.sam);
      // "##" at 11 and 12 on rows 7 and 8.
      expect(walkOf(f.t.world, f.storyId, f.sam)!.walker.through).toBe(true);
      walks(f.sam, 11, 7);
      const hp = f.hp(f.sam);
      f.dies(4);
      f.next();
      expect(f.hp(f.sam)).toBe(hp - 4);
      expect(words()).toContain("Incorporeal Movement: their turn ends inside something solid, 1d10 Force damage, 4.");
    });

    it("the app's own goes through to strike, and never stops in there", async () => {
      is("walter", "Specter");
      await f.begin("yard");
      f.put(f.walter, 9, 7);
      f.put(f.sam, 14, 7);
      f.put(f.sarah, 16, 13);
      f.until(f.walter);
      const hp = f.hp(f.walter);
      f.play();
      expect(f.hp(f.walter)).toBe(hp);
      expect(boardNow(f.t.world, f.storyId)!.ground.rows[at(f.walter).y]![at(f.walter).x]).toBe(".");
      expect(f.lines().some((l) => l.dice.attack?.personId === f.walter)).toBe(true);
    });
  });

  describe("a spider walks its own web", () => {
    it("at no more feet, with no saving throw, and nobody else does", async () => {
      is("walter", "Giant Spider");
      await f.begin("open");
      f.put(f.sam, 2, 8);
      f.put(f.walter, 8, 4);
      f.put(f.sarah, 9, 4);
      f.until(f.sam);
      f.d20s(2);
      f.cast("Web", [], { area: { x: 9, y: 5 } });
      f.until(f.sarah);
      f.next();
      expect(f.whats(f.walter)).not.toContain("restrained");
      expect(f.whats(f.sarah)).toContain("restrained");
      expect(feet(f.walter, 8, 5)).toBe(5);
      expect(feet(f.walter, 8, 2)).toBe(10);
      const lines = f.lines().filter((l) => l.dice.check?.personId === f.walter);
      expect(lines).toEqual([]);
    });

    it("nor does another spider's web hold it", async () => {
      is("walter", "Giant Spider");
      is("sam", "Giant Spider", 60);
      await f.begin("open");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 8, 4);
      f.until(f.sam);
      expect(() => useFeature(f.t.world, f.storyId, { personId: f.sam, action: `${ACT_ID}Web`, targets: [f.walter] }, quiet)).toThrow(/a web holds nobody who walks on webs/);
    });
  });

  describe("a swarm", () => {
    it("gets no Hit Points back and no Temporary ones", async () => {
      is("sarah", "Swarm of Rats", 60);
      await f.begin("open");
      f.put(f.sam, 4, 4);
      f.put(f.sarah, 5, 4);
      f.put(f.walter, 15, 13);
      changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "damage", amount: 20, kind: "" }, quiet);
      const hp = f.hp(f.sarah);
      f.until(f.sam);
      f.cast("Cure Wounds", [f.sarah]);
      expect(f.hp(f.sarah)).toBe(hp);
      expect(words()).toContain("being a swarm");
      expect(() => changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "temp", amount: 5 }, quiet)).toThrow(/a swarm never does/);
      expect(standingView(f.t.world, f.storyId).find((s) => s.personId === f.sarah)!.standing.temp).toBe(0);
    });

    it("stops where somebody stands, and anybody can stop among it", async () => {
      is("walter", "Swarm of Rats");
      await f.begin("open");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 7, 4);
      f.put(f.sarah, 7, 7);
      f.until(f.sarah);
      walks(f.sarah, 7, 4);
      expect(together(f.sarah, f.walter)).toBe(true);
      f.until(f.walter);
      goes(f.walter, 4, 4);
      expect(together(f.sam, f.walter)).toBe(true);
      // They are beside each other, and can strike.
      f.until(f.sam);
      f.d20s(19);
      expect(feet(f.sam, 4, 7)).toBeDefined();
    });

    it("of Ravens deafens only whoever it is among, and the app takes it there", async () => {
      is("walter", "Swarm of Ravens");
      await f.begin("open");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 5, 4);
      f.put(f.sarah, 15, 13);
      f.until(f.walter);
      const cries = (): unknown => useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Cacophony`, targets: [f.sam] }, quiet);
      expect(cries).toThrow(/not in the same space/);
      goes(f.walter, 4, 4);
      f.d20s(2);
      cries();
      expect(f.whats(f.sam)).toContain("deafened");
    });
  });

  describe("a Fire Elemental goes over people", () => {
    it("and burns each once on a turn, and again on the next", async () => {
      is("walter", "Fire Elemental");
      await f.begin("open");
      f.put(f.sam, 6, 4);
      f.put(f.walter, 3, 4);
      f.put(f.sarah, 15, 13);
      f.until(f.walter);
      f.dies(7);
      const hp = f.hp(f.sam);
      goes(f.walter, 6, 4);
      expect(f.hp(f.sam)).toBe(hp - 7);
      expect(words()).toContain("Fire Form: Walter Brask comes into their space, 1d10 Fire damage, 7.");
      goes(f.walter, 8, 4);
      goes(f.walter, 6, 4);
      expect(f.hp(f.sam)).toBe(hp - 7);
    });

    // "An Emanation's origin (creature or object) isn't included in the area of effect": whoever stands in its space is.
    it("and its heat gets to whoever it stands over as its turn ends", async () => {
      is("walter", "Fire Elemental");
      await f.begin("open");
      f.put(f.sam, 6, 4);
      f.put(f.walter, 3, 4, "large");
      f.put(f.sarah, 15, 13);
      f.until(f.walter);
      goes(f.walter, 6, 4);
      expect(overlap(at(f.walter), at(f.sam))).toBe(true);
      f.next();
      expect(words()).toContain("Fire Aura. Walter Brask's turn ends, and it reaches everybody near them.");
      expect(f.whats(f.sam)).toContain("burning");
    });

    it("the app's own does it once its blows are struck, and never to its own side", async () => {
      is("walter", "Fire Elemental");
      await f.begin("open");
      f.put(f.sam, 6, 4);
      f.put(f.walter, 3, 4);
      f.put(f.sarah, 15, 13);
      f.until(f.walter);
      f.d20s(2);
      f.play();
      expect(words()).toContain("Fire Form");
      expect(walkOf(f.t.world, f.storyId, f.walter)!.others.every((o) => !o.shut)).toBe(true);
    });
  });

  it("an Air Elemental comes over somebody, and throws them out of its whirlwind", async () => {
    is("walter", "Air Elemental");
    await f.begin("open");
    f.put(f.sam, 7, 4);
    f.put(f.walter, 3, 4, "large");
    f.put(f.sarah, 15, 13);
    f.until(f.walter);
    goes(f.walter, 6, 4);
    expect(together(f.sam, f.walter)).toBe(true);
    f.d20s(2);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Whirlwind`, targets: [f.sam] }, quiet);
    expect(together(f.sam, f.walter)).toBe(false);
    expect(f.whats(f.sam)).toContain("prone");
  });

  it("the app's own stalker comes over somebody to catch them, and takes them along", async () => {
    is("walter", "Invisible Stalker");
    await f.begin("open");
    f.put(f.sam, 9, 5);
    f.put(f.walter, 3, 4, "large");
    f.put(f.sarah, 15, 13);
    f.until(f.walter);
    f.d20s(2);
    goes(f.walter, 8, 4);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Vortex`, targets: [f.sam] }, quiet);
    expect(f.whats(f.sam)).toContain("grappled");
    const from = at(f.sam);
    goes(f.walter, 6, 4);
    expect(at(f.sam)).not.toEqual(from);
  });

  it("the app's own stalker goes into somebody's space by itself to catch them in its vortex", async () => {
    is("walter", "Invisible Stalker");
    await f.begin("open");
    f.put(f.sam, 8, 4);
    f.put(f.walter, 4, 4, "large");
    f.put(f.sarah, 15, 13);
    f.until(f.walter);
    f.d20s(2);
    f.play();
    expect(words()).toContain("Walter Brask uses Vortex. Saving throw for Sam Calloway, Constitution");
    expect(f.held(f.sam).find((g) => g.what === "grappled")).toMatchObject({ by: f.walter, source: "Vortex" });
  });

  for (const [name, act, size] of [["Air Elemental", "Whirlwind", "large"], ["Swarm of Ravens", "Cacophony", "medium"]] as const)
    it(`the place ${name} uses its ${act} from is in somebody's space`, async () => {
      is("walter", name);
      await f.begin("open");
      f.put(f.sam, 8, 4);
      f.put(f.walter, 4, 4, size);
      f.until(f.walter);
      const way = spotFor(f.t.world, f.storyId, f.walter, f.sam, actWants(actsOf(beast(name)).find((a) => a.name === act)!))!;
      expect(overlap({ ...at(f.walter), ...way.to }, at(f.sam))).toBe(true);
    });

  it("with no map it is for whoever is beside it", async () => {
    is("walter", "Air Elemental");
    await f.begin();
    f.until(f.walter);
    f.d20s(2);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Whirlwind`, targets: [f.sam] }, quiet);
    expect(f.whats(f.sam)).toContain("prone");
  });

  it("a Bugbear takes whoever it holds along at no cost", async () => {
    const drags = (): boolean | undefined => walkOf(f.t.world, f.storyId, f.walter)!.walker.drags;
    is("walter", "Bugbear Warrior");
    await f.begin("open");
    f.put(f.sam, 7, 4);
    f.put(f.walter, 6, 4);
    f.until(f.walter);
    f.d20s(1);
    grab(f.t.world, f.storyId, { personId: f.walter, targetId: f.sam, does: "grapple" }, quiet);
    expect(f.whats(f.sam)).toContain("grappled");
    expect(drags()).toBeUndefined();
    // Anybody else pays for it.
    f.sheet("walter", { attacks: [blow("Fists", 4, "Bludgeoning")] });
    expect(drags()).toBe(true);
  });
});
