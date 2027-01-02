// A Roper (docs/rulebook.md R273): it holds as many as it has tentacles, whoever it holds is poisoned for as long, a
// tentacle can be struck off and grows back as its next turn begins, and it reels in everybody it has hold of.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { usesOf } from "../../src/shared/rulebook-acts.ts";
import { riderDone } from "../../src/shared/rulebook-grapple.ts";
import { givenWords } from "../../src/shared/rulebook-lasting.ts";
import { holds, readMultiattack } from "../../src/shared/rulebook-multiattack.ts";
import { rushesOf } from "../../src/shared/rulebook-rushes.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { cutPress, webOn } from "../../src/shared/rulebook-web.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { limbsCut } from "../../src/server/rulebook/web.ts";
import { usesView, useFeature } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const creatures = book.ofKind("creature") as CreatureEntry[];
const named = (name: string): CreatureEntry => creatures.find((x) => x.name === name)!;
const sheetOf = (name: string): Sheet => sheetFromStatBlock(named(name), book.entry(named(name).id)!.statBlock!).sheet as Sheet;
const printed = (name: string, entry: string): string => plain(book.entry(named(name).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(entry))!.text);
const roper = sheetOf("Roper");
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Fire Bolt"])));
afterEach(() => f.done());

const on = (id: number): string[] => lastingNow(f.t.world, f.storyId).filter((g) => g.personId === id).map((g) => g.what as string).sort();
const at = (id: number): { x: number; y: number } => (({ x, y }) => ({ x, y }))(boardNow(f.t.world, f.storyId)!.stands.find((s) => s.personId === id)!);
const begins = async (): Promise<void> => {
  f.sheet("sam", { attacks: [blow("Longsword", 8)], vitals: vitals(400) });
  f.sheet("sarah", { attacks: [blow("Longsword", 8)], vitals: vitals(400) });
  f.sheet("walter", { ...roper, vitals: { ...roper.vitals!, initiative: 0 } });
  await f.begin("open", "sun");
  f.put(f.walter, 2, 8, "large");
  f.put(f.sam, 10, 8);
  f.put(f.sarah, 10, 10);
};

/** A blow that takes off so much at once. */
const big = (name: string, plus: number, kind: NonNullable<Parameters<typeof blow>[2]> = "Slashing"): ReturnType<typeof blow> => ({ ...blow(name, 6, kind), damage: [{ count: 1, sides: 6, plus, kind }] }) as ReturnType<typeof blow>;
const held = (by = f.walter): number[] => lastingNow(f.t.world, f.storyId).filter((g) => g.what === "grappled" && g.by === by).map((g) => g.personId);
const cut = (who: number, whom = who): string => {
  grab(f.t.world, f.storyId, { personId: who, targetId: whom, does: "cut" }, quiet);
  return f.last().text;
};

describe("what the book says", () => {
  it("a tentacle holds and poisons, can be struck off, and there are six", () => {
    expect(printed("Roper", "Tentacle")).toBe(
      "Melee Attack Roll: +7, reach 60 ft. Hit: The target has the Grappled condition (escape DC 14) from one of six tentacles, and the target has the Poisoned condition until the grapple ends. The tentacle can be damaged, freeing a creature it has Grappled when destroyed (AC 20, HP 10, Immunity to Poison and Psychic damage). Damaging the tentacle deals no damage to the roper, and a destroyed tentacle regrows at the start of the roper's next turn.",
    );
    const read = riderDone(roper.attacks!.find((a) => a.name === "Tentacle")!.rider)!;
    expect(read.left).toBe("");
    expect(read.does).toEqual({ what: "grappled", escape: 14, most: 6, also: "poisoned", limb: { name: "tentacle", ac: 20, hp: 10, immune: ["Poison", "Psychic"] } });
  });

  it("Reel is an action of its Multiattack, and draws in everybody it holds", () => {
    expect(printed("Roper", "Multiattack")).toBe("The roper makes two Tentacle attacks, uses Reel, and makes two Bite attacks.");
    expect(printed("Roper", "Reel")).toBe("The roper pulls each creature Grappled by it up to 30 feet straight toward it.");
    expect(rushesOf(roper).map((r) => [r.name, r.does])).toEqual([["Reel", { is: "hauls", feet: 30 }]]);
    expect(readMultiattack(roper.multiattack, roper.attacks ?? [], usesOf(roper)).some((c) => holds([c], ["Tentacle", "Tentacle", "Reel", "Bite", "Bite"]))).toBe(true);
  });

  it("a Kraken has ten tentacles and a Roc two talons, and both hold whoever they have Restrained", () => {
    const of = (name: string, attack: string) => riderDone(sheetOf(name).attacks!.find((a) => a.name === attack)!.rider)!.does;
    expect(printed("Kraken", "Tentacle")).toContain("from one of ten tentacles, and it has the Restrained condition until the grapple ends.");
    expect(of("Kraken", "Tentacle")).toMatchObject({ most: 10, restrained: true });
    expect(printed("Roc", "Talons")).toContain("from both talons, and it has the Restrained condition until the grapple ends.");
    expect(of("Roc", "Talons")).toMatchObject({ most: 1, restrained: true });
  });
});

