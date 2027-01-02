// What a dragon, a lich and the like have that nobody else does (docs/rulebook.md R251).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { limitOf } from "../../src/shared/rulebook-actwords.ts";
import { mendLabel, mendWords, testFor, type Mended, type Mender, type Tested } from "../../src/shared/rulebook-mend.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf } from "../../src/shared/rulebook-traits.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { changeHitPoints, rollCheckNow } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendTheirs, mendView } from "../../src/server/rulebook/mend.ts";
import { spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "").replace(/\s+/g, " ");
const creatures = book.ofKind("creature") as CreatureEntry[];
const entry = (name: string): CreatureEntry => creatures.find((x) => x.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const printed = (creature: string, trait: string): { name: string; text: string } => {
  const e = book.entry(entry(creature).id)!.statBlock!.sections.flatMap((s) => s.entries).find((x) => plain(x.name).startsWith(trait))!;
  return { name: plain(e.name), text: plain(e.text) };
};
const quiet = { writing: false };
const NAME = "Legendary Resistance";

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Blindness/Deafness", "Fireball", "Hold Monster", "Levitate", "Bane"])));
afterEach(() => f.done());

const walter = (name: string, more: Partial<Sheet["vitals"]> = {}): void => f.sheet("walter", { ...beast(name), vitals: { ...beast(name).vitals!, initiative: 0, ...more } } as never);
const harm = (amount: number, who = f.walter): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount, kind: "Force" }, quiet);
/** Sam blinds somebody, on a turn of his own. */
const blinds = (who = f.walter) => {
  f.until(f.sam);
  const roll = f.cast("Blindness/Deafness", [who], { choice: "Blinded" });
  const save = roll.cast!.results.find((r) => r.targetId === who)!.save!;
  const defied = defying();
  f.next();
  return { defied, save };
};
/** Who did it on the line that stands last. */
const defying = () => f.last().dice.defied;

