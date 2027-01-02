// What a stat block casts as a Bonus Action (docs/rulebook.md R228): a Priest's Divine Aid, a Mage's Misty Step, a
// Stone Golem's Slow. And as an action apart from Spellcasting (R248): an Imp's Invisibility, a Dust Mephit's Sleep.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { castCost, quickFromStatBlock, quickOften, quickSays, readCasting, readQuickCasts, type Casting } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { sheetOf } from "../../src/server/rulebook/light.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/[\u2212\u2013]/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };
const printed = book.ofKind("creature").flatMap((c) =>
  (book.entry(c.id)!.statBlock?.sections ?? []).filter((s) => s.title === "Bonus Actions").flatMap((s) => s.entries.map((e) => ({ creature: c.name, name: plain(e.name), text: plain(e.text) }))),
);
const says = (creature: string, name: string): string => printed.find((p) => p.creature === creature && p.name.startsWith(name))!.text;

describe("what the book says", () => {
  it("every Bonus Action that casts a spell is read, with its spells and how often it is there", () => {
    const all = printed.filter((p) => /\bcasts\b/.test(p.text));
    const read = book.ofKind("creature").flatMap((c) => {
      const casting = beast(c.name).casting;
      // A Reaction that casts a spell is read the same way, and rulebook-counters.test.ts has those. An action is below.
      return (casting?.quick ?? []).filter((q) => !q.reaction && !q.action && !q.legend).map((q) => `${c.name}: ${q.name}, ${quickOften(q) || "every turn"}: ${casting!.spells.filter((s) => s.quick === q.name).map((s) => `${s.name}${s.asLevel ? ` ${s.asLevel}` : ""}`).join(", ")}`);
    });
    expect(read.sort()).toEqual([
      "Archmage: Misty Step, 3 times a day: Misty Step",
      "Cloaker: Phantasms, once before a rest: Mirror Image",
      "Cloud Giant: Misty Step, every turn: Misty Step",
      "Couatl: Divine Aid, twice a day: Bless, Lesser Restoration, Sanctuary",
      "Cultist Fanatic: Spiritual Weapon, twice a day: Spiritual Weapon",
      "Deva: Divine Aid, twice a day: Cure Wounds, Lesser Restoration, Remove Curse",
      "Drider: Magic of the Spider Queen, and then again after a d6 of 5 or higher: Darkness, Faerie Fire, Web",
      "Mage: Misty Step, 3 times a day: Misty Step",
      "Oni: Invisibility, every turn: Invisibility",
      "Planetar: Divine Aid, twice a day: Cure Wounds, Invisibility, Lesser Restoration, Remove Curse",
      "Priest Acolyte: Divine Aid, once a day: Bless, Healing Word, Sanctuary",
      "Priest: Divine Aid, 3 times a day: Bless, Dispel Magic, Healing Word, Lesser Restoration",
      "Solar: Divine Aid, 3 times a day: Cure Wounds 2, Lesser Restoration, Remove Curse",
      "Stone Golem: Slow, and then again after a d6 of 5 or higher: Slow",
      "Unicorn: Unicorn's Blessing, 3 times a day: Cure Wounds, Lesser Restoration",
      "Vampire: Charm, and then again after a d6 of 5 or higher: Charm Person",
    ]);
    expect(all).toHaveLength(read.length);
  });

  it("every action but Spellcasting that casts a spell is read too, save the two that are more than one casting", () => {
    const said = book.ofKind("creature").flatMap((c) =>
      (book.entry(c.id)!.statBlock?.sections ?? []).filter((s) => s.title === "Actions").flatMap((s) => s.entries.map((e) => ({ creature: c.name, name: plain(e.name), text: plain(e.text) }))),
    );
    const all = said.filter((p) => /^(?:While [^.]+, )?[Tt]he [\w ]+? casts\b/.test(p.text) && !p.name.startsWith("Spellcasting"));
    const read = book.ofKind("creature").flatMap((c) => {
      const casting = beast(c.name).casting;
      return (casting?.quick ?? []).filter((q) => q.action).map((q) => `${c.name}: ${q.name}, ${quickOften(q) || "every turn"}: ${casting!.spells.filter((s) => s.quick === q.name).map((s) => `${s.name}${s.asLevel ? ` ${s.asLevel}` : ""}`).join(", ")}`);
    });
    expect(read.sort()).toEqual([
      "Doppelganger: Read Thoughts, every turn: Detect Thoughts",
      "Dust Mephit: Sleep, once a day: Sleep",
      "Ghost: Etherealness, every turn: Etherealness",
      "Ice Devil: Ice Wall, and then again after a d6 of 6: Wall of Ice 8",
      "Ice Mephit: Fog Cloud, once a day: Fog Cloud",
      "Imp: Invisibility, every turn: Invisibility",
      "Quasit: Invisibility, every turn: Invisibility",
      "Sea Hag: Illusory Appearance, every turn: Disguise Self",
      "Sprite: Invisibility, every turn: Invisibility",
      "Succubus: Charm, every turn: Dominate Person 8",
    ]);
    // A Pit Fiend casts two spells at once, and a Night Hag hers from another plane.
    expect(all.map((p) => p.creature).filter((c) => !read.some((r) => r.startsWith(`${c}:`))).sort()).toEqual(["Night Hag", "Pit Fiend"]);
    expect(said.find((p) => p.creature === "Imp" && p.name === "Invisibility")!.text).toBe("The imp casts Invisibility on itself, requiring no spell components and using Charisma as the spellcasting ability.");
    expect(beast("Dust Mephit").casting).toMatchObject({ ability: "cha", dc: 10 });
    expect(beast("Succubus").casting).toMatchObject({ ability: "cha", dc: 15 });
    expect(quickSays(beast("Dust Mephit").casting!, { quick: "Sleep" })).toBe("As an action, Sleep: once a day");
  });

  it("the ability and the saving throw are the stat block's own, or those of its Spellcasting", () => {
    expect(says("Stone Golem", "Slow")).toBe("The golem casts the Slow spell, requiring no spell components and using Constitution as the spellcasting ability (spell save DC 17).");
    expect(beast("Stone Golem").casting).toMatchObject({ ability: "con", dc: 17, attack: null });
    expect(beast("Vampire").casting).toMatchObject({ ability: "cha", dc: 17 });
    expect(says("Priest", "Divine Aid")).toContain("using the same spellcasting ability as Spellcasting.");
    expect(beast("Priest").casting).toMatchObject({ ability: "wis", dc: 13 });
  });

  it("whom it is for, and what is the story's to tell", () => {
    const of = (name: string) => beast(name).casting!.quick![0]!;
    expect(says("Oni", "Invisibility")).toMatch(/^The oni casts Invisibility on itself,/);
    expect(of("Oni").on).toBe("self");
    expect(says("Unicorn", "Unicorn's Blessing")).toMatch(/^The unicorn touches another creature with its horn and casts Cure Wounds or Lesser Restoration on that creature,/);
    expect(of("Unicorn").on).toBe("other");
    expect(of("Cloaker").yours).toBe("The spell ends early if the cloaker starts or ends its turn in Bright Light.");
    expect(of("Vampire").yours).toBe("The duration is 24 hours. The Charmed target is a willing recipient of the vampire's Bite, the damage of which doesn't end the spell. When the spell ends, the target is unaware it was Charmed by the vampire.");
    expect(of("Priest")).toEqual({ name: "Divine Aid", day: 3 });
    // One that casts nothing is none of these.
    expect(quickFromStatBlock(book.entry(entry("Goblin Warrior").id)!.statBlock!)).toEqual([]);
  });

  it("a sheet keeps them, drops one no spell is left for, and says what they are", () => {
    const casting = beast("Priest").casting!;
    const again = readCasting(JSON.parse(JSON.stringify(casting))) as { casting: Casting };
    expect(again.casting).toEqual(casting);
    expect(quickSays(casting, { quick: "Divine Aid" })).toBe("As a Bonus Action, Divine Aid: 3 times a day for all its spells together");
    const less = readCasting({ ...casting, spells: casting.spells.filter((s) => !s.quick) }) as { casting: Casting };
    expect(less.casting.quick).toBeUndefined();
    // A name that is on no list is no Bonus Action, and the spell is cast as any other.
    expect((readCasting({ ...casting, quick: undefined }) as { casting: Casting }).casting.spells.find((s) => s.name === "Bless")).toEqual({ name: "Bless", per: -1, asLevel: 0 });
    expect(readQuickCasts([{ name: "Aid", day: 99 }, { name: "aid" }, 3, { name: "" }, { name: "Slow", from: 5, on: "nobody" }])).toEqual([{ name: "Aid" }, { name: "Slow", from: 5 }]);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => void (f = spellFight([])));
  afterEach(() => f.done());

  const as = (creature: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ ...beast(creature), vitals: { ...beast(creature).vitals!, hpMax: 60, initiative: 9 }, ...more });
  const hurt = (who: number, amount: number): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount }, quiet);
  const round = (who: number): void => {
    f.next();
    f.until(who);
  };

  it("Divine Aid takes the Bonus Action, leaves the action, and is counted for all its spells together", async () => {
    f.sheet("sam", as("Priest Acolyte"));
    await f.begin();
    expect(f.view("Bless")).toMatchObject({ castingTime: "Bonus Action", how: "will", quick: { name: "Divine Aid", left: 1, often: "once a day" } });
    const line = f.cast("Bless", [f.sarah]);
    expect(line.cast).toMatchObject({ spell: "Bless", how: "will", quick: "Divine Aid" });
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
    round(f.sam);
    expect(() => f.cast("Healing Word", [f.sarah])).toThrow("Divine Aid is used up until they finish a Long Rest.");
    expect(f.view("Healing Word")).toMatchObject({ barred: "Divine Aid is used up until they finish a Long Rest.", quick: { left: 0 } });
    f.takeBack();
  });

  it("taken back it is there again, and a Long Rest brings it back where a Short Rest does not", async () => {
    f.sheet("sam", as("Priest Acolyte"));
    await f.begin();
    f.cast("Bless", [f.sarah]);
    f.takeBack();
    expect(f.view("Bless").quick!.left).toBe(1);
    f.cast("Bless", [f.sarah]);
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect(f.view("Bless").quick!.left).toBe(0);
    takeRest(f.t.world, f.storyId, { kind: "short", people: [{ personId: f.sam, dice: 0 }] }, quiet);
    expect(f.view("Bless").quick!.left).toBe(0);
    takeRest(f.t.world, f.storyId, { kind: "long", people: [{ personId: f.sam, dice: 0 }] }, quiet);
    expect(f.view("Bless").quick!.left).toBe(1);
  });

  it("a cloaker's is back after a Short Rest, and the bright light is the story's to tell", async () => {
    f.sheet("sam", as("Cloaker"));
    await f.begin();
    expect(f.cast("Mirror Image").cast!.own).toContain("For the story to tell: The spell ends early if the cloaker starts or ends its turn in Bright Light.");
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect(f.view("Mirror Image").barred).toBe("Phantasms is used up until they finish a Short or Long Rest.");
    takeRest(f.t.world, f.storyId, { kind: "short", people: [{ personId: f.sam, dice: 0 }] }, quiet);
    expect(f.view("Mirror Image").barred).toBeUndefined();
  });

  it("a golem's Slow waits for a d6, and a 5 brings it back", async () => {
    f.sheet("sam", as("Stone Golem"));
    await f.begin();
    f.cast("Slow", [f.walter]);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
    expect(f.view("Slow").barred).toBe("Slow is used up. As each of their turns begins a d6 is rolled, and a 5 or higher brings it back.");
    f.dies(4);
    round(f.sam);
    expect(f.view("Slow").barred).toBeDefined();
    f.dies(5);
    round(f.sam);
    expect(f.lines().some((l) => l.dice.recharged?.acts.includes("Slow"))).toBe(true);
    expect(f.view("Slow").barred).toBeUndefined();
  });

  it("an oni makes itself invisible and nobody else, and a unicorn heals anybody but itself", async () => {
    f.sheet("sam", as("Oni"));
    f.sheet("sarah", as("Unicorn", { vitals: { ...beast("Unicorn").vitals!, hpMax: 60, initiative: 5 } }));
    await f.begin();
    expect(() => f.cast("Invisibility", [f.sarah])).toThrow("Sam Calloway casts Invisibility on themselves, and on nobody else.");
    f.cast("Invisibility");
    expect(f.whats(f.sam)).toContain("invisible");
    hurt(f.sarah, 20);
    hurt(f.sam, 20);
    f.until(f.sarah);
    expect(() => f.cast("Cure Wounds", [f.sarah], {}, f.sarah)).toThrow("Unicorn's Blessing is for another creature, and not for Sarah.");
    f.cast("Cure Wounds", [f.sam], {}, f.sarah);
    expect(f.hp(f.sam)).toBeGreaterThan(40);
    expect(f.left(f.sarah)).toMatchObject({ bonus: false, actions: 1 });
  });

  it("nobody readies one: it is no action", async () => {
    f.sheet("sam", as("Stone Golem"));
    await f.begin();
    expect(f.view("Slow").castingTime).toBe("Bonus Action");
  });

  it("an imp's takes its action, is for itself alone, and is there every turn", async () => {
    f.sheet("sam", as("Imp"));
    await f.begin();
    expect(f.view("Invisibility")).toMatchObject({ castingTime: "Action", how: "will", quick: { name: "Invisibility", left: null, action: true, on: "self" } });
    expect(() => f.cast("Invisibility", [f.sarah])).toThrow("Sam Calloway casts Invisibility on themselves, and on nobody else.");
    const line = f.cast("Invisibility");
    expect(line.cast).toMatchObject({ how: "will", quick: "Invisibility", quickAction: true });
    expect(castCost(line.cast!)).toBe("Invisibility, an action: no spell slot.");
    expect(f.left(f.sam)).toMatchObject({ bonus: true, actions: 0 });
    expect(f.whats(f.sam)).toContain("invisible");
  });

  it("a mephit puts them to sleep once, and not again before a Long Rest", async () => {
    f.sheet("sam", as("Dust Mephit"));
    await f.begin();
    f.d20s(2);
    const line = f.cast("Sleep", [f.walter]);
    expect(line.cast!.results[0]!.save).toMatchObject({ dc: 10, success: false });
    round(f.sam);
    expect(() => f.cast("Sleep", [f.walter])).toThrow("Sleep is used up until they finish a Long Rest.");
  });

  describe("whoever the app plays", () => {
    const begun = async (creature: string, more: Record<string, unknown> = {}): Promise<void> => {
      f.sheet("walter", { ...as(creature), vitals: { ...beast(creature).vitals!, hpMax: 200, initiative: 0 }, ...more });
      await f.begin();
      f.until(f.walter);
    };
    const mine = (): DiceRoll[] => f.lines().map((l) => l.dice).filter((d) => d.attack?.personId === f.walter || d.cast?.personId === f.walter);

    it("a golem slows them and strikes in the same turn", async () => {
      await begun("Stone Golem");
      f.d20s(8);
      f.play();
      expect(mine().map((d) => d.cast?.spell ?? "strikes")).toEqual(expect.arrayContaining(["Slow", "strikes"]));
    });

    it("an oni strikes and is gone from sight after it, so that they strike back at nobody they can see", async () => {
      f.sheet("sam", { attacks: [blow("Longsword", 6)], vitals: vitals(200) });
      await begun("Oni");
      f.d20s(12);
      f.play();
      const did = mine().map((d) => d.cast?.spell ?? "strikes");
      expect(did.at(-1)).toBe("Invisibility");
      expect(did).toContain("strikes");
      expect(f.whats(f.walter)).toContain("invisible");
      f.until(f.sam);
      const back = f.hit(f.sam, f.walter, "Longsword");
      expect(back.attack!.mode).toBe("disadvantage");
      f.until(f.walter);
      f.play();
      const first = mine().filter((d) => d.attack).slice(did.filter((x) => x === "strikes").length)[0]!;
      expect(first.attack!.mode).toBe("advantage");
    });

    it("a priest asks for aid, and still strikes", async () => {
      await begun("Priest");
      f.d20s(12);
      f.play();
      expect(mine().filter((d) => d.cast?.quick === "Divine Aid")).toHaveLength(1);
      expect(mine().some((d) => d.attack)).toBe(true);
    });
  });

  it("the sheet on their own page says so as well", () => {
    f.sheet("walter", as("Mage"));
    expect(sheetOf(f.t.world, f.walter).casting!.quick).toEqual([
      { name: "Misty Step", day: 3 },
      { name: "Protective Magic", day: 3, reaction: true },
    ]);
  });
});
