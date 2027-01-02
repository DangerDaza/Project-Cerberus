// What a stat block's Actions let a creature do besides attack (docs/rulebook.md R225): read off the book's own words,
// and carried out. And cutting somebody out of a web.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf, type Act } from "../../src/shared/rulebook-acts.ts";
import { givenWords } from "../../src/shared/rulebook-lasting.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { cutDoes, cutsBest, cutsFor } from "../../src/shared/rulebook-web.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { actsSpent } from "../../src/server/rulebook/acts.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { countedConditions } from "../../src/server/rulebook/light.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { blow, spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/[\u2212\u2013]/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const block = (name: string) => book.entry(entry(name).id)!.statBlock!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), block(name)).sheet as Sheet;
const act = (creature: string, name: string): Act => actsOf(beast(creature)).find((a) => a.name === name)!;
const words = (id: string): string => plain(book.section(id)!.section.blocks.map((b: RuleBlock) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : "")).join("\n"));
const quiet = { writing: false };

/** Every action of the book that asks for a saving throw and is no attack, by creature, and the two that swallow somebody without one (docs/rulebook.md R234). */
const printed = book.ofKind("creature").flatMap((c) =>
  (book.entry(c.id)!.statBlock?.sections ?? [])
    .filter((s) => s.title === "Actions" || s.title === "Bonus Actions")
    .flatMap((s) => s.entries.filter((e) => (/Saving Throw:/.test(e.text) || e.name === "Swallow") && !/Attack Roll:/.test(e.text)).map((e) => ({ creature: c.name, name: plain(e.name), text: plain(e.text) }))),
);

