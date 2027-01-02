// What a hit leaves that goes on working after the blow (docs/rulebook.md R219): no healing, a fire, what is taken from a
// score or from the Hit Point maximum until a Long Rest, a stone that comes with the second saving throw, and how somebody
// falls. Each against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import { BURNS } from "../../src/shared/rulebook-fire.ts";
import { applyEvent, endures, enduredBy, freshStanding, type BookEvent } from "../../src/shared/rulebook-full.ts";
import { weakened } from "../../src/shared/rulebook-hits.ts";
import { lastingOf, type Given } from "../../src/shared/rulebook-lasting.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { readRider, type RiderDoes } from "../../src/shared/rulebook-rider.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, rollCheck, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { sheetIn } from "../../src/server/rulebook/shape.ts";
import { lastingNow, linesNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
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
    (book.section(id)?.section.blocks ?? book.entry(id)!.at.section.blocks)
      .map((b: RuleBlock) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
      .join("\n"),
  );

const SAM = "Sam Calloway";
const WALTER = "Walter Brask";

describe("what the book says", () => {
  it("a fire, a Long Rest and Chill Touch", () => {
    const fire = words("rules-glossary/rules-definitions/burning-hazard");
    expect(fire).toContain("A burning creature or object takes 1d4 Fire damage at the start of each of its turns.");
    expect(fire).toContain("As an action, you can extinguish fire on yourself by giving yourself the Prone condition and rolling on the ground. The fire also goes out if it is doused, submerged, or suffocated.");
    expect(BURNS).toEqual({ count: 1, sides: 4, kind: "Fire" });
    const rest = words("rules-glossary/rules-definitions/long-rest");
    expect(rest).toContain("If your Hit Point maximum was reduced, it returns to normal.");
    expect(rest).toContain("If any of your ability scores were reduced, they return to normal.");
    expect(words("spell:chill-touch")).toContain("it can't regain Hit Points until the end of your next turn");
  });

  const each: readonly [string, string, string, RiderDoes][] = [
    ["Bearded Devil", "Beard", "Until this poison ends, the target can't regain Hit Points.", { does: "festers" }],
    ["Bone Devil", "Infernal Sting", "While Poisoned, the target can't regain Hit Points.", { does: "festers" }],
    ["Fire Elemental", "Burn", "If the target is a creature or a flammable object, it starts burning.", { does: "burns" }],
    ["Magmin", "Touch", "If the target is a creature or a flammable object that isn't being worn or carried, it starts burning.", { does: "burns" }],
    // An attack in the app is always at somebody, and this is about things.
    ["Horned Devil", "Hurl Flame", "If the target is a flammable object that isn't being worn or carried, it starts burning.", { does: "returns" }],
    ["Specter", "Life Drain", "If the target is a creature, its Hit Point maximum decreases by an amount equal to the damage taken.", { does: "drains" }],
    ["Clay Golem", "Slam", "And the target's Hit Point maximum decreases by an amount equal to the Acid damage taken.", { does: "drains", kind: "Acid" }],
    ["Shadow", "Draining Swipe", "And the target's Strength score decreases by 1d4. The target dies if this reduces that score to 0.", { does: "weakens", ability: "str", dice: { count: 1, sides: 4 } }],
    ["Cockatrice", "Petrifying Bite", "Second Failure: The target has the Petrified condition, instead of the Restrained condition, for 24 hours.", { does: "leaves", what: ["restrained"], until: "their-end", save: { ability: "con", dc: 11 }, again: { what: "petrified", minutes: 1440 } }],
    ["Homunculus", "Bite", "Failure by 5 or More: The target has the Poisoned condition for 1 minute. While Poisoned, the target has the Unconscious condition, which ends early if the target takes any damage.", { does: "leaves", what: ["poisoned"], until: "end", save: { ability: "con", dc: 12 }, deep: { by: 5, what: "unconscious" } }],
    ["Mimic", "Pseudopod", "Ability checks made to escape this grapple have Disadvantage.", { does: "tight" }],
    ["Phase Spider", "Bite", "If this damage reduces the target to 0 Hit Points, the target becomes Stable, and it has the Poisoned condition for 1 hour. While Poisoned, the target also has the Paralyzed condition.", { does: "fells", at0: "stable", what: "paralyzed", minutes: 60 }],
    ["Vampire Familiar", "Umbral Dagger", "the target becomes Stable but has the Poisoned condition for 1 hour.", { does: "fells", at0: "stable", what: "paralyzed", minutes: 60 }],
    ["Gibbering Mouther", "Bite", "The target dies if it is reduced to 0 Hit Points by this attack.", { does: "fells", at0: "dies", gone: "eaten" }],
    ["Mummy", "Rotting Fist", "A creature dies and turns to dust if reduced to 0 Hit Points by this attack.", { does: "fells", at0: "dies", gone: "dust" }],
  ];
  it.each(each)("the %s's %s", (creature, attack, says, reads) => {
    expect(plain(rider(creature, attack))).toContain(says);
    expect(does(creature, attack)).toContainEqual(reads);
  });
});

describe("how somebody falls", () => {
  const blow = (taken: number, more: Record<string, unknown> = {}): Extract<BookEvent, { type: "damage" }> => ({ type: "damage", personId: 1, who: SAM, amount: taken, kind: "", taken, crit: false, knockOut: false, max: 20, fate: "saves", because: [], ...more }) as never;
  const from = (hp: number) => ({ ...freshStanding(20), hp });
  it("Stable, or dead, where the hit says so, and a monster as anybody else", () => {
    expect(applyEvent(from(5), blow(9)).state).toBe("dying");
    expect(applyEvent(from(5), blow(9, { at0: "stable" }))).toMatchObject({ hp: 0, state: "stable", spared: false });
    expect(applyEvent(from(5), blow(9, { at0: "stable", fate: "dies" })).state).toBe("stable");
    expect(applyEvent(from(5), blow(9, { at0: "dies" })).state).toBe("dead");
    // Not brought to 0, nothing of it is so; and a blow that kills outright still does.
    expect(applyEvent(from(15), blow(9, { at0: "dies" }))).toMatchObject({ hp: 6, state: "up" });
    expect(applyEvent(from(5), blow(25, { at0: "stable" })).state).toBe("dead");
    // Somebody the dice may not kill in this world is not killed by this either.
    expect(applyEvent(from(5), blow(9, { at0: "dies", fate: "spared" }))).toMatchObject({ state: "stable", spared: true });
  });
  it("Relentless Endurance answers what reduces them to 0, not what kills them outright", () => {
    expect(endures(from(5), blow(9, { endure: true }))).toBe(true);
    expect(endures(from(5), blow(9, { endure: true, at0: "stable" }))).toBe(true);
    expect(endures(from(5), blow(9, { endure: true, at0: "dies" }))).toBe(false);
    expect(endures(from(5), blow(9, { ward: true, at0: "dies" }))).toBe(true);
  });
  it("whoever has nothing left of a score dies of it, unless a Death Ward stands before them", () => {
    expect(words("spell:death-ward")).toContain("If the spell is still in effect when the target is subjected to an effect that would kill it instantly without dealing damage, that effect is negated against the target, and the spell ends.");
    expect(applyEvent(from(20), blow(3, { spent: true })).state).toBe("dead");
    const warded = blow(3, { spent: true, ward: true });
    expect(applyEvent(from(20), warded)).toMatchObject({ hp: 17, state: "up" });
    expect(enduredBy(from(20), warded)).toBe("ward");
  });
});

describe("a lower Strength", () => {
  const scores = { str: 16, dex: 12, con: 10, int: 10, wis: 10, cha: 10 };
  const sword = { name: "Longsword", reach: "melee", span: "", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  const at = (attack: Record<string, unknown>, by: number, more: Record<string, unknown> = {}) => weakened({ scores: { ...scores, ...more }, attacks: [attack] } as never, { str: by }).attacks![0]!;
  it("takes its modifier off what is swung with it, and off nothing else", () => {
    expect(at(sword, 1)).toMatchObject({ bonus: 4, damage: [{ plus: 2 }] });
    expect(at(sword, 6)).toMatchObject({ bonus: 2, damage: [{ plus: 0 }] });
    expect(at(sword, 8)).toMatchObject({ bonus: 1, damage: [{ plus: -1 }] });
    // 17 to 16 is the same modifier.
    expect(at(sword, 1, { str: 17 })).toMatchObject({ bonus: 5, damage: [{ plus: 3 }] });
    const bow = { ...sword, name: "Longbow", reach: "ranged", bonus: 3, damage: [{ count: 1, sides: 8, plus: 1, kind: "Piercing" }] };
    expect(at(bow, 6)).toEqual(bow);
    // The blow of a second weapon has no modifier on its damage to lose.
    expect(at({ ...sword, name: "Handaxe", damage: [{ count: 1, sides: 6, plus: 0, kind: "Slashing" }] }, 2)).toMatchObject({ bonus: 4, damage: [{ plus: 0 }] });
  });
  it("leaves a dagger to Dexterity once that is the better", () => {
    const dagger = { ...sword, name: "Dagger", damage: [{ count: 1, sides: 4, plus: 3, kind: "Piercing" }] };
    expect(at(dagger, 2)).toMatchObject({ bonus: 4, damage: [{ plus: 2 }] });
    expect(at(dagger, 8)).toMatchObject({ bonus: 3, damage: [{ plus: 1 }] });
  });
  it("goes by what its damage adds where the book has no weapon of that name", () => {
    expect(at({ ...sword, name: "Bite" }, 2)).toMatchObject({ bonus: 4 });
    expect(at({ ...sword, name: "Sting", bonus: 3, damage: [{ count: 1, sides: 4, plus: 1, kind: "Piercing" }] }, 6)).toMatchObject({ bonus: 3, damage: [{ plus: 1 }] });
  });
  it("changes nothing where nothing is lower", () => {
    const sheet = { scores, attacks: [sword] } as never;
    expect(weakened(sheet, {})).toBe(sheet);
  });
});

describe("what the lines keep of it", () => {
  const gives = (...all: Partial<Given>[]) => ({ gives: all.map((g) => ({ personId: 2, who: "Sarah", by: 1, source: "Life Drain", until: "fight", ...g }) as Given) });
  it("lasts past the fight and a new scene until they finish a Long Rest, and adds up", () => {
    const drain = gives({ what: "hp-max", amount: -6, rest: true });
    const start = { fight: { type: "start", turn: 1, fighters: [], round: 1 } } as never;
    const ends = { fight: { type: "end" } } as never;
    expect(lastingOf([start, drain, drain, ends, { newScene: "" }]).map((g) => g.amount)).toEqual([-12]);
    expect(lastingOf([drain, { rest: { kind: "short", people: [2] } }])).toHaveLength(1);
    expect(lastingOf([drain, { rest: { kind: "long", people: [1] } }])).toHaveLength(1);
    expect(lastingOf([drain, { rest: { kind: "long", people: [2], broken: { by: "" } } }])).toHaveLength(1);
    expect(lastingOf([drain, { rest: { kind: "long", people: [2] } }])).toEqual([]);
  });
  it("what rides on a condition goes when that goes", () => {
    const sting = gives({ what: "poisoned" }, { what: "unhealed", upon: "poisoned" });
    const start = { fight: { type: "start", turn: 1, fighters: [], round: 1 } } as never;
    expect(lastingOf([start, sting]).map((g) => g.what)).toEqual(["poisoned", "unhealed"]);
    expect(lastingOf([start, sting, { lifts: [{ personId: 2, what: "poisoned" }] }])).toEqual([]);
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
  /** A creature's attacks are Walter's, against Sam with Sarah beside them. Walter comes first. */
  const begun = async (creature: string, more: { sam?: Record<string, unknown>; sarah?: Record<string, unknown>; walter?: Record<string, unknown> } = {}): Promise<void> => {
    setSheet(t.world, walter(), { vitals: vitals(9), attacks: beast(creature).attacks, ...more.walter } as never);
    setSheet(t.world, sam(), { scores, vitals: vitals(5), attacks: [club], ...more.sam } as never);
    setSheet(t.world, sarah(), { scores, vitals: vitals(1), attacks: [club], ...more.sarah } as never);
    storyId = await startStory(t, [WALTER, "Sarah"]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: walter(), side: "against", surprised: false }, { personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }] }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
  };
  const until = (who: number): void => {
    do fightDo(t.world, storyId, { do: "next" }, quiet);
    while (fightNow(t.world, storyId)!.turn !== who);
  };
  const strike = (attack: string, at = sam(), by = walter()): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack }, quiet);
  const heal = (who: number, amount: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "heal", personId: who, amount }, quiet) as never;
  const hurt = (who: number, amount: number): void => void changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, quiet);
  const hp = (who: number): number => standingNow(t.world, storyId, who).hp;
  const state = (who: number): string => standingNow(t.world, storyId, who).state;
  const max = (who: number): number => vitalsNow(t.world, storyId, who).hpMax;
  const on = (who: number, what: Given["what"]): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who && g.what === what);
  const has = (who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name.toLowerCase()).sort();
  const last = (): DiceRoll => linesNow(t.world, storyId).at(-1)!;
  const said = (): string => t.world.listMessages(storyId).filter((m) => m.kind === "dice").at(-1)!.text;

  it("nobody whose wounds Chill Touch keeps open is healed, by hand, by a spell or by a 20 on a Death Saving Throw, until the caster's next turn ends", async () => {
    const wizard = { casting: { ability: "int", dc: 12, attack: 9, slots: [4], spells: [{ name: "Chill Touch", entry: "spell:chill-touch", ready: true }] } };
    const cleric = { casting: { ability: "wis", dc: 12, attack: 4, slots: [4], spells: [{ name: "Cure Wounds", entry: "spell:cure-wounds", ready: true }] } };
    await begun("Goblin Warrior", { walter: wizard, sarah: cleric });
    castSpell(t.world, storyId, { personId: walter(), spell: "Chill Touch", targets: [sam()] }, quiet);
    const now = hp(sam());
    expect(now).toBeLessThan(60);
    expect(on(sam(), "unhealed")).toHaveLength(1);
    const by = heal(sam(), 10);
    expect(by.book).toMatchObject({ type: "heal", amount: 0, barred: "Chill Touch" });
    expect(said()).toContain("Nothing heals Sam Calloway now: Chill Touch keeps their wounds open.");
    until(sarah());
    castSpell(t.world, storyId, { personId: sarah(), spell: "Cure Wounds", targets: [sam()], slot: 1 }, quiet);
    expect(hp(sam())).toBe(now);
    // Down, and a 20 on the die: a success, and nobody is on their feet of it.
    hurt(sam(), now);
    expect(state(sam())).toBe("dying");
    bookDice.d20 = () => 20;
    until(walter());
    expect(on(sam(), "unhealed")).toHaveLength(1);
    until(sam());
    // Walter's turn has ended since: this 20 is a 20.
    expect(on(sam(), "unhealed")).toEqual([]);
    expect([state(sam()), hp(sam())]).toEqual(["up", 1]);
    heal(sam(), 10);
    expect(hp(sam())).toBe(11);
  });

  it("a 20 while nothing heals them is a success and no more", async () => {
    await begun("Goblin Warrior", { walter: { casting: { ability: "int", dc: 12, attack: 9, slots: [], spells: [{ name: "Chill Touch", entry: "spell:chill-touch", ready: true }] } }, sam: { vitals: vitals(5, { hpMax: 3 }) } });
    castSpell(t.world, storyId, { personId: walter(), spell: "Chill Touch", targets: [sam()] }, quiet);
    if (state(sam()) === "up") hurt(sam(), hp(sam()));
    bookDice.d20 = () => 20;
    until(sam());
    expect(standingNow(t.world, storyId, sam())).toMatchObject({ hp: 0, state: "dying", successes: 1 });
  });

  it("a Bearded Devil's poison keeps every wound open for as long as it lasts, and no longer", async () => {
    await begun("Bearded Devil");
    strike("Beard");
    expect(has(sam())).toContain("poisoned");
    const now = hp(sam());
    heal(sam(), 5);
    expect(hp(sam())).toBe(now);
    until(walter());
    expect([on(sam(), "poisoned"), on(sam(), "unhealed")]).toEqual([[], []]);
    heal(sam(), 5);
    expect(hp(sam())).toBe(now + 5);
  });

  it("and not at all somebody no poison takes hold of", async () => {
    await begun("Bearded Devil", { sam: { vitals: vitals(5, { proof: ["poisoned"] }) } });
    strike("Beard");
    expect([has(sam()), on(sam(), "unhealed")]).toEqual([[], []]);
  });

  it("a Fire Elemental sets them on fire: 1d4 as each of their turns begins, until they go to the ground and roll it out", async () => {
    await begun("Fire Elemental");
    strike("Burn");
    const now = hp(sam());
    expect(on(sam(), "burning")).toHaveLength(1);
    expect(said()).toContain("Sam Calloway is on fire, and burns as each of their turns begins until it is put out.");
    until(sam());
    expect(hp(sam())).toBe(now - 2);
    expect(last().book).toMatchObject({ type: "damage", kind: "Fire", taken: 2 });
    expect(JSON.stringify(last())).toContain("Burning: 1d4 as their turn begins, 2.");
    grab(t.world, storyId, { personId: sam(), targetId: sam(), does: "douse" }, quiet);
    expect(said()).toBe("Sam Calloway throws themself to the ground and rolls until the fire is out.");
    expect([on(sam(), "burning"), has(sam())]).toEqual([[], ["prone"]]);
    // It took their action, and there is no fire left to put out.
    expect(() => strike("Club", walter(), sam())).toThrow();
    expect(() => grab(t.world, storyId, { personId: sam(), targetId: sam(), does: "douse" }, quiet)).toThrow("Sam Calloway is not on fire.");
    until(sam());
    expect(hp(sam())).toBe(now - 2);
  });

  it("a friend beside them can smother it, two blows are one fire, and it ends with the fight", async () => {
    await begun("Fire Elemental");
    strike("Burn");
    until(sarah());
    grab(t.world, storyId, { personId: sarah(), targetId: sam(), does: "douse" }, quiet);
    expect([on(sam(), "burning"), has(sam()), has(sarah())]).toEqual([[], [], []]);
    until(walter());
    strike("Burn");
    until(walter());
    strike("Burn");
    expect(said()).toContain("Sam Calloway is still on fire.");
    expect(on(sam(), "burning")).toHaveLength(1);
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(on(sam(), "burning")).toEqual([]);
  });

  it("a fire can be put out in words, and the narrator is told who burns", async () => {
    const people = [
      { personId: 1, name: SAM },
      { personId: 2, name: "Sarah" },
    ];
    expect(TELL_RULES).toContain('{"do": "put out", "who": "", "target": "who is on fire"}');
    const read = (deed: Record<string, unknown>) => readTell(JSON.stringify({ says: "Smoke, and no more flames.", does: [deed], uses: "action" }), people);
    expect(read({ do: "put out", who: SAM, target: "Sarah" })).toMatchObject({ uses: "none", does: [{ do: "grab", who: 1, target: 2, does: "douse" }] });
    expect(read({ do: "put out", who: SAM })!.does).toEqual([{ do: "grab", who: 1, target: 1, does: "douse" }]);

    await begun("Fire Elemental");
    strike("Burn");
    until(sam());
    await tellInFight(t.app, t.world, storyId, { text: "I put out the fire." }, quiet);
    expect(standinHeard.at(-1)!.all).toMatch(/Sam Calloway \(the player's character\): [^\n]*\nOn fire\./);
    expect(on(sam(), "burning")).toEqual([]);
  });

  it("getting out of a Mimic's grip is rolled with Disadvantage", async () => {
    await begun("Mimic");
    strike("Pseudopod");
    expect(on(sam(), "grappled")[0]).toMatchObject({ escape: 13, tight: true });
    until(sam());
    const out = grab(t.world, storyId, { personId: sam(), targetId: walter(), does: "escape" }, quiet);
    expect(out.use!.saves![0]).toMatchObject({ mode: "disadvantage", dice: [12, 12] });
  });

  it("a Specter takes the damage from their maximum too: they are healed only so far until a Long Rest", async () => {
    await begun("Specter", { sam: { vitals: vitals(5, { hpMax: 40 }) } });
    const first = strike("Life Drain").book as { taken: number };
    expect(first.taken).toBeGreaterThan(0);
    expect([max(sam()), hp(sam())]).toEqual([40 - first.taken, 40 - first.taken]);
    expect(said()).toContain("Part of Sam Calloway's life goes with the blow: until they finish a Long Rest they can be healed only so far.");
    until(walter());
    const both = first.taken + (strike("Life Drain").book as { taken: number }).taken;
    expect([max(sam()), hp(sam())]).toEqual([40 - both, 40 - both]);
    heal(sam(), 30);
    expect(hp(sam())).toBe(40 - both);
    // Past the fight, a new scene and an hour's rest.
    fightDo(t.world, storyId, { do: "end" }, quiet);
    t.play.endScene(t.world, storyId, { scene: { place: "The yard", storyTime: "", weather: "" }, castIds: [walter(), sarah()] });
    expect(max(sam())).toBe(40 - both);
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam(), dice: 0 }] }, quiet);
    expect(max(sam())).toBe(40 - both);
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect([max(sam()), hp(sam())]).toEqual([40, 40]);
  });

  it("whoever is brought down by it has the lower maximum as well, and Resistance makes the loss less", async () => {
    await begun("Specter", { sam: { vitals: vitals(5, { hpMax: 4, deathSaves: true }) }, sarah: { vitals: vitals(1, { resist: ["Necrotic"] }) } });
    const half = strike("Life Drain", sarah()).book as { taken: number; amount: number };
    expect(half.taken).toBe(Math.floor(half.amount / 2));
    expect(max(sarah())).toBe(60 - half.taken);
    until(walter());
    bookDice.die = () => 1;
    hurt(sam(), 1);
    const down = strike("Life Drain").book as { taken: number };
    expect(state(sam())).toBe(down.taken >= 7 ? "dead" : down.taken >= 3 ? "dying" : "up");
    if (state(sam()) !== "dead") expect(max(sam())).toBe(Math.max(1, 4 - down.taken));
  });

  it("of a Clay Golem's blow only the Acid is taken from the maximum", async () => {
    await begun("Clay Golem");
    const blow = strike("Slam");
    const acid = blow.attack!.damage.find((d) => d.kind === "Acid")!.total;
    expect((blow.book as { taken: number }).taken).toBeGreaterThan(acid);
    expect(max(sam())).toBe(60 - acid);
  });

  it("a Shadow takes their Strength, and with it what they strike with, until a Long Rest", async () => {
    await begun("Shadow");
    strike("Draining Swipe");
    expect(said()).toContain("The strength goes out of Sam Calloway: their Strength is 2 lower until they finish a Long Rest.");
    expect(sheetIn(t.world, storyId, sam())).toMatchObject({ scores: { str: 12 }, attacks: [{ bonus: 3, damage: [{ plus: 1 }] }] });
    until(sam());
    expect(strike("Club", walter(), sam()).attack).toMatchObject({ bonus: 3 });
    until(walter());
    strike("Draining Swipe");
    expect(sheetIn(t.world, storyId, sam()).scores.str).toBe(10);
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(rollCheck(t.world, storyId, { personId: sam(), kind: "check", ability: "str", dc: 10 }, quiet).check!.modifier).toBe(0);
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(sheetIn(t.world, storyId, sam())).toMatchObject({ scores: { str: 14 }, attacks: [{ bonus: 4 }] });
  });

  it("and with the last of it their life, however hale they are, where the dice may kill them", async () => {
    setSetting(t.world, { mode: "full", ownMayDie: true });
    await begun("Shadow", { sam: { scores: { ...scores, str: 4 } } });
    strike("Draining Swipe");
    expect([state(sam()), sheetIn(t.world, storyId, sam()).scores.str]).toEqual(["up", 2]);
    until(walter());
    strike("Draining Swipe");
    expect(state(sam())).toBe("dead");
    expect(said()).toContain("Sam Calloway dies.");
  });

  it("the player's own character, whom the dice may not kill, is left at death's door by it", async () => {
    await begun("Shadow", { sam: { scores: { ...scores, str: 1 } } });
    strike("Draining Swipe");
    expect(standingNow(t.world, storyId, sam())).toMatchObject({ hp: 0, state: "stable", spared: true });
  });

  it("a Cockatrice holds them, and turns them to stone for a day when the second saving throw fails too", async () => {
    await begun("Cockatrice");
    // A 15 keeps it off them altogether.
    const dice = [12, 15];
    bookDice.d20 = () => dice.shift() ?? 5;
    strike("Petrifying Bite");
    expect(said()).toContain("Sam Calloway shakes it off.");
    expect(has(sam())).toEqual([]);
    until(walter());
    dice.push(12, 5);
    strike("Petrifying Bite");
    expect(said()).toContain("Sam Calloway is held fast. As their next turn ends they make the saving throw again, and a failed one is worse: Sam Calloway is turned to stone for a day.");
    expect(has(sam())).toEqual(["restrained"]);
    until(sam());
    until(sarah());
    expect(has(sam())).toEqual(["petrified"]);
    expect(on(sam(), "petrified")[0]).toMatchObject({ minutes: 1440 });
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(has(sam())).toEqual(["petrified"]);
  });

  it("and lets go of whoever makes the second", async () => {
    await begun("Cockatrice");
    const dice = [12, 5];
    bookDice.d20 = () => dice.shift() ?? 18;
    strike("Petrifying Bite");
    expect(has(sam())).toEqual(["restrained"]);
    until(sam());
    until(sarah());
    expect(has(sam())).toEqual([]);
  });

  it("a Homunculus leaves them sick, or asleep for a minute when they fail by 5 or more, until something hurts them", async () => {
    await begun("Homunculus");
    const dice = [12, 8];
    bookDice.d20 = () => dice.shift() ?? 12;
    strike("Bite");
    expect(has(sam())).toEqual(["poisoned"]);
    until(walter());
    until(sam());
    expect(has(sam())).toEqual([]);
    until(walter());
    dice.push(12, 7);
    strike("Bite");
    expect(said()).toContain("Sam Calloway is sick with poison for a minute. They are unconscious for as long, or until something hurts them.");
    expect(has(sam())).toEqual(["poisoned", "unconscious"]);
    until(walter());
    until(sam());
    expect(has(sam())).toContain("unconscious");
    hurt(sam(), 1);
    expect(has(sam()).filter((c) => c !== "prone")).toEqual(["poisoned"]);
  });

  it("whom a Phase Spider brings down is not dying, and cannot move for an hour even when woken", async () => {
    await begun("Phase Spider", { sam: { vitals: vitals(5, { hpMax: 12 }) } });
    hurt(sam(), 9);
    strike("Bite");
    expect(state(sam())).toBe("stable");
    expect(said()).toContain("Sam Calloway falls: unconscious, and not dying.");
    heal(sam(), 5);
    expect(state(sam())).toBe("up");
    expect(has(sam())).toEqual(expect.arrayContaining(["paralyzed", "poisoned"]));
    expect(on(sam(), "paralyzed")[0]).toMatchObject({ minutes: 60, upon: "poisoned" });
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(has(sam())).toEqual(expect.arrayContaining(["paralyzed", "poisoned"]));
  });

  it("whom a Mummy brings down is dead", async () => {
    setSetting(t.world, { mode: "full", ownMayDie: true });
    await begun("Mummy", { sam: { vitals: vitals(5, { hpMax: 30 }) } });
    hurt(sam(), 28);
    strike("Rotting Fist");
    expect(state(sam())).toBe("dead");
  });

  it("Greater Restoration gives back what was taken from a score, or from the maximum", async () => {
    const text = words("spell:greater-restoration");
    expect(text).toContain("Any reduction to one of the target's ability scores");
    expect(text).toContain("Any reduction to the target's Hit Point maximum");
    const cleric = { casting: { ability: "wis", dc: 12, attack: 4, slots: [4, 3, 3, 3, 3], spells: [{ name: "Greater Restoration", entry: "spell:greater-restoration", ready: true }] } };
    await begun("Shadow", { sarah: cleric });
    strike("Draining Swipe");
    setSheet(t.world, walter(), { vitals: vitals(9), attacks: beast("Specter").attacks } as never);
    until(walter());
    strike("Life Drain");
    const lower = max(sam());
    expect(lower).toBeLessThan(60);
    until(sarah());
    const cast = (more: Record<string, unknown> = {}) => castSpell(t.world, storyId, { personId: sarah(), spell: "Greater Restoration", targets: [sam()], slot: 5, ...more }, quiet);
    expect(() => cast()).toThrow("say which");
    cast({ choice: "A lowered score" });
    expect([sheetIn(t.world, storyId, sam()).scores.str, max(sam())]).toEqual([14, lower]);
    until(sarah());
    cast();
    expect(max(sam())).toBe(60);
  });
});
