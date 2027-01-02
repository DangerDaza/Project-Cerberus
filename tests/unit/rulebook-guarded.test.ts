// Protection from Evil and Good (docs/rulebook.md R137): whoever it is on is protected against six kinds of creature,
// and the app holds their attacks, their charms and their frights to it. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { GUARDED_KINDS } from "../../src/shared/rulebook-kind.ts";
import { GUARD_OFF, givenWords, guardLean, lastingGuard, lastingGuardSave, type Given } from "../../src/shared/rulebook-lasting.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { GUARD_KEEPS, spellKeeps, spellLeaves } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { rollLean } from "../../src/server/rulebook/lean.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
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
const spell = (name: string): string => plainWords((book.section(`spells/spell-descriptions/${name.toLowerCase().replace(/ /g, "-")}`) ?? fail(`no spell ${name}`)).section.blocks);

const P = "Protection from Evil and Good";
const SIX = ["Aberration", "Celestial", "Elemental", "Fey", "Fiend", "Undead"];

describe("what the book says", () => {
  it("names six kinds of creature, their attacks, and the two conditions they cannot leave", () => {
    const text = spell(P);
    expect(text).toContain("Until the spell ends, one willing creature you touch is protected against creatures that are Aberrations, Celestials, Elementals, Fey, Fiends, or Undead.");
    expect(text).toContain("Creatures of those types have Disadvantage on attack rolls against the target.");
    expect(text).toContain("The target also can't be possessed by or gain the Charmed or Frightened conditions from them.");
    expect(text).toContain("If the target is already possessed, Charmed, or Frightened by such a creature, the target has Advantage on any new saving throw against the relevant effect.");
    expect(GUARDED_KINDS).toEqual(SIX);
    expect(GUARD_OFF).toEqual(["charmed", "frightened"]);
  });
  it("is held for ten minutes at most, on one creature", () => {
    const entry = book.ofKind("spell").find((s) => s.name === P)!;
    expect(entry).toMatchObject({ concentration: true });
    expect(JSON.stringify(entry)).toContain("up to 10 minutes");
    expect(spellLeaves(P)).toMatchObject({ on: "target", most: 1, leaves: [{ what: "guarded", until: "fight", minutes: 10, kinds: SIX }] });
  });
});

