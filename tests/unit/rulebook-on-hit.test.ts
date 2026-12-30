// The spells cast as a blow lands (docs/rulebook.md R134): Divine Smite, Searing Smite, Shining Smite and Ensnaring
// Strike are held to the hit they follow, go at the one who was hit, and their extra damage is rolled by the app,
// twice the dice on a Critical Hit. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { ON_HIT, RANGED_WEAPONS, hitDropped, hitFor, madeWith, noHitWhy, notTheOneHit, onHit, onHitDamage, onHitKeeps, onHitSays, wrongHit, type HitLine } from "../../src/shared/rulebook-on-hit.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { castResultWords } from "../../src/shared/rulebook-short.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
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
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spell = (name: string): string => words(`spells/spell-descriptions/${name.toLowerCase().replace(/ /g, "-")}`);
const spells = book.ofKind("spell") as SpellEntry[];
const timeOf = (name: string): string => (spells.find((s) => s.name === name) ?? fail(`no spell ${name}`)).castingTime;

describe("what the book says", () => {
  it("four spells are cast immediately after hitting, and no other", () => {
    expect(spells.filter((s) => /immediately after hitting/.test(s.castingTime)).map((s) => s.name).sort()).toEqual(Object.keys(ON_HIT).sort());
    expect(timeOf("Divine Smite")).toBe("Bonus Action, which you take immediately after hitting a target with a Melee weapon or an Unarmed Strike");
    expect(timeOf("Searing Smite")).toBe("Bonus Action, which you take immediately after hitting a target with a Melee weapon or an Unarmed Strike");
    expect(timeOf("Shining Smite")).toBe("Bonus Action, which you take immediately after hitting a creature with a Melee weapon or an Unarmed Strike");
    expect(timeOf("Ensnaring Strike")).toBe("Bonus Action, which you take immediately after hitting a creature with a weapon");
    for (const [name, rule] of Object.entries(ON_HIT)) expect(/with a Melee weapon or an Unarmed Strike$/.test(timeOf(name)) ? "melee" : "weapon", name).toBe(rule.with);
  });

  it("each adds its own dice to the attack, one more for each spell slot level above its own", () => {
    expect(spell("Divine Smite")).toContain("The target takes an extra 2d8 Radiant damage from the attack. The damage increases by 1d8 if the target is a Fiend or an Undead.");
    expect(spell("Divine Smite")).toContain("The damage increases by 1d8 for each spell slot level above 1.");
    expect(ON_HIT["Divine Smite"]).toEqual({ with: "melee", dice: { count: 2, sides: 8, kind: "Radiant" }, moreFor: ["Fiend", "Undead"] });
    expect(spell("Searing Smite")).toContain("As you hit the target, it takes an extra 1d6 Fire damage from the attack.");
    expect(spell("Searing Smite")).toContain("All the damage increases by 1d6 for each spell slot level above 1.");
    expect(ON_HIT["Searing Smite"]).toEqual({ with: "melee", dice: { count: 1, sides: 6, kind: "Fire" } });
    expect(spell("Shining Smite")).toContain("The target hit by the strike takes an extra 2d6 Radiant damage from the attack.");
    expect(spell("Shining Smite")).toContain("The damage increases by 1d6 for each spell slot level above 2.");
    expect(ON_HIT["Shining Smite"]).toEqual({ with: "melee", dice: { count: 2, sides: 6, kind: "Radiant" } });
    expect(spell("Ensnaring Strike")).toContain("As you hit the target, grasping vines appear on it, and it makes a Strength saving throw.");
    expect(ON_HIT["Ensnaring Strike"]).toEqual({ with: "weapon" });
    expect(spells.find((s) => s.name === "Shining Smite")!.level).toBe(2);
  });

  it("a weapon is Melee or Ranged by the Weapons table, and a Critical Hit rolls the other dice of the attack twice as well", () => {
    expect(words("equipment/weapons")).toContain("A weapon is classified as either Melee or Ranged. A Melee weapon is used to attack a target within 5 feet, whereas a Ranged weapon is used to attack at a greater distance.");
    const table = book.ofKind("weapon") as WeaponEntry[];
    expect([...RANGED_WEAPONS].sort()).toEqual(table.filter((w) => /Ranged/.test(w.category)).map((w) => w.name).sort());
    expect(table.filter((w) => !/Ranged/.test(w.category)).every((w) => /Melee/.test(w.category))).toBe(true);
    expect(words("playing-the-game/damage-and-healing/critical-hits")).toContain("If the attack involves other damage dice, such as from the Rogue's Sneak Attack feature, you also roll those dice twice.");
    expect(words("rules-glossary/rules-definitions/unarmed-strike")).toContain("Instead of using a weapon to make a melee attack, you can use a punch, kick, headbutt, or similar forceful blow.");
  });
});

