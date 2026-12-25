// A day of their own: where people usually are at an hour, and what of that
// the narrator is told. Off until switched on. Habit and never fact, so most
// of these tests are about when the app holds its tongue.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import { buildDayPlanPrompt, DAY_PLAN_RULES, readDayPlan, readDays } from "../../src/server/rules/dayplan.ts";
import { checkLine, dayLines, DAY_RULES, daysView, getDays, hourFor, hourView, saysDead, setDay, setDays } from "../../src/server/rules/days.ts";
import { addHappening } from "../../src/server/rules/happenings.ts";
import { DAY_LIMITS, daysWords, EVERY_DAY, hoursWords, isAt, lineAt, momentWords, tellsTheHour, turnsAfter, WEEKDAYS, WEEKEND, type DayLine, type DaysIdeas, type DaysView, type HourView } from "../../src/shared/days.ts";
import type { AppState } from "../../src/shared/types.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const line = (id: number, days: number[], from: string, to: string, place: string, doing = ""): DayLine => ({ id, days, from, to, place, doing });

// 2026-03-03 is a Tuesday.
const TUESDAY = "2026-03-03T";

describe("the sums", () => {
  const forge = line(1, WEEKDAYS, "08:00", "18:00", "The forge", "shoeing");
  const noon = line(2, WEEKDAYS, "12:00", "13:00", "The Gull", "eating");
  const night = line(3, EVERY_DAY, "22:00", "06:00", "home", "asleep");
  const market = line(4, [2], "08:00", "12:00", "The square", "selling nails");
  const lines = [forge, noon, night, market];

  it("finds the line an hour is on, and none where nothing is written", () => {
    expect(lineAt([forge], `${TUESDAY}07:59`)).toBe(null);
    expect(lineAt([forge], `${TUESDAY}08:00`)).toBe(forge);
    expect(lineAt([forge], `${TUESDAY}17:59`)).toBe(forge);
    expect(lineAt([forge], `${TUESDAY}18:00`)).toBe(null);
    expect(lineAt([forge], "2026-03-07T10:00")).toBe(null);
  });

  it("carries a line past midnight, from the day it began on", () => {
    expect(lineAt([night], `${TUESDAY}23:30`)).toBe(night);
    expect(lineAt([night], `${TUESDAY}05:59`)).toBe(night);
    expect(lineAt([night], `${TUESDAY}06:00`)).toBe(null);
    const saturday = line(5, [6], "20:00", "02:00", "The Gull");
    expect(lineAt([saturday], "2026-03-08T01:00")).toBe(saturday);
    expect(lineAt([saturday], "2026-03-07T01:00")).toBe(null);
  });

  it("lets the line for fewer days count, then the shorter one", () => {
    expect(lineAt(lines, `${TUESDAY}09:00`)).toBe(market);
    expect(lineAt(lines, "2026-03-04T09:00")).toBe(forge);
    expect(lineAt(lines, `${TUESDAY}12:30`)).toBe(noon);
    expect(lineAt([...lines].reverse(), `${TUESDAY}12:30`)).toBe(noon);
  });

  it("reads the same time twice as the whole day round", () => {
    const always = line(6, EVERY_DAY, "00:00", "00:00", "The lighthouse");
    expect(lineAt([always], `${TUESDAY}00:00`)).toBe(always);
    expect(lineAt([always], `${TUESDAY}23:59`)).toBe(always);
    expect(turnsAfter([always], `${TUESDAY}10:00`)).toEqual([]);
  });

  it("says when a day changes next, and to what", () => {
    expect(turnsAfter(lines, `${TUESDAY}09:00`).slice(0, 5)).toEqual([
      { at: `${TUESDAY}12:00`, in: 180, line: noon },
      { at: `${TUESDAY}13:00`, in: 240, line: forge },
      { at: `${TUESDAY}18:00`, in: 540, line: null },
      { at: `${TUESDAY}22:00`, in: 780, line: night },
      { at: "2026-03-04T06:00", in: 1260, line: null },
    ]);
    // Friday evening: the forge is next lit on Monday.
    expect(turnsAfter([forge], "2026-03-06T19:00")[0]).toMatchObject({ at: "2026-03-09T08:00", line: forge });
    // A line for one day of the week, asked for just after it ended, is found again a week on.
    expect(turnsAfter([market], `${TUESDAY}12:00`)[0]).toMatchObject({ at: "2026-03-10T08:00", line: market });
  });

  it("leaves a clock alone that has no hour in it", () => {
    for (const t of ["", "the third night of the siege", "2026-03-03"]) {
      expect(tellsTheHour(t)).toBe(false);
      expect(lineAt(lines, t)).toBe(null);
      expect(turnsAfter(lines, t)).toEqual([]);
    }
    expect(tellsTheHour(`${TUESDAY}00:00`)).toBe(true);
  });

  it("agrees with going through a week minute by minute", () => {
    // The slow way, by its own reading of the rules, against the quick one.
    const start = Date.UTC(2026, 2, 2);
    const covers = (l: DayLine, day: number, m: number): boolean => {
      const n = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
      return n(l.from) < n(l.to) ? l.days.includes(day) && m >= n(l.from) && m < n(l.to) : (l.days.includes(day) && m >= n(l.from)) || (l.days.includes((day + 6) % 7) && m < n(l.to));
    };
    let was: DayLine | null = lineAt(lines, "2026-03-02T00:00");
    const changes: string[] = [];
    for (let i = 0; i < 7 * 1440; i += 5) {
      const d = new Date(start + i * 60_000);
      const t = d.toISOString().slice(0, 16);
      const on = lines.filter((l) => covers(l, d.getUTCDay(), i % 1440));
      const now = lineAt(lines, t);
      expect(now === null).toBe(on.length === 0);
      if (now) expect(on).toContain(now);
      if (now !== was) changes.push(t);
      was = now;
    }
    expect(turnsAfter(lines, "2026-03-02T00:00").map((x) => x.at).filter((t) => t < "2026-03-09T00:00")).toEqual(changes);
  });
});

