// The Hide action for everyone in a fight (docs/rulebook.md R143): their action and a Dexterity (Stealth) check
// against 15, behind enough cover or where no enemy sees into, and over with an attack roll or a spell said aloud.
// Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { HIDE, HIDE_DC, HIDE_ID, hideAlready, hideCame, hideDoes, hideNowhere, hideTries } from "../../src/shared/rulebook-hide.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import { stanceOf, type StanceLine } from "../../src/shared/rulebook-tell.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { cannotHide, hideSpot, hideView } from "../../src/server/rulebook/hide.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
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
const components = (id: string) => (book.entry(id) ?? fail(`no entry ${id}`)).entry as unknown as { components: { verbal: boolean; somatic: boolean; material: boolean } };

const SAM = "Sam Calloway";
const FC = "Fog Cloud";
const DARK = "Darkness";

describe("what the book says", () => {
  const hide = words("rules-glossary/rules-definitions/hide-action");

  it("has anyone hide with a DC 15 Dexterity (Stealth) check, behind enough cover or Heavily Obscured, and out of every enemy's sight", () => {
    expect(hide).toContain(
      "With the Hide action, you try to hide yourself. To do so, you must succeed on a DC 15 Dexterity (Stealth) check while you're Heavily Obscured or behind Three-Quarters Cover or Total Cover, and you must be out of any enemy's line of sight; if you can see a creature, you can discern whether it can see you.",
    );
    expect(HIDE_DC).toBe(15);
  });

  it("makes whoever is hidden Invisible, which is Advantage on their attack rolls and Disadvantage on those against them", () => {
    expect(hide).toContain("On a successful check, you have the Invisible condition while hidden.");
    expect(words("rules-glossary/rules-definitions/invisible-condition")).toContain("Attack rolls against you have Disadvantage, and your attack rolls have Advantage.");
  });

  it("ends it with an attack roll or a spell that has a Verbal component, and not with any other spell", () => {
    expect(hide).toContain("You stop being hidden immediately after any of the following occurs: you make a sound louder than a whisper, an enemy finds you, you make an attack roll, or you cast a spell with a Verbal component.");
    // One cantrip of each sort, as the book has them.
    expect(components("spell:minor-illusion").components).toMatchObject({ verbal: false, somatic: true, material: true });
    expect(components("spell:light").components).toMatchObject({ verbal: true, somatic: false, material: true });
    expect(components("spell:fire-bolt").components).toMatchObject({ verbal: true });
    expect(spellWords("spell:fire-bolt")).toContain("Make a ranged spell attack against the target.");
  });

  it("lets the action Haste gives be the Hide action, and gives a Rogue the same for a Bonus Action", () => {
    expect(spellWords("spell:haste")).toContain("That action can be used to take only the Attack (one attack only), Dash, Disengage, Hide, or Utilize action.");
    expect(words("classes/rogue/rogue-class-features/level-2-cunning-action")).toContain("On your turn, you can take one of the following actions as a Bonus Action: Dash, Disengage, or Hide.");
  });
});