describe("what is read", () => {
  it("is nearly all of them, and each that is not is named in the notes of the sheet", () => {
    const read = new Map(book.ofKind("creature").map((c) => [c.name, actsOf(beast(c.name))]));
    const all = [...read.values()].reduce((n, acts) => n + acts.length, 0);
    // Sixteen of them are Bonus Actions (rulebook-bonus.test.ts), seven swallow somebody
    // (rulebook-swallow.test.ts), four go over whoever is in the way (rulebook-engulf.test.ts and
    // rulebook-trample.test.ts), one is sung (rulebook-song.test.ts) and one goes into somebody
    // (rulebook-possess.test.ts).
    expect(all).toBe(145);
    const left = printed.filter((p) => !read.get(p.creature)!.some((a) => p.name.startsWith(a.name)));
    expect(left.length + all).toBe(printed.length);
    for (const p of left) {
      const notes = (sheetFromStatBlock(entry(p.creature), block(p.creature)).fightNotes ?? []).join(" ");
      expect(plain(notes), `${p.creature}: ${p.name}`).toContain(p.name.replace(/ \(.*$/, ""));
    }
  });

  const each: readonly [string, string, string, Partial<Act>][] = [
    ["Hell Hound", "Fire Breath", "Dexterity Saving Throw: DC 12, each creature in a 15-foot Cone. Failure: 17 (5d6) Fire damage. Success: Half damage.", { ability: "dex", dc: 12, half: true, limit: { is: "recharge", from: 5 }, damage: [{ count: 5, sides: 6, plus: 0, kind: "Fire" }], who: { is: "area", area: { shape: "cone", feet: 15, self: true }, most: null } }],
    ["Brass Dragon Wyrmling", "Fire Breath", "each creature in a 20-foot-long, 5-foot-wide Line.", { who: { is: "area", area: { shape: "line", feet: 20, wide: 5, self: true }, most: null } }],
    ["Lion", "Roar", "one creature within 15 feet. Failure: The target has the Frightened condition until the start of the lion's next turn.", { who: { is: "one", feet: 15 }, leaves: [{ what: "frightened", until: "start" }], damage: [] }],
    ["Giant Constrictor Snake", "Constrict", "one Large or smaller creature the snake can see within 10 feet. Failure: 13 (2d8 + 4) Bludgeoning damage, and the target has the Grappled condition (escape DC 14).", { who: { is: "one", feet: 10, sees: true, size: "large" }, grip: { escape: 14, what: [] } }],
    ["Giant Spider", "Web", "The target has the Restrained condition until the web is destroyed (AC 10; HP 5; Vulnerability to Fire damage; Immunity to Poison and Psychic damage).", { limit: { is: "recharge", from: 5 }, web: { ac: 10, hp: 5, vulnerable: ["Fire"], immune: ["Poison", "Psychic"] } }],
    ["Ghost", "Horrific Visage", "each creature in a 60-foot Cone that can see the ghost and isn't an Undead. Failure: 10 (2d6 + 3) Psychic damage, and the target has the Frightened condition until the start of the ghost's next turn. Success: The target is immune to this ghost's Horrific Visage for 24 hours.", { immune: true, who: { is: "area", area: { shape: "cone", feet: 60, self: true }, most: null, sees: true, not: ["Undead"] } }],
    ["Sea Hag", "Death Glare", "one Frightened creature the hag can see within 30 feet. Failure: If the target has 20 Hit Points or fewer, it drops to 0 Hit Points. Otherwise, the target takes 13 (3d8) Psychic damage.", { fells: { hp: 20 }, who: { is: "one", feet: 30, sees: true, with: ["frightened"] } }],
    ["Vampire Spawn", "Bite", "one creature within 5 feet that is willing or that has the Grappled, Incapacitated, or Restrained condition.", { drains: { kind: "Necrotic", heals: true }, who: { is: "one", feet: 5, willing: true, with: ["grappled", "incapacitated", "restrained"] } }],
    ["Otyugh", "Tentacle Slam", "each creature Grappled by the otyugh. Failure: 16 (3d8 + 3) Bludgeoning damage, and the target has the Stunned condition until the start of the otyugh's next turn. Success: Half damage only.", { who: { is: "held" }, half: true, leaves: [{ what: "stunned", until: "start" }] }],
    ["Pseudodragon", "Sting", "Failure by 5 or More: While Poisoned, the target also has the Unconscious condition", { deep: { by: 5, what: "unconscious", upon: "poisoned" } }],
    ["Chuul", "Paralyzing Tentacles", "While Poisoned, the target has the Paralyzed condition.", { who: { is: "one", feet: 15, mine: ["grappled"] } }],
  ];
  it.each(each)("%s: %s", (creature, name, sentence, is) => {
    expect(printed.find((p) => p.creature === creature && p.name.startsWith(name))!.text).toContain(sentence);
    expect(act(creature, name)).toMatchObject(is);
  });

  it("no Recharge is missed: whatever the book prints beside a name is read", () => {
    for (const c of book.ofKind("creature")) {
      for (const a of actsOf(beast(c.name))) {
        const name = printed.find((p) => p.creature === c.name && p.name.replace(/ \(.*$/, "") === a.name)!.name;
        const again = /\(Recharge ?(\d)(?:-6)?/.exec(name);
        const day = /\((\d+)\/Day/.exec(name);
        expect(a.limit, `${c.name}: ${name}`).toEqual(again ? { is: "recharge", from: Number(again[1]) } : day ? { is: "day", times: Number(day[1]) } : undefined);
      }
    }
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => void (f = spellFight([])));
  afterEach(() => f.done());

  /** Walter Brask is the whole creature, on his own turn, with 200 Hit Points. Sam and Sarah are against it. */
  const begun = async (creature: string, more: { walter?: Record<string, unknown>; sam?: Record<string, unknown>; sarah?: Record<string, unknown>; ground?: string } = {}): Promise<void> => {
    const c = beast(creature);
    f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax: 200, initiative: 0 }, ...more.walter });
    if (more.sam) f.sheet("sam", more.sam);
    if (more.sarah) f.sheet("sarah", more.sarah);
    await f.begin(more.ground);
    f.until(f.walter);
  };
  const use = (name: string, at: number | number[] = [], by = f.walter): DiceRoll => useFeature(f.t.world, f.storyId, { personId: by, action: ACT_ID + name, ...(typeof at === "number" ? { target: at } : { targets: at }) }, quiet);
  const view = (name: string) => usesView(f.t.world, f.storyId).find((u) => u.personId === f.walter)!.actions.find((a) => a.id === ACT_ID + name)!;
  const has = (who: number): string[] => countedConditions(f.t.world, f.storyId, who).map((c) => c.name.toLowerCase()).sort();
  const hurt = (who: number, amount: number): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount }, quiet);
  /** Afraid of the creature for the rest of the fight, as an earlier line left them. */
  const afraid = (who: number, name: string): void => {
    const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives: [{ what: "frightened", personId: who, who: name, by: f.walter, source: "Vile Appearance", until: "fight" }] };
    f.t.world.addMessage({ storyId: f.storyId, sceneId: f.t.world.currentScene(f.storyId)!.id, turnId: null, role: "event", kind: "dice", text: `${name} is afraid.`, data });
  };
  const cut = (by: number, at = by, attack?: string): DiceRoll => grab(f.t.world, f.storyId, { personId: by, targetId: at, does: "cut", ...(attack ? { attack } : {}) }, quiet);

  it("a breath is rolled once for everybody it catches, and a success takes half", async () => {
    await begun("Hell Hound");
    expect(view("Fire Breath").why).toBe("");
    f.d20s(12, 3);
    use("Fire Breath", [f.sam, f.sarah]);
    expect([f.hp(f.sam), f.hp(f.sarah)]).toEqual([55, 50]);
    expect(f.last().text).toContain("Special action. Walter Brask uses Fire Breath. Saving throw for Sam Calloway, Dexterity: d20 rolled 12, total 12 against 12. Succeeded.");
    expect(f.last().dice.use!.notes[0]).toBe("5d6: 2 + 2 + 2 + 2 + 2 = 10 Fire damage.");
    // It was their action.
    expect(f.left(f.walter).actions).toBe(0);
    expect(() => f.hit(f.walter, f.sam, "Bite")).toThrow();
  });

  it("is used up until a d6 brings it back as their turn begins, and can be taken back", async () => {
    expect(words("monsters/parts-of-a-stat-block/limited-usage")).toContain("At the start of each of the monster's turns, roll 1d6. If the roll is within the number range given in the notation");
    await begun("Hell Hound");
    use("Fire Breath", [f.sam]);
    f.takeBack();
    expect(f.hp(f.sam)).toBe(60);
    expect(actsSpent(f.t.world, f.storyId, f.walter).recharge.size).toBe(0);
    f.until(f.walter);
    use("Fire Breath", [f.sam]);
    f.until(f.sam);
    f.dies(4);
    f.until(f.walter);
    expect(view("Fire Breath").why).toBe("Fire Breath is used up. As each of their turns begins a d6 is rolled, and a 5 or higher brings it back.");
    expect(() => use("Fire Breath", [f.sam])).toThrow("is used up");
    f.until(f.sam);
    f.dies(5);
    f.until(f.walter);
    expect(f.lines().some((l) => l.dice.recharged?.acts.includes("Fire Breath"))).toBe(true);
    expect(view("Fire Breath").why).toBe("");
    use("Fire Breath", [f.sarah]);
  });

  it("is there again once the fight is over", async () => {
    await begun("Hell Hound");
    use("Fire Breath", [f.sam]);
    expect([...actsSpent(f.t.world, f.storyId, f.walter).recharge]).toEqual(["Fire Breath"]);
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect(actsSpent(f.t.world, f.storyId, f.walter).recharge.size).toBe(0);
  });

  it("stands in for one attack of a Multiattack where the book lets it", async () => {
    expect(beast("Lion").multiattack).toBe("The lion makes two Rend attacks. It can replace one attack with a use of Roar.");
    await begun("Lion");
    use("Roar", f.sam);
    expect(has(f.sam)).toEqual(["frightened"]);
    expect(f.left(f.walter)).toMatchObject({ actions: 0, attacks: 1 });
    expect(() => use("Roar", f.sarah)).toThrow("Their Multiattack has no Roar left in it");
    f.hit(f.walter, f.sam, "Rend");
    expect(() => f.hit(f.walter, f.sam, "Rend")).toThrow();
    // "until the start of the lion's next turn"
    f.until(f.sam);
    expect(has(f.sam)).toEqual(["frightened"]);
    f.until(f.walter);
    expect(has(f.sam)).toEqual([]);
  });

  it("does nothing more to whoever withstood it, and nothing to the dead that walk", async () => {
    await begun("Ghost", { sarah: { kind: "Undead", challenge: { rating: "1", xp: 200 } } });
    expect(() => use("Horrific Visage", [f.sarah])).toThrow("Horrific Visage does nothing to Sarah: Undead.");
    f.d20s(20);
    use("Horrific Visage", [f.sam]);
    expect(f.hp(f.sam)).toBe(60);
    f.until(f.sam);
    f.until(f.walter);
    f.d20s(1);
    expect(() => use("Horrific Visage", [f.sam])).toThrow("Sam Calloway has withstood Horrific Visage already, and it does nothing to them for a day.");
    expect(view("Horrific Visage").why).toBe("There is nobody here it does anything to.");
  });

  it("a coil takes hold, and is got out of like any grip", async () => {
    await begun("Giant Constrictor Snake");
    f.d20s(5);
    use("Constrict", f.sam);
    expect(f.hp(f.sam)).toBe(52);
    expect(has(f.sam)).toEqual(["grappled"]);
    expect(() => use("Constrict", f.sam)).toThrow("Walter Brask holds Sam Calloway already.");
    f.until(f.sam);
    f.d20s(14);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.walter, does: "escape" }, quiet);
    expect(has(f.sam)).toEqual([]);
  });

  it("reaches everybody it has hold of, and nobody else", async () => {
    await begun("Otyugh");
    expect(() => use("Tentacle Slam", [])).toThrow("Tentacle Slam is for whoever Walter Brask has hold of, and that is nobody.");
    f.d20s(15, 5);
    f.hit(f.walter, f.sam, "Tentacle");
    expect(has(f.sam)).toContain("grappled");
    f.until(f.sam);
    f.until(f.walter);
    const [sam, sarah] = [f.hp(f.sam), f.hp(f.sarah)];
    f.d20s(5);
    use("Tentacle Slam", []);
    expect(f.hp(f.sam)).toBe(sam - 9);
    expect(f.hp(f.sarah)).toBe(sarah);
    expect(has(f.sam)).toContain("stunned");
  });

  it("drops whoever has few enough Hit Points, and only somebody who is afraid", async () => {
    // Both withstand what it looks like, which would frighten them by itself (docs/rulebook.md R241).
    f.d20s(15);
    await begun("Sea Hag");
    expect(() => use("Death Glare", f.sam)).toThrow("Death Glare is for somebody who is frightened, and Sam Calloway is not.");
    afraid(f.sam, "Sam Calloway");
    afraid(f.sarah, "Sarah");
    f.d20s(3);
    use("Death Glare", f.sarah);
    expect(f.hp(f.sarah)).toBe(54);
    hurt(f.sam, 40);
    f.until(f.sam);
    f.dies(6);
    f.until(f.walter);
    f.dies(2);
    use("Death Glare", f.sam);
    expect(f.hp(f.sam)).toBe(0);
    expect(f.last().dice.use!.results![0]!.book).toMatchObject({ type: "damage", taken: 20 });
  });

  it("a vampire's bite is for somebody held, lowers their maximum and mends the vampire", async () => {
    await begun("Vampire Spawn");
    hurt(f.walter, 50);
    expect(() => use("Bite", f.sam)).toThrow("Bite is for somebody who is willing, or is grappled, incapacitated or restrained, and Sam Calloway is not.");
    f.d20s(15, 5);
    f.hit(f.walter, f.sam, "Claw");
    expect(has(f.sam)).toContain("grappled");
    const [hp, own] = [f.hp(f.sam), f.hp(f.walter)];
    f.d20s(5);
    use("Bite", f.sam);
    // 1d4 + 3 Piercing and 3d6 Necrotic, every die a 2.
    expect(f.hp(f.sam)).toBe(hp - 11);
    expect(vitalsNow(f.t.world, f.storyId, f.sam).hpMax).toBe(54);
    expect(f.hp(f.walter)).toBe(own + 6);
  });

  it("a sting that fails by 5 or more puts them to sleep until they are hurt", async () => {
    await begun("Pseudodragon");
    f.d20s(8);
    use("Sting", f.sam);
    expect(has(f.sam)).toEqual(["poisoned"]);
    f.d20s(7);
    f.until(f.sarah);
    f.until(f.walter);
    use("Sting", f.sarah);
    expect(has(f.sarah)).toEqual(expect.arrayContaining(["poisoned", "unconscious"]));
    hurt(f.sarah, 1);
    expect(has(f.sarah)).toEqual(["poisoned"]);
  });

  it("on a map a cone catches who stands in it, and everybody beside them", async () => {
    await begun("Hell Hound", { ground: "open" });
    f.put(f.walter, 5, 5);
    f.put(f.sam, 7, 5);
    f.put(f.sarah, 7, 6);
    use("Fire Breath", [f.sam]);
    expect([f.hp(f.sam), f.hp(f.sarah)]).toEqual([50, 50]);
    f.takeBack();
    f.until(f.walter);
    f.put(f.walter, 5, 5);
    f.put(f.sarah, 7, 6);
    f.put(f.sam, 10, 5);
    expect(() => use("Fire Breath", [f.sam])).toThrow("It is a 15-foot Cone, and from where Walter Brask stands none catches Sam Calloway.");
    use("Fire Breath", [f.sarah]);
    expect([f.hp(f.sam), f.hp(f.sarah)]).toEqual([60, 50]);
  });

  describe("a web", () => {
    const web = act("Giant Spider", "Web").web!;
    const stuck = async (more: Parameters<typeof begun>[1] = {}): Promise<void> => {
      await begun("Giant Spider", more);
      f.d20s(5);
      use("Web", f.sam);
      f.d20s(10);
    };
    const inWeb = (): number | undefined => f.held(f.sam).find((g) => g.web)?.web!.hp;

    it("holds them until it is cut away, and says so", async () => {
      expect(words("rules-glossary/rules-definitions/breaking-objects")).toContain("Objects can be harmed by attacks and by some spells, using the rules below.");
      await stuck();
      expect(has(f.sam)).toEqual(["restrained"]);
      const on = f.held(f.sam).find((g) => g.web)!;
      expect(givenWords(on)).toBe("Sam Calloway is Restrained until the web is cut away (Armor Class 10, 5 Hit Points).");
      expect(givenShort(on)).toBe("stuck in a web, 5 HP");
      expect(cutDoes(web, false)).toBe("An attack at the web, in place of one at somebody, from beside them: Armor Class 10, 5 Hit Points, and fire does it twice the damage");
      for (const who of [f.sam, f.sarah, f.walter, f.sam]) f.until(who);
      expect(has(f.sam)).toEqual(["restrained"]);
    });

    it("is struck in place of an attack, with Disadvantage by whoever is in it, and keeps what is left of it", async () => {
      await stuck({ sam: { attacks: [blow("Knife", 4)] }, sarah: { attacks: [blow("Axe", 6)] } });
      expect(() => cut(f.sarah, f.sam)).toThrow("It is not their turn");
      f.until(f.sam);
      f.d20s(18, 2);
      cut(f.sam);
      expect(f.last().text).toBe("Sam Calloway strikes at the web that holds them with Knife: d20 rolled 18 and 2, the lower counts, total 7 against 10. Missed: the web holds.");
      expect(f.left(f.sam)).toMatchObject({ actions: 0, attacks: 0 });
      expect(() => cut(f.sam)).toThrow();
      f.until(f.sarah);
      f.d20s(10);
      f.dies(3);
      cut(f.sarah, f.sam);
      expect(f.last().text).toContain("Sarah strikes at the web around Sam Calloway with Axe: d20 rolled 10, total 15 against 10. Hit: 5 Slashing damage, and the web is cut away. Sam Calloway is free of it.");
      expect(has(f.sam)).toEqual([]);
      expect(() => cut(f.sarah, f.sam)).toThrow("Sam Calloway is in no web that can be cut.");
      f.takeBack();
      expect(inWeb()).toBe(5);
    });

    it("a blow that does less leaves it weaker, for the next one", async () => {
      await stuck({ sarah: { attacks: [{ ...blow("Knife", 4), damage: [{ count: 1, sides: 4, plus: 0, kind: "Slashing" }] }] } });
      f.until(f.sarah);
      cut(f.sarah, f.sam);
      expect(f.last().text).toContain("Hit: 2 Slashing damage. The web holds still, with 3 Hit Points left.");
      expect(inWeb()).toBe(3);
      expect(f.held(f.sam).filter((g) => g.what === "restrained")).toHaveLength(1);
      for (const more of [1, undefined]) {
        f.until(f.walter);
        f.until(f.sarah);
        cut(f.sarah, f.sam);
        expect(inWeb()).toBe(more);
      }
    });

    it("burns twice as fast, and some things do it no harm", async () => {
      const torch = { ...blow("Torch", 4), damage: [{ count: 1, sides: 4, plus: 1, kind: "Fire" as const }] };
      const sting = { ...blow("Needle", 4), damage: [{ count: 1, sides: 4, plus: 9, kind: "Poison" as const }] };
      const knife = { ...blow("Knife", 4), damage: [{ count: 1, sides: 4, plus: 1, kind: "Piercing" as const }] };
      expect([torch, sting, knife].map((a) => cutsFor(web, a.damage))).toEqual([6, 0, 3]);
      expect(cutsBest(web, [sting, knife, torch])!.name).toBe("Torch");
      expect(cutsBest(web, [sting])).toBeUndefined();
      await stuck({ sarah: { attacks: [sting, torch] } });
      f.until(f.sarah);
      expect(() => cut(f.sarah, f.sam, "Needle")).toThrow("Needle does a web no harm.");
      cut(f.sarah, f.sam);
      expect(f.last().dice.use).toMatchObject({ action: "cut", what: "Torch" });
      expect(f.last().text).toContain("Hit: 3 Fire damage, and the web is cut away.");
      // An Ettercap's is proof against Bludgeoning as well.
      expect(act("Ettercap", "Web Strand").web!.immune).toEqual(["Bludgeoning", "Poison", "Psychic"]);
    });

    it("on a map whoever helps has to stand beside them", async () => {
      await stuck({ ground: "open" });
      f.put(f.sam, 5, 5);
      f.put(f.sarah, 9, 5);
      f.until(f.sarah);
      expect(() => cut(f.sarah, f.sam)).toThrow("feet");
      f.put(f.sarah, 6, 5);
      cut(f.sarah, f.sam);
      expect(f.last().dice.use!.action).toBe("cut");
    });

    it("can be cut in words, and the narrator is told who is in one", async () => {
      const people = [{ personId: 1, name: "Sam Calloway" }, { personId: 2, name: "Sarah" }];
      expect(TELL_RULES).toContain('{"do": "cut free", "who": "", "target": "who is in the web"}');
      const read = (deed: Record<string, unknown>) => readTell(JSON.stringify({ says: "The strands part.", does: [deed], uses: "action" }), people);
      expect(read({ do: "cut free", who: "Sarah", target: "Sam Calloway" })).toMatchObject({ uses: "none", does: [{ do: "grab", who: 2, target: 1, does: "cut" }] });
      expect(read({ do: "cut free", who: "Sam Calloway" })!.does).toEqual([{ do: "grab", who: 1, target: 1, does: "cut" }]);
      await stuck();
      f.until(f.sam);
      await tellInFight(f.t.app, f.t.world, f.storyId, { text: "I break free of Walter Brask." }, quiet);
      expect(standinHeard.at(-1)!.all).toMatch(/Sam Calloway \(the player's character\): [^\n]*\nStuck fast in a web, and can go nowhere until it is cut\./);
      expect(f.lines().some((l) => l.dice.use?.action === "cut")).toBe(true);
    });

    it("a friend the app plays comes and cuts them out, and a beast that is in one sees to itself", async () => {
      await stuck({ walter: {} });
      f.until(f.sarah);
      // The spider has all but nothing to fear from fists: getting Sam loose is worth more.
      f.sheet("walter", { ...beast("Giant Spider"), vitals: { ...beast("Giant Spider").vitals!, hpMax: 200, ac: 24, initiative: 0 } });
      f.play();
      expect(f.lines().filter((l) => l.dice.use?.action === "cut").map((l) => l.dice.use!.personId)).toEqual([f.sarah]);
      expect(inWeb()).not.toBe(5);
    });
  });

  describe("an enemy that thinks", () => {
    it("breathes on two of them rather than bite one", async () => {
      await begun("Hell Hound");
      f.play();
      const used = f.lines().find((l) => l.dice.use?.personId === f.walter)!.dice.use!;
      expect(used.name).toBe("Fire Breath");
      expect(used.saves!.map((s) => s.targetId).sort()).toEqual([f.sam, f.sarah].sort());
    });

    it("roars in place of one attack at most, and bites with the rest", async () => {
      await begun("Lion");
      f.play();
      const mine = f.lines().filter((l) => l.dice.attack?.personId === f.walter || l.dice.use?.personId === f.walter);
      expect(mine).toHaveLength(2);
    });

    it("throws its web at somebody it cannot get to in time to bite", async () => {
      await begun("Giant Spider", { ground: "open" });
      f.put(f.walter, 1, 5);
      f.put(f.sam, 11, 5);
      f.put(f.sarah, 11, 7);
      f.play();
      expect(f.lines().filter((l) => l.dice.attack?.personId === f.walter)).toEqual([]);
      expect(f.lines().find((l) => l.dice.use?.personId === f.walter)!.dice.use!.name).toBe("Web");
    });

    it("keeps its own side out of it", async () => {
      await begun("Hell Hound", { ground: "open" });
      f.put(f.walter, 5, 5);
      f.put(f.sam, 6, 5);
      f.put(f.sarah, 12, 12);
      f.play();
      expect(standingIn(f.t.world, f.storyId, f.sam).standing.hp).toBeLessThan(60);
    });
  });
});