describe("in a fight", () => {
  it("holds two at once, poisons both, and getting out of the grip ends the poison", async () => {
    await begins();
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Tentacle");
    expect(f.last().text).toContain("has hold of Sam Calloway, who cannot move away and is poisoned for as long.");
    f.hit(f.walter, f.sarah, "Tentacle");
    expect(held().sort()).toEqual([f.sam, f.sarah].sort());
    expect([on(f.sam), on(f.sarah)]).toEqual([["grappled", "poisoned"], ["grappled", "poisoned"]]);
    f.until(f.sam);
    f.d20s(20, 20);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.walter, does: "escape" }, quiet);
    expect(on(f.sam)).toEqual([]);
    expect(on(f.sarah)).toEqual(["grappled", "poisoned"]);
    f.takeBack();
    expect(on(f.sam)).toEqual(["grappled", "poisoned"]);
  });

  it("a tentacle is struck at by itself: it has 10 Hit Points, is harmed by no poison, and lets go when it is gone", async () => {
    await begins();
    f.sheet("sam", { attacks: [big("Axe", 5), big("Venom", 90, "Poison")], vitals: vitals(400) });
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Tentacle");
    const roperHp = f.hp(f.walter);
    f.until(f.sam);
    const view = usesView(f.t.world, f.storyId);
    expect(Array.isArray(view)).toBe(true);
    const on1 = webOn(lastingNow(f.t.world, f.storyId), f.sam)!;
    expect(cutPress(on1.web)).toBe("Strike the tentacle");
    expect(cutPress(on1.web, "Sam Calloway")).toBe("Strike the tentacle that holds Sam Calloway");
    expect(givenShort(on1)).toBe("held, tentacle 10 HP");
    expect(givenWords(on1)).toContain("The tentacle that holds them can be struck at by itself (Armor Class 20, 10 Hit Points).");
    expect(() => grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sam, does: "cut", attack: "Venom" }, quiet)).toThrow("Venom does the tentacle no harm.");
    f.d20s(19, 19);
    expect(cut(f.sam)).toContain("strikes at the tentacle that holds them with Axe");
    expect(f.last().text).toContain("The tentacle holds still, with 3 Hit Points left.");
    expect(on(f.sam)).toEqual(["grappled", "poisoned"]);
    expect(f.hp(f.walter)).toBe(roperHp);
    // Poisoned: the lower of two counts. Being Grappled is no hindrance: the tentacle is the grappler's own.
    expect(f.last().text).toContain("the lower counts");
    expect(f.last().dice.use!.notes).toContain("Poisoned: Disadvantage on their attacks.");
    expect(f.last().dice.use!.notes!.join(" ")).not.toContain("Grappled");
    f.until(f.sam);
  });

  it("a friend beside them strikes it off, and it is gone until the roper's next turn begins", async () => {
    await begins();
    f.sheet("sarah", { attacks: [big("Axe", 20)], vitals: vitals(400) });
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Tentacle");
    f.until(f.sam);
    f.put(f.sarah, 10, 9);
    f.until(f.sarah);
    expect(limbsCut(f.t.world, f.storyId, f.walter)).toBe(0);
    f.d20s(19);
    expect(cut(f.sarah, f.sam)).toContain("and the tentacle comes apart. Sam Calloway is free of it.");
    expect(on(f.sam)).toEqual([]);
    expect(limbsCut(f.t.world, f.storyId, f.walter)).toBe(1);
    f.until(f.walter);
    expect(limbsCut(f.t.world, f.storyId, f.walter)).toBe(0);
  });

  it("the narrator is told that the tentacle can be struck off, and of no web", async () => {
    await begins();
    f.sheet("sam", { attacks: [big("Axe", 20)], vitals: vitals(400) });
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Tentacle");
    f.until(f.sam);
    await tellInFight(f.t.app, f.t.world, f.storyId, { text: "I shout for help." }, quiet);
    expect(standinHeard.at(-1)!.all).toMatch(/Held by a tentacle that can be struck off by itself\./);
    expect(standinHeard.at(-1)!.all).not.toContain("Stuck fast in a web, and");
  });

  it("Reel is part of its Multiattack, moves everybody it holds, and is no use with nobody held", async () => {
    await begins();
    f.until(f.walter);
    const reel = () => usesView(f.t.world, f.storyId).find((u) => u.personId === f.walter)!.actions.find((a) => a.name === "Reel")!;
    expect(reel()).toMatchObject({ takes: "action", costs: "", asks: [], why: "They have hold of nobody." });
    f.hit(f.walter, f.sam, "Tentacle");
    f.hit(f.walter, f.sarah, "Tentacle");
    expect(reel().why).toBe("");
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: reel().id }, quiet);
    expect(f.last().text).toBe("Special action. Walter Brask uses Reel. Walter Brask pulls Sam Calloway and Sarah up to 30 feet closer.");
    expect([at(f.sam).x, at(f.sarah).x]).toEqual([4, 4]);
    f.hit(f.walter, f.sam, "Bite");
    f.hit(f.walter, f.sam, "Bite");
    expect(reel().why).not.toBe("");
    expect(f.left(f.walter).actions).toBe(0);
  });
});

describe("by itself", () => {
  it("takes hold, reels in and bites, and reaches for whoever it has not got yet", async () => {
    await begins();
    f.until(f.walter);
    const from = f.lines().length;
    f.play();
    const did = f.lines().slice(from).flatMap((l) => (l.dice.attack?.personId === f.walter ? [`${l.dice.attack.name} ${l.dice.attack.targetId === f.sam ? "Sam" : "Sarah"}`] : l.dice.use?.personId === f.walter ? [l.dice.use.name] : []));
    expect(did).toEqual(["Tentacle Sam", "Reel", "Bite Sam", "Bite Sam", "Tentacle Sarah"]);
    f.until(f.walter);
    f.play();
    expect(f.lines().slice(-4).map((l) => l.text).join("\n")).toContain("pulls Sam Calloway and Sarah up to 30 feet closer.");
    expect(held().sort()).toEqual([f.sam, f.sarah].sort());
  });
});
