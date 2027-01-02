// A Ghost's Possession (docs/rulebook.md R276): how it goes into somebody's body, what it can do there, what gets at it,
// how the body is walked about, and what has it out again.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ACT_ID, actsOf } from "../../src/shared/rulebook-acts.ts";
import { standOf, wayTo, waysOf } from "../../src/shared/rulebook-board.ts";
import { givenWords, type Given } from "../../src/shared/rulebook-lasting.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { LEAVE } from "../../src/shared/rulebook-possess.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { boardNow, walkOf, walkWay } from "../../src/server/rulebook/board.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, hurtLines, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { sheetIn, sheetsIn } from "../../src/server/rulebook/shape.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const creatures = book.ofKind("creature") as CreatureEntry[];
const ghostEntry = creatures.find((x) => x.name === "Ghost")!;
const ghost = (): Sheet => sheetFromStatBlock(ghostEntry, book.entry(ghostEntry.id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };
const POSSESS = `${ACT_ID}Possession`;
const OUT = `${ACT_ID}${LEAVE}`;

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Fire Bolt", "Protection from Evil and Good", "Hold Person"])));
afterEach(() => f.done());

const given = (id: number): Given[] => lastingNow(f.t.world, f.storyId).filter((g) => g.personId === id);
const board = () => boardNow(f.t.world, f.storyId)!;
const at = (id: number) => (({ x, y }) => ({ x, y }))(standOf(board(), id)!);
const use = (action: string, more: Record<string, unknown> = {}, by = f.walter): string => {
  useFeature(f.t.world, f.storyId, { personId: by, action, ...more }, quiet);
  return f.last().text;
};
const button = (action: string, id = f.walter) => usesView(f.t.world, f.storyId).find((u) => u.personId === id)?.actions.find((a) => a.id === action);

/** Walter is the ghost; Sam and Sarah stand against it, Sarah right beside it. */
const begins = async (sarah: Record<string, unknown> = {}, rules: Record<string, unknown> = {}): Promise<void> => {
  const own = ghost();
  f.sheet("sam", { attacks: [blow("Longsword", 8)], vitals: vitals(400) });
  f.sheet("sarah", { scores: { str: 18, dex: 14, con: 16, int: 8, wis: 9, cha: 7 }, attacks: [blow("Longsword", 8)], vitals: vitals(60), ...sarah });
  f.sheet("walter", { ...own, vitals: { ...own.vitals!, hpMax: 200, initiative: 0 } });
  await f.begin("open", "dim", rules);
  f.put(f.walter, 4, 8);
  f.put(f.sarah, 5, 8);
  f.put(f.sam, 12, 8);
};
const possessed = async (sarah: Record<string, unknown> = {}): Promise<string> => {
  await begins(sarah);
  f.until(f.walter);
  return use(POSSESS, { target: f.sarah });
};

describe("what the book says", () => {
  it("is read whole", () => {
    const text = plain(book.entry(ghostEntry.id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => e.name.startsWith("Possession"))!.text);
    expect(text).toContain("The possession lasts until the body drops to 0 Hit Points or the ghost leaves as a Bonus Action.");
    const act = actsOf(ghost()).find((a) => a.name === "Possession")!;
    expect(act).toMatchObject({ seizes: true, immune: true, ability: "cha", dc: 13, damage: [], limit: { is: "recharge", from: 6 }, who: { is: "one", feet: 5, sees: true, kinds: ["Humanoid"] } });
    expect(act.yours).toBe("");
  });

  it("is read of nobody else", () => {
    const all = creatures.filter((c) => c.name !== "Ghost" && actsOf(sheetFromStatBlock(c, book.entry(c.id)!.statBlock!).sheet as Sheet).some((a) => a.seizes));
    expect(all).toEqual([]);
  });
});

describe("going into somebody", () => {
  it("has their body, and is gone from the map", async () => {
    const said = await possessed();
    expect(said).toContain("Walter Brask goes into Sarah and is gone from sight.");
    expect(given(f.sarah).map((g) => g.what).sort()).toEqual(["incapacitated", "possessed"]);
    const g = given(f.sarah).find((x) => x.what === "possessed")!;
    expect(givenWords(g)).toBe("Walter Brask is inside Sarah and has their body until it is ended.");
    expect(givenShort(g)).toBe("possessed by Walter Brask");
    expect(board().stands.map((s) => s.personId)).not.toContain(f.walter);
    expect(at(f.walter)).toEqual({ x: 5, y: 8 });
  });

  it("leaves whoever saves alone, and for a day", async () => {
    await begins();
    f.until(f.walter);
    f.d20s(19);
    expect(use(POSSESS, { target: f.sarah })).toContain("Sarah withstands it.");
    expect(given(f.sarah).map((g) => g.what)).toEqual(["unmoved"]);
    f.dies(6);
    f.next();
    f.until(f.walter);
    expect(button(POSSESS)!.asks.flatMap((a) => ("people" in a ? (a.people as { personId: number }[]) : []))).toEqual([]);
    expect(() => use(POSSESS, { target: f.sarah })).toThrow("has withstood Possession already");
  });

  it("is for a Humanoid", async () => {
    await begins({ kind: "Beast" });
    f.until(f.walter);
    expect(() => use(POSSESS, { target: f.sarah })).toThrow("Possession is for a Humanoid, and Sarah is none.");
  });

  it("does nothing to somebody under Protection from Evil and Good", async () => {
    await begins();
    f.until(f.sam);
    f.put(f.sam, 5, 9);
    f.cast("Protection from Evil and Good", [f.sarah], { kinds: ["Undead"] });
    f.until(f.walter);
    expect(use(POSSESS, { target: f.sarah })).toContain("Sarah cannot be Possessed");
    expect(given(f.sarah).map((g) => g.what)).not.toContain("possessed");
  });
});

describe("while it is in there", () => {
  it("is got at by nothing, and the body is", async () => {
    await possessed();
    f.next();
    f.until(f.sam);
    f.put(f.sam, 6, 8);
    expect(() => f.hit(f.sam, f.walter, "Longsword")).toThrow("Walter Brask is inside Sarah, and nothing gets at it there but what is meant for the Undead.");
    expect(() => f.cast("Fire Bolt", [f.walter])).toThrow("Walter Brask is inside Sarah");
    f.hit(f.sam, f.sarah, "Longsword");
    expect(f.hp(f.sarah)).toBeLessThan(60);
    expect(f.hp(f.walter)).toBe(200);
  });

  it("has the body's Speed and its three scores, and keeps the rest", async () => {
    const own = ghost();
    await possessed();
    for (const s of [sheetIn(f.t.world, f.storyId, f.walter), sheetsIn(f.t.world, f.storyId)[f.walter]!]) {
      expect(s.scores).toEqual({ ...own.scores, str: 18, dex: 14, con: 16 });
      expect(s.attacks).toEqual(own.attacks);
    }
    expect(own.vitals!.fly).toBeTruthy();
    const v = vitalsNow(f.t.world, f.storyId, f.walter);
    expect([v.speed, v.fly, v.hpMax, v.ac]).toEqual([30, undefined, 200, own.vitals!.ac]);
  });

  it("walks the body about, which no friend of theirs strikes at, and the body goes nowhere by itself", async () => {
    await begins();
    f.put(f.sam, 6, 9);
    f.until(f.walter);
    use(POSSESS, { target: f.sarah });
    const view = walkOf(f.t.world, f.storyId, f.walter)!;
    expect([view.cannot, view.feet, view.strikers]).toEqual(["", 30, []]);
    const v = walkOf(f.t.world, f.storyId, f.walter)!;
    walkWay(f.t.world, f.storyId, f.walter, wayTo(waysOf(board().ground, v, v.feet), v, { x: 1, y: 8 })!);
    expect(f.last().text).toBe("Sarah's body, with Walter Brask in it, walks 20 feet.");
    expect(at(f.sarah)).toEqual({ x: 1, y: 8 });
    expect(at(f.walter)).toEqual({ x: 1, y: 8 });
    expect(turnLeftNow(f.t.world, f.storyId, f.walter)!.left.feet).toBe(20);
    f.next();
    f.until(f.sarah);
    expect(walkOf(f.t.world, f.storyId, f.sarah)!.cannot).toBe("Walter Brask has Sarah's body, and it goes where Walter Brask wants.");
    expect(() => f.hit(f.sarah, f.sam, "Longsword")).toThrow();
  });

  it("strikes from where the body stands, and has nothing to show", async () => {
    await begins();
    f.put(f.sam, 6, 8);
    f.until(f.walter);
    use(POSSESS, { target: f.sarah });
    f.next();
    f.until(f.walter);
    expect(() => use(`${ACT_ID}Horrific Visage`, { targets: [f.sam] })).toThrow("Walter Brask is inside Sarah, and nobody sees it there.");
    expect(button(`${ACT_ID}Horrific Visage`)!.why).toContain("nobody sees it there");
    const was = f.hp(f.sam);
    f.hit(f.walter, f.sam, ghost().attacks![0]!.name);
    expect(f.hp(f.sam)).toBeLessThan(was);
  });

  it("does nothing with a body that cannot move, and can leave it", async () => {
    await begins();
    f.put(f.sam, 6, 8);
    f.until(f.walter);
    use(POSSESS, { target: f.sarah });
    f.next();
    f.until(f.sam);
    f.cast("Hold Person", [f.sarah]);
    expect(given(f.sarah).map((g) => g.what)).toContain("paralyzed");
    f.until(f.walter);
    expect(() => f.hit(f.walter, f.sam, ghost().attacks![0]!.name)).toThrow("Paralyzed: Sarah's body cannot move, and all Walter Brask can do is leave it.");
    expect(vitalsNow(f.t.world, f.storyId, f.walter).speed).toBe(0);
    expect(use(OUT)).toContain("Walter Brask comes out of Sarah");
  });

  it("goes nowhere else before it has left them", async () => {
    await possessed();
    f.next();
    f.until(f.walter);
    expect(() => f.cast("Etherealness", [], {}, f.walter)).toThrow("Walter Brask is inside Sarah, and leaves that body first.");
  });

  it("is turned as any Undead is", async () => {
    await begins();
    f.sheet("sam", { character: { cls: "class:cleric", level: 3 }, attacks: [blow("Longsword", 8)], vitals: vitals(400) });
    await f.begin("open", "dim");
    f.put(f.walter, 4, 8);
    f.put(f.sarah, 5, 8);
    f.put(f.sam, 7, 8);
    f.until(f.walter);
    use(POSSESS, { target: f.sarah });
    f.next();
    f.until(f.sam);
    expect(JSON.stringify(button("turn-undead", f.sam))).not.toContain("is inside Sarah");
    f.d20s(2);
    use("turn-undead", { targets: [f.walter] }, f.sam);
    expect(given(f.walter).map((g) => g.what)).toContain("incapacitated");
    // Turned is no blow: it stays where it is.
    expect(given(f.sarah).map((g) => g.what)).toContain("possessed");
  });
});

describe("getting out", () => {
  it("takes a Bonus Action, and sets it down beside them", async () => {
    await possessed();
    expect(button(OUT)).toMatchObject({ takes: "bonus", why: "" });
    expect(use(OUT)).toBe("Special action. Walter Brask comes out of Sarah, who has their own body again.");
    expect(given(f.sarah).map((g) => g.what)).toEqual(["unmoved"]);
    expect(button(OUT)).toBeUndefined();
    const [me, them] = [board().stands.find((s) => s.personId === f.walter)!, at(f.sarah)];
    expect(Math.max(Math.abs(me.x - them.x), Math.abs(me.y - them.y))).toBe(1);
    expect(sheetIn(f.t.world, f.storyId, f.walter).scores).toEqual(ghost().scores);
    expect(vitalsNow(f.t.world, f.storyId, f.walter).fly).toBeTruthy();
  });

  it("comes of itself as the body drops to 0 Hit Points", async () => {
    await possessed({ vitals: vitals(60, { deathSaves: true }) });
    changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "damage", amount: 60, kind: "Fire" }, quiet);
    expect(f.last().text).toContain("Sarah's body can carry Walter Brask no longer, and Walter Brask comes out of it.");
    expect(given(f.sarah).map((g) => g.what)).not.toContain("possessed");
    expect(board().stands.map((s) => s.personId)).toContain(f.walter);
    expect(standingIn(f.t.world, f.storyId, f.sarah).standing.state).toBe("dying");
  });

  it("waits for its own turn in a body that was knocked out, which has a Hit Point left", async () => {
    await possessed();
    f.next();
    f.until(f.sam);
    f.put(f.sam, 6, 8);
    changeHitPoints(f.t.world, f.storyId, { personId: f.sarah, action: "damage", amount: 58, kind: "Fire" }, quiet);
    attackWith(f.t.world, f.storyId, { personId: f.sam, targetId: f.sarah, attack: "Longsword", how: "melee", knockOut: true }, quiet);
    expect(standingIn(f.t.world, f.storyId, f.sarah).standing).toMatchObject({ state: "out", hp: 1 });
    expect(given(f.sarah).map((g) => g.what)).toContain("possessed");
    f.until(f.walter);
    expect(() => f.hit(f.walter, f.sam, ghost().attacks![0]!.name)).toThrow("all Walter Brask can do is leave it");
    f.play();
    expect(f.lines().map((l) => l.text).join("\n")).toContain("Walter Brask comes out of Sarah");
    expect(given(f.sarah).map((g) => g.what)).not.toContain("possessed");
  });
});

