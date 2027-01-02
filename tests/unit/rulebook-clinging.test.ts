// Monsters that cling to whoever they hit, and the rug that closes around them (docs/rulebook.md R222): the Stirge, the
// Darkmantle, the Cloaker and the Animated Rug of Smothering. Each against its own stat block's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import { chokedLevels, clingsTo, tiedElsewhere } from "../../src/shared/rulebook-clings.ts";
import { riderDone } from "../../src/shared/rulebook-grapple.ts";
import { givenWords, lastingOf, type Given } from "../../src/shared/rulebook-lasting.ts";
import { BOOK_CONDITIONS, type CreatureSize, type Sheet } from "../../src/shared/rulebook-play.ts";
import { readRider, riderSplit, type RiderDoes } from "../../src/shared/rulebook-rider.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { boardNow, walkOf, walkTo } from "../../src/server/rulebook/board.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, linesNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES } from "../../src/server/rulebook/tellwords.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const beast = (name: string): Sheet => {
  const c = book.ofKind("creature").find((x) => x.name === name)!;
  return sheetFromStatBlock(c as CreatureEntry, book.entry(c.id)!.statBlock!).sheet as Sheet;
};
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "");
const rider = (creature: string, attack: string): string => beast(creature).attacks!.find((a) => a.name === attack)!.rider;
const does = (creature: string, attack: string): RiderDoes[] => readRider(rider(creature, attack)).flatMap((p) => (p.does ? [p.does] : []));
const words = (id: string): string =>
  plain(
    book
      .section(id)!
      .section.blocks.map((b: RuleBlock) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
      .join("\n"),
  );

const SAM = "Sam Calloway";
const WALTER = "Walter Brask";
const RUG = "Animated Rug of Smothering";

describe("what the book says", () => {
  it("of a creature that cannot breathe, and of the last level of Exhaustion", () => {
    const air = words("rules-glossary/rules-definitions/suffocation-hazard");
    expect(air).toContain("When a creature runs out of breath or is choking, it gains 1 Exhaustion level at the end of each of its turns. When a creature can breathe again, it removes all levels of Exhaustion it gained from suffocating.");
    expect(words("rules-glossary/rules-definitions/exhaustion-condition")).toContain("You die if your Exhaustion level is 6.");
  });

  const each: readonly [string, string, readonly string[], RiderDoes][] = [
    [
      "Stirge",
      "Proboscis",
      [
        "And the stirge attaches to the target. While attached, the stirge can't make Proboscis attacks, and the target takes 5 (2d4) Necrotic damage at the start of each of the stirge's turns.",
        "The stirge can detach itself by spending 5 feet of its movement.",
        "The target or a creature within 5 feet of it can detach the stirge as an action.",
      ],
      { does: "clings", ties: "self", dc: 0, saps: { count: 2, sides: 4, plus: 0, kind: "Necrotic" } },
    ],
    [
      "Darkmantle",
      "Crush",
      [
        "If the target is a Medium or smaller creature and the darkmantle had Advantage on the attack roll, it covers the target, which has the Blinded condition and is suffocating while the darkmantle is attached in this way.",
        "While attached to a target, the darkmantle can attack only the target but has Advantage on its attack rolls. Its Speed becomes 0, it can't benefit from any bonus to its Speed, and it moves with the target.",
        "A creature can take an action to try to detach the darkmantle from itself, doing so with a successful DC 13 Strength (Athletics) check. On its turn, the darkmantle can detach itself by using 5 feet of movement.",
      ],
      { does: "clings", ties: "only", dc: 13, covers: "medium", what: ["blinded"], chokes: true },
    ],
    [
      "Cloaker",
      "Attach",
      [
        "If the target is a Large or smaller creature, the cloaker attaches to it. While the cloaker is attached, the target has the Blinded condition, and the cloaker can't make Attach attacks against other targets.",
        "In addition, the cloaker halves the damage it takes (round down), and the target takes the same amount of damage. The cloaker can detach itself by spending 5 feet of movement.",
        "The target or a creature within 5 feet of it can take an action to try to detach the cloaker, doing so by succeeding on a DC 14 Strength (Athletics) check.",
      ],
      { does: "clings", ties: "others", dc: 14, size: "large", what: ["blinded"], shares: true },
    ],
    [
      RUG,
      "Smother",
      [
        "If the target is a Medium or smaller creature, the rug can give it the Grappled condition (escape DC 13) instead of dealing damage.",
        "Until the grapple ends, the target has the Blinded and Restrained conditions, is suffocating, and takes 10 (2d6 + 3) Bludgeoning damage at the start of each of its turns.",
        "The rug can smother only one creature at a time. While grappling the target, the rug can't take this action, the rug halves the damage it takes (round down), and the target takes the same amount of damage.",
      ],
      { does: "smothers", size: "medium", escape: 13, starts: { count: 2, sides: 6, plus: 3, kind: "Bludgeoning" } },
    ],
  ];
  it.each(each)("the %s's %s, and nothing of it is left to the player", (creature, attack, says, reads) => {
    for (const s of says) expect(plain(rider(creature, attack))).toContain(s);
    expect(does(creature, attack)).toContainEqual(reads);
    expect(riderSplit(rider(creature, attack), { fighting: true, map: true }).yours).toBe("");
    expect(riderSplit(rider(creature, attack), { fighting: true, map: false }).yours).toBe("");
  });

  it("and two that hold somebody in their jaws cannot reach them with their tail", () => {
    for (const [creature, says] of [
      ["Giant Crocodile", "While Grappled, the target has the Restrained condition and can't be targeted by the crocodile's Tail."],
      ["Tyrannosaurus Rex", "While Grappled, the target has the Restrained condition and can't be targeted by the tyrannosaurus's Tail."],
    ] as const) {
      expect(plain(rider(creature, "Bite"))).toContain(says);
      expect(riderDone(rider(creature, "Bite"))).toMatchObject({ does: { bars: "Tail", restrained: true }, left: "" });
    }
  });
});

describe("what lasts", () => {
  const start = { fight: { type: "start", turn: 1, fighters: [], round: 1 } } as never;
  const on = (...gives: (Partial<Given> & { what: Given["what"] })[]) => ({ gives: gives.map((g) => ({ personId: 2, who: SAM, by: 1, source: "Attach", until: "fight" as const, ...g })) });
  const attached = on({ what: "attached", ties: "others", shares: true, breaks: 14 }, { what: "blinded", upon: "attached" });
  const kinds = (lines: unknown[]): string[] => lastingOf(lines as never).map((g) => g.what);

  it("goes with them where they are shoved, and comes off when it is shoved itself, or one of the two is somewhere else in a blink", () => {
    expect(kinds([start, attached])).toEqual(["attached", "blinded"]);
    expect(kinds([start, attached, { attack: { personId: 3, targetId: 2 }, away: [{ personId: 2 }] }])).toEqual(["attached", "blinded"]);
    expect(kinds([start, attached, { attack: { personId: 3, targetId: 1 }, away: [{ personId: 1 }] }])).toEqual([]);
    for (const who of [1, 2]) expect(kinds([start, attached, { cast: { personId: who, spell: "Misty Step" } }])).toEqual([]);
    expect(kinds([start, attached, { cast: { personId: 3, spell: "Misty Step" } }])).toEqual(["attached", "blinded"]);
    expect(kinds([start, attached, { lifts: [{ personId: 2, what: "attached", by: 1, source: "Attach" }] }])).toEqual([]);
    expect(kinds([start, attached, { fight: { type: "leave", personId: 2 } }])).toEqual([]);
  });

  it("is said in words, without the player having to know the book's", () => {
    const [cling] = lastingOf([start, attached] as never);
    expect(givenWords(cling!)).toContain("omething clings to Sam Calloway and goes where they go");
    expect(givenWords(cling!)).toContain("with an action and a Strength (Athletics) check against 14 to get it off");
    expect(givenWords(cling!)).toContain("taking as much as whoever did it takes, which is half of any damage dealt to that one");
    const [stirge] = lastingOf([start, on({ what: "attached", source: "Proboscis", ties: "self", breaks: 0, saps: { count: 2, sides: 4, kind: "Necrotic" } })] as never);
    expect(givenWords(stirge!)).toContain("taking 2d4 Necrotic damage as each turn of whoever did it begins");
    expect(givenWords(stirge!)).toContain("until an action pulls it off, with no roll");
  });
});

// ---- in a fight -------------------------------------------------------------------------------------

describe("in a fight", () => {
  let t: TestApp;
  let storyId = 0;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 12;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  const sam = (): number => personId(t.world, SAM);
  const walter = (): number => personId(t.world, WALTER);
  const sarah = (): number => personId(t.world, "Sarah");
  const scores = { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (initiative: number, more: Record<string, unknown> = {}) => ({ hpMax: 60, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const club = { name: "Club", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
  /** The whole creature is Walter, against Sam with Sarah beside them, off any map. Walter comes first. */
  const begun = async (creature: string, more: { sam?: Record<string, unknown>; sarah?: Record<string, unknown>; walter?: Record<string, unknown>; ground?: string } = {}): Promise<void> => {
    const c = beast(creature);
    setSheet(t.world, walter(), { ...c, vitals: { ...c.vitals!, initiative: 9, hpMax: 90 }, ...more.walter } as never);
    setSheet(t.world, sam(), { scores, vitals: vitals(5), attacks: [club], ...more.sam } as never);
    setSheet(t.world, sarah(), { scores, vitals: vitals(1), attacks: [club], ...more.sarah } as never);
    storyId = await startStory(t, [WALTER, "Sarah"]);
    fightDo(t.world, storyId, { do: "start", ...(more.ground ? { ground: more.ground } : {}), fighters: [{ personId: walter(), side: "against", surprised: false }, { personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }] }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
  };
  const next = (): void => void fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (who: number): void => {
    do next();
    while (fightNow(t.world, storyId)!.turn !== who);
  };
  const strike = (attack: string, at = sam(), by = walter()): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack }, quiet);
  const pull = (who: number, at = sam()): DiceRoll => grab(t.world, storyId, { personId: who, targetId: at, does: "break", by: walter() }, quiet);
  const hurt = (who: number, amount: number): void => void changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount, kind: "Slashing" }, quiet);
  const hp = (who: number): number => standingNow(t.world, storyId, who).hp;
  const state = (who: number): string => standingNow(t.world, storyId, who).state;
  const lasts = (who: number): string[] => lastingNow(t.world, storyId).filter((g) => g.personId === who).map((g) => g.what).sort();
  const has = (who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name.toLowerCase()).sort();
  const said = (n = 1): string => t.world.listMessages(storyId).filter((m) => m.kind === "dice").at(-n)!.text;
  const last = (): DiceRoll => linesNow(t.world, storyId).at(-1)!;

  describe("the Stirge", () => {
    it("clings to whoever it hits, feeds as each of its own turns begins, and makes no Proboscis attack meanwhile", async () => {
      await begun("Stirge");
      strike("Proboscis");
      expect(said()).toContain("Walter Brask clings to Sam Calloway.");
      expect(lasts(sam())).toEqual(["attached"]);
      expect(has(sam())).toEqual([]);
      const now = hp(sam());
      until(sarah());
      expect(hp(sam())).toBe(now);
      next();
      expect(hp(sam())).toBe(now - 4);
      expect(last().book).toMatchObject({ type: "damage", kind: "Necrotic", taken: 4 });
      expect(JSON.stringify(last())).toContain("Proboscis: 2d4 as Walter Brask's turn begins, 2 + 2 = 4.");
      for (const who of [sam(), sarah()]) expect(() => strike("Proboscis", who)).toThrow("makes no Proboscis attack meanwhile");
      expect(() => strike("Unarmed Strike")).toThrow("It has to let go first.");
    });

    it("is pulled off with an action and no roll, by them or by a friend", async () => {
      await begun("Stirge");
      strike("Proboscis");
      until(sam());
      const by = pull(sam());
      expect(by.sides).toBe(0);
      expect(said()).toBe("Sam Calloway takes hold of Walter Brask to get it off. Walter Brask comes off Sam Calloway.");
      expect(lasts(sam())).toEqual([]);
      expect(() => strike("Club", walter(), sam())).toThrow();
      until(walter());
      strike("Proboscis");
      until(sarah());
      pull(sarah());
      expect(said()).toBe("Sarah takes hold of Walter Brask to get it off Sam Calloway. Walter Brask comes off Sam Calloway.");
      const now = hp(sam());
      until(walter());
      expect(hp(sam())).toBe(now);
    });

    it("lets go for 5 feet of its movement in its own turn, and then can sting again", async () => {
      await begun("Stirge");
      strike("Proboscis");
      const go = (): DiceRoll => grab(t.world, storyId, { personId: walter(), targetId: sam(), does: "release" }, quiet);
      until(sam());
      expect(go).toThrow("It lets go in a turn of its own.");
      until(walter());
      expect(go().spends).toMatchObject({ feet: 5 });
      expect(said()).toBe("Walter Brask lets go of Sam Calloway.");
      expect(lasts(sam())).toEqual([]);
      strike("Proboscis", sarah());
      expect(lasts(sarah())).toEqual(["attached"]);
    });

    it("falls off when it is down, and lets go of whoever is down", async () => {
      await begun("Stirge");
      strike("Proboscis");
      hurt(walter(), 90);
      expect(lasts(sam())).toEqual([]);
    });

    it("drinks from somebody until they are down, and then looks for another", async () => {
      await begun("Stirge", { sam: { vitals: vitals(5, { hpMax: 9 }) } });
      strike("Proboscis");
      expect(state(sam())).toBe("up");
      until(walter());
      expect(state(sam())).toBe("dying");
      expect(lasts(sam())).not.toContain("attached");
      expect(said()).toBe("Walter Brask lets go of Sam Calloway.");
      strike("Proboscis", sarah());
      expect(lasts(sarah())).toEqual(["attached"]);
    });

    it("clings to nobody it killed, and to nobody it missed", async () => {
      setSetting(t.world, { ownMayDie: true });
      await begun("Stirge", { sam: { vitals: vitals(5, { hpMax: 2 }) } });
      bookDice.d20 = () => 2;
      strike("Proboscis");
      expect(lasts(sam())).toEqual([]);
      until(walter());
      bookDice.d20 = () => 12;
      strike("Proboscis");
      expect(state(sam())).toBe("dead");
      expect(lasts(sam())).toEqual([]);
    });
  });

  describe("the Darkmantle", () => {
    it("clings to whoever it hits, and covers them only where it struck with Advantage", async () => {
      await begun("Darkmantle");
      strike("Crush");
      expect(lasts(sam())).toEqual(["attached"]);
      expect(said()).toContain("Walter Brask clings to Sam Calloway.");
      until(walter());
      // It has Advantage now, and covers them with the next.
      const by = strike("Crush");
      expect(by.attack).toMatchObject({ mode: "advantage" });
      expect(lasts(sam())).toEqual(["attached", "blinded", "choking"]);
      expect(said()).toContain("Walter Brask clings to Sam Calloway, who can neither see nor breathe under it.");
    });

    it("attacks nobody else, has no Speed, and lets go all the same", async () => {
      await begun("Darkmantle");
      strike("Crush");
      until(walter());
      expect(() => strike("Crush", sarah())).toThrow("Walter Brask clings to Sam Calloway, and can attack nobody else. It has to let go first.");
      expect(vitalsNow(t.world, storyId, walter()).speed).toBe(0);
      grab(t.world, storyId, { personId: walter(), targetId: sam(), does: "release" }, quiet);
      expect(lasts(sam())).toEqual([]);
      // On its feet it has 10 and on its wings 30 (docs/rulebook.md R236).
      expect(vitalsNow(t.world, storyId, walter())).toMatchObject({ speed: 30, afoot: 10 });
      strike("Crush", sarah());
      expect(lasts(sarah())).toEqual(["attached"]);
    });

    it("is got off by the one it clings to, against 13, and by nobody else", async () => {
      await begun("Darkmantle");
      strike("Crush");
      until(sam());
      bookDice.d20 = () => 10;
      const by = pull(sam());
      expect(by.use!.saves![0]).toMatchObject({ dc: 13, success: false });
      expect(said()).toContain("Walter Brask clings on.");
      expect(lasts(sam())).toEqual(["attached"]);
      until(sarah());
      expect(() => pull(sarah())).toThrow();
      until(sam());
      bookDice.d20 = () => 11;
      pull(sam());
      expect(said()).toContain("Walter Brask comes off Sam Calloway.");
      expect(lasts(sam())).toEqual([]);
    });
  });

  describe("no breath", () => {
    const covered = async (more: Record<string, unknown> = {}): Promise<void> => {
      await begun("Darkmantle", { sam: more, sarah: { vitals: vitals(1, { hpMax: 200 }) } });
      strike("Crush");
      until(walter());
      strike("Crush");
    };

    it("is a level of Exhaustion as each of their turns ends, and they are all gone with the first breath", async () => {
      await covered();
      expect(chokedLevels(lastingNow(t.world, storyId), sam())).toBe(0);
      until(sarah());
      expect(t.world.listMessages(storyId).map((m) => m.text)).toContain("Sam Calloway cannot breathe, and begins to weaken.");
      expect(has(sam())).toEqual(["blinded", "exhaustion"]);
      expect(vitalsNow(t.world, storyId, sam()).speed).toBe(25);
      until(sam());
      until(sarah());
      expect(has(sam())).toEqual(["blinded", "exhaustion 2"]);
      until(sam());
      bookDice.d20 = () => 20;
      pull(sam());
      expect([lasts(sam()), has(sam())]).toEqual([[], []]);
      expect(vitalsNow(t.world, storyId, sam()).speed).toBe(30);
    });

    it("kills them at the sixth", async () => {
      setSetting(t.world, { ownMayDie: true });
      await covered({ vitals: vitals(5, { hpMax: 500 }) });
      for (let i = 1; i <= 5; i++) {
        until(sarah());
        expect([i, state(sam()), chokedLevels(lastingNow(t.world, storyId), sam())]).toEqual([i, "up", i]);
        until(sam());
      }
      next();
      expect(t.world.listMessages(storyId).map((m) => m.text)).toContain("Sam Calloway has been without breath too long.");
      expect(state(sam())).toBe("dead");
      expect(lasts(sam())).not.toContain("attached");
    });

    it("counts on from what they were tired with before", async () => {
      setSetting(t.world, { ownMayDie: true });
      await covered({ vitals: vitals(5, { hpMax: 500 }) });
      const tired = { ...BOOK_CONDITIONS.find((c) => c.name === "Exhaustion")!, name: "Exhaustion 4", cause: "", target: "", how: "", strength: 2, seen: "open" };
      giveCondition(t.world, tired as never, { personId: sam(), origin: "player", since: "" });
      expect(vitalsNow(t.world, storyId, sam()).speed).toBe(10);
      until(sarah());
      expect([state(sam()), vitalsNow(t.world, storyId, sam()).speed]).toEqual(["up", 5]);
      until(sam());
      next();
      expect(state(sam())).toBe("dead");
    });

    it("leaves whoever the world spares lying there, goes no further with them, and is let go of", async () => {
      await covered({ vitals: vitals(5, { hpMax: 500 }) });
      for (let i = 1; i <= 5; i++) {
        until(sarah());
        until(sam());
      }
      next();
      expect(standingNow(t.world, storyId, sam())).toMatchObject({ hp: 0, state: "stable", spared: true });
      expect(chokedLevels(lastingNow(t.world, storyId), sam())).toBe(6);
      until(walter());
      expect(said()).toBe("Walter Brask lets go of Sam Calloway.");
      // The sword that fell out of their hand lies there still (docs/rulebook.md R280).
      expect([lasts(sam()), has(sam())]).toEqual([["dropped"], []]);
    });
  });

  describe("the Cloaker", () => {
    it("blinds them, goes halves with them in every blow, and can strike others with its tail alone", async () => {
      await begun("Cloaker");
      strike("Attach");
      expect(said()).toContain("Walter Brask clings to Sam Calloway, who cannot see meanwhile.");
      expect(has(sam())).toEqual(["blinded"]);
      const [it_, they] = [hp(walter()), hp(sam())];
      until(sarah());
      bookDice.d20 = () => 19;
      // 1d4 + 2 is 4: 2 each. An odd blow of 5 is 2 each, rounded down.
      strike("Club", walter(), sarah());
      expect([hp(walter()), hp(sam())]).toEqual([it_ - 2, they - 2]);
      hurt(walter(), 5);
      expect([hp(walter()), hp(sam())]).toEqual([it_ - 4, they - 4]);
      until(walter());
      expect(() => strike("Attach", sarah())).toThrow("Walter Brask clings to Sam Calloway, and makes no Attach attack at anybody else.");
    });

    it("is pulled off against 14, by a friend too, and its half of the blow that fells it is still paid", async () => {
      await begun("Cloaker", { sam: { vitals: vitals(5, { hpMax: 200 }) } });
      strike("Attach");
      until(sarah());
      const by = pull(sarah());
      expect(by.use!.saves![0]).toMatchObject({ dc: 14, success: true });
      expect([lasts(sam()), has(sam())]).toEqual([[], []]);
      until(walter());
      strike("Attach");
      hurt(walter(), 2 * (hp(walter()) - 3));
      expect(hp(walter())).toBe(3);
      const now = hp(sam());
      hurt(walter(), 8);
      expect(state(walter())).not.toBe("up");
      expect(hp(sam())).toBe(now - 4);
      expect(lasts(sam())).toEqual([]);
    });

    it("clings to nobody too large for it", async () => {
      await begun("Cloaker", { sam: { size: "huge" } });
      strike("Attach");
      expect(said()).toContain("Sam Calloway is too large for Walter Brask to cling to.");
      expect(lasts(sam())).toEqual([]);
    });
  });

  describe("the Rug", () => {
    it("closes around them in place of the blow: held, blind, without air, and hurt as each of their turns begins", async () => {
      await begun(RUG);
      const now = hp(sam());
      const by = strike("Smother");
      expect(by.attack).toMatchObject({ hit: true });
      expect(by.book).toBeUndefined();
      expect(hp(sam())).toBe(now);
      expect(said()).toContain("Walter Brask closes around Sam Calloway in place of the blow: Sam Calloway cannot move away, see or breathe.");
      expect(has(sam())).toEqual(["blinded", "grappled", "restrained"]);
      until(sam());
      expect(hp(sam())).toBe(now - 7);
      expect(JSON.stringify(last())).toContain("Smother: 2d6 + 3 as their turn begins");
      // What hurts the rug is halved with them.
      bookDice.d20 = () => 19;
      const rug = hp(walter());
      strike("Club", walter(), sam());
      expect([hp(walter()), hp(sam())]).toEqual([rug - 2, now - 9]);
      until(walter());
      expect(() => strike("Smother", sarah())).toThrow("is wrapped around Sam Calloway, and makes no Smother attack meanwhile.");
    });

    it("lets them out against 13, and everything goes with the grip", async () => {
      await begun(RUG);
      strike("Smother");
      until(sam());
      bookDice.d20 = () => 11;
      grab(t.world, storyId, { personId: sam(), targetId: walter(), does: "escape" }, quiet);
      expect([lasts(sam()), has(sam())]).toEqual([[], []]);
    });

    it("only bruises whoever is too large for it, or cannot be held", async () => {
      await begun(RUG, { sam: { size: "large" }, sarah: { vitals: vitals(1, { proof: ["grappled"] }) } });
      const now = [hp(sam()), hp(sarah())];
      strike("Smother");
      until(walter());
      strike("Smother", sarah());
      expect([hp(sam()), hp(sarah())]).toEqual([now[0]! - 7, now[1]! - 7]);
      expect([lasts(sam()), lasts(sarah())]).toEqual([[], []]);
    });
  });

  it("a crocodile that has them in its jaws strikes somebody else with its tail", async () => {
    await begun("Giant Crocodile", { sam: { vitals: vitals(5, { hpMax: 200 }) } });
    strike("Bite");
    expect(has(sam())).toContain("grappled");
    expect(() => strike("Tail")).toThrow("Walter Brask has hold of Sam Calloway, and cannot aim Tail at them meanwhile.");
    strike("Tail", sarah());
  });

  describe("on a map", () => {
    /** Puts people on squares of it, by a line as a shove writes one. */
    const put = (...at: [number, Square, CreatureSize?][]): void => {
      const stands = at.map(([id, s, size]) => ({ personId: id, size: size ?? ("medium" as const), ...s }));
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands } };
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
    };
    const at = (id: number): Square => {
      const s = standOf(boardNow(t.world, storyId)!, id)!;
      return { x: s.x, y: s.y };
    };
    const beside = (a: number, b: number): number => Math.max(Math.abs(at(a).x - at(b).x), Math.abs(at(a).y - at(b).y));
    const walk = (who: number, to: Square): void => walkTo(t.world, storyId, { personId: who, to }, quiet);
    const met = async (creature: string, more: Parameters<typeof begun>[1] = {}): Promise<void> => {
      await begun(creature, { ground: "open", ...more });
      put([walter(), { x: 5, y: 5 }, beast(creature).size], [sam(), { x: 6, y: 5 }], [sarah(), { x: 12, y: 12 }]);
    };

    it("goes where they go, strikes at nobody who takes it along, and walks nowhere by itself", async () => {
      await met("Stirge");
      strike("Proboscis");
      expect(walkOf(t.world, storyId, walter())).toMatchObject({ cannot: "Walter Brask clings to Sam Calloway and goes where they go. It has to let go first, which takes 5 feet of its movement." });
      until(sam());
      const now = hp(sam());
      walk(sam(), { x: 11, y: 5 });
      expect(at(sam())).toEqual({ x: 11, y: 5 });
      expect(beside(walter(), sam())).toBe(1);
      expect(hp(sam())).toBe(now);
      expect(lasts(sam())).toEqual(["attached"]);
    });

    it("is pulled off only by a friend who stands beside them", async () => {
      await met("Stirge");
      strike("Proboscis");
      until(sarah());
      expect(() => pull(sarah())).toThrow(/5 feet|reach|beside/i);
      put([sarah(), { x: 7, y: 5 }]);
      pull(sarah());
      expect(lasts(sam())).toEqual([]);
    });

    it("is torn off with a shove, and goes along with a shove of whoever it clings to", async () => {
      const ram = { name: "Warhammer", reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 1, sides: 8, plus: 2, kind: "Bludgeoning" }], rider: "", mastery: "Push" };
      await met("Stirge", { sarah: { attacks: [ram, club] } });
      strike("Proboscis");
      until(sarah());
      put([sarah(), { x: 6, y: 4 }]);
      bookDice.d20 = () => 2;
      grab(t.world, storyId, { personId: sarah(), targetId: sam(), does: "push" }, quiet);
      expect(at(sam())).toEqual({ x: 6, y: 6 });
      expect([beside(walter(), sam()), lasts(sam())]).toEqual([1, ["attached"]]);
      until(sarah());
      put([sarah(), { x: 4, y: 5 }], [walter(), { x: 5, y: 6 }, "tiny"]);
      grab(t.world, storyId, { personId: sarah(), targetId: walter(), does: "push" }, quiet);
      expect(lasts(sam())).toEqual([]);
    });

    it("the Darkmantle plays its own turns there and stays on them", async () => {
      await met("Darkmantle");
      strike("Crush");
      until(walter());
      // It puts out the light around them first, which it does once a day (docs/rulebook.md R249), and crushes them after.
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(lasts(sam())).toEqual(["attached", "within"]);
      until(walter());
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(lasts(sam()).filter((x) => x !== "within")).toEqual(["attached", "blinded", "choking"]);
      expect(beside(walter(), sam())).toBe(1);
    });
  });

  it("is pulled off in words too, and the narrator is told who clings to whom", async () => {
    expect(TELL_RULES).toContain("or pulls off what clings to them, or to a friend right beside them");
    await begun("Stirge");
    strike("Proboscis");
    until(sam());
    await tellInFight(t.app, t.world, storyId, { text: "I break free of Walter Brask." }, quiet);
    const all = standinHeard.at(-1)!.all;
    expect(all).toMatch(/Sam Calloway \(the player's character\): [^\n]*\n(?:[^\n]+\n)*?Clinging to them: Walter Brask\./);
    expect(all).toContain("Clings to: Sam Calloway.");
  });

  it("the app's own turn of a Stirge that clings goes by without trouble, and it stays where it is", async () => {
    await begun("Stirge");
    strike("Proboscis");
    until(walter());
    fightDo(t.world, storyId, { do: "play" }, quiet);
    expect(clingsTo(lastingNow(t.world, storyId), walter())?.personId).toBe(sam());
    expect(tiedElsewhere(lastingNow(t.world, storyId), walter(), sarah())).toBe(true);
  });
});