describe("in words", () => {
  const on = (more: Partial<Given> = {}): Given => ({ what: "guarded", personId: 2, who: "Sarah", by: 1, source: P, until: "fight", kinds: SIX, ...more }) as Given;
  it("protects against the kinds it names, and against nobody whose kind is not known", () => {
    expect(lastingGuard([on()], 2, "Undead")?.source).toBe(P);
    expect(lastingGuard([on()], 2, "Humanoid")).toBeUndefined();
    expect(lastingGuard([on()], 2, undefined)).toBeUndefined();
    expect(lastingGuard([on()], 3, "Undead")).toBeUndefined();
    expect(guardLean(P, "Sarah", "an Undead")).toBe("Protection from Evil and Good: Disadvantage against Sarah for an Undead.");
  });
  it("gives a new saving throw Advantage against what one of them already left", () => {
    const kinds = (id: number): string | undefined => (id === 7 ? "Fiend" : id === 8 ? "Humanoid" : undefined);
    const frightened = (by: number, source = "Fear"): Given => ({ what: "frightened", personId: 2, who: "Sarah", by, source, until: "minute" }) as Given;
    expect(lastingGuardSave([on(), frightened(7)], 2, "Fear", kinds)).toEqual(["Protection from Evil and Good: Advantage on a new saving throw against what left them Frightened."]);
    // What a Humanoid left, or somebody whose kind is not known, is as it was.
    expect(lastingGuardSave([on(), frightened(8)], 2, "Fear", kinds)).toEqual([]);
    expect(lastingGuardSave([on(), frightened(9)], 2, "Fear", kinds)).toEqual([]);
    // A saving throw against something else is no new one against it, nor one against another's Fear.
    expect(lastingGuardSave([on(), frightened(7)], 2, "Hold Person", kinds)).toEqual([]);
    expect(lastingGuardSave([on(), frightened(7)], 2, "Fear", kinds, 8)).toEqual([]);
    expect(lastingGuardSave([frightened(7)], 2, "Fear", kinds)).toEqual([]);
  });
  it("says what it is on the card, in the line and on the form", () => {
    expect(givenShort(on())).toBe("protected from evil and good");
    expect(givenWords(on({ minutes: 10 }))).toContain("Sarah is protected against Aberrations, Celestials, Elementals, Fey, Fiends or Undead: their attack rolls against Sarah have Disadvantage, and they cannot leave Sarah Charmed or Frightened");
    expect(spellKeeps(P, "Sam Calloway", true)).toBe(GUARD_KEEPS);
    expect(GUARD_KEEPS).toContain('"Kind of creature" on their sheet says.');
  });
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
  const vitals = (initiative: number) => ({ hpMax: 60, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const casting = (names: string[]) => ({ ability: "wis", saveDc: 13, attack: 5, slots: [4, 4, 4, 4, 4], spells: names.map((name) => ({ name, how: "slot" })) });

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  /** Sam casts, Sarah is at his side, and Walter is what his sheet says: a fight with Sam first, then Walter, then Sarah. */
  async function ready(walterIs: Record<string, unknown>, fighting = true): Promise<number> {
    setSheet(t.world, sam(), { vitals: vitals(9), attacks: [fists], casting: casting([P, "Charm Person", "Fear"]) } as never);
    setSheet(t.world, sarah(), { vitals: vitals(1), attacks: [fists] } as never);
    setSheet(t.world, walter(), { ...walterIs, vitals: vitals(5), attacks: [fists], casting: casting(["Fear", "Charm Person", "Hold Person", "Fire Bolt"]) } as never);
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    if (fighting) fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }, { personId: sarah(), side: "with", surprised: false }] }, quiet);
    return storyId;
  }
  const cast = (storyId: number, by: number, name: string, targets: number[], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
  const next = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "next" }, quiet);
  };
  /** The turn passes until it is theirs. */
  const until = (storyId: number, id: number): void => {
    for (let n = 0; n < 6 && fightNow(t.world, storyId)!.turn !== id; n++) next(storyId);
  };
  const has = (storyId: number, id: number): string[] => lastingNow(t.world, storyId).filter((g) => g.personId === id).map((g) => g.what);
  const WHY = (who: string, kind: string): string => `Protection from Evil and Good: Disadvantage against ${who} for ${kind}.`;

  it("is on whoever it is cast on while it is held, and gone when it is let go", async () => {
    const storyId = await ready({ kind: "Undead" });
    const line = cast(storyId, sam(), P, [sarah()]);
    expect(line.cast).toMatchObject({ concentration: true });
    expect(lastingNow(t.world, storyId).filter((g) => g.what === "guarded")).toMatchObject([{ personId: sarah(), by: sam(), source: P, kinds: SIX, minutes: 10 }]);
    castSpell(t.world, storyId, { personId: sam(), stop: true }, quiet);
    expect(has(storyId, sarah())).toEqual([]);
  });

  it("an attack roll against them by one of the six kinds has Disadvantage", async () => {
    const storyId = await ready({ kind: "Undead" });
    cast(storyId, sam(), P, [sarah()]);
    until(storyId, walter());
    const blow = hit(storyId, walter(), sarah());
    expect(blow.attack).toMatchObject({ mode: "disadvantage" });
    expect(blow.attack!.because).toContain(WHY("Sarah", "an Undead"));
  });

  it("whoever is not protected is struck as before", async () => {
    const storyId = await ready({ kind: "Undead" });
    cast(storyId, sam(), P, [sarah()]);
    until(storyId, walter());
    const other = hit(storyId, walter(), sam());
    expect(other.attack).toMatchObject({ mode: "normal" });
    expect(other.attack!.because.join(" ")).not.toContain(P);
  });

  it("a spell attack is an attack roll like any other", async () => {
    const storyId = await ready({ kind: "Fiend" });
    cast(storyId, sam(), P, [sarah()]);
    until(storyId, walter());
    const bolt = cast(storyId, walter(), "Fire Bolt", [sarah()]);
    expect(JSON.stringify(bolt.cast)).toContain(WHY("Sarah", "a Fiend"));
  });

  it("a Humanoid, and somebody whose sheet does not say what they are, attack as before", async () => {
    for (const is of [{}, { kind: "Humanoid" }, { kind: "Beast" }, { challenge: { rating: "1", xp: 200 } }]) {
      const storyId = await ready(is);
      cast(storyId, sam(), P, [sarah()]);
      until(storyId, walter());
      const blow = hit(storyId, walter(), sarah());
      expect(blow.attack).toMatchObject({ mode: "normal" });
      expect(blow.attack!.because.join(" ")).not.toContain(P);
      t.cleanup();
      t = makeTestApp();
      t.connect({});
      setSetting(t.world, { mode: "full" });
    }
  });

  it("one of the six kinds leaves them neither Charmed nor Frightened, and the line says why", async () => {
    const storyId = await ready({ kind: "Fiend" });
    cast(storyId, sam(), P, [sarah()]);
    until(storyId, walter());
    // A 5 fails against Walter's spell save DC.
    bookDice.d20 = () => 5;
    const charm = cast(storyId, walter(), "Charm Person", [sarah()]);
    expect(charm.cast).toMatchObject({ results: [{ save: { success: false } }] });
    expect(has(storyId, sarah())).toEqual(["guarded"]);
    expect(charm.label + JSON.stringify(charm)).toContain("Sarah cannot be Charmed by a Fiend: Protection from Evil and Good.");
    next(storyId);
    until(storyId, walter());
    const fear = cast(storyId, walter(), "Fear", [sarah()]);
    expect(has(storyId, sarah())).toEqual(["guarded"]);
    expect(JSON.stringify(fear)).toContain("Sarah cannot be Frightened by a Fiend: Protection from Evil and Good.");
  });

  it("what is neither of the two takes hold, and so does a Humanoid's charm", async () => {
    const fiend = await ready({ kind: "Fiend" });
    cast(fiend, sam(), P, [sarah()]);
    until(fiend, walter());
    bookDice.d20 = () => 5;
    cast(fiend, walter(), "Hold Person", [sarah()]);
    expect(has(fiend, sarah()).sort()).toEqual(["guarded", "paralyzed"]);
    t.cleanup();
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    const human = await ready({ kind: "Humanoid" });
    cast(human, sam(), P, [sarah()]);
    until(human, walter());
    const charm = cast(human, walter(), "Charm Person", [sarah()]);
    expect(has(human, sarah()).sort()).toEqual(["charmed", "guarded"]);
    expect(JSON.stringify(charm)).not.toContain("cannot be Charmed");
  });

  it("whoever one of them frightened before stays so, and makes a new saving throw against it with Advantage", async () => {
    const storyId = await ready({ kind: "Fiend" });
    until(storyId, walter());
    bookDice.d20 = () => 5;
    cast(storyId, walter(), "Fear", [sarah()]);
    // Frightened, and made to run by it (docs/rulebook.md R280).
    expect(has(storyId, sarah())).toEqual(["frightened", "panicked"]);
    next(storyId);
    until(storyId, sam());
    cast(storyId, sam(), P, [sarah()]);
    expect(has(storyId, sarah()).sort()).toEqual(["frightened", "guarded", "panicked"]);
    const ADV = "Protection from Evil and Good: Advantage on a new saving throw against what left them Frightened.";
    // A saving throw made again is asked for by the name of what left it.
    expect(rollLean(t.world, storyId, sarah(), { kind: "save", ability: "wis", label: "Fear" }).better).toContain(ADV);
    expect(rollLean(t.world, storyId, sarah(), { kind: "save", ability: "wis", label: "Hold Person" }).better).not.toContain(ADV);
    // And Fear rolled again by hand is that saving throw.
    until(storyId, walter());
    const again = cast(storyId, walter(), "Fear", [sarah()], { again: true });
    expect(again.cast).toMatchObject({ how: "again" });
    expect(JSON.stringify(again.cast)).toContain(ADV);
  });

  it("gives no Advantage against what a Humanoid left", async () => {
    const storyId = await ready({ kind: "Humanoid" });
    until(storyId, walter());
    bookDice.d20 = () => 5;
    cast(storyId, walter(), "Fear", [sarah()]);
    next(storyId);
    until(storyId, sam());
    cast(storyId, sam(), P, [sarah()]);
    expect(rollLean(t.world, storyId, sarah(), { kind: "save", ability: "wis", label: "Fear" }).better.join(" ")).not.toContain(P);
  });

  it("lasts outside a fight as well, for its ten minutes", async () => {
    const storyId = await ready({ kind: "Undead" }, false);
    cast(storyId, sam(), P, [sarah()]);
    expect(has(storyId, sarah())).toEqual(["guarded"]);
    const blow = hit(storyId, walter(), sarah());
    expect(blow.attack!.because).toContain(WHY("Sarah", "an Undead"));
  });
});
