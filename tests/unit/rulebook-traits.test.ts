// The Traits of a stat block that do something by themselves (docs/rulebook.md R239): what the book says of each, what
// the app reads of it, and then in a fight.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACTS_MOST, actsOf, readAct, readActs } from "../../src/shared/rulebook-acts.ts";
import { applyEvent, eventLine, freshStanding, type BookEvent, type Standing } from "../../src/shared/rulebook-full.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { rushesOf } from "../../src/shared/rulebook-rushes.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { babble, traitOf, traitsOf, type Does } from "../../src/shared/rulebook-traits.ts";
import { boardNow, walkTo } from "../../src/server/rulebook/board.ts";
import { changeHitPoints, standingView } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { liesProne } from "../../src/server/rulebook/height.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { areasFor, zoneViews } from "../../src/server/rulebook/zones.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const quiet = { writing: false };
const beasts = book.ofKind("creature") as CreatureEntry[];
const entry = (name: string): CreatureEntry => beasts.find((x) => x.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const printed = (name: string, trait: string): string =>
  book
    .entry(entry(name).id)!
    .statBlock!.sections.find((s) => s.title === "Traits")!
    .entries.find((e) => e.name.startsWith(trait))!
    .text.replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
/** Who of the book has a trait that does this. */
const have = (is: Does["is"]): string[] => beasts.filter((c) => traitOf(beast(c.name), is)).map((c) => c.name).sort();

describe("what the book says", () => {
  it("who stays up, whose wounds close, who drinks it in and who bursts", () => {
    expect(have("stands")).toEqual(["Ogre Zombie", "Zombie"]);
    expect(have("regains")).toEqual(["Oni", "Shield Guardian", "Troll", "Troll Limb"]);
    expect(have("absorbs")).toEqual(["Clay Golem", "Flesh Golem", "Iron Golem", "Shambling Mound"]);
    expect(have("bursts")).toEqual(["Balor", "Dust Mephit", "Ice Mephit", "Magma Mephit", "Magmin", "Steam Mephit"]);
    // And nobody else has one of these names with other words.
    const named = beasts.filter((c) => book.entry(c.id)!.statBlock!.sections.some((s) => s.title === "Traits" && s.entries.some((e) => /Undead Fortitude|Regeneration|Absorption|Death Burst|Death Throes/.test(e.name))));
    expect(named.map((c) => c.name).sort()).toEqual([...have("stands"), ...have("regains"), ...have("absorbs"), ...have("bursts")].sort());
  });

  it("each in its own numbers", () => {
    expect(printed("Zombie", "Undead Fortitude")).toBe(
      "If damage reduces the zombie to 0 Hit Points, it makes a Constitution saving throw (DC 5 plus the damage taken) unless the damage is Radiant or from a Critical Hit. On a successful save, the zombie drops to 1 Hit Point instead.",
    );
    expect(traitOf(beast("Zombie"), "stands")?.does).toEqual({ is: "stands", ability: "con", dc: 5, unless: ["Radiant"] });
    expect(printed("Troll", "Regeneration")).toBe(
      "The troll regains 15 Hit Points at the start of each of its turns. If the troll takes Acid or Fire damage, this trait doesn't function on the troll's next turn. The troll dies only if it starts its turn with 0 Hit Points and doesn't regenerate.",
    );
    expect(traitOf(beast("Troll"), "regains")?.does).toEqual({ is: "regains", amount: 15, stops: ["Acid", "Fire"], lasts: true });
    expect(traitOf(beast("Troll Limb"), "regains")?.does).toMatchObject({ amount: 5, lasts: true });
    expect(printed("Oni", "Regeneration")).toBe("The oni regains 10 Hit Points at the start of each of its turns if it has at least 1 Hit Point.");
    expect(traitOf(beast("Oni"), "regains")?.does).toEqual({ is: "regains", amount: 10, stops: [], lasts: false });
    for (const [name, kind] of [["Clay Golem", "Acid"], ["Flesh Golem", "Lightning"], ["Iron Golem", "Fire"], ["Shambling Mound", "Lightning"]] as const) {
      expect(traitOf(beast(name), "absorbs")?.does, name).toEqual({ is: "absorbs", kind });
      // None of them takes any of it: it is immune besides.
      expect(beast(name).vitals!.immune, name).toContain(kind);
    }
  });

  it("who rolls better or worse for a trait of their own", () => {
    expect(have("fierce")).toEqual(["Berserker", "Boar", "Giant Boar", "Sahuagin Warrior"]);
    expect(have("leads")).toEqual(["Hobgoblin Captain"]);
    expect(have("blurs")).toEqual(["Steam Mephit"]);
    expect(have("shuns")).toEqual(["Flesh Golem"]);
    expect(printed("Boar", "Bloodied Fury")).toBe("While Bloodied, the boar has Advantage on attack rolls.");
    expect(traitOf(beast("Boar"), "fierce")?.does).toEqual({ is: "fierce", when: "bloodied" });
    expect(printed("Giant Boar", "Bloodied Fury")).toBe("The boar has Advantage on melee attack rolls while it is Bloodied.");
    expect(traitOf(beast("Giant Boar"), "fierce")?.does).toEqual({ is: "fierce", when: "bloodied", melee: true });
    expect(printed("Berserker", "Bloodied Frenzy")).toBe("While Bloodied, the berserker has Advantage on attack rolls and saving throws.");
    expect(traitOf(beast("Berserker"), "fierce")?.does).toEqual({ is: "fierce", when: "bloodied", saves: true });
    expect(printed("Sahuagin Warrior", "Blood Frenzy")).toBe("The sahuagin has Advantage on attack rolls against any creature that doesn't have all its Hit Points.");
    expect(traitOf(beast("Sahuagin Warrior"), "fierce")?.does).toEqual({ is: "fierce", when: "hurt" });
    expect(printed("Hobgoblin Captain", "Aura of Authority")).toBe(
      "While in a 10-foot Emanation originating from the hobgoblin, the hobgoblin and its allies have Advantage on attack rolls and saving throws, provided the hobgoblin doesn't have the Incapacitated condition.",
    );
    expect(traitOf(beast("Hobgoblin Captain"), "leads")?.does).toEqual({ is: "leads", feet: 10 });
    expect(printed("Steam Mephit", "Blurred Form")).toBe("Attack rolls against the mephit are made with Disadvantage unless the mephit has the Incapacitated condition.");
    expect(printed("Flesh Golem", "Aversion to Fire")).toBe("If the golem takes Fire damage, it has Disadvantage on attack rolls and ability checks until the end of its next turn.");
    expect(traitOf(beast("Flesh Golem"), "shuns")?.does).toEqual({ is: "shuns", kind: "Fire" });
    // No other Trait of the book tilts an attack roll, besides Pack Tactics (a feature of its own) and what light does.
    const tilted = beasts.filter((c) =>
      book.entry(c.id)!.statBlock!.sections.some((s) => s.title === "Traits" && s.entries.some((e) => !/^(Pack Tactics|(Sunl|L)ight Sensitivity|Vampire Weakness)/.test(e.name) && /Advantage on [a-z ]*attack rolls?|Attack rolls against/i.test(e.text))),
    );
    const read = [...have("fierce"), ...have("leads"), ...have("blurs"), ...have("shuns")];
    expect(tilted.map((c) => c.name).sort()).toEqual(read.sort());
  });

  it("who is bad company: as a turn begins beside them, or as their own ends", () => {
    expect(have("reeks")).toEqual(["Ghast", "Hezrou", "Pit Fiend", "Sea Hag"]);
    expect(have("glows")).toEqual(["Aboleth", "Azer Sentinel", "Balor", "Fire Elemental", "Remorhaz", "Salamander"]);
    expect(have("pricks")).toEqual(["Barbed Devil"]);
    expect(have("babbles")).toEqual(["Gibbering Mouther"]);
    expect(have("mires")).toEqual(["Gibbering Mouther"]);
    expect(have("chills")).toEqual(["Water Elemental"]);
    expect(printed("Ghast", "Stench")).toBe(
      "Constitution Saving Throw: DC 10, any creature that starts its turn in a 5-foot Emanation originating from the ghast. Failure: The target has the Poisoned condition until the start of its next turn. Success: The target is immune to this ghast's Stench for 24 hours.",
    );
    const reeks = (name: string) => {
      const t = traitOf(beast(name), "reeks")!;
      const { act, ...does } = t.does;
      const { ability, dc, who, leaves, immune } = readAct({ name: t.name, text: act })!;
      return { does, act: { ability, dc, who, leaves: leaves.map((l) => `${l.what} ${l.until}`), immune } };
    };
    expect(reeks("Ghast")).toEqual({ does: { is: "reeks", feet: 5 }, act: { ability: "con", dc: 10, who: { is: "one", feet: 5 }, leaves: ["poisoned their-start"], immune: true } });
    expect(reeks("Hezrou")).toEqual({ does: { is: "reeks", feet: 10 }, act: { ability: "con", dc: 16, who: { is: "one", feet: 10 }, leaves: ["poisoned their-start"], immune: undefined } });
    expect(printed("Sea Hag", "Vile Appearance")).toContain("any Beast or Humanoid that starts its turn within 30 feet of the hag and can see the hag's true form");
    expect(reeks("Sea Hag")).toMatchObject({ does: { feet: 30, kinds: ["Beast", "Humanoid"], sees: true }, act: { ability: "wis", dc: 11, leaves: ["frightened their-start"], immune: true } });
    expect(printed("Pit Fiend", "Fear Aura")).toContain("The pit fiend emanates an aura in a 20-foot Emanation while it doesn't have the Incapacitated condition.");
    expect(reeks("Pit Fiend")).toMatchObject({ does: { feet: 20, foes: true, idle: true }, act: { dc: 21, leaves: ["frightened their-start"], immune: true } });
    expect(printed("Azer Sentinel", "Fire Aura")).toBe("At the end of each of the azer's turns, each creature of the azer's choice in a 5-foot Emanation originating from the azer takes 5 (1d10) Fire damage unless the azer has the Incapacitated condition.");
    const glows = (name: string) => traitOf(beast(name), "glows")!.does;
    const fire = (count: number, sides: number) => ({ count, sides, plus: 0, kind: "Fire" });
    expect(glows("Azer Sentinel")).toEqual({ is: "glows", feet: 5, part: fire(1, 10), foes: true, idle: true });
    expect(glows("Balor")).toEqual({ is: "glows", feet: 5, part: fire(3, 8) });
    expect(printed("Fire Elemental", "Fire Aura")).toContain("Creatures and flammable objects in the Emanation start burning.");
    expect(glows("Fire Elemental")).toEqual({ is: "glows", feet: 10, part: fire(1, 10), burns: true });
    expect(glows("Salamander")).toEqual({ is: "glows", feet: 5, part: fire(2, 6), foes: true });
    expect(glows("Remorhaz")).toEqual({ is: "glows", feet: 5, part: fire(3, 10) });
    expect(printed("Barbed Devil", "Barbed Hide")).toBe("At the start of each of its turns, the devil deals 5 (1d10) Piercing damage to any creature it is grappling or any creature grappling it.");
    expect(traitOf(beast("Gibbering Mouther"), "babbles")?.does).toEqual({ is: "babbles", ability: "wis", dc: 10, feet: 20 });
    expect(printed("Gibbering Mouther", "Aberrant Ground")).toBe("The ground in a 10-foot Emanation originating from the mouther is Difficult Terrain.");
    expect(traitOf(beast("Gibbering Mouther"), "mires")?.does).toEqual({ is: "mires", feet: 10 });
    expect(printed("Water Elemental", "Freeze")).toBe("If the elemental takes Cold damage, its Speed decreases by 20 feet until the end of its next turn.");
    expect(traitOf(beast("Water Elemental"), "chills")?.does).toEqual({ is: "chills", kind: "Cold", feet: 20 });
    expect([1, 4, 5, 6, 7, 8].map(babble)).toEqual(["Halt", "Halt", "Wander", "Wander", "Lash", "Lash"]);
  });

  it("every burst is read as an action, in an area about whoever dies", () => {
    const bursts = have("bursts").map((name) => {
      const t = traitOf(beast(name), "bursts")!;
      const act = readAct({ name: t.name, text: t.does.burst })!;
      expect(act, name).toBeTruthy();
      return [name, t.name, act.ability, act.dc, act.who.is === "area" ? `${act.who.area.shape} ${act.who.area.feet}` : act.who.is, act.damage.map((d) => `${d.count}d${d.sides} ${d.kind}`).join(" + "), act.half];
    });
    expect(bursts).toEqual([
      ["Balor", "Death Throes", "dex", 20, "emanation 30", "9d6 Fire + 9d6 Force", true],
      ["Dust Mephit", "Death Burst", "dex", 10, "emanation 5", "2d4 Bludgeoning", true],
      ["Ice Mephit", "Death Burst", "con", 10, "emanation 5", "2d4 Cold", true],
      ["Magma Mephit", "Death Burst", "dex", 11, "emanation 5", "2d6 Fire", true],
      ["Magmin", "Death Burst", "dex", 11, "emanation 10", "2d6 Fire", true],
      ["Steam Mephit", "Death Burst", "dex", 10, "emanation 5", "2d4 Fire", true],
    ]);
  });

  it("they are kept on the sheet beside the actions, and are none", () => {
    const sheet = beast("Magmin");
    expect(readActs(JSON.parse(JSON.stringify(sheet.acts)))).toEqual(sheet.acts);
    expect(traitsOf({ acts: readActs(sheet.acts) })).toHaveLength(1);
    expect(actsOf(sheet).map((a) => a.name)).not.toContain("Death Burst");
    expect(rushesOf(sheet)).toEqual([]);
    // Words that are no trait the app plays are not kept as one.
    expect(readActs([{ name: "Siege Monster", text: "The elemental deals double damage to objects and structures.", trait: true }])).toEqual([]);
    for (const c of beasts) expect(beast(c.name).acts?.length ?? 0, c.name).toBeLessThan(ACTS_MOST);
  });
});

describe("a blow, by itself", () => {
  const up = (hp: number): Standing => ({ ...freshStanding(20), hp });
  const hit = (taken: number, more: Partial<Extract<BookEvent, { type: "damage" }>> = {}): BookEvent => ({ type: "damage", personId: 1, who: "Bram", amount: taken, kind: "Slashing", taken, crit: false, knockOut: false, max: 20, fate: "dies", because: [], ...more });

  it("a saving throw that was made leaves 1 Hit Point, and one that failed changes nothing", () => {
    const firm = { name: "Undead Fortitude", says: "A roll.", ok: true };
    expect(applyEvent(up(6), hit(50, { firm }))).toMatchObject({ hp: 1, state: "up" });
    expect(applyEvent(up(6), hit(50, { firm: { ...firm, ok: false } }))).toMatchObject({ hp: 0, state: "dead" });
    // It is for whoever would fall, and no healing.
    expect(applyEvent(up(20), hit(5, { firm }))).toMatchObject({ hp: 15 });
  });

  it("whoever lasts lies at 0 and takes no more harm there", () => {
    const lasts = { name: "Regeneration", stops: ["Acid", "Fire"] };
    const down = applyEvent(up(6), hit(50, { lasts }));
    expect(down).toMatchObject({ hp: 0, state: "stable" });
    expect(applyEvent(down, hit(50, { lasts, crit: true }))).toEqual(down);
    expect(eventLine(hit(50, { lasts }), { before: up(6), after: down, max: 20 })).toContain("Bram falls, and is not dead. Regeneration: they get up again as their next turn comes, unless Acid or Fire damage gets at them first.");
    expect(eventLine(hit(50, { lasts, burnt: true, kind: "Fire" }), { before: down, after: down, max: 20 })).toContain("the Acid or Fire damage keeps their wounds open, and they die of them as their next turn comes.");
  });

  it("what is drunk in comes on top of the rest of the blow, and not past their maximum", () => {
    const drinks = { name: "Lightning Absorption", kind: "Lightning", amount: 7 };
    expect(applyEvent(up(10), hit(0, { drinks }))).toMatchObject({ hp: 17 });
    expect(applyEvent(up(10), hit(4, { drinks }))).toMatchObject({ hp: 13 });
    expect(applyEvent(up(18), hit(0, { drinks }))).toMatchObject({ hp: 20 });
    // The rest of it killed them first.
    expect(applyEvent(up(4), hit(4, { drinks }))).toMatchObject({ hp: 0, state: "dead" });
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Fireball", "Lightning Bolt", "Acid Splash", "Fire Bolt", "Sacred Flame", "Chill Touch"]);
  });
  afterEach(() => f.done());

  /** Walter as a monster of the book, with fewer Hit Points than it has where the test says so. */
  const walter = (name: string, hpMax?: number, more: Partial<Sheet> = {}): void => {
    const sheet = beast(name);
    f.sheet("walter", { ...sheet, ...(hpMax ? { vitals: { ...sheet.vitals!, hpMax } } : {}), ...more } as never);
  };
  const state = (id: number): Standing => standingView(f.t.world, f.storyId).find((s) => s.personId === id)!.standing;
  const last = (): string => f.lines().at(-1)!.text;
  const words = (): string => f.lines().map((l) => l.text).join("\n");

  describe("Undead Fortitude", () => {
    it("a Zombie makes its saving throw against 5 and the damage taken, and stays up with 1", async () => {
      walter("Zombie", 6);
      await f.begin("yard");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 5, 4);
      // A hit for 8 and 2: a Constitution saving throw with +3 against 15. A 12 on the d20 is enough.
      f.d20s(10, 12);
      f.dies(8);
      const line = f.hit(f.sam, f.walter);
      expect(line.book).toMatchObject({ type: "damage", taken: 10, firm: { name: "Undead Fortitude", ok: true } });
      expect(state(f.walter)).toMatchObject({ hp: 1, state: "up" });
      expect(last()).toContain("total 15 against 15. Succeeded. It should have brought Walter Brask down, and it does not");
    });

    it("dies where the throw fails, and with no throw at all of a Critical Hit or of Radiant damage", async () => {
      walter("Zombie", 6);
      await f.begin("yard");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 5, 4);
      f.d20s(10, 11);
      f.dies(8);
      const line = f.hit(f.sam, f.walter);
      expect(line.book).toMatchObject({ firm: { ok: false } });
      expect(state(f.walter).state).toBe("dead");
      f.t.play.takeBackInFight(f.t.world, f.storyId);
      expect(state(f.walter).state).toBe("up");
      f.d20s(20);
      expect(f.hit(f.sam, f.walter).book).not.toHaveProperty("firm");
      expect(state(f.walter).state).toBe("dead");
      f.t.play.takeBackInFight(f.t.world, f.storyId);
      // Sacred Flame: a Dexterity saving throw, which it fails on a 1.
      f.d20s(1, 20);
      f.cast("Sacred Flame", [f.walter]);
      expect(words()).not.toContain("Undead Fortitude. Saving throw for Walter Brask, Constitution: d20 rolled 20");
      expect(state(f.walter).state).toBe("dead");
    });

    it("is asked of a spell's damage too, and of whatever the player deals by hand", async () => {
      walter("Zombie", 4);
      await f.begin("yard");
      f.d20s(10, 20);
      f.cast("Fire Bolt", [f.walter]);
      expect(state(f.walter).hp).toBe(1);
      f.d20s(1);
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 5, kind: "Cold" }, quiet);
      expect(last()).toContain("Undead Fortitude.");
      expect(state(f.walter).state).toBe("dead");
    });
  });

  describe("Regeneration", () => {
    it("a Troll gets 15 back as its turn begins, and nothing after fire", async () => {
      walter("Troll");
      await f.begin("yard");
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 40, kind: "Slashing" }, quiet);
      f.until(f.walter);
      expect(state(f.walter).hp).toBe(94 - 40 + 15);
      expect(words()).toContain("Regeneration. Walter Brask's wounds close by themselves.");
      // Fire in its own turn counts against the next one.
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 10, kind: "Fire" }, quiet);
      f.next();
      f.until(f.walter);
      expect(state(f.walter).hp).toBe(94 - 40 + 15 - 10);
      expect(last()).toContain("Walter Brask's wounds do not close this time: Acid or Fire damage has seen to that.");
      // And only against that one.
      f.next();
      f.until(f.walter);
      expect(state(f.walter).hp).toBe(94 - 40 + 15 - 10 + 15);
    });

    it("lies at 0, is not beaten, and gets up again as its turn comes", async () => {
      walter("Troll");
      await f.begin("yard");
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 200, kind: "Slashing" }, quiet);
      expect(state(f.walter)).toMatchObject({ hp: 0, state: "stable" });
      expect(standingView(f.t.world, f.storyId).find((s) => s.personId === f.walter)).toMatchObject({ wakes: true, words: "down: unconscious, and not dead" });
      // Blows do it no more harm there.
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 200, kind: "Slashing" }, quiet);
      expect(state(f.walter).state).toBe("stable");
      f.until(f.walter);
      expect(state(f.walter)).toMatchObject({ hp: 15, state: "up" });
      expect(words()).toContain("is healed and comes round");
      expect(liesProne(f.t.world, f.storyId, f.walter)).toBe(false);
    });

    it("dies as its turn comes when acid got at it, whether before it fell or as it lay there", async () => {
      walter("Troll");
      await f.begin("yard");
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 200, kind: "Slashing" }, quiet);
      f.d20s(1);
      f.cast("Acid Splash", [f.walter]);
      expect(last()).toContain("they die of them as their next turn comes");
      expect(state(f.walter).state).toBe("stable");
      f.until(f.walter);
      expect(state(f.walter).state).toBe("dead");
      expect(last()).toContain("Regeneration. Walter Brask's wounds do not close this time");
      // The turn of somebody dead passes on like any other.
      f.play();
      expect(f.t.play).toBeTruthy();
    });

    it("dies too when something else keeps its wounds open", async () => {
      walter("Troll");
      await f.begin("yard");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 5, 4);
      f.d20s(20);
      f.cast("Chill Touch", [f.walter]);
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 200, kind: "Slashing" }, quiet);
      f.until(f.walter);
      expect(state(f.walter).state).toBe("dead");
      expect(last()).toContain("Chill Touch");
    });

    it("an Oni's is only for whoever has a Hit Point left", async () => {
      walter("Oni");
      await f.begin("yard");
      const max = vitalsNow(f.t.world, f.storyId, f.walter).hpMax;
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: max - 1, kind: "Fire" }, quiet);
      f.until(f.walter);
      expect(state(f.walter).hp).toBe(11);
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: max, kind: "Slashing" }, quiet);
      expect(state(f.walter).state).toBe("dead");
    });
  });

  describe("Absorption", () => {
    it("a Flesh Golem is mended by a Lightning Bolt, by what it would have dealt", async () => {
      walter("Flesh Golem");
      await f.begin("yard");
      const max = vitalsNow(f.t.world, f.storyId, f.walter).hpMax;
      changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 50, kind: "Slashing" }, quiet);
      // 8d6, each of them a 2. It saves on a 20, for half of that.
      f.d20s(1);
      const line = f.cast("Lightning Bolt", [f.walter]);
      expect(line.cast!.results.find((r) => r.targetId === f.walter)!.book).toMatchObject({ taken: 0, drinks: { name: "Lightning Absorption", amount: 16 } });
      expect(state(f.walter).hp).toBe(max - 50 + 16);
      expect(last()).toContain("Lightning Absorption: Walter Brask drinks the Lightning in, and it mends them.");
      f.until(f.sam);
      f.next();
      f.until(f.sam);
      f.d20s(20);
      f.cast("Lightning Bolt", [f.walter]);
      expect(state(f.walter).hp).toBe(max - 50 + 16 + 8);
    });
  });

  describe("a burst as they die", () => {
    it("a Magmin takes everybody within 10 feet with it, and nobody farther off", async () => {
      walter("Magmin", 5);
      await f.begin("yard");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 5, 4);
      f.put(f.sarah, 9, 4);
      const hp = state(f.sam).hp;
      // The blow, and then Sam's Dexterity saving throw against 11: a 10 fails.
      f.d20s(15, 10);
      f.dies(8, 3, 4);
      f.hit(f.sam, f.walter);
      expect(state(f.walter).state).toBe("dead");
      expect(last()).toContain("Death Burst. Walter Brask bursts apart as they die.");
      expect(state(f.sam).hp).toBe(hp - 7);
      expect(f.lines().at(-1)!.dice).toMatchObject({ began: true, use: { action: "act/Death Burst" } });
      expect(f.lines().at(-1)!.dice.use!.saves!.map((s) => s.targetId)).toEqual([f.sam]);
      // "Take it back" goes back to the blow, and takes the burst with it.
      f.t.play.takeBackInFight(f.t.world, f.storyId);
      expect(words()).not.toContain("bursts apart");
      expect(state(f.sam).hp).toBe(hp);
      expect(state(f.walter).state).toBe("up");
      // Once, whatever comes after it.
      f.d20s(15, 20);
      f.hit(f.sam, f.walter);
      f.next();
      expect(words().match(/bursts apart/g)).toHaveLength(1);
    });

    it("goes off with nobody near it, and is not waited for after that", async () => {
      walter("Ice Mephit", 5);
      await f.begin("yard");
      f.put(f.sam, 2, 2);
      f.put(f.walter, 8, 6);
      f.put(f.sarah, 2, 4);
      f.d20s(1);
      f.cast("Fireball", [f.walter], { at: { x: 8, y: 6 } });
      expect(state(f.walter).state).toBe("dead");
      expect(last()).toContain("Nobody is near enough to be caught by it.");
      walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 4, y: 4 } }, quiet);
      expect(words().match(/bursts apart/g)).toHaveLength(1);
    });

    it("is nobody's to press", async () => {
      walter("Magmin");
      await f.begin("yard");
      expect(() => useFeature(f.t.world, f.storyId, { personId: f.walter, action: "act/Death Burst" }, quiet)).toThrow(/comes by itself/);
      expect(boardNow(f.t.world, f.storyId)).toBeTruthy();
    });
  });

  describe("a roll made with Advantage or Disadvantage", () => {
    const harm = (id: number, amount: number, kind = "Slashing"): void => void changeHitPoints(f.t.world, f.storyId, { personId: id, action: "damage", amount, kind: kind as never }, quiet);
    const why = (line: DiceRoll): string => (line.attack!.because ?? []).join(" ");
    const saved = (line: DiceRoll, id: number): string => (line.cast!.results.find((r) => r.targetId === id)!.save!.because ?? []).join(" ");
    /** Side by side in the yard: Sam, Walter, and Sarah farther off. */
    const meet = async (): Promise<void> => {
      await f.begin("yard");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 5, 4);
      f.put(f.sarah, 9, 4);
    };

    it("a Boar fights harder once it is Bloodied, and not before", async () => {
      walter("Boar", 20);
      await meet();
      f.until(f.walter);
      expect(f.hit(f.walter, f.sam, "Gore").attack).toMatchObject({ dice: [10] });
      harm(f.walter, 10);
      f.next();
      f.until(f.walter);
      f.d20s(3, 17);
      const line = f.hit(f.walter, f.sam, "Gore");
      expect(line.attack).toMatchObject({ dice: [3, 17] });
      expect(why(line)).toContain("Bloodied Fury: Advantage while they are Bloodied.");
    });

    it("a Giant Boar only with what it strikes with by hand", async () => {
      walter("Giant Boar", 40, { attacks: [blow("Gore"), blow("Spit", 4, "Acid", "ranged")] });
      await meet();
      f.put(f.walter, 7, 4);
      harm(f.walter, 20);
      f.until(f.walter);
      expect(why(f.hit(f.walter, f.sam, "Spit"))).not.toContain("Bloodied Fury");
      f.next();
      f.until(f.walter);
      f.put(f.walter, 5, 4);
      expect(why(f.hit(f.walter, f.sam, "Gore"))).toContain("Bloodied Fury");
    });

    it("a Berserker steadies against a spell too while it is Bloodied", async () => {
      walter("Berserker");
      await meet();
      f.d20s(1, 20);
      expect(saved(f.cast("Sacred Flame", [f.walter]), f.walter)).not.toContain("Bloodied Frenzy");
      const max = vitalsNow(f.t.world, f.storyId, f.walter).hpMax;
      harm(f.walter, Math.ceil(max / 2));
      f.next();
      f.until(f.sam);
      f.d20s(1, 20);
      const line = f.cast("Sacred Flame", [f.walter]);
      expect(saved(line, f.walter)).toContain("Bloodied Frenzy: Advantage while they are Bloodied.");
      expect(line.cast!.results[0]!.save).toMatchObject({ dice: [1, 20], success: true });
    });

    it("a Sahuagin smells the blood of whoever is hurt at all", async () => {
      walter("Sahuagin Warrior", 50, { attacks: [blow("Claw")] });
      await meet();
      f.until(f.walter);
      expect(why(f.hit(f.walter, f.sam, "Claw"))).not.toContain("Blood Frenzy");
      // That blow hurt Sam.
      f.next();
      f.until(f.walter);
      expect(why(f.hit(f.walter, f.sam, "Claw"))).toContain("Blood Frenzy: Advantage, since Sam Calloway is hurt.");
    });

    it("a Hobgoblin Captain steadies itself and whoever of its own side is within 10 feet, and not once it is down", async () => {
      // Sarah leads, and Sam is beside her: for this it does not matter whose side a stat block is on.
      f.sheet("sarah", { ...beast("Hobgoblin Captain"), attacks: [blow("Blade")] } as never);
      await f.begin("yard");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 5, 4);
      f.put(f.sarah, 4, 6);
      expect(why(f.hit(f.sam, f.walter))).toContain("Aura of Authority: Advantage near Sarah.");
      f.until(f.sarah);
      f.put(f.sarah, 5, 5);
      expect(why(f.hit(f.sarah, f.walter, "Blade"))).toContain("Aura of Authority");
      f.until(f.walter);
      expect(why(f.hit(f.walter, f.sam))).not.toContain("Aura of Authority");
      f.until(f.sam);
      // 15 feet off is too far.
      f.put(f.sarah, 4, 7);
      expect(why(f.hit(f.sam, f.walter))).not.toContain("Aura of Authority");
      f.next();
      f.until(f.sam);
      f.put(f.sarah, 4, 5);
      // And a saving throw of an ally's.
      f.d20s(2, 15);
      const line = f.cast("Fireball", [f.sam], { at: { x: 1, y: 4 } });
      const save = line.cast!.results.find((r) => r.targetId === f.sam)?.save;
      expect((save?.because ?? []).join(" ")).toContain("Aura of Authority");
      f.next();
      harm(f.sarah, 500);
      f.until(f.sam);
      expect(why(f.hit(f.sam, f.walter))).not.toContain("Aura of Authority");
    });

    it("a Steam Mephit is hard to hit, with a blade or a spell", async () => {
      walter("Steam Mephit", 90);
      await meet();
      f.d20s(18, 4);
      const line = f.hit(f.sam, f.walter);
      expect(line.attack).toMatchObject({ dice: [18, 4] });
      expect(why(line)).toContain("Blurred Form: Walter Brask is hard to make out. Disadvantage.");
      f.next();
      f.until(f.sam);
      f.put(f.walter, 8, 4);
      const bolt = f.cast("Fire Bolt", [f.walter]).cast!.results[0]!;
      expect((bolt.attack!.because ?? []).join(" ")).toContain("Blurred Form");
    });

    it("a Flesh Golem shrinks from fire until its next turn is over", async () => {
      walter("Flesh Golem");
      await meet();
      f.d20s(15);
      f.cast("Fire Bolt", [f.walter]);
      f.until(f.walter);
      expect(why(f.hit(f.walter, f.sam, "Slam"))).toContain("Aversion to Fire: the Fire that got to them leaves them with Disadvantage until their next turn is over.");
      f.next();
      f.until(f.walter);
      expect(why(f.hit(f.walter, f.sam, "Slam"))).not.toContain("Aversion to Fire");
      // Fire on its own turn is not over with that turn: the next one is the one that counts.
      harm(f.walter, 5, "Fire");
      f.next();
      f.until(f.walter);
      expect(why(f.hit(f.walter, f.sam, "Slam"))).toContain("Aversion to Fire");
      f.next();
      f.until(f.walter);
      expect(why(f.hit(f.walter, f.sam, "Slam"))).not.toContain("Aversion to Fire");
    });
  });

  describe("bad company", () => {
    const harm = (id: number, amount: number, kind = "Slashing"): void => void changeHitPoints(f.t.world, f.storyId, { personId: id, action: "damage", amount, kind: kind as never }, quiet);
    const count = (what: RegExp): number => (words().match(what) ?? []).length;
    /** Sam beside Walter, and Sarah at the far end. */
    const meet = async (): Promise<void> => {
      await f.begin("yard");
      f.put(f.sam, 4, 4);
      f.put(f.walter, 5, 4);
      f.put(f.sarah, 10, 4);
    };

    it("a Ghast's Stench is for whoever begins a turn beside it, and for nobody who has withstood it", async () => {
      walter("Ghast");
      await meet();
      f.next();
      expect(f.whats(f.sarah)).not.toContain("poisoned");
      f.d20s(9);
      f.until(f.sam);
      const line = f.last();
      expect(line.text).toContain("Stench. Sam Calloway starts their turn near Walter Brask.");
      expect(line.dice).toMatchObject({ began: true, use: { personId: f.walter, action: "act/Stench" } });
      expect(f.held(f.sam).find((g) => g.what === "poisoned")).toMatchObject({ source: "Stench", by: f.walter });
      // All through this turn, until the next begins.
      f.d20s(10);
      f.next();
      expect(f.whats(f.sam)).toContain("poisoned");
      f.until(f.sam);
      expect(f.whats(f.sam)).not.toContain("poisoned");
      expect(f.whats(f.sam)).toContain("unmoved");
      const had = count(/Stench\. Sam Calloway starts/g);
      f.next();
      f.until(f.sam);
      expect(count(/Stench\. Sam Calloway starts/g)).toBe(had);
      expect(count(/Stench\. Sarah starts/g)).toBe(0);
    });

    it("nobody presses it, and nobody rolls for what could do nothing to them", async () => {
      walter("Ghast");
      f.sheet("sarah", { ...beast("Ghoul") } as never);
      await meet();
      f.put(f.sarah, 5, 5);
      f.next();
      expect(count(/Stench\. Sarah starts/g)).toBe(0);
      expect(() => useFeature(f.t.world, f.storyId, { personId: f.walter, action: "act/Stench", target: f.sam }, quiet)).toThrow(/comes by itself/);
    });

    it("a Sea Hag's face is for whoever of its kinds sees it", async () => {
      walter("Sea Hag");
      await meet();
      f.d20s(1);
      f.next();
      expect(f.held(f.sarah).find((g) => g.what === "frightened")).toMatchObject({ source: "Vile Appearance" });
    });

    it("a Sea Hag's face is nothing to a creature of another kind", async () => {
      walter("Sea Hag");
      f.sheet("sarah", { vitals: vitals(60), kind: "Construct" });
      await meet();
      f.d20s(1);
      f.next();
      expect(f.whats(f.sarah)).not.toContain("frightened");
    });

    it("a Fire Elemental's heat gets to friend and foe within 10 feet as its turn ends, and sets them alight once", async () => {
      walter("Fire Elemental");
      await meet();
      const hp = f.hp(f.sam);
      f.until(f.walter);
      expect(count(/Fire Aura\./g)).toBe(0);
      f.dies(6);
      f.next();
      const line = f.lines().find((l) => l.dice.use?.action === "act/Fire Aura")!;
      expect(line.text).toContain("Fire Aura. Walter Brask's turn ends, and it reaches everybody near them.");
      expect(line.dice.use!.results!.map((r) => r.book.personId)).toEqual([f.sam]);
      expect(f.whats(f.sam)).toContain("burning");
      // 6 of the heat, and then the fire as Sam's own turn begins.
      expect(f.hp(f.sam)).toBeLessThan(hp - 6);
      f.next();
      f.until(f.walter);
      f.next();
      expect(f.held(f.sam).filter((g) => g.what === "burning")).toHaveLength(1);
    });

    it("an Azer spares its own side, and does nothing while it cannot act", async () => {
      f.sheet("sarah", { ...beast("Azer Sentinel") } as never);
      await f.begin("yard");
      f.put(f.sam, 4, 4);
      f.put(f.sarah, 5, 4);
      f.put(f.walter, 6, 4);
      const hp = [f.hp(f.sam), f.hp(f.walter)];
      f.until(f.sarah);
      f.dies(7);
      f.next();
      expect([f.hp(f.sam), f.hp(f.walter)]).toEqual([hp[0], hp[1]! - 7]);
      expect(f.lines().find((l) => l.dice.use?.action === "act/Fire Aura")!.text).toContain("it reaches every enemy near them");
    });

    it("a Barbed Devil's hide is for whoever it holds or is held by", async () => {
      walter("Barbed Devil");
      await meet();
      const hp = f.hp(f.sam);
      f.dies(5);
      f.until(f.walter);
      expect(f.hp(f.sam)).toBe(hp);
      f.until(f.sam);
      f.d20s(1);
      grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.walter, does: "grapple" }, quiet);
      expect(f.whats(f.walter)).toContain("grappled");
      f.until(f.walter);
      expect(f.hp(f.sam)).toBe(hp - 5);
      expect(words()).toContain("Barbed Hide");
    });

    it("a Gibbering Mouther's babble has whoever fails do what a d8 says", async () => {
      walter("Gibbering Mouther");
      await meet();
      f.put(f.sarah, 8, 4);
      const came = (): string => f.last().dice.check!.because.join(" ");
      f.d20s(9);
      f.dies(3);
      f.next();
      expect(came()).toContain("Sarah throws a 3 on 1d8. They do nothing this turn.");
      expect(f.held(f.sarah).find((g) => g.what === "commanded")).toMatchObject({ source: "Gibbering", word: "Halt", until: "turn" });
      expect(() => f.hit(f.sarah, f.walter)).toThrow();
      f.dies(8);
      f.until(f.sam);
      expect(came()).toContain("Sam Calloway throws a 8 on 1d8. They strike at somebody within their reach, whoever it is.");
      // Kept their head: the turn is their own.
      f.d20s(12);
      f.next();
      expect(f.whats(f.sarah)).not.toContain("commanded");
      expect(came()).toContain("Sarah keeps their head.");
    });

    it("the ground about a Mouther is hard going for everybody else", async () => {
      walter("Gibbering Mouther");
      await meet();
      const board = boardNow(f.t.world, f.storyId)!;
      const about = zoneViews(f.t.world, f.storyId, board).find((a) => a.source === "Aberrant Ground")!;
      expect(about).toMatchObject({ by: f.walter, rough: true });
      expect(about.squares).toContain("3,4");
      expect(about.squares).not.toContain("2,4");
      expect(areasFor(f.t.world, f.storyId, f.sam, board).some((a) => a.source === "Aberrant Ground" && a.rough)).toBe(true);
      expect(areasFor(f.t.world, f.storyId, f.walter, board)).toEqual([]);
      const feet = f.left(f.sam).feet;
      walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 3, y: 4 } }, quiet);
      expect(f.left(f.sam).feet! - feet!).toBe(10);
    });

    it("a Water Elemental is 20 feet slower for cold, until its next turn is over", async () => {
      walter("Water Elemental");
      await meet();
      const speed = (): number => vitalsNow(f.t.world, f.storyId, f.walter).speed;
      const was = speed();
      harm(f.walter, 5, "Cold");
      expect(speed()).toBe(was - 20);
      f.until(f.walter);
      expect(speed()).toBe(was - 20);
      f.next();
      expect(speed()).toBe(was);
    });
  });

  it("somebody with none of these is hurt as before", async () => {
    f.sheet("walter", { vitals: vitals(5), attacks: [blow("Club")] });
    await f.begin("yard");
    f.put(f.sam, 4, 4);
    f.put(f.walter, 5, 4);
    f.dies(8);
    const book_ = f.hit(f.sam, f.walter).book!;
    expect(Object.keys(book_).filter((k) => ["firm", "drinks", "lasts", "burnt"].includes(k))).toEqual([]);
    expect(state(f.walter).state).toBe("dead");
  });
});
