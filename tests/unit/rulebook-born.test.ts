// What a species lets a character choose, and what each choice does once it is
// chosen: a giant's gift, a dragon's breath, the spells of a lineage or a
// legacy, a Human's Origin feat. Each rule is held against the book's own
// sentence, and played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import { DRAGONS, GIANT_GIFTS, LINEAGES, ORIGIN_FEATS, bornAsks, bornOpen, bornResists, bornSpells, bornWith, readBorn, type Born, type BornBook } from "../../src/shared/rulebook-born.ts";
import { GIANT, INSPIRATION, classStateOf, type UsesView } from "../../src/shared/rulebook-classes.ts";
import type { BookEvent, Standing } from "../../src/shared/rulebook-full.ts";
import { bornAbility, playedSheet } from "../../src/shared/rulebook-played.ts";
import { SKILLS, TOOLS, plainSheet, type Sheet } from "../../src/shared/rulebook-play.ts";
import { giftTick } from "../../src/shared/rulebook-strikes.ts";
import type { SpellEntry } from "../../src/shared/rulebook.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, keptSheet, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { setOwnSpecies } from "../../src/server/rulebook/species.ts";
import { stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const SPECIES = "character-origins/character-species/species-descriptions";
const blocks = (id: string) => {
  const found = book.section(id)?.section.blocks;
  if (!found) throw new Error(`no section ${id}`);
  return found;
};
const words = (id: string): string => JSON.stringify(blocks(id)).replace(/\u2019/g, "'");
const table = (id: string): string[][] => (blocks(id).find((b) => b.type === "table") as unknown as { rows: string[][] }).rows;
const INSPIRED = words("rules-glossary/rules-definitions/heroic-inspiration");
const spells = book.ofKind("spell") as SpellEntry[];
const trades = [...SKILLS.map((s) => ({ id: s.id as string, name: s.name })), ...TOOLS.map((s) => ({ id: s.id as string, name: s.name }))];
const asBook = (more: Partial<BornBook> = {}): BornBook => ({ spells, trades, has: [], ...more });

describe("the choices the book gives", () => {
  it("has the six gifts of the giants, in the book's words", () => {
    const said = words(`${SPECIES}/goliath`);
    for (const g of GIANT_GIFTS) expect(said).toContain(`**${g.name} (${g.giant}).**`);
    expect(GIANT_GIFTS).toHaveLength(6);
    expect(said).toContain("you can use the chosen benefit a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest");
    expect(said).toContain("As a Bonus Action, you magically teleport up to 30 feet to an unoccupied space you can see.");
    expect(said).toContain("When you hit a target with an attack roll and deal damage to it, you can also deal 1d10 Fire damage to that target.");
    expect(said).toContain("you can also deal 1d6 Cold damage to that target and reduce its Speed by 10 feet until the start of your next turn.");
    expect(said).toContain("When you hit a Large or smaller creature with an attack roll and deal damage to it, you can give that target the Prone condition.");
    expect(said).toContain("When you take damage, you can take a Reaction to roll 1d12. Add your Constitution modifier to the number rolled and reduce the damage by that total.");
    expect(said).toContain("When you take damage from a creature within 60 feet of you, you can take a Reaction to deal 1d8 Thunder damage to that creature.");
  });

  it("has the ten dragons, each with the damage of the book's table", () => {
    expect(DRAGONS.map((d) => [d.name, d.kind])).toEqual(table(`${SPECIES}/dragonborn`));
    for (const d of DRAGONS) expect(bornResists("dragonborn", { ancestry: d.id })).toEqual([d.kind]);
  });

  it("gives every lineage and legacy the spells of its row, at levels 1, 3 and 5", () => {
    for (const kin of ["elf", "tiefling"] as const) {
      for (const [name, first, third, fifth] of table(`${SPECIES}/${kin}`)) {
        const line = LINEAGES.find((l) => l.kin === kin && l.name === name)!;
        const at = (level: number): string[] => bornSpells(kin, { lineage: line.id }, level, 2).map((s) => s.name).filter((s) => s !== "Thaumaturgy");
        const printed = [first!.match(/\*(.+?)\*/)![1]!, third!.replace(/\*/g, ""), fifth!.replace(/\*/g, "")];
        expect([at(1), at(2), at(3), at(4), at(5)], name).toEqual([printed.slice(0, 1), printed.slice(0, 1), printed.slice(0, 2), printed.slice(0, 2), printed]);
        const kind = first!.match(/Resistance to (\w+) damage/)?.[1];
        expect(bornResists(kin, { lineage: line.id })).toEqual(kind ? [kind] : []);
      }
    }
    expect(words(`${SPECIES}/tiefling`)).toContain("You know the *Thaumaturgy* cantrip.");
    expect(bornSpells("tiefling", undefined, 1, 2)).toEqual([{ name: "Thaumaturgy", free: 0 }]);
    const gnome = words(`${SPECIES}/gnome`);
    expect(gnome).toContain("You know the *Minor Illusion* cantrip. You also always have the *Speak with Animals* spell prepared. You can cast it without a spell slot a number of times equal to your Proficiency Bonus");
    expect(bornSpells("gnome", { lineage: "forest" }, 1, 3)).toEqual([{ name: "Minor Illusion", free: 0 }, { name: "Speak with Animals", free: 3 }]);
    expect(gnome).toContain("You know the *Mending* and *Prestidigitation* cantrips.");
    expect(bornSpells("gnome", { lineage: "rock" }, 20, 6)).toEqual([{ name: "Mending", free: 0 }, { name: "Prestidigitation", free: 0 }]);
    // Every one of them is a spell of the book, under the book's own name.
    for (const l of LINEAGES) for (const g of l.gives) expect(spells.some((s) => s.name === g.spell && (g.free === 0) === (s.level === 0)), g.spell).toBe(true);
    // A lineage of another species counts for nothing.
    expect(bornSpells("gnome", { lineage: "drow" }, 5, 3)).toEqual([]);
  });

  it("has the book's four Origin feats", () => {
    const feats = book.ofKind("feat").filter((f) => (f as unknown as { category: string }).category === "Origin").map((f) => f.name);
    expect(ORIGIN_FEATS.map((f) => f.name).sort()).toEqual(feats.sort());
  });

  it("asks what each species leaves open, one answer opening the next", () => {
    const ids = (kin: string, born?: Born, more: Partial<BornBook> = {}): string[] => bornAsks(kin, born, asBook(more)).map((a) => a.id);
    expect(["dwarf", "halfling", "orc"].map((k) => ids(k))).toEqual([[], [], []]);
    expect(ids("goliath")).toEqual(["gift"]);
    expect(ids("dragonborn")).toEqual(["ancestry"]);
    expect(ids("elf")).toEqual(["lineage"]);
    expect(ids("elf", { lineage: "wood" })).toEqual(["lineage", "ability"]);
    expect(ids("elf", { lineage: "high" })).toEqual(["lineage", "ability", "cantrip"]);
    expect(ids("tiefling")).toEqual(["size", "lineage"]);
    expect(ids("human")).toEqual(["size", "feat"]);
    expect(ids("human", { feat: "skilled" })).toEqual(["size", "feat", "trained"]);
    expect(ids("human", { feat: "magic-initiate" })).toEqual(["size", "feat", "list"]);
    expect(ids("human", { feat: "magic-initiate", list: "druid" })).toEqual(["size", "feat", "list", "spells", "spell", "ability"]);
    const cantrips = bornAsks("human", { feat: "magic-initiate", list: "druid" }, asBook()).find((a) => a.id === "spells")!;
    expect(cantrips.options.map((o) => o.name)).toContain("Druidcraft");
    expect(cantrips.options.map((o) => o.name)).not.toContain("Fire Bolt");
    // A feat the background gave already is not offered twice, nor the spell list of an Acolyte's or a Sage's own Magic Initiate.
    const offered = (background: string, id: string, born: Born = {}): string[] => bornAsks("human", born, asBook({ background })).find((a) => a.id === id)!.options.map((o) => o.id);
    expect(offered("background:criminal", "feat")).not.toContain("alert");
    expect(offered("background:soldier", "feat")).not.toContain("savage-attacker");
    expect(offered("background:sage", "list", { feat: "magic-initiate" })).toEqual(["cleric", "druid"]);
    // What is still open is named, and a choice with an answer of its own is not.
    expect(bornOpen(bornAsks("elf", { lineage: "high" }, asBook()), { lineage: "high" })).toEqual([]);
    expect(bornOpen(bornAsks("human", { feat: "skilled", trained: ["arcana"] }, asBook()), { feat: "skilled", trained: ["arcana"] })).toEqual(["Size", "Three skills or tools"]);
  });

  it("drops what the book does not offer, and the spells of a list that was changed", () => {
    expect(readBorn({ gift: "sun", lineage: "moon", ancestry: "pink", feat: "lucky" })).toBeUndefined();
    expect(readBorn({ gift: "hill", more: 1 })).toEqual({ gift: "hill" });
    const born: Born = { feat: "magic-initiate", list: "druid", spells: ["Druidcraft", "Guidance"], spell: "Goodberry" };
    expect(bornWith(born, { id: "list", count: 1 }, ["wizard"])).toEqual({ feat: "magic-initiate", list: "wizard" });
    expect(bornWith(born, { id: "feat", count: 1 }, ["alert"])).toEqual({ feat: "alert" });
    expect(bornWith({ gift: "hill" }, { id: "gift", count: 1 }, [])).toBeUndefined();
  });
});

describe("the sheet as it is played", () => {
  const of = (species: string, born: Born | undefined, level = 1, more: Partial<Sheet> = {}): Sheet => ({
    ...plainSheet(),
    scores: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 },
    vitals: { hpMax: 20, ac: 13, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true },
    character: { cls: "class:fighter", level, background: null, species: `species:${species}`, kin: species, choices: null, ...(born ? { born } : {}) },
    ...more,
  });

  it("makes a Wood Elf faster, a Human with Alert quicker, and a Human with Skilled better trained", () => {
    expect(playedSheet(of("elf", { lineage: "wood" }), true).vitals!.speed).toBe(35);
    expect(playedSheet(of("elf", { lineage: "drow" }), true).vitals!.speed).toBe(30);
    // A Speed set by hand is theirs.
    const slow = of("elf", { lineage: "wood" });
    expect(playedSheet({ ...slow, vitals: { ...slow.vitals!, speed: 20 } }, true).vitals!.speed).toBe(20);
    expect(words("feats/feat-descriptions/origin-feats/alert")).toContain("When you roll Initiative, you can add your Proficiency Bonus to the roll.");
    expect(playedSheet(of("human", { feat: "alert" }), true).vitals!.initiative).toBe(4);
    const trained = playedSheet(of("human", { feat: "skilled", trained: ["arcana", "stealth", "thieves-tools"] }), false);
    expect(trained.skills).toEqual(expect.arrayContaining(["arcana", "stealth"]));
  });

  it("casts what they are born with by the best of three abilities until one is chosen, and gives a Fighter no slot", () => {
    const played = playedSheet(of("tiefling", { lineage: "infernal" }, 5), true);
    expect(played.casting!.slots.every((n) => n === 0)).toBe(true);
    expect(played.casting!.spells.map((s) => [s.name, s.free ?? 0, s.ability])).toEqual([["Thaumaturgy", 0, "wis"], ["Fire Bolt", 0, "wis"], ["Hellish Rebuke", 1, "wis"], ["Darkness", 1, "wis"]]);
    expect(played.vitals!.resist).toEqual(["Fire"]);
    expect(bornAbility(of("tiefling", undefined), { ability: "cha" })).toBe("cha");
    // A world played Light keeps none of it.
    expect(playedSheet(of("tiefling", { lineage: "infernal" }), false).casting).toBeUndefined();
  });
});