describe("the words", () => {
  it("names days as a week is read", () => {
    expect([EVERY_DAY, WEEKDAYS, WEEKEND, [2, 4], [0, 1], [3]].map(daysWords)).toEqual(["Every day", "Monday to Friday", "Saturday and Sunday", "Tuesday and Thursday", "Monday and Sunday", "Wednesday"]);
  });

  it("says hours plainly, past midnight as well", () => {
    expect(hoursWords({ from: "08:00", to: "18:00" })).toBe("8:00 am to 6:00 pm");
    expect(hoursWords({ from: "22:00", to: "06:00" })).toBe("10:00 pm to 6:00 am the next day");
    expect(hoursWords({ from: "18:00", to: "00:00" })).toBe("6:00 pm to midnight");
    expect(hoursWords({ from: "00:00", to: "00:00" })).toBe("all day");
  });

  it("names the day only when it is another one", () => {
    expect(momentWords(`${TUESDAY}18:00`, `${TUESDAY}09:00`)).toBe("6:00 pm");
    expect(momentWords("2026-03-04T08:00", `${TUESDAY}19:00`)).toBe("8:00 am on Wednesday");
  });
});

describe("which place is which", () => {
  const places = [{ name: "The forge" }, { name: "The kitchen at home" }, { name: "The Gull" }, { name: "The Gull yard" }];
  it("knows a listed place however a scene words it", () => {
    expect(isAt(places, "The forge", "The forge")).toBe(true);
    expect(isAt(places, "The forge, back room", "The forge")).toBe(true);
    expect(isAt(places, "The Gull yard", "The Gull")).toBe(false);
    expect(isAt(places, "The Gull yard, by the gate", "The Gull yard")).toBe(true);
    expect(isAt(places, "The Gull yard, by the gate", "The Gull")).toBe(false);
  });
  it("never takes one person's home for another's", () => {
    expect(isAt(places, "The kitchen at home", "home")).toBe(false);
    expect(isAt(places, "The coast road", "The coast road")).toBe(true);
    expect(isAt(places, "", "")).toBe(false);
  });
});

describe("one line, as it is typed", () => {
  it("is put in shape", () => {
    expect(checkLine({ days: [3, 1, 1, 9, "2"], from: "8:00", to: "18:00", place: "  The   forge ", doing: "Shoeing and mending." })).toEqual({ days: [1, 3], from: "08:00", to: "18:00", place: "The forge", doing: "Shoeing and mending" });
  });
  it("is refused in plain words when it says nothing", () => {
    expect(() => checkLine({ days: [], from: "08:00", to: "09:00", place: "x" })).toThrow("Pick at least one day");
    expect(() => checkLine({ days: [1], from: "", to: "09:00", place: "x" })).toThrow("the hour it begins");
    expect(() => checkLine({ days: [1], from: "08:00", to: "25:00", place: "x" })).toThrow("the hour it ends");
    expect(() => checkLine({ days: [1], from: "08:00", to: "09:00", place: " " })).toThrow("Say where they are");
    expect(() => checkLine(null)).toThrow();
  });
});

