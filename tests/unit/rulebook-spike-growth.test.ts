// Spike Growth (docs/rulebook.md R119): ground that is Difficult Terrain and deals damage for every 5 feet somebody
// travels in it. No saving throw: the way out and the way in are what hurts. Every rule is held against the rule
// book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { areaOf, fellIn, fellOut, goesInWords, leavesWords, standsWalks, staysOff, tooFar, travelled, walkCosts, walkInFeet, walkShort, walkTimes, walkWorst, walksKeeps, walksWhy } from "../../src/shared/rulebook-area.ts";
import { givenWords, type Given } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { isObscured } from "../../src/shared/rulebook-sight.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);

const SG = "Spike Growth";
const SF = "Shield of Faith";
const WALKS = { count: 2, sides: 4, kind: "Piercing", per: 5 };

describe("what the book says", () => {
  it("Spike Growth: hard ground that hurts for every 5 feet travelled, with no saving throw", () => {
    const text = spell("spell:spike-growth");
    expect(text).toContain("The ground in a 20-foot-radius Sphere centered on a point within range sprouts hard spikes and thorns. The area becomes Difficult Terrain for the duration. When a creature moves into or within the area, it takes 2d4 Piercing damage for every 5 feet it travels.");
    expect(text).not.toContain("saving throw");
    // A higher spell slot adds nothing to it.
    expect(text).not.toContain("Using a Higher-Level Spell Slot");
    const props = (book.entry("spell:spike-growth")!.at.section.blocks as RuleBlock[]).flatMap((b) => ("items" in b ? (b.items as unknown as { label: string; value: string }[]) : []));
    expect(props.find((p) => p.label === "Duration")?.value).toBe("Concentration, up to 10 minutes");
  });

  it("Difficult Terrain doubles the way, damage tries a spell that is held, and a blow follows whoever leaves somebody's reach", () => {
    expect(words("rules-glossary/rules-definitions/difficult-terrain")).toContain("If a space is Difficult Terrain, every foot of movement in that space costs 1 extra foot.");
    expect(words("rules-glossary/rules-definitions/concentration")).toContain("If you take damage, you must succeed on a Constitution saving throw to maintain Concentration. The DC equals 10 or half the damage taken (round down), whichever number is higher, up to a maximum DC of 30.");
    expect(words("rules-glossary/rules-definitions/opportunity-attacks")).toContain("You can make an Opportunity Attack when a creature that you can see leaves your reach");
  });

  it("it is 20 feet from its middle to its edge, and every foot costs 2: 40 feet of movement out, 20 feet travelled, the damage four times", () => {
    const within = SPELL_LEAVES[SG]!.leaves[0]!;
    expect(within).toMatchObject({ what: "within", out: 40, walks: WALKS });
    expect(within.flat).toBeUndefined();
    expect(travelled(40)).toBe(20);
    expect(walkTimes(WALKS, 40)).toBe(4);
    expect(walkWorst(WALKS, 40)).toBe(32);
    // A blow that reaches 5 feet is struck from 15 feet inside it, and one that reaches 10 feet from 10 feet inside.
    expect(walkInFeet(40, 5)).toBe(30);
    expect(walkTimes(WALKS, 30)).toBe(3);
    expect(walkWorst(WALKS, 30)).toBe(24);
    expect(walkInFeet(40, 10)).toBe(20);
    expect(walkTimes(WALKS, 20)).toBe(2);
    // Where a foot costs a foot, the feet travelled are the feet of movement.
    expect(travelled(20, true)).toBe(20);
    expect(walkTimes(WALKS, 20, true)).toBe(4);
    // Fewer than 5 feet travelled are no 5 feet.
    expect(walkTimes(WALKS, 8)).toBe(0);
  });
});

