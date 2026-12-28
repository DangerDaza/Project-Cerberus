// A stat block's Immunity to conditions (docs/rulebook.md R115): "Immunities Poison; Exhaustion, Poisoned". The
// sheet a stat block fills keeps the conditions that never take hold of it, and in a fight a spell, an area, a
// mastery, a grip or a shove that would leave one of them leaves nothing, and says why. Every rule is held against
// the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import { CONDITION_KEYS, conditionName, proofWords, readConditions, readDamageTypes, readVitals, vitalsFromStatBlock, vitalsWords } from "../../src/shared/rulebook-full.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { SHEET_PROOF, refusal, sheetProof, takingHold } from "../../src/shared/rulebook-proof.ts";
import { shapedSheet } from "../../src/shared/rulebook-shape.ts";
import { formFromStatBlock, sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { subclassFile } from "../../src/shared/rulebook-subclass.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd, statBlockToText } from "../../src/server/rulebook/library.ts";
import { allConditions, bookDice, checkSheet, countedConditions, ownProof, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { cardRefused, keptOff, proofOf } from "../../src/server/rulebook/proof.ts";
import { importSubclasses } from "../../src/server/rulebook/subclasses.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { stormHerder } from "../helpers/subclass.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : ""))
    .join(" ")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const creatures = book.ofKind("creature") as CreatureEntry[];
const creature = (name: string): CreatureEntry => creatures.find((c) => c.name === name) ?? fail(`no stat block ${name}`);
const printed = (name: string): string => statBlockToText(book.entry(creature(name).id)?.statBlock ?? fail(`no stat block ${name}`));

const WHY = (who: string, condition: string): string => `${who} cannot be ${condition}: Immunity.`;

describe("what the book says", () => {
  it("Immunity: a condition they have it to does not affect them in any way", () => {
    expect(words("rules-glossary/rules-definitions/immunity")).toContain("If you have Immunity to a damage type or a condition, it doesn't affect you in any way.");
  });

  it("a stat block prints its Immunities in one line: damage types, then conditions", () => {
    expect(words("monsters/parts-of-a-stat-block/immunities")).toContain("This entry lists the monster's Immunities, if any. If the monster has damage and condition Immunities, the damage types are listed before the conditions.");
    expect(printed("Skeleton")).toContain("Immunities Poison; Exhaustion, Poisoned");
    expect(printed("Zombie")).toContain("Immunities Poison; Exhaustion, Poisoned");
    // With no damage type before them the conditions stand alone, and with no condition the damage types do.
    expect(creature("Gray Ooze").fields.Immunities).toBe("Blinded, Charmed, Deafened, Exhaustion, Frightened, Grappled, Prone, Restrained");
    expect(creature("Fire Elemental").fields.Immunities).toContain("Fire");
  });

  it("what a blow or a grip would leave on them is a condition", () => {
    expect(words("equipment/weapons/mastery-properties/topple")).toContain("On a failed save, the creature has the Prone condition.");
    expect(words("rules-glossary/rules-definitions/unarmed-strike")).toContain("The target must succeed on a Strength or Dexterity saving throw (it chooses which), or it has the Grappled condition.");
    expect(words("rules-glossary/rules-definitions/unarmed-strike")).toContain("or you either push it 5 feet away or cause it to have the Prone condition.");
  });

  it("99 of the book's 336 stat blocks have Immunity to a condition, and two name one with a proviso", () => {
    expect(creatures).toHaveLength(336);
    const read = creatures.map((c) => ({ name: c.name, ...readConditions(c.fields.Immunities ?? "") }));
    expect(read.filter((r) => r.keys.length > 0)).toHaveLength(99);
    expect(read.filter((r) => r.partly.length > 0).map((r) => `${r.name}: ${r.partly.join(", ")}`)).toEqual(["Archmage: Charmed (with Mind Blank)", "Vampire Familiar: Charmed (except from its vampire master)"]);
    // Every word in every such line is a damage type or one of the fifteen conditions: nothing is passed over unread.
    for (const c of creatures) {
      const parts = (c.fields.Immunities ?? "").split(/[,;]/).map((p) => p.replace(/\*/g, "").trim()).filter((p) => p !== "");
      const r = readConditions(c.fields.Immunities ?? "");
      expect(readDamageTypes(c.fields.Immunities ?? "").length + r.keys.length + r.partly.length, c.name).toBe(parts.length);
    }
  });
});

