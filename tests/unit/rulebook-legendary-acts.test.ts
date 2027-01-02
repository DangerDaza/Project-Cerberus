// What a dragon, a lich and the like do right after somebody else's turn (docs/rulebook.md R252).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actsOf, legendsOf } from "../../src/shared/rulebook-acts.ts";
import { legendsTaken, legendUsesOf } from "../../src/shared/rulebook-legends.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { exhaustionName } from "../../src/shared/rulebook-rest.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { countedConditions, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";
import { personId, startStory } from "../helpers/app.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const creatures = book.ofKind("creature") as CreatureEntry[];
const entry = (name: string): CreatureEntry => creatures.find((x) => x.name === name)!;
const sheets = new Map<string, Sheet>();
const beast = (name: string): Sheet => {
  if (!sheets.has(name)) sheets.set(name, sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet);
  return structuredClone(sheets.get(name)!);
};
const printed = (creature: string, act: string): string =>
  plain(book.entry(entry(creature).id)!.statBlock!.sections.find((s) => s.title === "Legendary Actions")!.entries.find((x) => plain(x.name) === act)!.text);
const legend = (creature: string, act: string) => legendsOf(beast(creature))!.all.find((l) => l.name === act)!;
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Fire Bolt", "Bless"])));
afterEach(() => f.done());

const walter = (name: string, more: Partial<Sheet> = {}): void => f.sheet("walter", { ...beast(name), ...more, vitals: { ...beast(name).vitals!, initiative: 0, ...more.vitals } } as never);
/** Only these of their Legendary Actions are left on the sheet. */
const only = (name: string, ...acts: string[]): void => walter(name, { acts: beast(name).acts!.filter((a) => !a.legend || legendUsesOf(a.name) || acts.includes(a.name)) });
/** In the open in full sun, Walter between the two of them and ten feet or more from both. */
const among = async (more: Record<string, unknown> = {}): Promise<void> => {
  await f.begin("open", "sun", more);
  f.put(f.walter, 8, 4, sheetOf(f.t.world, f.walter).size ?? "medium");
  f.put(f.sam, 4, 10);
  f.put(f.sarah, 12, 10);
};
const now = () => fightNow(f.t.world, f.storyId)!;
/** What came between the end of this turn and the next one's beginning. */
const after = (): { text: string; dice: ReturnType<SpellFight["last"]>["dice"] }[] => {
  const n = f.lines().length;
  f.next();
  while (fightNow(f.t.world, f.storyId)?.legend) f.play();
  return f.lines().slice(n);
};
const taken = (lines: ReturnType<typeof after>): string[] => lines.flatMap((l) => l.dice.legend?.name ?? []);

describe("a stat block's Legendary Actions", () => {
  it("are read from every creature that has them, each one", () => {
    const left: string[] = [];
    let many = 0;
    for (const c of creatures) {
      const section = book.entry(c.id)?.statBlock?.sections.find((s) => s.title === "Legendary Actions");
      const got = legendsOf(beast(c.name));
      expect(!!got, c.name).toBe(!!section);
      if (!section) continue;
      many += 1;
      const intro = plain(section.intro!);
      expect(intro).toMatch(/^Legendary Action Uses: 3(?: \(4 in Lair\))?\. Immediately after another creature's turn, the [\w ]+ can expend a use to take one of the following actions\. The [\w ]+ regains all expended uses at the start of each of its turns\.$/);
      expect(got!.uses, c.name).toEqual({ times: 3, ...(intro.includes("in Lair") ? { lair: 4 } : {}) });
      left.push(...section.entries.map((e) => plain(e.name)).filter((n) => !got!.all.some((l) => l.name === n)).map((n) => `${c.name}: ${n}`));
      for (const l of got!.all) expect(!!l.once, `${c.name}: ${l.name}`).toBe(printed(c.name, l.name).includes("can't take this action again until the start of its next turn."));
    }
    expect(many).toBe(30);
    expect(left).toEqual([]);
    expect(printed("Kraken", "Toxic Ink")).toContain("while it is underwater");
  });

  it("are read as the book has them", () => {
    expect(printed("Adult Red Dragon", "Pounce")).toBe("The dragon moves up to half its Speed, and it makes one Rend attack.");
    expect(legend("Adult Red Dragon", "Pounce")).toMatchObject({ part: 0.5, blows: ["Rend"] });
    expect(printed("Unicorn", "Charging Horn")).toBe("The unicorn moves up to half its Speed without provoking Opportunity Attacks, and it makes one Radiant Horn attack.");
    expect(legend("Unicorn", "Charging Horn")).toMatchObject({ part: 0.5, quiet: true, blows: ["Radiant Horn"] });
    expect(printed("Mummy Lord", "Necrotic Strike")).toBe("The mummy makes one Rotting Fist or Channel Negative Energy attack.");
    expect(legend("Mummy Lord", "Necrotic Strike").blows).toEqual(["Rotting Fist", "Channel Negative Energy"]);
    expect(printed("Adult Bronze Dragon", "Guiding Light")).toBe("The dragon uses Spellcasting to cast Guiding Bolt (level 2 version).");
    expect(legend("Adult Bronze Dragon", "Guiding Light").casts).toEqual({ spell: "Guiding Bolt", level: 2 });
    expect(printed("Adult Blue Dragon", "Cloaked Flight")).toContain("to cast Invisibility on itself, and it can fly up to half its Fly Speed.");
    expect(legend("Adult Blue Dragon", "Cloaked Flight")).toMatchObject({ once: true, part: 0.5, casts: { spell: "Invisibility", self: true } });
    expect(printed("Aboleth", "Psychic Drain")).toBe("If the aboleth has at least one creature Charmed or Grappled, it uses Consume Memories and regains 5 (1d10) Hit Points.");
    expect(legend("Aboleth", "Psychic Drain").uses).toEqual({ act: "Consume Memories", feeds: { count: 1, sides: 10 }, holds: true });
    expect(printed("Lich", "Deathly Teleport")).toBe("The lich teleports up to 60 feet to an unoccupied space it can see, and each creature within 10 feet of the space it left takes 11 (2d10) Necrotic damage.");
    expect(legend("Lich", "Deathly Teleport")).toMatchObject({ lands: { feet: 60, after: true }, act: { sure: true, damage: [{ count: 2, sides: 10, kind: "Necrotic" }], who: { area: { feet: 10 } } } });
    expect(printed("Unicorn", "Shimmering Shield")).toContain("gains 10 (3d6) Temporary Hit Points, and its AC increases by 2 until the end of the unicorn's next turn.");
    expect(legend("Unicorn", "Shimmering Shield").shields).toEqual({ feet: 60, gains: { count: 3, sides: 6 }, ac: 2 });
    expect(printed("Sphinx of Lore", "Arcane Prowl")).toBe("The sphinx can teleport up to 30 feet to an unoccupied space it can see, and it makes one Claw attack.");
    expect(legend("Sphinx of Lore", "Arcane Prowl")).toMatchObject({ lands: { feet: 30 }, blows: ["Claw"] });
    expect(printed("Solar", "Radiant Teleport")).toContain("each creature in a 10-foot Emanation originating from the solar at its destination space.");
    expect(legend("Solar", "Radiant Teleport")).toMatchObject({ lands: { feet: 60 }, act: { ability: "dex", dc: 25, half: true } });
    expect(legend("Solar", "Radiant Teleport").lands!.after).toBeUndefined();
    expect(printed("Tarrasque", "World-Shaking Movement")).toContain("Creatures in that area lose Concentration and, if Medium or smaller, have the Prone condition.");
    expect(legend("Tarrasque", "World-Shaking Movement")).toMatchObject({ part: 1, act: { sure: true, prone: { size: "medium" }, breaks: true } });
  });

  it("are no action of a turn of their own", () => {
    const names = (who: string): string[] => actsOf(beast(who)).map((a) => a.name);
    expect(names("Lich")).not.toContain("Disrupt Life");
    expect(names("Adult Red Dragon")).toContain("Fire Breath");
  });
});

describe("when they come", () => {
  it("right after each other creature's turn, one at a time, and never after its own", async () => {
    only("Adult Red Dragon", "Pounce");
    await among();
    const one = after();
    expect(one[0]!.text).toBe("Legendary Action. Walter Brask uses Pounce.");
    expect(taken(one)).toEqual(["Pounce"]);
    expect(one.filter((l) => l.dice.attack)).toHaveLength(1);
    // The turn is the next one's only when it is over.
    expect(one.at(-1)!.dice.fight).toMatchObject({ type: "turn", turn: f.sarah });
    expect(now()).toMatchObject({ turn: f.sarah, round: 1 });
    expect(taken(after())).toEqual(["Pounce"]);
    expect(now().turn).toBe(f.walter);
    expect(taken(after())).toEqual([]);
    expect(now()).toMatchObject({ turn: f.sam, round: 2 });
  });

  it("holds half its Speed and the one blow, and nothing of a turn", async () => {
    only("Adult Red Dragon", "Pounce");
    await among();
    f.next();
    expect(now()).toMatchObject({ turn: f.walter, legend: { name: "Pounce", after: f.sam, blow: "Rend", part: 0.5 } });
    expect(f.left(f.walter)).toMatchObject({ actions: 0, blow: "Rend", legend: { name: "Pounce", part: 0.5 } });
    expect(() => f.hit(f.walter, f.sam, "Rend", { spend: "action" })).toThrow();
    f.play();
    expect(now().turn).toBe(f.sarah);
  });

  it("three times between two turns of its own, and four in its lair", async () => {
    for (const lair of [false, true]) {
      if (lair) {
        f.done();
        f = spellFight(["Fire Bolt"]);
      }
      only("Adult Red Dragon", "Pounce");
      f.story = async () => (f.storyId = await startStory(f.t, ["Sarah", "Walter Brask", "Callum Reyes", "Dawn Reyes"]));
      await among(lair ? { lair: true } : {});
      for (const name of ["Callum Reyes", "Dawn Reyes"]) {
        const id = personId(f.t.world, name);
        setSheet(f.t.world, id, { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, vitals: vitals(60), attacks: [blow("Fists", 4)] } as never);
        fightDo(f.t.world, f.storyId, { do: "join", fighter: { personId: id, side: "with", surprised: false } }, quiet);
      }
      while (now().turn !== f.walter) after();
      let names: string[] = [];
      do names = [...names, ...taken(after())];
      while (now().turn !== f.walter);
      expect(now().fighters.length).toBe(5);
      expect(names).toEqual(Array(lair ? 4 : 3).fill("Pounce"));
      // "The dragon regains all expended uses at the start of each of its turns."
      after();
      expect(taken(after())).toEqual(["Pounce"]);
    }
  });

  it("one that cannot be taken again until their next turn is taken once", async () => {
    only("Adult Red Dragon", "Fiery Rays");
    await among();
    expect(taken(after())).toEqual(["Fiery Rays"]);
    expect(taken(after())).toEqual([]);
    expect(now().turn).toBe(f.walter);
    after();
    expect(taken(after())).toEqual(["Fiery Rays"]);
    expect(legendsTaken(f.lines().map((l) => l.dice), f.walter).names).toEqual(["Fiery Rays"]);
  });

  it("not while it is Incapacitated, nor where the enemies fight plainly", async () => {
    only("Adult Red Dragon", "Pounce");
    await among();
    giveCondition(f.t.world, { ...BOOK_CONDITIONS.find((c) => c.name === "Stunned")!, cause: "", target: "", how: "", strength: 1, seen: "open" }, { personId: f.walter, origin: "player", since: "" });
    expect(taken(after())).toEqual([]);
    f.done();
    f = spellFight([]);
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    only("Adult Red Dragon", "Pounce");
    await among();
    expect(taken(after())).toEqual([]);
  });

  it("not with nobody to do it to", async () => {
    only("Adult Red Dragon", "Pounce");
    await f.begin("open", "sun");
    f.put(f.walter, 1, 1, "huge");
    f.put(f.sam, 17, 15);
    f.put(f.sarah, 17, 13);
    f.d20s(1);
    const lines = after();
    // It comes nearer all the same, half its Speed.
    expect(taken(lines).length).toBeLessThanOrEqual(1);
    expect(lines.some((l) => l.dice.attack)).toBe(false);
  });
});

describe("what the turns keep by it", () => {
  it("what lasts until the end of a turn ends with a turn, and not with a Legendary Action", async () => {
    only("Adult Green Dragon", "Noxious Miasma");
    await among();
    f.d20s(2);
    const ac = () => f.held(f.sarah).concat(f.held(f.sam)).filter((g) => g.what === "ac").length;
    const lines = after();
    expect(taken(lines)).toEqual(["Noxious Miasma"]);
    expect(printed("Adult Green Dragon", "Noxious Miasma")).toContain("the target takes a -2 penalty to AC until the end of its next turn.");
    expect(ac()).toBeGreaterThan(0);
    const hit = f.held(f.sarah).some((g) => g.what === "ac") ? f.sarah : f.sam;
    f.until(hit);
    expect(f.held(hit).some((g) => g.what === "ac")).toBe(true);
    f.next();
    expect(f.held(hit).some((g) => g.what === "ac")).toBe(false);
  });

  it("is taken back with the turn that it followed", async () => {
    only("Adult Red Dragon", "Pounce");
    await among();
    const n = f.lines().length;
    f.next();
    expect(now().legend).toBeDefined();
    expect(linesToTakeBack(f.t.world, f.storyId)).toBeGreaterThan(0);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(now().legend).toBeUndefined();
    expect(now().turn).toBe(f.sam);
    expect(f.lines()).toHaveLength(n);
  });

  it("whoever leaves the fight in the middle of one hands the turn on to whoever was to have it", async () => {
    only("Adult Red Dragon", "Pounce");
    await among();
    f.next();
    fightDo(f.t.world, f.storyId, { do: "leave", personId: f.sam }, quiet);
    while (fightNow(f.t.world, f.storyId)?.legend) f.play();
    expect(now().turn).toBe(f.sarah);
  });
});

describe("what each does", () => {
  it("casts a spell it can cast then and at no other time", async () => {
    only("Lich", "Frightening Gaze");
    await among();
    // A Lich takes up one square, and Sam is to be well within the gaze's thirty feet of it.
    f.put(f.sam, 5, 8);
    f.d20s(2);
    const lines = after();
    expect(taken(lines)).toEqual(["Frightening Gaze"]);
    expect(lines.find((l) => l.dice.cast)!.dice.cast).toMatchObject({ spell: "Fear", how: "will" });
    f.until(f.walter);
    expect(() => f.cast("Fear", [], { area: { x: 4, y: 10 } }, f.walter)).toThrow(/Frightening Gaze is a Legendary Action of Walter Brask's, and comes right after another creature's turn\./);
  });

  it("a lich is gone from where it stood, and whoever was near is hurt", async () => {
    only("Lich", "Deathly Teleport");
    await f.begin("open", "sun");
    f.put(f.walter, 8, 8);
    f.put(f.sam, 9, 8);
    f.put(f.sarah, 15, 14);
    const hp = f.hp(f.sam);
    const lines = after();
    expect(taken(lines)).toEqual(["Deathly Teleport"]);
    expect(f.hp(f.sam)).toBe(hp - 4);
    expect(f.hp(f.sarah)).toBe(60);
    expect(lines.some((l) => /^Walter Brask stands \d+ feet from where they were\.$/.test(l.text))).toBe(true);
  });

  it("the ground shakes under a tarrasque: nobody near keeps their mind on a spell, or their feet", async () => {
    only("Tarrasque", "World-Shaking Movement");
    await f.begin("open", "sun");
    f.put(f.walter, 8, 4, "gargantuan");
    f.put(f.sam, 6, 10);
    f.put(f.sarah, 12, 10);
    f.cast("Bless", [f.sam, f.sarah]);
    expect(f.holding()).toBe("Bless");
    const lines = after();
    expect(taken(lines)).toEqual(["World-Shaking Movement"]);
    expect(f.holding()).toBe("");
    expect(lines.map((l) => l.text).join("\n")).toContain("Sam Calloway can no longer keep their mind on Bless.");
  });

  it("a unicorn's shield: Temporary Hit Points, and 2 more Armor Class until its next turn is over", async () => {
    only("Unicorn", "Shimmering Shield");
    await among();
    const lines = after();
    expect(taken(lines)).toEqual(["Shimmering Shield"]);
    expect(f.held(f.walter)).toEqual([expect.objectContaining({ what: "ac", amount: 2 })]);
    f.until(f.walter);
    expect(f.whats(f.walter)).toContain("ac");
    f.next();
    expect(f.whats(f.walter)).not.toContain("ac");
  });

  it("a sphinx puts years on somebody: Exhaustion that adds up, and that a Long Rest takes one of", async () => {
    only("Sphinx of Lore", "Weight of Years");
    await among();
    f.d20s(2);
    expect(printed("Sphinx of Lore", "Weight of Years")).toContain("The target gains 1 Exhaustion level.");
    expect(taken(after())).toEqual(["Weight of Years"]);
    const old = f.whats(f.sam).includes("aged") ? f.sam : f.sarah;
    const tired = () => countedConditions(f.t.world, f.storyId, old).map((c) => c.name).join(", ");
    expect(tired()).toBe(exhaustionName(1));
    const other = old === f.sam ? f.sarah : f.sam;
    changeHitPoints(f.t.world, f.storyId, { personId: other, action: "dead" }, quiet);
    f.until(f.walter);
    f.next();
    f.until(old);
    expect(taken(after())).toEqual(["Weight of Years"]);
    expect(tired()).toBe(exhaustionName(2));
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect(tired()).toBe(exhaustionName(2));
    takeRest(f.t.world, f.storyId, { people: [{ personId: old }], kind: "long" }, quiet);
    expect(tired()).toBe(exhaustionName(1));
  });

  it("a unicorn charges past somebody who gets no blow at it for that", async () => {
    only("Unicorn", "Charging Horn");
    f.sheet("sarah", { attacks: [blow("Spear", 6, "Piercing")], vitals: vitals(60, { ac: 30 }) });
    await f.begin("open", "sun");
    f.put(f.walter, 8, 8, "large");
    f.put(f.sarah, 10, 8);
    f.put(f.sam, 4, 12);
    const lines = after();
    expect(taken(lines)).toEqual(["Charging Horn"]);
    expect(lines.filter((l) => l.dice.attack).map((l) => l.dice.attack!.personId)).toEqual([f.walter]);
    expect(lines.some((l) => l.text.startsWith("Walter Brask walks"))).toBe(true);
  });

  it("an aboleth drains whoever it holds, and regains 1d10 Hit Points by it", async () => {
    only("Aboleth", "Psychic Drain");
    await f.begin("open", "sun");
    f.put(f.walter, 8, 8, "large");
    f.put(f.sam, 10, 8);
    f.put(f.sarah, 14, 14);
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 20, kind: "Force" }, quiet);
    // Nobody is held yet.
    expect(taken(after())).toEqual([]);
    f.until(f.walter);
    f.d20s(15);
    f.play();
    expect(f.held(f.sam).some((g) => g.what === "grappled" && g.by === f.walter)).toBe(true);
    f.until(f.sam);
    const [mine, theirs] = [f.hp(f.sam), f.hp(f.walter)];
    expect(taken(after())).toEqual(["Psychic Drain"]);
    expect(f.hp(f.sam)).toBeLessThan(mine);
    expect(f.hp(f.walter)).toBe(theirs + 2);
  });

  it("insects swarm over a caster, who keeps their mind on a spell the worse for it", async () => {
    only("Adult Black Dragon", "Cloud of Insects");
    await among();
    f.cast("Bless", [f.sam]);
    f.d20s(3, 20);
    const lines = after();
    expect(taken(lines)).toEqual(["Cloud of Insects"]);
    const hurt = f.whats(f.sam).includes("unsettled") ? f.sam : f.sarah;
    expect(hurt).toBe(f.sam);
    f.d20s(18, 3);
    changeHitPoints(f.t.world, f.storyId, { personId: f.sam, action: "damage", amount: 1, kind: "Force" }, quiet);
    const held = f.lines().findLast((l) => l.dice.held)!.dice.held!;
    expect(held).toMatchObject({ mode: "disadvantage", dice: [18, 3] });
  });

  it("a gold dragon sends somebody away until its own next turn", async () => {
    only("Adult Gold Dragon", "Banish");
    await among();
    f.d20s(2);
    expect(taken(after())).toEqual(["Banish"]);
    const gone = f.whats(f.sam).includes("gone") ? f.sam : f.sarah;
    expect(f.whats(gone)).toEqual(expect.arrayContaining(["gone"]));
    f.until(f.walter);
    expect(f.whats(gone)).not.toContain("gone");
  });
});
