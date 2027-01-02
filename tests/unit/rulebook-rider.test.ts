// What a monster's hit does beyond its damage (docs/rulebook.md R218), each against the words of the stat block it is from.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ranAt, standOf } from "../../src/shared/rulebook-board.ts";
import { riderDone } from "../../src/shared/rulebook-grapple.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import { GROUNDS } from "../../src/shared/rulebook-grounds.ts";
import { drawnTo, type Ground, type Stand } from "../../src/shared/rulebook-map.ts";
import { BOOK_CONDITIONS, type Sheet } from "../../src/shared/rulebook-play.ts";
import { leavesSays, partWords, readRider, riderHolds, riderSplit, type RiderDoes } from "../../src/shared/rulebook-rider.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { boardNow, walkTo } from "../../src/server/rulebook/board.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, linesNow } from "../../src/server/rulebook/stance.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
/** A creature's sheet, as it comes out of the book. */
const beast = (name: string): Sheet => {
  const c = book.ofKind("creature").find((x) => x.name === name)!;
  return sheetFromStatBlock(c as CreatureEntry, book.entry(c.id)!.statBlock!).sheet as Sheet;
};
/** What the book says after the damage of a creature's attack. */
const rider = (creature: string, attack: string): string => beast(creature).attacks!.find((a) => a.name === attack)!.rider;
const plain = (s: string): string => s.replace(/\u2019/g, "'");
const does = (creature: string, attack: string): RiderDoes[] => readRider(rider(creature, attack)).flatMap((p) => (p.does ? [p.does] : []));

const SAM = "Sam Calloway";
const WALTER = "Walter Brask";