describe("past the fight", () => {
  it("goes on until it leaves, and the narrator is told", async () => {
    await possessed();
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect(given(f.sarah).map((g) => g.what).sort()).toEqual(["incapacitated", "possessed"]);
    expect(hurtLines(f.t.world, f.storyId)).toContain("Sarah: Walter Brask is inside them and has their body");
    expect(use(OUT)).toContain("Walter Brask comes out of Sarah");
    expect(given(f.sarah).map((g) => g.what)).toEqual(["unmoved"]);
    expect(hurtLines(f.t.world, f.storyId)).not.toContain("has their body");
  });
});

describe("before the next fight", () => {
  it("is in their body on its map as well", async () => {
    await possessed();
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    fightDo(f.t.world, f.storyId, { do: "start", ground: "open", fighters: [f.sam, f.sarah, f.walter].map((personId) => ({ personId, side: personId === f.walter ? "against" : "with", surprised: false })) }, quiet);
    expect(given(f.sarah).filter((g) => g.what === "possessed")).toHaveLength(1);
    expect(board().stands.map((s) => s.personId)).not.toContain(f.walter);
    expect(at(f.walter)).toEqual(at(f.sarah));
    f.until(f.walter);
    expect(use(OUT)).toContain("Walter Brask comes out of Sarah");
    expect(board().stands.map((s) => s.personId)).toContain(f.walter);
  });
});