describe("in words", () => {
  it("an attack is known by its weapon's name, and by how it was made where the book has no such weapon", () => {
    expect(madeWith({ name: "Longsword", how: "melee" })).toBe("melee");
    expect(madeWith({ name: "Longsword +1", how: "melee" })).toBe("melee");
    // A Melee weapon that is thrown is a Melee weapon still.
    expect(madeWith({ name: "Javelin", how: "ranged" })).toBe("melee");
    expect(madeWith({ name: "Longbow", how: "ranged" })).toBe("ranged");
    expect(madeWith({ name: "Hand Crossbow", how: "ranged" })).toBe("ranged");
    expect(madeWith({ name: "Unarmed Strike", how: "melee" })).toBe("unarmed");
    expect(madeWith({ name: "Claws", how: "melee" })).toBe("melee");
    expect(madeWith({ name: "Spit", how: "ranged" })).toBe("ranged");
  });

  it("a smite goes with a Melee weapon or an Unarmed Strike, and Ensnaring Strike with any weapon", () => {
    const smite = onHit("Divine Smite")!;
    const strike = onHit("Ensnaring Strike")!;
    expect(wrongHit("Divine Smite", smite, "Ann", { name: "Longsword", how: "melee" })).toBe("");
    expect(wrongHit("Divine Smite", smite, "Ann", { name: "Javelin", how: "ranged" })).toBe("");
    expect(wrongHit("Divine Smite", smite, "Ann", { name: "Unarmed Strike", how: "melee" })).toBe("");
    expect(wrongHit("Divine Smite", smite, "Ann", { name: "Longbow", how: "ranged" })).toBe("Divine Smite goes with a hit made with a Melee weapon or an Unarmed Strike, and Ann hit with Longbow, a Ranged weapon.");
    expect(wrongHit("Divine Smite", smite, "Ann", { name: "Spit", how: "ranged" })).toBe("Divine Smite goes with a hit made with a Melee weapon or an Unarmed Strike, and Ann hit with Spit, from a distance.");
    expect(wrongHit("Ensnaring Strike", strike, "Ann", { name: "Longbow", how: "ranged" })).toBe("");
    expect(wrongHit("Ensnaring Strike", strike, "Ann", { name: "Longsword", how: "melee" })).toBe("");
    expect(wrongHit("Ensnaring Strike", strike, "Ann", { name: "Unarmed Strike", how: "melee" })).toBe("Ensnaring Strike goes with a hit made with a weapon, and Ann hit with an Unarmed Strike.");
    expect(onHit("Fire Bolt")).toBeUndefined();
  });

  const [ann, bo, cy] = [1, 2, 3];
  const blow = (by: number, at: number, hit: boolean, crit = false): HitLine => ({ attack: { personId: by, targetId: at, target: at === bo ? "Bo" : "Cy", name: "Longsword", how: "melee", hit, crit }, spends: { personId: by } });
  const turn: HitLine = { fight: { type: "turn" } };

  it("the hit is the newest thing its caster did", () => {
    expect(hitFor([], ann)).toEqual({ none: "nothing" });
    expect(hitFor([blow(ann, bo, true)], ann)).toMatchObject({ hit: { targetId: bo, name: "Longsword", crit: false } });
    // Of two hits it is the later one; a miss after a hit, and the moment is gone.
    expect(hitFor([blow(ann, bo, true), blow(ann, cy, true, true)], ann)).toMatchObject({ hit: { targetId: cy, crit: true } });
    expect(hitFor([blow(ann, bo, true), blow(ann, cy, false)], ann)).toMatchObject({ none: "missed" });
    // Anything else of theirs since: a spell, a feature, a walk.
    expect(hitFor([blow(ann, bo, true), { cast: { personId: ann } }], ann)).toEqual({ none: "since" });
    expect(hitFor([blow(ann, bo, true), { use: { personId: ann } }], ann)).toEqual({ none: "since" });
    expect(hitFor([blow(ann, bo, true), { spends: { personId: ann } }], ann)).toEqual({ none: "since" });
    // What others did meanwhile takes nothing from it: whoever was hit answers with a Reaction.
    expect(hitFor([blow(ann, bo, true), { cast: { personId: bo } }, { use: { personId: cy } }, blow(cy, bo, false)], ann)).toMatchObject({ hit: { targetId: bo } });
    // Somebody else's hit is not theirs.
    expect(hitFor([blow(cy, bo, true)], ann)).toEqual({ none: "nothing" });
    // The turn passing, a fight beginning or ending, and it is over.
    expect(hitFor([blow(ann, bo, true), turn], ann)).toEqual({ none: "nothing" });
    expect(hitFor([blow(ann, bo, true), { fight: { type: "start" } }], ann)).toEqual({ none: "nothing" });
    expect(hitFor([blow(ann, bo, true), { fight: { type: "end" } }], ann)).toEqual({ none: "nothing" });
    expect(hitFor([blow(ann, bo, true), { fight: { type: "leave", next: "Cy" } }], ann)).toEqual({ none: "nothing" });
    // Somebody joining, or leaving on another's turn, passes no turn.
    expect(hitFor([blow(ann, bo, true), { fight: { type: "join" } }, { fight: { type: "leave", next: "" } }], ann)).toMatchObject({ hit: { targetId: bo } });
  });

  it("says why there is no hit to go with", () => {
    expect(noHitWhy("Divine Smite", "Ann", "nothing")).toBe("Divine Smite is cast as a blow lands, and Ann has hit nobody just now. They attack first, and cast it straight after an attack of theirs hits.");
    expect(noHitWhy("Divine Smite", "Ann", "missed")).toBe("Divine Smite is cast as a blow lands, and Ann's last attack missed. It waits for an attack of theirs that hits.");
    expect(noHitWhy("Divine Smite", "Ann", "since")).toBe("Divine Smite is cast straight after the hit, and Ann has done something else since their last attack. It waits for the next attack of theirs that hits.");
    expect(notTheOneHit("Divine Smite", "Bo")).toBe("Divine Smite goes at the one who was hit: Bo. Nobody else can be named for it.");
    expect(hitDropped("Divine Smite", "Bo", true)).toBe("Bo is dead already: the blow Divine Smite would go with dropped them, and there is nothing left for it to do.");
    expect(hitDropped("Divine Smite", "Bo", false)).toBe("Bo is at 0 Hit Points already: the blow Divine Smite would go with dropped them, and there is nothing left for it to do.");
  });

  it("the dice: the spell's own, one more for each slot level above it, and Divine Smite's one more for a Fiend or an Undead", () => {
    const smite = onHit("Divine Smite")!;
    expect(onHitDamage("Divine Smite", smite, { level: 1, slot: 1, target: "Bo", kind: "Humanoid" })).toEqual({ parts: [{ count: 2, sides: 8, plus: 0, kind: "Radiant" }], why: [] });
    expect(onHitDamage("Divine Smite", smite, { level: 1, slot: 3, target: "Bo", kind: "Humanoid" })).toEqual({ parts: [{ count: 4, sides: 8, plus: 0, kind: "Radiant" }], why: ["Divine Smite: 2d8 more with a level 3 spell slot."] });
    expect(onHitDamage("Divine Smite", smite, { level: 1, slot: 1, target: "Bo", kind: "Undead" })).toEqual({ parts: [{ count: 3, sides: 8, plus: 0, kind: "Radiant" }], why: ["Divine Smite: 1d8 more, since Bo is an Undead by their sheet."] });
    expect(onHitDamage("Divine Smite", smite, { level: 1, slot: 2, target: "Bo", kind: "Fiend" })).toEqual({
      parts: [{ count: 4, sides: 8, plus: 0, kind: "Radiant" }],
      why: ["Divine Smite: 1d8 more with a level 2 spell slot.", "Divine Smite: 1d8 more, since Bo is a Fiend by their sheet."],
    });
    // A sheet that says no kind: no die on a guess, and where it is mended.
    expect(onHitDamage("Divine Smite", smite, { level: 1, slot: 1, target: "Bo", kind: undefined })).toEqual({
      parts: [{ count: 2, sides: 8, plus: 0, kind: "Radiant" }],
      why: ['Divine Smite: no kind of creature is on Bo\'s sheet, so no die was added for a Fiend or an Undead. "Kind of creature" on their sheet says what they are.'],
    });
    expect(onHitDamage("Searing Smite", onHit("Searing Smite")!, { level: 1, slot: 2, target: "Bo", kind: "Undead" })).toEqual({ parts: [{ count: 2, sides: 6, plus: 0, kind: "Fire" }], why: ["Searing Smite: 1d6 more with a level 2 spell slot."] });
    expect(onHitDamage("Shining Smite", onHit("Shining Smite")!, { level: 2, slot: 2, target: "Bo", kind: undefined })).toEqual({ parts: [{ count: 2, sides: 6, plus: 0, kind: "Radiant" }], why: [] });
    expect(onHitDamage("Shining Smite", onHit("Shining Smite")!, { level: 2, slot: 4, target: "Bo", kind: "Humanoid" }).parts).toEqual([{ count: 4, sides: 6, plus: 0, kind: "Radiant" }]);
    expect(onHitDamage("Ensnaring Strike", onHit("Ensnaring Strike")!, { level: 1, slot: 3, target: "Bo", kind: "Humanoid" })).toEqual({ parts: [], why: [] });
  });

  it("the line and both forms say what it goes with", () => {
    expect(onHitSays("Ann", { with: "Longsword" })).toBe("It goes with Ann's hit with their Longsword.");
    expect(onHitSays("Ann", { with: "Longsword", crit: true })).toBe("It goes with Ann's hit with their Longsword, a Critical Hit: its dice are rolled twice.");
    expect(onHitKeeps(onHit("Divine Smite")!, { level: 1, slot: 2 })).toBe(
      "It goes with a hit: cast it straight after an attack with a Melee weapon or an Unarmed Strike hits, and it is for the one who was hit. The app rolls its 3d8 Radiant damage with the casting, and 1d8 more against a Fiend or an Undead by their sheet, twice the dice when the hit was a Critical Hit.",
    );
    expect(onHitKeeps(onHit("Searing Smite")!, { level: 1, slot: 1 })).toBe(
      "It goes with a hit: cast it straight after an attack with a Melee weapon or an Unarmed Strike hits, and it is for the one who was hit. The app rolls its 1d6 Fire damage with the casting, twice the dice when the hit was a Critical Hit.",
    );
    expect(onHitKeeps(onHit("Ensnaring Strike")!, { level: 1, slot: 1 })).toBe("It goes with a hit: cast it straight after an attack with a weapon hits, and it is for the one who was hit.");
    expect(castResultWords({ targetId: bo, target: "Bo", damage: [], strike: { with: "Longsword", crit: true } })).toBe("with the hit, a critical hit");
  });
});

