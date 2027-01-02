// A Heavily Obscured area (docs/rulebook.md R116): Fog Cloud, the cloud of Stinking Cloud, and the Darkness spell.
// Nobody sees whoever stands in one, and whoever stands in one sees nobody; an attack roll, a shot with an enemy
// beside them, an Opportunity Attack and a Reaction for somebody seen each follow from that, and Blindsight,
// Truesight, Devil's Sight and Immunity to the Blinded condition see where the book says they do. Every rule is held
// against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import { areaOf, leavesWords, walkInFeet } from "../../src/shared/rulebook-area.ts";
import { PLAIN_ATTACK, planAttack, type Attack } from "../../src/shared/rulebook-attack.ts";
import { BLINDSIGHT_FAR, featureOf, featuresFromStatBlock, readFeatures } from "../../src/shared/rulebook-features.ts";
import { readConditions } from "../../src/shared/rulebook-full.ts";
import { givenWords, type Given } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { shapedSheet } from "../../src/shared/rulebook-shape.ts";
import { formFromStatBlock, sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { NO_SIGHT, OBSCURED, hiddenKeeps, hiddenWords, hidesKeeps, hidesWords, isObscured, noOpening, noOpeningAsked, obscuring, unseenAttackerWhy, unseenIn, unseenTargetWhy, unseenWhy, type Sight } from "../../src/shared/rulebook-sight.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { ConditionInput, DiceRoll, PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, checkSheet, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { sightOf, unseenNow } from "../../src/server/rulebook/sight.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
/** A section's words, with those of a box set into it ("Unseen Attackers and Targets"). */
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("blocks" in b ? plainWords(b.blocks as RuleBlock[]) : "text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const creatures = book.ofKind("creature") as CreatureEntry[];
const creature = (name: string): CreatureEntry => creatures.find((c) => c.name === name) ?? fail(`no stat block ${name}`);
const sensesOf = (c: CreatureEntry): string => c.fields.Senses ?? "";
const featuresOf = (name: string): readonly string[] => sheetFromStatBlock(creature(name), book.entry(creature(name).id)?.statBlock ?? undefined).sheet.features ?? [];

const FC = "Fog Cloud";
const SC = "Stinking Cloud";
const DARK = "Darkness";

describe("what the book says", () => {
  it("Heavily Obscured: whoever looks into such a space is Blinded for it, and the space is opaque", () => {
    expect(words("rules-glossary/rules-definitions/heavily-obscured")).toContain("You have the Blinded condition while trying to see something in a Heavily Obscured space.");
    expect(words("playing-the-game/exploration/vision-and-light/obscured-areas")).toContain("A Heavily Obscured area—such as an area with Darkness, heavy fog, or dense foliage—is opaque. You have the Blinded condition (see “Rules Glossary”) when trying to see something there.");
    expect(words("rules-glossary/rules-definitions/darkness")).toContain("An area of Darkness is Heavily Obscured.");
    expect(words("rules-glossary/rules-definitions/blinded-condition")).toContain("You can't see and automatically fail any ability check that requires sight.");
  });

  it("the four spells whose area is Heavily Obscured, each in its own words", () => {
    expect(spell("spell:fog-cloud")).toContain("You create a 20-foot-radius Sphere of fog centered on a point within range. The Sphere is Heavily Obscured.");
    expect(spell("spell:fog-cloud")).toContain("The fog's radius increases by 20 feet for each spell slot level above 1.");
    expect(spell("spell:stinking-cloud")).toContain("The cloud is Heavily Obscured.");
    expect(spell("spell:darkness")).toContain("For the duration, magical Darkness spreads from a point within range and fills a 15-foot-radius Sphere. Darkvision can't see through it, and nonmagical light can't illuminate it.");
    // Sleet Storm came with docs/rulebook.md R118.
    expect(spell("spell:sleet-storm")).toContain("The area is Heavily Obscured, and exposed flames in the area are doused.");
    // And what is no spell: a Darkmantle's (rulebook-veils.test.ts), and an octopus's ink (rulebook-ink.test.ts).
    expect(Object.keys(OBSCURED).filter((name) => name !== "Darkness Aura" && name !== "Ink Cloud").sort()).toEqual([DARK, FC, "Sleet Storm", SC]);
    expect(OBSCURED[DARK]).toEqual({ dark: true });
    expect(OBSCURED[FC]).toEqual({});
    expect(OBSCURED[SC]).toEqual({});
    expect(OBSCURED["Sleet Storm"]).toEqual({});
    expect(isObscured("Web")).toBe(false);
    // Web's own area is only Lightly Obscured, which hides nobody.
    expect(spell("spell:web")).toContain("the area within them is Lightly Obscured");
    // Neither the fog nor the Darkness asks a saving throw or is Difficult Terrain.
    for (const id of ["spell:fog-cloud", "spell:darkness"]) {
      expect(spell(id)).not.toContain("saving throw");
      expect(spell(id)).not.toContain("Difficult Terrain");
    }
    expect(SPELL_LEAVES[FC]).toEqual({ on: "target", area: true, leaves: [{ what: "within", until: "fight", out: 20, outMore: 20, flat: true }] });
    expect(SPELL_LEAVES[DARK]).toEqual({ on: "target", area: true, leaves: [{ what: "within", until: "fight", out: 15, flat: true }] });
    // Both are held, and for longer than a fight's minute.
    expect(book.entry("spell:fog-cloud")!.entry).toMatchObject({ level: 1, concentration: true, duration: "Concentration, up to 1 hour" });
    expect(book.entry("spell:darkness")!.entry).toMatchObject({ level: 2, concentration: true, duration: "Concentration, up to 10 minutes" });
  });

  it("an attack roll at a target they cannot see has Disadvantage, and one at somebody who cannot see them Advantage", () => {
    const said = words("playing-the-game/combat/making-an-attack");
    expect(said).toContain("When you make an attack roll against a target you can't see, you have Disadvantage on the roll.");
    expect(said).toContain("When a creature can't see you, you have Advantage on attack rolls against it.");
    // The two together are one die, however many reasons there are for each.
    const together = words("playing-the-game/d20-tests/advantage-disadvantage/they-dont-stack");
    expect(together).toContain("If circumstances cause a roll to have both Advantage and Disadvantage, the roll has neither of them, and you roll one d20.");
    expect(together).toContain("This is true even if multiple circumstances impose Disadvantage and only one grants Advantage or vice versa.");
  });

  it("what else asks to see somebody: an Opportunity Attack, a shot with an enemy beside them, Uncanny Dodge and Cutting Words", () => {
    expect(words("rules-glossary/rules-definitions/opportunity-attacks")).toContain("You can make an Opportunity Attack when a creature that you can see leaves your reach");
    expect(words("playing-the-game/combat/ranged-attacks/ranged-attacks-in-close-combat")).toContain("you have Disadvantage on the roll if you are within 5 feet of an enemy who can see you and doesn't have the Incapacitated condition");
    expect(words("classes/rogue/rogue-class-features/level-5-uncanny-dodge")).toContain("When an attacker that you can see hits you with an attack roll, you can take a Reaction to halve the attack's damage against you");
    expect(words("classes/bard/bard-subclass-college-of-lore/level-3-cutting-words")).toContain("When a creature that you can see within 60 feet of yourself makes a damage roll or succeeds on an ability check or attack roll");
  });

  it("who sees all the same: Blindsight anywhere, Truesight and Devil's Sight in Darkness, and whoever cannot be Blinded", () => {
    expect(words("rules-glossary/rules-definitions/blindsight")).toContain("Within that range, you can see anything that isn't behind Total Cover even if you have the Blinded condition or are in Darkness.");
    const truesight = words("rules-glossary/rules-definitions/truesight");
    expect(truesight).toContain("Darkness. You can see in normal and magical Darkness.");
    // Truesight names what it pierces, and fog is none of it.
    expect(truesight).not.toMatch(/fog|Obscured/i);
    const devils = words("classes/warlock/eldritch-invocation-options/devils-sight");
    expect(devils).toContain("You can see normally in Dim Light and Darkness—both magical and nonmagical—within 120 feet of yourself.");
    expect(devils).not.toMatch(/fog|Obscured/i);
    expect(words("rules-glossary/rules-definitions/immunity")).toContain("If you have Immunity to a damage type or a condition, it doesn't affect you in any way.");
  });

  it("82 of the book's 336 stat blocks have Blindsight, to 10, 30, 60 or 120 feet; 17 have Truesight, and none has both", () => {
    expect(creatures).toHaveLength(336);
    const reach = (c: CreatureEntry): number => Number(/\bBlindsight (\d+) ft/.exec(sensesOf(c))?.[1] ?? 0);
    const blind = creatures.filter((c) => reach(c) > 0);
    expect(blind).toHaveLength(82);
    const by = (feet: number): number => blind.filter((c) => reach(c) === feet).length;
    expect([by(10), by(30), by(60), by(120)]).toEqual([21, 23, 34, 4]);
    const tru = creatures.filter((c) => /\bTruesight\b/.test(sensesOf(c)));
    expect(tru).toHaveLength(17);
    expect(tru.filter((c) => reach(c) > 0)).toEqual([]);
    // The sheet a stat block fills has the sense ticked: the shortest as one for whoever is within reach.
    expect(BLINDSIGHT_FAR).toBe(30);
    for (const c of blind) {
      const features = sheetFromStatBlock(c, book.entry(c.id)?.statBlock ?? undefined).sheet.features ?? [];
      expect(features, c.name).toContain(reach(c) >= 30 ? "blindsight" : "blindsight-close");
      expect(features, c.name).not.toContain(reach(c) >= 30 ? "blindsight-close" : "blindsight");
      expect(features, c.name).toContain("true-senses");
    }
    for (const c of tru) {
      const features = sheetFromStatBlock(c, book.entry(c.id)?.statBlock ?? undefined).sheet.features ?? [];
      expect(features, c.name).toContain("true-senses");
      expect(features.filter((f) => f.startsWith("blindsight")), c.name).toEqual([]);
    }
    expect(sensesOf(creature("Gray Ooze"))).toBe("Blindsight 60 ft.; Passive Perception 8");
    expect(featuresOf("Gray Ooze")).toEqual(["corrosive", "true-senses", "blindsight"]);
    expect(sensesOf(creature("Giant Wolf Spider"))).toBe("Blindsight 10 ft., Darkvision 60 ft.; Passive Perception 13");
    expect(featuresOf("Giant Wolf Spider")).toEqual(["true-senses", "blindsight-close"]);
    expect(featuresOf("Giant Bat")).toEqual(["true-senses", "blindsight"]);
    expect(featuresOf("Skeleton")).toEqual([]);
  });

  it("a Beast's form sees as the Beast does: the Blindsight of its stat block comes with the form", () => {
    expect(words("classes/druid/druid-class-features/level-2-wild-shape")).toContain("Your game statistics are replaced by the Beast's stat block");
    const own = checkSheet({ vitals: { hpMax: 20, ac: 12, speed: 30, initiative: 1 } });
    const form = (name: string) => formFromStatBlock(creature(name), book.entry(creature(name).id)!.statBlock);
    expect(shapedSheet(own, form("Giant Wolf Spider")).features).toEqual(["true-senses", "blindsight-close"]);
    expect(shapedSheet(own, form("Giant Bat")).features).toEqual(["true-senses", "blindsight"]);
    expect(shapedSheet(own, form("Wolf")).features ?? []).not.toContain("blindsight");
  });

  it("seven stat blocks cannot be Blinded, and three of them have no Blindsight", () => {
    const immune = creatures.filter((c) => readConditions(c.fields.Immunities ?? "").keys.includes("blinded"));
    expect(immune.map((c) => c.name).sort()).toEqual(["Death Dog", "Ettin", "Gelatinous Cube", "Gray Ooze", "Hydra", "Shrieker Fungus", "Violet Fungus"]);
    expect(immune.filter((c) => !/Blindsight/.test(sensesOf(c))).map((c) => c.name).sort()).toEqual(["Death Dog", "Ettin", "Hydra"]);
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const cy = 3;
  const within = (who: number, source: string, by = ann): Given => ({ what: "within", personId: who, who: `P${who}`, by, source, until: "fight", out: 20, flat: true, cast: true, spell: source });
  const sight = (more: Partial<Sight> = {}): Sight => ({ ...NO_SIGHT, ...more });

  it("nobody sees whoever stands in it, and whoever stands in it sees nobody", () => {
    const on = [within(bo, FC)];
    expect(obscuring(on, bo)).toEqual(on);
    expect(obscuring(on, ann)).toEqual([]);
    // From outside in, and from inside out.
    expect(unseenIn(on, ann, bo, sight(), false)).toEqual({ source: FC, inside: "seen" });
    expect(unseenIn(on, bo, ann, sight(), false)).toEqual({ source: FC, inside: "looker" });
    // Two who stand outside it see each other, and so do two where there is none.
    expect(unseenIn(on, ann, cy, sight(), false)).toBeUndefined();
    expect(unseenIn([], ann, bo, sight(), false)).toBeUndefined();
    // Two in the same fog do not see each other, close as they are.
    const both = [within(bo, FC), within(cy, FC)];
    expect(unseenIn(both, bo, cy, sight(), true)).toEqual({ source: FC, inside: "seen" });
    expect(unseenIn(both, cy, bo, sight(), true)).toEqual({ source: FC, inside: "seen" });
    // The webs hide nobody.
    expect(unseenIn([within(bo, "Web")], ann, bo, sight(), false)).toBeUndefined();
    expect(obscuring([within(bo, "Web")], bo)).toEqual([]);
  });

  it("Blindsight sees in all three; one of 10 feet only whoever is within reach", () => {
    for (const source of [FC, SC, DARK]) {
      const on = [within(bo, source)];
      expect(unseenIn(on, ann, bo, sight({ all: true }), false), source).toBeUndefined();
      expect(unseenIn(on, bo, ann, sight({ all: true }), false), source).toBeUndefined();
      expect(unseenIn(on, ann, bo, sight({ close: true }), true), source).toBeUndefined();
      expect(unseenIn(on, ann, bo, sight({ close: true }), false), source).toEqual({ source, inside: "seen" });
    }
  });

  it("Truesight and Devil's Sight see in the Darkness, and not in fog", () => {
    expect(unseenIn([within(bo, DARK)], ann, bo, sight({ dark: true }), false)).toBeUndefined();
    expect(unseenIn([within(bo, DARK)], bo, ann, sight({ dark: true }), false)).toBeUndefined();
    expect(unseenIn([within(bo, FC)], ann, bo, sight({ dark: true }), false)).toEqual({ source: FC, inside: "seen" });
    expect(unseenIn([within(bo, SC)], bo, ann, sight({ dark: true }), false)).toEqual({ source: SC, inside: "looker" });
    // In the Darkness and in fog at once, the fog still hides them.
    expect(unseenIn([within(bo, DARK), within(bo, FC)], ann, bo, sight({ dark: true }), false)).toEqual({ source: FC, inside: "seen" });
  });

  it("its sentences", () => {
    expect(areaOf(FC)).toBe("the fog");
    expect(areaOf(DARK)).toBe("the darkness");
    expect(unseenWhy("Ann", "Bo", { source: FC, inside: "seen" })).toBe("Ann cannot see Bo in the fog");
    expect(unseenWhy("Bo", "Ann", { source: FC, inside: "looker" })).toBe("Bo cannot see Ann from inside the fog");
    expect(unseenTargetWhy("Ann", "Bo", { source: DARK, inside: "seen" })).toBe("Ann cannot see Bo in the darkness: Disadvantage.");
    expect(unseenAttackerWhy("Ann", "Bo", { source: SC, inside: "looker" })).toBe("Bo cannot see Ann from inside the cloud: Advantage.");
    expect(noOpening("Bo", "Ann", { source: FC, inside: "seen" })).toBe("Bo cannot see Ann in the fog, and makes no Opportunity Attack.");
    expect(noOpeningAsked("Bo", "Ann", { source: FC, inside: "seen" })).toBe("Bo cannot see Ann in the fog, and an Opportunity Attack is for someone they can see leave.");
    expect(hidesWords(FC)).toBe("The fog is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.");
    expect(hiddenWords([], FC)).toBe("Nobody stands in the fog.");
    expect(hiddenWords(["Bo"], DARK)).toBe("The darkness is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.");
    expect(hiddenWords(["Bo", "Cy"], FC)).toBe("The fog is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.");
  });

  it("what a casting leaves on whoever it was cast around: where they stand, and the way out, which a higher spell slot makes longer for the fog", () => {
    const to = { personId: bo, who: "Bo", speed: 30 };
    const fog = (above = 0): Given[] => givenFrom(SPELL_LEAVES[FC]!.leaves, to, ann, FC, undefined, { held: true, dc: 13, above });
    expect(fog()).toEqual([{ what: "within", personId: bo, who: "Bo", by: ann, source: FC, until: "fight", out: 20, flat: true, cast: true, spell: FC }]);
    // "The fog's radius increases by 20 feet for each spell slot level above 1."
    expect(fog(1)[0]!.out).toBe(40);
    expect(fog(2)[0]!.out).toBe(60);
    const dark = (above = 0): Given[] => givenFrom(SPELL_LEAVES[DARK]!.leaves, to, ann, DARK, undefined, { held: true, dc: 13, above });
    expect(dark()).toEqual([{ what: "within", personId: bo, who: "Bo", by: ann, source: DARK, until: "fight", out: 15, flat: true, cast: true, spell: DARK }]);
    expect(dark(3)).toEqual(dark());
    expect(givenWords(fog()[0]!)).toBe("Bo stands in the fog while Fog Cloud is held: 20 feet of movement to get out. Nobody sees them there, and they see nobody.");
    expect(givenWords(dark()[0]!)).toBe("Bo stands in the darkness while Darkness is held: 15 feet of movement to get out. Nobody sees them there, and they see nobody.");
    expect(givenShort(fog()[0]!)).toBe("in the fog");
    expect(givenShort(dark()[0]!)).toBe("in the darkness");
    // A blow that reaches 5 feet walks 15 feet into the fog and 10 into the Darkness: neither is Difficult Terrain.
    expect(walkInFeet(20, 5, true)).toBe(15);
    expect(walkInFeet(15, 5, true)).toBe(10);
    expect(leavesWords("Bo", FC, 20, false, true)).toBe("Bo gets out of the fog: 20 feet of movement.");
  });

  it("the form says it before the spell is cast", () => {
    const fog =
      "Whoever it is cast around stands in the fog while Fog Cloud is held. Nobody sees who stands in the fog, and whoever stands in it sees nobody: an attack roll has Disadvantage against a target its maker cannot see and Advantage against one who cannot see its maker, and nobody makes an Opportunity Attack at somebody they cannot see. Blindsight sees there all the same. Getting out takes 20 feet of movement, and 20 more for each spell slot level above the spell's own.";
    expect(spellKeeps(FC, "Ann", true)).toBe(fog);
    expect(hiddenKeeps(FC, 20, true, 20)).toBe(fog);
    const dark =
      "Whoever it is cast around stands in the darkness while Darkness is held. Nobody sees who stands in the darkness, and whoever stands in it sees nobody: an attack roll has Disadvantage against a target its maker cannot see and Advantage against one who cannot see its maker, and nobody makes an Opportunity Attack at somebody they cannot see. Blindsight sees there all the same, and so do Truesight and Devil's Sight. Getting out takes 15 feet of movement.";
    expect(spellKeeps(DARK, "Ann", true)).toBe(dark);
    // Stinking Cloud says it after what its saving throw does.
    expect(spellKeeps(SC, "Ann", true).endsWith(` ${hidesKeeps(SC)}`)).toBe(true);
    expect(hidesKeeps(SC)).toBe(
      "Nobody sees who stands in the cloud, and whoever stands in it sees nobody: an attack roll has Disadvantage against a target its maker cannot see and Advantage against one who cannot see its maker, and nobody makes an Opportunity Attack at somebody they cannot see. Blindsight sees there all the same.",
    );
    // Web's form says nothing of the kind.
    expect(spellKeeps("Web", "Ann", true)).not.toContain("sees");
  });

  it("an attack roll: Disadvantage at a target unseen, Advantage at one who does not see them, and one die where both are so", () => {
    const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
    const bow: Attack = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" }], rider: "" };
    const melee = { ...PLAIN_ATTACK, how: "melee" as const, close: true };
    const cannot = "Ann cannot see Bo in the fog: Disadvantage.";
    const unseen = "Bo cannot see Ann from inside the fog: Advantage.";
    expect(planAttack(sword, [], [], 12, melee).mode).toBe("normal");
    const worse = planAttack(sword, [], [], 12, melee, { unseenTarget: cannot });
    expect(worse).toMatchObject({ mode: "disadvantage", because: [cannot] });
    const better = planAttack(sword, [], [], 12, melee, { unseenAttacker: unseen });
    expect(better).toMatchObject({ mode: "advantage", because: [unseen] });
    const both = planAttack(sword, [], [], 12, melee, { unseenTarget: cannot, unseenAttacker: unseen });
    expect(both).toMatchObject({ mode: "normal", because: [cannot, unseen, "Advantage and Disadvantage cancel: one die."] });
    // Whatever else leans the roll is cancelled with them: three reasons for Advantage and one for Disadvantage are one die.
    expect(planAttack(sword, [], ["Restrained", "Stunned"], 12, melee, { unseenTarget: cannot, unseenAttacker: unseen }).mode).toBe("normal");
    // A shot beside an enemy who cannot see them is not hindered by that enemy.
    const beside = { ...PLAIN_ATTACK, how: "ranged" as const, close: true };
    expect(planAttack(bow, [], [], 12, beside).because).toContain("A ranged attack with an enemy within 5 feet: Disadvantage.");
    expect(planAttack(bow, [], [], 12, beside, { unseenAttacker: unseen })).toMatchObject({ mode: "advantage", because: [unseen] });
    // Nothing has Advantage against a Rogue who is Elusive, seen or not; the Disadvantage stays.
    expect(planAttack(sword, [], [], 12, melee, { unseenTarget: cannot, unseenAttacker: unseen, targetFeatures: ["elusive"] }).mode).toBe("disadvantage");
  });

  it("the two senses a sheet can have ticked for it", () => {
    expect(featureOf("blindsight")).toMatchObject({ name: "Blindsight (30 feet or more)", section: "rules-glossary/rules-definitions/blindsight", full: true });
    expect(featureOf("blindsight-close")).toMatchObject({ name: "Blindsight (10 feet)", section: "rules-glossary/rules-definitions/blindsight", full: true });
    expect(featuresFromStatBlock(null, "Blindsight 10 ft., Darkvision 60 ft.; Passive Perception 13")).toEqual(["true-senses", "blindsight-close"]);
    expect(featuresFromStatBlock(null, "Blindsight 30 ft.; Passive Perception 6")).toEqual(["true-senses", "blindsight"]);
    expect(featuresFromStatBlock(null, "Blindsight 120 ft.; Passive Perception 11")).toEqual(["true-senses", "blindsight"]);
    expect(featuresFromStatBlock(null, "Truesight 120 ft.; Passive Perception 16")).toEqual(["true-senses"]);
    expect(featuresFromStatBlock(null, "Darkvision 60 ft.; Passive Perception 12")).toEqual([]);
    expect(readFeatures(["blindsight-close", "blindsight"])).toEqual({ features: ["blindsight", "blindsight-close"] });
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
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number, attack = "Fists", more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, ...more }, quiet);
  const shoot = (storyId: number, by: number, at: number, more: Record<string, unknown> = {}): DiceRoll => hit(storyId, by, at, "Sling", { how: "ranged", ...more });
  const leave = (storyId: number, who: number, more: Record<string, unknown> = {}): DiceRoll => grab(t.world, storyId, { personId: who, targetId: who, does: "leave", ...more }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play", personId: turn(storyId) }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const near = (storyId: number, who: number): number[] => [...(stanceNow(t.world, storyId).near.get(who) ?? [])];
  const held = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);
  const holding = (storyId: number, who: number): string => castingView(t.world, storyId).find((c) => c.personId === who)?.holding ?? "";
  const give = (who: number, name: string) => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [FC, DARK, SC, "Web", "Fire Bolt"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit, for 1d4 + 2 = 4. Every other
   * die is a 2.
   */
  const ready = async (sheets: { sam?: Record<string, unknown>; sarah?: Record<string, unknown>; walter?: Record<string, unknown>; callum?: Record<string, unknown> } = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, sling], casting: casting(), ...sheets.sam } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, sling], ...sheets.sarah } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, sling], ...sheets.walter } as never);
    setSheet(t.world, callum(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, sling], ...sheets.callum } as never);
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
  /** Sam's spell, cast around whoever is named, and then it is Sarah's turn. */
  const hidden = async (name: string, who: () => number[], sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
    const storyId = await begun(sheets);
    cast(storyId, sam(), name, who());
    next(storyId);
    expect(turn(storyId)).toBe(sarah());
    return storyId;
  };
  const FOG_IN = (looker: string, seen: string, area = "the fog"): string => `${looker} cannot see ${seen} in ${area}`;
  const FOG_OUT = (looker: string, seen: string, area = "the fog"): string => `${looker} cannot see ${seen} from inside ${area}`;
  const CANCEL = "Advantage and Disadvantage cancel: one die.";

  describe("the casting", () => {
    it("Fog Cloud asks no saving throw: whoever is named stands in the fog, and the line says what the fog does", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), FC, [walter(), callum()]);
      expect(made.cast!.results.map((r) => r.save)).toEqual([undefined, undefined]);
      expect(made.gives).toEqual([
        { what: "within", personId: walter(), who: "Walter Brask", by: sam(), source: FC, until: "fight", out: 20, flat: true, cast: true, spell: FC },
        { what: "within", personId: callum(), who: "Callum Reyes", by: sam(), source: FC, until: "fight", out: 20, flat: true, cast: true, spell: FC },
      ]);
      expect(made.cast!.own).toContain("The fog is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.");
      expect(holding(storyId, sam())).toBe(FC);
      expect(left(storyId, sam()).actions).toBe(0);
    });

    it("cast around nobody, nobody stands in it; and its caster can stand in it themselves", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), FC, []);
      expect(made.gives ?? []).toEqual([]);
      expect(made.cast!.own).toContain("Nobody stands in the fog.");
      const other = await begun();
      const own = cast(other, sam(), FC, [sam(), sarah()]);
      expect(own.gives).toMatchObject([
        { what: "within", personId: sam(), source: FC },
        { what: "within", personId: sarah(), source: FC },
      ]);
    });

    it("a higher spell slot makes the fog wider: 20 feet more to walk for each level above the first", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), FC, [walter()], { slot: 3 });
      expect(made.gives).toMatchObject([{ what: "within", personId: walter(), out: 60 }]);
    });

    it("Darkness is cast the same way, with 15 feet to its edge", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), DARK, [walter()]);
      expect(made.gives).toEqual([{ what: "within", personId: walter(), who: "Walter Brask", by: sam(), source: DARK, until: "fight", out: 15, flat: true, cast: true, spell: DARK }]);
      expect(made.cast!.own).toContain("The darkness is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.");
    });

    it("Stinking Cloud's casting says its cloud hides them as well", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SC, [walter()]);
      expect(made.cast!.own).toContain("Walter Brask stands in the cloud: a Constitution saving throw as each of their turns begins there.");
      expect(made.cast!.own).toContain("The cloud is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.");
      // Web's says nothing of the kind.
      const other = await begun();
      expect((cast(other, sam(), "Web", [walter()]).cast!.own ?? []).join(" ")).not.toContain("Heavily Obscured");
    });

    it("when its caster's Concentration ends, so does the fog", async () => {
      const storyId = await begun();
      cast(storyId, sam(), FC, [walter()]);
      expect(held(storyId, walter()).map((g) => g.what)).toEqual(["within"]);
      until(storyId, sarah());
      until(storyId, sam());
      cast(storyId, sam(), "Web", [callum()]);
      expect(holding(storyId, sam())).toBe("Web");
      expect(held(storyId, walter())).toEqual([]);
      expect(unseenNow(t.world, storyId, sarah(), walter())).toBeUndefined();
    });
  });

  describe("an attack roll", () => {
    it("a shot into the fog: its maker cannot see the target, the target cannot see its maker, and the two come to one die", async () => {
      const storyId = await hidden(FC, () => [walter()]);
      const shot = shoot(storyId, sarah(), walter());
      expect(shot.attack!.because).toContain(`${FOG_IN("Sarah", "Walter Brask")}: Disadvantage.`);
      expect(shot.attack!.because).toContain(`${FOG_OUT("Walter Brask", "Sarah")}: Advantage.`);
      expect(shot.attack!.because).toContain(CANCEL);
      expect(shot.attack).toMatchObject({ mode: "normal", hit: true });
      // A shot at somebody who stands outside it is as it was.
      const other = await hidden(FC, () => [walter()]);
      const plainly = shoot(other, sarah(), callum());
      expect(plainly.attack!.because.join(" ")).not.toContain("cannot see");
      expect(plainly.attack!.mode).toBe("normal");
    });

    it("whatever else leans the roll is cancelled with it: a target on the ground gives a shot from afar no Disadvantage in the fog", async () => {
      const storyId = await hidden(FC, () => [walter()]);
      give(walter(), "Prone");
      const shot = shoot(storyId, sarah(), walter());
      expect(shot.attack!.because).toContain("The target is on the ground and more than 5 feet away: Disadvantage.");
      expect(shot.attack!.because).toContain(CANCEL);
      expect(shot.attack!.mode).toBe("normal");
    });

    it("a blow by hand takes them into the fog after the target, and neither sees the other there", async () => {
      const storyId = await hidden(FC, () => [walter()]);
      const blow = hit(storyId, sarah(), walter());
      expect(held(storyId, sarah())).toMatchObject([{ what: "within", source: FC, out: 15, flat: true }]);
      expect(left(storyId, sarah())).toMatchObject({ feet: 15 });
      expect(blow.attack!.because).toContain(`${FOG_IN("Sarah", "Walter Brask")}: Disadvantage.`);
      expect(blow.attack!.because).toContain(`${FOG_IN("Walter Brask", "Sarah")}: Advantage.`);
      expect(blow.attack!.mode).toBe("normal");
    });

    it("from inside the fog out: the same two reasons, the other way about", async () => {
      const storyId = await hidden(FC, () => [sarah()]);
      const shot = shoot(storyId, sarah(), walter());
      expect(shot.attack!.because).toContain(`${FOG_OUT("Sarah", "Walter Brask")}: Disadvantage.`);
      expect(shot.attack!.because).toContain(`${FOG_IN("Walter Brask", "Sarah")}: Advantage.`);
      expect(shot.attack!.mode).toBe("normal");
    });

    it("the other side's own blows are rolled the same way", async () => {
      const storyId = await hidden(FC, () => [sarah()]);
      until(storyId, walter());
      const blow = shoot(storyId, walter(), sarah());
      expect(blow.attack!.because).toContain(`${FOG_IN("Walter Brask", "Sarah")}: Disadvantage.`);
      expect(blow.attack!.because).toContain(`${FOG_OUT("Sarah", "Walter Brask")}: Advantage.`);
      expect(blow.attack!.mode).toBe("normal");
    });

    it("a spell's attack roll is an attack roll", async () => {
      const storyId = await hidden(FC, () => [walter()]);
      until(storyId, sam());
      const bolt = cast(storyId, sam(), "Fire Bolt", [walter()]);
      const because = bolt.cast!.results[0]!.attack!.because;
      expect(because).toContain(`${FOG_IN("Sam Calloway", "Walter Brask")}: Disadvantage.`);
      expect(because).toContain(`${FOG_OUT("Walter Brask", "Sam Calloway")}: Advantage.`);
      expect(bolt.cast!.results[0]!.attack!.mode).toBe("normal");
    });

    it("the Darkness and the cloud of Stinking Cloud do the same", async () => {
      const dark = await hidden(DARK, () => [walter()]);
      const first = shoot(dark, sarah(), walter());
      expect(first.attack!.because).toContain(`${FOG_IN("Sarah", "Walter Brask", "the darkness")}: Disadvantage.`);
      expect(first.attack!.because).toContain(`${FOG_OUT("Walter Brask", "Sarah", "the darkness")}: Advantage.`);
      const cloud = await hidden(SC, () => [walter()]);
      const second = shoot(cloud, sarah(), walter());
      expect(second.attack!.because).toContain(`${FOG_IN("Sarah", "Walter Brask", "the cloud")}: Disadvantage.`);
      expect(second.attack!.because).toContain(`${FOG_OUT("Walter Brask", "Sarah", "the cloud")}: Advantage.`);
      // The webs hide nobody.
      const web = await hidden("Web", () => [walter()]);
      expect(shoot(web, sarah(), walter()).attack!.because.join(" ")).not.toContain("cannot see");
    });
  });

  describe("who sees all the same", () => {
    it("Blindsight: they see their attacker, who still cannot see them, so the shot has Disadvantage; and their own has Advantage", async () => {
      const storyId = await hidden(FC, () => [walter()], { walter: { features: ["blindsight"] } });
      expect(sightOf(t.world, storyId, walter())).toEqual({ all: true, close: false, dark: false });
      const shot = shoot(storyId, sarah(), walter());
      expect(shot.attack!.because).toContain(`${FOG_IN("Sarah", "Walter Brask")}: Disadvantage.`);
      expect(shot.attack!.because.join(" ")).not.toContain("Advantage.");
      expect(shot.attack!.mode).toBe("disadvantage");
      until(storyId, walter());
      const back = shoot(storyId, walter(), sarah());
      expect(back.attack!.because).toContain(`${FOG_IN("Sarah", "Walter Brask")}: Advantage.`);
      expect(back.attack!.because.join(" ")).not.toContain("Disadvantage.");
      expect(back.attack!.mode).toBe("advantage");
    });

    it("Blindsight of 10 feet reaches whoever trades a blow by hand with them, and nobody farther off", async () => {
      const storyId = await hidden(FC, () => [walter()], { walter: { features: ["blindsight-close"] } });
      expect(sightOf(t.world, storyId, walter())).toEqual({ all: false, close: true, dark: false });
      // From afar it is as if they had none.
      const shot = shoot(storyId, sarah(), walter());
      expect(shot.attack!.because).toContain(`${FOG_OUT("Walter Brask", "Sarah")}: Advantage.`);
      expect(shot.attack!.mode).toBe("normal");
      // By hand they see who strikes them.
      const other = await hidden(FC, () => [walter()], { walter: { features: ["blindsight-close"] } });
      const blow = hit(other, sarah(), walter());
      expect(blow.attack!.because).toContain(`${FOG_IN("Sarah", "Walter Brask")}: Disadvantage.`);
      expect(blow.attack!.because.join(" ")).not.toContain("Advantage.");
      expect(blow.attack!.mode).toBe("disadvantage");
    });

    it("whoever cannot be Blinded is not Blinded by looking into the fog", async () => {
      const storyId = await hidden(FC, () => [walter()], { sarah: { vitals: vitals(200, { proof: ["blinded"] }) } });
      expect(sightOf(t.world, storyId, sarah())).toEqual({ all: true, close: false, dark: false });
      const shot = shoot(storyId, sarah(), walter());
      expect(shot.attack!.because).toContain(`${FOG_OUT("Walter Brask", "Sarah")}: Advantage.`);
      expect(shot.attack!.because.join(" ")).not.toContain("Disadvantage.");
      expect(shot.attack!.mode).toBe("advantage");
    });

    it("Truesight sees in the Darkness and not in fog", async () => {
      const dark = await hidden(DARK, () => [walter()], { sarah: { features: ["true-senses"] } });
      expect(sightOf(t.world, dark, sarah())).toEqual({ all: false, close: false, dark: true });
      const seen = shoot(dark, sarah(), walter());
      expect(seen.attack!.because).toContain(`${FOG_OUT("Walter Brask", "Sarah", "the darkness")}: Advantage.`);
      expect(seen.attack!.mode).toBe("advantage");
      const fog = await hidden(FC, () => [walter()], { sarah: { features: ["true-senses"] } });
      const unseen = shoot(fog, sarah(), walter());
      expect(unseen.attack!.because).toContain(`${FOG_IN("Sarah", "Walter Brask")}: Disadvantage.`);
      expect(unseen.attack!.mode).toBe("normal");
    });

    it("a sheet with Blindsight of 10 feet sees no farther in the Darkness than in fog", async () => {
      const storyId = await hidden(DARK, () => [walter()], { sarah: { features: ["true-senses", "blindsight-close"] } });
      expect(sightOf(t.world, storyId, sarah())).toEqual({ all: false, close: true, dark: false });
      expect(shoot(storyId, sarah(), walter()).attack!.mode).toBe("normal");
    });

    it("a Warlock's Devil's Sight sees in the Darkness they cast, and their own shot has Advantage", async () => {
      const scores = { ...plain, cha: 16 };
      const warlock = {
        remade: true,
        scores,
        proficiency: 2,
        vitals: vitals(200),
        attacks: [fists, sling],
        casting: { ability: "cha", level: 3, slots: [], pact: { count: 2, level: 2 }, spells: [{ name: "Eldritch Blast" }, { name: DARK }, { name: FC }] },
        character: { cls: "class:warlock", level: 3, species: null, background: null, choices: { method: "own", scores, subclass: false, picks: { invocations: ["devils-sight", "agonizing-blast"] }, cantrips: ["Eldritch Blast"], spells: [DARK, FC] } },
      };
      const storyId = await begun({ sam: warlock });
      expect(sightOf(t.world, storyId, sam())).toEqual({ all: false, close: false, dark: true });
      cast(storyId, sam(), DARK, [walter()]);
      until(storyId, sarah());
      until(storyId, sam());
      const blast = cast(storyId, sam(), "Eldritch Blast", [walter()]);
      const roll = blast.cast!.results[0]!.attack!;
      expect(roll.because).toContain(`${FOG_OUT("Walter Brask", "Sam Calloway", "the darkness")}: Advantage.`);
      expect(roll.because.join(" ")).not.toContain("Disadvantage.");
      expect(roll.mode).toBe("advantage");
      // Sarah has no such sight.
      expect(unseenNow(t.world, storyId, sarah(), walter())).toEqual({ source: DARK, inside: "seen" });
      expect(unseenNow(t.world, storyId, sam(), walter())).toBeUndefined();
    });
  });

  describe("what else asks to see somebody", () => {
    /** Sarah went into the fog after Walter and struck him; it is her turn again, and the two stand beside each other in it. */
    const beside = async (name = FC, sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
      const storyId = await hidden(name, () => [walter()], sheets);
      hit(storyId, sarah(), walter());
      until(storyId, sam());
      until(storyId, sarah());
      expect(near(storyId, sarah())).toEqual([walter()]);
      return storyId;
    };

    it("nobody makes an Opportunity Attack at somebody they cannot see leave: she walks out of the fog past him untouched", async () => {
      const storyId = await beside();
      const before = dice(storyId).length;
      leave(storyId, sarah());
      const lines = dice(storyId).slice(before);
      expect(lines.map((l) => l.text)).toEqual(["Sarah gets out of the fog: 15 feet of movement."]);
      expect(left(storyId, walter()).reaction).toBe(true);
      expect(held(storyId, sarah())).toEqual([]);
      expect(near(storyId, sarah())).toEqual([]);
    });

    it("out of the webs he strikes as she goes, as before: the webs hide nobody", async () => {
      const storyId = await begun();
      next(storyId);
      hit(storyId, sarah(), walter());
      until(storyId, sam());
      cast(storyId, sam(), "Web", [sarah()]);
      bookDice.d20 = () => 15;
      next(storyId);
      const before = dice(storyId).length;
      leave(storyId, sarah());
      expect(dice(storyId).slice(before).map((l) => l.text.split(".")[0])).toEqual(["Sarah makes for the edge of the webs", "An Opportunity Attack, as Sarah leaves their reach", "Sarah gets out of the webs: 20 feet of movement, since every foot there costs 1 extra"]);
    });

    it("with Blindsight he sees her go, and strikes", async () => {
      const storyId = await beside(FC, { walter: { features: ["blindsight-close"] } });
      const before = dice(storyId).length;
      leave(storyId, sarah());
      expect(dice(storyId).slice(before).map((l) => l.text.split(".")[0])).toEqual(["Sarah makes for the edge of the fog", "An Opportunity Attack, as Sarah leaves their reach", "Sarah gets out of the fog: 15 feet of movement"]);
      expect(left(storyId, walter()).reaction).toBe(false);
    });

    it("told to the narrator, a move away from an enemy who stands in the fog costs no blow either: he sees nobody from inside it. With Blindsight he strikes as they go", async () => {
      // Whoever stands in an area themselves gets out of it first ("Leave the fog", above): a move told to the narrator is for somebody outside it.
      /** Sam struck Walter, Sarah's fog went up around Walter, and on his next turn Sam tells the narrator he gets behind the cart: the lines after it. */
      const moves = async (his: Record<string, unknown> = {}): Promise<string[]> => {
        const storyId = await begun({ sarah: { casting: casting() }, walter: his });
        hit(storyId, sam(), walter());
        next(storyId);
        cast(storyId, sarah(), FC, [walter()]);
        until(storyId, callum());
        until(storyId, sam());
        expect(near(storyId, sam())).toEqual([walter()]);
        const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
        const before = state(storyId).messages.length;
        const res = await api.request(`http://localhost/api/worlds/${t.world.id}/stories/${storyId}/book/fight/tell`, { method: "POST", headers: { host: "localhost:42070", "content-type": "application/json" }, body: JSON.stringify({ text: "I get behind the cart" }) });
        const answer = (await res.json()) as PlayState & { error?: string };
        expect(answer.error ?? "").toBe("");
        expect(res.status).toBe(200);
        expect(near(storyId, sam())).toEqual([]);
        return answer.messages.slice(before).map((m) => (m.dice?.attack ? "blow" : "told"));
      };
      expect(await moves()).toEqual(["told"]);
      expect(await moves({ features: ["blindsight-close"] })).toEqual(["told", "blow", "told"]);
    });

    it("asked for by hand as an enemy runs from the fight through the fog, the blow is refused with the reason; with Blindsight it is made", async () => {
      const storyId = await beside();
      fightDo(t.world, storyId, { do: "leave", personId: walter() }, { writing: false, ran: true });
      const before = dice(storyId).length;
      expect(() => hit(storyId, sarah(), walter(), "Fists", { back: true })).toThrow("Sarah cannot see Walter Brask in the fog, and an Opportunity Attack is for someone they can see leave.");
      expect(dice(storyId)).toHaveLength(before);
      expect(left(storyId, sarah()).reaction).toBe(true);
      const other = await beside(FC, { sarah: { features: ["blindsight"] } });
      fightDo(t.world, other, { do: "leave", personId: walter() }, { writing: false, ran: true });
      expect(hit(other, sarah(), walter(), "Fists", { back: true }).attack).toMatchObject({ chance: "An Opportunity Attack, as Walter Brask turns to run." });
      expect(left(other, sarah()).reaction).toBe(false);
    });

    it("a shot with an enemy beside them is hindered only by an enemy who can see them", async () => {
      const storyId = await beside();
      // Walter stands beside Sarah in the fog and cannot see her: her shot at Callum, outside it, has no Disadvantage for him.
      const shot = shoot(storyId, sarah(), callum());
      expect(shot.attack!.because).not.toContain("A ranged attack with an enemy within 5 feet: Disadvantage.");
      // With Blindsight he sees her, and it has.
      const other = await beside(FC, { walter: { features: ["blindsight"] } });
      expect(shoot(other, sarah(), callum()).attack!.because).toContain("A ranged attack with an enemy within 5 feet: Disadvantage.");
    });
  });

  describe("the other side's turn", () => {
    const rogue = { casting: undefined, character: { cls: "class:rogue", level: 5, species: null, background: null, choices: { method: "own", scores: plain, subclass: false } } };
    const offer = (storyId: number) => state(storyId).rulebook!.answer;
    /** Sam, a Rogue, struck Walter and stands beside him; Sarah cast `name` around Walter, or nothing; Walter's turn is on. */
    const struck = async (name: string | null): Promise<number> => {
      const storyId = await begun({ sam: rogue, sarah: { casting: casting() } });
      hit(storyId, sam(), walter());
      next(storyId);
      if (name) cast(storyId, sarah(), name, [walter()]);
      next(storyId);
      expect(turn(storyId)).toBe(walter());
      return storyId;
    };

    it("Uncanny Dodge is for an attacker they can see: it is offered against a blow in the open, and not against one out of the fog", async () => {
      const open = await struck(null);
      play(open);
      expect(offer(open)!.answers.map((a) => a.id)).toEqual(["uncanny-dodge"]);
      const fog = await struck(FC);
      play(fog);
      const blow = dice(fog).map((d) => d.dice).filter((d) => d.attack?.personId === walter()).at(-1)!;
      expect(blow.attack).toMatchObject({ targetId: sam(), hit: true, mode: "normal" });
      expect(blow.attack!.because).toContain(`${FOG_OUT("Walter Brask", "Sam Calloway")}: Disadvantage.`);
      expect(blow.attack!.because).toContain(`${FOG_IN("Sam Calloway", "Walter Brask")}: Advantage.`);
      expect(offer(fog)).toBeUndefined();
    });

    it("with somebody to strike beside them the app's fighter stays in the fog; with nobody there they walk out of it", async () => {
      const pressed = await struck(FC);
      play(pressed);
      expect(held(pressed, walter()).map((g) => g.what)).toEqual(["within"]);
      const free = await hidden(FC, () => [walter()]);
      next(free);
      expect(turn(free)).toBe(walter());
      const before = dice(free).length;
      play(free);
      expect(dice(free).slice(before).map((l) => l.text)[0]).toBe("Walter Brask gets out of the fog: 20 feet of movement.");
      expect(held(free, walter())).toEqual([]);
    });
  });

  describe("a commanded flight", () => {
    const withCommand = () => ({ ...casting(), spells: [FC, "Command"].map((name) => ({ name, per: 0, asLevel: 0 })) });
    const command = (storyId: number, by: number, at: number): DiceRoll => cast(storyId, by, "Command", [at], { choice: "Flee" });

    /**
     * Sarah struck Walter and stands beside him. A round on Sam, who sees him still, commands him to flee (Command is
     * for a creature its caster can see, R117), and then Sarah's fog goes up around the two of them: the line of his
     * flight, and whose turn it is after it.
     */
    const flees = async (hers: Record<string, unknown> = {}): Promise<{ storyId: number; line: { text: string; dice: DiceRoll } }> => {
      const storyId = await begun({ sam: { casting: withCommand() }, sarah: { casting: casting(), ...hers } });
      next(storyId);
      hit(storyId, sarah(), walter());
      until(storyId, walter());
      next(storyId);
      until(storyId, sam());
      // Sam's Command takes hold of Walter: the d20 is a 10 against 11.
      command(storyId, sam(), walter());
      next(storyId);
      cast(storyId, sarah(), FC, [sarah(), walter()]);
      until(storyId, walter());
      expect(near(storyId, walter())).toEqual([sarah()]);
      const before = dice(storyId).length;
      play(storyId);
      return { storyId, line: dice(storyId)[before]! };
    };

    it("an enemy who flees out of the fog gives whoever stood beside them no Opportunity Attack: the turn does not wait for one", async () => {
      const { storyId, line } = await flees();
      expect(line.dice.tell).toMatchObject({ moved: { personId: walter(), left: [sarah()], near: [] }, obeys: { personId: walter(), word: "Flee" } });
      expect(line.dice.tell!.moved).not.toHaveProperty("ran");
      expect(turn(storyId)).not.toBe(walter());
      // With Blindsight she sees him go: the turn waits for her blow, and it is an Opportunity Attack.
      const seen = await flees({ features: ["blindsight"] });
      expect(seen.line.dice.tell).toMatchObject({ moved: { personId: walter(), left: [sarah()], near: [], ran: true } });
      expect(turn(seen.storyId)).toBe(walter());
      expect(hit(seen.storyId, sarah(), walter(), "Fists", { back: true }).attack).toMatchObject({ chance: "An Opportunity Attack, as Walter Brask turns to run." });
    });

    /** Sam struck Walter and stands beside him; Walter, who sees him still, commanded Sam to flee; then Callum's fog went up around the two of them, and Sam's turn ends. */
    const fled = async (his: Record<string, unknown> = {}): Promise<{ storyId: number; lines: { text: string; dice: DiceRoll }[] }> => {
      const storyId = await begun({ callum: { casting: casting() }, walter: { casting: withCommand(), ...his } });
      hit(storyId, sam(), walter());
      until(storyId, walter());
      command(storyId, walter(), sam());
      next(storyId);
      cast(storyId, callum(), FC, [sam(), walter()]);
      until(storyId, sam());
      expect(near(storyId, sam())).toEqual([walter()]);
      const before = dice(storyId).length;
      next(storyId);
      return { storyId, lines: dice(storyId).slice(before) };
    };

    it("and the player's own character, fleeing through the fog, is not struck by an enemy who cannot see them go", async () => {
      const { storyId, lines } = await fled();
      expect(lines[0]!.dice.tell).toMatchObject({ moved: { personId: sam(), left: [walter()], near: [] }, obeys: { personId: sam(), word: "Flee" } });
      expect(lines.filter((l) => l.dice.attack)).toEqual([]);
      expect(left(storyId, walter()).reaction).toBe(true);
      // An enemy with Blindsight sees them go, and strikes.
      const seen = await fled({ features: ["blindsight"] });
      expect(seen.lines.filter((l) => l.dice.attack).map((l) => l.dice.attack)).toMatchObject([{ personId: walter(), targetId: sam(), chance: "An Opportunity Attack, as Sam Calloway leaves their reach." }]);
      expect(left(seen.storyId, walter()).reaction).toBe(false);
    });
  });

  describe("where it is none of it", () => {
    it("with nobody in such an area, nobody is unseen for it, and no sheet is read", async () => {
      const storyId = await begun();
      expect(unseenNow(t.world, storyId, sam(), walter())).toBeUndefined();
      expect(unseenNow(t.world, storyId, sam(), sam())).toBeUndefined();
      expect(shoot(storyId, sam(), walter()).attack!.because.join(" ")).not.toContain("cannot see");
    });

    it("whoever walks out of the fog is seen again", async () => {
      const storyId = await hidden(FC, () => [sarah()]);
      expect(unseenNow(t.world, storyId, walter(), sarah())).toEqual({ source: FC, inside: "seen" });
      expect(unseenNow(t.world, storyId, sarah(), walter())).toEqual({ source: FC, inside: "looker" });
      leave(storyId, sarah());
      expect(unseenNow(t.world, storyId, walter(), sarah())).toBeUndefined();
      expect(unseenNow(t.world, storyId, sarah(), walter())).toBeUndefined();
      expect(shoot(storyId, sarah(), walter()).attack!.because.join(" ")).not.toContain("cannot see");
    });
  });
});