describe("in words and numbers", () => {
  it("the fifteen conditions are the book's, by key and by name", () => {
    expect(CONDITION_KEYS).toEqual(BOOK_CONDITIONS.map((c) => c.name.toLowerCase()));
    expect(CONDITION_KEYS).toHaveLength(15);
    expect(conditionName("poisoned")).toBe("Poisoned");
    expect(conditionName("exhaustion")).toBe("Exhaustion");
  });

  it("a line's conditions are read apart from its damage types: Poison is damage, Poisoned a condition", () => {
    expect(readConditions("Poison; Exhaustion, Poisoned")).toEqual({ keys: ["exhaustion", "poisoned"], partly: [] });
    expect(readDamageTypes("Poison; Exhaustion, Poisoned")).toEqual(["Poison"]);
    expect(readConditions("Fire, Poison")).toEqual({ keys: [], partly: [] });
    expect(readConditions("")).toEqual({ keys: [], partly: [] });
    // With no semicolon, and in the book's own order whatever the line's.
    expect(readConditions("Prone, Charmed, Frightened").keys).toEqual(["charmed", "frightened", "prone"]);
    // Named with a proviso, it is none to keep.
    expect(readConditions("Psychic; Charmed (with *Mind Blank*)")).toEqual({ keys: [], partly: ["Charmed (with Mind Blank)"] });
    expect(readConditions("Charmed (except from its vampire master)")).toEqual({ keys: [], partly: ["Charmed (except from its vampire master)"] });
  });

  it("the sheet a stat block fills keeps them, and says so in words", () => {
    const skeleton = vitalsFromStatBlock(creature("Skeleton"));
    expect(skeleton.vitals.proof).toEqual(["exhaustion", "poisoned"]);
    expect(skeleton.vitals.immune).toEqual(["Poison"]);
    expect(vitalsWords(skeleton.vitals)).toContain("Immune to Poison. Vulnerable to Bludgeoning. Conditions that never take hold: Exhaustion, Poisoned.");
    expect(proofWords(["charmed", "prone"])).toBe("Conditions that never take hold: Charmed, Prone");
    expect(sheetFromStatBlock(creature("Gray Ooze")).sheet.vitals!.proof).toEqual(["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "prone", "restrained"]);
    // A stat block with none has no such line on its sheet.
    const guard = vitalsFromStatBlock(creature("Guard"));
    expect(guard.vitals.proof).toBeUndefined();
    expect(vitalsWords(guard.vitals)).not.toContain("never take hold");
  });

  it("one named with a proviso is left out, and a note says which", () => {
    const familiar = vitalsFromStatBlock(creature("Vampire Familiar"));
    expect(familiar.vitals.proof).toBeUndefined();
    expect(familiar.notes).toContain(
      "The rule book gives Vampire Familiar an Immunity that depends on something else (“Charmed (except from its vampire master)”). This sheet leaves it out: tick it under “Conditions that never take hold” when it holds.",
    );
    expect(vitalsFromStatBlock(creature("Archmage")).notes.some((n) => n.includes("“Charmed (with Mind Blank)”"))).toBe(true);
    expect(vitalsFromStatBlock(creature("Skeleton")).notes.some((n) => n.includes("Immunity"))).toBe(false);
  });

  it("a sheet is accepted with them: known ones only, each once, in the book's order", () => {
    const good = { hpMax: 10, ac: 12, speed: 30, initiative: 1 };
    const plain = { ...good, resist: [], immune: [], vulnerable: [], deathSaves: false };
    expect(readVitals({ ...good, proof: ["prone", "poisoned", "prone", "nonsense", 7] })).toEqual({ vitals: { ...plain, proof: ["poisoned", "prone"] } });
    expect(readVitals({ ...good, proof: [] })).toEqual({ vitals: plain });
    expect(readVitals({ ...good, proof: "poisoned" })).toEqual({ vitals: plain });
    expect(readVitals(good)).toEqual({ vitals: plain });
    for (const c of creatures) {
      const sheet = sheetFromStatBlock(c).sheet;
      expect(checkSheet(sheet).vitals, c.name).toEqual(sheet.vitals);
    }
  });

  it("it is their own, always: a card that names it is not given them, and the reason is said", () => {
    expect(SHEET_PROOF).toBe("Immunity");
    expect(sheetProof(["poisoned", "prone"])).toEqual([
      { key: "poisoned", by: "Immunity", when: "", own: true },
      { key: "prone", by: "Immunity", when: "", own: true },
    ]);
    expect(sheetProof(undefined)).toEqual([]);
    expect(refusal("Walter Brask", "Poisoned", sheetProof(["poisoned"])[0]!)).toBe(WHY("Walter Brask", "Poisoned"));
    // Exhaustion is a thing one has.
    expect(refusal("Walter Brask", "Exhaustion", sheetProof(["exhaustion"])[0]!)).toBe("Walter Brask cannot have Exhaustion: Immunity.");
  });

  it("one that a line left on them all the same counts for nothing, and neither does what rides on it", () => {
    const g = (personId: number, what: Given["what"], source = "Something"): Given => ({ what, personId, who: "", by: 9, source, until: "fight" });
    const on = [g(1, "poisoned"), g(1, "no-action"), g(1, "frightened"), g(1, "one-thing"), g(2, "poisoned"), g(2, "no-action"), g(1, "no-action", "Something else"), g(1, "within")];
    const own = (id: number): readonly string[] | undefined => (id === 1 ? ["poisoned"] : undefined);
    // Poisoned and the turn it took are gone from the first; a turn another thing took, and the fear, are not.
    expect(takingHold(on, own)).toEqual([on[2], on[3], on[4], on[5], on[6], on[7]]);
    expect(takingHold(on, (id) => (id === 1 ? ["frightened"] : []))).toEqual([on[0], on[1], on[4], on[5], on[6], on[7]]);
    // With nothing to keep off, the list is the one handed in.
    expect(takingHold(on, () => undefined)).toBe(on);
    expect(takingHold([on[7]!], own)).toEqual([on[7]]);
  });

  it("in a Beast's form the conditions that never take hold are the Beast's own", () => {
    const rats = book.entry(creature("Swarm of Rats").id)!;
    const form = formFromStatBlock(rats.entry as CreatureEntry, rats.statBlock);
    const own = checkSheet({ vitals: { hpMax: 20, ac: 12, speed: 30, initiative: 1, proof: ["poisoned"] } });
    expect(shapedSheet(own, form).vitals!.proof).toEqual(["charmed", "frightened", "grappled", "paralyzed", "petrified", "prone", "restrained", "stunned"]);
    const wolf = book.entry(creature("Wolf").id)!;
    expect(shapedSheet(own, formFromStatBlock(wolf.entry as CreatureEntry, wolf.statBlock)).vitals!.proof).toBeUndefined();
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
  const cast = (storyId: number, by: number, name: string, targets: number[] = []): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets }, quiet);
  const hit = (storyId: number, by: number, at: number, attack = "Fists"): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack }, quiet);
  const grip = (storyId: number, by: number, at: number, does: "grapple" | "prone" | "push"): DiceRoll => grab(t.world, storyId, { personId: by, targetId: at, does }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const held = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);
  const whats = (storyId: number, who: number): string[] => held(storyId, who).map((g) => g.what);
  const counted = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name).sort();
  /** The saving throws the story holds for somebody, whoever asked. */
  const saves = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.check?.kind === "save" && d.dice.check.personId === who ? [d.dice] : []));

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, proof: string[] = []) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...(proof.length > 0 ? { proof } : {}) });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const maul = { name: "Maul", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 2, sides: 6, plus: 0, kind: "Bludgeoning" as const }], rider: "Mastery, Topple: as the book has it." };
  const SPELLS = ["Stinking Cloud", "Web", "Hold Person", "Ray of Sickness", "Fear", "Hypnotic Pattern"];
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit. The spell save DC is 11 and
   * nobody adds anything to a saving throw: a 10 fails. Walter Brask is the one with Immunity; Callum Reyes has none.
   */
  const ready = async (proof: string[], more: { sam?: Record<string, unknown>; walter?: Record<string, unknown> } = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, maul], casting: casting(), ...more.sam } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists] } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200, proof), attacks: [fists], ...more.walter } as never);
    setSheet(t.world, callum(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists] } as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** A fight with Sam and Sarah against Walter and Callum, on Sam's turn. They act in that order. */
  const begun = async (proof: string[], more: Parameters<typeof ready>[1] = {}): Promise<number> => {
    const storyId = await ready(proof, more);
    fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against"), side(callum(), "against")] }, quiet);
    until(storyId, sam());
    return storyId;
  };

  describe("the sheet", () => {
    it("says what never takes hold of them, in a story and outside one", async () => {
      const storyId = await ready(["poisoned", "prone"]);
      expect(ownProof(t.world, walter())).toEqual(["poisoned", "prone"]);
      expect(ownProof(t.world, callum())).toEqual([]);
      expect(proofOf(t.world, storyId, walter())).toEqual([
        { key: "poisoned", by: "Immunity", when: "", own: true },
        { key: "prone", by: "Immunity", when: "", own: true },
      ]);
      expect(proofOf(t.world, storyId, callum())).toEqual([]);
      expect(keptOff(t.world, storyId, walter(), "prone")).toMatchObject({ by: "Immunity" });
      expect(keptOff(t.world, storyId, walter(), "grappled")).toBeUndefined();
    });

    it("a card that names it is not given them, and one they carry counts for nothing", async () => {
      const storyId = await ready(["poisoned", "exhaustion"]);
      expect(cardRefused(t.world, storyId, walter(), "Poisoned")).toBe(WHY("Walter Brask", "Poisoned"));
      expect(cardRefused(t.world, null, walter(), "Poisoned")).toBe(WHY("Walter Brask", "Poisoned"));
      expect(cardRefused(t.world, storyId, walter(), "Exhaustion 2")).toBe("Walter Brask cannot have Exhaustion: Immunity.");
      expect(cardRefused(t.world, storyId, walter(), "Prone")).toBe("");
      expect(cardRefused(t.world, storyId, callum(), "Poisoned")).toBe("");
      // One put on them before the sheet said so is on them still, and counts for no roll.
      const card = { ...(BOOK_CONDITIONS.find((c) => c.name === "Poisoned") ?? fail("no card")), cause: "", target: "", how: "", strength: 1 as const, seen: "open" as const };
      giveCondition(t.world, card, { personId: walter(), origin: "player", since: "" });
      giveCondition(t.world, card, { personId: callum(), origin: "player", since: "" });
      expect(allConditions(t.world, storyId, walter()).map((c) => c.name)).toEqual(["Poisoned"]);
      expect(counted(storyId, walter())).toEqual([]);
      expect(counted(storyId, callum())).toEqual(["Poisoned"]);
    });

    it("the Skeleton's own stat block keeps a Stinking Cloud off it: no saving throw as its turn begins", async () => {
      const storyId = await begun([]);
      const skeleton = book.entry(creature("Skeleton").id)!;
      setSheet(t.world, walter(), sheetFromStatBlock(skeleton.entry as CreatureEntry, skeleton.statBlock).sheet as never);
      expect(ownProof(t.world, walter())).toEqual(["exhaustion", "poisoned"]);
      cast(storyId, sam(), "Stinking Cloud", [walter(), callum()]);
      until(storyId, walter());
      expect(saves(storyId, walter())).toEqual([]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(turnLeftNow(t.world, storyId, walter())!.left.none).toBeUndefined();
      // Callum Reyes, beside it in the same cloud, makes his and loses the turn's action.
      next(storyId);
      expect(saves(storyId, callum())).toHaveLength(1);
      expect(whats(storyId, callum())).toEqual(["within", "poisoned", "no-action"]);
    });

    it("changes nothing in a world that is not played Full", async () => {
      const storyId = await ready(["poisoned"]);
      setSetting(t.world, { mode: "light" });
      expect(proofOf(t.world, storyId, walter())).toEqual([]);
      expect(cardRefused(t.world, storyId, walter(), "Poisoned")).toBe("");
    });
  });

  describe("a spell", () => {
    it("leaves nothing on whoever has Immunity to what it brings, and says why: the saving throw is rolled all the same", async () => {
      const storyId = await begun(["paralyzed"]);
      const made = cast(storyId, sam(), "Hold Person", [walter()]);
      expect(made.cast!.results[0]).toMatchObject({ targetId: walter(), save: { ability: "wis", success: false } });
      expect(made.cast!.own).toContain(WHY("Walter Brask", "Paralyzed"));
      expect(made.gives ?? []).toEqual([]);
      expect(counted(storyId, walter())).toEqual([]);
      // On somebody with no such Immunity it takes hold.
      const other = await begun([]);
      expect(cast(other, sam(), "Hold Person", [walter()]).gives).toMatchObject([{ what: "paralyzed", personId: walter() }]);
    });

    it("that hits deals its damage and leaves the condition off: Poison is damage, Poisoned a condition", async () => {
      const storyId = await begun(["poisoned"]);
      const ray = cast(storyId, sam(), "Ray of Sickness", [walter()]);
      expect(ray.cast!.results[0]!.attack!.hit).toBe(true);
      expect(ray.cast!.results[0]!.stood!.after.hp).toBeLessThan(200);
      expect(ray.cast!.own).toContain(WHY("Walter Brask", "Poisoned"));
      expect(ray.gives ?? []).toEqual([]);
    });

    it("takes what rides on the condition with it: charmed by nothing, they are not held by it either", async () => {
      const storyId = await begun(["charmed"]);
      const made = cast(storyId, sam(), "Hypnotic Pattern", [walter(), callum()]);
      expect(made.cast!.own).toContain(WHY("Walter Brask", "Charmed"));
      expect((made.gives ?? []).filter((g) => g.personId === walter())).toEqual([]);
      expect((made.gives ?? []).filter((g) => g.personId === callum()).map((g) => g.what)).toEqual(["charmed", "incapacitated", "speed"]);
      expect(vitalsNow(t.world, storyId, walter()).speed).toBe(30);
    });

    it("whose area asks a saving throw as a turn begins asks none of them: the webs hold nobody who cannot be Restrained", async () => {
      const storyId = await begun(["restrained"]);
      cast(storyId, sam(), "Web", [walter(), callum()]);
      until(storyId, walter());
      expect(saves(storyId, walter())).toEqual([]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      next(storyId);
      expect(saves(storyId, callum())).toHaveLength(1);
      expect(whats(storyId, callum())).toEqual(["within", "restrained"]);
    });
  });

  describe("a blow", () => {
    it("with Topple asks no saving throw of whoever cannot be Prone, and says why", async () => {
      const storyId = await begun(["prone"]);
      const blow = hit(storyId, sam(), walter(), "Maul");
      expect(blow.attack).toMatchObject({ hit: true, mastery: { name: "Topple", says: `Topple: ${WHY("Walter Brask", "Prone")}` } });
      expect(blow.attack!.mastery!.save).toBeUndefined();
      expect(stanceNow(t.world, storyId).prone.has(walter())).toBe(false);
      expect(last(storyId).text).toContain("Walter Brask cannot be Prone");
      // On Callum Reyes the same blow asks it, and he goes down.
      const other = await begun(["prone"]);
      const second = hit(other, sam(), callum(), "Maul");
      expect(second.attack!.mastery!.save).toMatchObject({ success: false });
      expect(stanceNow(t.world, other).prone.has(callum())).toBe(true);
    });

    it("of a stat block that grabs takes no hold of whoever cannot be Grappled", async () => {
      const claw = { ...fists, name: "Claw", rider: "If the target is a Large or smaller creature, it has the Grappled condition (escape DC 14) from one of two claws." };
      const storyId = await begun([], { sam: { vitals: vitals(200, ["grappled"]) }, walter: { attacks: [claw] } });
      until(storyId, walter());
      const line = hit(storyId, walter(), sam(), "Claw");
      expect(line.attack).toMatchObject({ hit: true, lays: WHY("Sam Calloway", "Grappled") });
      expect(line.gives ?? []).toEqual([]);
      expect(vitalsNow(t.world, storyId, sam()).speed).toBe(30);
      // Sarah has no such Immunity.
      const other = await begun([], { sam: { vitals: vitals(200, ["grappled"]) }, walter: { attacks: [claw] } });
      until(other, walter());
      expect(hit(other, walter(), sarah(), "Claw").gives).toMatchObject([{ what: "grappled", personId: sarah(), escape: 14 }]);
    });

    it("that grabs and restrains holds whoever can only not be Restrained, without that", async () => {
      const coil = { ...fists, name: "Constrict", rider: "The target has the Grappled condition (escape DC 16), and it has the Restrained condition until the grapple ends." };
      const storyId = await begun([], { sam: { vitals: vitals(200, ["restrained"]) }, walter: { attacks: [coil] } });
      until(storyId, walter());
      const line = hit(storyId, walter(), sam(), "Constrict");
      expect(line.gives!.map((g) => g.what)).toEqual(["grappled"]);
      expect(line.attack!.lays).toBe("Walter Brask has hold of Sam Calloway, who cannot move away.");
    });

    it("of a world's own subclass that knocks down leaves them standing too, and its line says why", async () => {
      importSubclasses(t.world, [{ name: "a", text: subclassFile(stormHerder) }]);
      const axe = { ...fists, name: "Greataxe", damage: [{ count: 1, sides: 12, plus: 3, kind: "Slashing" as const }] };
      const herder = { attacks: [axe], casting: undefined, character: { cls: "class:barbarian", level: 5, species: null, background: null, choices: null, path: { id: "storm-herder", picks: {} } } };
      const storyId = await begun(["prone"], { sam: herder });
      const line = attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Greataxe", extras: ["own-shove"] }, quiet);
      expect(line.attack!.hit).toBe(true);
      expect(line.own![0]!.done.map((d) => d.says)).toEqual([WHY("Walter Brask", "Prone")]);
      expect(line.gives ?? []).toEqual([]);
      expect(last(storyId).text).toContain(WHY("Walter Brask", "Prone"));
      // Callum Reyes goes down by the same blow.
      const other = await begun(["prone"], { sam: herder });
      const second = attackWith(t.world, other, { personId: sam(), targetId: callum(), attack: "Greataxe", extras: ["own-shove"] }, quiet);
      expect(second.gives).toMatchObject([{ what: "prone", personId: callum() }]);
    });

    it("of a stat block that knocks down leaves whoever cannot be Prone standing", async () => {
      const slam = { ...fists, name: "Slam", rider: "If the target is a Medium or smaller creature, it has the Prone condition." };
      const storyId = await begun([], { sam: { vitals: vitals(200, ["prone"]) }, walter: { attacks: [slam] } });
      until(storyId, walter());
      const line = hit(storyId, walter(), sam(), "Slam");
      expect(line.attack!.lays).toBe(WHY("Sam Calloway", "Prone"));
      expect(line.gives ?? []).toEqual([]);
    });
  });

  describe("a grip or a shove", () => {
    it("is made and spent, with no saving throw: whoever cannot be Grappled is not held", async () => {
      const storyId = await begun(["grappled", "prone"]);
      const line = grip(storyId, sam(), walter(), "grapple");
      expect(line.spends).toMatchObject({ personId: sam(), costs: ["attack"] });
      expect(line.use!.saves).toBeUndefined();
      expect(line.gives ?? []).toEqual([]);
      expect(last(storyId).text).toBe(`Sam Calloway grabs at Walter Brask. ${WHY("Walter Brask", "Grappled")}`);
      expect(vitalsNow(t.world, storyId, walter()).speed).toBe(30);
      expect(() => grip(storyId, sam(), walter(), "prone")).toThrow(/one attack/);
    });

    it("to bring them down does not bring down whoever cannot be Prone, and a shove away drives them off all the same", async () => {
      const storyId = await begun(["grappled", "prone"]);
      const down = grip(storyId, sam(), walter(), "prone");
      expect(down.use!.saves).toBeUndefined();
      expect(last(storyId).text).toBe(`Sam Calloway shoves at Walter Brask, to bring them down. ${WHY("Walter Brask", "Prone")}`);
      expect(stanceNow(t.world, storyId).prone.has(walter())).toBe(false);
      expect(whats(storyId, walter())).toEqual([]);
      // Being driven back is no condition.
      until(storyId, sarah());
      const away = grip(storyId, sarah(), walter(), "push");
      expect(away.use!.saves![0]).toMatchObject({ targetId: walter(), success: false });
      expect(last(storyId).text).toContain("Walter Brask is driven 5 feet back.");
    });

    it("takes hold of somebody with no such Immunity as before", async () => {
      const storyId = await begun(["grappled", "prone"]);
      const line = grip(storyId, sam(), callum(), "grapple");
      expect(line.use!.saves![0]).toMatchObject({ targetId: callum(), success: false });
      expect(counted(storyId, callum())).toEqual(["Grappled"]);
    });
  });

  describe("a line that left one on them all the same", () => {
    /** A line of the fight as some other part of the app might write it, with what it leaves. */
    const leaves = (storyId: number, gives: Given[]): void => {
      const scene = t.world.currentScene(storyId)!;
      const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives };
      t.world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: "Something happens.", data: roll });
    };
    const given = (who: number, name: string, what: Given["what"], more: Partial<Given> = {}): Given => ({ what, personId: who, who: name, by: sam(), source: "Something", until: "fight", ...more });

    it("counts for nothing the app reads: it is not on them, and neither is what rides on it", async () => {
      const storyId = await begun(["poisoned", "prone", "grappled"]);
      leaves(storyId, [
        given(walter(), "Walter Brask", "poisoned"),
        given(walter(), "Walter Brask", "no-action"),
        given(walter(), "Walter Brask", "prone"),
        given(walter(), "Walter Brask", "grappled", { bound: true, escape: 12 }),
        given(walter(), "Walter Brask", "frightened"),
        given(callum(), "Callum Reyes", "poisoned"),
        given(callum(), "Callum Reyes", "no-action"),
      ]);
      // Frightened is none of his three.
      expect(whats(storyId, walter())).toEqual(["frightened"]);
      expect(counted(storyId, walter())).toEqual(["Frightened"]);
      expect(vitalsNow(t.world, storyId, walter()).speed).toBe(30);
      until(storyId, walter());
      expect(turnLeftNow(t.world, storyId, walter())!.left.none).toBeUndefined();
      expect(whats(storyId, callum())).toEqual(["poisoned", "no-action"]);
      next(storyId);
      expect(turnLeftNow(t.world, storyId, callum())!.left.none).toMatchObject({ source: "Something" });
    });
  });
});
