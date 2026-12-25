// Opponents from the rule book, and how hard a fight is by the book's own
// sums. The tables in the code are held against the book's tables, the sums
// against the book's three worked examples, and bringing opponents in is
// played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { ClassEntry, CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import {
  CHALLENGE_RATINGS,
  OPPONENTS_MOST,
  READING_MEANS,
  XP_BUDGET,
  XP_BY_RATING,
  budgetFor,
  encounterWords,
  leftOutWords,
  levelOf,
  opponentNames,
  opponentSummary,
  ratingValue,
  readChallenge,
  readEncounter,
  sidedOf,
  type Sided,
} from "../../src/shared/rulebook-encounter.ts";
import { sheetFromClass } from "../../src/shared/rulebook-character.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { sceneIds, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, listSheets, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { bringOpponents } from "../../src/server/rulebook/opponents.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string => JSON.stringify(blocksOf(id)).replace(/\u2019/g, "'");
const tableOf = (id: string, title: string): string[][] => {
  const table = blocksOf(id).find((b) => b.type === "table" && b.title === title);
  return table && table.type === "table" ? table.rows : fail(`No table "${title}" in ${id}.`);
};
const number = (text: string): number => Number(text.replace(/,/g, ""));
const creatures = book.ofKind("creature") as CreatureEntry[];
const creature = (name: string): CreatureEntry => creatures.find((c) => c.name === name) ?? fail(`The rule book has no stat block ${name}.`);
const TOOLBOX = "gameplay-toolbox/combat-encounters";
const fighterClass = (book.ofKind("class") as ClassEntry[]).find((c) => c.name === "Fighter") ?? fail("The rule book has no Fighter.");

/** `count` characters of one level. */
const party = (count: number, level: number): Sided[] => Array.from({ length: count }, (_, i) => ({ name: `Character ${i + 1}`, level, challenge: null }));
/** `count` of one of the book's creatures, as the reading needs them. */
const some = (count: number, name: string): Sided[] => {
  const c = creature(name).challenge;
  return Array.from({ length: count }, () => ({ name, level: null, challenge: { rating: c.rating!, xp: c.xp! } }));
};

describe("the book's tables", () => {
  it("XP Budget per Character is the book's, row for row", () => {
    const rows = tableOf(`${TOOLBOX}/combat-encounter-difficulty/step-2-determine-your-xp-budget`, "XP Budget per Character");
    expect(rows).toHaveLength(20);
    expect(XP_BUDGET).toHaveLength(20);
    for (const [i, row] of rows.entries()) {
      expect(number(row[0]!)).toBe(i + 1);
      expect([...XP_BUDGET[i]!], `level ${i + 1}`).toEqual([number(row[1]!), number(row[2]!), number(row[3]!)]);
    }
  });

  it("Experience Points by Challenge Rating is the book's, and CR 0 starts at the 10 of its \"0 or 10\"", () => {
    const rows = tableOf("monsters/parts-of-a-stat-block/challenge-rating/experience-points", "Experience Points by Challenge Rating");
    expect(rows).toHaveLength(34);
    expect(rows.map((r) => r[0]).sort()).toEqual([...CHALLENGE_RATINGS].sort());
    for (const [rating, xp] of rows) {
      if (rating === "0") expect(xp).toBe("0 or 10");
      else expect(XP_BY_RATING[rating!], `CR ${rating}`).toBe(number(xp!));
    }
    expect(XP_BY_RATING["0"]).toBe(10);
  });

  it("every stat block's own XP is the table's for its rating, or 0 at CR 0, but for one the book prints otherwise", () => {
    const rated = creatures.filter((c) => c.challenge.rating !== undefined);
    expect(rated).toHaveLength(331);
    const differ: [string, number | undefined, number | undefined][] = [];
    for (const c of rated) {
      const rating = c.challenge.rating!;
      expect(CHALLENGE_RATINGS, c.name).toContain(rating);
      if (rating === "0") expect([0, 10], c.name).toContain(c.challenge.xp);
      else if (c.challenge.xp !== XP_BY_RATING[rating]) differ.push([c.name, c.challenge.xp, XP_BY_RATING[rating]]);
      expect(ratingValue(rating), c.name).toBe(c.challenge.value);
    }
    // The Archmage's stat block prints 8,000 XP at CR 12, where the table gives 8,400. A sheet keeps what the stat block prints.
    expect(differ).toEqual([["Archmage", 8000, 8400]]);
    expect(creature("Archmage").challenge.text).toBe("12 (XP 8,000; PB +4)");
    expect(sheetFromStatBlock(creature("Archmage")).sheet.challenge).toEqual({ rating: "12", xp: 8000 });
  });

  it("has the sentences the code follows", () => {
    expect(words(`${TOOLBOX}/combat-encounter-difficulty/step-2-determine-your-xp-budget`)).toContain(
      "Multiply the number in the table by the number of characters in the party to get your XP budget for the encounter.",
    );
    expect(words(`${TOOLBOX}/combat-encounter-difficulty/step-3-spend-your-budget`)).toContain("Spend as much of your XP budget as you can without going over.");
    const step1 = words(`${TOOLBOX}/combat-encounter-difficulty/step-1-choose-a-difficulty`);
    expect(step1).toContain("is likely to have one or two scary moments for the players, but their characters should emerge victorious with no casualties");
    expect(step1).toContain("an encounter of moderate difficulty could go badly for the adventurers");
    expect(step1).toContain("there's a slim chance that one or more characters might die");
    expect(step1).toContain("A high-difficulty encounter could be lethal for one or more characters");
    expect(step1).toContain("smart tactics, quick thinking, and maybe even a little luck");
    expect(READING_MEANS.low).toContain("one or two scary moments");
    expect(READING_MEANS.moderate).toContain("slim chance");
    expect(READING_MEANS.high).toContain("lethal");
    expect(words(`${TOOLBOX}/troubleshooting/many-creatures`)).toContain("If your encounter includes more than two creatures per character");
    expect(words(`${TOOLBOX}/troubleshooting/powerful-creatures`)).toContain(
      "a creature whose CR is higher than the party's level, be aware that such a creature might deal enough damage with a single action to take out one or more characters",
    );
    expect(words(`${TOOLBOX}/troubleshooting/cr-0-creatures`)).toContain("particularly ones that are worth 0 XP, should be used sparingly");
    expect(words("rules-glossary/rules-definitions/hit-point-dice")).toContain("Hit Point Dice");
  });
});