describe("in words and numbers", () => {
  const to = { personId: 2, who: "Bo", speed: 30 };
  const given = (above = 0): Given[] => givenFrom(SPELL_LEAVES[SG]!.leaves, to, 1, SG, undefined, { dc: 14, held: true, above });

  it("what it leaves on whoever it was cast around: where they stand, the way out, and what the way costs", () => {
    expect(SPELL_LEAVES[SG]).toEqual({ on: "target", area: true, leaves: [{ what: "within", until: "fight", out: 40, walks: WALKS }] });
    const [within] = given();
    expect(within).toMatchObject({ what: "within", personId: 2, by: 1, source: SG, until: "fight", out: 40, cast: true, spell: SG, walks: WALKS });
    expect(within!.enters).toBeUndefined();
    expect(within!.flat).toBeUndefined();
    expect(givenWords(within!)).toBe("Bo stands in the spikes while Spike Growth is held: 40 feet of movement to get out, and 2d4 Piercing damage for every 5 feet they travel there.");
  });

  it("a higher spell slot changes nothing", () => {
    expect(given(3)).toEqual(given());
  });

  it("the form says it before the spell is cast", () => {
    expect(spellKeeps(SG, "Ann", true)).toBe(
      "Whoever it is cast around stands in the spikes while Spike Growth is held, where every foot of movement costs 1 extra, and takes 2d4 Piercing damage for every 5 feet they travel there. Getting out takes 40 feet of movement, and 2d4 Piercing damage 4 times on the way. Whoever goes in after them with a blow by hand takes it on the way in. Each 5 feet are damage of their own, and whoever is brought down goes no farther.",
    );
    expect(spellKeeps(SG, "Ann", true)).toBe(walksKeeps(SG, 40, true, WALKS));
  });

  it("its lines", () => {
    expect(areaOf(SG)).toBe("the spikes");
    // The book hides nobody in it.
    expect(isObscured(SG)).toBe(false);
    expect(standsWalks(["Bo", "Cy"], SG, WALKS)).toBe("Bo and Cy stand in the spikes, where every foot of movement costs 1 extra: 2d4 Piercing damage for every 5 feet they travel there.");
    expect(standsWalks([], SG, WALKS)).toBe("Nobody stands in the spikes.");
    expect(walksWhy(SG, [3, 1], WALKS, 2, 4)).toBe("Spike Growth: 2d4 Piercing damage for 5 feet travelled in the spikes (2 of 4), 3 + 1 = 4.");
    expect(walkShort(WALKS, 40)).toBe("4 \u00d7 2d4");
    expect(walkCosts(WALKS, 40)).toBe("2d4 Piercing damage 4 times on the way");
    expect(walkCosts(WALKS, 10)).toBe("2d4 Piercing damage once on the way");
    expect(leavesWords("Bo", SG, 40, true)).toBe("Bo gets out of the spikes with the Dash action: 40 feet of movement, since every foot there costs 1 extra.");
    expect(tooFar("Bo", SG, 40, 30, true)).toBe("Getting out of the spikes takes 40 feet of movement (every foot there costs 1 extra), and Bo has 30 left this turn. The Dash action gives more.");
    expect(goesInWords("Bo", "Cy", SG, 30)).toBe("Bo goes into the spikes after Cy: 30 feet of movement, since every foot there costs 1 extra.");
    expect(fellOut("Bo", SG)).toBe("Bo goes down in the spikes before they get out.");
    expect(fellIn("Bo", SG)).toBe("Bo goes down in the spikes, and strikes nobody.");
    expect(staysOff("Bo", SG, "out")).toBe("Bo stays in the spikes: the way out could bring them down.");
    expect(staysOff("Bo", SG, "in")).toBe("Bo does not go into the spikes: the way in could bring them down.");
  });
});