describe("as the app plays it", () => {
  it("goes into somebody before it strikes, and strikes their friends", async () => {
    await begins();
    f.put(f.sam, 7, 8);
    f.sheet("sam", { kind: "Beast", attacks: [blow("Longsword", 8)], vitals: vitals(400) });
    f.until(f.walter);
    f.play();
    expect(given(f.sarah).map((g) => g.what)).toContain("possessed");
    f.until(f.walter);
    const was = f.hp(f.sam);
    f.play();
    expect(f.hp(f.sam)).toBeLessThan(was);
    expect(f.hp(f.sarah)).toBe(60);
    expect(given(f.sarah).map((g) => g.what)).toContain("possessed");
  });

  it("has a friend knock them out, and never kill them", async () => {
    await begins({ vitals: vitals(60), attacks: [blow("Longsword", 8)] });
    f.sheet("sam", { attacks: [blow("Longsword", 8)], vitals: vitals(2) });
    await f.begin("open", "dim");
    f.put(f.walter, 4, 8);
    f.put(f.sam, 5, 8);
    f.put(f.sarah, 6, 8);
    f.until(f.walter);
    use(POSSESS, { target: f.sam });
    expect(given(f.sam).map((g) => g.what)).toContain("possessed");
    f.next();
    f.until(f.sarah);
    f.play();
    expect(standingIn(f.t.world, f.storyId, f.sam).standing).toMatchObject({ state: "out", hp: 1 });
  });
});
