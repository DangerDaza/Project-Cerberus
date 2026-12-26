// Word of you: what the people the player's character meets could have heard
// of them. The rings the news keeps to, turned round: a neighbour hears by
// evening, someone who knows them in a few days, a stranger never. Off until
// switched on, and then nothing sealed is ever used for it.

import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { addHappening, listHappenings, type NewHappening } from "../../src/server/rules/happenings.ts";
import { getWord, setSeen, setWord, tiedByCard, WORD_OFFERS, wordFor, wordView } from "../../src/server/rules/wordof.ts";
import type { Person, PersonInput } from "../../src/shared/types.ts";
import { travels } from "../../src/shared/wordof.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const SAM = "Sam Calloway";
const SHOP = "Hollin's corner shop";
const END = "The end of the row";
const WINDOW = "Sam Calloway put a brick through the window of Hollin's corner shop.";

let t: TestApp;
let a: number;
beforeEach(async () => {
  t = makeTestApp();
  t.connect({});
  setWord(t.app, true);
  standinHeard.length = 0;
  a = await startStory(t);
});
afterEach(() => t.cleanup());

const id = (name: string): number => personId(t.world, name);
const say = async (storyId: number, text: string): Promise<string> => {
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
  return t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!.text;
};
const nextScene = async (storyId: number, place: string, storyTime: string, cast: string[]): Promise<void> => {
  t.play.endScene(t.world, storyId, { scene: { place, storyTime, weather: "" }, castIds: cast.map(id) });
  await t.play.settled(t.world, storyId);
};
/** Another story of the same world. */
const other = async (playerName: string, scene: { place: string; storyTime: string }, cast: string[] = []): Promise<number> => {
  const storyId = t.play.createStory(t.world, { title: "The other story", playerId: id(playerName), scene: { ...scene, weather: "" }, castIds: cast.map(id), opening: "An ordinary day." });
  await t.play.settled(t.world, storyId);
  return storyId;
};
/** Someone nobody in this world has a word about on their card. */
const add = (name: string, more: Partial<PersonInput> = {}): number =>
  t.world.createPerson({ name, role: "cast", summary: "Runs a stall.", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "", ...more }).id;
const setArea = (name: string, area: string): void => {
  const place = t.world.listPlaces().find((p) => p.name === name)!;
  t.world.updatePlace(place.id, { ...place, area });
};
const handed = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.last;
/** The lines of the block the narrator was handed last, without its instructions. */
const block = (): string => /<word>[\s\S]*?\n\nOf Sam Calloway:\n([\s\S]*?)\n<\/word>/.exec(handed())?.[1] ?? "";
const look = (storyId = a): string => /\n\nOf [^\n]+:\n([\s\S]*?)\n<\/word>/.exec(wordFor(t.world, storyId, null, { facts: t.world.memory.listFacts(), recentText: "" }).text)?.[1] ?? "";
/** A note about Sam, as a player would write it by hand. */
const note = (more: { text: string; knowerIds: number[] }): Parameters<typeof t.world.memory.addFact>[0] => ({
  storyId: null,
  sceneId: null,
  runId: null,
  messageId: null,
  about: [SAM],
  aboutIds: [id(SAM)],
  quote: "",
  since: "",
  origin: "player",
  ...more,
});
/** Something Sam did, put on the world's list by hand of the test. */
const did = (more: Partial<NewHappening> = {}): number =>
  addHappening(t.world, { what: WINDOW, who: SAM, where: SHOP, when: "2026-03-03T10:00", size: "small", seen: "open", cause: "", from: "hand", ...more });

