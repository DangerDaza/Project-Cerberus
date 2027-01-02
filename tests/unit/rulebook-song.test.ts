// A Harpy's Luring Song (docs/rulebook.md R242), by her own stat block's words, and then in a fight, with a map and
// without. And what it showed up: whoever can act no longer concentrates on nothing, whatever it was that stopped them.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf } from "../../src/shared/rulebook-acts.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { feetApart } from "../../src/shared/rulebook-map.ts";
import { BOOK_CONDITIONS, type Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { PROOF_MINUTES, readSong } from "../../src/shared/rulebook-song.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "");
const quiet = { writing: false };
const SONG = "Luring Song";
const UNDER = ["charmed", "incapacitated", "lured"];
const harpy = beast("Harpy");

describe("what the book says", () => {
  const printed = plain(book.entry(entry("Harpy").id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(SONG))!.text);

  it("is read whole from its own words, and is the only one that is sung", () => {
    expect(actsOf(harpy).find((a) => a.name === SONG)).toMatchObject({
      ability: "wis", dc: 11, damage: [], half: false, immune: true, sings: true,
      who: { is: "area", area: { shape: "emanation", feet: 300, self: true }, most: null, kinds: ["Humanoid", "Giant"] },
      leaves: [
        { what: "charmed", until: "fight", again: true, tries: "hurt" },
        { what: "incapacitated", until: "fight", with: "charmed", upon: "charmed" },
        { what: "lured", until: "fight", with: "charmed", upon: "charmed" },
      ],
    });
    expect(book.ofKind("creature").filter((c) => actsOf(beast(c.name)).some((a) => a.sings)).map((c) => c.name)).toEqual(["Harpy"]);
    expect((harpy as { fightNotes?: string[] }).fightNotes?.join(" ") ?? "").not.toContain(SONG);
    expect(readSong(printed.replace("repeats the save at the end", "waits for the end"))).toBeUndefined();
  });

  it("the sentences it goes by", () => {
    for (const s of [
      "which lasts until the harpy's Concentration ends on it",
      "While Charmed, the target has the Incapacitated condition and ignores the Luring Song of other harpies.",
      "the target moves on its turn toward the harpy by the most direct route, trying to get within 5 feet of the harpy.",
      "before moving into damaging terrain (such as lava or a pit) and whenever it takes damage from a source other than the harpy, the target repeats the save.",
      "The target is immune to this harpy's Luring Song for 24 hours.",
    ]) expect(printed).toContain(s);
    expect(PROOF_MINUTES).toBe(1440);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(async () => {
    f = spellFight(["Spike Growth", "Hold Monster"]);
    f.sheet("walter", { ...harpy, vitals: { ...harpy.vitals!, hpMax: 200, initiative: 0 } } as never);
  });
  afterEach(() => f.done());

  const sing = (...d20s: number[]) => {
    f.until(f.walter);
    f.d20s(...d20s);
    const made = useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}${SONG}` }, quiet);
    f.d20s(3);
    return made;
  };
  const holds = (who: number): string => castingNow(f.t.world, f.storyId, who).holding;
  const at = (who: number) => standOf(boardNow(f.t.world, f.storyId)!, who)!;
  const apart = (a: number, b: number): number => feetApart(at(a), at(b));
  const since = (from: number): string => f.lines().slice(from).map((l) => l.text).join("\n");

  it("everybody who can hear it makes the saving throw, and whoever gives in cannot act and is hers", async () => {
    await f.begin();
    const sung = sing(3, 15);
    expect(sung.use).toMatchObject({ name: SONG, sings: SONG });
    expect(sung.use!.saves!.map((s) => [s.target, s.dc, s.success])).toEqual([["Sam Calloway", 11, false], ["Sarah", 11, true]]);
    expect(f.whats(f.sam)).toEqual(UNDER);
    expect(f.whats(f.sarah)).toEqual(["unmoved"]);
    expect(holds(f.walter)).toBe(SONG);
    // The words are whole sentences.
    expect(f.lines().find((l) => l.text.includes("uses Luring Song"))!.text).not.toMatch(/ \./);
    // And no other spell of the book is called that: nothing looks for it among them.
    expect(f.held(f.sam)[0]).toMatchObject({ source: SONG, spell: SONG, save: { ability: "wis", dc: 11 }, tries: { when: "hurt" } });
  });

  it("is for Humanoids and Giants, her own friends among them", async () => {
    f.sheet("sam", { kind: "Giant" } as never);
    f.sheet("sarah", { kind: "Beast" } as never);
    await f.begin();
    const sung = sing(3);
    expect(sung.use!.saves!.map((s) => s.target)).toEqual(["Sam Calloway"]);
    expect(f.whats(f.sarah)).toEqual([]);
    expect(() => useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}${SONG}`, targets: [f.sarah] }, quiet)).toThrow("Luring Song is for a Humanoid and a Giant, and Sarah is neither.");
  });

  it("their turn is the walk to her, as straight as they can, and nothing else", async () => {
    await f.begin("open");
    f.put(f.walter, 14, 5);
    f.put(f.sam, 2, 5);
    f.put(f.sarah, 14, 12);
    sing(3, 15);
    f.until(f.sam);
    expect(f.lines().at(-1)!.text).toBe("Sam Calloway hears nothing but Walter Brask's song, and goes to it.");
    expect(() => f.hit(f.sam, f.sarah)).toThrow();
    expect(apart(f.sam, f.walter)).toBe(60);
    f.next();
    expect(apart(f.sam, f.walter)).toBe(30);
    expect(since(0)).toContain("Sam Calloway moves toward Walter Brask.");
    f.until(f.walter);
    f.d20s(3);
    f.until(f.sam);
    f.next();
    expect(apart(f.sam, f.walter)).toBe(5);
    expect(since(0)).toContain("Sam Calloway moves up to Walter Brask.");
    f.until(f.walter);
    f.until(f.sam);
    f.next();
    expect(apart(f.sam, f.walter)).toBe(5);
    expect(since(0)).toContain("Sam Calloway is within 5 feet of Walter Brask already.");
  });

  it("they try again as each turn of theirs ends, and are proof against it for a day once they shake it off", async () => {
    await f.begin();
    sing(3);
    f.until(f.sam);
    f.d20s(15, 3);
    f.next();
    expect(f.whats(f.sam)).toEqual(["unmoved"]);
    expect(f.held(f.sam)[0]).toMatchObject({ by: f.walter, source: SONG, minutes: PROOF_MINUTES });
    // It goes on for the other, and she concentrates on it still.
    expect(f.whats(f.sarah)).toEqual([...UNDER, "commanded"]);
    expect(holds(f.walter)).toBe(SONG);
    const again = sing(3);
    expect(again.use!.saves!.map((s) => s.target)).toEqual(["Sarah"]);
    expect(f.whats(f.sam)).toEqual(["unmoved"]);
  });

  it("damage from anybody but her has them try again, and hers does not", async () => {
    f.sheet("sarah", { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 30, cha: 10 } } as never);
    await f.begin();
    sing(3, 15);
    f.next();
    f.until(f.sarah);
    f.d20s(19, 2);
    let from = f.lines().length;
    f.hit(f.sarah, f.sam);
    expect(f.hp(f.sam)).toBeLessThan(60);
    expect(since(from)).toContain("Saving throw for Sam Calloway, Wisdom, against: Luring Song.");
    expect(f.whats(f.sam)).toEqual(UNDER);
    f.until(f.walter);
    from = f.lines().length;
    f.d20s(19, 20);
    f.hit(f.walter, f.sam, "Claw");
    expect(since(from)).not.toContain("Saving throw");
    expect(f.whats(f.sam)).toEqual(UNDER);
    f.d20s(3);
    f.until(f.sarah);
    f.d20s(19, 20);
    f.hit(f.sarah, f.sam);
    expect(f.whats(f.sam)).toEqual(["unmoved"]);
    // Nobody is under it, and she sings on.
    expect(holds(f.walter)).toBe(SONG);
  });

  it("before it leads them into what would hurt them they try again", async () => {
    f.sheet("sarah", { casting: { ability: "wis", level: 9, slots: [4, 3, 3, 2, 1], pact: null, dc: 15, attack: 7, spells: [{ name: "Spike Growth", per: 0, asLevel: 0 }] } } as never);
    await f.begin("open");
    f.put(f.walter, 14, 7);
    f.put(f.sam, 2, 7);
    f.put(f.sarah, 2, 14);
    sing(3, 15);
    f.until(f.sarah);
    // They are half way there by now, and the spikes are all around her.
    f.cast("Spike Growth", [], { area: { x: 14, y: 7 } }, f.sarah);
    f.until(f.walter);
    f.d20s(18);
    const from = f.lines().length;
    f.until(f.sam);
    expect(since(from)).toContain("The song leads Sam Calloway straight into Spike Growth.");
    expect(f.whats(f.sam)).toEqual(["unmoved"]);
    // The turn is theirs.
    expect(f.left(f.sam).actions).toBe(1);
    expect(fightNow(f.t.world, f.storyId)!.turn).toBe(f.sam);
  });

  it("and go in where they fail", async () => {
    f.sheet("sarah", { casting: { ability: "wis", level: 9, slots: [4, 3, 3, 2, 1], pact: null, dc: 15, attack: 7, spells: [{ name: "Spike Growth", per: 0, asLevel: 0 }] } } as never);
    await f.begin("open");
    f.put(f.walter, 14, 7);
    f.put(f.sam, 2, 7);
    f.put(f.sarah, 2, 14);
    sing(3, 15);
    f.until(f.sarah);
    f.cast("Spike Growth", [], { area: { x: 14, y: 7 } }, f.sarah);
    f.until(f.walter);
    f.until(f.sam);
    const hp = f.hp(f.sam);
    f.next();
    // Every step through the spikes cuts them, as it would on a walk of their own.
    expect(hp - f.hp(f.sam)).toBeGreaterThanOrEqual(8);
    expect(f.whats(f.sam)).toEqual(expect.arrayContaining(UNDER));
    // The turn that passed is taken back first, and then the walk with all it did.
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(f.hp(f.sam)).toBe(hp - 8);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(f.hp(f.sam)).toBe(hp);
  });

  it("ends for everybody with her Concentration: lost to a blow, or because she can act no longer", async () => {
    await f.begin();
    sing(3);
    f.until(f.sam);
    f.d20s(3);
    f.until(f.walter);
    expect(f.whats(f.sam)).toEqual(UNDER);
    // A blow, and the saving throw to keep it fails.
    f.d20s(2);
    giveCondition(f.t.world, { ...BOOK_CONDITIONS.find((c) => c.name === "Stunned")!, cause: "", target: "", how: "", strength: 1, seen: "open" }, { personId: f.walter, origin: "player", since: "" });
    f.next();
    expect(since(0)).toContain("Walter Brask can keep their mind on nothing now, and Luring Song ends.");
    expect(f.whats(f.sam)).toEqual([]);
    expect(f.whats(f.sarah)).toEqual([]);
    expect(holds(f.walter)).toBe("");
  });

  it("the app's own harpy sings, and then fights on with nobody asked a second time", async () => {
    await f.begin("open");
    f.put(f.walter, 14, 5);
    f.put(f.sam, 2, 5);
    f.put(f.sarah, 3, 7);
    f.until(f.walter);
    f.d20s(3);
    f.play();
    expect(holds(f.walter)).toBe(SONG);
    expect(f.whats(f.sarah)).toEqual(UNDER);
    f.until(f.walter);
    const from = f.lines().length;
    f.play();
    expect(since(from)).not.toContain("uses Luring Song");
    expect(since(from)).toContain("Claw");
  });

  it("is one thing to press, and reaches everybody by itself", async () => {
    await f.begin("open");
    f.until(f.walter);
    const view = usesView(f.t.world, f.storyId).flatMap((u) => u.actions).find((a) => a.name === SONG);
    expect(view).toMatchObject({ why: "", asks: [] });
  });
});