describe("in a story", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    // Everyone hits with +5 against an Armor Class of 12: a 10 on the d20 hits, a 2 misses. Every other die is a 2.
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
  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const weapon = (name: string, reach: "melee" | "ranged" | "either") => ({
    name,
    reach,
    span: reach === "melee" ? "reach 5 ft." : reach === "ranged" ? "range 150/600 ft." : "reach 5 ft. or range 30/120 ft.",
    bonus: 5,
    damage: [{ count: 1, sides: 8, plus: 2, kind: "Slashing" as const }],
    rider: "",
  });
  const casting = () => ({ ability: "cha", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Divine Smite", "Searing Smite", "Shining Smite", "Ensnaring Strike", "Fire Bolt"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  const ready = async (his: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [weapon("Longsword", "melee"), weapon("Longbow", "ranged"), weapon("Javelin", "either")], casting: casting() } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [weapon("Longsword", "melee")] } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [weapon("Longsword", "melee")], ...his } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    t.play
      .getState(t.world, storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const last = (storyId: number): { text: string; dice: DiceRoll } => dice(storyId).at(-1)!;
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const slots = (storyId: number): number[] => castingView(t.world, storyId).find((c) => c.personId === sam())!.slots.map((s) => s.left);
  const cast = (storyId: number, name: string, more: Record<string, unknown> = {}, by = sam()): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, ...more }, quiet);
  const hit = (storyId: number, attack = "Longsword", more: Record<string, unknown> = {}, by = sam(), at = walter()): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, ...more }, quiet);
  const refusal = (run: () => unknown): string => {
    try {
      run();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    for (let n = 0; n < 6 && fightNow(t.world, storyId)!.turn !== sam(); n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
  };

  it("Divine Smite with no hit before it is refused, and nothing is spent", async () => {
    const storyId = await ready();
    const before = dice(storyId).length;
    expect(refusal(() => cast(storyId, "Divine Smite"))).toBe(noHitWhy("Divine Smite", "Sam Calloway", "nothing"));
    expect(refusal(() => cast(storyId, "Divine Smite", { targets: [walter()] }))).toBe(noHitWhy("Divine Smite", "Sam Calloway", "nothing"));
    expect(dice(storyId).length).toBe(before);
    expect(slots(storyId)[0]).toBe(4);
    // Cast with nothing rolled, the app asks nothing of it, as of any spell.
    expect(cast(storyId, "Divine Smite", { plain: true }).cast).toMatchObject({ spell: "Divine Smite", results: [] });
  });

  it("after a hit it goes at the one who was hit, and the app rolls its 2d8", async () => {
    const storyId = await ready();
    expect(hit(storyId).attack).toMatchObject({ hit: true, crit: false, name: "Longsword" });
    const was = hp(storyId, walter());
    const made = cast(storyId, "Divine Smite");
    expect(made.cast).toMatchObject({ spell: "Divine Smite", how: "slot", slot: 1 });
    const result = made.cast!.results[0]!;
    expect(result).toMatchObject({ targetId: walter(), target: "Walter Brask", strike: { with: "Longsword" } });
    expect(result.strike!.crit).toBeUndefined();
    expect(result.damage).toEqual([{ kind: "Radiant", dice: [2, 2], sides: 8, plus: 0, total: 4 }]);
    expect(result.book).toMatchObject({ type: "damage", personId: walter(), amount: 4, kind: "Radiant", taken: 4, crit: false });
    expect(hp(storyId, walter())).toBe(was - 4);
    expect(slots(storyId)[0]).toBe(3);
    const text = last(storyId).text;
    expect(text).toContain("Spell. Sam Calloway casts Divine Smite at Walter Brask. It goes with Sam Calloway's hit with their Longsword.");
    // The narrator reads how hard it was, never the number.
    expect(text).toContain("Walter Brask takes Radiant damage");
    // The same hit takes no second spell: the smite itself came since.
    expect(refusal(() => cast(storyId, "Searing Smite"))).toBe(noHitWhy("Searing Smite", "Sam Calloway", "since"));
    expect(slots(storyId)[0]).toBe(3);
  });

  it("naming the one who was hit is fine, and nobody else can be named", async () => {
    const storyId = await ready();
    hit(storyId);
    expect(refusal(() => cast(storyId, "Divine Smite", { targets: [sarah()] }))).toBe(notTheOneHit("Divine Smite", "Walter Brask"));
    expect(refusal(() => cast(storyId, "Divine Smite", { targets: [walter(), sarah()] }))).toBe(notTheOneHit("Divine Smite", "Walter Brask"));
    expect(slots(storyId)[0]).toBe(4);
    expect(cast(storyId, "Divine Smite", { targets: [walter()] }).cast!.results.map((r) => r.targetId)).toEqual([walter()]);
  });

  it("a miss has nothing for it to go with, and neither has a hit the narrator has told of", async () => {
    const storyId = await ready();
    bookDice.d20 = () => 2;
    expect(hit(storyId).attack!.hit).toBe(false);
    expect(refusal(() => cast(storyId, "Divine Smite"))).toBe(noHitWhy("Divine Smite", "Sam Calloway", "missed"));
    bookDice.d20 = () => 10;
    expect(hit(storyId).attack!.hit).toBe(true);
    // Sarah's blow in between is hers, and takes nothing from Sam's.
    expect(hit(storyId, "Longsword", {}, sarah()).attack!.hit).toBe(true);
    t.play.send(t.world, storyId, { text: "Sam steps back and catches his breath.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(refusal(() => cast(storyId, "Divine Smite"))).toBe(noHitWhy("Divine Smite", "Sam Calloway", "nothing"));
    expect(slots(storyId)[0]).toBe(4);
  });

  it("somebody else's blow in between takes nothing from the hit", async () => {
    const storyId = await ready();
    hit(storyId);
    expect(hit(storyId, "Longsword", {}, sarah()).attack!.hit).toBe(true);
    expect(cast(storyId, "Divine Smite").cast!.results[0]).toMatchObject({ targetId: walter(), strike: { with: "Longsword" } });
  });

  it("a Critical Hit rolls the spell's dice twice", async () => {
    const storyId = await ready();
    bookDice.d20 = () => 20;
    expect(hit(storyId).attack).toMatchObject({ hit: true, crit: true });
    const made = cast(storyId, "Divine Smite");
    const result = made.cast!.results[0]!;
    expect(result.strike).toEqual({ with: "Longsword", crit: true });
    expect(result.damage).toEqual([{ kind: "Radiant", dice: [2, 2, 2, 2], sides: 8, plus: 0, total: 8 }]);
    expect(result.book).toMatchObject({ type: "damage", amount: 8, kind: "Radiant", crit: true });
    expect(last(storyId).text).toContain("It goes with Sam Calloway's hit with their Longsword, a Critical Hit: its dice are rolled twice.");
  });

  it("a higher spell slot adds a die for each level, and a Fiend or an Undead by their sheet takes one more", async () => {
    const storyId = await ready({ kind: "Undead" });
    hit(storyId);
    const made = cast(storyId, "Divine Smite", { slot: 3 });
    expect(made.cast).toMatchObject({ slot: 3 });
    // 2d8, 2d8 more for a level 3 slot, 1d8 more for an Undead.
    expect(made.cast!.results[0]!.damage).toEqual([{ kind: "Radiant", dice: [2, 2, 2, 2, 2], sides: 8, plus: 0, total: 10 }]);
    expect(made.cast!.own).toEqual(expect.arrayContaining(["Divine Smite: 2d8 more with a level 3 spell slot.", "Divine Smite: 1d8 more, since Walter Brask is an Undead by their sheet."]));
    expect(slots(storyId)).toEqual([4, 4, 3, 4, 4]);
  });

  it("somebody whose sheet says no kind gets no die on a guess, and the line says where it is mended", async () => {
    // A sheet with a Challenge Rating and no kind: one taken from a stat block before sheets said what somebody is.
    const storyId = await ready({ challenge: { rating: "1", xp: 200 } });
    hit(storyId);
    const made = cast(storyId, "Divine Smite");
    expect(made.cast!.results[0]!.damage).toEqual([{ kind: "Radiant", dice: [2, 2], sides: 8, plus: 0, total: 4 }]);
    expect(made.cast!.own).toContain('Divine Smite: no kind of creature is on Walter Brask\'s sheet, so no die was added for a Fiend or an Undead. "Kind of creature" on their sheet says what they are.');
  });

  it("a smite goes with a Melee weapon, thrown or not, and with an Unarmed Strike, but with no Ranged weapon; Ensnaring Strike with any weapon and no Unarmed Strike", async () => {
    const storyId = await ready();
    expect(hit(storyId, "Longbow", { how: "ranged" }).attack).toMatchObject({ hit: true, how: "ranged" });
    expect(refusal(() => cast(storyId, "Divine Smite"))).toBe("Divine Smite goes with a hit made with a Melee weapon or an Unarmed Strike, and Sam Calloway hit with Longbow, a Ranged weapon.");
    expect(refusal(() => cast(storyId, "Shining Smite"))).toBe("Shining Smite goes with a hit made with a Melee weapon or an Unarmed Strike, and Sam Calloway hit with Longbow, a Ranged weapon.");
    expect(slots(storyId)).toEqual([4, 4, 4, 4, 4]);
    const snared = cast(storyId, "Ensnaring Strike");
    expect(snared.cast!.results[0]).toMatchObject({ targetId: walter(), strike: { with: "Longbow" }, save: { ability: "str" } });
    expect(last(storyId).text).toContain("It goes with Sam Calloway's hit with their Longbow. Saving throw for Walter Brask, Strength, against Ensnaring Strike");

    expect(hit(storyId, "Javelin", { how: "ranged" }).attack).toMatchObject({ hit: true, how: "ranged" });
    expect(cast(storyId, "Divine Smite").cast!.results[0]).toMatchObject({ strike: { with: "Javelin" }, book: { type: "damage", kind: "Radiant" } });

    expect(hit(storyId, "Unarmed Strike").attack).toMatchObject({ hit: true, name: "Unarmed Strike" });
    expect(refusal(() => cast(storyId, "Ensnaring Strike"))).toBe("Ensnaring Strike goes with a hit made with a weapon, and Sam Calloway hit with an Unarmed Strike.");
    expect(cast(storyId, "Divine Smite").cast!.results[0]).toMatchObject({ strike: { with: "Unarmed Strike" } });
  });

  it("Searing Smite burns with the hit, and Shining Smite lights up whoever was hit", async () => {
    const storyId = await ready();
    hit(storyId);
    const seared = cast(storyId, "Searing Smite", { slot: 2 });
    expect(seared.cast!.results[0]).toMatchObject({ targetId: walter(), strike: { with: "Longsword" }, book: { type: "damage", amount: 4, kind: "Fire" } });
    expect(seared.cast!.results[0]!.damage).toEqual([{ kind: "Fire", dice: [2, 2], sides: 6, plus: 0, total: 4 }]);
    expect(seared.cast!.own).toContain("Searing Smite: 1d6 more with a level 2 spell slot.");

    fight(storyId);
    hit(storyId);
    const shone = cast(storyId, "Shining Smite");
    expect(shone.cast).toMatchObject({ spell: "Shining Smite", slot: 2, concentration: true });
    expect(shone.cast!.results[0]).toMatchObject({ targetId: walter(), strike: { with: "Longsword" }, book: { type: "damage", amount: 4, kind: "Radiant" } });
    expect(shone.cast!.results[0]!.damage).toEqual([{ kind: "Radiant", dice: [2, 2], sides: 6, plus: 0, total: 4 }]);
    expect(shone.spends).toMatchObject({ personId: sam(), costs: ["bonus", "slot"] });
    expect(lastingNow(t.world, storyId).filter((g) => g.personId === walter() && g.source === "Shining Smite")).toMatchObject([{ what: "lit", by: sam() }]);
  });

  it("in a fight it takes the Bonus Action, and the moment is gone with a miss, anything else they do, or the turn", async () => {
    const storyId = await ready();
    fight(storyId);
    // Before any attack of this turn.
    expect(refusal(() => cast(storyId, "Divine Smite"))).toBe(noHitWhy("Divine Smite", "Sam Calloway", "nothing"));
    hit(storyId);
    const made = cast(storyId, "Divine Smite");
    expect(made.spends).toMatchObject({ personId: sam(), costs: ["bonus", "slot"] });
    expect(made.cast!.results[0]).toMatchObject({ targetId: walter(), book: { type: "damage", amount: 4, kind: "Radiant" } });
    // Round the table to Sam's next turn: the hit of the turn before is over.
    fightDo(t.world, storyId, { do: "next" }, quiet);
    for (let n = 0; n < 6 && fightNow(t.world, storyId)!.turn !== sam(); n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(refusal(() => cast(storyId, "Divine Smite"))).toBe(noHitWhy("Divine Smite", "Sam Calloway", "nothing"));
    // A new hit is a new moment, and a second spell after the first is none: the smite itself came since.
    hit(storyId);
    expect(cast(storyId, "Searing Smite").cast!.results[0]).toMatchObject({ targetId: walter(), book: { type: "damage", amount: 2, kind: "Fire" } });
    expect(refusal(() => cast(storyId, "Divine Smite"))).toBe(noHitWhy("Divine Smite", "Sam Calloway", "since"));
    expect(slots(storyId)[0]).toBe(2);
  });

  it("a blow that dropped them leaves nothing for it to do", async () => {
    const storyId = await ready({ vitals: vitals(3) });
    hit(storyId);
    expect(hp(storyId, walter())).toBe(0);
    expect(refusal(() => cast(storyId, "Divine Smite"))).toMatch(/^Walter Brask is (dead|at 0 Hit Points) already: the blow Divine Smite would go with dropped them, and there is nothing left for it to do\.$/);
    expect(slots(storyId)[0]).toBe(4);
  });

  it("damage of its own type meets their Resistance like any other", async () => {
    const storyId = await ready({ vitals: vitals(200, { resist: ["Radiant"] }) });
    bookDice.d20 = () => 20;
    hit(storyId);
    const result = cast(storyId, "Divine Smite").cast!.results[0]!;
    expect(result.book).toMatchObject({ type: "damage", amount: 8, taken: 4, kind: "Radiant" });
  });
});