describe("whether the record says someone is dead", () => {
  it("goes by their name with the dying straight after it", () => {
    for (const t of ["Wat Dorling died in the mill fire.", "Wat is dead.", "Two nights ago Wat Dorling was brutally murdered.", "Wat Dorling has been killed by the river gang.", "Wat Dorling lies dead at the ford."]) expect(saysDead(t, "Wat Dorling"), t).toBe(true);
  });
  it("is not fooled by what they did, feared or were told", () => {
    for (const t of [
      "Wat Dorling killed a man at the ford.",
      "Wat Dorling has killed before.",
      "Wat Dorling's brother died in the mill fire.",
      "Bettris Cole believes Wat Dorling is dead.",
      "Nobody can say whether Wat is dead.",
      "Wat Dorling nearly died.",
      "Watson died.",
      "Wat Dorling is dead set on leaving.",
      "Wat Dorling is dead tired.",
    ])
      expect(saysDead(t, "Wat Dorling"), t).toBe(false);
  });
});

// ---- in a story -----------------------------------------------------------------------------

const SHOP = "Hollin's corner shop";
const KITCHEN = "The kitchen at home";
const NINE = "Nine Coins";

let t: TestApp;
let a: number;
beforeEach(async () => {
  t = makeTestApp();
  t.connect({});
  setDays(t.app, true);
  standinHeard.length = 0;
  // Sam Calloway, in the kitchen at home with Nine Coins, on a Tuesday evening.
  a = await startStory(t);
});
afterEach(() => t.cleanup());

const id = (name: string): number => personId(t.world, name);
const call = async <T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> => {
  const http = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  const res = await http.request(path, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: res.status, json: (await res.json()) as T };
};
const add = (name: string): number => t.world.createPerson({ name, role: "cast", summary: "Runs a stall.", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "KEEP OUT" }).id;
const day = (name: string, ...lines: [days: number[], from: string, to: string, place: string, doing?: string][]): void =>
  setDay(t.world, id(name), { lines: lines.map(([days, from, to, place, doing]) => ({ days, from, to, place, doing: doing ?? "" })) });
const move = (place: string, storyTime: string): void => t.play.updateScene(t.world, a, { place, storyTime, weather: "" });
const say = async (text: string, storyId = a): Promise<void> => {
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
};
const told = (recentText = "", storyId = a): string => /\n\nAt this hour:\n([\s\S]*?)\n<\/hour>/.exec(hourFor(t.world, storyId, null, { facts: t.world.memory.listFacts(), recentText }).text)?.[1] ?? "";
const handed = (back = 1): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-back)!.all;
const block = (text = handed()): string => /\n\nAt this hour:\n([\s\S]*?)\n<\/hour>/.exec(text)?.[1] ?? "";

describe("while it is off", () => {
  it("is how a new install has it", () => {
    const fresh = makeTestApp();
    expect(getDays(fresh.app)).toBe(false);
    fresh.cleanup();
  });

  it("sends the narrator exactly what it was sent before there was such a thing", async () => {
    setDays(t.app, false);
    day(NINE, [EVERY_DAY, "08:00", "23:00", SHOP, "minding the till"]);
    await say("Sam looks at the clock.");
    expect(handed()).not.toContain("<hour>");
    expect(t.world.rules.all.list("day_given")).toEqual([]);

    setDays(t.app, true);
    t.play.regenerate(t.world, a);
    await t.play.settled(t.world, a);
    expect(handed(1)).toContain("<hour>");
    expect(handed(1).replace(/<hour>[\s\S]*?<\/hour>\n/, "")).toBe(handed(2));
  });

  it("adds nothing either while it is on and nobody has a day", async () => {
    await say("Sam looks at the clock.");
    expect(handed()).not.toContain("<hour>");
  });
});