describe("while it is off", () => {
  it("sends the narrator exactly what it was sent before there was such a thing", async () => {
    setWord(t.app, false);
    add("Old Ferris");
    // In this very story, so that it is not also news for the one who did it.
    did({ storyId: a });
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris"]);
    await say(a, "Sam nods to the man on the wall.");
    expect(handed()).not.toContain("<word>");
    expect(t.world.rules.all.list("word_given")).toEqual([]);

    // With it on, one block is there and nothing else is different.
    setWord(t.app, true);
    t.play.regenerate(t.world, a);
    await t.play.settled(t.world, a);
    const on = standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.all;
    const off = standinHeard.filter((h) => h.job === "The narrator's rules").at(-2)!.all;
    expect(on).toContain("<word>");
    expect(on.replace(/<word>[\s\S]*?<\/word>\n/, "")).toBe(off);
  });

  it("is how a new install has it", () => {
    const fresh = makeTestApp();
    expect(getWord(fresh.app)).toBe(false);
    fresh.cleanup();
  });
});

describe("what has reached someone", () => {
  it("is the talk of the same part of the world after a few hours", async () => {
    add("Old Ferris");
    did();
    await nextScene(a, END, "2026-03-03T15:00", ["Old Ferris"]);
    expect(look()).toBe("- No story has shown Sam Calloway meeting any of these before this scene, and nothing Sam Calloway has done has reached them: Old Ferris.");
    t.play.updateScene(t.world, a, { place: END, storyTime: "2026-03-03T16:00", weather: "" });
    expect(look()).toBe(
      `- ${WINDOW} (Where: ${SHOP}. When: Tuesday 3 March 2026, 10:00 am.) It has reached Old Ferris as the talk of this part of the world.\n- No story has shown Sam Calloway meeting any of these before this scene: Old Ferris (may know the face).`,
    );
  });

  it("goes round the place it happened in within the hour", async () => {
    add("Old Ferris");
    did();
    await nextScene(a, `${SHOP}, at the till`, "2026-03-03T11:00", ["Old Ferris"]);
    expect(look()).toContain("It has reached Old Ferris because it happened here.");
  });

  it("never reaches a stranger in another part of the world, unless it is news for all of it", async () => {
    setArea(SHOP, "Garside");
    t.world.createPlace({ name: "Port Lowan", description: "", area: "The coast" });
    add("Old Ferris");
    did();
    await nextScene(a, "Port Lowan", "2026-06-01T10:00", ["Old Ferris"]);
    expect(look()).toContain("has reached them: Old Ferris.");
    did({ what: "Sam Calloway set the whole coast's lights out.", wide: true, when: "2026-05-20T10:00" });
    expect(look()).toContain("It has reached Old Ferris as news from far away.");
    expect(look()).toContain("Old Ferris (knows the name and the tale, not the face).");
    expect(look()).not.toContain(WINDOW);
  });

  it("is passed on in a few days to someone tied to it, wherever they are", async () => {
    setArea(SHOP, "Garside");
    t.world.createPlace({ name: "Port Lowan", description: "", area: "The coast" });
    add("Mara Vell", { notes: "Went to school with Sam Calloway." });
    did();
    await nextScene(a, "Port Lowan", "2026-03-05T10:00", ["Mara Vell"]);
    // Her card says they know each other, so nothing is said of a first meeting, and there is no word yet.
    expect(look()).toBe("");
    t.play.updateScene(t.world, a, { place: "Port Lowan", storyTime: "2026-03-06T10:00", weather: "" });
    expect(look()).toBe(`- ${WINDOW} (Where: ${SHOP}. When: Tuesday 3 March 2026, 10:00 am.) It has reached Mara Vell through people they know.`);
  });

  it("is nothing that has not happened yet by this story's clock", async () => {
    add("Old Ferris");
    did({ when: "2026-04-03T10:00" });
    await nextScene(a, END, "2026-03-20T10:00", ["Old Ferris"]);
    expect(look()).not.toContain(WINDOW);
    expect(wordView(t.world, a, true).about).toEqual([]);
  });

  it("is left to memory for those who were there or have been told", async () => {
    add("Old Ferris");
    add("Mara Vell");
    await nextScene(a, SHOP, "2026-03-03T21:00", ["Old Ferris"]);
    await say(a, `For all to see: ${WINDOW}`);
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris", "Mara Vell"]);
    expect(look()).not.toContain("Old Ferris");
    expect(look()).toContain("It has reached Mara Vell as");
    expect(wordView(t.world, a, true).about).toMatchObject([{ what: WINDOW, knownBy: ["Old Ferris"], storyTitle: "", held: false }]);
    expect(wordView(t.world, a, true).here.map((p) => [p.name, p.met, p.firstHand, p.heard.length])).toEqual([
      ["Old Ferris", "met", 1, 0],
      ["Mara Vell", "not", 0, 1],
    ]);
  });

  it("is never what only those who were there know", async () => {
    add("Old Ferris");
    add("Mara Vell");
    await nextScene(a, SHOP, "2026-03-03T21:00", ["Old Ferris"]);
    await say(a, `Seen only by those here: ${WINDOW}`);
    await nextScene(a, SHOP, "2026-06-05T10:00", ["Mara Vell"]);
    expect(look()).toBe("- No story has shown Sam Calloway meeting any of these before this scene, and nothing Sam Calloway has done has reached them: Mara Vell.");
    const view = wordView(t.world, a, true);
    expect(view.about).toEqual([]);
    expect(view.quiet).toMatchObject([{ what: WINDOW, knownBy: ["Old Ferris"] }]);
  });
});