describe("whoever can act no longer holds no spell", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Hold Person", "Power Word Kill"]);
    f.sheet("sarah", { casting: { ability: "wis", level: 9, slots: [4, 3, 3], pact: null, dc: 15, attack: 7, spells: [{ name: "Bless", per: 0, asLevel: 0 }] } } as never);
  });
  afterEach(() => f.done());
  const holds = (who: number): string => castingNow(f.t.world, f.storyId, who).holding;

  it("is what the book says", () => {
    const said = book.sections.find((s) => s.id === "rules-glossary/rules-definitions/concentration");
    expect(plain(JSON.stringify(said))).toContain("Your Concentration ends if you have the Incapacitated condition or you die.");
  });

  it("a spell that holds its caster ends it, and taking that back brings it back", async () => {
    await f.begin();
    f.until(f.sarah);
    f.cast("Bless", [f.sarah, f.sam], {}, f.sarah);
    f.until(f.sam);
    f.d20s(2);
    f.cast("Hold Person", [f.sarah]);
    expect(f.whats(f.sarah)).toEqual(["paralyzed"]);
    expect(f.whats(f.sam)).toEqual([]);
    expect(holds(f.sarah)).toBe("");
    expect(f.last().text).toBe("Sarah can keep their mind on nothing now, and Bless ends.");
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(holds(f.sarah)).toBe("Bless");
    expect(f.whats(f.sam)).toEqual(["blessed"]);
  });

  it("so does a word that kills them", async () => {
    await f.begin();
    f.until(f.sarah);
    f.cast("Bless", [f.sarah, f.sam], {}, f.sarah);
    f.until(f.sam);
    f.cast("Power Word Kill", [f.sarah]);
    expect(holds(f.sarah)).toBe("");
    expect(f.whats(f.sam)).toEqual([]);
  });
});