describe("in a story", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const callum = (): number => personId(t.world, "Callum Reyes");
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const last = (storyId: number): { text: string; dice: DiceRoll } => dice(storyId).at(-1)!;
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number, attack = "Fists", more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, ...more }, quiet);
  const leave = (storyId: number, who: number, more: Record<string, unknown> = {}): DiceRoll => grab(t.world, storyId, { personId: who, targetId: who, does: "leave", ...more }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const near = (storyId: number, who: number): number[] => [...(stanceNow(t.world, storyId).near.get(who) ?? [])];
  const held = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);
  const whats = (storyId: number, who: number): string[] => held(storyId, who).map((g) => g.what);
  const holding = (storyId: number, who: number): string => castingView(t.world, storyId).find((c) => c.personId === who)?.holding ?? "";
  /** The lines of damage the spikes dealt somebody. */
  const spiked = (lines: readonly { text: string; dice: DiceRoll }[], who: number): DiceRoll[] => lines.flatMap((l) => (l.dice.book?.type === "damage" && l.dice.book.personId === who && l.dice.book.from === SG ? [l.dice] : []));
  const hp = (storyId: number, who: number): number => state(storyId).rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;
  /** What each line begins with. */
  const starts = (lines: readonly { text: string }[]): string[] => lines.map((l) => l.text.split(/[.:]/)[0]!);

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const whip = { name: "Whip", reach: "melee" as const, span: "reach 10 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Slashing" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = (names: string[] = [SG, SF]) => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: names.map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit, for 1d4 + 2 = 4. Every other
   * die is a 2: 2d4 of the spikes are 4 each time. Nobody adds anything to a Constitution saving throw: a 10 keeps a
   * spell after 4 damage (DC 10), a 9 loses it.
   */
  const ready = async (sheets: { sam?: Record<string, unknown>; sarah?: Record<string, unknown>; walter?: Record<string, unknown>; callum?: Record<string, unknown> } = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, sling], casting: casting(), ...sheets.sam } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, whip, sling], ...sheets.sarah } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.walter } as never);
    setSheet(t.world, callum(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.callum } as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** A fight with Sam and Sarah against Walter and Callum, on Sam's turn. They act in that order. */
  const begun = async (sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
    const storyId = await ready(sheets);
    fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against"), side(callum(), "against")] }, quiet);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's spikes, grown around whoever is named, and it is still Sam's turn. */
  const grown = async (who: () => number[], sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
    const storyId = await begun(sheets);
    cast(storyId, sam(), SG, who());
    return storyId;
  };

  describe("the casting", () => {
    it("nobody makes a saving throw and nobody is hurt: whoever is named stands in the spikes while the spell is held", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SG, [walter(), callum()]);
      expect(made.cast!.results.map((r) => r.save)).toEqual([undefined, undefined]);
      expect(made.cast!.results.map((r) => r.book)).toEqual([undefined, undefined]);
      expect(made.gives).toEqual([
        { what: "within", personId: walter(), who: "Walter Brask", by: sam(), source: SG, until: "fight", out: 40, walks: WALKS, cast: true, spell: SG },
        { what: "within", personId: callum(), who: "Callum Reyes", by: sam(), source: SG, until: "fight", out: 40, walks: WALKS, cast: true, spell: SG },
      ]);
      expect(made.cast!.own).toContain("Walter Brask and Callum Reyes stand in the spikes, where every foot of movement costs 1 extra: 2d4 Piercing damage for every 5 feet they travel there.");
      expect(holding(storyId, sam())).toBe(SG);
      expect(whats(storyId, sam())).toEqual([]);
    });

    it("standing still costs nothing: turns begin and end there with no saving throw and no damage", async () => {
      const storyId = await grown(() => [sarah()]);
      const before = dice(storyId).length;
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      next(storyId);
      until(storyId, sam());
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.dice.check)).toBe(false);
      expect(spiked(lines, sarah())).toEqual([]);
      expect(hp(storyId, sarah())).toBe(200);
      expect(whats(storyId, sarah())).toEqual(["within"]);
    });

    it("cast around nobody, nobody stands in it", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SG, []);
      expect(made.cast!.own).toContain("Nobody stands in the spikes.");
      expect(made.gives ?? []).toEqual([]);
    });

    it("it is held for up to 10 minutes: ten rounds on they stand in it still", async () => {
      const storyId = await grown(() => [sarah()]);
      for (let round = 0; round < 11; round++) {
        next(storyId);
        until(storyId, sam());
      }
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(holding(storyId, sam())).toBe(SG);
    });

    it("its caster's Concentration ending takes the spikes away", async () => {
      const storyId = await grown(() => [walter(), callum()]);
      until(storyId, walter());
      until(storyId, sam());
      cast(storyId, sam(), SF, [sam()]);
      expect(holding(storyId, sam())).toBe(SF);
      expect(whats(storyId, walter())).toEqual([]);
      expect(whats(storyId, callum())).toEqual([]);
    });

    it("outside a fight nothing is kept of it", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), SG, [walter()]);
      expect(made.gives ?? []).toEqual([]);
      expect(whats(storyId, walter())).toEqual([]);
    });
  });

  describe("getting out", () => {
    it("takes 40 feet of movement, so the Dash action, and 20 feet travelled: the damage four times, each 5 feet a line of its own", async () => {
      const storyId = await grown(() => [sarah()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(() => leave(storyId, sarah())).toThrow("Getting out of the spikes takes 40 feet of movement (every foot there costs 1 extra), and Sarah has 30 left this turn. The Dash action gives more.");
      expect(hp(storyId, sarah())).toBe(200);
      const before = dice(storyId).length;
      const out = leave(storyId, sarah(), { dash: true });
      const lines = dice(storyId).slice(before);
      expect(starts(lines)).toEqual(["Sarah makes for the edge of the spikes", "Sarah takes Piercing damage", "Sarah takes Piercing damage", "Sarah takes Piercing damage", "Sarah takes Piercing damage", "Sarah gets out of the spikes with the Dash action"]);
      const hurts = spiked(lines, sarah());
      expect(hurts).toHaveLength(4);
      for (const [i, h] of hurts.entries()) {
        expect(h.book).toMatchObject({ type: "damage", personId: sarah(), amount: 4, taken: 4, from: SG });
        expect((h.book as { because: string[] }).because).toEqual([`Spike Growth: 2d4 Piercing damage for 5 feet travelled in the spikes (${i + 1} of 4), 2 + 2 = 4.`]);
      }
      expect(hp(storyId, sarah())).toBe(184);
      expect(last(storyId).text).toContain("Sarah gets out of the spikes with the Dash action: 40 feet of movement, since every foot there costs 1 extra.");
      expect(out.lifts).toMatchObject([{ personId: sarah(), by: sam(), source: SG }]);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah())).toMatchObject({ actions: 0 });
    });

    it("whoever the way brings down goes no farther: they lie in the spikes still", async () => {
      const storyId = await grown(() => [sarah()], { sarah: { vitals: vitals(10) } });
      next(storyId);
      const before = dice(storyId).length;
      const out = leave(storyId, sarah(), { dash: true });
      const lines = dice(storyId).slice(before);
      // 4 and 4 leave her 2; the third 5 feet take those, and there is no fourth.
      expect(spiked(lines, sarah())).toHaveLength(3);
      expect(last(storyId).text).toContain("Sarah goes down in the spikes before they get out.");
      expect(out.lifts).toBeUndefined();
      expect(hp(storyId, sarah())).toBe(0);
      expect(whats(storyId, sarah())).toEqual(["within"]);
    });

    it("each 5 feet are damage of their own: a spell they hold is tried at each, and kept", async () => {
      const storyId = await grown(() => [sarah()], { sarah: { casting: casting([SF]) } });
      next(storyId);
      cast(storyId, sarah(), SF, [sarah()]);
      const before = dice(storyId).length;
      leave(storyId, sarah(), { dash: true });
      const hurts = spiked(dice(storyId).slice(before), sarah());
      expect(hurts).toHaveLength(4);
      for (const h of hurts) expect(h.held).toMatchObject({ personId: sarah(), spell: SF, dc: 10, kept: true });
      expect(holding(storyId, sarah())).toBe(SF);
    });

    it("lost at the first of them, it is tried no more", async () => {
      const storyId = await grown(() => [sarah()], { sarah: { casting: casting([SF]) } });
      next(storyId);
      cast(storyId, sarah(), SF, [sarah()]);
      bookDice.d20 = () => 9;
      const before = dice(storyId).length;
      leave(storyId, sarah(), { dash: true });
      const hurts = spiked(dice(storyId).slice(before), sarah());
      expect(hurts).toHaveLength(4);
      expect(hurts[0]!.held).toMatchObject({ personId: sarah(), spell: SF, dc: 10, kept: false });
      expect(hurts.slice(1).map((h) => h.held)).toEqual([undefined, undefined, undefined]);
      expect(holding(storyId, sarah())).toBe("");
    });

    it("Resistance to Piercing damage halves each of them, and Immunity leaves nothing of them", async () => {
      const storyId = await grown(() => [sarah()], { sarah: { vitals: vitals(200, { resist: ["Piercing"] }) } });
      next(storyId);
      const before = dice(storyId).length;
      leave(storyId, sarah(), { dash: true });
      const hurts = spiked(dice(storyId).slice(before), sarah());
      expect(hurts.map((h) => (h.book as { taken: number }).taken)).toEqual([2, 2, 2, 2]);
      expect(hp(storyId, sarah())).toBe(192);
      expect(whats(storyId, sarah())).toEqual([]);

      const other = await grown(() => [sarah()], { sarah: { vitals: vitals(200, { immune: ["Piercing"] }) } });
      next(other);
      leave(other, sarah(), { dash: true });
      expect(hp(other, sarah())).toBe(200);
      expect(whats(other, sarah())).toEqual([]);
    });
  });

  describe("going into it", () => {
    it("a blow by hand that reaches 5 feet walks 30 feet in, 15 feet travelled: the damage three times, and then the blow", async () => {
      const storyId = await grown(() => [walter()]);
      next(storyId);
      const before = dice(storyId).length;
      const made = hit(storyId, sarah(), walter());
      const lines = dice(storyId).slice(before);
      expect(lines[0]!.text).toContain("Sarah goes into the spikes after Walter Brask: 30 feet of movement, since every foot there costs 1 extra.");
      const hurts = spiked(lines, sarah());
      expect(hurts).toHaveLength(3);
      expect(hurts.map((h) => (h.book as { because: string[] }).because[0])).toEqual([1, 2, 3].map((n) => `Spike Growth: 2d4 Piercing damage for 5 feet travelled in the spikes (${n} of 3), 2 + 2 = 4.`));
      expect(made.attack).toMatchObject({ hit: true });
      expect(lines.at(-1)!.dice.attack).toBeDefined();
      expect(lines).toHaveLength(5);
      expect(hp(storyId, sarah())).toBe(188);
      // She stands in it now, 30 feet of movement from its edge, beside him.
      expect(held(storyId, sarah())).toMatchObject([{ what: "within", by: sam(), source: SG, out: 30, walks: WALKS, spell: SG }]);
      expect(near(storyId, sarah())).toContain(walter());
      // The way in was her whole move.
      expect(left(storyId, sarah())).toMatchObject({ feet: 30 });
    });

    it("a longer reach walks less: 10 feet of reach, 20 feet of movement, the damage twice", async () => {
      const storyId = await grown(() => [walter()]);
      next(storyId);
      const before = dice(storyId).length;
      hit(storyId, sarah(), walter(), "Whip");
      const lines = dice(storyId).slice(before);
      expect(lines[0]!.text).toContain("Sarah goes into the spikes after Walter Brask: 20 feet of movement, since every foot there costs 1 extra.");
      expect(spiked(lines, sarah())).toHaveLength(2);
      expect(held(storyId, sarah())).toMatchObject([{ what: "within", out: 20 }]);
    });

    it("a shot walks nowhere, and takes nothing", async () => {
      const storyId = await grown(() => [walter()]);
      next(storyId);
      const before = dice(storyId).length;
      hit(storyId, sarah(), walter(), "Sling", { how: "ranged" });
      const lines = dice(storyId).slice(before);
      expect(lines).toHaveLength(1);
      expect(spiked(lines, sarah())).toEqual([]);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("whoever the way in brings down lies in the spikes, and strikes nobody", async () => {
      const storyId = await grown(() => [walter()], { sarah: { vitals: vitals(8) } });
      next(storyId);
      const before = dice(storyId).length;
      const made = hit(storyId, sarah(), walter());
      const lines = dice(storyId).slice(before);
      // 4 and 4 are all she has: the second 5 feet bring her down, and there is no third.
      expect(spiked(lines, sarah())).toHaveLength(2);
      expect(made.attack).toBeUndefined();
      expect(made.tell?.says).toBe("Sarah goes down in the spikes, and strikes nobody.");
      expect(lines.some((l) => l.dice.attack)).toBe(false);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(hp(storyId, walter())).toBe(200);
    });

    it("whoever went in gets out by the way they came: a blow at their back first, then 30 feet of movement and the damage three times", async () => {
      const storyId = await grown(() => [walter()]);
      next(storyId);
      hit(storyId, sarah(), walter());
      // A round on. Walter Brask, played by hand here, has done nothing: his Reaction is his.
      until(storyId, sam());
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      const before = dice(storyId).length;
      const out = leave(storyId, sarah());
      const lines = dice(storyId).slice(before);
      expect(starts(lines)).toEqual(["Sarah makes for the edge of the spikes", "An Opportunity Attack, as Sarah leaves their reach", "Sarah takes Piercing damage", "Sarah takes Piercing damage", "Sarah takes Piercing damage", "Sarah gets out of the spikes"]);
      expect(spiked(lines, sarah())).toHaveLength(3);
      expect(out.lifts).toMatchObject([{ personId: sarah(), by: sam(), source: SG }]);
      expect(whats(storyId, sarah())).toEqual([]);
      // 3 times 4 on the way in, a blow of 4, and 3 times 4 on the way out.
      expect(hp(storyId, sarah())).toBe(172);
    });
  });

  describe("the app's own fighter", () => {
    it("stays where the way out could bring them down: 32 Hit Points are no more than four times 2d4 at their most", async () => {
      const storyId = await grown(() => [callum()], { callum: { vitals: vitals(32) } });
      until(storyId, callum());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.text.includes("Callum Reyes stays in the spikes: the way out could bring them down."))).toBe(true);
      expect(spiked(lines, callum())).toEqual([]);
      expect(whats(storyId, callum())).toEqual(["within"]);
      expect(hp(storyId, callum())).toBe(32);
    });

    it("with more than that, and nothing that reaches from where they stand, gets out with the Dash action and takes the damage", async () => {
      const storyId = await grown(() => [callum()], { callum: { vitals: vitals(33) } });
      until(storyId, callum());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.text.includes("Callum Reyes gets out of the spikes with the Dash action: 40 feet of movement, since every foot there costs 1 extra."))).toBe(true);
      expect(spiked(lines, callum())).toHaveLength(4);
      expect(lines.some((l) => l.dice.attack)).toBe(false);
      expect(whats(storyId, callum())).toEqual([]);
      expect(hp(storyId, callum())).toBe(17);
    });

    it("with a shot, stays and shoots", async () => {
      const storyId = await grown(() => [callum()], { callum: { attacks: [fists, sling] } });
      until(storyId, callum());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.dice.attack?.name === "Sling")).toBe(true);
      expect(spiked(lines, callum())).toEqual([]);
      expect(whats(storyId, callum())).toEqual(["within"]);
    });

    it("does not go in after somebody when the way in could bring them down: 24 Hit Points are no more than three times 2d4 at their most", async () => {
      const storyId = await grown(() => [sam(), sarah()], { walter: { vitals: vitals(24) } });
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.text.includes("Walter Brask does not go into the spikes: the way in could bring them down."))).toBe(true);
      expect(lines.some((l) => l.dice.attack)).toBe(false);
      expect(whats(storyId, walter())).toEqual([]);
      expect(hp(storyId, walter())).toBe(24);
    });

    it("with a shot, shoots from outside it", async () => {
      const storyId = await grown(() => [sam(), sarah()], { walter: { vitals: vitals(24), attacks: [fists, sling] } });
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.dice.attack?.name === "Sling")).toBe(true);
      expect(whats(storyId, walter())).toEqual([]);
      expect(hp(storyId, walter())).toBe(24);
    });

    it("strikes somebody outside it before anybody in it", async () => {
      const storyId = await grown(() => [sam()], { walter: { vitals: vitals(24) } });
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.filter((l) => l.dice.attack).map((l) => l.dice.attack!.targetId)).toEqual([sarah()]);
      expect(whats(storyId, walter())).toEqual([]);
    });

    it("with more than the way in could take, goes in after them: the damage three times, and then the blow", async () => {
      const storyId = await grown(() => [sam(), sarah()], { walter: { vitals: vitals(25) } });
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.text.includes("Walter Brask goes into the spikes after"))).toBe(true);
      expect(spiked(lines, walter())).toHaveLength(3);
      expect(lines.some((l) => l.dice.attack)).toBe(true);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(hp(storyId, walter())).toBe(13);
    });
  });

  describe("the player's side is not held back", () => {
    it("their way out is theirs to take, whatever it could do", async () => {
      const storyId = await grown(() => [sarah()], { sarah: { vitals: vitals(20) } });
      next(storyId);
      leave(storyId, sarah(), { dash: true });
      expect(whats(storyId, sarah())).toEqual([]);
      expect(hp(storyId, sarah())).toBe(4);
    });
  });
});