describe("the book's sums", () => {
  it("adds up each character's own row", () => {
    expect(budgetFor([1, 1, 1, 1])).toEqual({ low: 200, moderate: 300, high: 400 });
    expect(budgetFor([3, 3, 3, 3, 3])).toEqual({ low: 750, moderate: 1125, high: 2000 });
    expect(budgetFor(Array.from({ length: 6 }, () => 15))).toEqual({ low: 19800, moderate: 32400, high: 46800 });
    // Not all of one level: each one's own row.
    expect(budgetFor([1, 5])).toEqual({ low: 550, moderate: 825, high: 1200 });
    expect(budgetFor([])).toEqual({ low: 0, moderate: 0, high: 0 });
    // A level past 20 counts as 20, and one below 1 as 1.
    expect(budgetFor([25])).toEqual(budgetFor([20]));
    expect(budgetFor([0])).toEqual(budgetFor([1]));
  });

  it("reads the book's first example as low: four characters of level 1, and 200 XP to spend", () => {
    expect(words(`${TOOLBOX}/combat-encounter-difficulty/step-3-spend-your-budget`)).toContain("A low-difficulty encounter for four level 1 characters has an XP budget of 50 × 4, for a total of 200 XP.");
    const bugbear = readEncounter(party(4, 1), some(1, "Bugbear Warrior"));
    expect(bugbear).toMatchObject({ total: 200, reading: "low", budget: { low: 200 } });
    expect(readEncounter(party(4, 1), some(2, "Giant Wasp"))).toMatchObject({ total: 200, reading: "low" });
    expect(readEncounter(party(4, 1), some(6, "Giant Rat"))).toMatchObject({ total: 150, reading: "low", warnings: [] });
    // One XP more than the budget is the next category.
    expect(readEncounter(party(4, 1), [...some(1, "Bugbear Warrior"), ...some(1, "Giant Rat")])).toMatchObject({ total: 225, reading: "moderate" });
  });

  it("reads the book's second example as moderate: five characters of level 3, and 1,125 XP to spend", () => {
    expect(words(`${TOOLBOX}/combat-encounter-difficulty/step-3-spend-your-budget`)).toContain("has an XP budget of 225 × 5, for a total of 1,125 XP");
    const druids = readEncounter(party(5, 3), [...some(2, "Druid"), ...some(9, "Stirge")]);
    expect(druids).toMatchObject({ total: 1125, reading: "moderate" });
    // Eleven opponents for five characters is more than two each.
    expect(druids.warnings).toHaveLength(1);
    expect(druids.warnings[0]).toMatch(/more than two opponents for each character/);
    const wight = readEncounter(party(5, 3), [...some(1, "Wight"), ...some(1, "Warhorse Skeleton"), ...some(6, "Skeleton")]);
    expect(wight).toMatchObject({ total: 1100, reading: "moderate", warnings: [] });
  });

  it("reads the book's third example as high: six characters of level 15, and 46,800 XP to spend", () => {
    expect(words(`${TOOLBOX}/combat-encounter-difficulty/step-3-spend-your-budget`)).toContain("has an XP budget of 7,800 × 6, for a total of 46,800 XP");
    const dragons = readEncounter(party(6, 15), [...some(2, "Adult Red Dragon"), ...some(2, "Fire Giant")]);
    expect(dragons).toMatchObject({ total: 46000, reading: "high" });
    // An Adult Red Dragon is CR 17, above level 15.
    expect(dragons.warnings).toEqual(["Adult Red Dragon has a Challenge Rating above level 15. The book warns that such a creature might take a character out of the fight with a single action."]);
    expect(readEncounter(party(6, 15), [...some(3, "Adult Red Dragon")])).toMatchObject({ total: 54000, reading: "beyond" });
  });

  it("warns of the book's own example of a powerful creature: an Ogre against a level 1 character", () => {
    expect(words(`${TOOLBOX}/troubleshooting/powerful-creatures`)).toContain("an **Ogre** (CR 2) can kill a level 1 Wizard with a single blow");
    const e = readEncounter(party(1, 1), some(1, "Ogre"));
    expect(e).toMatchObject({ total: 450, reading: "beyond" });
    expect(e.warnings.join(" ")).toContain("Ogre has a Challenge Rating above level 1");
    // The lowest level in the party is the one held against it.
    expect(readEncounter([...party(1, 5), ...party(1, 1)], some(1, "Ogre")).warnings.join(" ")).toContain("above level 1");
    expect(readEncounter(party(2, 2), some(1, "Ogre")).warnings).toEqual([]);
  });

  it("says when a creature is worth nothing, and leaves out whoever has neither a level nor a rating", () => {
    const frog = creatures.find((c) => c.challenge.rating === "0" && c.challenge.xp === 0)!;
    const e = readEncounter(
      [...party(2, 2), { name: "A hired guard", level: null, challenge: { rating: "1/8", xp: 25 } }],
      [...some(1, "Bandit"), ...some(1, frog.name), { name: "A stranger", level: null, challenge: null }],
    );
    expect(e).toMatchObject({ levels: [2, 2], notCountedWith: ["A hired guard"], notCountedAgainst: ["A stranger"], total: 25, reading: "low" });
    expect(e.warnings).toEqual([`${frog.name} is worth 0 XP and adds nothing to the sum.`]);
    expect(leftOutWords(e)).toBe(
      "A hired guard is with you and not counted: the book's budget counts characters with a level. A stranger is against you and not counted: no Challenge Rating on their sheet.",
    );
  });

  it("says the reading in words, and says so when there is nothing to hold against what", () => {
    expect(encounterWords(readEncounter(party(4, 1), some(1, "Bugbear Warrior")))).toBe(
      "By the rule book this is a fight of low difficulty for 4 characters of level 1: the opponents come to 200 XP, against a budget of 200 XP for low, 300 XP for moderate and 400 XP for high. The book expects one or two scary moments and no casualties.",
    );
    expect(encounterWords(readEncounter([...party(1, 5), ...party(1, 1)], some(3, "Ogre")))).toContain("harder than a fight of high difficulty for 2 characters of levels 5 and 1: the opponents come to 1,350 XP");
    expect(encounterWords(readEncounter(party(1, 1), []))).toBe("By the rule book: nobody is against you yet.");
    expect(encounterWords(readEncounter(party(1, 1), [{ name: "A stranger", level: null, challenge: null }]))).toContain("nobody against you has a Challenge Rating on their sheet");
    const noLevel = readEncounter([{ name: "Someone", level: null, challenge: null }], some(2, "Bandit"));
    expect(noLevel.reading).toBeNull();
    expect(encounterWords(noLevel)).toContain("the opponents come to 50 XP, and nobody on your side has Hit Point Dice on their sheet");
    expect(noLevel.warnings).toEqual([]);
  });
});