describe("the words", () => {
  it("says what was tried, how it came out, and why it cannot be done", () => {
    expect(HIDE).toBe("Hide");
    expect(HIDE_ID).toBe("hide");
    expect(hideDoes("action")).toBe("Their action: a Dexterity (Stealth) check against 15. Hidden, their next attack has Advantage and attacks against them have Disadvantage");
    expect(hideTries(SAM)).toBe("Sam Calloway tries to slip out of sight.");
    expect(hideCame(SAM, true)).toBe("Sam Calloway is out of sight, and nobody against them knows quite where.");
    expect(hideCame(SAM, false)).toBe("Sam Calloway is still seen.");
    expect(hideNowhere(SAM)).toBe("Sam Calloway has nowhere to hide: it takes three-quarters cover from every enemy, or fog or darkness that none of them sees into. Tell the narrator where they go first.");
    expect(hideAlready(SAM)).toBe("Sam Calloway is hidden already.");
  });

  it("teaches the narrator the deed, and never to count its action a second time", () => {
    expect(TELL_RULES).toContain(
      '- {"do": "hide", "who": ""}: someone tries to get out of sight where they are. Only behind something that covers nearly all of them, which you give under "where" with "cover" three-quarters in the same answer, or in fog or darkness. The app rolls it, and it takes their action.',
    );
    expect(TELL_RULES).toContain('An attack, a spell, a grab, a shove, breaking free, "put out", "stanch", "ready", "hide", "search" or "help" under "does" is counted by itself, so "uses" is "none" for it.');
    // Hiding is no longer one of the things the narrator prices by itself.
    expect(TELL_RULES).not.toMatch(/"uses": "action" for [^\n]*hiding/);
    const people = [
      { personId: 1, name: SAM },
      { personId: 2, name: "Walter Brask" },
    ];
    const read = (uses: string, does: unknown[]) => readTell(JSON.stringify({ says: "They duck down.", uses, feet: 0, dash: false, near: [], slips: false, does, where: [], next: [], guard: [], roll: null }), people);
    expect(read("none", [{ do: "hide", who: SAM }])).toMatchObject({ uses: "none", does: [{ do: "hide", who: 1 }] });
    // An action or a Bonus Action written beside it is the one the deed takes itself.
    expect(read("action", [{ do: "hide", who: SAM }])!.uses).toBe("none");
    expect(read("bonus", [{ do: "hide", who: SAM }])!.uses).toBe("none");
    expect(read("action", [{ do: "help", who: SAM, target: "Walter Brask" }])!.uses).toBe("none");
    // An attack beside something that takes the action is still two things.
    expect(read("action", [{ do: "attack", who: SAM, target: "Walter Brask", with: "Fists" }])!.uses).toBe("action");
    expect(readTell(JSON.stringify({ says: "x", uses: "none", does: [{ do: "hide", who: "Nobody" }] }), people)).toBeNull();
  });
});

describe("read back from a fight's lines", () => {
  const hid = (who: number, success = true): StanceLine => ({ use: { personId: who, what: HIDE, action: HIDE_ID, saves: [{ success }] } }) as StanceLine;
  const hiddenAfter = (lines: StanceLine[]): number[] => [...stanceOf(lines).hidden.keys()];

  it("is hidden after a check that succeeded, and not after one that failed", () => {
    expect(hiddenAfter([hid(1)])).toEqual([1]);
    expect(hiddenAfter([hid(1, false)])).toEqual([]);
  });

  it("is over with an attack roll, a weapon's or a spell's, hit or miss", () => {
    expect(hiddenAfter([hid(1), { attack: { personId: 1, targetId: 2, how: "melee", hit: false } } as StanceLine])).toEqual([]);
    expect(hiddenAfter([hid(1), { cast: { personId: 1, spell: "Fire Bolt", results: [{ targetId: 2, attack: {} }] } } as StanceLine])).toEqual([]);
    // Without a word, an attack roll gives them away all the same.
    expect(hiddenAfter([hid(1), { cast: { personId: 1, spell: "Ice Knife", silent: true, results: [{ targetId: 2, attack: {} }] } } as StanceLine])).toEqual([]);
  });

  it("is over with a spell that is said aloud, and not with one that is not", () => {
    expect(hiddenAfter([hid(1), { cast: { personId: 1, spell: "Guidance", results: [{ targetId: 1 }] } } as StanceLine])).toEqual([]);
    expect(hiddenAfter([hid(1), { cast: { personId: 1, spell: "Minor Illusion", silent: true, results: [] } } as StanceLine])).toEqual([1]);
    // Somebody else's attack or spell gives nobody away.
    expect(hiddenAfter([hid(1), { attack: { personId: 2, targetId: 3, how: "melee", hit: true } } as StanceLine])).toEqual([1]);
  });
});

