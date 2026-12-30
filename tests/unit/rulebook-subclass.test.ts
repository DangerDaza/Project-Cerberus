// A world's own subclasses (docs/rulebook.md R63): the file and its strict reader, what one puts on a sheet, and
// each thing it can do, played in a story. The subclasses here are made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { AttackRoll } from "../../src/shared/rulebook-attack.ts";
import { classStateOf } from "../../src/shared/rulebook-classes.ts";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import { numOf, readPath, readSubclass, readSubclassFile, subclassFile, subclassFileName, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import { heldPicks, pathAsks, pathOpen } from "../../src/shared/rulebook-subpath.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, countedConditions, keptSheets, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { importSubclasses, ownSubclasses, removeSubclass } from "../../src/server/rulebook/subclasses.ts";
import { usesNow, vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { inkThief, reedCaptain } from "../helpers/subclass.ts";

const changed = (change: (s: OwnSubclass & Record<string, unknown>) => void): unknown => {
  const s = structuredClone(reedCaptain) as OwnSubclass & Record<string, unknown>;
  change(s);
  return s;
};
const wrong = (change: Parameters<typeof changed>[0]): string => readSubclass(changed(change)).error ?? "nothing was said";

describe("a subclass file", () => {
  it("comes back from a file as it went in", () => {
    for (const s of [reedCaptain, inkThief]) {
      expect(readSubclass(s)).toEqual({ subclass: s });
      expect(readSubclassFile(subclassFile(s))).toEqual({ subclass: s });
      expect(readSubclassFile(`\uFEFF${subclassFile(s)}`).subclass).toEqual(s);
    }
    expect(subclassFileName(reedCaptain)).toBe("reed-captain.cerberus-subclass.json");
  });

  it("is refused with a reason when it is something else", () => {
    expect(readSubclassFile("hello").error).toContain("could not be read");
    expect(readSubclassFile("[]").error).toBe("That file is not a Cerberus subclass.");
    expect(readSubclassFile(JSON.stringify({ kind: "cerberus-subclass", format: 2, subclass: reedCaptain })).error).toContain("newer Cerberus");
    expect(readSubclassFile(" ".repeat(200_001)).error).toContain("too large");
  });

  it("holds nothing the app does not know, and says where", () => {
    expect(wrong((s) => (s.script = "alert(1)"))).toContain('"script" is not something the app knows');
    expect(wrong((s) => ((s.features[0]!.uses![0] as unknown as Record<string, unknown>).run = "x"))).toContain('"run" is not something');
    expect(wrong((s) => (s.features[0]!.uses![0]!.does = "win" as never))).toContain('"win" should be one of');
    expect(wrong((s) => (s.features[0]!.hits![0]!.roll = { count: 1, sides: 7 }))).toContain("a die has 4, 6, 8");
    expect(wrong((s) => (s.features[0]!.hits![0]!.roll = { count: 900, sides: 6 }))).toContain("whole number");
    expect(wrong((s) => (s.features[0]!.counts![0]!.max = { level: Number.NaN }))).toContain("above 0");
    expect(wrong((s) => (s.features[0]!.level = 1))).toContain("from 3 to 20");
    expect(wrong((s) => (s.id = "Reed Captain"))).toContain("small letters");
    expect(wrong((s) => (s.features = []))).toContain("no features");
  });

  it("holds together: what one part names is there in another", () => {
    expect(wrong((s) => (s.features[0]!.uses![0]!.cost = { id: "focus", by: 1 }))).toContain('nothing called "focus" is counted');
    expect(wrong((s) => (s.features[0]!.uses![0]!.pick = "knack:sing"))).toContain("there is none");
    expect(wrong((s) => (s.features[0]!.uses![0]!.on = "rage"))).toContain("nothing begins that");
    expect(wrong((s) => (s.features[0]!.counts![0]!.id = "rage"))).toContain("counted by a class already");
    expect(wrong((s) => (s.features[0]!.uses![1]!.id = "fend"))).toContain('have the id "fend"');
    expect(wrong((s) => delete s.features[0]!.hits![1]!.roll)).toContain("adds dice");
  });

  it("works a number out by level and score", () => {
    const at = (level: number) => ({ level, proficiency: 3, scores: { str: 16, dex: 8, con: 10, int: 10, wis: 10, cha: 10 } });
    expect(numOf({ steps: [[3, 4], [7, 5]] }, at(2))).toBe(0);
    expect(numOf({ steps: [[3, 4], [7, 5]] }, at(8))).toBe(5);
    expect(numOf({ mod: ["dex", "str"] }, at(3))).toBe(3);
    expect(numOf({ mod: ["dex"], least: 1 }, at(3))).toBe(1);
    expect(numOf({ sum: [{ level: 0.5 }, { proficiency: 2 }, 1] }, at(7))).toBe(10);
  });

  it("reads what someone took, and nothing that is not in that shape", () => {
    expect(readPath({ id: "reed-captain", picks: { knack: ["hook", "hook", 4], "Bad Id": ["x"] } })).toEqual({ id: "reed-captain", picks: { knack: ["hook"] } });
    expect(readPath({ id: "../x" })).toBeUndefined();
    expect(readPath("reed-captain")).toBeUndefined();
  });
});

describe("in a world", () => {
  let t: TestApp;
  let api: Hono;
  const kept = { ...bookDice };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
    importSubclasses(t.world, [reedCaptain, inkThief].map((s) => ({ name: s.id, text: subclassFile(s) })));
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const scores = { str: 16, dex: 12, con: 14, int: 14, wis: 10, cha: 10 };
  const vitals = (hpMax: number, initiative: number, ac = 10) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const blow = (name: string, sides: number, more: Record<string, unknown> = {}) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides, plus: 3, kind: "Slashing" }], rider: "", ...more });
  const captain = (level = 3, picks: Record<string, string[]> = { knack: ["hook", "true"], "skills-0": ["nature"], "tools-0": [] }, foe = 10): void => {
    setSheet(t.world, sam(), { scores, proficiency: 2, vitals: vitals(40, 9), attacks: [blow("Longsword", 8), blow("Longbow", 8, { reach: "ranged", span: "range 150/600 ft." })], character: { cls: "class:fighter", level, species: null, background: null, choices: null, path: { id: "reed-captain", picks } } } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40, 5), attacks: [blow("Staff", 6)] } as never);
    setSheet(t.world, walter(), { vitals: vitals(200, 1, foe), attacks: [blow("Fists", 4)] } as never);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const line = (storyId: number, back = 1): DiceRoll => state(storyId).messages.at(-back)!.dice!;
  const quiet = (): Promise<number> => startStory(t, ["Sarah", "Walter Brask"]);
  const brawl = async (): Promise<number> => {
    const storyId = await quiet();
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number, times = 1): void => {
    for (let i = 0; i < times; i++) fightDo(t.world, storyId, { do: "next" }, { writing: false });
  };
  const strike = (storyId: number, extras: string[] = [], more: Record<string, unknown> = {}): AttackRoll =>
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Longsword", extras, ...more }, { writing: false }).attack!;
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action: `own-${action}`, ...more }, { writing: false });
  const sparks = (storyId: number): number => {
    const now = usesNow(t.world, storyId, sam())!;
    return now.resources.find((r) => r.id === "own-sparks")!.max - (now.state.spent["own-sparks"] ?? 0);
  };
  const standing = (storyId: number, who: number) => standingIn(t.world, storyId, who).standing;
  const conditions = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name);

  describe("bringing files in", () => {
    const put = (files: unknown) => () => importSubclasses(t.world, files);
    it("keeps all of them or none, takes the place of one it has, and says which", () => {
      expect(ownSubclasses(t.world).map((s) => s.id)).toEqual(["reed-captain", "ink-thief"]);
      const other = { ...reedCaptain, id: "reed-boatswain", name: "Reed Boatswain" };
      expect(put([{ name: "a.json", text: subclassFile(other) }, { name: "b.json", text: "{}" }])).toThrow("b.json: That file is not a Cerberus subclass.");
      expect(ownSubclasses(t.world)).toHaveLength(2);
      expect(put([{ name: "a.json", text: subclassFile(other) }, { name: "b.json", text: subclassFile({ ...inkThief, about: "New words." }) }])()).toEqual({ added: ["Reed Boatswain"], replaced: ["Ink Thief"] });
      expect(ownSubclasses(t.world).find((s) => s.id === "ink-thief")!.about).toBe("New words.");
      expect(put([{ name: "a.json", text: subclassFile(other) }, { name: "b.json", text: subclassFile(other) }])).toThrow("another of these files");
      expect(put([{ name: "c.json", text: subclassFile({ ...inkThief, casting: { ...inkThief.casting!, with: ["Wish Harder"] } }) }])).toThrow('"Wish Harder" is neither a spell of the rule book');
      expect(put([])).toThrow("one to sixty");
    });

    it("goes by its addresses, and the page is told of them", async () => {
      const base = `/api/worlds/${t.worlds.ids()[0]!}/rulebook`;
      const send = async (method: string, path: string, body?: unknown) => {
        const r = await api.request(path, { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return { status: r.status, json: (await r.json()) as RulebookWorldView & { error?: string } };
      };
      expect((await send("GET", base)).json.subclasses.map((s) => s.name)).toEqual(["Reed Captain", "Ink Thief"]);
      expect((await send("DELETE", `${base}/subclasses/ink-thief`)).json.subclasses).toHaveLength(1);
      expect((await send("DELETE", `${base}/subclasses/ink-thief`)).status).toBe(404);
      expect((await send("POST", `${base}/subclasses`, { files: [{ name: "x", text: "nope" }] })).status).toBe(400);
      expect((await send("POST", `${base}/subclasses`, { files: [{ name: "x", text: subclassFile(inkThief) }] })).json.subclasses).toHaveLength(2);
    });

    it("leaves the sheet's own numbers alone when one goes, and gives everything back when it comes again", () => {
      captain();
      expect(sheetOf(t.world, sam()).vitals!.hpMax).toBe(43);
      removeSubclass(t.world, "reed-captain");
      expect(sheetOf(t.world, sam()).vitals!.hpMax).toBe(40);
      expect(keptSheets(t.world)[sam()]!.character!.path!.id).toBe("reed-captain");
      importSubclasses(t.world, [{ name: "a", text: subclassFile(reedCaptain) }]);
      expect(sheetOf(t.world, sam()).vitals!.hpMax).toBe(43);
    });
  });

  describe("on a sheet", () => {
    it("asks for its choices, as many as the level allows", () => {
      const sheet = (level: number) => ({ scores, proficiency: 2, character: { cls: "class:fighter", level, species: null, background: null, choices: null } }) as never;
      expect(pathAsks(reedCaptain, sheet(2))).toEqual([]);
      expect(pathAsks(reedCaptain, sheet(3)).map((a) => [a.id, a.count, a.options.length > 0])).toEqual([["knack", 2, true], ["skills-0", 1, true], ["tools-0", 1, true]]);
      expect(pathAsks(reedCaptain, sheet(9))[0]!.count).toBe(3);
      expect(heldPicks(reedCaptain, sheet(3), { knack: ["hook", "sing", "true", "wake"], "skills-0": ["arcana"] })).toEqual({ knack: ["hook", "true"] });
      expect(pathOpen(reedCaptain, sheet(3))).toHaveLength(3);
    });

    it("gives what it gives from the level that brings it, and nothing of it is written down", () => {
      captain(3);
      const at3 = sheetOf(t.world, sam());
      expect(at3.vitals).toMatchObject({ hpMax: 43, speed: 35, initiative: 10, resist: ["Poison"] });
      expect(at3.skills).toEqual(["nature"]);
      expect(at3.saves).not.toContain("wis");
      expect(keptSheets(t.world)[sam()]!.vitals).toMatchObject({ hpMax: 40, speed: 30 });
      captain(9);
      expect(sheetOf(t.world, sam()).saves).toContain("wis");
      captain(2);
      expect(sheetOf(t.world, sam()).vitals!.hpMax).toBe(40);
    });

    it("stands in the place of the one the book prints", () => {
      captain(3);
      const cls = classStateOf(sheetOf(t.world, sam()))!;
      expect(cls.own!.id).toBe("reed-captain");
      expect(cls.picks!["own-knack"]).toEqual(["hook", "true"]);
    });

    it("gives a class without spells a third of a caster's", () => {
      setSheet(t.world, sam(), { scores, vitals: vitals(20, 1), attacks: [], character: { cls: "class:rogue", level: 7, species: null, background: null, choices: null, path: { id: "ink-thief", picks: { cantrips: ["Fire Bolt", "Sacred Flame", "Mage Hand"], spells: ["Shield", "Misty Step", "Fireball"] } } } } as never);
      const casting = sheetOf(t.world, sam()).casting!;
      expect(casting.slots.slice(0, 3)).toEqual([4, 2, 0]);
      expect(casting.ability).toBe("int");
      // No Cleric's cantrip, and nothing of a level they have no slot for.
      expect(casting.spells.map((s) => s.name).sort()).toEqual(["Fire Bolt", "Fog Cloud", "Mage Hand", "Misty Step", "Shield"]);
    });
  });

  describe("with an attack", () => {
    it("adds its dice to a hit and has them saved against, and is paid for only on a hit", async () => {
      captain();
      const storyId = await brawl();
      bookDice.d20 = () => 1;
      const miss = strike(storyId, ["own-hook"]);
      expect(miss.hit).toBe(false);
      expect(sparks(storyId)).toBe(3);
      next(storyId, 3);
      bookDice.d20 = () => 9;
      const before = standing(storyId, walter()).hp;
      const hit = strike(storyId, ["own-hook"]);
      expect(hit.damage.map((d) => [d.dice, d.kind])).toEqual([[[4], "Slashing"], [[4], "Slashing"]]);
      expect(before - standing(storyId, walter()).hp).toBe(11);
      expect(sparks(storyId)).toBe(2);
      // DC 8 + 2 + 3, against a 9 and Walter's plain Strength.
      expect(line(storyId).own![0]!.done[0]!.save).toMatchObject({ dc: 13, success: false });
      expect(state(storyId).messages.at(-1)!.text).toContain("Walter Brask is pulled off their feet.");
      expect(conditions(storyId, walter()).map((c) => c.toLowerCase())).toContain("prone");
      // They get up as their own turn begins.
      next(storyId, 2);
      expect(conditions(storyId, walter())).toEqual([]);
    });

    it("lets one of a group go with an attack, and nothing that was not chosen", async () => {
      captain(9, { knack: ["hook", "wake"] });
      const storyId = await brawl();
      const both = strike(storyId, ["own-hook", "own-wake", "own-true-aim"]);
      expect(line(storyId).own![0]!.done.map((d) => d.id)).toEqual(["own-hook"]);
      expect(both.because).toContain("Wake was left out: only one of them goes with an attack.");
      expect(sparks(storyId)).toBe(3);
    });

    it("turns a miss when the die can, and keeps it when it cannot", async () => {
      captain(3, undefined, 18);
      const storyId = await brawl();
      bookDice.d20 = () => 10;
      const turned = strike(storyId, ["own-true-aim", "own-hook"]);
      expect(turned).toMatchObject({ hit: true, bonus: 9 });
      // One of the group has gone with this attack already.
      expect(turned.damage).toHaveLength(1);
      expect(sparks(storyId)).toBe(2);
      next(storyId, 3);
      bookDice.d20 = () => 3;
      expect(strike(storyId, ["own-true-aim"]).hit).toBe(false);
      next(storyId, 3);
      bookDice.d20 = () => 1;
      expect(strike(storyId, ["own-true-aim"]).hit).toBe(false);
      expect(sparks(storyId)).toBe(2);
    });

    it("carries a swing on into somebody else the same roll would have hit", async () => {
      captain(3, { knack: ["wake"] });
      const storyId = await brawl();
      const before = standing(storyId, sarah()).hp;
      expect(strike(storyId, ["own-wake"], { secondId: sarah() }).damage).toHaveLength(1);
      expect(before - standing(storyId, sarah()).hp).toBe(4);
      expect(sparks(storyId)).toBe(2);
    });

    it("keeps what is once a turn to once a turn, in the damage type that was picked", async () => {
      captain(5);
      const storyId = await brawl();
      expect(strike(storyId, ["own-splash:Acid"]).damage[1]!.kind).toBe("Acid");
      const second = strike(storyId, ["own-splash"]);
      expect(second.damage).toHaveLength(1);
      expect(second.because).toContain("Splash was left out: it is once a turn, and this turn has had it.");
      next(storyId, 3);
      expect(strike(storyId, ["own-splash"]).damage[1]!.kind).toBe("Cold");
    });

    it("strikes back at whoever just missed, for the Reaction, once", async () => {
      captain();
      const storyId = await brawl();
      expect(() => strike(storyId, ["own-answer"], { back: true })).toThrow("none of theirs to answer");
      next(storyId, 2);
      bookDice.d20 = () => 2;
      attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, { writing: false });
      bookDice.d20 = () => 15;
      const back = strike(storyId, ["own-answer"], { back: true });
      expect(back.damage).toHaveLength(2);
      expect(sparks(storyId)).toBe(2);
      expect(() => strike(storyId, ["own-answer"], { back: true })).toThrow();
    });

    it("gives as many attacks as it says", async () => {
      captain(9);
      const storyId = await brawl();
      strike(storyId);
      strike(storyId);
      strike(storyId);
      expect(() => strike(storyId)).toThrow();
    });

    it("rolls the free die when none is left, once a turn, or first when that is wished", async () => {
      captain(13);
      const storyId = await brawl();
      use(storyId, "spare");
      strike(storyId, ["own-hook"]);
      expect(line(storyId).own![0]).toMatchObject({ spared: true, spent: [] });
      expect(line(storyId).attack!.damage[1]!.sides).toBe(4);
      strike(storyId, ["own-hook"]);
      expect(sparks(storyId)).toBe(3);
      expect(line(storyId).attack!.damage[1]!.sides).toBe(8);
      use(storyId, "spare-end");
      strike(storyId, ["own-hook"]);
      expect(sparks(storyId)).toBe(2);
    });
  });

  describe("used by itself", () => {
    it("takes a blow's damage back, and only a melee one's", async () => {
      captain();
      const storyId = await brawl();
      expect(() => use(storyId, "fend")).toThrow("Nothing has just hurt them.");
      next(storyId, 2);
      bookDice.d20 = () => 15;
      const before = standing(storyId, sam()).hp;
      attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, { writing: false });
      expect(standing(storyId, sam()).hp).toBe(before - 7);
      // A d6 and Strength: 4 + 3.
      use(storyId, "fend");
      expect(standing(storyId, sam()).hp).toBe(before);
      expect(sparks(storyId)).toBe(2);
      expect(() => use(storyId, "fend")).toThrow();
    });

    it("gives Temporary Hit Points, for a Bonus Action", async () => {
      captain();
      const storyId = await brawl();
      use(storyId, "cheer", { target: sarah() });
      expect(standing(storyId, sarah()).temp).toBe(5);
      expect(state(storyId).messages.at(-1)!.text).toContain("Sam Calloway cheers Sarah on.");
      expect(() => use(storyId, "cheer", { target: sarah() })).toThrow("Bonus Action");
    });

    it("orders a friend to strike for one attack and their Reaction", async () => {
      captain(5);
      const storyId = await brawl();
      const before = standing(storyId, walter()).hp;
      use(storyId, "order", { target: sarah(), choice: String(walter()) });
      expect(state(storyId).messages.at(-2)!.text).toContain("Sam Calloway calls to Sarah: strike Walter Brask!");
      const made = line(storyId).attack!;
      expect(made).toMatchObject({ personId: sarah(), targetId: walter(), hit: true });
      expect(made.damage).toHaveLength(2);
      expect(before - standing(storyId, walter()).hp).toBe(11);
      expect(line(storyId).spends).toMatchObject({ personId: sarah(), costs: ["reaction"] });
      // One of two attacks went for it.
      strike(storyId);
      expect(() => strike(storyId)).toThrow();
    });

    it("gives Armor Class until their next turn begins, and lets them walk away", async () => {
      captain();
      const storyId = await brawl();
      use(storyId, "brace");
      expect(vitalsNow(t.world, storyId, sam()).ac).toBe(14);
      next(storyId, 2);
      expect(vitalsNow(t.world, storyId, sam()).ac).toBe(14);
      next(storyId);
      expect(vitalsNow(t.world, storyId, sam()).ac).toBe(10);
    });

    it("opens somebody to the next attack, whose hit takes the die with it", async () => {
      captain();
      const storyId = await brawl();
      use(storyId, "feign", { target: walter() });
      expect(sparks(storyId)).toBe(2);
      const made = strike(storyId);
      expect(made.mode).toBe("advantage");
      expect(made.damage).toHaveLength(2);
    });

    it("begins something that lasts, and ends it", async () => {
      captain();
      const storyId = await brawl();
      use(storyId, "tide");
      expect(vitalsNow(t.world, storyId, sam())).toMatchObject({ ac: 11, speed: 45, resist: ["Poison", "Cold"] });
      expect(() => use(storyId, "tide")).toThrow();
      use(storyId, "ebb");
      expect(vitalsNow(t.world, storyId, sam())).toMatchObject({ ac: 10, speed: 35 });
      expect(() => use(storyId, "ebb")).toThrow();
    });

    it("tells the player what damage somebody can stand, and not the narrator", async () => {
      captain();
      setSheet(t.world, walter(), { vitals: { ...vitals(200, 1), resist: ["Fire"], immune: ["Poison"] }, attacks: [] } as never);
      const storyId = await brawl();
      const made = use(storyId, "gauge", { target: walter() });
      expect(made.use!.notes).toEqual(["Walter Brask: Immune to Poison. Resistant to Fire."]);
      expect(state(storyId).messages.at(-1)!.text).not.toContain("Poison");
    });

    it("takes feet of their movement, on their own turn and while there are any", async () => {
      captain();
      const storyId = await brawl();
      use(storyId, "wade");
      // 30 feet and the 5 the subclass gives.
      expect(() => use(storyId, "wade")).toThrow("25 feet of movement");
      next(storyId);
      expect(() => use(storyId, "wade")).toThrow("not their turn");
    });

    it("harms several people, half on a save", async () => {
      captain(7);
      const storyId = await brawl();
      const hp = [sarah(), walter()].map((id) => standing(storyId, id).hp);
      let i = 0;
      bookDice.d20 = () => [2, 19][i++ % 2]!;
      use(storyId, "spit", { targets: [sarah(), walter()] });
      expect([sarah(), walter()].map((id, n) => hp[n]! - standing(storyId, id).hp)).toEqual([8, 4]);
    });

    it("trades one thing for another, and has it all back after a rest", async () => {
      captain(7);
      const storyId = await brawl();
      expect(() => use(storyId, "kindle")).toThrow("None of it is spent.");
      strike(storyId, ["own-hook"]);
      expect(sparks(storyId)).toBe(2);
      use(storyId, "kindle");
      expect(sparks(storyId)).toBe(3);
    });

    it("goes back with Undo", async () => {
      captain();
      const storyId = await brawl();
      strike(storyId, ["own-hook"]);
      expect(sparks(storyId)).toBe(2);
      t.play.undo(t.world, storyId);
      expect(sparks(storyId)).toBe(3);
      expect(conditions(storyId, walter())).toEqual([]);
    });
  });

  it("adds a die to a skill, and to nothing it was not made for", async () => {
    captain();
    const storyId = await quiet();
    const check = { personId: sam(), kind: "check", ability: "dex", skill: "stealth", dc: 15, adds: "own-watch" };
    const made = rollCheckNow(t.world, storyId, check, { writing: false });
    // 10, a Dexterity modifier of 1 and the die.
    expect(made.total).toBe(15);
    expect(sparks(storyId)).toBe(2);
    expect(() => rollCheckNow(t.world, storyId, { ...check, skill: "nature", ability: "int" }, { writing: false })).toThrow("nothing like that");
    expect(sparks(storyId)).toBe(2);
  });

  it("is kept ready for Initiative and goes with the next fight", async () => {
    captain();
    const storyId = await quiet();
    use(storyId, "ready-watch");
    expect(sparks(storyId)).toBe(3);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, { writing: false });
    expect(sparks(storyId)).toBe(2);
    expect(usesNow(t.world, storyId, sam())!.state.on).toEqual([]);
    expect(line(storyId).fight).toMatchObject({ type: "start" });
  });
});