describe("what the narrator is told", () => {
  it("says who of those present is where they would be, and until when", () => {
    day(NINE, [EVERY_DAY, "18:00", "23:00", KITCHEN, "going through the post"]);
    move(KITCHEN, `${TUESDAY}19:40`);
    expect(told()).toBe("- Nine Coins is where their day has them: going through the post, until 11:00 pm.");
  });

  it("says who ought to be somewhere else", () => {
    day(NINE, [EVERY_DAY, "18:00", "23:00", SHOP, "minding the till"]);
    move(KITCHEN, `${TUESDAY}19:40`);
    expect(told()).toBe(`- Nine Coins is here, and their day has them somewhere else: ${SHOP}, minding the till, until 11:00 pm.`);
  });

  it("says who is about to be taken away, and only then", () => {
    day(NINE, [EVERY_DAY, "18:00", "20:00", KITCHEN], [EVERY_DAY, "20:00", "23:00", SHOP, "minding the till"]);
    move(KITCHEN, `${TUESDAY}19:10`);
    expect(told()).toBe("- Nine Coins is where their day has them, until 8:00 pm.");
    move(KITCHEN, `${TUESDAY}19:20`);
    expect(told()).toBe(`- Nine Coins is where their day has them, until 8:00 pm.\n- From 8:00 pm, which is soon, their day has Nine Coins somewhere else: ${SHOP}, minding the till.`);
  });

  it("says who would be about the place and is not in the scene", () => {
    add("Old Ferris");
    day("Old Ferris", [EVERY_DAY, "08:00", "18:00", SHOP, "behind the counter"]);
    move(SHOP, `${TUESDAY}10:00`);
    expect(told()).toBe("- Old Ferris is not in the scene, and their day has them here: behind the counter, until 6:00 pm.");
  });

  it("says that a place is empty at this hour, and who is there next", () => {
    add("Old Ferris");
    day("Old Ferris", [WEEKDAYS, "08:00", "18:00", SHOP, "behind the counter"], [EVERY_DAY, "22:00", "07:00", "home", "asleep"]);
    move(SHOP, "2026-03-07T02:00");
    expect(told()).toBe("- Nobody's day has them here at this hour. The next is Old Ferris, from 8:00 am on Monday: behind the counter.");
    // Nobody is ever at the end of the row by their day, so nothing is said of it.
    move("The end of the row", "2026-03-07T02:00");
    expect(told()).toBe("");
  });

  it("does not call a place empty while someone who belongs there stands in it", () => {
    day(NINE, [WEEKDAYS, "08:00", "18:00", SHOP, "minding the till"]);
    move(SHOP, `${TUESDAY}22:00`);
    expect(told()).toBe("");
  });

  it("says where someone would be who has just been spoken of", () => {
    add("Old Ferris");
    day("Old Ferris", [EVERY_DAY, "18:00", "23:00", SHOP, "counting the till"]);
    move(KITCHEN, `${TUESDAY}19:40`);
    expect(told("Where's Nine?")).toBe("");
    expect(told("Have you seen Ferris today?")).toBe(`- Old Ferris, who has just been spoken of, is not here. Their day has them elsewhere: ${SHOP}, counting the till, until 11:00 pm.`);
  });

  it("never speaks of the player's own character", () => {
    day("Sam Calloway", [EVERY_DAY, "18:00", "23:00", SHOP, "stacking shelves"]);
    move(KITCHEN, `${TUESDAY}19:40`);
    expect(told("Sam sits down.")).toBe("");
    expect(hourView(t.world, a, true).people).toEqual([]);
  });

  it("says nothing by a clock with no hour in it", () => {
    day(NINE, [EVERY_DAY, "00:00", "00:00", KITCHEN, "waiting"]);
    move(KITCHEN, "the third night of the siege");
    expect(told()).toBe("");
    expect(hourView(t.world, a, true)).toMatchObject({ tells: false, people: [] });
  });

  it("puts whoever is spoken of first, and keeps it short", () => {
    for (const n of ["Ada Quill", "Bram Stoll", "Cass Wren", "Dov Marsh", "Esme Hart"]) {
      add(n);
      day(n, [EVERY_DAY, "08:00", "23:00", KITCHEN, "peeling potatoes"]);
    }
    move(KITCHEN, `${TUESDAY}19:40`);
    const lines = told("Is Esme in?").split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("Esme Hart");
  });
});