describe("in a story", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 15;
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
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number, attack = "Fists"): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack }, quiet);
  const hide = (storyId: number, who: number): DiceRoll => grab(t.world, storyId, { personId: who, targetId: who, does: "hide" }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const hidden = (storyId: number): number[] => [...stanceNow(t.world, storyId).hidden.keys()];
  const view = (storyId: number) => state(storyId).rulebook?.hide;
  /** The narrator put somebody behind something: the line a telling writes. */
  const behind = (storyId: number, who: number, name: string, cover: "none" | "half" | "three-quarters"): void => {
    const tell = { who: name, you: "", says: "", places: [{ personId: who, who: name, place: "behind the cart", cover }] };
    t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "x", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell } });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const SPELLS = [FC, DARK, "Haste", "Minor Illusion", "Light", "Fire Bolt"];
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) });
  type Sheets = { sam?: Record<string, unknown>; sarah?: Record<string, unknown>; walter?: Record<string, unknown>; callum?: Record<string, unknown> };
  /**
   * Nobody is proficient in Stealth and everyone's Dexterity is 10: the check is the d20 alone, and a 15 hides. Everyone
   * casts, so that Sarah can from where she hides.
   */
  const ready = async (sheets: Sheets = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...sheets.sam } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...sheets.sarah } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.walter } as never);
    setSheet(t.world, callum(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.callum } as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** Sam and Sarah against Walter and Callum, on Sam's turn. They act in that order. */
  const begun = async (sheets: Sheets = {}, ground?: string): Promise<number> => {
    const storyId = await ready(sheets);
    fightDo(t.world, storyId, { do: "start", ...(ground ? { ground } : {}), fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against"), side(callum(), "against")] }, quiet);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's spell around whoever is named, and then it is Sarah's turn. */
  const clouded = async (name: string, who: () => number[], sheets: Sheets = {}): Promise<number> => {
    const storyId = await begun(sheets);
    cast(storyId, sam(), name, who());
    next(storyId);
    expect(turn(storyId)).toBe(sarah());
    return storyId;
  };
  const rogue = (level: number) => ({ character: { cls: "class:rogue", level, species: null, background: null, choices: { method: "own", scores: plain, subclass: level >= 3 } } });

  describe("behind cover the narrator gave", () => {
    it("takes the action and a Dexterity (Stealth) check against 15, for somebody who is no Rogue", async () => {
      const storyId = await begun();
      behind(storyId, sam(), SAM, "three-quarters");
      expect(hideSpot(t.world, storyId, sam())).toBe(true);
      const made = hide(storyId, sam());
      expect(made.use).toMatchObject({ personId: sam(), who: SAM, action: "hide", name: "Hide", what: "Hide" });
      expect(made.use!.saves).toMatchObject([{ targetId: sam(), target: SAM, ability: "dex", skill: "stealth", dc: 15, dice: [15], bonus: 0, success: true }]);
      expect(made.spends).toMatchObject({ personId: sam(), costs: ["action"] });
      expect(last(storyId).text).toBe("Sam Calloway tries to slip out of sight. Check for Sam Calloway, Dexterity (Stealth): d20 rolled 15, total 15 against 15. Succeeded. Sam Calloway is out of sight, and nobody against them knows quite where.");
      expect(hidden(storyId)).toEqual([sam()]);
      expect(left(storyId, sam()).actions).toBe(0);
      expect(left(storyId, sam()).bonus).toBe(true);
    });

    it("a check under 15 hides nobody, and the action is gone all the same", async () => {
      const storyId = await begun();
      behind(storyId, sam(), SAM, "three-quarters");
      bookDice.d20 = () => 14;
      const made = hide(storyId, sam());
      expect(made.use!.saves).toMatchObject([{ dc: 15, dice: [14], bonus: 0, success: false }]);
      expect(last(storyId).text).toBe("Sam Calloway tries to slip out of sight. Check for Sam Calloway, Dexterity (Stealth): d20 rolled 14, total 14 against 15. Failed. Sam Calloway is still seen.");
      expect(hidden(storyId)).toEqual([]);
      expect(left(storyId, sam()).actions).toBe(0);
      expect(() => hide(storyId, sam())).toThrow("Their action is used this turn.");
    });

    it("is taken back as one line, and nobody is hidden any more", async () => {
      const storyId = await begun();
      behind(storyId, sam(), SAM, "three-quarters");
      hide(storyId, sam());
      expect(linesToTakeBack(t.world, storyId)).toBe(1);
      t.world.db.remove("Message", t.world.listMessages(storyId).at(-1)!.id);
      expect(hidden(storyId)).toEqual([]);
      expect(left(storyId, sam()).actions).toBe(1);
    });

    it("is refused with no cover, with half cover, when hidden already, out of turn, when down and outside a fight", async () => {
      const storyId = await begun();
      const nowhere = "Sam Calloway has nowhere to hide: it takes three-quarters cover from every enemy, or fog or darkness that none of them sees into. Tell the narrator where they go first.";
      expect(() => hide(storyId, sam())).toThrow(nowhere);
      expect(cannotHide(t.world, storyId, { id: sam(), name: SAM })).toBe(nowhere);
      behind(storyId, sam(), SAM, "half");
      expect(() => hide(storyId, sam())).toThrow(nowhere);
      expect(left(storyId, sam()).actions).toBe(1);
      behind(storyId, sarah(), "Sarah", "three-quarters");
      expect(() => hide(storyId, sarah())).toThrow("It is not their turn yet.");
      behind(storyId, sam(), SAM, "three-quarters");
      hide(storyId, sam());
      expect(() => hide(storyId, sam())).toThrow("Sam Calloway is hidden already.");
      next(storyId);
      changeHitPoints(t.world, storyId, { personId: sarah(), action: "damage", amount: 500, kind: "Bludgeoning" }, quiet);
      expect(() => hide(storyId, sarah())).toThrow(/Sarah is dead/);

      const calm = await ready();
      expect(() => hide(calm, sam())).toThrow("Sam Calloway is not in a fight. Outside one, tell it in the story, and a check settles it.");
    });

    it("out from behind it they are seen again", async () => {
      const storyId = await begun();
      behind(storyId, sam(), SAM, "three-quarters");
      hide(storyId, sam());
      behind(storyId, sam(), SAM, "none");
      expect(hidden(storyId)).toEqual([]);
    });
  });

  describe("what hiding does, and what ends it", () => {
    const hiding = async (sheets: Sheets = {}): Promise<number> => {
      const storyId = await begun(sheets);
      behind(storyId, sam(), SAM, "three-quarters");
      behind(storyId, sarah(), "Sarah", "three-quarters");
      hide(storyId, sam());
      next(storyId);
      hide(storyId, sarah());
      expect(hidden(storyId).sort()).toEqual([sam(), sarah()].sort());
      return storyId;
    };

    it("attack rolls against them have Disadvantage, and their own has Advantage and gives them away", async () => {
      const storyId = await hiding();
      until(storyId, walter());
      const at = hit(storyId, walter(), sam());
      expect(at.attack).toMatchObject({ mode: "disadvantage" });
      expect(at.attack!.because).toContain("Sam Calloway is hidden: Disadvantage.");
      // Being attacked gives nobody away.
      expect(hidden(storyId)).toContain(sam());
      until(storyId, sam());
      const mine = hit(storyId, sam(), walter());
      expect(mine.attack).toMatchObject({ mode: "advantage" });
      expect(mine.attack!.because).toContain("Hidden: Advantage.");
      expect(hidden(storyId)).toEqual([sarah()]);
    });

    it("a spell with a Verbal component gives them away, and one without it does not", async () => {
      const storyId = await hiding();
      until(storyId, sam());
      until(storyId, sarah());
      // Minor Illusion: Somatic and Material only.
      const quietly = cast(storyId, sarah(), "Minor Illusion");
      expect(quietly.cast!.silent).toBe(true);
      expect(hidden(storyId)).toContain(sarah());
      until(storyId, sam());
      // Light: Verbal and Material.
      const aloud = cast(storyId, sam(), "Light", [sam()]);
      expect(aloud.cast!.silent).toBeUndefined();
      expect(hidden(storyId)).toEqual([sarah()]);
    });

    it("a spell's attack roll gives them away, with Advantage on it", async () => {
      const storyId = await hiding();
      until(storyId, sam());
      const bolt = cast(storyId, sam(), "Fire Bolt", [walter()]);
      expect(bolt.cast!.results[0]!.attack).toMatchObject({ mode: "advantage" });
      expect(hidden(storyId)).toEqual([sarah()]);
    });
  });

  describe("in fog and darkness", () => {
    it("whoever stands in the fog can hide, with no cover at all", async () => {
      const storyId = await clouded(FC, () => [sarah()]);
      expect(hideSpot(t.world, storyId, sarah())).toBe(true);
      expect(view(storyId)).toEqual({ personId: sarah() });
      hide(storyId, sarah());
      expect(hidden(storyId)).toEqual([sarah()]);
      expect(view(storyId)).toBeUndefined();
    });

    it("whoever stands outside it cannot", async () => {
      const storyId = await clouded(FC, () => [walter()]);
      expect(hideSpot(t.world, storyId, sarah())).toBe(false);
      expect(view(storyId)).toBeUndefined();
      expect(() => hide(storyId, sarah())).toThrow(/Sarah has nowhere to hide/);
    });

    it("an enemy who stands in it beside them sees them no better", async () => {
      const storyId = await clouded(FC, () => [sarah(), walter()]);
      hide(storyId, sarah());
      expect(hidden(storyId)).toEqual([sarah()]);
    });

    it("an enemy with Blindsight sees them, and there is no hiding from it", async () => {
      const storyId = await clouded(FC, () => [sarah()], { callum: { features: ["blindsight"] } });
      expect(hideSpot(t.world, storyId, sarah())).toBe(false);
      expect(() => hide(storyId, sarah())).toThrow(/Sarah has nowhere to hide/);
      // An enemy who is down sees nobody.
      changeHitPoints(t.world, storyId, { personId: callum(), action: "damage", amount: 500, kind: "Bludgeoning" }, quiet);
      expect(hideSpot(t.world, storyId, sarah())).toBe(true);
    });

    it("the Darkness spell hides from eyes, and not from an enemy who sees in the dark by magic", async () => {
      const dark = await clouded(DARK, () => [sarah()]);
      hide(dark, sarah());
      expect(hidden(dark)).toEqual([sarah()]);
      const seen = await clouded(DARK, () => [sarah()], { walter: { features: ["true-senses"] } });
      expect(() => hide(seen, sarah())).toThrow(/Sarah has nowhere to hide/);
      // The same sense sees nothing in fog.
      const fog = await clouded(FC, () => [sarah()], { walter: { features: ["true-senses"] } });
      hide(fog, sarah());
      expect(hidden(fog)).toEqual([sarah()]);
    });

    it("a Rogue's Cunning Action hides there too, for the Bonus Action", async () => {
      const storyId = await clouded(FC, () => [sarah()], { sarah: rogue(2) });
      const made = useFeature(t.world, storyId, { personId: sarah(), action: "cunning-action", choice: "Hide" }, quiet);
      expect(made.spends!.costs).toEqual(["bonus"]);
      expect(hidden(storyId)).toEqual([sarah()]);
      expect(left(storyId, sarah()).actions).toBe(1);
    });
  });

  describe("on a map", () => {
    const put = (storyId: number, who: number, at: Square): void => {
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands: [{ personId: who, size: "medium", ...at }] } };
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
    };

    it("the ground says where there is cover from every enemy, and only there is the action taken", async () => {
      const storyId = await begun({}, "yard");
      put(storyId, walter(), { x: 9, y: 4 });
      put(storyId, callum(), { x: 9, y: 4 });
      put(storyId, sarah(), { x: 8, y: 13 });
      put(storyId, sam(), { x: 9, y: 11 });
      expect(hideSpot(t.world, storyId, sam())).toBe(false);
      expect(view(storyId)).toBeUndefined();
      expect(() => hide(storyId, sam())).toThrow(/Sam Calloway has nowhere to hide/);
      // Behind the wall in the middle of the yard.
      put(storyId, sam(), { x: 13, y: 9 });
      expect(hideSpot(t.world, storyId, sam())).toBe(true);
      expect(view(storyId)).toEqual({ personId: sam() });
      hide(storyId, sam());
      expect(hidden(storyId)).toEqual([sam()]);
    });
  });

  describe("with Haste", () => {
    it("the action Haste gives hides somebody whose own action is used", async () => {
      const storyId = await begun();
      cast(storyId, sam(), "Haste", [sarah()]);
      next(storyId);
      behind(storyId, sarah(), "Sarah", "three-quarters");
      hit(storyId, sarah(), walter());
      expect(left(storyId, sarah())).toMatchObject({ actions: 0, haste: true });
      const made = hide(storyId, sarah());
      expect(made.spends!.costs).toEqual(["haste"]);
      expect(left(storyId, sarah()).haste).toBe(false);
      expect(hidden(storyId)).toEqual([sarah()]);
    });
  });

  describe("told to the narrator", () => {
    it("is done by the app: the place first, then the check, for the action", async () => {
      const storyId = await begun();
      await tellInFight(t.app, t.world, storyId, { text: "I get behind the cart and hide" }, quiet);
      expect(stanceNow(t.world, storyId).places.get(sam())).toMatchObject({ place: "behind the cart", cover: "three-quarters" });
      expect(last(storyId).dice.use).toMatchObject({ action: "hide", what: "Hide" });
      expect(last(storyId).dice.spends!.costs).toEqual(["action"]);
      expect(hidden(storyId)).toEqual([sam()]);
      expect(left(storyId, sam()).actions).toBe(0);
    });

    it("with nowhere to hide, the telling says so and nothing is spent on it", async () => {
      const storyId = await begun();
      await tellInFight(t.app, t.world, storyId, { text: "I hide" }, quiet);
      expect(last(storyId).dice.tell!.missed).toEqual(["Sam Calloway has nowhere to hide: it takes three-quarters cover from every enemy, or fog or darkness that none of them sees into. Tell the narrator where they go first."]);
      expect(hidden(storyId)).toEqual([]);
      expect(left(storyId, sam()).actions).toBe(1);
    });

    it("a Rogue told to hide spends the Bonus Action while they have it, and the action after", async () => {
      const storyId = await begun({ sam: rogue(2) });
      await tellInFight(t.app, t.world, storyId, { text: "I get behind the cart and hide" }, quiet);
      expect(standinHeard.at(-1)!.all).toContain("Running or slipping away takes only their Bonus Action, and so does hiding.");
      expect(last(storyId).dice.use).toMatchObject({ action: "cunning-action", what: "Hide" });
      expect(last(storyId).dice.spends!.costs).toEqual(["bonus"]);
      expect(hidden(storyId)).toEqual([sam()]);
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: false });
      // Seen again after an attack, and with the Bonus Action gone it is the action that hides them.
      hit(storyId, sam(), walter());
      expect(hidden(storyId)).toEqual([]);

      const other = await begun({ sam: rogue(2) });
      useFeature(t.world, other, { personId: sam(), action: "cunning-action", choice: "Dash" }, quiet);
      await tellInFight(t.app, t.world, other, { text: "I get behind the cart and hide" }, quiet);
      expect(last(other).dice.use).toMatchObject({ action: "hide", what: "Hide" });
      expect(last(other).dice.spends!.costs).toEqual(["action"]);
    });

    it("tells the narrator what Haste's action is for", async () => {
      const storyId = await begun();
      cast(storyId, sam(), "Haste", [sam()]);
      until(storyId, walter());
      until(storyId, sam());
      hit(storyId, sam(), walter());
      await tellInFight(t.app, t.world, storyId, { text: "I get behind the cart and hide" }, quiet);
      expect(standinHeard.at(-1)!.all).toContain("One more action is theirs this turn, for running, slipping away or hiding only.");
      expect(last(storyId).dice.spends!.costs).toEqual(["haste"]);
      expect(hidden(storyId)).toEqual([sam()]);
    });
  });

  describe("on the fight's screen", () => {
    it("says whose turn it is could hide, only while they could", async () => {
      const storyId = await begun();
      expect(view(storyId)).toBeUndefined();
      expect(hideView(t.world, storyId)).toBeUndefined();
      behind(storyId, sam(), SAM, "three-quarters");
      expect(view(storyId)).toEqual({ personId: sam() });
      hide(storyId, sam());
      expect(view(storyId)).toBeUndefined();
      // Sarah's turn: she stands behind nothing.
      next(storyId);
      expect(view(storyId)).toBeUndefined();
    });
  });
});