describe("Legendary Resistance", () => {
  it("is read from every stat block that has it, with how often, in its lair and out of it", () => {
    const has = creatures.filter((c) => traitOf(beast(c.name), "defies"));
    expect(has).toHaveLength(32);
    // Nobody has words of the kind that were not read.
    expect(creatures.filter((c) => book.entry(c.id)!.statBlock?.sections.some((s) => s.entries.some((e) => /Legendary Resistance/.test(e.name)))).map((c) => c.name)).toEqual(has.map((c) => c.name));
    expect(printed("Unicorn", NAME)).toEqual({ name: "Legendary Resistance (3/Day)", text: "If the unicorn fails a saving throw, it can choose to succeed instead." });
    expect(traitOf(beast("Unicorn"), "defies")).toMatchObject({ name: NAME, limit: { is: "day", times: 3 } });
    expect(printed("Adult Red Dragon", NAME).name).toBe("Legendary Resistance (3/Day, or 4/Day in Lair)");
    expect(traitOf(beast("Adult Red Dragon"), "defies")!.limit).toEqual({ is: "day", times: 3, lair: 4 });
    expect(traitOf(beast("Tarrasque"), "defies")!.limit).toEqual({ is: "day", times: 6 });
    expect(limitOf("Fire Breath (Recharge 5-6)").limit).toEqual({ is: "recharge", from: 5 });
  });

  it("turns a failed saving throw into a success, three times a day", async () => {
    walter("Unicorn");
    await f.begin();
    f.d20s(2);
    for (let n = 0; n < 3; n++) {
      const { defied, save } = blinds();
      expect(save).toMatchObject({ success: true });
      expect(save.because).toContain("Legendary Resistance: they succeed instead.");
      expect(defied).toEqual([{ personId: f.walter, act: NAME }]);
      expect(f.whats(f.walter)).not.toContain("blinded");
    }
    expect(f.lines().filter((l) => l.text.includes("Legendary Resistance: Walter Brask fails the Constitution saving throw, and succeeds instead."))).toHaveLength(3);
    const { defied, save } = blinds();
    expect(save.success).toBe(false);
    expect(defied).toBeUndefined();
    expect(f.whats(f.walter)).toContain("blinded");
  });

  it("has one more in its lair, and only there", async () => {
    walter("Adult Red Dragon");
    f.d20s(1);
    const held = async (more: Record<string, unknown>): Promise<boolean[]> => {
      await f.begin(undefined, undefined, more);
      return Array.from({ length: 5 }, () => {
        f.until(f.sam);
        const save = f.cast("Hold Monster", [f.walter]).cast!.results[0]!.save!;
        f.next();
        return save.success;
      });
    };
    expect(await held({ lair: true })).toEqual([true, true, true, true, false]);
    expect(await held({})).toEqual([true, true, true, false, false]);
  });

  it("keeps it for what matters: a condition, something that lasts, or a good part of the Hit Points it has left", async () => {
    walter("Unicorn", { hpMax: 97 });
    await f.begin();
    f.d20s(2);
    f.dies(3);
    const burns = () => {
      f.until(f.sam);
      f.cast("Fireball", [f.walter]);
      const defied = defying();
      f.next();
      return defied;
    };
    // 24 Fire damage or 12: a success would spare 12 of 97.
    expect(burns()).toBeUndefined();
    expect(f.hp(f.walter)).toBe(73);
    harm(30);
    expect(burns()).toEqual([{ personId: f.walter, act: NAME }]);
    expect(f.hp(f.walter)).toBe(31);
    // Bane leaves no condition of the book's, and lasts.
    f.until(f.sam);
    f.cast("Bane", [f.walter]);
    expect(defying()).toHaveLength(1);
  });

  it("comes back with the line that is taken back", async () => {
    walter("Unicorn");
    await f.begin();
    f.d20s(2);
    for (let n = 0; n < 5; n++) {
      f.cast("Blindness/Deafness", [f.walter], { choice: "Blinded" });
      expect(defying()).toHaveLength(1);
      f.takeBack();
    }
  });

  it("is let be where enemies fight plainly", async () => {
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    walter("Unicorn");
    await f.begin();
    f.d20s(2);
    expect(blinds().save.success).toBe(false);
  });

  it("is asked of the player for somebody on their side", async () => {
    f.sheet("sarah", { ...beast("Unicorn"), vitals: { ...beast("Unicorn").vitals!, initiative: 0 } });
    await f.begin();
    f.d20s(2);
    f.cast("Blindness/Deafness", [f.sarah], { choice: "Blinded" });
    expect(f.whats(f.sarah)).toContain("blinded");
    const [offer, ...more] = mendView(f.t.world, f.storyId);
    expect(more).toEqual([]);
    expect(offer).toMatchObject({ personId: f.sarah, how: "legendary-resistance", label: "Legendary Resistance: succeed instead" });
    // The app takes none of the player's own.
    mendTheirs(f.t.world, f.storyId);
    expect(f.whats(f.sarah)).toContain("blinded");
    mendRoll(f.t.world, f.storyId, { messageId: offer!.messageId, personId: f.sarah, how: offer!.how }, quiet);
    expect(f.whats(f.sarah)).not.toContain("blinded");
    expect(f.last().text).toContain("Legendary Resistance: Sarah fails the Constitution saving throw, and succeeds instead.");
    expect(f.last().dice.mended).toMatchObject({ how: "legendary-resistance", makes: true, made: true, act: NAME });
    expect(mendView(f.t.world, f.storyId)).toEqual([]);
  });

  it("is no help to somebody who lets a spell happen, nor for a check", async () => {
    f.sheet("sarah", { ...beast("Unicorn"), vitals: { ...beast("Unicorn").vitals!, initiative: 0 } });
    walter("Unicorn");
    await f.begin();
    f.d20s(2);
    f.cast("Levitate", [f.sarah], { choice: "20 feet up" });
    expect(mendView(f.t.world, f.storyId)).toEqual([]);
    rollCheckNow(f.t.world, f.storyId, { personId: f.sarah, kind: "check", ability: "int", dc: 15 }, { writing: false });
    expect(mendView(f.t.world, f.storyId)).toEqual([]);
  });

  it("finds a saving throw that failed without a roll, and none that stood by choice", () => {
    const way: Mender = { id: "legendary-resistance", name: NAME, kinds: ["save"], makes: true, act: NAME };
    const roll = (more: Partial<Tested>): Tested => ({ who: 1, kind: "save", what: "the Dexterity saving throw", at: 0, count: 0, ok: false, short: 15, ...more });
    expect(testFor([roll({})], 1, way)).toBe(0);
    expect(testFor([roll({ flat: true })], 1, way)).toBe(-1);
    expect(testFor([roll({ kind: "check", count: 1 })], 1, way)).toBe(-1);
    expect(mendLabel(way)).toBe("Legendary Resistance: succeed instead");
    expect(mendWords({ name: NAME, who: "Sarah", what: "the Dexterity saving throw", makes: true, made: true } as Mended)).toBe("Legendary Resistance: Sarah fails the Dexterity saving throw, and succeeds instead.");
  });
});