describe("someone met before", () => {
  it("is told only what came since they last met", async () => {
    add("Old Ferris");
    did({ what: "Sam Calloway paid off Hollin's rent.", when: "2026-03-04T08:00" });
    await nextScene(a, END, "2026-03-04T20:00", ["Old Ferris"]);
    expect(look()).toContain("paid off Hollin's rent");
    did({ when: "2026-03-05T08:00" });
    await nextScene(a, END, "2026-03-06T10:00", ["Old Ferris"]);
    expect(look()).toBe(
      `- ${WINDOW} (Where: ${SHOP}. When: Thursday 5 March 2026, 8:00 am.) It has reached Old Ferris as the talk of this part of the world.\n- Old Ferris last met Sam Calloway before this scene (Wednesday 4 March 2026, 8:00 pm). What has reached them came after that.`,
    );
    await nextScene(a, END, "2026-03-07T10:00", ["Old Ferris"]);
    expect(look()).toBe("");
  });

  it("counts a meeting in another story, whoever was played in it, and not one that is still to come", async () => {
    add("Old Ferris");
    await other("Old Ferris", { place: END, storyTime: "2026-03-04T09:00" }, [SAM]);
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris"]);
    expect(wordView(t.world, a, true).here).toMatchObject([{ name: "Old Ferris", met: "met", last: { when: "2026-03-04T09:00", storyTitle: "The other story", ownStory: false } }]);
    expect(look()).toBe("");
    add("Mara Vell");
    await other(SAM, { place: END, storyTime: "2026-08-04T09:00" }, ["Mara Vell"]);
    await nextScene(a, END, "2026-03-06T10:00", ["Mara Vell"]);
    expect(look()).toContain("before this scene, and nothing Sam Calloway has done has reached them: Mara Vell.");
  });

  it("goes by the order of the scenes where the dates are words", async () => {
    add("Old Ferris");
    await nextScene(a, END, "the first evening", ["Old Ferris"]);
    await nextScene(a, SHOP, "the next morning", ["Nine Coins"]);
    await say(a, `For all to see: ${WINDOW}`);
    await nextScene(a, END, "the night after", ["Old Ferris"]);
    expect(look()).toContain("- Old Ferris last met Sam Calloway before this scene (the first evening).");
    await nextScene(a, END, "a week on", ["Old Ferris"]);
    expect(look()).toBe("");
  });
});

