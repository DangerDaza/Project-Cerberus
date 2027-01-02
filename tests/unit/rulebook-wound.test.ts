// A wound that bleeds on until somebody closes it (docs/rulebook.md R262): a Bearded Devil's Infernal Glaive and a
// Horned Devil's Infernal Tail. Each is held against the rule book's own sentence, then played by people with names.

import { afterEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { ACT_ID, readAct } from "../../src/shared/rulebook-acts.ts";
import { readRider } from "../../src/shared/rulebook-rider.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { useAct } from "../../src/server/rulebook/acts.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "");
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const block = (name: string) => book.entry(entry(name).id)!.statBlock!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), block(name)).sheet;
const says = (name: string, line: string): string => plain(block(name).sections.flatMap((s) => s.entries).find((e) => e.name.startsWith(line))!.text);
const quiet = { writing: false };
const CLOSES = "The wound closes after 1 minute, after a spell restores Hit Points to the target, or after the target or a creature within 5 feet of it takes an action to stanch the wound, doing so by succeeding on a DC";

let f: SpellFight | undefined;
afterEach(() => f?.done());

/** A fight in which Walter is a devil, with his turn. */
async function against(name: string, sheets: Partial<Record<"sam" | "sarah", Record<string, unknown>>> = {}, spells: string[] = []): Promise<SpellFight> {
  const x = spellFight(spells);
  f = x;
  x.sheet("walter", { ...beast(name), vitals: { ...beast(name).vitals!, hpMax: 200, initiative: 0 } });
  for (const who of ["sam", "sarah"] as const) x.sheet(who, { vitals: vitals(60), attacks: [blow("Spear", 6, "Piercing")], ...sheets[who] });
  await x.begin("open");
  x.put(x.walter, 9, 9);
  x.put(x.sarah, 10, 9);
  x.put(x.sam, 10, 10);
  x.until(x.walter);
  return x;
}

const wounds = (x: SpellFight, who = x.sarah) => x.held(who).filter((g) => g.what === "bleeding");
const tail = (x: SpellFight, who = x.sarah) => useAct(x.t.world, x.storyId, { personId: x.walter, action: `${ACT_ID}Infernal Tail`, targets: [who] }, quiet);
const stanch = (x: SpellFight, by: number, whom = by) => grab(x.t.world, x.storyId, { personId: by, targetId: whom, does: "stanch" }, quiet);

describe("what the book says of the wound", () => {
  it("is read whole from a Bearded Devil's glaive", () => {
    expect(says("Bearded Devil", "Infernal Glaive")).toContain(`While wounded, the target loses 5 (1d10) Hit Points at the start of each of its turns. ${CLOSES} 12 Wisdom (Medicine) check.`);
    const rider = readRider(beast("Bearded Devil").attacks!.find((a) => a.name === "Infernal Glaive")!.rider ?? "");
    expect(rider.map((p) => p.does)).toEqual([{ does: "wounds", save: { ability: "con", dc: 12 }, starts: { count: 1, sides: 10 }, stanch: 12 }]);
  });

  it("and from a Horned Devil's tail", () => {
    expect(says("Horned Devil", "Infernal Tail")).toContain(`the target receives an infernal wound if it doesn't have one. While wounded, the target loses 10 (3d6) Hit Points at the start of each of its turns. ${CLOSES} 17 Wisdom (Medicine) check.`);
    const act = beast("Horned Devil").acts!.find((a) => a.name === "Infernal Tail")!;
    expect(readAct(act)).toMatchObject({ ability: "dex", dc: 17, leaves: [{ what: "bleeding", until: "minute", starts: { count: 3, sides: 6, kind: "" }, stanch: 17 }] });
  });
});

