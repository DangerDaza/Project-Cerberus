// Invisibility, Greater Invisibility, Charm Person, Charm Monster and Animal Friendship played by the app, and a
// Charmed creature held to not harming its charmer (docs/rulebook.md R101). Every rule is held against the rule
// book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { charmersOf, dealtBy, givenWords, lastingOf, shownIn, type Given, type LastingLine, type SceneMark } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps, spellMost } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView, foughtWhy } from "../../src/server/rulebook/cast.ts";
import { charmedWhy, charmersNow, sparesWords } from "../../src/server/rulebook/charmed.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { heldNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
/** A section's words as the book prints them, with a plain apostrophe and minus sign and no marks for italics. */
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
/** The same for a spell, and its Duration. */
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const duration = (id: string): string => ((book.entry(id) ?? fail(`no entry ${id}`)).entry as { duration: string }).duration;

describe("what the book says", () => {
  it("Invisibility hides whoever is touched until they attack, deal damage or cast a spell, for an hour of Concentration", () => {
    const text = spell("spell:invisibility");
    expect(text).toContain("A creature you touch has the Invisible condition until the spell ends. The spell ends early immediately after the target makes an attack roll, deals damage, or casts a spell.");
    expect(text).toContain("You can target one additional creature for each spell slot level above 2.");
    expect(duration("spell:invisibility")).toBe("Concentration, up to 1 hour");
    expect(SPELL_LEAVES.Invisibility).toEqual({ on: "target", leaves: [{ what: "invisible", until: "fight", minutes: 60, shows: true }], most: 1, more: true });
    expect([2, 3, 5].map((slot) => spellMost("Invisibility", 2, slot))).toEqual([1, 2, 4]);
  });

  it("Greater Invisibility hides them for a minute, whatever they do", () => {
    expect(spell("spell:greater-invisibility")).toContain("A creature you touch has the Invisible condition until the spell ends.");
    expect(spell("spell:greater-invisibility")).not.toContain("ends early");
    expect(duration("spell:greater-invisibility")).toBe("Concentration, up to 1 minute");
    expect(SPELL_LEAVES["Greater Invisibility"]).toEqual({ on: "target", leaves: [{ what: "invisible", until: "minute" }], most: 1 });
  });

  it("Charm Person and Charm Monster charm for an hour, until the caster's side damages them, and are resisted with Advantage in a fight", () => {
    for (const [id, name, level] of [
      ["spell:charm-person", "Charm Person", 1],
      ["spell:charm-monster", "Charm Monster", 4],
    ] as const) {
      const text = spell(id);
      expect(text).toContain("makes a Wisdom saving throw. It does so with Advantage if you or your allies are fighting it.");
      expect(text).toContain("On a failed save, the target has the Charmed condition until the spell ends or until you or your allies damage it.");
      expect(text).toContain(`You can target one additional creature for each spell slot level above ${level}.`);
      expect(duration(id)).toBe("1 hour");
      expect(SPELL_LEAVES[name]).toEqual({ on: "fail", leaves: [{ what: "charmed", until: "fight", minutes: 60, allies: true }], most: 1, more: true, fought: true });
    }
  });

  it("Animal Friendship charms for a day, until the caster's side damages them, with no Advantage for a fight", () => {
    const text = spell("spell:animal-friendship");
    expect(text).toContain("The target must succeed on a Wisdom saving throw or have the Charmed condition for the duration.");
    expect(text).toContain("If you or one of your allies deals damage to the target, the spells ends.");
    expect(text).not.toContain("Advantage");
    expect(text).toContain("You can target one additional Beast for each spell slot level above 1.");
    expect(duration("spell:animal-friendship")).toBe("24 hours");
    expect(SPELL_LEAVES["Animal Friendship"]).toEqual({ on: "fail", leaves: [{ what: "charmed", until: "fight", minutes: 1440, allies: true }], most: 1, more: true });
  });

  it("whoever is Charmed cannot harm the charmer", () => {
    expect(words("rules-glossary/rules-definitions/charmed-condition")).toContain("You can't attack the charmer or target the charmer with damaging abilities or magical effects.");
  });

  it("whoever is Invisible attacks with Advantage, is attacked with Disadvantage and rolls Initiative with Advantage", () => {
    const text = words("rules-glossary/rules-definitions/invisible-condition");
    expect(text).toContain("Attack rolls against you have Disadvantage, and your attack rolls have Advantage.");
    expect(text).toContain("If you're Invisible when you roll Initiative, you have Advantage on the roll.");
  });
});

