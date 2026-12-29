// Goodberry (docs/rulebook.md R145): ten berries their caster holds for the spell's 24 hours, and eating one, which
// restores 1 Hit Point and takes the Bonus Action of whoever eats it. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { BERRY_DOES, BERRY_HEALS, berriesCarried, berriesHeld, berriesOf, berryAbout, berryEaten, berryFrom, berryHolders, berryLeft, berryMay, berryShort } from "../../src/shared/rulebook-berries.ts";
import { HP_ACTIONS } from "../../src/shared/rulebook-full.ts";
import { GIVEN_IDS, givenWords, lastingOf, type Given, type LastingLine, type SceneMark } from "../../src/shared/rulebook-lasting.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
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
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spellWords = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const facts = (id: string) => (book.entry(id) ?? fail(`no entry ${id}`)).entry as unknown as { castingTime: string; range: string; duration: string; concentration: boolean };

const SAM = "Sam Calloway";
const GB = "Goodberry";

describe("what the book says", () => {
  const spell = spellWords("spell:goodberry");

  it("makes ten berries in the caster's hand, for the spell's 24 hours", () => {
    expect(spell).toContain("Ten berries appear in your hand and are infused with magic for the duration.");
    expect(facts("spell:goodberry")).toMatchObject({ castingTime: "Action", range: "Self", duration: "24 hours", concentration: false });
  });

  it("has a creature take a Bonus Action to eat one, which restores 1 Hit Point", () => {
    expect(spell).toContain("A creature can take a Bonus Action to eat one berry.");
    expect(spell).toContain("Eating a berry restores 1 Hit Point, and the berry provides enough nourishment to sustain a creature for one day.");
    expect(BERRY_HEALS).toBe(1);
  });

  it("has the berries nobody ate go when the spell ends", () => {
    expect(spell).toContain("Uneaten berries disappear when the spell ends.");
  });

  it("gives a turn one Bonus Action, and none to whoever is Incapacitated, as someone Unconscious is", () => {
    expect(words("rules-glossary/rules-definitions/bonus-action")).toContain("You can't take more than one Bonus Action on a turn");
    expect(words("rules-glossary/rules-definitions/incapacitated-condition")).toContain("You can't take any action, Bonus Action, or Reaction.");
    expect(words("rules-glossary/rules-definitions/unconscious-condition")).toContain("You have the Incapacitated and Prone conditions");
  });

  it("makes a Long Rest eight hours at the least, so a night's rest leaves them", () => {
    expect(words("rules-glossary/rules-definitions/long-rest")).toContain("A Long Rest is a period of extended downtime—at least 8 hours—available to any creature.");
  });
});

