// The invocations that are for one cantrip and can be taken again, and Gaze of Two Minds (docs/rulebook.md R190).
import { ownSpellEntry, setOwnSpells } from "../../src/shared/rulebook-own-now.ts";
import { madeUp } from "../helpers/ownspells.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { HURTING_CANTRIPS, INVOCATIONS, blastFits, blastIsFor, classPicks, giftsOf, pickState, spearRange, type Picks } from "../../src/shared/rulebook-picks.ts";
import { pickSwapProblem } from "../../src/shared/rulebook-pick-swap.ts";
import { castSpell, castingView, effectOf } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { cannotSee } from "../../src/server/rulebook/sight.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { srd } from "../../src/server/rulebook/library.ts";

const spells = srd().ofKind("spell") as SpellEntry[];
const book = { spells, weapons: srd().ofKind("weapon") as WeaponEntry[] };
const spell = (name: string): SpellEntry => spells.find((s) => s.name === name)!;
const ask = (level: number, picks: Picks, names?: string[]) =>
  classPicks({ cls: "warlock", level, sub: false, picks, proficient: () => true, skills: [], ...(names ? { cantrips: { names, of: 2 } } : {}) }, book).find((p) => p.id === "invocations")!;
const BLAST = "agonizing-blast:eldritch-blast";
const TOUCH = "agonizing-blast:chill-touch";

describe("an invocation that is for one cantrip", () => {
  it("knows the book's cantrips that deal damage as the app reads them", () => {
    const read = spells.filter((s) => s.level === 0 && (effectOf(s)?.damage.length ?? 0) > 0);
    expect(Object.fromEntries(read.map((s) => [s.name, effectOf(s)!.attack ? "attack" : "save"]))).toEqual(HURTING_CANTRIPS);
  });

  it("is the four the book calls Repeatable, but for the one that gives a feat", () => {
    const again = (srd().section("classes/warlock/eldritch-invocation-options")?.below ?? []).filter((s) => JSON.stringify(s).includes("Repeatable")).map((s) => s.id.split("/").at(-1));
    expect([...INVOCATIONS.filter((i) => i.cantrip).map((i) => i.id), "lessons-of-the-first-ones"].sort()).toEqual(again.sort());
  });

  it("is offered once for each cantrip it fits, and held to those they know", () => {
    const ids = ask(2, {}).options.map((o) => o.id);
    expect(ids.filter((x) => x.startsWith("agonizing-blast"))).toEqual([TOUCH, BLAST, "agonizing-blast:poison-spray"]);
    // Chill Touch has a range of Touch, which is not 10 feet.
    expect(ids.filter((x) => x.startsWith("eldritch-spear"))).toEqual(["eldritch-spear:eldritch-blast", "eldritch-spear:poison-spray"]);
    const known = ask(2, {}, ["Eldritch Blast", "Mage Hand"]);
    expect(known.options.find((o) => o.id === BLAST)!.why).toBeUndefined();
    expect(known.options.find((o) => o.id === TOUCH)!.why).toBe("Chill Touch is not one of their cantrips.");
    // Taken twice, for two.
    const twice: Picks = { invocations: [BLAST, TOUCH, "eldritch-mind"] };
    expect(pickState([ask(2, twice, ["Eldritch Blast", "Chill Touch"])], twice)).toEqual({ open: [], problems: [] });
    expect(giftsOf({ cls: "warlock", level: 2, sub: false, picks: twice }, book).lines.filter((l) => l.includes("Agonizing"))).toHaveLength(2);
  });

  it("is for a cantrip of the Book of Shadows as well", () => {
    const fire = spell("Fire Bolt");
    const ids = ask(2, { invocations: ["pact-of-the-tome"], "tome-cantrips": [fire.id] }, ["Eldritch Blast", "Mage Hand"]).options;
    expect(ids.find((o) => o.id === "repelling-blast:fire-bolt")).toMatchObject({ name: "Repelling Blast (Fire Bolt)" });
    expect(ids.find((o) => o.id === "repelling-blast:fire-bolt")!.why).toBeUndefined();
  });

  it("works for the cantrip that was named, and on an older sheet for Eldritch Blast", () => {
    const known = [spell("Chill Touch"), spell("Eldritch Blast")];
    expect(blastIsFor({ invocations: [TOUCH] }, "agonizing-blast", spell("Chill Touch"), known)).toBe(true);
    expect(blastIsFor({ invocations: [TOUCH] }, "agonizing-blast", spell("Eldritch Blast"), known)).toBe(false);
    expect(blastIsFor({ invocations: ["agonizing-blast"] }, "agonizing-blast", spell("Eldritch Blast"), known)).toBe(true);
    expect(blastIsFor({ invocations: ["agonizing-blast"] }, "agonizing-blast", spell("Chill Touch"), known)).toBe(false);
    expect(blastFits("attack", spell("Vicious Mockery"))).toBe(false);
    expect(spearRange("120 feet", 5)).toBe("270 feet");
  });

  it("can be given its cantrip on an older sheet between levels, which replaces nothing", () => {
    const from = (saved: string[], next: string[]): string =>
      pickSwapProblem({ cls: "warlock", from: 2, to: 2, saved: { invocations: saved }, next: { invocations: next }, asked: [{ id: "invocations", feature: "Eldritch Invocations", names: {} }] });
    expect(from(["agonizing-blast", "eldritch-mind"], [TOUCH, "eldritch-mind"])).toBe("");
    expect(from(["agonizing-blast", "eldritch-mind"], ["devils-sight", "eldritch-mind"])).not.toBe("");
    expect(from([BLAST, "eldritch-mind"], [TOUCH, "eldritch-mind"])).not.toBe("");
  });
});