describe("a wound that bleeds on", () => {
  it("opens with a failed saving throw, and takes Hit Points as each of their turns begins", async () => {
    const x = await against("Bearded Devil");
    x.hit(x.walter, x.sarah, "Infernal Glaive");
    expect(x.last().text).toContain("Saving throw for Sarah, Constitution: d20 rolled 10, total 10 against 12. Failed. The wound on Sarah will not close, and bleeds as each of their turns begins.");
    expect(wounds(x)).toMatchObject([{ until: "minute", stanch: 12, starts: { count: 1, sides: 10 } }]);
    expect(x.whats(x.sarah)).toContain("bleeding");
    const before = x.hp(x.sarah);
    x.dies(7, 2);
    x.until(x.sarah);
    expect(x.hp(x.sarah)).toBe(before - 7);
    const line = x.lines().find((l) => l.dice?.book?.type === "damage" && l.dice.book.bled)!;
    expect(line.text).toBe(`Sarah bleeds: a light hurt. Infernal wound: 1d10 as their turn begins, 7. Sarah is now hurt.`);
  });

  it("does not open where the saving throw succeeds, nor a second time beside the first", async () => {
    const x = await against("Bearded Devil");
    x.d20s(15, 14, 10);
    x.hit(x.walter, x.sarah, "Infernal Glaive");
    expect(x.last().text).toContain("total 14 against 12. Succeeded.");
    expect(wounds(x)).toEqual([]);
    x.until(x.sam);
    x.until(x.walter);
    x.hit(x.walter, x.sarah, "Infernal Glaive");
    expect(wounds(x)).toHaveLength(1);
    x.until(x.sam);
    x.until(x.walter);
    x.hit(x.walter, x.sarah, "Infernal Glaive");
    expect(x.last().text).toContain("Sarah bleeds from such a wound already.");
    expect(wounds(x)).toHaveLength(1);
  });

  it("is a loss and no damage: Temporary Hit Points stay, nothing resists it, and a spell is held through it", async () => {
    const x = await against("Bearded Devil", { sarah: { casting: { ability: "int", level: 3, slots: [2, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Bless", per: 0, asLevel: 0 }] } } });
    x.hit(x.walter, x.sarah, "Infernal Glaive");
    x.until(x.sarah);
    x.cast("Bless", [x.sarah], {}, x.sarah);
    changeHitPoints(x.t.world, x.storyId, { personId: x.sarah, action: "temp", amount: 8 }, quiet);
    x.until(x.sam);
    const [before, count] = [x.hp(x.sarah), x.lines().length];
    x.d20s(1);
    x.until(x.sarah);
    const line = x.lines().slice(count).find((l) => l.dice?.book?.type === "damage" && l.dice.book.bled)!;
    expect(x.hp(x.sarah)).toBe(before - 2);
    expect(line.dice!.stood!.after.temp).toBe(8);
    expect(line.dice!.held).toBeUndefined();
    expect(x.holding(x.sarah)).toBeTruthy();
  });

  it("takes nothing from whoever has nothing left, and their Death Saving Throws are their own", async () => {
    const x = await against("Bearded Devil", {}, []);
    x.hit(x.walter, x.sam, "Infernal Glaive");
    expect(wounds(x, x.sam)).toHaveLength(1);
    changeHitPoints(x.t.world, x.storyId, { personId: x.sam, action: "damage", amount: 200, kind: "Slashing" }, quiet);
    expect(x.hp(x.sam)).toBe(0);
    const count = x.lines().length;
    x.until(x.sarah);
    x.until(x.walter);
    expect(x.lines().slice(count).filter((l) => l.dice?.book?.type === "damage")).toEqual([]);
  });

  it("closes as a spell heals them, and not by a potion", async () => {
    const x = await against("Bearded Devil", {}, ["Healing Word"]);
    x.hit(x.walter, x.sarah, "Infernal Glaive");
    changeHitPoints(x.t.world, x.storyId, { personId: x.sarah, action: "heal", amount: 4 }, quiet);
    expect(wounds(x)).toHaveLength(1);
    x.until(x.sam);
    x.cast("Healing Word", [x.sarah]);
    expect(wounds(x)).toEqual([]);
  });

  it("closes by an action and a Wisdom (Medicine) check, by themselves or by a friend within 5 feet", async () => {
    const x = await against("Bearded Devil");
    x.hit(x.walter, x.sarah, "Infernal Glaive");
    x.until(x.sam);
    x.put(x.sam, 13, 12);
    expect(() => stanch(x, x.sam, x.sarah)).toThrow();
    x.put(x.sam, 10, 10);
    x.d20s(9);
    stanch(x, x.sam, x.sarah);
    expect(x.last().text).toMatch(/against 12\. Failed\. Sam Calloway cannot close the wound on Sarah, and it bleeds on\.$/);
    expect(x.last().text).toContain("Medicine");
    expect(wounds(x)).toHaveLength(1);
    expect(() => stanch(x, x.sam, x.sarah)).toThrow(/action/i);
    x.until(x.sarah);
    x.d20s(16);
    stanch(x, x.sarah);
    expect(x.last().text).toMatch(/Succeeded\. Sarah closes the wound, and it bleeds no more\.$/);
    expect(wounds(x)).toEqual([]);
    expect(() => stanch(x, x.sarah)).toThrow("Sarah has no wound that has to be stanched.");
  });

  it("is a Horned Devil's too, one at a time whoever opened it", async () => {
    const x = await against("Horned Devil");
    tail(x);
    expect(x.last().text).toContain("The wound on Sarah will not close, and bleeds as each of their turns begins.");
    expect(wounds(x)).toMatchObject([{ stanch: 17, starts: { count: 3, sides: 6 } }]);
    x.until(x.sam);
    x.until(x.walter);
    tail(x);
    expect(wounds(x)).toHaveLength(1);
    expect(x.last().text).toContain("Sarah bleeds from such a wound already.");
  });

  it("can be closed by what the story tells", async () => {
    expect(TELL_RULES).toContain('{"do": "stanch", "who": "", "target": "who is bleeding"}');
    const people = [{ personId: 1, name: "Sam Calloway" }];
    expect(readTell(JSON.stringify({ says: "A strip of cloth.", does: [{ do: "stanch", who: "Sam Calloway" }], uses: "action" }), people)).toMatchObject({ uses: "none", does: [{ do: "grab", who: 1, target: 1, does: "stanch" }] });
    const x = await against("Bearded Devil");
    x.hit(x.walter, x.sarah, "Infernal Glaive");
    x.until(x.sam);
    x.d20s(16);
    await tellInFight(x.t.app, x.t.world, x.storyId, { text: "I stanch the wound on Sarah." }, quiet);
    expect(standinHeard.at(-1)!.all).toMatch(/Sarah: [^\n]*\nBleeding from a wound that will not close by itself\./);
    expect(wounds(x)).toEqual([]);
  });
});
