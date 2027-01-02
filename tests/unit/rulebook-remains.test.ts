// What is left of the dead (docs/rulebook.md R273): bodies that are gone, and what rises out of one hours later.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isMadeForFight } from "../../src/shared/enemies.ts";
import { actsOf } from "../../src/shared/rulebook-acts.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { goneSays } from "../../src/shared/rulebook-remains.ts";
import { readRider } from "../../src/shared/rulebook-rider.ts";
import { riderDone } from "../../src/shared/rulebook-grapple.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf } from "../../src/shared/rulebook-traits.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, hurtLines, sceneIds } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { sheetOf } from "../../src/server/rulebook/light.ts";
import { settleRisen } from "../../src/server/rulebook/remains.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const creatures = book.ofKind("creature") as CreatureEntry[];
const named = (name: string): CreatureEntry => creatures.find((x) => x.name === name)!;
const sheetFor = (name: string): Sheet => sheetFromStatBlock(named(name), book.entry(named(name).id)!.statBlock!).sheet as Sheet;
const printed = (name: string, entry: string): string => plain(book.entry(named(name).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(entry))!.text);
const does = (name: string, attack: string) => ((rider) => readRider(riderDone(rider)?.left ?? rider).flatMap((p) => p.does ?? []))(sheetFor(name).attacks!.find((a) => a.name === attack)!.rider);
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Fire Bolt", "Revivify"])));
afterEach(() => f.done());

const beast = (name: string): Record<string, unknown> => ((s) => ({ ...s, vitals: { ...s.vitals!, initiative: 0 } }))(sheetFor(name));
/** Walter is the monster, and Sarah has so few Hit Points that one blow kills her. */
const begins = async (monster: string, more: Partial<Sheet> = {}): Promise<void> => {
  f.sheet("walter", beast(monster));
  f.sheet("sarah", { vitals: vitals(1), ...more });
  f.sheet("sam", { attacks: [blow("Longsword", 8)], vitals: vitals(400) });
  await f.begin("open");
  f.put(f.sam, 6, 6);
  f.put(f.sarah, 7, 7);
  f.put(f.walter, 7, 6);
};
const ends = (): void => void fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
const scene = () => f.t.world.currentScene(f.storyId)!;
/** The story's clock goes on by so many hours, at the same place or another. */
const later = (hours: number, place = scene().place): void => {
  const at = new Date(`${scene().storyTime}:00Z`);
  at.setUTCHours(at.getUTCHours() + hours);
  f.t.world.updateScene(scene().id, { place, storyTime: at.toISOString().slice(0, 16), weather: scene().weather });
  settleRisen(f.t.world, f.storyId);
};
const people = (): string[] => sceneIds(f.t.world, f.storyId).map((id) => f.t.world.getPerson(id)!.name);

describe("what the book says", () => {
  it("of a Gibbering Mouther's and a Mummy's victims no body is left", () => {
    expect(printed("Gibbering Mouther", "Bite")).toContain("The target dies if it is reduced to 0 Hit Points by this attack. Its body is then absorbed into the mouther, leaving only equipment behind.");
    expect(does("Gibbering Mouther", "Bite")).toContainEqual({ does: "fells", at0: "dies", gone: "eaten" });
    for (const name of ["Mummy", "Mummy Lord"]) {
      expect(printed(name, "Rotting Fist")).toContain("A creature dies and turns to dust if reduced to 0 Hit Points by this attack.");
      expect(does(name, "Rotting Fist")).toContainEqual({ does: "fells", at0: "dies", gone: "dust" });
    }
  });

  it("fiends, celestials and genies that die away from home leave none either", () => {
    expect(printed("Vrock", "Demonic Restoration")).toBe("If the vrock dies outside the Abyss, its body dissolves into ichor, and it gains a new body instantly, reviving with all its Hit Points somewhere in the Abyss.");
    const all = creatures.filter((c) => book.entry(c.id)?.statBlock?.sections.some((s) => s.entries.some((e) => /^If the [\w ]+ dies outside /.test(plain(e.text)))));
    const read = all.map((c) => ((t) => `${c.name}: ${t?.does.gone} ${t?.does.home}`)(traitOf(sheetFor(c.name), "parts"))).sort();
    expect(read).toEqual([
      "Barbed Devil: smoke the Nine Hells", "Bone Devil: smoke the Nine Hells", "Chain Devil: smoke the Nine Hells", "Deva: away Mount Celestia", "Djinni: mist the Elemental Plane of Air", "Efreeti: ash the Elemental Plane of Fire",
      "Erinyes: smoke the Nine Hells", "Glabrezu: ichor the Abyss", "Hezrou: ichor the Abyss", "Horned Devil: smoke the Nine Hells", "Ice Devil: smoke the Nine Hells", "Marilith: ichor the Abyss", "Nalfeshnee: ichor the Abyss",
      "Pit Fiend: smoke the Nine Hells", "Planetar: away Mount Celestia", "Rakshasa: ichor the Nine Hells", "Solar: away Mount Celestia", "Vrock: ichor the Abyss",
    ]);
  });

  it("a Shadow rises 1d4 hours later, and a Zombie 24 hours later that does the Wight's will", () => {
    expect(printed("Shadow", "Draining Swipe")).toContain("If a Humanoid is slain by this attack, a Shadow rises from the corpse 1d4 hours later.");
    expect(does("Shadow", "Draining Swipe")).toContainEqual({ does: "rises", into: "Shadow", hours: { count: 1, sides: 4 } });
    expect(printed("Wight", "Life Drain")).toContain("A Humanoid slain by this attack rises 24 hours later as a Zombie under the wight's control, unless the Humanoid is restored to life or its body is destroyed. The wight can have no more than twelve zombies under its control at a time.");
    const drain = actsOf(sheetFor("Wight")).find((a) => a.name === "Life Drain")!;
    expect(drain.rises).toEqual({ into: "Zombie", hours: 24, most: 12 });
    expect(drain.yours).toBe("");
  });
});