describe("when the app holds its tongue", () => {
  beforeEach(() => {
    add("Old Ferris");
    day("Old Ferris", [EVERY_DAY, "08:00", "18:00", SHOP, "behind the counter"]);
    move(SHOP, `${TUESDAY}10:00`);
    expect(told()).toContain("Old Ferris is not in the scene");
  });

  it("about someone who has left this very scene", () => {
    t.play.setCast(t.world, a, { personId: id("Old Ferris"), present: true, state: "" });
    t.play.setCast(t.world, a, { personId: id("Old Ferris"), present: false, state: "" });
    expect(told("Where did Ferris go?")).toBe("");
    expect(hourView(t.world, a, true).people.find((p) => p.name === "Old Ferris")!.left).toBe(true);
  });

  it("about someone whose day is on hold, until it is taken off", () => {
    setDay(t.world, id("Old Ferris"), { paused: true });
    expect(told("Where's Ferris?")).toBe("");
    expect(hourView(t.world, a, true).paused).toEqual(["Old Ferris"]);
    expect(dayLines(t.world).get(id("Old Ferris"))).toHaveLength(1);
    setDay(t.world, id("Old Ferris"), { paused: false });
    expect(told()).toContain("Old Ferris");
  });

  it("about the dead, once the story's clock has come to it", () => {
    addHappening(t.world, { what: "Old Ferris was killed at the end of the row.", who: "Old Ferris", where: "The end of the row", when: `${TUESDAY}12:00`, size: "big", seen: "open", cause: "A fall.", from: "hand" });
    expect(told()).toContain("Old Ferris is not in the scene");
    move(SHOP, `${TUESDAY}13:00`);
    expect(told("Where's Ferris?")).toBe("");
    expect(hourView(t.world, a, true).gone).toEqual([{ name: "Old Ferris", note: "Old Ferris was killed at the end of the row." }]);
    expect(daysView(t.world, true).people.find((p) => p.name === "Old Ferris")!.gone).toBe("Old Ferris was killed at the end of the row.");
  });

  it("about a death far off, while the page leaves it out until word of it could have come", () => {
    const far = { what: "Old Ferris died on the coast road.", who: "Old Ferris", when: `${TUESDAY}08:00`, size: "big", seen: "open", cause: "A storm.", from: "plot" } as const;
    addHappening(t.world, { ...far, where: "Port Varren, across the sea" });
    expect(told("Where's Ferris?")).toBe("");
    const view = hourView(t.world, a, true);
    expect(view.gone).toEqual([]);
    expect(view.people.find((p) => p.name === "Old Ferris")).toMatchObject({ here: true, line: { doing: "behind the counter" } });
    expect(JSON.stringify(view)).not.toContain("coast road");
    // The same in plain sight of the scene is known at once.
    addHappening(t.world, { ...far, what: "Old Ferris died in his chair.", where: SHOP });
    expect(hourView(t.world, a, true).gone).toEqual([{ name: "Old Ferris", note: "Old Ferris died in his chair." }]);
  });

  it("but never about a death the player's character was there for", () => {
    addHappening(t.world, { what: "Old Ferris died on the coast road.", who: "Old Ferris", when: `${TUESDAY}08:00`, where: "Port Varren, across the sea", size: "big", seen: "open", cause: "A storm.", from: "plot", witnessIds: [id("Sam Calloway")] });
    expect(hourView(t.world, a, true).gone).toEqual([{ name: "Old Ferris", note: "Old Ferris died on the coast road." }]);
  });

  it("about a death another story has shown, only once it is let through", async () => {
    const DEATH = "Old Ferris was killed at the end of the row.";
    const b = t.play.createStory(t.world, { title: "Across the river", playerId: id(NINE), scene: { place: "The end of the row", storyTime: `${TUESDAY}10:00`, weather: "" }, castIds: [], opening: "" });
    await t.play.settled(t.world, b);
    await say(`For all to see, and it is a big change: ${DEATH}`, b);
    // In its own story he is dead, whatever the other says.
    expect(hourView(t.world, b, true).gone.map((g) => g.note)).toEqual([DEATH]);
    t.play.endScene(t.world, a, { scene: { place: SHOP, storyTime: "2026-03-04T10:00", weather: "" }, castIds: [] });
    await t.play.settled(t.world, a);
    const [ask] = t.play.changes(t.world, a).waiting;
    expect(ask).toMatchObject({ what: DEATH });
    expect(told()).toContain("Old Ferris is not in the scene");
    expect(hourView(t.world, a, true).gone).toEqual([]);
    t.play.answerChange(t.world, a, ask!.id, "let", "");
    expect(told("Where's Ferris?")).toBe("");
    expect(hourView(t.world, a, true).gone.map((g) => g.note)).toEqual([DEATH]);
  });

  it("about someone in the middle of another story at about the same hour, and not days later", async () => {
    const b = t.play.createStory(t.world, { title: "Across the river", playerId: id(NINE), scene: { place: "The end of the row", storyTime: `${TUESDAY}11:30`, weather: "" }, castIds: [id("Old Ferris")], opening: "" });
    await t.play.settled(t.world, b);
    expect(told("Where's Ferris?")).toBe("");
    expect(hourView(t.world, a, true).people.find((p) => p.name === "Old Ferris")!.busyIn).toBe("Across the river");
    move(SHOP, "2026-03-05T11:30");
    expect(told()).toContain("Old Ferris is not in the scene");
  });

  it("about a story nobody may read yet: neither its people nor its title is given away", async () => {
    const b = t.play.createStory(t.world, { title: "SEALED TITLE", playerId: id(NINE), scene: { place: "The end of the row", storyTime: `${TUESDAY}10:30`, weather: "" }, castIds: [id("Old Ferris")], opening: "" });
    await t.play.settled(t.world, b);
    t.world.db.run("UPDATE stories SET sealed = 1 WHERE id = ?", b);
    const view = hourView(t.world, a, true);
    expect(JSON.stringify(view)).not.toContain("SEALED TITLE");
    expect(view.people.find((p) => p.name === "Old Ferris")!.busyIn).toBe("");
  });

  it("after three replies of a scene, and speaks again in the next", async () => {
    for (let i = 0; i < 3; i++) {
      await say("Sam waits by the door.");
      expect(block()).toContain("Old Ferris is not in the scene");
    }
    await say("Sam waits by the door.");
    expect(handed()).not.toContain("<hour>");
    // Asked for, he is still a man with a counter to stand behind: this rest is only for what nobody asked.
    t.play.endScene(t.world, a, { scene: { place: SHOP, storyTime: "2026-03-04T10:00", weather: "" }, castIds: [] });
    await t.play.settled(t.world, a);
    await say("Sam waits by the door.");
    expect(block()).toContain("Old Ferris is not in the scene");
  });

  it("of the first few in a crowded place, and goes on to the ones it has not come to", async () => {
    const hands = ["Ada Quill", "Bram Stoll", "Cass Wren", "Dov Marsh", "Esme Hart"];
    for (const n of hands) {
      add(n);
      day(n, [EVERY_DAY, "08:00", "18:00", SHOP, "packing crates"]);
    }
    const named = (): string[] => ["Old Ferris", ...hands].filter((n) => block().includes(n));
    const rounds: string[][] = [];
    for (let i = 0; i < 6; i++) {
      await say("Sam waits by the door.");
      rounds.push(named());
    }
    expect(rounds.map((r) => r.length)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(new Set(rounds.slice(0, 3).flat()).size).toBe(3);
    expect([...new Set(rounds.flat())].sort()).toEqual([...hands, "Old Ferris"].sort());
    await say("Sam waits by the door.");
    expect(handed()).not.toContain("<hour>");
  });

  it("of the first few in a full scene, and goes on to the others there", async () => {
    const hands = ["Ada Quill", "Bram Stoll", "Cass Wren", "Dov Marsh", "Esme Hart", "Finn Oakes"];
    for (const n of hands) {
      add(n);
      day(n, [EVERY_DAY, "08:00", "18:00", KITCHEN, "peeling potatoes"]);
    }
    t.play.endScene(t.world, a, { scene: { place: KITCHEN, storyTime: "2026-03-04T10:00", weather: "" }, castIds: hands.map(id) });
    await t.play.settled(t.world, a);
    const rounds: string[][] = [];
    for (let i = 0; i < 6; i++) {
      await say("Sam puts the kettle on.");
      rounds.push(hands.filter((n) => block().includes(`- ${n} is where`)));
    }
    expect(rounds.map((r) => r.length)).toEqual([4, 4, 4, 2, 2, 2]);
    expect([...new Set(rounds.flat())].sort()).toEqual(hands);
  });

  it("no sooner for a reply written again or taken back", async () => {
    await say("Sam waits by the door.");
    for (let i = 0; i < 4; i++) {
      t.play.regenerate(t.world, a);
      await t.play.settled(t.world, a);
      expect(block()).toContain("Old Ferris is not in the scene");
    }
    expect(t.world.rules.open.list("day_given")).toHaveLength(1);
    t.play.undo(t.world, a);
    expect(t.world.rules.open.list("day_given")).toHaveLength(0);
  });
});

describe("a person's lines", () => {
  it("keep their numbers when they are changed, and go when they are left out", () => {
    day(NINE, [EVERY_DAY, "08:00", "12:00", SHOP, "minding the till"], [EVERY_DAY, "22:00", "06:00", "home", "asleep"]);
    const [first, second] = dayLines(t.world).get(id(NINE))!;
    setDay(t.world, id(NINE), { lines: [{ ...first!, to: "13:00" }, { days: [0], from: "10:00", to: "11:00", place: KITCHEN, doing: "" }] });
    const now = dayLines(t.world).get(id(NINE))!;
    expect(now.map((l) => [l.id === first!.id, l.from, l.to])).toEqual([
      [true, "08:00", "13:00"],
      [false, "10:00", "11:00"],
    ]);
    expect(now.some((l) => l.id === second!.id)).toBe(false);
  });

  it("follow a place that is renamed, and match it however it was typed", () => {
    day(NINE, [EVERY_DAY, "08:00", "12:00", SHOP.toUpperCase(), "minding the till"]);
    const shop = t.world.listPlaces().find((p) => p.name === SHOP)!;
    expect(dayLines(t.world).get(id(NINE))![0]!.place).toBe(SHOP);
    t.world.updatePlace(shop.id, { ...shop, name: "Ferris and Daughter" });
    expect(dayLines(t.world).get(id(NINE))![0]!.place).toBe("Ferris and Daughter");
  });

  it("are saved whole or not at all", () => {
    day(NINE, [EVERY_DAY, "08:00", "12:00", SHOP]);
    expect(() => setDay(t.world, id(NINE), { lines: [{ days: [1], from: "08:00", to: "09:00", place: "home", doing: "" }, { days: [], from: "08:00", to: "09:00", place: "home" }] })).toThrow("Pick at least one day");
    expect(() => setDay(t.world, id(NINE), { lines: Array.from({ length: DAY_LIMITS.lines + 1 }, () => ({ days: [1], from: "08:00", to: "09:00", place: "home" })) })).toThrow("at most 12 lines");
    expect(() => setDay(t.world, 9999, { lines: [] })).toThrow("not in this world");
    expect(dayLines(t.world).get(id(NINE))!.map((l) => l.place)).toEqual([SHOP]);
  });

  it("belong to one person, whose number another person's lines cannot take", () => {
    add("Old Ferris");
    day(NINE, [EVERY_DAY, "08:00", "12:00", SHOP]);
    const mine = dayLines(t.world).get(id(NINE))![0]!;
    setDay(t.world, id("Old Ferris"), { lines: [{ ...mine, place: "home" }] });
    expect(dayLines(t.world).get(id(NINE))![0]).toEqual(mine);
    expect(dayLines(t.world).get(id("Old Ferris"))![0]!.id).not.toBe(mine.id);
  });

  it("go with someone who is deleted, and come back with them", async () => {
    const ferris = add("Old Ferris");
    day("Old Ferris", [EVERY_DAY, "08:00", "18:00", SHOP]);
    move(SHOP, `${TUESDAY}10:00`);
    expect((await call("DELETE", `/api/worlds/${t.world.id}/people/${ferris}`)).status).toBe(200);
    expect(told("Where's Ferris?")).toBe("");
    expect(daysView(t.world, true).people.some((p) => p.id === ferris)).toBe(false);
    expect((await call("POST", `/api/worlds/${t.world.id}/people/${ferris}/restore`)).status).toBe(200);
    expect(told()).toContain("Old Ferris");
  });
});

describe("days written by an AI", () => {
  const asked = [
    { id: 1, name: "Hanne Lund" },
    { id: 2, name: "Piet Oduya" },
  ];
  const places = [{ name: "The east jetty" }];

  it("reads the ways an AI writes days of the week", () => {
    const read: [unknown, number[]][] = [
      ["every day", EVERY_DAY],
      ["Daily", EVERY_DAY],
      ["weekdays", WEEKDAYS],
      ["weekends", WEEKEND],
      ["mon, thu", [1, 4]],
      ["Mon-Fri", WEEKDAYS],
      ["Monday to Wednesday", [1, 2, 3]],
      ["fri-mon", [0, 1, 5, 6]],
      ["Tuesdays and Saturdays", [2, 6]],
      [["sun", "wed"], [0, 3]],
      ["mon-tue, sat", [1, 2, 6]],
      ["now and then", []],
      [7, []],
    ];
    for (const [raw, days] of read) expect(readDays(raw), JSON.stringify(raw)).toEqual(days);
  });

  it("keeps the lines that can be used, for the people who were asked for", () => {
    const answer = `Here you are:\n${JSON.stringify({
      days: [
        { name: "hanne lund", lines: [{ days: "weekdays", from: "7:00", to: "15:00", place: "the east jetty", doing: "mending nets." }, { days: "weekdays", from: "noon", to: "13:00", place: "home" }, { days: "every day", from: "22:00", to: "24:00", place: "home", doing: "asleep" }] },
        { name: "Hanne Lund", lines: [{ days: "sun", from: "01:00", to: "02:00", place: "twice" }] },
        { name: "Somebody Else", lines: [{ days: "sun", from: "01:00", to: "02:00", place: "nowhere" }] },
        { name: "Piet Oduya", lines: "none" },
      ],
    })}`;
    expect(readDayPlan(answer, asked, places)).toEqual({
      drafts: [
        {
          personId: 1,
          name: "Hanne Lund",
          lines: [
            { days: WEEKDAYS, from: "07:00", to: "15:00", place: "The east jetty", doing: "mending nets" },
            { days: EVERY_DAY, from: "22:00", to: "00:00", place: "home", doing: "asleep" },
          ],
        },
      ],
      without: ["Piet Oduya"],
    });
    for (const bad of ["", "I would rather not.", "{}", '{"days": 4}', '{"days": [null, 3]}']) expect(readDayPlan(bad, asked, places)).toEqual({ drafts: [], without: ["Hanne Lund", "Piet Oduya"] });
  });

  it("asks once for everyone ticked, tells the AI no private note, and saves nothing", async () => {
    add("Old Ferris");
    day(NINE, [EVERY_DAY, "18:00", "23:00", KITCHEN, "going through the post"]);
    const before = standinHeard.length;
    const res = await call<DaysIdeas>("POST", `/api/worlds/${t.world.id}/days/write`, { people: [id("Old Ferris"), id("Sam Calloway")] });
    expect(res.status).toBe(200);
    expect(standinHeard.length).toBe(before + 1);
    const sent = standinHeard.at(-1)!;
    expect(sent.job).toBe("The rules for writing someone's day");
    expect(sent.all).toContain("## Old Ferris");
    expect(sent.all).toContain("- Nine Coins: Every day, 6:00 pm to 11:00 pm, The kitchen at home, going through the post");
    expect(sent.all).not.toContain("KEEP OUT");
    expect(res.json.drafts.map((d) => d.name).sort()).toEqual(["Old Ferris", "Sam Calloway"]);
    // The line with no hour in it was left out, and the place is spelled as the world has it.
    expect(res.json.drafts[0]!.lines).toHaveLength(2);
    expect(t.world.listPlaces().map((p) => p.name)).toContain(res.json.drafts[0]!.lines[0]!.place);
    expect(dayLines(t.world).has(id("Old Ferris"))).toBe(false);
  });

  it("says so plainly when it is off, when nobody is ticked and when nothing usable came back", async () => {
    const write = (people: number[]) => call<{ error: string }>("POST", `/api/worlds/${t.world.id}/days/write`, { people });
    expect(await write([])).toMatchObject({ status: 400, json: { error: "Tick who to write a day for." } });
    t.connect({ model: "stand-in-unreadable-notes" });
    const bad = await write([id(NINE)]);
    expect(bad.status).toBe(502);
    expect(bad.json.error).toContain("no days that could be read");
    setDays(t.app, false);
    const before = standinHeard.length;
    expect((await write([id(NINE)])).status).toBe(409);
    expect(standinHeard.length).toBe(before);
  });

  it("is asked for in words anyone can change", () => {
    expect(PROMPT_LIST.find((p) => p.id === "dayplan")?.theDefault).toBe(DAY_PLAN_RULES);
    expect(PROMPT_LIST.find((p) => p.id === "days")?.theDefault).toBe(DAY_RULES);
    const empty = buildDayPlanPrompt({ world: { name: "Nowhere", premise: "" }, places: [], people: [], known: [] });
    expect(empty.messages[0]!.parts[0]!.text).toContain("None are listed.");
  });
});

describe("the pages", () => {
  it("are given a world's days, one person's as they are saved, and one hour of a story", async () => {
    const state = await call<AppState>("PUT", "/api/days", { on: false });
    expect(state.json.days).toBe(false);
    expect((await call<AppState>("PUT", "/api/days", { on: true })).json.days).toBe(true);
    const saved = await call<DaysView>("PUT", `/api/worlds/${t.world.id}/days/${id(NINE)}`, { lines: [{ days: EVERY_DAY, from: "18:00", to: "23:00", place: KITCHEN, doing: "going through the post" }], paused: false });
    expect(saved.json.people.find((p) => p.name === NINE)!.lines).toHaveLength(1);
    expect((await call<DaysView>("GET", `/api/worlds/${t.world.id}/days`)).json).toEqual(saved.json);
    move(KITCHEN, `${TUESDAY}19:40`);
    const hour = await call<HourView>("GET", `/api/worlds/${t.world.id}/stories/${a}/hour`);
    expect(hour.json).toMatchObject({ on: true, tells: true, place: KITCHEN, empty: null, people: [{ name: NINE, present: true, here: true, busyIn: "", next: { at: `${TUESDAY}23:00`, line: null } }] });
    const bad = await call<{ error: string }>("PUT", `/api/worlds/${t.world.id}/days/${id(NINE)}`, { lines: [{ days: [] }] });
    expect(bad).toMatchObject({ status: 400, json: { error: "Pick at least one day of the week for every line." } });
  });
});