describe("the words", () => {
  const ten: Given = { what: "berries", personId: 1, who: "Ann", by: 1, source: GB, until: "fight", minutes: 1440, amount: 10, since: "2026-03-03T08:00", cast: true };

  it("is on the list of what spells leave, on the caster, ten of them for 24 hours", () => {
    expect(GIVEN_IDS).toContain("berries");
    expect(SPELL_LEAVES[GB]).toEqual({ on: "self", leaves: [{ what: "berries", until: "fight", minutes: 1440, amount: 10 }] });
  });

  it("says what they hold, long and short", () => {
    expect(givenWords(ten)).toBe("Ann holds 10 berries (eating one takes a Bonus Action and restores 1 Hit Point) for 24 hours.");
    expect(givenShort(ten)).toBe("holds 10 berries");
    expect(givenShort({ ...ten, amount: 1 })).toBe("holds 1 berry");
    expect(givenWords({ ...ten, amount: 1 })).toContain("Ann holds 1 berry (");
  });

  it("tells the caster on the form what the app keeps of it", () => {
    expect(spellKeeps(GB, "the caster", false)).toBe("The caster holds 10 berries (eating one takes a Bonus Action and restores 1 Hit Point) for 24 hours.");
  });

  it("is one more thing that can happen to Hit Points, with no number to give", () => {
    expect(HP_ACTIONS.find((a) => a.id === "berry")).toEqual({ id: "berry", name: "Eat a berry", amount: false });
  });

  it("says before it is pressed whose berry it is and what it takes", () => {
    expect(berryAbout("Ann", "Ann", 10, false)).toBe("Ann eats one of their 10 berries of Goodberry and regains 1 Hit Point.");
    expect(berryAbout("Bo", "Ann", 1, true)).toBe("Bo eats one of Ann's 1 berry of Goodberry and regains 1 Hit Point. It takes their Bonus Action.");
    expect(BERRY_DOES).toBe("A berry of Goodberry: their Bonus Action, and 1 Hit Point restored.");
    expect(berriesCarried(9)).toBe("9 berries a spell made");
    // The short line, after the eater's name, and what is left with whoever held them.
    expect(berryShort(1)).toBe("eats a berry and is healed by 1");
    expect(berryShort(0)).toBe("eats a berry, and it restores nothing");
    expect([berryLeft("Ann", 9), berryLeft("Ann", 1), berryLeft("Ann", 0)]).toEqual(["Ann has 9 berries left.", "Ann has 1 berry left.", "Ann has none left."]);
  });

  it("counts what somebody holds, the casting that ends first in front", () => {
    const later: Given = { ...ten, amount: 4, since: "2026-03-03T20:00" };
    const other: Given = { ...ten, personId: 2, who: "Bo", by: 2, amount: 3 };
    // Written down in the other order, the earlier casting still comes first.
    expect(berriesOf([later, ten, other], 1).map((g) => g.amount)).toEqual([10, 4]);
    expect(berriesHeld([later, ten, other], 1)).toBe(14);
    expect(berriesHeld([later, ten, other], 2)).toBe(3);
    expect(berriesHeld([later, ten, other], 3)).toBe(0);
    expect(berryHolders([later, ten, other])).toEqual([1, 2]);
    // Where the clock cannot tell, the one written down first.
    expect(berriesOf([{ ...later, since: "dusk" }, { ...ten, since: "dawn" }], 1).map((g) => g.amount)).toEqual([4, 10]);
    // One with none left is none.
    expect(berriesHeld([{ ...ten, amount: 0 }], 1)).toBe(0);
  });

  it("is their own berry first, and then that of whoever would hand them one", () => {
    const anns = ten;
    const bos: Given = { ...ten, personId: 2, who: "Bo", by: 2 };
    const anyone = (): boolean => true;
    expect(berryFrom([anns, bos], 2, anyone)).toBe(2);
    expect(berryFrom([anns, bos], 3, anyone)).toBe(1);
    expect(berryFrom([anns], 3, () => false)).toBeNull();
    // Their own needs nobody's hand.
    expect(berryFrom([anns], 1, () => false)).toBe(1);
    expect(berryFrom([], 1, anyone)).toBeNull();
  });

  it("is handed over by whoever is here, and in a fight only on the same side of it", () => {
    const fighters = [
      { personId: 1, side: "with" },
      { personId: 2, side: "with" },
      { personId: 3, side: "against" },
    ];
    expect(berryMay([1, 2, 3], undefined, 3)(1)).toBe(true);
    expect(berryMay([1, 2, 3], fighters, 2)(1)).toBe(true);
    expect(berryMay([1, 2, 3], fighters, 3)(1)).toBe(false);
    // Whoever stands by and is in no fight has no side.
    expect(berryMay([1, 2, 3, 4], fighters, 4)(1)).toBe(true);
    // Whoever is not here hands over nothing.
    expect(berryMay([2, 3], fighters, 2)(1)).toBe(false);
  });

  it("writes the same casting's count one lower when one is eaten", () => {
    expect(berryEaten(ten)).toEqual({ ...ten, amount: 9, passed: true });
    expect(berryEaten({ ...ten, amount: 1 })).toEqual({ ...ten, amount: 0, passed: true });
  });
});

