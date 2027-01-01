// Aid (docs/rulebook.md R201): up to three creatures have a Hit Point maximum 5 higher, and 5 more Hit Points with it,
// for 8 hours, and 5 more of both for each spell slot level above 2. Every place the app works out how somebody stands
// counts the higher maximum while it lasts. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { eventLine, eventNumbers, freshStanding, standingOf, type BookEvent } from "../../src/shared/rulebook-full.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { GIVEN_IDS, givenWords, lastingAmount, lastingOf, type Given } from "../../src/shared/rulebook-lasting.ts";
import { didWords, givenShort } from "../../src/shared/rulebook-short.ts";
import { AID, AID_KEEPS, SPELL_LEAVES, aidAmount, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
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
    .replace(/\*/g, "");
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const section = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const prop = (id: string, label: string): string | undefined =>
  (book.entry(id)!.at.section.blocks as RuleBlock[]).flatMap((b) => ("items" in b ? (b.items as unknown as { label: string; value: string }[]) : [])).find((p) => p.label === label)?.value;

describe("what the book says", () => {
  it("Aid: up to three creatures, a maximum and Hit Points 5 higher for 8 hours, 5 more for each slot level above 2", () => {
    const text = spell("spell:aid");
    expect(text).toContain("Choose up to three creatures within range. Each target's Hit Point maximum and current Hit Points increase by 5 for the duration.");
    expect(text).toContain("Each target's Hit Points increase by 5 for each spell slot level above 2.");
    expect(prop("spell:aid", "Casting Time")).toBe("Action");
    expect(prop("spell:aid", "Range")).toBe("30 feet");
    expect(prop("spell:aid", "Duration")).toBe("8 hours");
    expect(book.entry("spell:aid")!.entry).toMatchObject({ level: 2, concentration: false });
  });

  it("the same spell twice is not added up, nobody has more than their maximum, and the dead have none", () => {
    const twice = section("spells/casting-spells/effects/combining-spell-effects");
    expect(twice).toContain("the effects of the same spell cast multiple times don't combine. Instead, the most potent effect\u2014such as the highest bonus\u2014from those castings applies while their durations overlap.");
    expect(section("rules-glossary/rules-definitions/hit-points")).toContain("You can't have more Hit Points than your Hit Point maximum");
    expect(section("rules-glossary/rules-definitions/dead")).toContain("A dead creature has no Hit Points and can't regain them unless it is first revived");
    expect(section("rules-glossary/rules-definitions/long-rest")).toContain("A Long Rest is a period of extended downtime\u2014at least 8 hours\u2014available to any creature.");
  });
});

describe("what the casting leaves", () => {
  const to = { personId: 2, who: "Sarah", speed: 30 };
  const made = (slot: number, by = 1): Given[] => givenFrom(SPELL_LEAVES[AID]!.leaves, to, by, AID, undefined, { over: slot - 2 } as never);
  const raise = (amount: number, by = 1, more: Partial<Given> = {}): Given => ({ what: "hp-max", personId: 2, who: "Sarah", by, source: AID, until: "fight", minutes: 480, amount, cast: true, ...more });
  /** A clock that reads a story time as a number of hours. */
  const clock =
    (now: number) =>
    (since: string, at?: string): number =>
      (at ? Number(at) : now) - Number(since);

  it("is 5, and 5 more for each spell slot level above 2, for three creatures whatever the slot", () => {
    expect([2, 3, 4, 9].map(aidAmount)).toEqual([5, 10, 15, 40]);
    expect(SPELL_LEAVES[AID]).toMatchObject({ on: "target", most: 3 });
    expect(SPELL_LEAVES[AID]!.more).toBeUndefined();
    expect(SPELL_LEAVES[AID]!.leaves).toEqual([{ what: "hp-max", until: "fight", minutes: 480, amount: 5, amountMore: 5 }]);
    expect(made(2)[0]).toMatchObject({ what: "hp-max", personId: 2, source: AID, minutes: 480, amount: 5 });
  });

  it("says so in words on the player's screen", () => {
    expect(GIVEN_IDS).toContain("hp-max");
    expect(givenWords(raise(10))).toBe("Sarah's Hit Point maximum is 10 higher for 8 hours.");
    expect(givenShort(raise(10))).toBe("Hit Point maximum +10");
    expect(spellKeeps(AID, "Ann", false)).toBe(AID_KEEPS);
  });

  it("of two castings the most potent counts, for as long as it lasts", () => {
    expect(lastingAmount([raise(5, 1), raise(10, 3)], 2, "hp-max")).toBe(10);
    expect(lastingAmount([raise(5, 1)], 1, "hp-max")).toBe(0);
    // The same caster's second casting: a higher one takes the first's place, a lower one stands beside it.
    expect(lastingOf([{ gives: [raise(5)] }, { gives: [raise(10)] }]).map((g) => g.amount)).toEqual([10]);
    const high = raise(10, 1, { since: "0" });
    const low = raise(5, 1, { since: "6" });
    const on = (now: number): number => lastingAmount(lastingOf([{ gives: [high] }, { gives: [low] }], clock(now)), 2, "hp-max");
    expect([on(7), on(9), on(15)]).toEqual([10, 5, 0]);
  });

  it("is over with 8 hours of rest, and not with a Short Rest", () => {
    expect(lastingOf([{ gives: [raise(5)] }, { rest: { kind: "short" } }])).toHaveLength(1);
    expect(lastingOf([{ gives: [raise(5)] }, { rest: { kind: "long" } }])).toEqual([]);
  });

  it("is counted in how somebody stands: they began without it, and keep no more than their maximum when it ends", () => {
    const aid: BookEvent = { type: "heal", personId: 2, who: "Sarah", amount: 5, max: 25, raised: 5 };
    const harm = (taken: number, max: number): BookEvent => ({ type: "damage", personId: 2, who: "Sarah", amount: taken, taken, kind: null, why: "", max, deathSaves: true, crit: false, knockOut: false, fate: "saves", because: [] }) as unknown as BookEvent;
    expect(standingOf([aid], 2, 25, 5).hp).toBe(25);
    expect(standingOf([aid, harm(3, 25)], 2, 25, 5).hp).toBe(22);
    // It has ended: 22 of 20 is 20, and what comes after comes off that.
    expect(standingOf([aid, harm(3, 25)], 2, 20).hp).toBe(20);
    expect(standingOf([aid, harm(3, 25), harm(4, 20)], 2, 20).hp).toBe(16);
    // Hurt below their own maximum, they lose nothing as it ends.
    expect(standingOf([aid, harm(9, 25)], 2, 20).hp).toBe(16);
  });

  it("is told in words with no number in them, and with the numbers on the player's screen", () => {
    const aid: BookEvent = { type: "heal", personId: 2, who: "Sarah", amount: 5, max: 25, raised: 5 };
    const up = { before: freshStanding(20), after: { ...freshStanding(25) }, max: 25 };
    const down = { before: { ...freshStanding(20), hp: 0, state: "dying" as const }, after: { ...freshStanding(25), hp: 5 }, max: 25 };
    expect(eventLine(aid, up)).toBe("Sarah is hardier for hours to come, and can take more harm before they fall. Sarah is now unhurt.");
    expect(eventLine(aid, down)).toMatch(/^Sarah comes round and is hardier for hours to come/);
    for (const stood of [up, down]) expect(eventLine(aid, stood)).not.toMatch(/\d|healed|Hit Point/);
    expect(eventNumbers(aid, up)).toContain("Hit Points and their maximum 5 higher");
    expect(didWords(aid)).toBe("Hit Points and their maximum 5 higher");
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
  const last = (storyId: number): { text: string; dice: DiceRoll } => {
    const m = state(storyId).messages.filter((x) => x.kind === "dice" && x.dice).at(-1)!;
    return { text: m.text, dice: m.dice! };
  };
  const cast = (storyId: number, by: number, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: AID, targets, ...more }, quiet);
  const change = (storyId: number, who: number, action: "damage" | "heal", amount: number): DiceRoll => changeHitPoints(t.world, storyId, { personId: who, action, amount }, quiet);
  /** What the page shows of somebody: their Hit Points and their maximum. */
  const stands = (storyId: number, who: number): [number, number] => {
    const s = state(storyId).rulebook!.standing!.find((x) => x.personId === who)!;
    return [s.standing.hp, s.max];
  };
  const raised = (storyId: number, who: number): (number | undefined)[] => lastingNow(t.world, storyId).filter((g) => g.what === "hp-max" && g.personId === who).map((g) => g.amount);
  const slots = (storyId: number, who: number, level: number): number => castingView(t.world, storyId).find((c) => c.personId === who)!.slots.find((s) => s.level === level)!.left;
  /** A new scene at this time of the story, with everyone in it. */
  const scene = (storyId: number, storyTime: string): void => {
    t.play.endScene(t.world, storyId, { scene: { place: "The yard behind the house", storyTime, weather: "" }, castIds: [sarah(), walter(), callum()] });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (deathSaves: boolean) => ({ hpMax: 20, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves, hitDice: { count: 3, die: 8 } });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [AID, "Cure Wounds"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /** Everyone has 20 Hit Points and casts. Walter Brask makes no Death Saving Throws: at 0 he is dead. */
  const ready = async (): Promise<number> => {
    for (const who of [sam(), sarah(), walter(), callum()]) setSheet(t.world, who, { scores: plain, proficiency: 3, vitals: vitals(who !== walter()), attacks: [fists], casting: casting() } as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };

  describe("as it is cast", () => {
    it("gives three creatures 5 more Hit Points and a maximum 5 higher, for a level 2 slot and no Concentration", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), [sam(), sarah(), walter()]);
      for (const who of [sam(), sarah(), walter()]) expect(stands(storyId, who)).toEqual([25, 25]);
      expect(stands(storyId, callum())).toEqual([20, 20]);
      expect(made.gives).toMatchObject([sam(), sarah(), walter()].map((personId) => ({ what: "hp-max", personId, by: sam(), amount: 5, minutes: 480 })));
      expect(slots(storyId, sam(), 2)).toBe(3);
      expect(castingView(t.world, storyId).find((c) => c.personId === sam())!.holding).toBe("");
      // The narrator is told it in words: no number in it, and nobody is healed.
      expect(last(storyId).text).toContain("Sarah is hardier for hours to come");
      expect(last(storyId).text).not.toMatch(/\d|healed/);
    });

    it("is for three creatures at most, with a higher slot too", async () => {
      const storyId = await ready();
      const all = [sam(), sarah(), walter(), callum()];
      expect(() => cast(storyId, sam(), all)).toThrow("Aid is for at most 3 creatures.");
      expect(() => cast(storyId, sam(), all, { slot: 4 })).toThrow("Aid is for at most 3 creatures.");
      expect(slots(storyId, sam(), 2)).toBe(4);
      expect(stands(storyId, sarah())).toEqual([20, 20]);
    });

    it("gives 5 more for each spell slot level above 2", async () => {
      const storyId = await ready();
      cast(storyId, sam(), [sarah()], { slot: 3 });
      expect(stands(storyId, sarah())).toEqual([30, 30]);
      cast(storyId, sam(), [walter()], { slot: 5 });
      expect(stands(storyId, walter())).toEqual([40, 40]);
    });

    it("cast on nobody, it is its caster's own", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam());
      expect(made.book).toMatchObject({ type: "heal", personId: sam(), raised: 5 });
      expect(stands(storyId, sam())).toEqual([25, 25]);
    });

    it("adds to the Hit Points somebody hurt has, and fills nothing else up", async () => {
      const storyId = await ready();
      change(storyId, sarah(), "damage", 12);
      cast(storyId, sam(), [sarah()]);
      expect(stands(storyId, sarah())).toEqual([13, 25]);
    });

    it("brings round somebody who is down, and is refused for the dead", async () => {
      const storyId = await ready();
      change(storyId, sarah(), "damage", 20);
      expect(state(storyId).rulebook!.standing!.find((x) => x.personId === sarah())!.standing.state).toBe("dying");
      cast(storyId, sam(), [sarah()]);
      expect(stands(storyId, sarah())).toEqual([5, 25]);
      expect(last(storyId).text).toContain("Sarah comes round and is hardier");
      change(storyId, walter(), "damage", 20);
      expect(() => cast(storyId, sam(), [sam(), walter()])).toThrow("Walter Brask is dead: Aid has no Hit Points to add to. Leave them out of it.");
      expect(stands(storyId, sam())).toEqual([20, 20]);
      expect(slots(storyId, sam(), 2)).toBe(3);
    });
  });

  describe("the same spell again", () => {
    it("adds nothing to who has as much from it, and says so without a number", async () => {
      const storyId = await ready();
      cast(storyId, sam(), [sarah()]);
      change(storyId, sarah(), "damage", 10);
      const again = cast(storyId, callum(), [sarah()]);
      expect(stands(storyId, sarah())).toEqual([15, 25]);
      expect(again.cast!.results[0]!.more).toContain("this casting gives them nothing more");
      expect(last(storyId).text).toContain("Sarah has as much from it already");
      expect(last(storyId).text).not.toMatch(/\d/);
    });

    it("with a higher slot gives what it has beyond the first, and with a lower one leaves the higher", async () => {
      const storyId = await ready();
      cast(storyId, sam(), [sarah()]);
      const high = cast(storyId, callum(), [sarah()], { slot: 4 });
      expect(high.cast!.results[0]!.more).toContain("gives the 10 it has beyond that");
      expect(stands(storyId, sarah())).toEqual([35, 35]);
      cast(storyId, callum(), [sarah()]);
      expect(stands(storyId, sarah())).toEqual([35, 35]);
      expect(raised(storyId, sarah())).toEqual(expect.arrayContaining([15, 5]));
    });
  });

  describe("while it lasts", () => {
    it("damage comes off the higher Hit Points, and healing fills up to the higher maximum", async () => {
      const storyId = await ready();
      cast(storyId, sam(), [sarah()]);
      change(storyId, sarah(), "damage", 23);
      expect(stands(storyId, sarah())).toEqual([2, 25]);
      change(storyId, sarah(), "heal", 100);
      expect(stands(storyId, sarah())).toEqual([25, 25]);
      expect(vitalsNow(t.world, storyId, sarah()).hpMax).toBe(25);
    });

    it("an attack finds the higher Hit Points, in a fight and after it", async () => {
      const storyId = await ready();
      cast(storyId, sam(), [sam(), walter()]);
      const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
      fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(walter(), "against")] }, quiet);
      bookDice.d20 = () => 15;
      const by = state(storyId).rulebook!.fight!.turn === walter() ? walter() : sam();
      const at = by === walter() ? sam() : walter();
      const blow = attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
      // 1d4 + 2, and the d4 is a 2.
      expect(blow.stood).toMatchObject({ before: { hp: 25 }, after: { hp: 21 }, max: 25 });
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(stands(storyId, at)).toEqual([21, 25]);
    });

    it("outlasts a Short Rest, whose Hit Point Dice fill up to the higher maximum", async () => {
      const storyId = await ready();
      cast(storyId, sam(), [sarah()]);
      change(storyId, sarah(), "damage", 3);
      bookDice.die = () => 8;
      takeRest(t.world, storyId, { kind: "short", people: [{ personId: sarah(), dice: 1 }] }, quiet);
      expect(stands(storyId, sarah())).toEqual([25, 25]);
    });

    it("is over with a Long Rest, which fills them to their own maximum", async () => {
      const storyId = await ready();
      cast(storyId, sam(), [sarah()]);
      change(storyId, sarah(), "damage", 9);
      takeRest(t.world, storyId, { kind: "long", people: [{ personId: sarah() }] }, quiet);
      expect(raised(storyId, sarah())).toEqual([]);
      expect(stands(storyId, sarah())).toEqual([20, 20]);
    });

    it("is over after 8 hours of the story, and nobody keeps more than their maximum", async () => {
      const storyId = await ready();
      expect(t.world.currentScene(storyId)!.storyTime).toBe("2026-03-03T19:40");
      cast(storyId, sam(), [sarah(), callum()]);
      change(storyId, callum(), "damage", 11);
      scene(storyId, "2026-03-04T03:00");
      expect([stands(storyId, sarah()), stands(storyId, callum())]).toEqual([[25, 25], [14, 25]]);
      scene(storyId, "2026-03-04T04:00");
      expect([stands(storyId, sarah()), stands(storyId, callum())]).toEqual([[20, 20], [14, 20]]);
      change(storyId, sarah(), "damage", 4);
      expect(stands(storyId, sarah())).toEqual([16, 20]);
      // Cast anew, it is 5 on top of what they have.
      cast(storyId, sam(), [sarah()]);
      expect(stands(storyId, sarah())).toEqual([21, 25]);
    });
  });

  it("told in the story, it is cast the same way", async () => {
    const storyId = await ready();
    t.play.send(t.world, storyId, { text: "Stand close. This is cast: Aid at Sarah, Walter Brask by Sam Calloway.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(stands(storyId, sarah())).toEqual([25, 25]);
    expect(slots(storyId, sam(), 2)).toBe(3);
  });

  it("is no healing: a Life Cleric's Blessed Healer does not answer it", async () => {
    const storyId = await ready();
    const scores = { ...plain, wis: 16 };
    const sheet = { scores, proficiency: 3, vitals: vitals(true), casting: casting(), character: { cls: "class:cleric", level: 6, species: null, background: null, choices: { method: "own", scores, subclass: true } } };
    setSheet(t.world, sam(), { ...sheet, remade: true } as never);
    change(storyId, sam(), "damage", 10);
    const aid = cast(storyId, sam(), [sarah()]);
    expect(aid.book).toBeUndefined();
    expect(aid.cast!.own).toBeUndefined();
    change(storyId, sarah(), "damage", 10);
    const healed = castSpell(t.world, storyId, { personId: sam(), spell: "Cure Wounds", targets: [sarah()], slot: 2 }, quiet);
    expect(healed.cast!.own?.join(" ")).toContain("Blessed Healer");
  });
});
