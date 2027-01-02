// Tying somebody up with a rope, a chain or manacles, and the ways out of them (docs/rulebook.md R270). Each against the
// rule book's own sentence.

import { beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { BONDS, CHAIN, MANACLES, ROPE, SLIP_ID, UNTIE_ID, bondOf } from "../../src/shared/rulebook-bonds.ts";
import { breakTakes, breakable, caughtIn, caughtWord, freeable } from "../../src/shared/rulebook-breakfree.ts";
import { carriedNamed } from "../../src/shared/rulebook-carried.ts";
import type { ActionView } from "../../src/shared/rulebook-classes.ts";
import { givenWords, type Given } from "../../src/shared/rulebook-lasting.ts";
import { freeChance } from "../../src/server/rulebook/breakfree.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, hurtLines } from "../../src/server/rulebook/full.ts";
import { goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight } from "../helpers/spellfight.ts";

const book = srd();
const gear = (id: string): string =>
  book
    .section(`equipment/adventuring-gear/${id}`)!
    .section.blocks.map((b: RuleBlock) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");
const quiet = { writing: false };

describe("what the book says", () => {
  it("the rope", () => {
    const b = bondOf(ROPE)!;
    expect(gear("rope-1-gp")).toContain(`you can tie a knot with Rope if you succeed on a DC ${b.tie.dc} Dexterity (Sleight of Hand) check.`);
    expect(gear("rope-1-gp")).toContain(`The Rope can be burst with a successful DC ${b.ways[1]!.dc} Strength (Athletics) check.`);
    expect(gear("rope-1-gp")).toContain("You can bind an unwilling creature with the Rope only if the creature has the Grappled, Incapacitated, or Restrained condition.");
    expect(gear("rope-1-gp")).toContain("If the creature's legs are bound, the creature has the Restrained condition until it escapes.");
    expect(gear("rope-1-gp")).toContain(`Escaping the Rope requires the creature to make a successful DC ${b.ways[0]!.dc} Dexterity (Acrobatics) check as an action.`);
  });
  it("the chain", () => {
    const b = bondOf(CHAIN)!;
    expect(gear("chain-5-gp")).toContain(`wrap a Chain around an unwilling creature within 5 feet of yourself that has the Grappled, Incapacitated, or Restrained condition if you succeed on a DC ${b.tie.dc} Strength (Athletics) check.`);
    expect(gear("chain-5-gp")).toContain(`a successful DC ${b.ways[0]!.dc} Dexterity (Acrobatics) check as an action.`);
    expect(gear("chain-5-gp")).toContain(`Bursting the Chain requires a successful DC ${b.ways[1]!.dc} Strength (Athletics) check as an action.`);
  });
  it("the manacles", () => {
    const b = bondOf(MANACLES)!;
    expect(gear("manacles-2-gp")).toContain(`bind an unwilling Small or Medium creature within 5 feet of yourself that has the Grappled, Incapacitated, or Restrained condition if you succeed on a DC ${b.tie.dc} Dexterity (Sleight of Hand) check.`);
    expect(gear("manacles-2-gp")).toContain("While bound, a creature has Disadvantage on attack rolls, and the creature is Restrained if the Manacles are attached to a chain or hook that is fixed in place.");
    expect(gear("manacles-2-gp")).toContain(`Escaping the Manacles requires a successful DC ${b.ways[0]!.dc} Dexterity (Sleight of Hand) check as an action.`);
    expect(gear("manacles-2-gp")).toContain(`Bursting them requires a successful DC ${b.ways[1]!.dc} Strength (Athletics) check as an action.`);
    expect(gear("manacles-2-gp")).toContain(`a creature can use Thieves' Tools to pick the Manacles' lock with a successful DC ${b.lock!.dc} Dexterity (Sleight of Hand) check.`);
  });
  it("is known by the words in somebody's pack", () => {
    for (const b of BONDS) for (const n of [b.name, ...b.also]) expect(carriedNamed(n)).toBe(`carried-${b.name.toLowerCase()}`);
    expect(carriedNamed("Rope Trick")).toBeUndefined();
  });
});

describe("in a fight", () => {
  let f: Awaited<ReturnType<typeof spellFight>>;
  const use = (who: number, action: string, more: Record<string, unknown> = {}) => useFeature(f.t.world, f.storyId, { personId: who, action, ...more }, quiet);
  const button = (who: number, id: string): ActionView | undefined => usesView(f.t.world, f.storyId).find((u) => u.personId === who)?.actions.find((a) => a.id === id);
  const on = (who: number): Given[] => lastingNow(f.t.world, f.storyId).filter((g) => g.personId === who);
  const has = (who: number): string[] => goodsOf(f.t.world, who).things.map((x) => `${x.name} ${x.count}`);
  const hold = (by: number, at: number): void => void grab(f.t.world, f.storyId, { personId: by, targetId: at, does: "grapple" }, quiet);
  const out = (who: number, held = who) => grab(f.t.world, f.storyId, { personId: who, targetId: held, does: "break" }, quiet);
  const last = (): string => f.last().text;
  const card = (who: number): void => void giveCondition(f.t.world, { ...BOOK_CONDITIONS.find((c) => c.name === "Restrained")!, cause: "", target: "", how: "", strength: 1, seen: "open" }, { personId: who, origin: "player", since: "" });
  const end = (): void => void fightDo(f.t.world, f.storyId, { do: "end" }, quiet);

  beforeEach(async () => {
    f = await spellFight(["Freedom of Movement"]);
    await f.begin("open");
    for (const id of [f.sam, f.sarah, f.walter]) setGoods(f.t.world, id, "");
    f.put(f.sam, 4, 4);
    f.put(f.sarah, 5, 5);
    f.put(f.walter, 5, 4);
  });

  it("a rope needs somebody who is held, and the knot a roll", () => {
    setGoods(f.t.world, f.sam, "2 rope");
    expect(button(f.sam, "carried-rope")!.why).toBe("Nobody within 5 feet is Grappled, Incapacitated or Restrained.");
    expect(() => use(f.sam, "carried-rope", { target: f.walter })).toThrow("Nobody within 5 feet is Grappled, Incapacitated or Restrained.");
    f.d20s(1);
    hold(f.sam, f.walter);
    f.next();
    f.until(f.sam);
    f.d20s(3);
    use(f.sam, "carried-rope", { target: f.walter });
    expect(last()).toContain("Sam Calloway ties Walter Brask up with a rope.");
    expect(last()).toContain("cannot get a knot to hold");
    // Nothing is used up by a knot that did not hold, and it took their action.
    expect(has(f.sam)).toEqual(["rope 2"]);
    expect(f.left(f.sam).actions).toBe(0);
    expect(on(f.walter).some((g) => g.source === ROPE)).toBe(false);
    f.next();
    f.until(f.sam);
    f.d20s(15);
    use(f.sam, "carried-rope", { target: f.walter });
    expect(last()).toContain("pulls the knots tight");
    expect(has(f.sam)).toEqual(["rope 1"]);
    expect(f.whats(f.walter)).toContain("restrained");
    // And nobody is tied twice with the same thing.
    expect(button(f.sam, "carried-rope")!.why).toContain("not bound already");
  });

  const bind = (id: string, pack: string, more: Record<string, unknown> = {}): void => {
    setGoods(f.t.world, f.sam, pack);
    f.d20s(1);
    hold(f.sam, f.walter);
    f.next();
    f.until(f.sam);
    f.d20s(20);
    use(f.sam, id, { target: f.walter, ...more });
  };

  it("whoever is in it takes the likelier way out, with their action", () => {
    f.sheet("walter", { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } });
    bind("carried-rope", "rope");
    f.until(f.walter);
    f.d20s(14);
    out(f.walter);
    expect(last()).toContain("Walter Brask twists to slip out of the rope.");
    expect(last()).toContain("The rope holds.");
    f.next();
    f.until(f.walter);
    f.d20s(15);
    out(f.walter);
    expect(last()).toContain("Walter Brask is free.");
    expect(f.whats(f.walter)).not.toContain("restrained");
  });

  it("somebody strong bursts it instead", () => {
    f.sheet("walter", { scores: { str: 24, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } });
    bind("carried-rope", "rope");
    f.until(f.walter);
    f.d20s(13);
    out(f.walter);
    expect(last()).toContain("Walter Brask strains to burst the rope.");
    expect(last()).toContain("Walter Brask is free.");
  });

  it("it outlives the fight, and is undone outside one, where the rope comes back to hand", () => {
    bind("carried-chain", "chain");
    end();
    expect(f.whats(f.walter)).toContain("restrained");
    expect(f.whats(f.walter)).not.toContain("grappled");
    expect(button(f.sarah, UNTIE_ID)!.says).toContain("Walter Brask is in the chain");
    use(f.sarah, UNTIE_ID, { target: f.walter });
    expect(last()).toContain("Sarah takes the chain off Walter Brask. Walter Brask is free.");
    expect(f.whats(f.walter)).not.toContain("restrained");
    expect(has(f.sarah)).toEqual(["Chain 1"]);
    expect(button(f.sarah, UNTIE_ID)).toBeUndefined();
  });

  it("they get out of it by themselves outside a fight too, and a new fight finds them in it", () => {
    bind("carried-chain", "chain");
    end();
    f.d20s(2);
    use(f.walter, SLIP_ID);
    expect(last()).toContain("The chain holds.");
    fightDo(f.t.world, f.storyId, { do: "start", ground: "open", fighters: [f.sam, f.walter].map((id) => ({ personId: id, side: id === f.walter ? "against" : "with", surprised: false })) }, quiet);
    expect(f.whats(f.walter)).toContain("restrained");
    expect(breakable(lastingNow(f.t.world, f.storyId), f.walter).map((g) => g.source)).toEqual([CHAIN]);
  });

  it("manacles spoil their blows, and hold them in place only when fixed to something", () => {
    f.sheet("walter", { attacks: [blow("Club", 6)] });
    bind("carried-manacles", "manacles", { choice: "wrists" });
    expect(f.whats(f.walter)).toContain("maimed");
    expect(f.whats(f.walter)).not.toContain("restrained");
    f.until(f.walter);
    f.d20s(19, 2);
    f.hit(f.walter, f.sam, "Club");
    expect(f.last().dice.attack!.because).toContain("Manacles: Disadvantage.");
  });

  it("fixed, they do both, and one way out ends both", () => {
    bind("carried-manacles", "manacles", { choice: "fixed" });
    expect(f.whats(f.walter)).toEqual(expect.arrayContaining(["maimed", "restrained"]));
    f.until(f.walter);
    f.d20s(20);
    out(f.walter);
    expect(f.whats(f.walter)).not.toContain("maimed");
    expect(f.whats(f.walter)).not.toContain("restrained");
  });

  it("manacles fit nobody Large", () => {
    f.sheet("walter", { size: "large" });
    setGoods(f.t.world, f.sam, "manacles");
    card(f.walter);
    expect(button(f.sam, "carried-manacles")!.why).toContain("whom they fit");
  });

  it("their lock takes the key or Thieves' Tools", () => {
    bind("carried-manacles", "manacles");
    end();
    expect(() => use(f.sarah, UNTIE_ID, { target: f.walter })).toThrow("The manacles are locked: whoever put them on has the key, and Sarah has no Thieves' Tools.");
    setGoods(f.t.world, f.sarah, "thieves' tools");
    f.d20s(20);
    use(f.sarah, UNTIE_ID, { target: f.walter });
    expect(last()).toContain("Sarah works at the lock of Walter Brask's manacles.");
    expect(last()).toContain("Walter Brask is free.");
    expect(has(f.sarah)).toContain("Manacles 1");
  });

  it("whoever put them on has the key", () => {
    bind("carried-manacles", "manacles");
    end();
    use(f.sam, UNTIE_ID, { target: f.walter });
    expect(last()).toContain("Sam Calloway unlocks Walter Brask's manacles.");
  });

  it("a friend beside them unties them in a fight with no roll, and an enemy does not", () => {
    setGoods(f.t.world, f.walter, "rope");
    changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "damage", amount: 1, kind: "Fire" }, quiet);
    card(f.sarah);
    f.until(f.walter);
    f.d20s(20);
    use(f.walter, "carried-rope", { target: f.sarah });
    f.next();
    f.until(f.sam);
    const held = freeable(lastingNow(f.t.world, f.storyId), [f.sarah])[0]!;
    expect(freeChance(f.t.world, f.storyId, { id: f.sam, name: "Sam Calloway" }, held)).toBe(1);
    expect(breakTakes(held, false)).toBe("no roll");
    out(f.sam, f.sarah);
    expect(last()).toContain("Sam Calloway unties Sarah. Sarah is free.");
    expect(f.left(f.sam).actions).toBe(0);
  });

  it("Freedom of Movement is out of it for 5 feet of movement", () => {
    setGoods(f.t.world, f.walter, "manacles");
    card(f.sam);
    f.until(f.walter);
    f.d20s(20);
    use(f.walter, "carried-manacles", { target: f.sam });
    f.next();
    f.until(f.sam);
    f.cast("Freedom of Movement", [f.sam]);
    out(f.sam);
    expect(last()).toContain("Sam Calloway slips out of the manacles: Freedom of Movement, for 5 feet of movement.");
    expect(f.left(f.sam).feet).toBe(5);
  });

  it("somebody knocked out after a fight can be tied up, and the story is told how they are", () => {
    end();
    setGoods(f.t.world, f.sam, "rope");
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 500, kind: "Bludgeoning", knockOut: true }, quiet);
    f.d20s(10);
    use(f.sam, "carried-rope", { target: f.walter });
    expect(on(f.walter).map((g) => g.what)).toContain("restrained");
    expect(hurtLines(f.t.world, f.storyId)).toContain("- Walter Brask: tied up with a rope, and can go nowhere, until a dice line says they are out of it.");
    f.takeBack();
    expect(on(f.walter).some((g) => g.source === ROPE)).toBe(false);
    expect(hurtLines(f.t.world, f.storyId)).not.toContain("tied up");
  });

  it("the app's own people see to it: a friend unties them, and an enemy works at getting out", () => {
    setGoods(f.t.world, f.walter, "rope");
    card(f.sam);
    f.until(f.walter);
    f.d20s(20);
    use(f.walter, "carried-rope", { target: f.sam });
    f.until(f.sarah);
    f.play();
    expect(f.lines().some((l) => l.text.includes("Sarah unties Sam Calloway."))).toBe(true);
    expect(on(f.sam).some((g) => g.source === ROPE)).toBe(false);
  });
  it("and an enemy in a chain strains at it", () => {
    f.sheet("walter", { attacks: [blow("Spear", 6)] });
    bind("carried-chain", "chain");
    f.next();
    f.until(f.walter);
    f.d20s(2);
    f.play();
    expect(f.lines().slice(-4).some((l) => /twists to slip out of the chain|strains to burst the chain|Attack roll for Walter/.test(l.text))).toBe(true);
  });

  it("can be told in words", async () => {
    expect(TELL_RULES).toContain("A Rope, a Chain or Manacles go on");
    setGoods(f.t.world, f.sam, "rope");
    f.d20s(1);
    hold(f.sam, f.walter);
    f.next();
    f.until(f.sam);
    const people = [{ personId: 1, name: "Sam Calloway" }, { personId: 2, name: "Sarah" }];
    expect(readTell(JSON.stringify({ says: "The knots give.", does: [{ do: "break free", who: "Sarah", target: "the rope" }], uses: "action" }), people)).toMatchObject({ does: [{ do: "grab", who: 2, target: 2, does: "escape" }] });
    bindNow();
    f.next();
    f.until(f.walter);
    expect(caughtWord(caughtIn(lastingNow(f.t.world, f.storyId), f.walter)!.source)).toBe("the rope");
  });
  const bindNow = (): void => {
    f.d20s(20);
    use(f.sam, "carried-rope", { target: f.walter });
  };

  it("says what holds them in words", () => {
    bind("carried-rope", "rope");
    const g = on(f.walter).find((x) => x.source === ROPE)!;
    expect(givenWords(g)).toBe("Walter Brask is tied up and Restrained, until they get out with an action and a Dexterity (Acrobatics) check against 15 to slip out, or a Strength (Athletics) check against 20 to burst it, or somebody undoes it (no roll).");
  });
});