describe("what the book says, and what the app reads in it", () => {
  const each: readonly [string, string, string, RiderDoes][] = [
    ["Goblin Warrior", "Scimitar", "Plus 2 (1d4) Slashing damage if the attack roll had Advantage.", { does: "more", if: { is: "advantage" }, dice: { count: 1, sides: 4, plus: 0, kind: "Slashing" } }],
    ["Swarm of Rats", "Bites", "Or 2 (1d4) Piercing damage if the swarm is Bloodied.", { does: "instead", if: { is: "worn" }, dice: { count: 1, sides: 4, plus: 0, kind: "Piercing" } }],
    ["Blood Hawk", "Beak", "Or 6 (1d8 + 2) Piercing damage if the target is Bloodied.", { does: "instead", if: { is: "bloodied" }, dice: { count: 1, sides: 8, plus: 2, kind: "Piercing" } }],
    ["Goat", "Ram", "Or 2 (1d4) Bludgeoning damage if the goat moved 20+ feet straight toward the target immediately before the hit.", { does: "instead", if: { is: "charge", feet: 20 }, dice: { count: 1, sides: 4, plus: 0, kind: "Bludgeoning" } }],
    ["Boar", "Gore", "If the target is a Medium or smaller creature and the boar moved 20+ feet straight toward it immediately before the hit, the target takes an extra 3 (1d6) Piercing damage and has the Prone condition.", { does: "charge", feet: 20, size: "medium", dice: { count: 1, sides: 6, plus: 0, kind: "Piercing" } }],
    ["Warhorse Skeleton", "Hooves", "If the target is a Large or smaller creature and the skeleton moved 20+ feet straight toward it immediately before the hit, the target has the Prone condition.", { does: "charge", feet: 20, size: "large" }],
    ["Triceratops", "Gore", "If the target is Huge or smaller and the triceratops moved 20+ feet straight toward it immediately before the hit, the target takes an extra 9 (2d8) Piercing damage and has the Prone condition.", { does: "charge", feet: 20, size: "huge", dice: { count: 2, sides: 8, plus: 0, kind: "Piercing" } }],
    ["Allosaurus", "Claws", "the target has the Prone condition, and the allosaurus can make one Bite attack against it.", { does: "charge", feet: 30, size: "large", then: "The allosaurus can make one Bite attack against it." }],
    ["Piranha", "Bite", "With Advantage if the target doesn't have all its Hit Points.", { does: "better", if: { is: "hurt" } }],
    ["Bugbear Warrior", "Light Hammer", "With Advantage if the target is Grappled by the bugbear.", { does: "better", if: { is: "held" } }],
    ["Doppelganger", "Slam", "With Advantage during the first round of each combat.", { does: "better", if: { is: "opening" } }],
    ["Giant Centipede", "Bite", "And the target has the Poisoned condition until the start of the centipede's next turn.", { does: "leaves", what: ["poisoned"], until: "start" }],
    ["Giant Vulture", "Gouge", "And the target has the Poisoned condition until the end of its next turn.", { does: "leaves", what: ["poisoned"], until: "their-end" }],
    ["Merrow", "Bite", "And the target has the Poisoned condition until the end of the merrow's next turn.", { does: "leaves", what: ["poisoned"], until: "end" }],
    ["Storm Giant", "Thunderbolt", "And the target has the Blinded and Deafened conditions until the start of the giant's next turn.", { does: "leaves", what: ["blinded", "deafened"], until: "start" }],
    ["Ghoul", "Claw", "If the target is a creature that isn't an Undead or elf, it is subjected to the following effect. Constitution Saving Throw: DC 10. Failure: The target has the Paralyzed condition until the end of its next turn.", { does: "leaves", what: ["paralyzed"], until: "their-end", save: { ability: "con", dc: 10 }, spares: ["Undead", "elf"] }],
    ["Ghast", "Claw", "If the target is a non-Undead creature, it is subjected to the following effect.", { does: "leaves", what: ["paralyzed"], until: "their-end", save: { ability: "con", dc: 10 }, spares: ["Undead"] }],
    ["Worg", "Bite", "And the next attack roll made against the target before the start of the worg's next turn has Advantage.", { does: "opens" }],
    ["Frost Giant", "Great Bow", "And the target's Speed decreases by 10 feet until the end of its next turn.", { does: "slows", feet: 10 }],
    ["Ettin", "Morningstar", "And the target has Disadvantage on the next attack roll it makes before the end of its next turn.", { does: "hinders" }],
    ["Fire Giant", "Hammer Throw", "And the target is pushed up to 15 feet straight away from the giant and has Disadvantage on the next attack roll it makes before the end of its next turn.", { does: "hinders", feet: 15 }],
    ["Balor", "Lightning Blade", "And the target can't take Reactions until the start of the balor's next turn.", { does: "stills" }],
    ["Pirate Captain", "Rapier", "And the pirate has Advantage on the next attack roll it makes before the end of this turn.", { does: "follows" }],
    ["Tough Boss", "Warhammer", "If the target is a Large or smaller creature, the tough pushes the target up to 10 feet straight away from itself.", { does: "push", feet: 10, size: "large" }],
    ["Merrow", "Harpoon", "If the target is a Large or smaller creature, the merrow pulls the target up to 15 feet straight toward itself.", { does: "pull", feet: 15, size: "large" }],
    ["Shambling Mound", "Charged Tendril", "If the target is a Medium or smaller creature, the shambling mound pulls the target 5 feet straight toward itself.", { does: "pull", feet: 5, size: "medium" }],
    ["Balor", "Flame Whip", "the balor pulls the target up to 25 feet straight toward itself, and the target has the Prone condition.", { does: "pull", feet: 25, size: "huge", prone: true }],
    ["Salamander", "Flame Spear", "Hit or Miss: The spear magically returns to the salamander's hand immediately after a ranged attack.", { does: "returns" }],
  ];
  it.each(each)("the %s's %s", (creature, attack, says, reads) => {
    expect(plain(rider(creature, attack))).toContain(says);
    expect(does(creature, attack)).toContainEqual(reads);
  });

  it("two parts of one rider are two, and what neither says stays words in its place", () => {
    expect(does("Swarm of Piranhas", "Bites").map((d) => d.does)).toEqual(["better", "instead"]);
    expect(does("Merfolk Skirmisher", "Ocean Spear").map((d) => d.does)).toEqual(["slows", "returns"]);
    const beard = readRider(rider("Bearded Devil", "Beard"));
    expect(beard.map((p) => [plain(p.words), p.does?.does])).toEqual([
      ["And the target has the Poisoned condition until the start of the devil's next turn.", "leaves"],
      ["Until this poison ends, the target can't regain Hit Points.", "festers"],
    ]);
    expect(readRider("")).toEqual([]);
  });

  it("what the app leaves to whoever plays is this and no more", () => {
    const left: string[] = [];
    for (const c of book.ofKind("creature")) {
      const block = book.entry(c.id)?.statBlock;
      if (!block) continue;
      for (const a of sheetFromStatBlock(c as CreatureEntry, block).sheet.attacks ?? []) if (readRider(riderDone(a.rider)?.left ?? a.rider).some((p) => !p.does)) left.push(`${c.name}: ${a.name}`);
    }
    // A shadow that rises hours later, a body that is gone, a tentacle that can be cut, and a type the GM chooses,
    // which is filled in as the creature is brought (docs/rulebook.md R258).
    expect(left.sort()).toEqual(["Gibbering Mouther: Bite", "Half-Dragon: Claw", "Roper: Tentacle", "Shadow: Draining Swipe"]);
  });

  it("nothing of any attack in the book is lost: its parts together are its words", () => {
    let parts = 0;
    for (const c of book.ofKind("creature")) {
      const block = book.entry(c.id)?.statBlock;
      if (!block) continue;
      for (const a of sheetFromStatBlock(c as CreatureEntry, block).sheet.attacks ?? []) {
        const read = readRider(a.rider);
        parts += read.filter((p) => p.does).length;
        expect(read.map((p) => p.words).join(" "), `${c.name}: ${a.name}`).toBe(a.rider.trim());
      }
    }
    expect(parts).toBe(114);
  });

  it("the form says beforehand what the app sees to, and what is left to whoever plays", () => {
    const all = { fighting: true, map: true };
    expect(plain(riderSplit(rider("Boar", "Gore"), all).app)).toMatch(/^If the target is a Medium or smaller creature and the boar moved/);
    expect(riderSplit(rider("Boar", "Gore"), all).yours).toBe("");
    // Nobody can say how far it ran where there is no map, and nothing lasts until a turn where there are none.
    for (const at of [{ fighting: true, map: false }, { fighting: false, map: false }]) expect(riderSplit(rider("Boar", "Gore"), at)).toEqual({ app: "", yours: rider("Boar", "Gore") });
    expect(riderSplit(rider("Giant Centipede", "Bite"), { fighting: false, map: false }).app).toBe("");
    expect(riderSplit(rider("Goblin Warrior", "Scimitar"), { fighting: false, map: false }).yours).toBe("");
    // A grip, and what goes with it, is the app's in a fight.
    const croc = riderSplit(rider("Crocodile", "Bite"), all);
    expect([plain(croc.app), croc.yours]).toEqual(["If the target is a Medium or smaller creature, it has the Grappled condition (escape DC 12). While Grappled, the target has the Restrained condition.", ""]);
    expect(riderDone(rider("Giant Octopus", "Tentacles"))!.does).toMatchObject({ what: "grappled", restrained: true });
  });

  it("nobody is told that something was so when nobody can say", () => {
    expect(riderHolds({ is: "charge", feet: 20 }, {})).toBeUndefined();
    expect([riderHolds({ is: "charge", feet: 20 }, { ran: 15 }), riderHolds({ is: "charge", feet: 20 }, { ran: 20 })]).toEqual([false, true]);
    expect([riderHolds({ is: "held" }, {}), riderHolds({ is: "worn" }, { worn: true })]).toEqual([undefined, true]);
  });

  it("what is left on somebody is said in plain words, with none of the game's names", () => {
    expect(leavesSays(["poisoned"], "start", WALTER, "the centipede")).toBe("Walter Brask is sick with poison until the centipede's next turn begins.");
    expect(leavesSays(["blinded", "deafened"], "their-end", WALTER, "the giant")).toBe("Walter Brask cannot see or hear until Walter Brask's own next turn ends.");
    expect(partWords({ count: 1, sides: 8, plus: 2, kind: "Piercing" })).toBe("1d8 + 2 Piercing");
  });
});

