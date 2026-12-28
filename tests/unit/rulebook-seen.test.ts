// A spell that is cast at "a creature you can see" (docs/rulebook.md R117): refused at somebody its caster cannot
// see. Its caster is Blinded, the one it is cast at is Invisible or hidden, or a Heavily Obscured area lies between
// them, unless Blindsight or Truesight sees all the same. Every spell of the book that says "you can see" is read
// here, and each of the 56 the app holds to it is held against its own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock, SpellEntry } from "../../src/shared/rulebook.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { SEEN_KEEPS, SEEN_SPELLS, blindedWhy, hidWhy, invisibleWhy, needsSight, unseenSpell } from "../../src/shared/rulebook-sight.ts";
import type { ConditionInput, DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { heldNow } from "../../src/server/rulebook/hold.ts";
import { srd, spellText } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { cannotSee } from "../../src/server/rulebook/sight.ts";
import { lastingNow, stanceNow } from "../../src/server/rulebook/stance.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plain = (s: string): string =>
  s
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "")
    .replace(/\s+/g, " ");
const plainWords = (blocks: readonly RuleBlock[]): string => plain(blocks.map((b) => ("blocks" in b ? plainWords(b.blocks as RuleBlock[]) : "text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : "")).join("\n"));
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spells = book.ofKind("spell") as SpellEntry[];
const textOf = (name: string): string => plain(spellText(spells.find((s) => plain(s.name) === name) ?? fail(`no spell ${name}`)));

/** The 56 spells cast at a creature their caster has to see, each with the book's words for it. */
const SEEN: Record<string, string> = {
  "Sacred Flame": "Flame-like radiance descends on a creature that you can see within range.",
  "Animal Friendship": "Target a Beast that you can see within range.",
  Bane: "Up to three creatures of your choice that you can see within range must",
  "Charm Person": "One Humanoid you can see within range makes a Wisdom saving throw.",
  Command: "You speak a one-word command to a creature you can see within range.",
  "Dissonant Whispers": "One creature of your choice that you can see within range hears",
  "Healing Word": "A creature of your choice that you can see within range regains",
  "Hellish Rebuke": "Reaction, which you take in response to taking damage from a creature that you can see within 60 feet of yourself",
  Hex: "You place a curse on a creature that you can see within range.",
  "Hideous Laughter": "One creature of your choice that you can see within range makes",
  "Hunter's Mark": "You magically mark one creature you can see within range as your quarry.",
  "Magic Missile": "Each dart strikes a creature of your choice that you can see within range.",
  "Animal Messenger": "A Tiny Beast of your choice that you can see within range must",
  "Blindness/Deafness": "One creature that you can see within range must",
  "Enlarge/Reduce": "the spell enlarges or reduces a creature or an object you can see within range",
  Enthrall: "causing creatures of your choice that you can see within range to make",
  "Hold Person": "Choose a Humanoid that you can see within range.",
  Levitate: "One creature or loose object of your choice that you can see within range rises",
  "Mind Spike": "into the mind of one creature you can see within range.",
  "Phantasmal Force": "in the mind of a creature you can see within range.",
  Suggestion: "to one creature you can see within range that",
  Haste: "Choose a willing creature that you can see within range.",
  "Mass Healing Word": "Up to six creatures of your choice that you can see within range regain",
  Banishment: "One creature that you can see within range must",
  Blight: "A creature that you can see within range makes",
  "Charm Monster": "One creature you can see within range makes",
  Compulsion: "Each creature of your choice that you can see within range must",
  "Dominate Beast": "One Beast you can see within range must",
  "Phantasmal Killer": "You tap into the nightmares of a creature you can see within range",
  Polymorph: "You attempt to transform a creature that you can see within range into",
  "Dominate Person": "One Humanoid you can see within range must",
  Geas: "You give a verbal command to a creature that you can see within range,",
  "Hold Monster": "Choose a creature that you can see within range.",
  "Modify Memory": "One creature that you can see within range makes",
  Seeming: "You give an illusory appearance to each creature of your choice that you can see within range.",
  Telekinesis: "you can exert your will on one creature or object that you can see within range,",
  "Chain Lightning": "You launch a lightning bolt toward a target you can see within range.",
  Disintegrate: "You launch a green ray at a target you can see within range.",
  Eyebite: "One creature of your choice within 60 feet of you that you can see must",
  "Flesh to Stone": "You attempt to turn one creature that you can see within range into",
  Harm: "You unleash virulent magic on a creature you can see within range.",
  Heal: "Choose a creature that you can see within range.",
  "Irresistible Dance": "One creature that you can see within range must",
  "Mass Suggestion": "to twelve or fewer creatures you can see within range that",
  "Finger of Death": "You unleash negative energy toward a creature you can see within range.",
  Teleport: "This spell instantly transports you and up to eight willing creatures that you can see within range,",
  "Animal Shapes": "Choose any number of willing creatures that you can see within range.",
  Befuddlement: "You blast the mind of a creature that you can see within range.",
  "Dominate Monster": "One creature you can see within range must",
  Maze: "You banish a creature that you can see within range into",
  "Power Word Stun": "You overwhelm the mind of one creature you can see within range.",
  Imprisonment: "You create a magical restraint to hold a creature that you can see within range.",
  "Mass Heal": "divided as you choose among any number of creatures that you can see within range.",
  "Power Word Heal": "A wave of healing energy washes over one creature you can see within range.",
  "Power Word Kill": "You compel one creature you can see within range to die.",
  "True Polymorph": "Choose one creature or nonmagical object that you can see within range.",
};

/** The other 37 that say "you can see": of what, in the book's words. None is of the creature the spell is cast at. */
const OTHER: Record<string, string> = {
  "Arcane Hand": "in an unoccupied space that you can see within range",
  "Arcane Sword": "to a spot you can see",
  "Black Tentacles": "a 20-foot square on ground that you can see within range",
  Blink: "an unoccupied space of your choice that you can see",
  "Call Lightning": "choose a point you can see under the cloud",
  "Conjure Animals": "in an unoccupied space you can see within range",
  "Conjure Celestial": "For each creature you can see in the Cylinder",
  "Conjure Elemental": "Whenever a creature you can see enters the spirit's space",
  "Conjure Fey": "in an unoccupied space you can see within range",
  "Conjure Woodland Beings": "whenever a creature you can see enters the Emanation",
  Demiplane: "on a flat solid surface that you can see within range",
  "Detect Thoughts": "Target one creature you can see within 30 feet of yourself or one creature within 30 feet of yourself that you detected",
  "Dimension Door": "It can be a place you can see, one you can visualize",
  "Dispel Evil and Good": "As a Magic action, you target one creature you can see within 5 feet of you",
  Earthquake: "Choose a point on the ground that you can see within range",
  Fabricate: "Choose raw materials that you can see within range",
  "Faithful Hound": "in an unoccupied space that you can see within range",
  "Feather Fall": "when you or a creature you can see within 60 feet of you falls",
  "Find Familiar": "you can see through the familiar's eyes",
  "Floating Disk": "in an unoccupied space of your choice that you can see within range",
  Gate: "linking an unoccupied space you can see within range",
  "Giant Insect": "in an unoccupied space you can see within range",
  "Guardian of Faith": "in an unoccupied space that you can see within range",
  "Heat Metal": "Choose a manufactured metal object",
  Knock: "Choose an object that you can see within range",
  "Magic Circle": "centered on a point on the ground that you can see within range",
  "Magic Jar": "any Humanoid within 100 feet of you that you can see",
  "Magic Mouth": "Choose an object that you can see",
  "Major Image": "The image appears at a spot that you can see within range",
  "Mass Cure Wounds": "from a point you can see within range",
  "Meteor Swarm": "at four different points you can see within range",
  "Misty Step": "to an unoccupied space you can see",
  Passwall: "A passage appears at a point that you can see",
  "See Invisibility": "you can see into the Ethereal Plane",
  "Summon Dragon": "in an unoccupied space that you can see within range",
  "Vicious Mockery": "at one creature you can see or hear within range",
  Wish: "in an unoccupied space that you can see on the ground",
};

describe("what the book says", () => {
  it("who cannot be seen: a Blinded looker sees nobody, and the Invisible are not affected by what needs its target seen", () => {
    expect(words("rules-glossary/rules-definitions/blinded-condition")).toContain("You can't see and automatically fail any ability check that requires sight.");
    expect(words("rules-glossary/rules-definitions/invisible-condition")).toContain("You aren't affected by any effect that requires its target to be seen unless the effect's creator can somehow see you.");
    expect(words("rules-glossary/rules-definitions/hide-action")).toContain("On a successful check, you have the Invisible condition while hidden.");
    expect(words("rules-glossary/rules-definitions/heavily-obscured")).toContain("You have the Blinded condition while trying to see something in a Heavily Obscured space.");
  });

  it("who sees all the same: Blindsight a Blinded creature's surroundings and the Invisible, Truesight the Invisible", () => {
    expect(words("rules-glossary/rules-definitions/blindsight")).toContain(
      "Within that range, you can see anything that isn't behind Total Cover even if you have the Blinded condition or are in Darkness. Moreover, in that range, you can see something that has the Invisible condition.",
    );
    const truesight = words("rules-glossary/rules-definitions/truesight");
    expect(truesight).toContain("You see creatures and objects that have the Invisible condition.");
    // Truesight is enhanced vision: it says nothing of a creature that cannot see at all.
    expect(truesight).not.toContain("Blinded");
  });

  it("93 of the book's 339 spells say \"you can see\": 56 of the creature they are cast at, each in its own words, and 37 of something else", () => {
    expect(spells).toHaveLength(339);
    const say = spells.filter((s) => /you can see\b/.test(plain(spellText(s)))).map((s) => plain(s.name));
    expect(say).toHaveLength(93);
    expect(Object.keys(SEEN)).toHaveLength(56);
    expect(Object.keys(OTHER)).toHaveLength(37);
    expect([...Object.keys(SEEN), ...Object.keys(OTHER)].sort()).toEqual([...say].sort());
    for (const [name, sentence] of Object.entries(SEEN)) expect(textOf(name), name).toContain(sentence);
    for (const [name, sentence] of Object.entries(OTHER)) expect(textOf(name), name).toContain(sentence);
    // The app's list is those 56 and no other.
    expect([...SEEN_SPELLS].sort()).toEqual(Object.keys(SEEN).sort());
    for (const name of Object.keys(SEEN)) expect(needsSight(name), name).toBe(true);
    for (const name of Object.keys(OTHER)) expect(needsSight(name), name).toBe(false);
    // The book's own spelling of a name, with its curly apostrophe, is the same spell.
    expect(needsSight("Hunter\u2019s Mark")).toBe(true);
    for (const name of ["Fire Bolt", "Cure Wounds", "Fireball", "Fog Cloud", "Guiding Bolt"]) expect(needsSight(name), name).toBe(false);
  });

  it("a mark moved: Hunter's Mark goes to a creature they can see, and Hex's words name no sight for the move", () => {
    expect(textOf("Hunter's Mark")).toContain("you can take a Bonus Action to move the mark to a new creature you can see within range");
    expect(textOf("Hex")).toContain("you can take a Bonus Action on a later turn to curse a new creature");
    // Vicious Mockery reaches whoever hears it: sight alone does not decide it.
    expect(textOf("Vicious Mockery")).toContain("one creature you can see or hear within range");
  });

  it("its sentences", () => {
    expect(unseenSpell("Hold Person", "Sam cannot see Bo in the fog")).toBe("Hold Person is for somebody its caster can see, and Sam cannot see Bo in the fog.");
    expect(blindedWhy("Sam")).toBe("Sam is Blinded");
    expect(invisibleWhy("Bo")).toBe("Bo is Invisible");
    expect(hidWhy("Bo")).toBe("Bo is hidden");
    expect(SEEN_KEEPS).toBe("It is for somebody its caster can see: not cast at whoever is Invisible, hidden or in fog to them, nor by a caster who is Blinded.");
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
  const person = (id: number) => t.world.getPerson(id)!;
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number, attack = "Fists"): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play", personId: turn(storyId) }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const held = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);
  const slots = (storyId: number, who: number) => castingView(t.world, storyId).find((c) => c.personId === who)!.slots.map((s) => s.left);
  const give = (who: number, name: string) => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };
  const see = (storyId: number, looker: number, seen: number): string | undefined => cannotSee(t.world, storyId, person(looker), person(seen));

  const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 };
  const vitals = (hpMax: number) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const KNOWN = ["Fog Cloud", "Hold Person", "Healing Word", "Command", "Bane", "Magic Missile", "Sacred Flame", "Hex", "Hunter's Mark", "Fire Bolt", "Cure Wounds", "Vicious Mockery", "Bless"];
  const casting = (names: string[] = KNOWN) => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: names.map((name) => ({ name, per: 0, asLevel: 0 })) });
  const ready = async (sheets: { sam?: Record<string, unknown>; sarah?: Record<string, unknown>; walter?: Record<string, unknown>; callum?: Record<string, unknown> } = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...sheets.sam } as never);
    setSheet(t.world, sarah(), { scores, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.sarah } as never);
    setSheet(t.world, walter(), { scores, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.walter } as never);
    setSheet(t.world, callum(), { scores, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.callum } as never);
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
  /** Sam's fog around whoever is named, and a round on it is Sam's turn again. */
  const fogged = async (who: () => number[], sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
    const storyId = await begun(sheets);
    cast(storyId, sam(), "Fog Cloud", who());
    next(storyId);
    until(storyId, sam());
    return storyId;
  };
  /** A refusal spends nothing and writes nothing. */
  const refused = (storyId: number, by: number, name: string, targets: number[], why: string, more: Record<string, unknown> = {}): void => {
    const before = dice(storyId).length;
    const had = slots(storyId, by);
    expect(() => cast(storyId, by, name, targets, more)).toThrow(why);
    expect(dice(storyId)).toHaveLength(before);
    expect(slots(storyId, by)).toEqual(had);
  };
  const HP = "Hold Person is for somebody its caster can see, and ";

  describe("fog between them", () => {
    it("a spell for a creature they can see is not cast into the fog: nothing is spent, and the reason is said", async () => {
      const storyId = await fogged(() => [walter()]);
      expect(see(storyId, sam(), walter())).toBe("Sam Calloway cannot see Walter Brask in the fog");
      refused(storyId, sam(), "Hold Person", [walter()], `${HP}Sam Calloway cannot see Walter Brask in the fog.`);
      refused(storyId, sam(), "Command", [walter()], "Command is for somebody its caster can see, and Sam Calloway cannot see Walter Brask in the fog.", { choice: "Flee" });
      refused(storyId, sam(), "Sacred Flame", [walter()], "Sacred Flame is for somebody its caster can see, and Sam Calloway cannot see Walter Brask in the fog.");
      // Whoever stands outside it is seen as before.
      expect(see(storyId, sam(), callum())).toBeUndefined();
      expect(cast(storyId, sam(), "Hold Person", [callum()]).cast).toMatchObject({ spell: "Hold Person" });
    });

    it("every one of those it is cast at has to be seen: one dart of Magic Missile into the fog refuses the casting", async () => {
      const storyId = await fogged(() => [walter()]);
      refused(storyId, sam(), "Magic Missile", [callum(), walter()], "Magic Missile is for somebody its caster can see, and Sam Calloway cannot see Walter Brask in the fog.");
      refused(storyId, sam(), "Bane", [callum(), walter()], "Bane is for somebody its caster can see, and Sam Calloway cannot see Walter Brask in the fog.");
      expect(cast(storyId, sam(), "Magic Missile", [callum()]).cast).toMatchObject({ spell: "Magic Missile" });
    });

    it("from inside the fog its caster sees nobody outside it, friend or enemy; themselves the app lets them see", async () => {
      const storyId = await fogged(() => [sam()]);
      refused(storyId, sam(), "Healing Word", [sarah()], "Healing Word is for somebody its caster can see, and Sam Calloway cannot see Sarah from inside the fog.");
      refused(storyId, sam(), "Hold Person", [walter()], `${HP}Sam Calloway cannot see Walter Brask from inside the fog.`);
      changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 20 }, quiet);
      expect(see(storyId, sam(), sam())).toBeUndefined();
      expect(cast(storyId, sam(), "Healing Word", [sam()]).cast).toMatchObject({ spell: "Healing Word" });
    });

    it("a spell that asks for no sight is cast all the same: a touch, an attack roll, a spell on a point", async () => {
      const storyId = await fogged(() => [sam()]);
      // Fire Bolt is an attack roll: made, with the fog's two reasons (R116).
      const bolt = cast(storyId, sam(), "Fire Bolt", [walter()]);
      expect(bolt.cast!.results[0]!.attack!.because).toContain("Sam Calloway cannot see Walter Brask from inside the fog: Disadvantage.");
      next(storyId);
      until(storyId, sam());
      // Bless names no sight: "You bless up to three creatures within range."
      expect(textOf("Bless")).toContain("You bless up to three creatures within range.");
      expect(cast(storyId, sam(), "Bless", [sarah()]).cast).toMatchObject({ spell: "Bless" });
    });

    it("Blindsight sees into the fog, and the spell is cast", async () => {
      const storyId = await fogged(() => [walter()], { sam: { features: ["blindsight"] } });
      expect(see(storyId, sam(), walter())).toBeUndefined();
      expect(cast(storyId, sam(), "Hold Person", [walter()]).cast).toMatchObject({ spell: "Hold Person" });
    });
  });

  describe("a Blinded caster", () => {
    it("sees nobody: the spell is refused at friend and enemy, and one that asks for no sight is cast", async () => {
      const storyId = await begun();
      give(sam(), "Blinded");
      expect(see(storyId, sam(), sarah())).toBe("Sam Calloway is Blinded");
      refused(storyId, sam(), "Healing Word", [sarah()], "Healing Word is for somebody its caster can see, and Sam Calloway is Blinded.");
      refused(storyId, sam(), "Hold Person", [walter()], `${HP}Sam Calloway is Blinded.`);
      expect(cast(storyId, sam(), "Bless", [sarah()]).cast).toMatchObject({ spell: "Bless" });
    });

    it("with Blindsight they see all the same", async () => {
      const storyId = await begun({ sam: { features: ["true-senses", "blindsight"] } });
      give(sam(), "Blinded");
      expect(see(storyId, sam(), walter())).toBeUndefined();
      expect(cast(storyId, sam(), "Hold Person", [walter()]).cast).toMatchObject({ spell: "Hold Person" });
    });

    it("Truesight is no help to eyes that see nothing", async () => {
      const storyId = await begun({ sam: { features: ["true-senses"] } });
      give(sam(), "Blinded");
      refused(storyId, sam(), "Hold Person", [walter()], `${HP}Sam Calloway is Blinded.`);
    });

    it("Blindsight of 10 feet reaches whoever is beside them, and nobody farther off", async () => {
      const storyId = await begun({ sam: { features: ["true-senses", "blindsight-close"] } });
      hit(storyId, sam(), walter());
      next(storyId);
      until(storyId, sam());
      give(sam(), "Blinded");
      expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter())).toBe(true);
      expect(see(storyId, sam(), walter())).toBeUndefined();
      expect(see(storyId, sam(), callum())).toBe("Sam Calloway is Blinded");
      refused(storyId, sam(), "Hold Person", [callum()], `${HP}Sam Calloway is Blinded.`);
      expect(cast(storyId, sam(), "Hold Person", [walter()]).cast).toMatchObject({ spell: "Hold Person" });
    });
  });

  describe("somebody Invisible or hidden", () => {
    it("the Invisible are not affected by a spell that needs its target seen", async () => {
      const storyId = await begun();
      give(walter(), "Invisible");
      expect(see(storyId, sam(), walter())).toBe("Walter Brask is Invisible");
      refused(storyId, sam(), "Hold Person", [walter()], `${HP}Walter Brask is Invisible.`);
      refused(storyId, sam(), "Magic Missile", [callum(), walter()], "Magic Missile is for somebody its caster can see, and Walter Brask is Invisible.");
      refused(storyId, sam(), "Hex", [walter()], "Hex is for somebody its caster can see, and Walter Brask is Invisible.", { choice: "Strength" });
      // An attack roll is made all the same, with the condition's own Disadvantage.
      expect(cast(storyId, sam(), "Fire Bolt", [walter()]).cast).toMatchObject({ spell: "Fire Bolt" });
    });

    for (const features of [["true-senses"], ["true-senses", "blindsight"], ["blindsight"]]) {
      it(`${features.join(" and ")} sees the Invisible, and the spell is cast`, async () => {
        const storyId = await begun({ sam: { features } });
        give(walter(), "Invisible");
        expect(see(storyId, sam(), walter())).toBeUndefined();
        expect(cast(storyId, sam(), "Hold Person", [walter()]).cast).toMatchObject({ spell: "Hold Person" });
      });
    }

    it("Blindsight of 10 feet sees the Invisible only beside them", async () => {
      const storyId = await begun({ sam: { features: ["true-senses", "blindsight-close"] } });
      hit(storyId, sam(), walter());
      next(storyId);
      until(storyId, sam());
      give(walter(), "Invisible");
      give(callum(), "Invisible");
      expect(see(storyId, sam(), walter())).toBeUndefined();
      expect(see(storyId, sam(), callum())).toBe("Callum Reyes is Invisible");
    });

    it("whoever hid is Invisible while hidden", async () => {
      const storyId = await begun();
      // Walter's Hide succeeded: the line the app writes for it.
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "x", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use: { what: "Hide", personId: walter(), saves: [{ success: true }] } } as never });
      expect(stanceNow(t.world, storyId).hidden.has(walter())).toBe(true);
      expect(see(storyId, sam(), walter())).toBe("Walter Brask is hidden");
      refused(storyId, sam(), "Hold Person", [walter()], `${HP}Walter Brask is hidden.`);
      expect(see(storyId, sam(), callum())).toBeUndefined();
    });
  });

  describe("a mark moved, and the app's own caster", () => {
    it("Hunter's Mark moves only to a creature its caster can see", async () => {
      const storyId = await begun();
      cast(storyId, sam(), "Hunter's Mark", [callum()]);
      changeHitPoints(t.world, storyId, { action: "damage", personId: callum(), amount: 500 }, quiet);
      next(storyId);
      until(storyId, sam());
      give(walter(), "Invisible");
      refused(storyId, sam(), "Hunter's Mark", [walter()], "Hunter\u2019s Mark is for somebody its caster can see, and Walter Brask is Invisible.", { again: true });
      // To somebody they see it moves as before.
      expect(cast(storyId, sam(), "Hunter's Mark", [sarah()], { again: true }).cast!.moves).toBe(true);
      expect(heldNow(t.world, storyId)).toMatchObject([{ by: sam(), on: [sarah()] }]);
    });

    it("Hex's move names no sight, so the app does not judge it", async () => {
      const storyId = await begun();
      cast(storyId, sam(), "Hex", [callum()], { choice: "Strength" });
      changeHitPoints(t.world, storyId, { action: "damage", personId: callum(), amount: 500 }, quiet);
      next(storyId);
      until(storyId, sam());
      give(walter(), "Invisible");
      expect(cast(storyId, sam(), "Hex", [walter()], { again: true }).cast!.moves).toBe(true);
    });

    it("a spell rolled again chooses nobody anew, and is not asked", async () => {
      const storyId = await begun();
      const first = cast(storyId, sam(), "Hold Person", [walter()]);
      expect(first.cast).toMatchObject({ spell: "Hold Person" });
      next(storyId);
      until(storyId, sam());
      give(walter(), "Invisible");
      expect(see(storyId, sam(), walter())).toBe("Walter Brask is Invisible");
      const had = slots(storyId, sam());
      expect(cast(storyId, sam(), "Hold Person", [walter()], { again: true }).cast).toMatchObject({ spell: "Hold Person", how: "again" });
      expect(slots(storyId, sam())).toEqual(had);
    });

    it("the casting view says which spells are for somebody seen", async () => {
      const storyId = await begun();
      const view = castingView(t.world, storyId).find((c) => c.personId === sam())!;
      const sees = (name: string) => view.spells.find((s) => plain(s.name) === name)!.sees;
      for (const name of ["Hold Person", "Healing Word", "Command", "Bane", "Magic Missile", "Sacred Flame", "Hex", "Hunter's Mark"]) expect(sees(name), name).toBe(true);
      for (const name of ["Fog Cloud", "Fire Bolt", "Cure Wounds", "Vicious Mockery", "Bless"]) expect(sees(name), name).toBeUndefined();
    });

    it("the app's own caster does not cast such a spell at somebody they cannot see: they strike instead", async () => {
      const spells = { casting: casting(["Sacred Flame"]) };
      const open = await begun({ walter: spells });
      until(open, walter());
      const before = dice(open).length;
      play(open);
      expect(dice(open).slice(before).some((l) => l.dice.cast?.spell === "Sacred Flame")).toBe(true);

      const fog = await begun({ walter: spells });
      cast(fog, sam(), "Fog Cloud", [sam(), sarah()]);
      until(fog, walter());
      const from = dice(fog).length;
      play(fog);
      const lines = dice(fog).slice(from);
      expect(lines.some((l) => l.dice.cast)).toBe(false);
      expect(lines.some((l) => l.dice.attack?.personId === walter())).toBe(true);
    });
  });

  it("in a world played the Light way nothing is asked, and outside a fight the Blinded and the Invisible count the same", async () => {
    const storyId = await ready();
    give(walter(), "Invisible");
    expect(see(storyId, sam(), walter())).toBe("Walter Brask is Invisible");
    refused(storyId, sam(), "Hold Person", [walter()], `${HP}Walter Brask is Invisible.`);
    setSetting(t.world, { mode: "light" });
    expect(see(storyId, sam(), walter())).toBeUndefined();
  });
});
