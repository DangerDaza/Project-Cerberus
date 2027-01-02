// Curses that go on for days (docs/rulebook.md R260): a werewolf's bite, a mummy's rot and their like. Each is held
// against the rule book's own sentence, then played by people with names.

import { afterEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { readRider } from "../../src/shared/rulebook-rider.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { changeHitPoints, hurtLines, standingIn } from "../../src/server/rulebook/full.ts";
import { settleDays } from "../../src/server/rulebook/curses.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { useAct } from "../../src/server/rulebook/acts.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { inForm } from "../../src/shared/rulebook-forms.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { sheetIn } from "../../src/server/rulebook/shape.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { addHours } from "../../src/shared/time.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const block = (name: string) => book.entry(entry(name).id)!.statBlock!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), block(name)).sheet;
const says = (name: string, line: string): string => plain(block(name).sections.flatMap((s) => s.entries).find((e) => e.name.startsWith(line))!.text);
const quiet = { writing: false };
const BITE = "Bite (Wolf or Hybrid Form Only)";

let f: SpellFight | undefined;
afterEach(() => f?.done());

/** A fight in which Walter is a creature of the book, with his turn. */
async function against(name: string, sheets: Partial<Record<"sam" | "sarah", Record<string, unknown>>> = {}, spells: string[] = []): Promise<SpellFight> {
  const x = spellFight(spells);
  f = x;
  x.sheet("walter", { ...beast(name), vitals: { ...beast(name).vitals!, hpMax: 200, initiative: 0 } });
  for (const who of ["sam", "sarah"] as const) x.sheet(who, { vitals: vitals(60), attacks: [blow("Spear", 6, "Piercing")], ...sheets[who] });
  await x.begin("open");
  x.put(x.walter, 5, 5);
  x.put(x.sam, 6, 5);
  x.put(x.sarah, 5, 6);
  x.until(x.walter);
  // No werewolf bites as a person (docs/rulebook.md R274).
  if (name.startsWith("Were")) useFeature(x.t.world, x.storyId, { personId: x.walter, action: `${ACT_ID}Shape-Shift`, choice: name.slice(4) }, quiet);
  return x;
}
const given = (x: SpellFight, who: number, what = "accursed") => x.held(who).filter((g) => g.what === what);
const hurt = (x: SpellFight, personId: number, amount: number, more: Record<string, unknown> = {}) => changeHitPoints(x.t.world, x.storyId, { personId, action: "damage", amount, kind: "Fire", ...more }, quiet);
const heal = (x: SpellFight, personId: number, amount: number) => changeHitPoints(x.t.world, x.storyId, { personId, action: "heal", amount }, quiet);
const rest = (x: SpellFight, kind: "short" | "long", ids: number[], dice = 0) => takeRest(x.t.world, x.storyId, { kind, people: ids.map((personId) => ({ personId, dice })) }, quiet);
const over = (x: SpellFight) => fightDo(x.t.world, x.storyId, { do: "end" }, quiet);
/** So many hours later on the story's clock. */
function later(x: SpellFight, hours: number): void {
  const scene = x.t.world.currentScene(x.storyId)!;
  x.t.world.updateScene(scene.id, { place: scene.place, storyTime: addHours(scene.storyTime, hours), weather: scene.weather });
}
const maxOf = (x: SpellFight, id: number): number => vitalsNow(x.t.world, x.storyId, id).hpMax;

describe("the book's own words", () => {
  const ridden = (name: string, line: string) => readRider(sheetFromStatBlock(entry(name), block(name)).sheet.attacks!.find((a) => a.name.startsWith(line))!.rider).flatMap((p) => (p.does?.does === "curses" ? [p.does] : []));

  it("are read for every lycanthrope", () => {
    expect(says("Werewolf", "Bite")).toContain(
      "If the target is a Humanoid, it is subjected to the following effect. Constitution Saving Throw: DC 12. Failure: The target is cursed. If the cursed target drops to 0 Hit Points, it instead becomes a Werewolf under the GM's control and has 10 Hit Points. Success: The target is immune to this werewolf's curse for 24 hours.",
    );
    for (const [name, line, dc] of [["Wererat", "Bite", 11], ["Werewolf", "Bite", 12], ["Wereboar", "Gore", 12], ["Weretiger", "Bite", 13], ["Werebear", "Bite", 14]] as const)
      expect(ridden(name, line)).toEqual([{ does: "curses", curse: { into: { name, hp: 10 } }, humanoid: true, save: { ability: "con", dc }, day: true }]);
  });

  it("are read for the mummies, the rakshasa and the incubus", () => {
    expect(says("Mummy", "Rotting Fist")).toContain("While cursed, the target can't regain Hit Points, its Hit Point maximum doesn't return to normal when finishing a Long Rest, and its Hit Point maximum decreases by 10 (3d6) every 24 hours that elapse.");
    expect(ridden("Mummy", "Rotting Fist")).toEqual([{ does: "curses", curse: { shuts: true, keeps: true, each: { when: "day", dice: { count: 3, sides: 6 } } } }]);
    expect(says("Mummy Lord", "Rotting Fist")).toContain("While cursed, the target can't regain Hit Points, it gains no benefit from finishing a Long Rest, and its Hit Point maximum decreases by 10 (3d6) every 24 hours that elapse.");
    expect(ridden("Mummy Lord", "Rotting Fist")).toEqual([{ does: "curses", curse: { shuts: true, idle: ["long"], each: { when: "day", dice: { count: 3, sides: 6 } } } }]);
    expect(says("Rakshasa", "Cursed Touch")).toContain("If the target is a creature, it is cursed. While cursed, the target gains no benefit from finishing a Short or Long Rest.");
    expect(ridden("Rakshasa", "Cursed Touch")).toEqual([{ does: "curses", curse: { idle: ["short", "long"] } }]);
    expect(says("Incubus", "Restless Touch")).toContain("and the target is cursed for 24 hours or until the incubus dies. Until the curse ends, the target gains no benefit from finishing Short Rests.");
    expect(ridden("Incubus", "Restless Touch")).toEqual([{ does: "curses", curse: { idle: ["short"] }, minutes: 1440, mortal: true }]);
  });
});

describe("a werewolf's bite", () => {
  it("curses a Humanoid who fails the saving throw, and whoever it would bring down is a Werewolf instead", async () => {
    const x = await against("Werewolf");
    x.hit(x.walter, x.sarah, BITE);
    expect(given(x, x.sarah)).toMatchObject([{ what: "accursed", by: x.walter, source: "Bite", lasts: true, curse: { into: { name: "Werewolf", hp: 10 } } }]);
    expect(x.last().text).toContain("The curse of it is in Sarah now: if they fall, they get up again as a Werewolf, and no longer themselves.");
    changeHitPoints(x.t.world, x.storyId, { personId: x.sarah, action: "damage", amount: 500, kind: "Fire" }, quiet);
    expect(x.hp(x.sarah)).toBe(10);
    expect(x.last().text).toContain("The curse takes them: Sarah is a Werewolf now, no longer themselves");
    expect(given(x, x.sarah)).toMatchObject([{ turned: true }]);
    // The stat block is the Werewolf's, on the other side, and what comes after counts against it.
    expect(sheetIn(x.t.world, x.storyId, x.sarah)).toEqual(inForm(beast("Werewolf"), [], x.sarah));
    expect(vitalsNow(x.t.world, x.storyId, x.sarah)).toMatchObject({ hpMax: 71, ac: 15, speed: 30 });
    expect(fightNow(x.t.world, x.storyId)!.fighters.find((p) => p.personId === x.sarah)).toMatchObject({ side: "against", own: false });
    changeHitPoints(x.t.world, x.storyId, { personId: x.sarah, action: "heal", amount: 30 }, quiet);
    expect(x.hp(x.sarah)).toBe(40);
    changeHitPoints(x.t.world, x.storyId, { personId: x.sarah, action: "damage", amount: 40, kind: "Fire" }, quiet);
    expect(x.hp(x.sarah)).toBe(0);
  });

  it("has the app play them, against those they stood beside", async () => {
    const x = await against("Werewolf");
    x.hit(x.walter, x.sarah, BITE);
    changeHitPoints(x.t.world, x.storyId, { personId: x.sarah, action: "damage", amount: 60, kind: "Fire" }, quiet);
    x.until(x.sarah);
    const before = x.hp(x.sam);
    x.play();
    expect(x.hp(x.sam)).toBeLessThan(before);
  });

  it("takes the player's own character from them as well, until the curse is lifted", async () => {
    const x = await against("Werewolf");
    x.hit(x.walter, x.sam, BITE);
    changeHitPoints(x.t.world, x.storyId, { personId: x.sam, action: "damage", amount: 60, kind: "Fire" }, quiet);
    expect(fightNow(x.t.world, x.storyId)!.fighters.find((p) => p.personId === x.sam)).toMatchObject({ side: "against", own: false });
    x.until(x.sam);
    const before = x.hp(x.sarah);
    x.play();
    expect(x.hp(x.sarah)).toBeLessThan(before);
  });

  it("does nothing to whoever throws it off, all that day", async () => {
    const x = await against("Werewolf");
    x.d20s(10, 15);
    x.hit(x.walter, x.sarah, BITE);
    expect(given(x, x.sarah)).toEqual([]);
    expect(given(x, x.sarah, "unmoved")).toMatchObject([{ by: x.walter, source: "the curse of Bite", minutes: 1440 }]);
    expect(x.last().text).toContain("Sarah throws the curse off, and it does nothing to them for a day.");
    x.until(x.sam);
    x.until(x.walter);
    x.d20s(10);
    x.hit(x.walter, x.sarah, BITE);
    expect(given(x, x.sarah)).toEqual([]);
    expect(x.last().text).toContain("Sarah has thrown off Walter Brask's curse, and it does nothing to them today.");
    // A day later it can take hold again.
    over(x);
    later(x, 25);
    expect(given(x, x.sarah, "unmoved")).toEqual([]);
  });

  it("takes hold outside a fight as well, and is there in the one that follows", async () => {
    const x = await against("Werewolf");
    over(x);
    attackWith(x.t.world, x.storyId, { personId: x.walter, targetId: x.sarah, attack: BITE }, quiet);
    expect(given(x, x.sarah)).toHaveLength(1);
    fightDo(x.t.world, x.storyId, { do: "start", ground: "open", fighters: [x.sam, x.sarah, x.walter].map((personId) => ({ personId, side: personId === x.walter ? "against" : "with", surprised: false })) }, quiet);
    expect(given(x, x.sarah)).toHaveLength(1);
    hurt(x, x.sarah, 60);
    expect(fightNow(x.t.world, x.storyId)!.fighters.find((p) => p.personId === x.sarah)).toMatchObject({ side: "against", own: false });
  });

  it("is in no one but a Humanoid", async () => {
    const x = await against("Werewolf", { sarah: { kind: "Beast" } });
    x.hit(x.walter, x.sarah, BITE);
    expect(given(x, x.sarah)).toEqual([]);
    expect(x.last().text).not.toContain("curse");
  });

  it("outlasts the fight, a new scene and every rest, and turns them wherever they fall", async () => {
    const x = await against("Werewolf");
    x.hit(x.walter, x.sarah, BITE);
    over(x);
    rest(x, "long", [x.sarah]);
    later(x, 24 * 9);
    expect(given(x, x.sarah)).toHaveLength(1);
    hurt(x, x.sarah, 60);
    expect(x.hp(x.sarah)).toBe(10);
    expect(given(x, x.sarah)).toMatchObject([{ turned: true }]);
  });

  it("is kept off by a Death Ward and by a blow meant to knock them out, and is there still", async () => {
    const x = await against("Werewolf", {}, ["Death Ward"]);
    x.hit(x.walter, x.sarah, BITE);
    x.until(x.sam);
    x.cast("Death Ward", [x.sarah]);
    hurt(x, x.sarah, 90);
    expect(x.hp(x.sarah)).toBe(1);
    expect(given(x, x.sarah)[0]).not.toHaveProperty("turned");
    hurt(x, x.sarah, 90, { knockOut: true });
    expect(x.hp(x.sarah)).toBe(1);
    expect(given(x, x.sarah)[0]).not.toHaveProperty("turned");
  });

  it("is lifted by Remove Curse, which gives them their own shape and side again", async () => {
    const x = await against("Werewolf", {}, ["Remove Curse", "Greater Restoration"]);
    x.hit(x.walter, x.sarah, BITE);
    hurt(x, x.sarah, 60);
    x.until(x.sam);
    x.cast("Remove Curse", [x.sarah]);
    expect(x.last().text).toContain("The curse of Bite is lifted off Sarah, who is no longer a Werewolf and has their own shape and mind again.");
    expect(given(x, x.sarah)).toEqual([]);
    expect(maxOf(x, x.sarah)).toBe(60);
    expect(x.hp(x.sarah)).toBe(10);
    expect(fightNow(x.t.world, x.storyId)!.fighters.find((p) => p.personId === x.sarah)).toMatchObject({ side: "with" });
    // And with no curse in them they fall as anybody does.
    hurt(x, x.sarah, 12);
    expect(x.hp(x.sarah)).toBe(0);
  });

  it("is lifted by Greater Restoration", async () => {
    const x = await against("Werewolf", {}, ["Greater Restoration"]);
    x.hit(x.walter, x.sarah, BITE);
    x.until(x.sam);
    x.cast("Greater Restoration", [x.sarah]);
    expect(given(x, x.sarah)).toEqual([]);
    expect(x.last().text).toMatch(/Sarah is no longer cursed\.$/);
  });

  it("and whoever had turned is themselves again by that one too, as the narrator is told", async () => {
    const x = await against("Werewolf", {}, ["Greater Restoration"]);
    x.hit(x.walter, x.sarah, BITE);
    expect(hurtLines(x.t.world, x.storyId)).not.toContain("Werewolf");
    hurt(x, x.sarah, 60);
    expect(hurtLines(x.t.world, x.storyId)).toContain("- Sarah: a Werewolf now, by a curse. They are not themselves, know no friend and answer to nobody here, and it is you who says what they do, until the curse is lifted.");
    x.until(x.sam);
    x.cast("Greater Restoration", [x.sarah]);
    expect(x.last().text).toContain("Sarah is no longer cursed. Sarah is no longer a Werewolf either, and has their own shape and mind again.");
    expect(hurtLines(x.t.world, x.storyId)).not.toContain("Werewolf");
  });

  it("and they keep the Hit Points they had then, as far as their own maximum goes", async () => {
    const x = await against("Werewolf", {}, ["Remove Curse"]);
    x.hit(x.walter, x.sarah, BITE);
    hurt(x, x.sarah, 60);
    heal(x, x.sarah, 58);
    expect(x.hp(x.sarah)).toBe(68);
    x.until(x.sam);
    x.cast("Remove Curse", [x.sarah]);
    expect(standingIn(x.t.world, x.storyId, x.sarah).standing.hp).toBe(60);
  });

  it("is as if it had never been once the blow is taken back", async () => {
    const x = await against("Werewolf");
    x.hit(x.walter, x.sarah, BITE);
    hurt(x, x.sarah, 60);
    expect(maxOf(x, x.sarah)).toBe(71);
    x.takeBack();
    expect(maxOf(x, x.sarah)).toBe(60);
    expect(fightNow(x.t.world, x.storyId)!.fighters.find((p) => p.personId === x.sarah)).toMatchObject({ side: "with" });
  });
});

describe("a mummy's rot", () => {
  const FIST = "Rotting Fist";
  async function rotten(name = "Mummy"): Promise<SpellFight> {
    const x = await against(name, { sarah: { vitals: vitals(60, { hitDice: { count: 5, die: 8 } }) } });
    x.hit(x.walter, x.sarah, FIST);
    expect(given(x, x.sarah)).toHaveLength(1);
    return x;
  }

  it("lets nothing heal them: no spell, no die of a Short Rest and no night's sleep", async () => {
    const x = await rotten();
    expect(x.last().text).toContain("Sarah is cursed: nothing heals them and they waste away a little more every day, until the curse is lifted.");
    const left = x.hp(x.sarah);
    heal(x, x.sarah, 20);
    expect(x.hp(x.sarah)).toBe(left);
    over(x);
    const short = rest(x, "short", [x.sarah], 2).rest!.results[0]!;
    expect(short).toMatchObject({ dice: [], diceLeft: 5, barred: FIST });
    expect(x.hp(x.sarah)).toBe(left);
    rest(x, "long", [x.sarah]);
    expect(x.hp(x.sarah)).toBe(left);
    expect(x.last().text).toContain(`Sarah has rested, and their wounds are as they were: ${FIST} keeps them open.`);
  });

  it("takes 3d6 off their Hit Point maximum with every 24 hours, which a Long Rest doesn't give back", async () => {
    const x = await rotten();
    over(x);
    later(x, 23);
    settleDays(x.t.world, x.storyId);
    expect(maxOf(x, x.sarah)).toBe(60);
    later(x, 1);
    settleDays(x.t.world, x.storyId);
    expect(maxOf(x, x.sarah)).toBe(54);
    expect(x.last().text).toContain("A day has gone by, and with it goes more of Sarah's life.");
    // Said once for each day.
    settleDays(x.t.world, x.storyId);
    expect(maxOf(x, x.sarah)).toBe(54);
    rest(x, "long", [x.sarah]);
    expect(maxOf(x, x.sarah)).toBe(54);
    later(x, 64);
    settleDays(x.t.world, x.storyId);
    expect(x.last().text).toContain("3 days have gone by");
    expect(maxOf(x, x.sarah)).toBe(36);
  });

  it("kills them when nothing of it is left", async () => {
    const x = await rotten();
    over(x);
    later(x, 24 * 10);
    settleDays(x.t.world, x.storyId);
    expect(x.last().text).toContain("Sarah has wasted away, and dies of it.");
    expect(standingIn(x.t.world, x.storyId, x.sarah).standing.state).toBe("dead");
  });

  it("leaves the last of it to one a world spares", async () => {
    const x = await against("Mummy");
    x.hit(x.walter, x.sam, FIST);
    over(x);
    later(x, 24 * 10);
    settleDays(x.t.world, x.storyId);
    expect(x.last().text).toContain("Hardly anything of Sam Calloway's life is left, and they hang on to that.");
    expect([maxOf(x, x.sam), x.hp(x.sam)]).toEqual([1, 1]);
    const lines = x.lines().length;
    later(x, 24);
    settleDays(x.t.world, x.storyId);
    expect(x.lines()).toHaveLength(lines);
  });

  it("is counted as the story goes on, before the next reply", async () => {
    const x = await rotten();
    over(x);
    later(x, 30);
    x.t.play.send(x.t.world, x.storyId, { text: "We set out again.", note: "" });
    await x.t.play.settled(x.t.world, x.storyId);
    expect(maxOf(x, x.sarah)).toBe(54);
  });

  it("goes on by the first touch's days, however often they are touched", async () => {
    const x = await rotten();
    later(x, 20);
    x.until(x.sam);
    x.until(x.walter);
    x.hit(x.walter, x.sarah, FIST);
    expect(given(x, x.sarah)).toHaveLength(1);
    later(x, 4);
    over(x);
    settleDays(x.t.world, x.storyId);
    expect(maxOf(x, x.sarah)).toBe(54);
  });

  it("gives back what it took with the first Long Rest after it is lifted", async () => {
    const x = await against("Mummy", {}, ["Remove Curse"]);
    x.hit(x.walter, x.sarah, FIST);
    over(x);
    later(x, 24);
    settleDays(x.t.world, x.storyId);
    expect(maxOf(x, x.sarah)).toBe(54);
    x.cast("Remove Curse", [x.sarah]);
    expect(maxOf(x, x.sarah)).toBe(54);
    rest(x, "long", [x.sarah]);
    expect([maxOf(x, x.sarah), x.hp(x.sarah)]).toEqual([60, 60]);
  });

  it("of a Mummy Lord keeps the whole good of a Long Rest from them", async () => {
    const x = await rotten("Mummy Lord");
    over(x);
    const line = rest(x, "long", [x.sam, x.sarah]);
    expect(line.rest!.people).toEqual([x.sam]);
    expect(line.rest!.results.find((r) => r.personId === x.sarah)).toMatchObject({ idle: FIST });
    expect(x.last().text).toContain(`Sarah rests as well and has no good of it: ${FIST}.`);
  });
});

describe("a lamia's touch", () => {
  it("is a curse for an hour, and its conditions go with it when it is lifted", async () => {
    const x = await against("Lamia", {}, ["Remove Curse", "Greater Restoration"]);
    for (const spell of ["Remove Curse", "Greater Restoration"]) {
      x.until(x.walter);
      useAct(x.t.world, x.storyId, { personId: x.walter, action: `${ACT_ID}Corrupting Touch`, targets: [x.sarah] }, quiet);
      expect(x.whats(x.sarah)).toEqual(expect.arrayContaining(["charmed", "poisoned"]));
      x.until(x.sam);
      x.cast(spell, [x.sarah], spell === "Greater Restoration" ? { choice: "Curse" } : {});
      expect(x.last().text.match(spell === "Remove Curse" ? /The curse of Corrupting Touch is lifted off Sarah\./g : /Sarah is no longer cursed\./g)).toHaveLength(1);
      expect(x.whats(x.sarah)).toEqual([]);
    }
  });
});

describe("a poison that doesn't pass by itself", () => {
  const sick = (x: SpellFight) => x.held(x.sarah).filter((g) => g.what === "poisoned");

  it("is a Death Dog's, which a saving throw a day throws off and a failed one makes worse", async () => {
    const x = await against("Death Dog");
    x.hit(x.walter, x.sarah, "Bite");
    expect(x.last().text).toContain("Saving throw for Sarah, Constitution: d20 rolled 10, total 10 against 12. Failed. Sarah is sick with it, and it will not pass by itself.");
    expect(sick(x)).toMatchObject([{ lasts: true, curse: { sick: true, keeps: true } }]);
    // Bitten again: what asked for a first failure asks for the next.
    x.until(x.sam);
    x.until(x.walter);
    x.hit(x.walter, x.sarah, "Bite");
    expect(x.last().text).toContain("It goes deeper into Sarah, and more of their life goes with it.");
    expect(sick(x)).toHaveLength(1);
    expect(maxOf(x, x.sarah)).toBe(58);
    over(x);
    rest(x, "long", [x.sarah]);
    expect([maxOf(x, x.sarah), x.hp(x.sarah)]).toEqual([58, 58]);
    later(x, 16);
    x.d20s(8, 15);
    settleDays(x.t.world, x.storyId);
    expect(x.last().text).toBe("Bite. A day has gone by. Saving throw for Sarah, Constitution: d20 rolled 8, total 8 against 12. Failed. It takes more of Sarah's life.");
    expect(maxOf(x, x.sarah)).toBe(56);
    later(x, 48);
    settleDays(x.t.world, x.storyId);
    expect(x.last().text).toBe("Bite. 2 days have gone by. Saving throw for Sarah, Constitution: d20 rolled 15, total 15 against 12. Succeeded. Sarah is over it.");
    expect(sick(x)).toEqual([]);
    // And what it took comes back with the next Long Rest.
    expect(maxOf(x, x.sarah)).toBe(56);
    rest(x, "long", [x.sarah]);
    expect(maxOf(x, x.sarah)).toBe(60);
  });

  it("is an Otyugh's, which asks for one each morning and gives all of it back as it ends", async () => {
    const x = await against("Otyugh");
    x.hit(x.walter, x.sarah, "Bite");
    expect(x.last().text).toContain("Sarah is sick with it, and it will not pass by itself.");
    expect(sick(x)).toHaveLength(1);
    over(x);
    rest(x, "long", [x.sarah]);
    expect(x.last().text).toBe("Bite. The night is over. Saving throw for Sarah, Constitution: d20 rolled 10, total 10 against 15. Failed. It takes more of Sarah's life.");
    expect([maxOf(x, x.sarah), x.hp(x.sarah)]).toEqual([58, 58]);
    later(x, 20);
    rest(x, "long", [x.sarah]);
    expect(maxOf(x, x.sarah)).toBe(56);
    later(x, 20);
    x.d20s(18);
    rest(x, "long", [x.sarah]);
    expect(x.last().text).toContain("Succeeded. Sarah is over it.");
    expect(sick(x)).toEqual([]);
    expect(maxOf(x, x.sarah)).toBe(60);
  });

  it("is no curse, and is cured as any poison is", async () => {
    const x = await against("Otyugh", {}, ["Remove Curse", "Lesser Restoration"]);
    x.hit(x.walter, x.sarah, "Bite");
    over(x);
    rest(x, "long", [x.sarah]);
    expect(maxOf(x, x.sarah)).toBe(58);
    x.cast("Remove Curse", [x.sarah]);
    expect(x.last().text).toContain("No curse is on Sarah, and nothing ends.");
    expect(sick(x)).toHaveLength(1);
    x.cast("Lesser Restoration", [x.sarah]);
    expect(sick(x)).toEqual([]);
    expect(maxOf(x, x.sarah)).toBe(60);
  });

  it("does nothing to whoever cannot be Poisoned", async () => {
    const x = await against("Otyugh", { sarah: { vitals: vitals(60, { proof: ["poisoned"] }) } });
    x.hit(x.walter, x.sarah, "Bite");
    expect(sick(x)).toEqual([]);
  });

  it("kills whoever has nothing of their maximum left", async () => {
    const x = await against("Death Dog", { sarah: { vitals: vitals(5) } });
    x.hit(x.walter, x.sarah, "Bite");
    heal(x, x.sarah, 4);
    over(x);
    later(x, 24 * 5);
    settleDays(x.t.world, x.storyId);
    expect(x.last().text).toContain("Bite. Sarah has wasted away, and dies of it.");
    expect(standingIn(x.t.world, x.storyId, x.sarah).standing.state).toBe("dead");
  });
});

describe("what keeps the good of a rest from them", () => {
  it("is a rakshasa's touch, for both rests, until it is lifted", async () => {
    const x = await against("Rakshasa", { sarah: { vitals: vitals(60, { hitDice: { count: 5, die: 8 } }) } });
    x.hit(x.walter, x.sarah, "Cursed Touch");
    const left = x.hp(x.sarah);
    heal(x, x.sarah, 2);
    expect(x.hp(x.sarah)).toBe(left + 2);
    over(x);
    for (const kind of ["short", "long"] as const) {
      const line = rest(x, kind, [x.sarah], kind === "short" ? 3 : 0);
      expect(line.rest!.people).toEqual([]);
      expect(line.rest!.results[0]).toMatchObject({ idle: "Cursed Touch", dice: [], diceLeft: 5 });
      expect(x.hp(x.sarah)).toBe(left + 2);
    }
  });

  it("is an incubus's touch, for a Short Rest, for a day", async () => {
    const x = await against("Incubus", { sarah: { vitals: vitals(60, { hitDice: { count: 5, die: 8 } }) } });
    x.hit(x.walter, x.sarah, "Restless Touch");
    expect(x.last().text).toContain("Sarah is cursed: an hour's rest does them no good, for a day, or until Walter Brask dies.");
    over(x);
    expect(rest(x, "short", [x.sarah], 1).rest!.results[0]).toMatchObject({ idle: "Restless Touch" });
    expect(rest(x, "long", [x.sarah]).rest!.results[0]).not.toHaveProperty("idle");
    later(x, 16);
    expect(given(x, x.sarah)).toEqual([]);
  });

  it("is over when the incubus dies", async () => {
    const x = await against("Incubus");
    x.hit(x.walter, x.sarah, "Restless Touch");
    expect(given(x, x.sarah)).toHaveLength(1);
    hurt(x, x.walter, 400, { kind: "Force" });
    expect(given(x, x.sarah)).toEqual([]);
  });
});