// ---- in a fight -------------------------------------------------------------------------------------

type AttackRoll = NonNullable<DiceRoll["attack"]>;
type Square = { x: number; y: number };

describe("in a fight", () => {
  let t: TestApp;
  let storyId = 0;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 15;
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
  const vitals = (initiative: number, more: Record<string, unknown> = {}) => ({ hpMax: 100, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
  /** Sam strikes with a creature's attacks, at Walter; Sarah stands on Walter's side. */
  const begun = async (creature: string, more: { ground?: string; sam?: Record<string, unknown>; walter?: Record<string, unknown> } = {}): Promise<void> => {
    setSheet(t.world, sam(), { vitals: vitals(9), attacks: beast(creature).attacks, ...more.sam } as never);
    setSheet(t.world, walter(), { vitals: vitals(5), attacks: [fists], ...more.walter } as never);
    setSheet(t.world, sarah(), { vitals: vitals(1), attacks: [fists] } as never);
    storyId = await startStory(t, [WALTER, "Sarah"]);
    fightDo(t.world, storyId, { do: "start", ...(more.ground ? { ground: more.ground } : {}), fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
  };
  const next = (): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (who: number): void => {
    for (let n = 0; n < 8 && fightNow(t.world, storyId)!.turn !== who; n++) next();
    expect(fightNow(t.world, storyId)!.turn).toBe(who);
  };
  const roll = (attack: string, more: Record<string, unknown> = {}, by = sam(), at = walter()): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, ...more }, quiet);
  const strike = (attack: string, more: Record<string, unknown> = {}, by = sam(), at = walter()): AttackRoll => roll(attack, more, by, at).attack!;
  const hurt = (who: number, amount: number): void => void changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, quiet);
  const on = (who: number, what: Given["what"]): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who && g.what === what);
  const condition = (who: number, name: string): void => {
    const input: ConditionInput = { ...BOOK_CONDITIONS.find((c) => c.name === name)!, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };
  const dealt = (a: AttackRoll): string[] => a.damage.map((d) => `${d.dice.length}d${d.sides} ${d.kind}`);

  it("a goblin's blow with Advantage deals its d4 more, and a plain one or one with both does not", async () => {
    await begun("Goblin Warrior");
    const better = strike("Scimitar", { advantage: true });
    expect(dealt(better)).toEqual(["1d6 Slashing", "1d4 Slashing"]);
    expect(better.because).toContain("The attack roll had Advantage: 1d4 Slashing damage more.");
    expect(better.rider).toBe("");
    for (const more of [{}, { advantage: true, disadvantage: true }]) {
      until(walter());
      until(sam());
      const plainly = strike("Scimitar", more);
      expect([dealt(plainly), plainly.rider]).toEqual([["1d6 Slashing"], ""]);
    }
    // A Critical Hit throws the d4 twice, as every die of the attack.
    bookDice.d20 = () => 20;
    until(walter());
    until(sam());
    expect(dealt(strike("Scimitar", { advantage: true }))).toEqual(["2d6 Slashing", "2d4 Slashing"]);
  });

  it("is the same outside a fight, where the app knows who is hurt and how the roll was made", async () => {
    await begun("Goblin Warrior");
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(dealt(strike("Scimitar", { advantage: true }))).toEqual(["1d6 Slashing", "1d4 Slashing"]);
    // What lasts until a turn has no turns to last by: it stays words.
    setSheet(t.world, sam(), { vitals: vitals(9), attacks: beast("Giant Centipede").attacks } as never);
    const bite = roll("Bite");
    expect(bite.gives).toBeUndefined();
    expect(plain(bite.attack!.rider)).toBe("And the target has the Poisoned condition until the start of the centipede's next turn.");
  });

  it("a swarm that is Bloodied deals less, and a Blood Hawk more to somebody who is", async () => {
    await begun("Swarm of Rats");
    expect(dealt(strike("Bites"))).toEqual(["2d4 Piercing"]);
    hurt(sam(), 50);
    until(walter());
    until(sam());
    const thin = strike("Bites");
    expect(dealt(thin)).toEqual(["1d4 Piercing"]);
    expect(thin.because).toContain("Sam Calloway is Bloodied: 1d4 Piercing damage in place of 2d4 Piercing.");

    await begun("Blood Hawk");
    hurt(walter(), 49);
    const first = strike("Beak");
    expect(dealt(first)).toEqual(["1d4 Piercing"]);
    until(walter());
    until(sam());
    expect(dealt(strike("Beak"))).toEqual(["1d8 Piercing"]);
  });

  it("a fish has Advantage against somebody who is hurt, a bugbear against whom it holds, a doppelganger in the first round", async () => {
    await begun("Piranha");
    expect(strike("Bite").mode).toBe("normal");
    until(walter());
    until(sam());
    const second = strike("Bite");
    expect(second.mode).toBe("advantage");
    expect(second.because).toContain("Walter Brask is hurt already: Advantage.");

    await begun("Ankheg");
    expect(strike("Bite").mode).toBe("normal");
    expect(on(walter(), "grappled")).toHaveLength(1);
    until(walter());
    until(sam());
    const held = strike("Bite");
    expect(held.mode).toBe("advantage");
    expect(held.because).toContain("Sam Calloway has hold of Walter Brask: Advantage.");

    await begun("Doppelganger");
    expect(strike("Slam").because).toContain("It is the first round of the fight: Advantage.");
    until(walter());
    until(sam());
    expect(strike("Slam").mode).toBe("normal");
  });

  it("a centipede's poison lasts until its own next turn begins, and a vulture's until theirs ends", async () => {
    await begun("Giant Centipede");
    const bite = roll("Bite");
    expect(bite.attack!.lays).toBe("Walter Brask is sick with poison until Sam Calloway's next turn begins.");
    expect(bite.attack!.rider).toBe("");
    expect(on(walter(), "poisoned")).toMatchObject([{ by: sam(), source: "Bite", until: "start" }]);
    until(walter());
    // conditions, poisoned: "You have Disadvantage on attack rolls and ability checks."
    expect(strike("Fists", {}, walter(), sam()).mode).toBe("disadvantage");
    until(sarah());
    expect(on(walter(), "poisoned")).toHaveLength(1);
    until(sam());
    expect(on(walter(), "poisoned")).toEqual([]);

    await begun("Giant Vulture");
    strike("Gouge");
    until(walter());
    expect(on(walter(), "poisoned")).toHaveLength(1);
    until(sarah());
    expect(on(walter(), "poisoned")).toEqual([]);
  });

  it("somebody it cannot take hold of is left alone, and the line says why", async () => {
    await begun("Giant Centipede", { walter: { vitals: vitals(5, { proof: ["poisoned"] }) } });
    const bite = roll("Bite");
    expect(bite.gives).toBeUndefined();
    expect(bite.attack!.lays).toMatch(/Walter Brask cannot be Poisoned/);
  });

  it("a ghoul's claw asks for a saving throw, and lets an elf and an Undead be", async () => {
    await begun("Ghoul");
    bookDice.d20 = () => 15;
    const held = roll("Claw");
    expect(held.attack!.lays).toBe("Saving throw for Walter Brask, Constitution: d20 rolled 15, total 15 against 10. Succeeded. Walter Brask shakes it off.");
    expect(held.gives).toBeUndefined();
    until(walter());
    until(sam());
    const dice = [15, 3];
    bookDice.d20 = () => dice.shift() ?? 15;
    const fails = roll("Claw");
    expect(fails.attack!.lays).toBe("Saving throw for Walter Brask, Constitution: d20 rolled 3, total 3 against 10. Failed. Walter Brask cannot move, speak or act until Walter Brask's own next turn ends.");
    expect(on(walter(), "paralyzed")).toMatchObject([{ until: "their-end" }]);

    for (const [more, why] of [
      [{ kind: "Undead" }, "Walter Brask is Undead, and nothing more comes of it."],
      [{ character: { cls: "class:fighter", level: 1, species: "species:elf", background: null, choices: { method: "own", scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } } }, "Walter Brask is an elf, and nothing more comes of it."],
    ] as const) {
      await begun("Ghoul", { walter: more });
      bookDice.d20 = () => 15;
      const spared = roll("Claw");
      expect([spared.attack!.lays, spared.gives]).toEqual([why, undefined]);
    }
    // A ghast's leaves no elf out.
    await begun("Ghast", { walter: { character: { cls: "class:fighter", level: 1, species: "species:elf", background: null, choices: { method: "own", scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } } } } });
    expect(strike("Claw").lays).toMatch(/^Saving throw for Walter Brask, Constitution/);
  });

  it("a worg's bite opens the next attack on them for anybody, once", async () => {
    await begun("Worg", { walter: {} });
    expect(roll("Bite").attack!.lays).toBe("The next attack against Walter Brask has Advantage, until Sam Calloway's next turn begins.");
    until(sarah());
    const first = strike("Fists", {}, sarah());
    expect(first.mode).toBe("advantage");
    expect(on(walter(), "marked")).toEqual([]);
  });

  it("a merfolk's spear slows, an ettin's blow spoils their next attack, a balor's stills them", async () => {
    await begun("Merfolk Skirmisher");
    expect(roll("Ocean Spear").attack).toMatchObject({ lays: "Walter Brask has 10 feet less Speed until their next turn ends.", rider: "" });
    expect(on(walter(), "speed")).toMatchObject([{ amount: -10, until: "their-end" }]);

    await begun("Ettin");
    strike("Morningstar");
    until(walter());
    expect(strike("Fists", {}, walter(), sam()).mode).toBe("disadvantage");
    expect(on(walter(), "hindered")).toEqual([]);

    await begun("Balor");
    strike("Lightning Blade");
    expect(on(walter(), "no-reaction")).toMatchObject([{ until: "start" }]);
  });

  it("nothing more is done to somebody the blow brought down", async () => {
    await begun("Giant Centipede", { walter: { vitals: vitals(5, { hpMax: 1 }) } });
    const bite = roll("Bite");
    expect([bite.gives, bite.attack!.lays]).toEqual([undefined, undefined]);
  });

  it("a miss does none of it", async () => {
    await begun("Worg");
    bookDice.d20 = () => 2;
    const made = roll("Bite");
    expect(made.attack).toMatchObject({ hit: false, rider: "" });
    expect([made.gives, made.attack!.lays]).toEqual([undefined, undefined]);
  });

  describe("on a map", () => {
    const put = (places: readonly [number, Square][]): void => {
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands: places.map(([id, at]) => ({ personId: id, size: "medium" as const, ...at })) } };
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
    };
    const at = (who: number): Square => {
      const s = standOf(boardNow(t.world, storyId)!, who)!;
      return { x: s.x, y: s.y };
    };
    const walk = (to: Square): void => walkTo(t.world, storyId, { personId: sam(), to }, quiet);
    const ran = (): number | undefined => ranAt(linesNow(t.world, storyId), sam(), walter());
    const open = async (creature: string, more: Parameters<typeof begun>[1] = {}): Promise<void> => {
      await begun(creature, { ground: "open", ...more });
      put([[sam(), { x: 9, y: 10 }], [walter(), { x: 9, y: 4 }], [sarah(), { x: 2, y: 2 }]]);
    };

    it("a boar that ran 20 feet straight at them deals more and throws them down", async () => {
      await open("Boar");
      expect(ran()).toBe(0);
      walk({ x: 9, y: 5 });
      expect(ran()).toBe(25);
      const gore = roll("Gore");
      expect(dealt(gore.attack!)).toEqual(["1d6 Piercing", "1d6 Piercing"]);
      expect(gore.attack!.because).toContain("Sam Calloway came 20 feet or more straight at Walter Brask: 1d6 Piercing damage more.");
      expect(gore.attack!.lays).toBe("Walter Brask is knocked to the ground.");
      expect(gore.attack!.rider).toBe("");
      expect(on(walter(), "prone")).toHaveLength(1);
    });

    it("15 feet are too few, a way round is no straight one, and a blow between ends the run", async () => {
      await open("Boar");
      put([[sam(), { x: 9, y: 8 }]]);
      walk({ x: 9, y: 5 });
      expect(ran()).toBe(15);
      expect(dealt(strike("Gore"))).toEqual(["1d6 Piercing"]);
      // The run is over with the blow: another in the same turn has nothing of it.
      expect(ran()).toBe(0);

      await open("Boar", { sam: { vitals: vitals(9, { speed: 40 }) } });
      // Two steps to the side first, and then straight at them: only what came straight counts.
      walk({ x: 11, y: 10 });
      expect(ran()).toBe(0);
      walk({ x: 10, y: 7 });
      expect(ran()).toBe(15);
      // Walked on, it goes on.
      walk({ x: 9, y: 5 });
      expect(ran()).toBe(25);
    });

    it("who is too large for it keeps their feet and takes no more", async () => {
      await open("Boar", { walter: { size: "large" } });
      walk({ x: 9, y: 5 });
      const gore = roll("Gore");
      expect([dealt(gore.attack!), gore.attack!.lays, gore.attack!.rider]).toEqual([["1d6 Piercing"], undefined, ""]);
    });

    it("without a map nobody can say how far it ran, and its words are left to the player", async () => {
      await begun("Boar");
      const gore = strike("Gore");
      expect(dealt(gore)).toEqual(["1d6 Piercing"]);
      expect(plain(gore.rider)).toContain("If the target is a Medium or smaller creature and the boar moved 20+ feet straight toward it");
    });

    it("a tough drives them back on the map, and a merrow's harpoon draws them in", async () => {
      await open("Tough Boss");
      put([[sam(), { x: 9, y: 5 }]]);
      expect(strike("Warhammer").lays).toContain("Walter Brask is driven 10 feet back.");
      expect(at(walter())).toEqual({ x: 9, y: 2 });

      await open("Merrow");
      put([[sam(), { x: 9, y: 8 }]]);
      const thrown = strike("Harpoon", { how: "ranged" });
      expect(thrown.lays).toBe("Walter Brask is pulled up to 15 feet toward Sam Calloway.");
      expect(at(walter())).toEqual({ x: 9, y: 7 });
    });

    it("a boar the app plays runs at them and throws them down by itself", async () => {
      await open("Goat", { walter: { attacks: beast("Boar").attacks, vitals: vitals(5, { speed: 40 }) } });
      until(walter());
      fightDo(t.world, storyId, { do: "play" }, quiet);
      const gore = linesNow(t.world, storyId).findLast((l) => l?.attack?.personId === walter())!.attack!;
      expect(gore.hit).toBe(true);
      expect(dealt(gore)).toEqual(["1d6 Piercing", "1d6 Piercing"]);
      expect(on(sam(), "prone")).toHaveLength(1);
    });
  });

  it("somebody drawn stops beside whoever draws them, or at what is in the way", () => {
    const ground: Ground = GROUNDS.find((g) => g.id === "open")!;
    const by: Stand = { personId: 1, x: 2, y: 2, size: "medium" };
    const me: Stand = { personId: 2, x: 8, y: 2, size: "medium" };
    expect(drawnTo(ground, me, by, [by], 15)).toEqual({ x: 5, y: 2 });
    expect(drawnTo(ground, me, by, [by], 60)).toEqual({ x: 3, y: 2 });
    expect(drawnTo(ground, me, by, [by, { personId: 3, x: 6, y: 2, size: "medium" }], 15)).toEqual({ x: 7, y: 2 });
  });
});