describe("a Challenge Rating on a sheet", () => {
  it("comes with a stat block's sheet, as the rating and XP of its own Challenge line", () => {
    let withOne = 0;
    for (const c of creatures) {
      const { sheet } = sheetFromStatBlock(c, book.entry(c.id)?.statBlock);
      if (c.challenge.rating === undefined) {
        expect(sheet.challenge, c.name).toBeUndefined();
        continue;
      }
      withOne += 1;
      expect(sheet.challenge, c.name).toEqual({ rating: c.challenge.rating, xp: c.challenge.xp });
      // A creature of the book's has a rating in place of a level, whatever Hit Point Dice it has.
      expect(levelOf(sheet), c.name).toBeNull();
    }
    expect(withOne).toBe(331);
    // A dragon's XP in its lair is not what the sheet takes.
    expect(creature("Adult Red Dragon").challenge).toMatchObject({ xp: 18000, xpInLair: 20000 });
    expect(sheetFromStatBlock(creature("Adult Red Dragon")).sheet.challenge).toEqual({ rating: "17", xp: 18000 });
  });

  it("a character's level is the number of their Hit Point Dice", () => {
    const fighter = sheetFromClass(fighterClass, 3, null, null, { full: true });
    expect(fighter.sheet.challenge).toBeUndefined();
    expect(levelOf(fighter.sheet)).toBe(3);
    expect(sidedOf("Someone", fighter.sheet)).toEqual({ name: "Someone", level: 3, challenge: null });
    expect(levelOf(undefined)).toBeNull();
    expect(levelOf({ ...fighter.sheet, vitals: { ...fighter.sheet.vitals!, hitDice: undefined } })).toBeNull();
  });

  it("checks what a sheet is given", () => {
    expect(readChallenge(undefined)).toEqual({ challenge: null });
    expect(readChallenge(null)).toEqual({ challenge: null });
    expect(readChallenge({ rating: "1/8", xp: 25 })).toEqual({ challenge: { rating: "1/8", xp: 25 } });
    expect(readChallenge({ rating: " 30 ", xp: 155000 })).toEqual({ challenge: { rating: "30", xp: 155000 } });
    expect(readChallenge({ rating: "1/3", xp: 25 }).error).toBe("A Challenge Rating is 0, 1/8, 1/4, 1/2 or a whole number from 1 to 30.");
    expect(readChallenge({ rating: "31", xp: 25 }).error).toMatch(/A Challenge Rating is/);
    expect(readChallenge({ rating: "1", xp: -1 }).error).toBe("The XP a creature is worth should be a whole number from 0 to 1,000,000.");
    expect(readChallenge({ rating: "1", xp: 1.5 }).error).toMatch(/whole number/);
    expect(readChallenge("1").error).toMatch(/A Challenge Rating is/);
    expect(ratingValue("1/8")).toBe(0.125);
    expect(ratingValue("12")).toBe(12);
    expect(ratingValue("many")).toBeNaN();
  });
});

