// The Traits of a stat block that do something by themselves (docs/rulebook.md R239): what the book says of each, what
// the app reads of it, and then in a fight.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACTS_MOST, actsOf, readAct, readActs } from "../../src/shared/rulebook-acts.ts";
import { applyEvent, eventLine, freshStanding, type BookEvent, type Standing } from "../../src/shared/rulebook-full.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { rushesOf } from "../../src/shared/rulebook-rushes.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf, traitsOf, type Does } from "../../src/shared/rulebook-traits.ts";
import { boardNow, walkTo } from "../../src/server/rulebook/board.ts";
import { changeHitPoints, standingView } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { liesProne } from "../../src/server/rulebook/height.ts";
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