describe("who is called a new face", () => {
  const person = (name: string, more: Partial<Person> = {}): Person =>
    ({ id: 1, name, role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "", ...more }) as Person;

  it("is nobody a card ties to the player's character", () => {
    const sam = person(SAM, { notes: "Lives at number 9 with Nine Coins." });
    expect(tiedByCard(person("Nine Coins"), sam)).toBe(true);
    expect(tiedByCard(person("Mara Vell", { want: "To get her money back from Sam." }), sam)).toBe(true);
    expect(tiedByCard(person("Callum Reyes", { summary: "Leads the lads who egged your house." }), sam)).toBe(true);
    expect(tiedByCard(person("Ada Calloway"), sam)).toBe(true);
    // The way they talk says nothing, and neither does a name inside another word.
    expect(tiedByCard(person("Old Ferris", { sampleLines: '"You there!"', voice: "Asks what you want.", notes: "Sells samphire by the Samson bridge." }), sam)).toBe(false);
  });

  it("is nobody who was there when the story began, and nobody with an older note about them", async () => {
    add("Old Ferris");
    const b = await other(SAM, { place: END, storyTime: "2026-03-02T09:00" }, ["Old Ferris"]);
    expect(wordView(t.world, b, true).here).toMatchObject([{ name: "Old Ferris", met: "unsure" }]);
    add("Mara Vell");
    t.world.memory.addFact(note({ text: "Sam once pulled Mara out of the canal.", knowerIds: [id("Mara Vell")] }));
    await nextScene(b, END, "2026-03-03T09:00", ["Mara Vell"]);
    expect(wordView(t.world, b, true).here).toMatchObject([{ name: "Mara Vell", met: "unsure" }]);
    expect(look(b)).toBe("");
  });

  it("stays one for the scene they meet in, whatever they learn there", async () => {
    add("Old Ferris");
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris"]);
    await say(a, "Sam Calloway holds out a hand and gives a name.");
    expect(look()).toContain("before this scene, and nothing Sam Calloway has done has reached them: Old Ferris.");
    await nextScene(a, END, "2026-03-06T10:00", ["Old Ferris"]);
    expect(look()).toBe("");
  });
});

describe("what the narrator is handed", () => {
  it("is pushed for a few replies and then waits for the talk to come to it", async () => {
    add("Old Ferris");
    did();
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris"]);
    for (let i = 0; i < WORD_OFFERS; i++) {
      await say(a, "Sam sits on the wall.");
      expect(block()).toContain(WINDOW);
    }
    await say(a, "Sam sits on the wall.");
    // They have heard, so they are not a new face either: there is nothing to say.
    expect(handed()).not.toContain("<word>");
    await say(a, "Sam asks how Hollin is keeping.");
    expect(block()).toContain(WINDOW);
  });

  it("is the same for another version, which does not use one up, and is given back by Undo", async () => {
    add("Old Ferris");
    did();
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris"]);
    await say(a, "Sam sits on the wall.");
    await say(a, "Sam looks at the light.");
    const first = block();
    expect(first).toContain(WINDOW);
    const given = (): number => t.world.rules.open.list("word_given", { storyId: a }).length;
    expect(given()).toBe(2);
    t.play.regenerate(t.world, a);
    await t.play.settled(t.world, a);
    expect(block()).toBe(first);
    expect(given()).toBe(2);
    t.play.undo(t.world, a);
    expect(given()).toBe(1);
  });

  it("holds two things a person at most, a big one first, and four people", async () => {
    for (const name of ["Ann One", "Bea Two", "Cal Three", "Dee Four", "Eli Five"]) add(name);
    did({ what: "Sam Calloway sank the ferry.", size: "big", when: "2026-03-01T10:00" });
    did({ what: "Sam Calloway sang on the bridge.", when: "2026-03-02T10:00" });
    did();
    await nextScene(a, END, "2026-03-05T10:00", ["Ann One", "Bea Two", "Cal Three", "Dee Four", "Eli Five"]);
    // A thing is written once, however many people it has reached.
    expect(look().split("\n")).toEqual([
      expect.stringMatching(/^- Sam Calloway sank the ferry\. .* It has reached Ann One, Bea Two, Cal Three and Dee Four as the talk of this part of the world\.$/),
      expect.stringMatching(/^- Sam Calloway put a brick .* It has reached Ann One, Bea Two, Cal Three and Dee Four as /),
      expect.stringMatching(/^- No story has shown .*: Ann One \(may know the face\), Bea Two /),
    ]);
    expect(look()).not.toContain("sang on the bridge");
    // Whoever is being spoken to comes first.
    const asked = wordFor(t.world, a, null, { facts: [], recentText: "Sam turns to Eli Five." }).text;
    expect(asked).toContain("It has reached Eli Five, Ann One, Bea Two and Cal Three as");
    expect(asked).not.toContain("Dee Four");
  });

  it("never holds anything of a story nobody may read, and that story is not told of it either", async () => {
    add("Old Ferris");
    const b = await other("Old Ferris", { place: END, storyTime: "2026-03-04T09:00" }, [SAM]);
    t.world.db.run("UPDATE stories SET sealed = 1 WHERE id = ?", b);
    did({ sealed: true, storyId: b });
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris"]);
    expect(look()).toBe("- No story has shown Sam Calloway meeting any of these before this scene, and nothing Sam Calloway has done has reached them: Old Ferris.");
    expect(wordView(t.world, a, true)).toMatchObject({ about: [], quiet: [], unnamed: [], here: [{ met: "not", last: null }] });
    expect(wordFor(t.world, b, null, { facts: [], recentText: "" }).text).toBe("");
    expect(wordView(t.world, b, true).here).toEqual([]);
  });
});