describe("a body that is gone", () => {
  it("whoever a Gibbering Mouther kills leaves only what they carried, and Revivify has nobody to touch", async () => {
    await begins("Gibbering Mouther");
    f.until(f.walter);
    f.hit(f.walter, f.sarah, "Bite");
    expect(f.last().text).toContain(`Sarah dies. ${goneSays("Sarah", "eaten")}`);
    expect(goneSays("Sarah", "eaten")).toBe("Nothing is left of Sarah but what they wore and carried.");
    f.until(f.sam);
    expect(() => f.cast("Revivify", [f.sarah], {}, f.sam)).toThrow("Nothing is left of Sarah's body. Revivify is for a creature you touch.");
  });

  it("a fiend is gone in smoke or ichor, and not where it is at home", async () => {
    f.sheet("walter", beast("Vrock"));
    await f.begin("open");
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 900, kind: "Force" }, quiet);
    expect(f.last().text).toContain("Walter Brask dies. The body dissolves into ichor.");
    await f.begin("open");
    f.t.world.updateScene(scene().id, { place: "A ledge in the Abyss", storyTime: scene().storyTime, weather: "" });
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 900, kind: "Force" }, quiet);
    expect(f.last().text).toMatch(/Walter Brask dies\.$/);
  });
});

describe("what rises hours later", () => {
  it("a Shadow comes out of the body once its hours are over, where the body lies, and nobody is told before", async () => {
    await begins("Shadow");
    f.until(f.walter);
    f.dies(3);
    f.hit(f.walter, f.sarah, "Draining Swipe");
    const line = f.last();
    expect(line.text).toContain("Sarah dies.");
    expect(line.text).not.toMatch(/Shadow|rise/);
    const hours = line.dice.rises![0]!.hours;
    expect(line.dice.rises).toEqual([{ personId: f.sarah, who: "Sarah", into: "Shadow", hours, since: scene().storyTime, by: f.walter, byName: "Walter Brask" }]);
    expect(hours).toBeGreaterThanOrEqual(1);
    expect(hours).toBeLessThanOrEqual(4);
    ends();
    const place = scene().place;
    const before = f.lines().length;
    // Somewhere else nobody hears of it.
    f.t.world.setCastMember(scene().id, f.sarah, false, "");
    settleRisen(f.t.world, f.storyId);
    expect(f.lines().length).toBe(before);
    later(hours);
    expect(f.last().text).toBe("Hours have gone by since Sarah fell. Out of the body, Shadow rises.");
    expect(people()).toContain("Shadow");
    const shadow = f.t.world.listPeople().find((p) => p.name === "Shadow")!;
    expect(isMadeForFight(shadow)).toBe(true);
    expect(sheetOf(f.t.world, shadow.id).attacks!.map((a) => a.name)).toEqual(["Draining Swipe"]);
    // Once, and no more.
    const so = f.lines().length;
    later(30, place);
    expect(f.lines().length).toBe(so);
  });

  it("the body of a Wight's victim walks, a day later, unless they were brought back", async () => {
    await begins("Wight");
    f.until(f.walter);
    const drain = usesView(f.t.world, f.storyId).find((u) => u.personId === f.walter)!.actions.find((a) => a.name === "Life Drain")!;
    f.d20s(2);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: drain.id, target: f.sarah }, quiet);
    expect(f.last().text).toContain("Sarah dies.");
    expect(f.last().dice.rises).toMatchObject([{ personId: f.sarah, into: "Zombie", hours: 24, most: 12, byName: "Walter Brask" }]);
    ends();
    const so = f.lines().length;
    later(23);
    expect(f.lines().length).toBe(so);
    later(1);
    expect(f.last().text).toBe("Hours have gone by since Sarah fell. The body gets to its feet, dead as it is: it is Zombie now, and does as Walter Brask wills.");
    expect(hurtLines(f.t.world, f.storyId)).toContain("- Sarah: dead, and walking as Zombie.");
  });

  it("nothing rises from somebody who lives again, from no Humanoid, or while the story is elsewhere", async () => {
    await begins("Shadow");
    f.until(f.walter);
    f.hit(f.walter, f.sarah, "Draining Swipe");
    ends();
    const place = scene().place;
    const so = f.lines().length;
    f.t.world.setCastMember(scene().id, f.sarah, false, "");
    const old = scene();
    f.t.world.createScene(f.storyId, { place: "The far bank", storyTime: old.storyTime, weather: "" });
    later(9);
    expect(f.lines().length).toBe(so);
    later(0, place);
    expect(f.last().text).toContain("Shadow rises.");

    await begins("Shadow", { kind: "Beast" });
    f.until(f.walter);
    f.hit(f.walter, f.sarah, "Draining Swipe");
    expect(f.last().text).toContain("Sarah dies.");
    expect(f.last().dice.rises).toBeUndefined();

    await begins("Shadow");
    f.until(f.walter);
    f.hit(f.walter, f.sarah, "Draining Swipe");
    expect(f.last().dice.rises).toHaveLength(1);
    ends();
    changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "revive" }, quiet);
    expect(f.hp(f.sarah)).toBe(1);
    const now = f.lines().length;
    later(9);
    expect(f.lines().length).toBe(now);
  });
});