describe("names and a line of plain words for the narrator", () => {
  it("names the first one plainly and numbers the rest, skipping names in use", () => {
    expect(opponentNames("Bandit", 3, [])).toEqual(["Bandit", "Bandit 2", "Bandit 3"]);
    expect(opponentNames("Bandit", 2, ["bandit", "Bandit 3"])).toEqual(["Bandit 2", "Bandit 4"]);
    expect(opponentNames("Wolf", 1, ["Walter Brask"])).toEqual(["Wolf"]);
  });

  it("says what kind of creature it is in plain words, with no word of the game", () => {
    const bandit = creature("Bandit");
    expect(opponentSummary(bandit.name, bandit.sizes, bandit.type)).toBe("A bandit: medium or small humanoid.");
    const ogre = creature("Ogre");
    expect(opponentSummary(ogre.name, ogre.sizes, ogre.type)).toBe("An ogre: large giant.");
    expect(opponentSummary("Thing", [], "")).toBe("A thing.");
  });
});

describe("opponents brought into a story", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
    bookDice.d20 = () => 10;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const deps = (storyId: number) => ({ book, setCast: (input: { personId: number; present: boolean; state: string }) => t.play.setCast(t.world, storyId, input) });
  const bring = (storyId: number, list: unknown, writing = false) => bringOpponents(t.world, storyId, { list }, { writing }, deps(storyId));
  /** A world played the Full way, with Sam a Fighter of level 3 and nobody else in the scene. */
  const ready = async (): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheetFromClass(fighterClass, 3, null, null, { full: true }).sheet);
    return startStory(t, []);
  };
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("makes each one a person of the world with the stat block's sheet, and brings them into the scene", async () => {
    const storyId = await ready();
    const before = t.world.listPeople().length;
    const made = bring(storyId, [
      { id: "creature:bandit", count: 2 },
      { id: "creature:wolf", count: 1 },
    ]);
    expect(made.map((m) => m.name)).toEqual(["Bandit", "Bandit 2", "Wolf"]);
    expect(t.world.listPeople()).toHaveLength(before + 3);
    const bandit = t.world.getPerson(made[0]!.id)!;
    expect(bandit).toMatchObject({ name: "Bandit", role: "cast", summary: "A bandit: medium or small humanoid." });
    // Where they came from is kept in the player's own notes, which no AI is sent.
    expect(bandit.notes).toBe("");
    expect(bandit.privateNotes).toBe(`Brought in from the rule book: the stat block "Bandit", page ${creature("Bandit").page}.`);
    // The sheet is the stat block's own: Hit Points, Armor Class, attacks, and what it is worth.
    const sheets = listSheets(t.world);
    const fromBook = sheetFromStatBlock(creature("Bandit"), book.entry("creature:bandit")?.statBlock).sheet;
    expect(sheets[made[0]!.id]).toEqual(fromBook);
    expect(sheets[made[1]!.id]).toEqual(fromBook);
    expect(sheets[made[0]!.id]!.challenge).toEqual({ rating: "1/8", xp: 25 });
    expect(sheets[made[0]!.id]!.vitals!.hpMax).toBe(creature("Bandit").hitPoints!.average);
    expect(sheets[made[0]!.id]!.attacks!.length).toBeGreaterThan(0);
    // All three are in the scene, each with the same line anyone coming in leaves.
    for (const m of made) expect(sceneIds(t.world, storyId)).toContain(m.id);
    expect(standingIn(t.world, storyId, made[2]!.id).standing.state).toBe("up");
    const cast = t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "cast");
    expect(cast.slice(-3).map((m) => m.text)).toEqual(made.map((m) => expect.stringContaining(m.name)));
    // The book's reading of that fight, from the sheets as they stand: two Bandits at 25 XP and a Wolf at 50, against one character of level 3.
    const e = readEncounter([sidedOf("Sam Calloway", sheets[sam()])], made.map((m) => sidedOf(m.name, sheets[m.id])));
    expect(e).toMatchObject({ levels: [3], total: 100, reading: "low", budget: { low: 150, moderate: 225, high: 400 } });
    expect(e.warnings[0]).toMatch(/more than two opponents for each character/);
  });

  it("numbers a second lot on from the first", async () => {
    const storyId = await ready();
    bring(storyId, [{ id: "creature:bandit", count: 2 }]);
    expect(bring(storyId, [{ id: "creature:bandit", count: 2 }]).map((m) => m.name)).toEqual(["Bandit 3", "Bandit 4"]);
  });

  it("has them join a fight that is on, against you, each with their own Initiative", async () => {
    const storyId = await ready();
    const [first] = bring(storyId, [{ id: "creature:bandit", count: 1 }]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: first!.id, side: "against", surprised: false }] }, { writing: false });
    const more = bring(storyId, [{ id: "creature:wolf", count: 2 }]);
    const fight = fightNow(t.world, storyId)!;
    expect(fight.fighters).toHaveLength(4);
    for (const m of more) expect(fight.fighters.find((f) => f.personId === m.id)).toMatchObject({ side: "against", own: false });
    const lines = t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
    expect(lines.slice(-2).every((m) => /joins the fight/i.test(m.text))).toBe(true);
    // Undo takes the last one's joining back, as it would for anyone.
    t.play.undo(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters).toHaveLength(3);
  });

  it("is refused outside a world played the Full way, and for anything the book does not have", async () => {
    const plain = await startStory(t, []);
    expect(() => bring(plain, [{ id: "creature:bandit", count: 1 }])).toThrow(/Full way/);
    const storyId = await ready();
    const before = t.world.listPeople().length;
    expect(() => bring(storyId, [])).toThrow(/Say which of the rule book's stat blocks to bring in, and how many/);
    expect(() => bring(storyId, [{ id: "creature:no-such-thing", count: 1 }])).toThrow(/The rule book has no stat block by that name/);
    expect(() => bring(storyId, [{ id: "spell:fireball", count: 1 }])).toThrow(/The rule book has no stat block by that name/);
    expect(() => bring(storyId, [{ id: "creature:bandit", count: 0 }])).toThrow(/a whole number, 1 or more/);
    expect(() => bring(storyId, [{ id: "creature:bandit", count: 1.5 }])).toThrow(/a whole number, 1 or more/);
    expect(() => bring(storyId, [{ id: "creature:bandit", count: OPPONENTS_MOST + 1 }])).toThrow(new RegExp(`At most ${OPPONENTS_MOST} opponents can be brought in at once`));
    // A list that is refused part of the way through makes nobody.
    expect(() =>
      bring(storyId, [
        { id: "creature:bandit", count: 2 },
        { id: "creature:no-such-thing", count: 1 },
      ]),
    ).toThrow(/no stat block by that name/);
    expect(() => bring(storyId, [{ id: "creature:bandit", count: 1 }], true)).toThrow(/still writing/);
    expect(t.world.listPeople()).toHaveLength(before);
  });

  it("answers at its address, and the play screen has each one's sheet for the reading", async () => {
    const storyId = await ready();
    const path = `/api/worlds/${t.world.id}/stories/${storyId}`;
    const took = await call<PlayState>("POST", `${path}/book/opponents`, { list: [{ id: "creature:ogre", count: 1 }] });
    expect(took.status).toBe(200);
    const ogre = took.json.rulebook?.standing?.find((s) => s.name === "Ogre");
    expect(ogre).toMatchObject({ own: false, standing: { state: "up" } });
    expect(took.json.rulebook?.sheets[ogre!.personId]?.challenge).toEqual({ rating: "2", xp: 450 });
    const refused = await call<{ error: string }>("POST", `${path}/book/opponents`, { list: [] });
    expect(refused.status).toBe(400);
    expect(refused.json.error).toBe("Say which of the rule book's stat blocks to bring in, and how many.");
    const missing = await call<{ error: string }>("POST", `${path}/book/opponents`, { list: [{ id: "creature:no-such-thing", count: 1 }] });
    expect(missing.status).toBe(404);
  });

  it("tells the narrator who is there, and nothing of the book's sums", async () => {
    const storyId = await ready();
    const made = await bring(storyId, [{ id: "creature:bandit", count: 2 }]);
    fightDo(
      t.world,
      storyId,
      { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, ...made.map((m) => ({ personId: m.id, side: "against", surprised: false }))] },
      { writing: false },
    );
    t.play.send(t.world, storyId, { text: "I put my back to the wall.", note: "" });
    await t.play.settled(t.world, storyId);
    const reply = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const sent = t.play.promptView(t.world, storyId, reply.id, reply.variant!.id);
    const everything = [...sent.system, ...sent.messages.flatMap((m) => m.parts)].map((p) => p.text).join("\n");
    // They are people of the scene like any other, with the line of plain words they were given.
    expect(everything).toContain("Bandit 2");
    expect(everything).toContain("A bandit: medium or small humanoid.");
    // How hard the fight is by the book is the player's to read. None of it is sent.
    expect(everything).not.toMatch(/\bXP\b|Challenge|budget|stat block|(low|moderate|high) difficulty|page \d/i);
  });

  it("keeps a Challenge Rating given by hand, and refuses one the book does not use", async () => {
    await ready();
    const nine = personId(t.world, "Nine Coins");
    const saved = setSheet(t.world, nine, { challenge: { rating: "3", xp: 700 } });
    expect(saved.challenge).toEqual({ rating: "3", xp: 700 });
    expect(listSheets(t.world)[nine]!.challenge).toEqual({ rating: "3", xp: 700 });
    expect(() => setSheet(t.world, nine, { challenge: { rating: "2.5", xp: 700 } })).toThrow(/A Challenge Rating is 0, 1\/8, 1\/4, 1\/2 or a whole number from 1 to 30/);
    // A sheet with none keeps none.
    expect(setSheet(t.world, nine, {}).challenge).toBeUndefined();
  });
});