describe("what a line keeps of them", () => {
  const ten: Given = { what: "berries", personId: 1, who: "Ann", by: 1, source: GB, until: "fight", minutes: 1440, amount: 10, since: "0", cast: true };
  const gives = (...g: Given[]): LastingLine => ({ gives: g });
  const rest: LastingLine = { rest: { kind: "long" } };
  /** A clock that reads a story time as a number of hours. */
  const clock =
    (now: number) =>
    (since: string, at?: string): number | null =>
      (at === undefined ? now : Number(at)) - Number(since);
  const held = (lines: (LastingLine | SceneMark | null)[], hours?: (since: string, at?: string) => number | null): number[] => lastingOf(lines, hours).map((g) => g.amount ?? 0);

  it("is kept outside a fight and through a new scene, for 24 hours of the story", () => {
    expect(held([gives(ten)])).toEqual([10]);
    expect(held([gives(ten)], clock(23))).toEqual([10]);
    expect(held([gives(ten)], clock(24))).toEqual([10]);
    // "Uneaten berries disappear when the spell ends."
    expect(held([gives(ten)], clock(25))).toEqual([]);
    expect(held([gives(ten), { newScene: "12" }], clock(12))).toEqual([10]);
    expect(held([gives(ten), { newScene: "30" }], clock(30))).toEqual([]);
    // With no clock to tell the hour they outlast the scene, as everything that lasts longer than an hour does.
    expect(held([gives(ten), "scene"])).toEqual([10]);
  });

  it("is one count: eaten from, the count written anew takes the place of the one before", () => {
    const nine = berryEaten(ten);
    expect(held([gives(ten), gives(nine)])).toEqual([9]);
    expect(held([gives(ten), gives(nine), gives(berryEaten(nine))])).toEqual([8]);
    // And it keeps the hour it was cast at: one eaten late does not make the rest last longer.
    expect(held([gives(ten), gives(nine)], clock(25))).toEqual([]);
  });

  it("ends with the last one eaten, in whatever scene that was", () => {
    const one: Given = { ...ten, amount: 1 };
    expect(held([gives(one), gives(berryEaten(one))])).toEqual([]);
    expect(held([gives(one), gives(berryEaten(one)), "scene"])).toEqual([]);
  });

  it("keeps the berries of another casting apart, each with its own 24 hours", () => {
    const later: Given = { ...ten, since: "10" };
    expect(held([gives(ten), gives(later)], clock(12))).toEqual([10, 10]);
    // One eaten of the first leaves the second whole.
    expect(held([gives(ten), gives(later), gives(berryEaten(ten))], clock(12))).toEqual([10, 9]);
    // The first casting's go at its 24 hours, the second's ten hours after.
    expect(held([gives(ten), gives(later), gives(berryEaten(ten))], clock(26))).toEqual([10]);
    expect(held([gives(ten), gives(later)], clock(35))).toEqual([]);
  });

  it("is worn down by rests where no clock tells the hour, and a berry eaten between them does not begin that anew", () => {
    // Three Long Rests are 24 hours.
    expect(held([gives(ten), rest, rest])).toEqual([10]);
    expect(held([gives(ten), rest, rest, rest])).toEqual([]);
    expect(held([gives(ten), rest, rest, gives(berryEaten(ten)), rest])).toEqual([]);
    expect(held([gives(ten), rest, gives(berryEaten(ten)), rest])).toEqual([9]);
  });

  it("leaves everything else that is given anew as it was", () => {
    // Mage Armor cast again by the same caster on the same one takes the place of the first, whatever the hour.
    const armor: Given = { what: "ac-base", personId: 2, who: "Bo", by: 1, source: "Mage Armor", until: "fight", minutes: 480, amount: 13, since: "0", cast: true };
    expect(lastingOf([gives(armor), gives({ ...armor, since: "3" })], clock(4))).toHaveLength(1);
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
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const last = (storyId: number): { text: string; dice: DiceRoll } => {
    const m = state(storyId).messages.filter((x) => x.kind === "dice" && x.dice).at(-1)!;
    return { text: m.text, dice: m.dice! };
  };
  const cast = (storyId: number, by: number): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: GB, targets: [] }, quiet);
  const hp = (storyId: number, input: Record<string, unknown>): DiceRoll => changeHitPoints(t.world, storyId, input, quiet);
  const eat = (storyId: number, who: number, from?: number): DiceRoll => hp(storyId, { personId: who, action: "berry", ...(from === undefined ? {} : { from }) });
  const refused = (does: () => unknown): string => {
    try {
      does();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const held = (storyId: number, who: number): number => berriesHeld(lastingNow(t.world, storyId), who);
  const hpOf = (storyId: number, who: number): number => state(storyId).rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const tell = (storyId: number, text: string) => tellInFight(t.app, t.world, storyId, { text }, quiet);
  /** A new scene at this time of the story, with everyone in it. */
  const scene = (storyId: number, storyTime: string): void => {
    t.play.endScene(t.world, storyId, { scene: { place: "The yard behind the house", storyTime, weather: "" }, castIds: [sarah(), walter()] });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (initiative: number) => ({ hpMax: 40, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [GB, "Cure Wounds", "Guidance"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** Sam and Sarah cast, Walter has his fists. In a fight Sam acts first, then Sarah, then Walter. The story begins at 19:40. */
  const ready = async (): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(9), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(5), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(1), attacks: [fists] } as never);
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    expect(t.world.currentScene(storyId)!.storyTime).toBe("2026-03-03T19:40");
    return storyId;
  };
  /** A fight that begins with it Sam's turn. `holder` cast Goodberry before it began. */
  const begun = async (holder?: () => number): Promise<number> => {
    const storyId = await ready();
    if (holder) cast(storyId, holder());
    fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against")] }, quiet);
    until(storyId, sam());
    return storyId;
  };

  describe("as it is cast", () => {
    it("leaves ten berries with the caster for 24 hours, with the story's time beside them", async () => {
      const storyId = await ready();
      const roll = cast(storyId, sam());
      expect(roll.gives).toEqual([{ what: "berries", personId: sam(), who: SAM, by: sam(), source: GB, until: "fight", minutes: 1440, amount: 10, since: "2026-03-03T19:40", cast: true }]);
      expect(held(storyId, sam())).toBe(10);
      expect(held(storyId, sarah())).toBe(0);
      // It is not held with Concentration.
      expect(state(storyId).rulebook?.casting?.find((c) => c.personId === sam())?.holding).toBe("");
      // The screen is told, in a fight or out of one.
      expect(state(storyId).rulebook?.lasting?.filter((g) => g.what === "berries").map((g) => g.amount)).toEqual([10]);
    });

    it("cast again in the same hour of the story, the ten join the ones still held", async () => {
      const storyId = await ready();
      cast(storyId, sam());
      eat(storyId, sam());
      const again = cast(storyId, sam());
      expect(again.gives?.[0]).toMatchObject({ what: "berries", amount: 19, since: "2026-03-03T19:40" });
      expect(lastingNow(t.world, storyId).filter((g) => g.what === "berries")).toHaveLength(1);
      expect(held(storyId, sam())).toBe(19);
    });

    it("cast again at another hour, each ten has its own 24 hours, and the older is eaten first", async () => {
      const storyId = await ready();
      cast(storyId, sam());
      scene(storyId, "2026-03-04T07:40");
      cast(storyId, sam());
      expect(berriesOf(lastingNow(t.world, storyId), sam()).map((g) => [g.amount, g.since])).toEqual([
        [10, "2026-03-03T19:40"],
        [10, "2026-03-04T07:40"],
      ]);
      eat(storyId, sam());
      expect(berriesOf(lastingNow(t.world, storyId), sam()).map((g) => [g.amount, g.since])).toEqual([
        [9, "2026-03-03T19:40"],
        [10, "2026-03-04T07:40"],
      ]);
      // A day after the first casting its berries are gone, and the second's ten are still there.
      scene(storyId, "2026-03-04T20:00");
      expect(berriesOf(lastingNow(t.world, storyId), sam()).map((g) => [g.amount, g.since])).toEqual([[10, "2026-03-04T07:40"]]);
      scene(storyId, "2026-03-05T08:00");
      expect(held(storyId, sam())).toBe(0);
    });
  });

  describe("eating one", () => {
    it("restores 1 Hit Point to whoever eats it, and leaves one fewer with whoever held them", async () => {
      const storyId = await ready();
      cast(storyId, sarah());
      hp(storyId, { personId: sam(), action: "damage", amount: 10 });
      expect(hpOf(storyId, sam())).toBe(30);
      const roll = eat(storyId, sam());
      expect(hpOf(storyId, sam())).toBe(31);
      expect(held(storyId, sarah())).toBe(9);
      expect(roll.book).toEqual({ type: "heal", personId: sam(), who: SAM, amount: 1, max: 40 });
      expect(roll.gives).toEqual([{ what: "berries", personId: sarah(), who: "Sarah", by: sarah(), source: GB, until: "fight", minutes: 1440, amount: 9, since: "2026-03-03T19:40", cast: true, passed: true }]);
      // Outside a fight there is no turn for it to take anything of.
      expect(roll.spends).toBeUndefined();
      expect(last(storyId).text).toBe("Sam Calloway eats one of Sarah's berries of Goodberry. Sam Calloway is healed. Sam Calloway is now hurt. Sarah has 9 berries left.");
    });

    it("is their own berry before anybody else's, unless one is named", async () => {
      const storyId = await ready();
      cast(storyId, sarah());
      cast(storyId, sam());
      eat(storyId, sam());
      expect([held(storyId, sam()), held(storyId, sarah())]).toEqual([9, 10]);
      eat(storyId, sam(), sarah());
      expect([held(storyId, sam()), held(storyId, sarah())]).toEqual([9, 9]);
      expect(last(storyId).text).toContain("Sam Calloway eats one of Sarah's berries of Goodberry.");
      eat(storyId, sarah());
      expect(last(storyId).text).toContain("Sarah eats one of the berries of Goodberry.");
    });

    it("restores nothing to whoever is unhurt, and is eaten all the same", async () => {
      const storyId = await ready();
      cast(storyId, sam());
      eat(storyId, sam());
      expect(hpOf(storyId, sam())).toBe(40);
      expect(held(storyId, sam())).toBe(9);
      expect(last(storyId).text).toBe("Sam Calloway eats one of the berries of Goodberry. Sam Calloway is unhurt already, and it restores nothing. Sam Calloway has 9 berries left.");
    });

    it("is refused where nobody holds one, and where the one named holds none", async () => {
      const storyId = await ready();
      expect(refused(() => eat(storyId, sam()))).toBe("There is no berry of Goodberry here for Sam Calloway to eat.");
      cast(storyId, sam());
      expect(refused(() => eat(storyId, sam(), sarah()))).toBe("Sarah holds no berry of Goodberry.");
      expect(refused(() => eat(storyId, sam(), 999_999))).toBe("Say whose berry it is.");
    });

    it("is not for whoever is down: the Bonus Action is theirs to take, and they can take none", async () => {
      const storyId = await ready();
      cast(storyId, sarah());
      // The player's own character goes down at 0 Hit Points, and is not dead.
      hp(storyId, { personId: sam(), action: "damage", amount: 40 });
      expect(state(storyId).rulebook!.standing!.find((s) => s.personId === sam())!.standing.state).not.toBe("up");
      expect(refused(() => eat(storyId, sam()))).toBe("Sam Calloway is down. Eating a berry takes a Bonus Action of their own, and they can take none.");
      expect(held(storyId, sarah())).toBe(10);
      hp(storyId, { personId: walter(), action: "dead" });
      expect(refused(() => eat(storyId, walter()))).toBe("Walter Brask is dead.");
      expect(held(storyId, sarah())).toBe(10);
    });

    it("has ten in a casting: the last one eaten ends it", async () => {
      const storyId = await ready();
      cast(storyId, sam());
      for (let n = 0; n < 10; n++) eat(storyId, sam());
      expect(last(storyId).text).toContain("Sam Calloway has none left.");
      expect(held(storyId, sam())).toBe(0);
      expect(lastingNow(t.world, storyId).filter((g) => g.what === "berries")).toEqual([]);
      expect(refused(() => eat(storyId, sam()))).toBe("There is no berry of Goodberry here for Sam Calloway to eat.");
    });
  });

  describe("for the spell's 24 hours", () => {
    it("is still there after a night's rest and in the scene after it", async () => {
      const storyId = await ready();
      cast(storyId, sam());
      eat(storyId, sam());
      takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
      expect(held(storyId, sam())).toBe(9);
      scene(storyId, "2026-03-04T06:00");
      expect(held(storyId, sam())).toBe(9);
      eat(storyId, sam());
      expect(held(storyId, sam())).toBe(8);
    });

    it("is gone a day after the casting, eaten or not", async () => {
      const storyId = await ready();
      cast(storyId, sam());
      eat(storyId, sam());
      scene(storyId, "2026-03-04T19:00");
      expect(held(storyId, sam())).toBe(9);
      scene(storyId, "2026-03-04T20:00");
      expect(held(storyId, sam())).toBe(0);
      expect(refused(() => eat(storyId, sam()))).toBe("There is no berry of Goodberry here for Sam Calloway to eat.");
    });

    it("stays eaten: the last berry of an earlier scene is not back in the next", async () => {
      const storyId = await ready();
      cast(storyId, sam());
      for (let n = 0; n < 10; n++) eat(storyId, sam());
      scene(storyId, "2026-03-03T21:00");
      expect(held(storyId, sam())).toBe(0);
    });
  });

  describe("in a fight", () => {
    it("takes the Bonus Action of whoever eats it, and a turn holds one", async () => {
      const storyId = await begun();
      cast(storyId, sam());
      expect(left(storyId, sam())).toMatchObject({ actions: 0, bonus: true });
      const roll = eat(storyId, sam());
      expect(roll.spends).toEqual({ personId: sam(), costs: ["bonus"] });
      expect(left(storyId, sam())).toMatchObject({ bonus: false });
      expect(refused(() => eat(storyId, sam()))).toBe("Sam Calloway: Their Bonus Action is used this turn.");
      expect(held(storyId, sam())).toBe(9);
    });

    it("is eaten in their own turn: nobody is fed one in somebody else's", async () => {
      const storyId = await begun();
      cast(storyId, sam());
      expect(refused(() => eat(storyId, sarah()))).toBe("Sarah: It is not their turn yet.");
      until(storyId, sarah());
      const roll = eat(storyId, sarah());
      expect(roll.spends).toEqual({ personId: sarah(), costs: ["bonus"] });
      expect(held(storyId, sam())).toBe(9);
    });

    it("is not handed to the other side", async () => {
      const storyId = await begun();
      cast(storyId, sam());
      until(storyId, walter());
      expect(refused(() => eat(storyId, walter()))).toBe("There is no berry of Goodberry here for Walter Brask to eat.");
      expect(refused(() => eat(storyId, walter(), sam()))).toBe("Sam Calloway is on the other side of this fight, and hands Walter Brask no berry.");
      expect(held(storyId, sam())).toBe(10);
    });

    it("cast before the fight, the berries are there in it", async () => {
      const storyId = await ready();
      cast(storyId, sarah());
      fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against")] }, quiet);
      until(storyId, sam());
      expect(eat(storyId, sam()).spends).toEqual({ personId: sam(), costs: ["bonus"] });
      expect(held(storyId, sarah())).toBe(9);
      // And after it.
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(held(storyId, sarah())).toBe(9);
    });
  });

  describe("told to the narrator in a fight", () => {
    it("the narrator is given the deed, and told who carries berries with what else they carry", async () => {
      expect(TELL_RULES).toContain('- {"do": "berry", "who": "who eats it", "from": "who carries them"}: one of the berries a spell made, only where someone is listed as carrying them.');
      expect(TELL_RULES).toContain('Whoever eats one does it themselves, in their own turn, so someone who is down cannot be fed one. It is counted by itself, so "uses" is "none" for it.');
      const storyId = await ready();
      cast(storyId, sarah());
      fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against")] }, quiet);
      until(storyId, sam());
      await tell(storyId, "I look around");
      expect(standinHeard.at(-1)!.all).toContain("10 berries a spell made");
    });

    it("reads a berry, however it was written, and counts it by itself", () => {
      const people = [
        { personId: 1, name: "Ann" },
        { personId: 2, name: "Bo" },
      ];
      const read = (does: unknown, more: Record<string, unknown> = {}) => readTell(JSON.stringify({ says: "She eats.", uses: "bonus", does: [does], ...more }), people as never);
      expect(read({ do: "berry", who: "Ann", from: "Bo" })).toMatchObject({ uses: "none", does: [{ do: "berry", who: 1, from: 2 }] });
      expect(read({ do: "berry", who: "Ann" })!.does).toEqual([{ do: "berry", who: 1 }]);
      // Written as a potion, it is a berry all the same.
      expect(read({ do: "potion", who: "Ann", from: "Bo", with: "Goodberry" })!.does).toEqual([{ do: "berry", who: 1, from: 2 }]);
      expect(read({ do: "potion", who: "Ann", with: "a berry" })!.does).toEqual([{ do: "berry", who: 1 }]);
      expect(read({ do: "potion", who: "Ann", with: "Potion of Healing" })!.does).toEqual([{ do: "potion", who: 1, from: 1, with: "Potion of Healing" }]);
      // Beside a run, what was written for the run is the run's.
      expect(read({ do: "berry", who: "Ann" }, { dash: true })!.uses).toBe("bonus");
      expect(read({ do: "berry", who: "Ann" }, { dash: true, uses: "action" })!.uses).toBe("action");
    });

    it("is eaten for their Bonus Action, with the action still theirs", async () => {
      const storyId = await begun(sarah);
      hp(storyId, { personId: sam(), action: "damage", amount: 10 });
      await tell(storyId, "I eat a berry");
      expect(last(storyId).dice.spends).toEqual({ personId: sam(), costs: ["bonus"] });
      expect(last(storyId).text).toContain("Sam Calloway eats one of Sarah's berries of Goodberry.");
      expect(hpOf(storyId, sam())).toBe(31);
      expect(held(storyId, sarah())).toBe(9);
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: false });
    });

    it("told for somebody whose turn it is not, nothing is eaten and it is said why", async () => {
      const storyId = await begun(sam);
      await tell(storyId, "Sarah eats a berry");
      expect(held(storyId, sam())).toBe(10);
      expect(state(storyId).messages.filter((m) => m.kind === "dice").map((m) => m.text).join("\n")).toContain("Sarah: It is not their turn yet.");
    });

    it("told with a run, the run takes the action and the berry the Bonus Action", async () => {
      const storyId = await begun(sarah);
      await tell(storyId, "I dash and eat a berry");
      expect(left(storyId, sam())).toMatchObject({ actions: 0, bonus: false, dashes: 1 });
      expect(held(storyId, sarah())).toBe(9);
    });
  });
});