describe("a choice in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 15;
    bookDice.die = () => 4;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const sword: Attack = { name: "Club", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Bludgeoning" }], rider: "" };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  /** Sam, a Fighter of a species, has 20 Hit Points; Sarah has 40 and a club as well. */
  const ready = async (species: string, born?: Born, level = 1, more: Record<string, unknown> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: { str: 16, dex: 12, con: 14, int: 10, wis: 12, cha: 10 },
      proficiency: level >= 5 ? 3 : 2,
      vitals: vitals(20, { hitDice: { count: level, die: 10 } }),
      attacks: [sword],
      character: { cls: "class:fighter", level, background: null, species, choices: null, ...(born ? { born } : {}) },
      ...more,
    });
    setSheet(t.world, sarah(), { vitals: vitals(40), attacks: [sword] });
    return startStory(t, ["Sarah"]);
  };
  const strike = (id: number, extras: string[] = [GIANT]): DiceRoll => attackWith(t.world, id, { personId: sam(), targetId: sarah(), attack: "Club", extras }, quiet);
  const struck = (id: number): DiceRoll => attackWith(t.world, id, { personId: sarah(), targetId: sam(), attack: "Club" }, quiet);
  const hurt = (id: number, who: number, amount: number): DiceRoll => changeHitPoints(t.world, id, { action: "damage", personId: who, amount }, quiet);
  const use = (id: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, id, { personId: sam(), action, ...more }, quiet);
  const standing = (id: number, who: number): Standing => standingIn(t.world, id, who).standing;
  const view = (id: number): UsesView => usesView(t.world, id).find((u) => u.personId === sam())!;
  const left = (id: number, what = GIANT): number | undefined => view(id).counted.find((c) => c.id === what)?.left;
  const action = (id: number, what: string) => view(id).actions.find((a) => a.id === what);
  const last = (id: number): string => t.play.getState(t.world, id).messages.filter((m) => m.kind === "dice").at(-1)!.text;
  const begin = (id: number): void =>
    fightDo(t.world, id, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, quiet);
  const next = (id: number): void => fightDo(t.world, id, { do: "next" }, quiet);

  it("says where a choice is made while it is not, and gives nothing of it", async () => {
    const id = await ready("species:goliath");
    expect(action(id, "born-choice")).toMatchObject({ why: "Giant Ancestry is not chosen yet. It is on their sheet, which opens from their own page under Characters." });
    expect(left(id)).toBeUndefined();
    expect(strike(id).gift).toBeUndefined();
    // A character made before the app knew of it gets it with the choice, and nothing else changes.
    const was = keptSheet(t.world, sam());
    setSheet(t.world, sam(), { ...was, character: { ...was.character!, born: { gift: "fire" } } });
    expect(action(id, "born-choice")).toBeUndefined();
    expect(left(id)).toBe(2);
    expect({ ...keptSheet(t.world, sam()), character: null }).toEqual({ ...was, character: null });
  });

  it("burns with a Fire Giant's gift: 1d10 Fire more on a hit, twice the dice on a Critical Hit, as often as the Proficiency Bonus", async () => {
    const id = await ready("species:goliath", { gift: "fire" });
    expect(giftTick(classStateOf(sheetOf(t.world, sam())), 2)).toMatchObject({ id: GIANT, name: "Fire's Burn", start: false });
    const plain = strike(id, []);
    expect(plain.gift).toBeUndefined();
    expect(standing(id, sarah()).hp).toBe(33);
    const hot = strike(id);
    expect(hot.gift).toMatchObject({ id: "fire", personId: sam(), targetId: sarah() });
    expect(hot.attack!.damage.map((d) => [d.kind, d.sides, d.dice.length, d.total])).toEqual([["Bludgeoning", 8, 1, 7], ["Fire", 10, 1, 4]]);
    expect(standing(id, sarah()).hp).toBe(22);
    expect(last(id)).toContain("Fire's Burn");
    expect(left(id)).toBe(1);
    // A miss spends nothing.
    bookDice.d20 = () => 2;
    expect(strike(id).gift).toBeUndefined();
    expect(left(id)).toBe(1);
    bookDice.d20 = () => 20;
    expect(strike(id).attack!.damage.map((d) => d.dice.length)).toEqual([2, 2]);
    expect(left(id)).toBe(0);
    bookDice.d20 = () => 15;
    expect(strike(id).gift).toBeUndefined();
    takeRest(t.world, id, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(left(id)).toBe(0);
    takeRest(t.world, id, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(left(id)).toBe(2);
  });

  it("goes through the target's own defences: a Fire Giant's gift against Fire Resistance is halved by itself", async () => {
    const id = await ready("species:goliath", { gift: "fire" });
    setSheet(t.world, sarah(), { vitals: vitals(40, { resist: ["Fire"] }) });
    strike(id);
    expect(standing(id, sarah()).hp).toBe(40 - 7 - 2);
  });

  it("chills with a Frost Giant's gift: 1d6 Cold, and 10 feet less until the Goliath's next turn", async () => {
    const id = await ready("species:goliath", { gift: "frost" });
    begin(id);
    while (turnLeftNow(t.world, id, sam())?.mine !== true) next(id);
    const cold = strike(id);
    expect(cold.attack!.damage.at(-1)).toMatchObject({ kind: "Cold", sides: 6 });
    expect(stanceNow(t.world, id).chilled.has(sarah())).toBe(true);
    next(id);
    expect(stanceNow(t.world, id).chilled.has(sarah())).toBe(true);
    next(id);
    expect(stanceNow(t.world, id).chilled.has(sarah())).toBe(false);
  });

  it("topples with a Hill Giant's gift, whoever is Large or smaller and not down already", async () => {
    const id = await ready("species:goliath", { gift: "hill" });
    const down = strike(id);
    expect(down.gift).toMatchObject({ id: "hill" });
    expect(down.attack!.damage).toHaveLength(1);
    expect(stanceNow(t.world, id).prone.has(sarah())).toBe(true);
    // "attack rolls against you have Advantage if the attacker is within 5 feet of you."
    const again = strike(id);
    expect(again.attack!.mode).toBe("advantage");
    expect(again.gift).toBeUndefined();
    expect(left(id)).toBe(1);
  });

  it("does not topple someone bigger than Large", async () => {
    const id = await ready("species:goliath", { gift: "hill" });
    setSheet(t.world, sarah(), { vitals: vitals(40), size: "huge" });
    const roll = strike(id);
    expect(roll.gift).toBeUndefined();
    expect(roll.attack!.because).toContain("Hill's Tumble is not spent: Sarah is bigger than Large.");
    expect(left(id)).toBe(2);
  });

  it("goes with a spell attack that hits as well", async () => {
    const id = await ready("species:goliath", { gift: "fire" }, 1, { casting: { ability: "int", level: 1, slots: [], pact: null, dc: null, attack: null, spells: [{ name: "Ray of Frost" }] } });
    const ray = castSpell(t.world, id, { personId: sam(), spell: "Ray of Frost", targets: [sarah()], gift: true }, quiet);
    expect(ray.gift).toMatchObject({ id: "fire", targetId: sarah() });
    expect(ray.cast!.results[0]!.damage.map((d) => d.kind)).toEqual(["Cold", "Fire"]);
    expect(standing(id, sarah()).hp).toBe(32);
    expect(left(id)).toBe(1);
  });

  it("carries a Cloud Goliath 30 feet away for a Bonus Action", async () => {
    const id = await ready("species:goliath", { gift: "cloud" });
    expect(giftTick(classStateOf(sheetOf(t.world, sam())), 2)).toBeNull();
    begin(id);
    while (turnLeftNow(t.world, id, sam())?.mine !== true) next(id);
    strike(id, []);
    expect([...stanceNow(t.world, id).near.get(sam())!]).toEqual([sarah()]);
    const gone = use(id, "clouds-jaunt");
    // Nobody is beside them where they are now, and nobody got a blow at them.
    expect([...(stanceNow(t.world, id).near.get(sam()) ?? [])]).toEqual([]);
    expect(gone.spends?.costs).toEqual(["bonus"]);
    expect(left(id)).toBe(1);
    expect(action(id, "clouds-jaunt")!.why).toMatch(/Bonus Action/);
  });

  it("takes 1d12 and the Constitution modifier off a blow for a Stone Goliath, even one that brought them down", async () => {
    const id = await ready("species:goliath", { gift: "stone" });
    expect(action(id, "stones-endurance")!.why).toBe("It answers damage at once, and nothing has just hurt them.");
    hurt(id, sam(), 10);
    expect(standing(id, sam()).hp).toBe(10);
    // 4 on the die and 2 for Constitution 14.
    use(id, "stones-endurance");
    expect(standing(id, sam()).hp).toBe(16);
    expect(left(id)).toBe(1);
    // One Reaction for one blow.
    expect(action(id, "stones-endurance")!.why).not.toBe("");
    hurt(id, sam(), 18);
    expect(standing(id, sam()).state).toBe("dying");
    use(id, "stones-endurance");
    expect(standing(id, sam())).toMatchObject({ state: "up", hp: 4 });
    // None are left, and Undo's own rule holds: it is all read from the lines.
    expect(left(id)).toBe(0);
  });

  it("takes no more off a blow than it did, and says when it is not enough", async () => {
    const id = await ready("species:goliath", { gift: "stone" });
    hurt(id, sam(), 3);
    use(id, "stones-endurance");
    expect(standing(id, sam()).hp).toBe(20);
    hurt(id, sam(), 30);
    use(id, "stones-endurance");
    expect(standing(id, sam()).state).toBe("dying");
    expect(last(id)).toContain("It is not enough");
  });

  it("still answers the blow that felled them when their own turn, and its Death Saving Throw, came right after", async () => {
    const id = await ready("species:goliath", { gift: "stone" });
    begin(id);
    while (turnLeftNow(t.world, id, sarah())?.mine !== true) next(id);
    hurt(id, sam(), 22);
    bookDice.d20 = () => 5;
    next(id);
    expect(standing(id, sam())).toMatchObject({ state: "dying", failures: 1 });
    use(id, "stones-endurance");
    // 22, less 4 and 2: 16 of their 20.
    expect(standing(id, sam())).toMatchObject({ state: "up", hp: 4 });
  });

  it("answers a blow with a Storm Goliath's thunder, at whoever dealt it, for the Reaction", async () => {
    const id = await ready("species:goliath", { gift: "storm" });
    begin(id);
    while (turnLeftNow(t.world, id, sarah())?.mine !== true) next(id);
    struck(id);
    const boom = use(id, "storms-thunder");
    expect(boom.spends?.costs).toEqual(["reaction"]);
    expect((boom.use!.results![0]!.book as Extract<BookEvent, { type: "damage" }>)).toMatchObject({ kind: "Thunder", personId: sarah(), taken: 4 });
    expect(left(id)).toBe(1);
  });

  it("can still answer harm that was no attack once their own turn has begun, since the app plays the enemies' turns, and not after it", async () => {
    const id = await ready("species:goliath", { gift: "storm" });
    begin(id);
    while (turnLeftNow(t.world, id, sarah())?.mine !== true) next(id);
    hurt(id, sam(), 5);
    next(id);
    expect(turnLeftNow(t.world, id, sam())!.mine).toBe(true);
    expect(action(id, "storms-thunder")!.why).toBe("");
    const boom = use(id, "storms-thunder", { target: sarah() });
    // The Reaction of the round before pays for it: this turn's is untouched.
    expect(boom.spends?.costs).toEqual([]);
    expect(turnLeftNow(t.world, id, sam())!.left.reaction).toBe(true);
    next(id);
    hurt(id, sam(), 5);
    next(id);
    next(id);
    expect(action(id, "storms-thunder")!.why).not.toBe("");
  });

  it("answers an attack that hits while it is the newest thing in the fight, and is too late once anything has followed", async () => {
    const id = await ready("species:goliath", { gift: "storm" });
    begin(id);
    while (turnLeftNow(t.world, id, sarah())?.mine !== true) next(id);
    struck(id);
    expect(action(id, "storms-thunder")!.why).toBe("");
    next(id);
    expect(action(id, "storms-thunder")!.why).toBe("It answers damage at once, and nothing has just hurt them.");
    expect(() => use(id, "storms-thunder")).toThrow("nothing has just hurt them");
  });

  it("breathes with a Dragonborn's dragon: a Dexterity save, half on a success, more dice with the level, one attack of the action", async () => {
    const said = words(`${SPECIES}/dragonborn`);
    expect(said).toContain("you can replace one of your attacks with an exhalation of magical energy in either a 15-foot Cone or a 30-foot Line that is 5 feet wide (choose the shape each time)");
    expect(said).toContain("This damage increases by 1d10 when you reach character levels 5 (2d10), 11 (3d10), and 17 (4d10).");
    const id = await ready("species:dragonborn", { ancestry: "blue" }, 5);
    expect(vitalsNow(t.world, id, sam()).resist).toEqual(["Lightning"]);
    begin(id);
    while (turnLeftNow(t.world, id, sam())?.mine !== true) next(id);
    bookDice.d20 = () => 5;
    const fails = use(id, "breath-weapon", { choice: "cone", targets: [sarah()] });
    // DC 8, Constitution +2, Proficiency Bonus +3.
    expect(fails.use!.saves![0]).toMatchObject({ ability: "dex", dc: 13, success: false });
    expect(standing(id, sarah()).hp).toBe(32);
    expect(fails.spends).toMatchObject({ costs: ["attack"], attacks: 2 });
    expect(left(id, "breath-weapon")).toBe(2);
    // One attack of the action is left, and it is another breath or a blow.
    bookDice.d20 = () => 18;
    use(id, "breath-weapon", { choice: "line", targets: [sarah()] });
    expect(standing(id, sarah()).hp).toBe(28);
    expect(action(id, "breath-weapon")!.why).not.toBe("");
    // The wings go when they are Incapacitated.
    const wings = { personId: sam(), action: "draconic-flight" };
    useFeature(t.world, id, wings, quiet);
    expect(view(id).on.map((o) => o.id)).toEqual(["draconic-flight"]);
    hurt(id, sam(), 25);
    expect(view(id).on).toEqual([]);
  });

  it("lets someone with Evasion take nothing of the breath on a success", async () => {
    const id = await ready("species:dragonborn", { ancestry: "gold" });
    setSheet(t.world, sarah(), { vitals: vitals(40), features: ["evasion"] });
    bookDice.d20 = () => 19;
    use(id, "breath-weapon", { choice: "cone", targets: [sarah()] });
    expect(standing(id, sarah()).hp).toBe(40);
    bookDice.d20 = () => 2;
    use(id, "breath-weapon", { choice: "cone", targets: [sarah()] });
    expect(standing(id, sarah()).hp).toBe(38);
  });

  it("casts a Tiefling's spells with no class that casts: with their own ability, once a Long Rest, and shrugs off half the fire", async () => {
    const id = await ready("species:tiefling", { lineage: "infernal", ability: "wis" }, 3);
    const mine = castingView(t.world, id).find((c) => c.personId === sam())!;
    expect(mine.spells.map((s) => s.name).sort()).toEqual(["Fire Bolt", "Hellish Rebuke", "Thaumaturgy"]);
    expect(mine.spells.find((s) => s.name === "Fire Bolt")!.own).toEqual({ ability: "wis", dc: 11, bonus: 3, modifier: 1 });
    const bolt = castSpell(t.world, id, { personId: sam(), spell: "Fire Bolt", targets: [sarah()] }, quiet);
    expect(bolt.cast!.results[0]!.attack).toMatchObject({ bonus: 3, hit: true });
    // A Reaction to damage (docs/rulebook.md R148): nothing has hurt them yet, and then something has.
    expect(() => castSpell(t.world, id, { personId: sam(), spell: "Hellish Rebuke", targets: [sarah()], free: true }, quiet)).toThrow("nothing has just hurt them");
    changeHitPoints(t.world, id, { personId: sam(), action: "damage", amount: 1 }, quiet);
    castSpell(t.world, id, { personId: sam(), spell: "Hellish Rebuke", targets: [sarah()], free: true }, quiet);
    changeHitPoints(t.world, id, { personId: sam(), action: "damage", amount: 1 }, quiet);
    expect(() => castSpell(t.world, id, { personId: sam(), spell: "Hellish Rebuke", targets: [sarah()], free: true }, quiet)).toThrow();
    takeRest(t.world, id, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(castingView(t.world, id).find((c) => c.personId === sam())!.spells.find((s) => s.name === "Hellish Rebuke")!.free).toBe(1);
    expect(sheetOf(t.world, sam()).vitals!.resist).toEqual(["Fire"]);
    // None of it is written on the sheet they keep.
    expect(keptSheet(t.world, sam()).casting ?? null).toBeNull();
    expect(keptSheet(t.world, sam()).vitals!.resist).toEqual([]);
  });

  it("keeps an Elf awake against Sleep", async () => {
    expect(words(`${SPECIES}/elf`)).toContain("You don't need to sleep, and magic can't put you to sleep.");
    const id = await ready("species:elf", { lineage: "drow" });
    setSheet(t.world, sarah(), { vitals: vitals(40), casting: { ability: "int", level: 1, slots: [2], pact: null, dc: null, attack: null, spells: [{ name: "Sleep" }] } });
    bookDice.d20 = () => 1;
    const slept = castSpell(t.world, id, { personId: sarah(), spell: "Sleep", targets: [sam()] }, quiet);
    expect(slept.cast!.results[0]!.save).toMatchObject({ success: true, dice: [] });
    expect(last(id)).toContain("succeeded without a roll");
  });

  it("gives a Rock Gnome three clockwork devices at a time, made out of a fight", async () => {
    const id = await ready("species:gnome", { lineage: "rock" });
    for (const what of ["a music box", "a tiny lighter", "a jumping frog"]) use(id, "clockwork-make", { text: what });
    expect(left(id, "clockwork")).toBe(0);
    expect(() => use(id, "clockwork-make", { text: "a fourth" })).toThrow();
    use(id, "clockwork-start", { text: "the frog" });
    use(id, "clockwork-dismantle");
    expect(left(id, "clockwork")).toBe(1);
  });

  it("plays all of it for a species a world made for itself, by the one it plays as", async () => {
    const id = await ready("species:goliath");
    const [stonekin] = setOwnSpecies(t.world, [{ name: "Stonekin", about: "", like: "species:goliath", speed: null, traits: [] }]);
    const was = keptSheet(t.world, sam());
    setSheet(t.world, sam(), { ...was, character: { ...was.character!, species: stonekin!.id, born: { gift: "fire" } } });
    expect(strike(id).gift).toMatchObject({ id: "fire" });
  });

  it("throws one die again by a Human's Heroic Inspiration, and the whole line follows from it", async () => {
    expect(INSPIRED).toContain("you can expend it to reroll any die immediately after rolling it, and you must use the new roll.");
    const id = await ready("species:human");
    expect(left(id, INSPIRATION)).toBe(1);
    expect(inspireView(t.world, id)).toEqual([]);
    bookDice.d20 = () => 3;
    expect(strike(id, []).attack!.hit).toBe(false);
    const [offer] = inspireView(t.world, id);
    expect(offer).toMatchObject({ personId: sam(), name: "Sam Calloway", dice: [{ sides: 20, n: 3 }] });
    bookDice.d20 = () => 17;
    const before = t.world.listMessages(id).length;
    throwAgain(t.world, id, { messageId: offer!.messageId, at: offer!.dice[0]!.at }, quiet);
    // One line in place of the other: it hits now, and does its damage.
    expect(t.world.listMessages(id).length).toBe(before);
    expect(standing(id, sarah()).hp).toBe(33);
    expect(last(id)).toContain("Heroic Inspiration: Sam Calloway threw one die again, a 3 on the d20 that became a 17.");
    expect(left(id, INSPIRATION)).toBe(0);
    expect(inspireView(t.world, id)).toEqual([]);
    strike(id, []);
    expect(inspireView(t.world, id)).toEqual([]);
    takeRest(t.world, id, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(left(id, INSPIRATION)).toBe(1);
  });

  it("must use the new roll, keeps every other die, and offers a damage die beside the d20", async () => {
    const id = await ready("species:human");
    bookDice.die = () => 1;
    strike(id, []);
    const [offer] = inspireView(t.world, id);
    expect(offer!.dice.map((d) => [d.sides, d.n])).toEqual([[20, 15], [8, 1]]);
    bookDice.die = () => 7;
    bookDice.d20 = () => 1;
    throwAgain(t.world, id, { messageId: offer!.messageId, at: offer!.dice[1]!.at }, quiet);
    // The d20 is the 15 it was, not the 1 the die would give now.
    expect(standing(id, sarah()).hp).toBe(30);
    expect(() => throwAgain(t.world, id, { messageId: offer!.messageId, at: 0 }, quiet)).toThrow(/thrown just now/);
  });

  it("is for a die of their own, and only at once", async () => {
    const id = await ready("species:human");
    struck(id);
    // Sarah's dice are Sarah's.
    expect(inspireView(t.world, id)).toEqual([]);
    rollCheckNow(t.world, id, { personId: sam(), kind: "check", ability: "str", skill: "athletics", dc: 25 }, quiet);
    expect(inspireView(t.world, id)).toHaveLength(1);
    hurt(id, sarah(), 1);
    expect(inspireView(t.world, id)).toEqual([]);
    // Someone who is no Human has none.
    const other = await ready("species:dwarf");
    strike(other, []);
    expect(inspireView(t.world, other)).toEqual([]);
  });

  it("saves a Death Saving Throw as well, made as the turn came to them", async () => {
    const id = await ready("species:human");
    begin(id);
    while (turnLeftNow(t.world, id, sarah())?.mine !== true) next(id);
    hurt(id, sam(), 20);
    bookDice.d20 = () => 2;
    next(id);
    expect(standing(id, sam())).toMatchObject({ state: "dying", failures: 1 });
    const [offer] = inspireView(t.world, id);
    bookDice.d20 = () => 20;
    throwAgain(t.world, id, { messageId: offer!.messageId, at: offer!.dice[0]!.at }, quiet);
    expect(standing(id, sam())).toMatchObject({ state: "up", hp: 1 });
    expect(turnLeftNow(t.world, id, sam())!.mine).toBe(true);
  });
});