describe("between stories", () => {
  it("lets a big change through only where it has been let through, and at once in its own", async () => {
    add("Old Ferris");
    const b = await other(SAM, { place: SHOP, storyTime: "2026-03-03T10:00" }, ["Nine Coins"]);
    await say(b, "For all to see, and it is a big change: Sam Calloway burned down Hollin's corner shop.");
    await nextScene(b, END, "2026-03-05T10:00", ["Old Ferris"]);
    expect(look(b)).toContain("Sam Calloway burned down Hollin's corner shop.");
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris"]);
    expect(look(a)).not.toContain("burned down");
    expect(wordView(t.world, a, true).about).toMatchObject([{ held: true, storyTitle: "The other story" }]);
  });

  it("carries nothing over when the stories are cut apart", async () => {
    add("Old Ferris");
    const b = await other(SAM, { place: SHOP, storyTime: "2026-03-03T10:00" }, ["Nine Coins"]);
    await say(b, `For all to see: ${WINDOW}`);
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris"]);
    expect(look(a)).toContain(WINDOW);
    t.world.setMeta("stories_linked", "no");
    expect(look(a)).not.toContain(WINDOW);
    expect(wordView(t.world, a, true).about).toEqual([]);
  });
});

describe("the page", () => {
  let hono: Hono;
  beforeEach(() => {
    hono = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await hono.request(path, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: res.status, json: (await res.json()) as Record<string, never> };
  };

  it("hushes a thing up and lets it get about, for every story", async () => {
    add("Old Ferris");
    await nextScene(a, SHOP, "2026-03-03T21:00", ["Nine Coins"]);
    await say(a, `For all to see: ${WINDOW}`);
    await nextScene(a, END, "2026-03-05T10:00", ["Old Ferris"]);
    const line = listHappenings(t.world, t.world.rules.open)[0]!;
    const path = `/api/worlds/${t.world.id}/stories/${a}/word`;
    expect((await call("GET", path)).json).toMatchObject({ on: true, playerName: SAM, about: [{ id: line.id }], quiet: [] });
    const hushed = await call("PUT", `${path}/${line.id}`, { seen: "witnessed" });
    expect(hushed.json).toMatchObject({ about: [], quiet: [{ id: line.id, knownBy: ["Nine Coins"] }], here: [{ name: "Old Ferris", heard: [] }] });
    expect(look()).not.toContain(WINDOW);
    expect((await call("PUT", `${path}/${line.id}`, { seen: "open" })).json).toMatchObject({ about: [{ id: line.id }], here: [{ heard: [{ how: "near" }] }] });
    expect((await call("PUT", `${path}/${line.id}`, { seen: "gone" })).status).toBe(400);
  });

  it("turns only lines about this story's player", async () => {
    const theirs = addHappening(t.world, { what: "Callum Reyes was let off.", who: "Callum Reyes", where: END, when: "2026-03-01T10:00", size: "small", seen: "open", cause: "", from: "hand" });
    expect(() => setSeen(t.world, a, theirs, "witnessed")).toThrow("no longer on the list");
    const sealed = did({ sealed: true });
    expect(() => setSeen(t.world, a, sealed, "open")).toThrow("no longer on the list");
  });

  it("says when no place has its part of the world written down", () => {
    expect(wordView(t.world, a, true).allNear).toBe(true);
    setArea(SHOP, "Garside");
    expect(wordView(t.world, a, true).allNear).toBe(false);
  });

  it("lists what people know of without the name", async () => {
    const factId = t.world.memory.addFact(note({ text: WINDOW, knowerIds: [id("Nine Coins")] }));
    addHappening(t.world, { what: "Someone put a brick through Hollin's window.", who: "", where: SHOP, when: "2026-03-02T10:00", size: "small", seen: "open", cause: "", from: "story", factId });
    const view = wordView(t.world, a, true);
    expect(view.about).toEqual([]);
    expect(view.unnamed).toMatchObject([{ what: "Someone put a brick through Hollin's window." }]);
  });

  it("leaves out what the player's character could not know of yet", async () => {
    setArea(SHOP, "Garside");
    setArea(END, "Moorgate");
    const TOLD = "Vera Hollin told the police that Sam Calloway broke her window.";
    // From a story Sam was never in, and from a plot nobody has said yes to.
    const b = await other("Callum Reyes", { place: SHOP, storyTime: "2026-03-04T10:00" });
    const line = (more: Partial<NewHappening>): number =>
      addHappening(t.world, { what: TOLD, who: "Vera Hollin", where: SHOP, when: "2026-03-04T10:00", size: "small", seen: "open", cause: "", from: "story", storyId: b, ...more });
    line({});
    line({ what: "Vera Hollin hid a stolen watch in Sam Calloway's coat.", seen: "witnessed" });
    line({ what: "A price was put on Sam Calloway's head.", from: "plot", storyId: null, size: "big", state: "waiting" });

    // Word of it takes three days to come this far.
    await nextScene(a, END, "2026-03-05T11:00", ["Nine Coins"]);
    expect(wordView(t.world, a, true)).toMatchObject({ about: [], quiet: [] });
    await nextScene(a, END, "2026-03-08T11:00", ["Nine Coins"]);
    expect(wordView(t.world, a, true)).toMatchObject({ about: [{ what: TOLD }], quiet: [] });
  });

  it("lists what the player's character was there for in another story, whoever was played in it", async () => {
    const b = await other("Callum Reyes", { place: SHOP, storyTime: "2026-03-03T10:00" }, [SAM]);
    await say(b, `For all to see: ${WINDOW}`);
    const c = await other(SAM, { place: "Far away", storyTime: "2026-03-03T10:30" });
    setArea(SHOP, "Garside");
    expect(wordView(t.world, c, true).about).toMatchObject([{ what: WINDOW, storyTitle: "The other story" }]);
  });

  it("has a switch that is off until it is pressed", async () => {
    setWord(t.app, false);
    expect((await call("GET", "/api/state")).json).toMatchObject({ word: false });
    expect((await call("PUT", "/api/word", { on: true })).json).toMatchObject({ word: true });
    expect((await call("PUT", "/api/word", { on: "yes" })).json).toMatchObject({ word: false });
  });

  it("says how far a thing has got", () => {
    const line = { when: "2026-03-03T10:00", wide: false, seen: "open" as const };
    expect(travels(line, "2026-03-03T11:00", SAM)).toBe(
      "So far it is known only where it happened. Word of it reaches those who know Sam Calloway, wherever they are, by Friday 6 March 2026. Strangers further off never hear of it.",
    );
    expect(travels({ ...line, wide: true }, "2026-03-07T11:00", SAM)).toBe(
      "It is the talk of the part of the world it happened in. Anyone who knows Sam Calloway has had word of it, wherever they are. It is known everywhere by Tuesday 10 March 2026.",
    );
    expect(travels({ ...line, seen: "witnessed" }, "2026-03-07T11:00", SAM)).toBe("");
    expect(travels({ ...line, when: "the first evening" }, "2026-03-07T11:00", SAM)).toBe("");
  });
});