describe("Gaze of Two Minds and Eldritch Spear in a fight", () => {
  let t: TestApp;
  let storyId: number;
  let sam: number;
  let walter: number;
  let sally: number;
  const kept = { ...bookDice };
  const opts = { writing: false };
  const book = readFileSync("rulebooks/srd-5.2.1/sections/04-classes.json", "utf8").replace(/\u2019/g, "'");
  const vitals = (initiative: number) => ({ hpMax: 60, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const spellsOf = [{ name: "Eldritch Blast" }, { name: "Fog Cloud" }];

  /** Sam is the Warlock, with Sally at their side and Walter against them. Sam goes first, then Walter, then Sally. */
  async function ready(places: { sam: Square; walter: Square; sally: Square }, invocations = ["gaze-of-two-minds"], level = 5): Promise<void> {
    const scores = { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 18 };
    const character = { cls: "class:warlock", level, species: null, background: null, choices: { method: "own", scores, subclass: false, picks: { invocations }, cantrips: ["Eldritch Blast"], spells: [] } };
    setSheet(t.world, sam, { remade: true, scores, proficiency: 3, vitals: vitals(9), character, casting: { ability: "cha", saveDc: 13, attack: 5, level, slots: [4], spells: spellsOf } } as never);
    setSheet(t.world, walter, { vitals: vitals(5) } as never);
    setSheet(t.world, sally, { vitals: vitals(1) } as never);
    storyId = await startStory(t, ["Walter Brask", "Sarah"]);
    fightDo(t.world, storyId, { do: "start", ground: "open", fighters: [{ personId: sam, side: "with", surprised: false }, { personId: walter, side: "against", surprised: false }, { personId: sally, side: "with", surprised: false }] }, opts);
    put(places);
  }
  function put(places: { sam?: Square; walter?: Square; sally?: Square }): void {
    const stands = [[sam, places.sam], [walter, places.walter], [sally, places.sally]].flatMap(([id, at]) => (at ? [{ personId: id as number, size: "medium" as const, ...(at as Square) }] : []));
    const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands } };
    t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
  }
  const gaze = (target: number): DiceRoll => useFeature(t.world, storyId, { personId: sam, action: "gaze-of-two-minds", target }, opts);
  const blast = (more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam, spell: "Eldritch Blast", targets: [walter], ...more }, opts);
  const pass = (): void => fightDo(t.world, storyId, { do: "next" }, opts);
  const shared = (): number[] => lastingNow(t.world, storyId).filter((g) => g.what === "gazed").map((g) => g.personId);

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 12;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
    sam = personId(t.world, "Sam Calloway");
    walter = personId(t.world, "Walter Brask");
    sally = personId(t.world, "Sarah");
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  it("what the book says", () => {
    expect(book).toContain("You can use a Bonus Action to touch a willing creature and perceive through its senses until the end of your next turn.");
    expect(book).toContain("you can cast spells as if you were in your space or the other creature's space if the two of you are within 60 feet of each other");
  });

  it("touches somebody willing, lasts to the end of the next turn, and is kept up without a touch", async () => {
    await ready({ sam: { x: 1, y: 1 }, walter: { x: 2, y: 2 }, sally: { x: 6, y: 1 } });
    expect(() => gaze(walter)).toThrow(/not willing/);
    expect(() => gaze(sally)).toThrow(/too far away to touch/);
    put({ sally: { x: 1, y: 2 } });
    gaze(sally);
    expect(shared()).toEqual([sally]);
    put({ sally: { x: 6, y: 1 } });
    for (let n = 0; n < 3; n++) pass();
    expect(shared()).toEqual([sally]);
    gaze(sally);
    for (let n = 0; n < 3; n++) pass();
    expect(shared()).toEqual([sally]);
    // Not kept up this time: it ends with this turn.
    pass();
    expect(shared()).toEqual([]);
  });

  it("casts from the other's space, within 60 feet and not without the gaze", async () => {
    await ready({ sam: { x: 1, y: 1 }, walter: { x: 2, y: 1 }, sally: { x: 1, y: 2 } });
    expect(() => blast({ through: true })).toThrow(/through nobody else's senses/);
    gaze(sally);
    // Beside Walter, Sam's own shot has Disadvantage; from Sally's space across the room it has not.
    put({ sally: { x: 9, y: 1 } });
    const own = blast();
    const data = JSON.stringify(own);
    expect(data).toMatch(/Disadvantage/);
    for (let n = 0; n < 3; n++) pass();
    gaze(sally);
    const far = blast({ through: true });
    expect(JSON.stringify(far)).not.toMatch(/Disadvantage/);
    expect(far.cast!.from).toBe("Sarah");
    expect(t.world.listMessages(storyId).at(-1)!.text).toContain("casts Eldritch Blast from Sarah's space at Walter Brask");
  });

  it("sees whom the other sees", async () => {
    await ready({ sam: { x: 1, y: 1 }, walter: { x: 9, y: 1 }, sally: { x: 1, y: 2 } });
    gaze(sally);
    const [s, w] = [{ id: sam, name: "Sam Calloway" }, { id: walter, name: "Walter Brask" }];
    // The cloud is over Sam alone, once Sally has walked away.
    put({ sally: { x: 9, y: 5 } });
    castSpell(t.world, storyId, { personId: sam, spell: "Fog Cloud", targets: [], area: { x: 1, y: 1 } }, opts);
    expect(cannotSee(t.world, storyId, s, w, true)).toBeTruthy();
    expect(cannotSee(t.world, storyId, s, w)).toBeUndefined();
  });

  it("Eldritch Spear tells the farther range on the screen", async () => {
    await ready({ sam: { x: 1, y: 1 }, walter: { x: 9, y: 1 }, sally: { x: 1, y: 2 } }, ["eldritch-spear:eldritch-blast"]);
    const view = castingView(t.world, storyId).find((c) => c.personId === sam)!.spells.find((x) => x.name === "Eldritch Blast")!;
    expect(view.far!.range).toBe("270 feet");
    expect(view.meta).toContain("270 feet");
  });
});

describe("a cantrip of the world's own (docs/rulebook.md R190 and R200)", () => {
  afterEach(() => setOwnSpells(() => []));
  it("can be the one an invocation is for, by what its file says it does", () => {
    const own = madeUp("Gravel Toss", { effect: { save: "dex", damage: [{ count: 1, sides: 6, kind: "Bludgeoning" }] }, most: 1 }, { level: 0, classes: ["Warlock"] });
    const entry = ownSpellEntry(own);
    expect(blastFits("damage", entry)).toBe(false);
    setOwnSpells(() => [own]);
    expect(blastFits("damage", entry)).toBe(true);
    expect(blastFits("attack", entry)).toBe(false);
    const asked = classPicks({ cls: "warlock", level: 5, sub: false, picks: {}, proficient: () => true, skills: [] }, { weapons: [], spells: [entry] }).find((p) => p.id === "invocations")!;
    const id = "agonizing-blast:own-spell:gravel-toss";
    expect(asked.options.map((o) => o.id)).toContain(id);
    expect(blastIsFor({ invocations: [id] }, "agonizing-blast", entry, [entry])).toBe(true);
  });
});