describe("what ends them, read from the lines", () => {
  const ann = 1;
  const bo = 2;
  const cy = 3;
  const dee = 4;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const given = (name: string, more: Partial<Given> = {}): Given => ({ ...givenFrom(SPELL_LEAVES[name]!.leaves, to, ann, name, undefined, { held: name.endsWith("Invisibility") })[0]!, since: "then", ...more });
  const gives = (...g: Given[]): LastingLine => ({ gives: g });
  const fighters = (...list: [number, string][]): LastingLine => ({ fight: { type: "start", turn: list[0]![0], fighters: list.map(([personId, side]) => ({ personId, side })) } }) as LastingLine;
  const end: LastingLine = { fight: { type: "end" } } as LastingLine;
  const hurt = (personId: number, taken = 3): NonNullable<LastingLine["book"]> => ({ type: "damage", personId, taken });
  const attack = (by: number, at: number, hit = true): LastingLine => ({ attack: { personId: by, targetId: at, how: "melee", hit }, ...(hit ? { book: hurt(at) } : {}) });
  const casts = (by: number, how = "slot", at: number[] = [], damage = false): LastingLine => ({ cast: { personId: by, spell: "Something", how, results: at.map((targetId) => ({ targetId, ...(damage ? { book: hurt(targetId) } : {}) })) } });
  const uses = (by: number, at: number[]): LastingLine => ({ use: { personId: by, action: "something", results: at.map((id) => ({ book: hurt(id) })) } });
  const on = (lines: (LastingLine | SceneMark | null)[]): string[] => lastingOf(lines).map((g) => g.source);

  it("each is a thing a line can keep, with words for the screen", () => {
    expect(given("Invisibility")).toEqual({ what: "invisible", personId: bo, who: "Bo", by: ann, source: "Invisibility", until: "fight", minutes: 60, shows: true, cast: true, spell: "Invisibility", since: "then" });
    expect(given("Charm Person")).toEqual({ what: "charmed", personId: bo, who: "Bo", by: ann, source: "Charm Person", until: "fight", minutes: 60, allies: true, cast: true, since: "then" });
    expect(given("Animal Friendship")).toMatchObject({ what: "charmed", minutes: 1440, allies: true });
    expect(givenWords(given("Invisibility"))).toBe("Bo is Invisible for an hour, until they attack, do damage or cast a spell, while Invisibility is held.");
    expect(givenWords(given("Greater Invisibility"))).toBe("Bo is Invisible for a minute, while Greater Invisibility is held.");
    expect(givenWords(given("Charm Person"))).toBe("Bo is Charmed for an hour, until whoever did it or someone on their side damages them.");
    expect(givenWords(given("Animal Friendship"))).toBe("Bo is Charmed for 24 hours, until whoever did it or someone on their side damages them.");
    expect(givenShort(given("Invisibility"))).toBe("invisible");
    expect(givenShort(given("Charm Monster"))).toBe("charmed");
    expect(spellKeeps("Charm Person", "Ann", false)).toBe("On a failed saving throw: The target is Charmed for an hour, until whoever did it or someone on their side damages them.");
    expect(spellKeeps("Invisibility", "Ann", true)).toBe("The target is Invisible for an hour, until they attack, do damage or cast a spell, while Invisibility is held.");
  });

  it("who shows themselves in a line: whoever attacks, casts a spell or deals damage", () => {
    expect(shownIn(attack(bo, cy, false))).toEqual([bo]);
    expect(shownIn(casts(bo))).toEqual([bo]);
    // A spell rolled again is no new casting; with damage in it, it is damage dealt.
    expect(shownIn(casts(bo, "again", [cy]))).toEqual([]);
    expect(shownIn(casts(bo, "again", [cy], true))).toEqual([bo]);
    expect(shownIn(uses(bo, [cy]))).toEqual([bo]);
    // What a feature costs its own user is no damage dealt.
    expect(shownIn(uses(bo, [bo]))).toEqual([]);
    expect(shownIn({ book: hurt(bo) })).toEqual([]);
  });

  it("Invisibility is kept outside a fight and ends with the first attack, spell or damage of whoever is hidden", () => {
    const hidden = gives(given("Invisibility"));
    expect(on([hidden])).toEqual(["Invisibility"]);
    expect(on([hidden, attack(cy, bo)])).toEqual(["Invisibility"]);
    expect(on([hidden, attack(bo, cy, false)])).toEqual([]);
    expect(on([hidden, casts(bo)])).toEqual([]);
    expect(on([hidden, uses(bo, [cy])])).toEqual([]);
    expect(on([hidden, casts(bo, "again", [cy])])).toEqual(["Invisibility"]);
    // The caster's own spells end nothing for someone else.
    expect(on([hidden, casts(ann, "cantrip", [cy])])).toEqual(["Invisibility"]);
  });

  it("the casting that hides its own caster does not end it", () => {
    const self: LastingLine = { ...casts(ann), gives: [given("Invisibility", { personId: ann, who: "Ann" })] };
    expect(on([self])).toEqual(["Invisibility"]);
    expect(on([self, casts(ann)])).toEqual([]);
  });

  it("Greater Invisibility is not ended by an attack, and is kept in a fight only", () => {
    expect(on([gives(given("Greater Invisibility"))])).toEqual([]);
    expect(on([fighters([ann, "with"], [bo, "with"], [cy, "against"]), gives(given("Greater Invisibility")), attack(bo, cy)])).toEqual(["Greater Invisibility"]);
  });

  it("a held spell ends with a new scene, and with the spell being let go", () => {
    expect(on([gives(given("Invisibility")), { newScene: "later" }])).toEqual([]);
    expect(on([gives(given("Invisibility")), { held: { personId: ann, kept: false } }])).toEqual([]);
    // Charm Person is held by nobody.
    expect(on([gives(given("Charm Person")), { held: { personId: ann, kept: false } }])).toEqual(["Charm Person"]);
  });

  it("who dealt a line's damage: the attacker, the caster, whoever used the feature, and nobody for damage set by hand", () => {
    expect(dealtBy(attack(cy, bo))).toBe(cy);
    expect(dealtBy(casts(cy, "slot", [bo], true))).toBe(cy);
    expect(dealtBy(uses(cy, [bo]))).toBe(cy);
    expect(dealtBy({ book: hurt(bo) })).toBeUndefined();
  });

  it("outside a fight only the caster's own damage ends a charm", () => {
    const charmed = gives(given("Charm Person"));
    expect(on([charmed, attack(ann, bo)])).toEqual([]);
    expect(on([charmed, casts(ann, "cantrip", [bo], true)])).toEqual([]);
    expect(on([charmed, uses(ann, [bo])])).toEqual([]);
    // A miss deals no damage.
    expect(on([charmed, attack(ann, bo, false)])).toEqual(["Charm Person"]);
    // Whose side anyone else is on is not known without a fight.
    expect(on([charmed, attack(cy, bo)])).toEqual(["Charm Person"]);
    // Damage nobody is named for, and damage to someone else.
    expect(on([charmed, { book: hurt(bo) }])).toEqual(["Charm Person"]);
    expect(on([charmed, attack(ann, cy)])).toEqual(["Charm Person"]);
  });

  it("in a fight, damage from anyone on the caster's side ends it, and from nobody else", () => {
    const charmed = gives(given("Charm Person"));
    const sides = fighters([ann, "with"], [bo, "against"], [cy, "with"], [dee, "against"]);
    expect(on([charmed, sides, attack(cy, bo)])).toEqual([]);
    expect(on([charmed, sides, casts(cy, "slot", [bo, dee], true)])).toEqual([]);
    expect(on([charmed, sides, uses(cy, [bo])])).toEqual([]);
    expect(on([charmed, sides, attack(dee, bo)])).toEqual(["Charm Person"]);
    // Charmed in the fight itself, it is the same.
    expect(on([sides, charmed, attack(cy, bo)])).toEqual([]);
    expect(on([sides, charmed, attack(dee, bo)])).toEqual(["Charm Person"]);
    // And it outlasts the fight, when nobody of that side hurt them.
    expect(on([sides, charmed, end])).toEqual(["Charm Person"]);
  });

  it("someone who joins or changes sides counts on the side they are on then", () => {
    const charmed = gives(given("Charm Person"));
    const sides = fighters([ann, "with"], [bo, "against"]);
    const joins = (personId: number, side: string): LastingLine => ({ fight: { type: "join", fighter: { personId, side } } }) as LastingLine;
    const turns = (personId: number, side: string): LastingLine => ({ fight: { type: "side", personId, side } }) as LastingLine;
    expect(on([charmed, sides, joins(cy, "with"), attack(cy, bo)])).toEqual([]);
    expect(on([charmed, sides, joins(cy, "against"), attack(cy, bo)])).toEqual(["Charm Person"]);
    expect(on([charmed, sides, joins(cy, "against"), turns(cy, "with"), attack(cy, bo)])).toEqual([]);
    expect(on([charmed, sides, joins(cy, "with"), turns(cy, "against"), attack(cy, bo)])).toEqual(["Charm Person"]);
    // Whoever has left the fight is on no side of it.
    expect(on([charmed, sides, joins(cy, "with"), { fight: { type: "leave", personId: cy } } as LastingLine, attack(cy, bo)])).toEqual(["Charm Person"]);
  });

  it("the sides of a fight that is over are forgotten", () => {
    const charmed = gives(given("Charm Person"));
    const sides = fighters([ann, "with"], [bo, "against"], [cy, "with"]);
    expect(on([charmed, sides, end, attack(cy, bo)])).toEqual(["Charm Person"]);
    expect(on([charmed, sides, "scene", attack(cy, bo)])).toEqual([]);
    expect(on([gives(given("Animal Friendship")), sides, { newScene: "" }, attack(cy, bo)])).toEqual(["Animal Friendship"]);
  });

  it("a charm lasts its time: an hour for Charm Person, a day for Animal Friendship", () => {
    const rest = (kind: "short" | "long"): LastingLine => ({ rest: { kind } });
    expect(on([gives(given("Charm Person")), rest("short")])).toEqual([]);
    expect(on([gives(given("Animal Friendship")), rest("long"), rest("long")])).toEqual(["Animal Friendship"]);
    expect(on([gives(given("Animal Friendship")), rest("long"), rest("long"), rest("long")])).toEqual([]);
  });

  it("the charmers of someone are whoever a line says charmed them", () => {
    const kept = lastingOf([gives(given("Charm Person"), given("Charm Monster", { by: cy }), given("Invisibility"))]);
    expect(charmersOf(kept, bo)).toEqual([ann, cy]);
    expect(charmersOf(kept, ann)).toEqual([]);
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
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
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const d20s = (...ns: number[]): void => {
    let i = 0;
    bookDice.d20 = () => ns[Math.min(i++, ns.length - 1)]!;
  };
  const has = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name);
  const kept = (storyId: number, who: number): string[] =>
    lastingNow(t.world, storyId)
      .filter((g) => g.personId === who)
      .map((g) => g.source);
  const cast = (storyId: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
  const blows = (storyId: number, who: number): number[] => dice(storyId).flatMap((d) => (d.dice.attack?.personId === who ? [d.dice.attack.targetId] : []));
  const refused = (does: () => unknown): string => {
    try {
      does();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const holding = (storyId: number): string => castingView(t.world, storyId).find((c) => c.personId === sam())!.holding;
  /** A new scene at this time of the story, with everyone in it. */
  const scene = (storyId: number, storyTime: string): void => {
    t.play.endScene(t.world, storyId, { scene: { place: "The yard behind the house", storyTime, weather: "" }, castIds: [sarah(), walter()] });
  };
  /** A fight with Sam and Walter on opposite sides, and Sarah on the side named. */
  const fight = (storyId: number, hers: "with" | "against" = "with", his: "with" | "against" = "against"): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: hers, surprised: false }, { personId: walter(), side: his, surprised: false }] }, quiet);
  };
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  /** Turns are passed until it is this one's. */
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 6 && turn(storyId) !== who; n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(turn(storyId)).toBe(who);
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 10, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const SPELLS = ["Invisibility", "Greater Invisibility", "Charm Person", "Charm Monster", "Animal Friendship", "Bless", "Fire Bolt", "Mage Armor"];
  const casting = (spells: readonly string[] = SPELLS) => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Sam casts, with a spell save DC of 14. Sarah and Walter have a Wisdom of 10 and fail it with the 10 every d20
   * shows. Everyone hits with +5 against an Armor Class of 10. The story begins at 19:40.
   */
  const ready = async (his: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: { ...plain, wis: 16 }, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists] } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...his } as never);
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    expect(t.world.currentScene(storyId)!.storyTime).toBe("2026-03-03T19:40");
    return storyId;
  };

  describe("Invisibility", () => {
    it("cast with no fight on, its line keeps it and the caster holds it", async () => {
      const storyId = await ready();
      const made = cast(storyId, "Invisibility", [sarah()]);
      expect(made.gives).toEqual([{ what: "invisible", personId: sarah(), who: "Sarah", by: sam(), source: "Invisibility", until: "fight", minutes: 60, shows: true, cast: true, spell: "Invisibility", since: "2026-03-03T19:40" }]);
      expect(has(storyId, sarah())).toEqual(["Invisible"]);
      expect(has(storyId, sam())).toEqual([]);
      expect(holding(storyId)).toBe("Invisibility");
    });

    it("with nobody named it is on its caster", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility");
      expect(has(storyId, sam())).toEqual(["Invisible"]);
      expect(holding(storyId)).toBe("Invisibility");
    });

    it("an attack on them has Disadvantage, and theirs has Advantage", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility", [sarah()]);
      expect(hit(storyId, walter(), sarah()).attack).toMatchObject({ mode: "disadvantage" });
      expect(has(storyId, sarah())).toEqual(["Invisible"]);
      // Her own attack is made unseen, and ends it: "immediately after the target makes an attack roll".
      const hers = hit(storyId, sarah(), walter());
      expect(hers.attack).toMatchObject({ mode: "advantage", lays: "Invisibility ends for Sarah." });
      expect(dice(storyId).at(-1)!.text).toContain(" Invisibility ends for Sarah.");
      expect(has(storyId, sarah())).toEqual([]);
      const next = hit(storyId, sarah(), walter());
      expect(next.attack).toMatchObject({ mode: "normal" });
      expect(next.attack).not.toHaveProperty("lays");
      expect(dice(storyId).at(-1)!.text).not.toContain("ends for");
    });

    it("a miss ends it too: the attack roll does, not the hit", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility", [sarah()]);
      bookDice.d20 = () => 2;
      expect(hit(storyId, sarah(), walter()).attack).toMatchObject({ hit: false });
      expect(has(storyId, sarah())).toEqual([]);
    });

    it("damage they deal with a feature of their class ends it, and the line says so", async () => {
      const storyId = await ready({ character: { cls: "class:cleric", level: 3, species: null, background: null, choices: { method: "own", scores: plain, subclass: false } } });
      cast(storyId, "Invisibility", [walter()]);
      const made = useFeature(t.world, storyId, { personId: walter(), action: "divine-spark-harm", target: sarah(), kind: "Radiant" }, quiet);
      expect(made.use!.results![0]!.book).toMatchObject({ type: "damage", personId: sarah() });
      expect(dice(storyId).at(-1)!.text).toContain(" Invisibility ends for Walter Brask.");
      expect(has(storyId, walter())).toEqual([]);
      expect(holding(storyId)).toBe("");
    });

    it("the caster's Concentration ends when the one hidden shows themselves", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility", [sarah()]);
      expect(heldNow(t.world, storyId).map((h) => h.spell)).toEqual(["Invisibility"]);
      hit(storyId, sarah(), walter());
      expect(holding(storyId)).toBe("");
      expect(heldNow(t.world, storyId)).toEqual([]);
      // Undo brings both back.
      t.play.undo(t.world, storyId);
      expect(has(storyId, sarah())).toEqual(["Invisible"]);
      expect(holding(storyId)).toBe("Invisibility");
    });

    it("a spell the hidden caster casts ends it, and a new spell of Concentration is theirs to hold", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility");
      const bolt = cast(storyId, "Fire Bolt", [walter()]);
      expect(bolt.cast!.own).toContain("Invisibility ends for Sam Calloway.");
      expect(dice(storyId).at(-1)!.text).toContain(" Invisibility ends for Sam Calloway.");
      expect(has(storyId, sam())).toEqual([]);
      expect(holding(storyId)).toBe("");
      cast(storyId, "Invisibility");
      expect(has(storyId, sam())).toEqual(["Invisible"]);
      cast(storyId, "Bless", [sarah()]);
      expect(has(storyId, sam())).toEqual([]);
      expect(holding(storyId)).toBe("Bless");
    });

    it("cast again on the caster, the new casting is not ended by itself", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility");
      cast(storyId, "Invisibility");
      // Nothing is said to end: the same thing is theirs anew.
      expect(dice(storyId).at(-1)!.text).not.toContain("ends for");
      expect(has(storyId, sam())).toEqual(["Invisible"]);
      expect(holding(storyId)).toBe("Invisibility");
      expect(kept(storyId, sam())).toEqual(["Invisibility"]);
    });

    it("with a higher slot it hides two, and ends for each as they show themselves", async () => {
      const storyId = await ready();
      expect(refused(() => cast(storyId, "Invisibility", [sarah(), sam()]))).toBe("Invisibility is for one creature with a level 2 spell slot.");
      cast(storyId, "Invisibility", [sarah(), walter()], { slot: 3 });
      expect(has(storyId, sarah())).toEqual(["Invisible"]);
      expect(has(storyId, walter())).toEqual(["Invisible"]);
      hit(storyId, sarah(), sam());
      expect(has(storyId, sarah())).toEqual([]);
      expect(has(storyId, walter())).toEqual(["Invisible"]);
      expect(holding(storyId)).toBe("Invisibility");
      hit(storyId, walter(), sam());
      expect(has(storyId, walter())).toEqual([]);
      expect(holding(storyId)).toBe("");
    });

    it("a new scene ends it, as it ends all Concentration", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility", [sarah()]);
      scene(storyId, "2026-03-03T19:50");
      expect(has(storyId, sarah())).toEqual([]);
      expect(holding(storyId)).toBe("");
    });

    it("letting the spell go ends it", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility", [sarah()]);
      castSpell(t.world, storyId, { personId: sam(), stop: true }, quiet);
      expect(has(storyId, sarah())).toEqual([]);
      expect(holding(storyId)).toBe("");
    });

    it("goes on into a fight, where they roll Initiative with Advantage, and past its end", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility", [sarah()]);
      fight(storyId);
      const fighters = fightNow(t.world, storyId)!.fighters;
      expect(fighters.find((f) => f.personId === sarah())).toMatchObject({ mode: "advantage" });
      expect(fighters.find((f) => f.personId === sam())).toMatchObject({ mode: "normal" });
      expect(has(storyId, sarah())).toEqual(["Invisible"]);
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(has(storyId, sarah())).toEqual(["Invisible"]);
      expect(holding(storyId)).toBe("Invisibility");
    });

    it("the page is told it lasts, and the form what the app keeps of it", async () => {
      const storyId = await ready();
      cast(storyId, "Invisibility", [sarah()]);
      expect(state(storyId).rulebook!.lasting!.map((g) => [g.who, g.what, g.source])).toEqual([["Sarah", "invisible", "Invisibility"]]);
      const view = castingView(t.world, storyId)
        .find((c) => c.personId === sam())!
        .spells.find((s) => s.name === "Invisibility")!;
      expect(view.keeps).toBe(
        "The target is Invisible for an hour, until they attack, do damage or cast a spell, while Invisibility is held. It is kept outside a fight too, for as long as it is held: a new scene ends it, and so does a rest or the story's clock past its time.",
      );
      expect(view).toMatchObject({ most: 1, more: true });
    });
  });

  describe("Greater Invisibility", () => {
    it("in a fight their attacks do not end it", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      cast(storyId, "Greater Invisibility", [sarah()]);
      expect(has(storyId, sarah())).toEqual(["Invisible"]);
      until(storyId, sarah());
      expect(hit(storyId, sarah(), walter()).attack).toMatchObject({ mode: "advantage" });
      expect(has(storyId, sarah())).toEqual(["Invisible"]);
      expect(holding(storyId)).toBe("Greater Invisibility");
    });

    it("outside a fight a minute is the story's to tell, as with every spell of a minute", async () => {
      const storyId = await ready();
      expect(cast(storyId, "Greater Invisibility", [sarah()]).gives).toBeUndefined();
      expect(has(storyId, sarah())).toEqual([]);
    });
  });

  describe("Charm Person", () => {
    it("a failed saving throw charms them for an hour, with no fight on", async () => {
      const storyId = await ready();
      const made = cast(storyId, "Charm Person", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "wis", dc: 14, success: false, mode: "normal" });
      expect(made.gives).toEqual([{ what: "charmed", personId: walter(), who: "Walter Brask", by: sam(), source: "Charm Person", until: "fight", minutes: 60, allies: true, cast: true, since: "2026-03-03T19:40" }]);
      expect(has(storyId, walter())).toEqual(["Charmed"]);
      expect(charmersNow(t.world, storyId, walter())).toEqual([sam()]);
      // Held by nobody: it is no spell of Concentration.
      expect(holding(storyId)).toBe("");
    });

    it("a saving throw that succeeds leaves nothing", async () => {
      const storyId = await ready();
      bookDice.d20 = () => 14;
      const made = cast(storyId, "Charm Person", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ success: true });
      expect(made.gives).toBeUndefined();
      expect(has(storyId, walter())).toEqual([]);
      expect(charmersNow(t.world, storyId, walter())).toEqual([]);
    });

    it("with a higher slot it is for one more creature a level", async () => {
      const storyId = await ready();
      expect(refused(() => cast(storyId, "Charm Person", [sarah(), walter()]))).toBe("Charm Person is for one creature with a level 1 spell slot.");
      const made = cast(storyId, "Charm Person", [sarah(), walter()], { slot: 2 });
      expect(made.gives!.map((g) => g.who)).toEqual(["Sarah", "Walter Brask"]);
    });

    it("whoever is charmed cannot attack the charmer, and can attack anyone else", async () => {
      const storyId = await ready();
      cast(storyId, "Charm Person", [walter()]);
      const before = dice(storyId).length;
      expect(refused(() => hit(storyId, walter(), sam()))).toBe(charmedWhy("Walter Brask", "Sam Calloway", "attack them"));
      expect(charmedWhy("Walter Brask", "Sam Calloway", "attack them")).toBe("Walter Brask is Charmed by Sam Calloway, and cannot attack them.");
      expect(dice(storyId)).toHaveLength(before);
      expect(hit(storyId, walter(), sarah()).attack).toMatchObject({ hit: true });
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("nor aim a spell at them that the app rolls an attack, a saving throw or damage for", async () => {
      const storyId = await ready({ casting: casting(["Fire Bolt", "Charm Person", "Bless", "Mage Armor"]) });
      cast(storyId, "Charm Person", [walter()]);
      const his = (name: string, targets: number[]): DiceRoll => castSpell(t.world, storyId, { personId: walter(), spell: name, targets }, quiet);
      expect(refused(() => his("Fire Bolt", [sam()]))).toBe("Walter Brask is Charmed by Sam Calloway, and cannot cast Fire Bolt at them.");
      expect(refused(() => his("Charm Person", [sam()]))).toBe("Walter Brask is Charmed by Sam Calloway, and cannot cast Charm Person at them.");
      // A spell that only helps is no harm, and anyone else can be aimed at.
      expect(his("Mage Armor", [sam()]).cast).toMatchObject({ spell: "Mage Armor" });
      expect(his("Fire Bolt", [sarah()]).cast).toMatchObject({ spell: "Fire Bolt" });
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("nor use a feature of their class that would hurt them", async () => {
      // A Cleric of level 3: Divine Spark deals damage on a failed saving throw, or half on a success.
      const storyId = await ready({ character: { cls: "class:cleric", level: 3, species: null, background: null, choices: { method: "own", scores: plain, subclass: false } } });
      cast(storyId, "Charm Person", [walter()]);
      const spark = (target: number): DiceRoll => useFeature(t.world, storyId, { personId: walter(), action: "divine-spark-harm", target, kind: "Radiant" }, quiet);
      const before = dice(storyId).length;
      expect(refused(() => spark(sam()))).toBe("Walter Brask is Charmed by Sam Calloway, and cannot use Divine Spark to hurt them.");
      expect(dice(storyId)).toHaveLength(before);
      expect(spark(sarah()).use).toMatchObject({ action: "divine-spark-harm" });
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("the caster's own damage ends it", async () => {
      const storyId = await ready();
      cast(storyId, "Charm Person", [walter()]);
      expect(hit(storyId, sam(), walter()).attack).toMatchObject({ hit: true, lays: "Charm Person ends on Walter Brask." });
      expect(dice(storyId).at(-1)!.text).toContain(" Charm Person ends on Walter Brask.");
      expect(has(storyId, walter())).toEqual([]);
      expect(hit(storyId, walter(), sam()).attack).toMatchObject({ hit: true });
      // Undo brings it back.
      t.play.undo(t.world, storyId);
      t.play.undo(t.world, storyId);
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("a miss by the caster ends nothing, and neither does damage set by hand", async () => {
      const storyId = await ready();
      cast(storyId, "Charm Person", [walter()]);
      bookDice.d20 = () => 2;
      expect(hit(storyId, sam(), walter()).attack).toMatchObject({ hit: false });
      expect(dice(storyId).at(-1)!.text).not.toContain("ends on");
      changeHitPoints(t.world, storyId, { personId: walter(), action: "damage", amount: 5 }, quiet);
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("with no fight on, nobody else's damage ends it: sides are a fight's", async () => {
      const storyId = await ready();
      cast(storyId, "Charm Person", [walter()]);
      hit(storyId, sarah(), walter());
      expect(dice(storyId).at(-1)!.text).not.toContain("ends on");
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("in a fight, damage from someone on the caster's side ends it", async () => {
      const storyId = await ready();
      cast(storyId, "Charm Person", [walter()]);
      fight(storyId, "with");
      expect(has(storyId, walter())).toEqual(["Charmed"]);
      until(storyId, sarah());
      hit(storyId, sarah(), walter());
      expect(dice(storyId).at(-1)!.text).toContain(" Charm Person ends on Walter Brask.");
      expect(has(storyId, walter())).toEqual([]);
    });

    it("and from someone on the other side it does not", async () => {
      const storyId = await ready();
      cast(storyId, "Charm Person", [walter()]);
      fight(storyId, "against");
      until(storyId, sarah());
      hit(storyId, sarah(), walter());
      expect(has(storyId, walter())).toEqual(["Charmed"]);
      // It outlasts the fight.
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("someone the caster's side is fighting makes the saving throw with Advantage", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      // A 3 and a 15: with Advantage the 15 counts, and the saving throw succeeds against 14.
      d20s(3, 15);
      const made = cast(storyId, "Charm Person", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ mode: "advantage", dice: [3, 15], success: true });
      expect(made.cast!.results[0]!.save!.because).toContain(foughtWhy("Charm Person", "Sam Calloway"));
      expect(foughtWhy("Charm Person", "Sam Calloway")).toBe("Charm Person: Advantage, since Sam Calloway's side is fighting them.");
      expect(has(storyId, walter())).toEqual([]);
    });

    it("someone on the caster's own side of the fight has no Advantage, and neither has anyone with no fight on", async () => {
      const storyId = await ready();
      expect(cast(storyId, "Charm Person", [walter()]).cast!.results[0]!.save).toMatchObject({ mode: "normal" });
      t.play.undo(t.world, storyId);
      fight(storyId, "with", "with");
      until(storyId, sam());
      const made = cast(storyId, "Charm Person", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ mode: "normal", success: false });
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("charmed in a fight, they are charmed past its end", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      // Both dice low: the saving throw fails even with Advantage.
      d20s(3, 4);
      cast(storyId, "Charm Person", [walter()]);
      expect(has(storyId, walter())).toEqual(["Charmed"]);
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("the app's own turn for them passes the charmer over", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      d20s(3, 4, 10);
      cast(storyId, "Charm Person", [walter()]);
      until(storyId, walter());
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(blows(storyId, walter())).toEqual([sarah()]);
      expect(has(storyId, walter())).toEqual(["Charmed"]);
    });

    it("uncharmed, the same turn goes for the first of the other side", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, walter());
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(blows(storyId, walter())).toEqual([sam()]);
    });

    it("with only the charmer to strike, they strike nobody, and the line says so without naming a condition", async () => {
      const storyId = await ready();
      fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
      until(storyId, sam());
      d20s(3, 4, 10);
      cast(storyId, "Charm Person", [walter()]);
      until(storyId, walter());
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(blows(storyId, walter())).toEqual([]);
      const said = dice(storyId).at(-1)!.text;
      expect(said).toContain(sparesWords("Walter Brask", "Sam Calloway"));
      expect(sparesWords("Walter Brask", "Sam Calloway")).toBe("Walter Brask will not raise a hand against Sam Calloway.");
      expect(said.toLowerCase()).not.toContain("charm");
    });

    it("lasts the hour by the story's clock", async () => {
      const storyId = await ready();
      cast(storyId, "Charm Person", [walter()]);
      scene(storyId, "2026-03-03T20:40");
      expect(has(storyId, walter())).toEqual(["Charmed"]);
      scene(storyId, "2026-03-03T20:41");
      expect(has(storyId, walter())).toEqual([]);
    });

    it("a new scene whose time is told in words ends it, and so does a Short Rest", async () => {
      const storyId = await ready();
      cast(storyId, "Charm Person", [walter()]);
      scene(storyId, "later that night");
      expect(has(storyId, walter())).toEqual([]);
      const other = await ready();
      cast(other, "Charm Person", [walter()]);
      takeRest(t.world, other, { kind: "short", people: [{ personId: sam() }] }, quiet);
      expect(has(other, walter())).toEqual([]);
    });

    it("damage in a later scene still ends it, though that scene's lines are not all read", async () => {
      const storyId = await ready();
      cast(storyId, "Charm Person", [walter()]);
      scene(storyId, "2026-03-03T19:50");
      hit(storyId, sarah(), walter());
      expect(has(storyId, walter())).toEqual(["Charmed"]);
      hit(storyId, sam(), walter());
      expect(has(storyId, walter())).toEqual([]);
      scene(storyId, "2026-03-03T19:55");
      expect(has(storyId, walter())).toEqual([]);
    });

    it("the form says what the app keeps of it", async () => {
      const storyId = await ready();
      const view = castingView(t.world, storyId)
        .find((c) => c.personId === sam())!
        .spells.find((s) => s.name === "Charm Person")!;
      expect(view.keeps).toBe(
        "On a failed saving throw: The target is Charmed for an hour, until whoever did it or someone on their side damages them. It is kept outside a fight too, until a rest as long, the story's clock or the end of its scene is past its time. They make the saving throw with Advantage while Sam Calloway's side is fighting them. While it lasts the app refuses their attacks on Sam Calloway, and a spell or feature of theirs that would harm Sam Calloway.",
      );
      expect(view).toMatchObject({ most: 1, more: true });
    });
  });

  describe("Charm Monster and Animal Friendship", () => {
    it("Charm Monster is played as Charm Person is", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      d20s(3, 4, 10);
      const made = cast(storyId, "Charm Monster", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ mode: "advantage", success: false });
      expect(made.gives).toMatchObject([{ what: "charmed", minutes: 60, allies: true, source: "Charm Monster" }]);
      expect(refused(() => hit(storyId, walter(), sam()))).toBe("Walter Brask is Charmed by Sam Calloway, and cannot attack them.");
    });

    it("Animal Friendship charms for a day, with no Advantage for a fight", async () => {
      // The spell is for a Beast (docs/rulebook.md R128), so his sheet says he is one.
      const storyId = await ready({ kind: "Beast" });
      fight(storyId);
      until(storyId, sam());
      const made = cast(storyId, "Animal Friendship", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ mode: "normal", success: false });
      expect(made.gives).toMatchObject([{ what: "charmed", minutes: 1440, allies: true, source: "Animal Friendship" }]);
      fightDo(t.world, storyId, { do: "end" }, quiet);
      // Through a night's rest and into the next day.
      takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
      scene(storyId, "2026-03-04T19:40");
      expect(has(storyId, walter())).toEqual(["Charmed"]);
      scene(storyId, "2026-03-04T19:41");
      expect(has(storyId, walter())).toEqual([]);
    });

    it("damage from the caster ends Animal Friendship too", async () => {
      const storyId = await ready({ kind: "Beast" });
      cast(storyId, "Animal Friendship", [walter()]);
      // A 10 and 6 to hit: the bolt lands.
      const bolt = cast(storyId, "Fire Bolt", [walter()]);
      expect(bolt.cast!.own).toContain("Animal Friendship ends on Walter Brask.");
      expect(dice(storyId).at(-1)!.text).toContain(" Animal Friendship ends on Walter Brask.");
      expect(has(storyId, walter())).toEqual([]);
    });
  });
});
