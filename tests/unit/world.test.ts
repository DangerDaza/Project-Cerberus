// The world beyond the scene: what one story shows can be news in another,
// and a gate decides what arrives. Would this reach the player's character?
// If not, the story never hears of it.

import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { addDays, addHours, hasCome } from "../../src/shared/time.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { changesView, listHappenings, samePlace, toldByWords, toldIn, waitingChanges } from "../../src/server/rules/happenings.ts";
import { addPlot, advancePlots, listPlots } from "../../src/server/rules/plots.ts";
import { addRumour, graveByWords, listRumours, MAX_APP_RUMOURS, MAX_TALK_PER_READING, restRank, TALK_LIFE } from "../../src/server/rules/rumours.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("story dates", () => {
  it("can be counted with", () => {
    expect(addHours("2026-03-03T19:40", 6)).toBe("2026-03-04T01:40");
    expect(addDays("2026-02-27T08:00", 3)).toBe("2026-03-02T08:00");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01T00:00");
    expect(addDays("the morning after", 1)).toBe("");
  });

  it("never hold anything back when they are words", () => {
    expect(hasCome("2026-03-04T01:40", "2026-03-03T19:40")).toBe(false);
    expect(hasCome("2026-03-03T19:40", "2026-03-03T19:40")).toBe(true);
    expect(hasCome("some time later", "2026-03-03T19:40")).toBe(true);
  });
});

describe("telling places and news apart", () => {
  it("takes a room of a place for the place", () => {
    expect(samePlace("Hollin's corner shop", "hollin's corner shop, at the till")).toBe(true);
    expect(samePlace("Hollin's corner shop", "The end of the row")).toBe(false);
    expect(samePlace("", "The end of the row")).toBe(false);
  });

  it("does not take a scene at the same place for news of what happened there", () => {
    const h = { what: "Hollin's corner shop burned down in the night.", who: "", where: "Hollin's corner shop" };
    expect(toldByWords(h, "You stop at Hollin's corner shop for milk. The till is quiet.")).toBe(false);
    expect(toldByWords(h, "They say Hollin's corner shop burned down in the night.")).toBe(true);
  });
});

describe("what reaches a story", () => {
  let t: TestApp;
  let a: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    a = await startStory(t);
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  /** A second story in the same world, played by someone else. */
  const other = async (scene: { place: string; storyTime: string }, cast: string[] = []): Promise<number> => {
    const storyId = t.play.createStory(t.world, {
      title: "The other story",
      playerId: id("Callum Reyes"),
      scene: { ...scene, weather: "" },
      castIds: cast.map(id),
      opening: "Callum is out and about.",
    });
    await t.play.settled(t.world, storyId);
    return storyId;
  };
  const say = async (storyId: number, text: string): Promise<string> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
    return t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!.text;
  };
  const nextScene = async (storyId: number, place: string, storyTime: string, cast: string[] = ["Nine Coins"]): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place, storyTime, weather: "" }, castIds: cast.map(id) });
    await t.play.settled(t.world, storyId);
  };
  const handed = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.last;
  /** Everything the narrator of the first story was ever handed. The other story's narrator is not counted: it is told what its own player typed. */
  const everHanded = (): string =>
    standinHeard
      .filter((h) => h.job === "The narrator's rules" && h.all.includes("Sam Calloway (the player)"))
      .map((h) => h.last)
      .join("\n");
  const shown = (storyId: number): string => {
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    return view.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  };
  const setArea = (name: string, area: string): void => {
    const place = t.world.listPlaces().find((p) => p.name === name)!;
    t.world.updatePlace(place.id, { ...place, area });
  };
  const SHUTS = "Hollin's corner shop now shuts at six.";

  it("hears a small change close by as the talk of the place, a few hours on, and only once", async () => {
    const b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" });
    await say(b, `For all to see: ${SHUTS}`);
    expect(listHappenings(t.world, t.world.rules.open)).toMatchObject([{ what: SHUTS, where: "Hollin's corner shop", size: "small", seen: "open", state: "true", from: "story" }]);

    const reply = await say(a, "Sam puts the kettle on.");
    expect(handed()).toContain(`- New, as the talk of this part of the world: ${SHUTS} (Where: Hollin's corner shop. When: Tuesday 3 March 2026, 10:00 am.)`);
    expect(reply).toContain(`Word reaches you: ${SHUTS}`);
    expect(toldIn(t.world, a).map((x) => x.quote)).toEqual([SHUTS]);
    // The story it happened in is never handed its own news back.
    await say(b, "Callum kicks a can along the wall.");
    expect(handed()).not.toContain("<news>");

    // Told once, it is not pushed again, and comes back only when the talk touches it.
    await say(a, "Sam looks out at the yard.");
    expect(handed()).not.toContain("<news>");
    await say(a, "Sam wonders whether Hollin's is still open.");
    expect(handed()).toContain(`- Known to Sam Calloway already: ${SHUTS}`);
    expect(handed()).not.toContain("- New,");
  });

  it("is offered again until the story has told it", async () => {
    const b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" });
    await say(b, `For all to see: ${SHUTS}`);
    const first = await say(a, "Sam is busy. No news may come now.");
    expect(handed()).toContain("- New,");
    expect(first).not.toContain("Word reaches you");
    expect(toldIn(t.world, a)).toEqual([]);
    const second = await say(a, "Sam sits down at last.");
    expect(second).toContain(`Word reaches you: ${SHUTS}`);
    expect(toldIn(t.world, a)).toHaveLength(1);
  });

  it("does not hear it before it could have got there", async () => {
    const b = await other({ place: "The end of the row", storyTime: "2026-03-03T19:00" });
    await say(b, `For all to see: ${SHUTS}`);
    await say(a, "Sam puts the kettle on.");
    expect(everHanded()).not.toContain(SHUTS);
    await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
    await say(a, "Sam comes down for breakfast.");
    expect(handed()).toContain(`- New, as the talk of this part of the world: ${SHUTS}`);
  });

  it("is never told what happens later than its own clock", async () => {
    const b = await other({ place: "The end of the row", storyTime: "2026-04-03T10:00" });
    await say(b, `For all to see: ${SHUTS}`);
    await say(a, "Sam asks whether Hollin's corner shop is open.");
    await nextScene(a, "Hollin's corner shop", "2026-03-20T08:00");
    await say(a, "Sam buys milk.");
    expect(everHanded()).not.toContain(SHUTS);
    expect(changesView(t.world, a).moved).toEqual([]);
  });

  it("never hears of something far away that touches nobody it knows, until it goes there", async () => {
    setArea("The end of the row", "Marle");
    setArea("Number 9, Tallow Row", "Tallow Row");
    setArea("Hollin's corner shop", "Tallow Row");
    await nextScene(a, "Number 9, Tallow Row", "2026-03-04T08:00");
    const b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" });
    const WALL = "The low wall at the turning circle has been knocked flat.";
    await say(b, `For all to see: ${WALL}`);
    await say(a, "Sam reads the paper.");
    await nextScene(a, "Number 9, Tallow Row", "2026-06-01T08:00");
    await say(a, "Sam reads the paper again.");
    expect(everHanded()).not.toContain(WALL);
    // Going there is another matter: it was true all along, and now it is in plain sight.
    await nextScene(a, "The end of the row", "2026-06-02T08:00");
    const reply = await say(a, "Sam walks up to the turning circle.");
    expect(handed()).toContain(`- New, in plain sight here: ${WALL}`);
    expect(reply).toContain(`Word reaches you: ${WALL}`);
  });

  it("is sent word of someone it knows, however far away, and it takes days", async () => {
    setArea("The end of the row", "Marle");
    setArea("Number 9, Tallow Row", "Tallow Row");
    await nextScene(a, "Number 9, Tallow Row", "2026-03-04T08:00");
    const b = await other({ place: "The end of the row", storyTime: "2026-03-04T09:00" });
    const LEFT = "Nine Coins has taken a room above the chandler's in Marle.";
    await say(b, `For all to see: ${LEFT}`);
    await say(a, "Sam reads the paper.");
    expect(everHanded()).not.toContain(LEFT);
    await nextScene(a, "Number 9, Tallow Row", "2026-03-07T10:00");
    await say(a, "Sam reads the post.");
    expect(handed()).toContain(`- New, as word sent to Sam Calloway, the way it would come in life: ${LEFT}`);
  });

  it("hears news for the whole world about a week later, wherever it is", async () => {
    setArea("The end of the row", "Marle");
    setArea("Number 9, Tallow Row", "Tallow Row");
    await nextScene(a, "Number 9, Tallow Row", "2026-03-04T08:00");
    const b = await other({ place: "The end of the row", storyTime: "2026-03-04T09:00" });
    const FLOOD = "The river at Marle has broken its banks and the lower town is under water.";
    await say(b, `News for the whole world: ${FLOOD}`);
    await nextScene(a, "Number 9, Tallow Row", "2026-03-09T10:00");
    await say(a, "Sam reads the paper.");
    expect(everHanded()).not.toContain(FLOOD);
    await nextScene(a, "Number 9, Tallow Row", "2026-03-11T10:00");
    await say(a, "Sam reads the paper.");
    expect(handed()).toContain(`- New, as news from far away: ${FLOOD}`);
  });

  it("can only learn what one person saw from that person", async () => {
    const b = await other({ place: "Hollin's corner shop", storyTime: "2026-03-03T10:00" });
    const TOOK = "Callum Reyes took the cash box from under the till.";
    await say(b, `Seen only by those here: ${TOOK}`);
    await say(a, "Sam asks about the cash box at the till.");
    await nextScene(a, "Hollin's corner shop", "2026-03-04T08:00");
    await say(a, "Sam asks about the cash box at the till.");
    expect(everHanded()).not.toContain(TOOK);
    // With the one who did it in the room, memory hands it over, and says who here knows.
    await nextScene(a, "The end of the row", "2026-03-04T18:00", ["Callum Reyes"]);
    await say(a, "Sam asks Callum about the cash box at the till.");
    expect(handed()).not.toContain("<news>");
    expect(handed()).toMatch(new RegExp(`<memory>[\\s\\S]*${TOOK.replace(/[.]/g, "\\.")} \\(.*Here, only Callum Reyes knows this\\.\\)`));
  });

  it("keeps what someone only says out of the list of what happened: it is talk, and those who heard it may pass it on", async () => {
    const b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" }, ["Dawn Reyes"]);
    await say(b, "Callum Reyes says that Walter Brask was found dead in his yard.");
    expect(listHappenings(t.world, t.world.rules.all)).toEqual([]);
    await say(a, "Sam asks after Walter Brask.");
    expect(everHanded()).not.toContain("<news>");
    expect(everHanded()).not.toContain("found dead");
    // The app keeps it as a rumour of its own, which no screen shows.
    expect(listRumours(t.world.rules.open)).toEqual([]);
    expect(listRumours(t.world.rules.all)).toMatchObject([{ text: "Walter Brask was found dead in his yard.", sourceId: id("Callum Reyes"), sealed: true }]);
    // Someone who heard it can bring it up in the other story, as something heard.
    await nextScene(a, "The end of the row", "2026-03-04T08:00", ["Dawn Reyes"]);
    await say(a, "Sam says good morning.");
    expect(handed()).toContain("- Dawn Reyes has heard this and takes it for true: Walter Brask was found dead in his yard. Dawn Reyes had it from Callum Reyes.");
    expect(handed()).not.toContain("<news>");
    expect(shown(a)).not.toContain("found dead");
    // And it goes when the reply that showed it said is undone.
    t.play.undo(t.world, b);
    expect(listRumours(t.world.rules.all)).toEqual([]);
  });

  it("makes talk of what a played character tells someone, though nobody may write them down as a source by hand", async () => {
    await say(a, "Sam Calloway tells Nine Coins that Walter Brask stole a horse from the fair.");
    expect(listRumours(t.world.rules.all)).toMatchObject([{ text: "Walter Brask stole a horse from the fair.", sourceId: id("Sam Calloway"), sealed: true }]);
    expect(listRumours(t.world.rules.all)[0]!.versions[0]!.holders.map((h) => h.personId).sort()).toEqual([id("Sam Calloway"), id("Nine Coins")].sort());
    expect(() =>
      addRumour(t.world, { about: "what is said about Walter Brask", text: "Walter Brask keeps two wives.", truth: "", sourceId: id("Sam Calloway"), sourceKnows: false, holderIds: [id("Nine Coins")] }, { byHand: true }),
    ).toThrow(/character you play/);
  });

  it("makes the same talk of a note that says only who said it, with who was told kept beside the note", async () => {
    await say(a, "Sam Calloway says that Walter Brask stole a horse from the fair.");
    expect(listRumours(t.world.rules.all)).toMatchObject([{ text: "Walter Brask stole a horse from the fair.", sourceId: id("Sam Calloway"), sealed: true }]);
    expect(listRumours(t.world.rules.all)[0]!.versions[0]!.holders.map((h) => h.personId).sort()).toEqual([id("Sam Calloway"), id("Nine Coins")].sort());
  });

  describe("how much talk the app keeps going", () => {
    const IDLE = [
      "snores through every sermon",
      "never gives back a borrowed ladder",
      "sings out of tune at the back",
      "paints his gate a new colour each spring",
      "talks to his hens by name",
      "wears odd socks to the chapel",
      "counts his steps to the shop",
      "keeps a jar of buttons on the sill",
      "sleeps with his boots on",
    ].map((x) => `Walter Brask ${x}.`);
    const HORSE = "Walter Brask stole a horse from the fair.";
    const tell = (claim: string): Promise<string> => say(a, `Sam Calloway tells Nine Coins that ${claim}`);
    const going = (): string[] => listRumours(t.world.rules.all).map((r) => r.text);

    it("knows a grave claim by its words", () => {
      expect(graveByWords("Piet Oduya drowned a man off the east jetty")).toBe(true);
      expect(graveByWords("Hanne Lund has been stealing from the mill for years")).toBe(true);
      expect(graveByWords("Hanne Lund was at the mill all night")).toBe(false);
      expect(graveByWords("Piet Oduya is always late with the boat")).toBe(false);
    });

    it("does not let new plain talk chase out plain talk that has not had its time", async () => {
      for (const claim of IDLE.slice(0, MAX_APP_RUMOURS)) await tell(claim);
      expect(going()).toEqual(IDLE.slice(0, MAX_APP_RUMOURS));
      await tell(IDLE[MAX_APP_RUMOURS]!);
      expect(going()).toEqual(IDLE.slice(0, MAX_APP_RUMOURS));
    });

    it("lets the oldest plain talk die down for the new once it has had its time", async () => {
      for (const claim of IDLE.slice(0, MAX_APP_RUMOURS)) await tell(claim);
      // Replies in which nobody claims anything: each is one reading, and the talk has that long to travel.
      for (let i = 0; i < TALK_LIFE; i++) await say(a, "Sam says good morning.");
      await tell(IDLE[MAX_APP_RUMOURS]!);
      expect(going()).toEqual(IDLE.slice(1, MAX_APP_RUMOURS + 1));
      // It died down with the reply that crowded it out: undo that reply and it is going round again.
      t.play.undo(t.world, a);
      expect(going()).toEqual(IDLE.slice(0, MAX_APP_RUMOURS));
    });

    it("starts no more than two pieces of talk from one reply, and counts them at once", async () => {
      for (const claim of IDLE.slice(0, MAX_APP_RUMOURS - 2)) await tell(claim);
      // Three in one reply, with room for two: two start, the third is left as a note, and no more than eight go round.
      await say(a, IDLE.slice(MAX_APP_RUMOURS - 2, MAX_APP_RUMOURS + 1).map((claim) => `Sam Calloway tells Nine Coins that ${claim}`).join(" "));
      expect(MAX_TALK_PER_READING).toBe(2);
      expect(going()).toEqual(IDLE.slice(0, MAX_APP_RUMOURS));
      t.play.undo(t.world, a);
      expect(going()).toEqual(IDLE.slice(0, MAX_APP_RUMOURS - 2));
    });

    it("starts the grave claim first when one reply holds more claims than it may start", async () => {
      await say(a, [IDLE[0]!, IDLE[1]!, HORSE].map((claim) => `Sam Calloway tells Nine Coins that ${claim}`).join(" "));
      expect(going()).toHaveLength(MAX_TALK_PER_READING);
      expect(going()).toContain(HORSE);
      expect(going()).toContain(IDLE[0]!);
    });

    it("ranks what may go to rest: heard plain talk first, then plain talk that has had its time, and grave talk only for a grave claim", () => {
      const heard = [{ storyId: 1, versionId: 1, fromId: null, quote: "", at: "" }];
      const now = 100;
      const plain = { grave: false, runId: now };
      const grave = { grave: true, runId: now };
      // Plain talk a player has heard has done its work.
      expect(restRank({ grave: false, heard, runId: now - 1 }, plain)).toBe(0);
      // Plain talk nobody has heard: only once it has had its time, unless the newcomer is grave.
      expect(restRank({ grave: false, heard: [], runId: now - TALK_LIFE + 1 }, plain)).toBeNull();
      expect(restRank({ grave: false, heard: [], runId: now - TALK_LIFE }, plain)).toBe(1);
      expect(restRank({ grave: false, heard: [], runId: now - 1 }, grave)).toBe(1);
      // Grave talk never makes room for plain talk, heard or not.
      expect(restRank({ grave: true, heard, runId: 1 }, plain)).toBeNull();
      expect(restRank({ grave: true, heard: [], runId: 1 }, plain)).toBeNull();
      // For a grave claim it does, heard talk before unheard.
      expect(restRank({ grave: true, heard, runId: 1 }, grave)).toBe(2);
      expect(restRank({ grave: true, heard: [], runId: 1 }, grave)).toBe(3);
      // Nothing is sent to rest by the reading that started it.
      expect(restRank({ grave: false, heard, runId: now }, grave)).toBeNull();
    });

    it("always finds room for a grave claim, and it is the last to go", async () => {
      for (const claim of IDLE.slice(0, MAX_APP_RUMOURS)) await tell(claim);
      await tell(HORSE);
      expect(going()).toEqual([...IDLE.slice(1, MAX_APP_RUMOURS), HORSE]);
      expect(listRumours(t.world.rules.all).find((r) => r.text === HORSE)).toMatchObject({ grave: true, sealed: true });
      // Idle talk comes and goes around it.
      for (const claim of IDLE.slice(0, MAX_APP_RUMOURS)) await tell(claim.replace("Walter Brask", "Walter Brask of the row"));
      expect(going()).toContain(HORSE);
      expect(going()).toHaveLength(MAX_APP_RUMOURS);
    });
  });

  it("does not make talk out of what someone says about themselves", async () => {
    const b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" }, ["Dawn Reyes"]);
    await say(b, "Callum Reyes says that he was at home all night.");
    expect(listRumours(t.world.rules.all)).toEqual([]);
  });

  it("forgets it when the reply that showed it is undone", async () => {
    const b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" });
    await say(b, `For all to see: ${SHUTS}`);
    t.play.undo(t.world, b);
    expect(listHappenings(t.world, t.world.rules.open)).toEqual([]);
    await say(a, "Sam puts the kettle on.");
    expect(everHanded()).not.toContain(SHUTS);
  });

  it("hears nothing from another story once the stories are cut apart", async () => {
    const b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" });
    await say(b, `For all to see: ${SHUTS}`);
    await say(b, "Seen only by those here: Callum Reyes hid a spare key under the low wall.");
    t.world.setMeta("stories_linked", "no");
    await nextScene(a, "The end of the row", "2026-03-04T18:00", ["Callum Reyes"]);
    await say(a, "Sam asks Callum about the spare key and Hollin's corner shop.");
    expect(everHanded()).not.toContain(SHUTS);
    expect(everHanded()).not.toContain("spare key under the low wall");
  });

  it("hears no talk from another story, and sees nothing it did to someone, once they are cut apart", async () => {
    const b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" }, ["Dawn Reyes"]);
    await say(b, "Callum Reyes says that Walter Brask was found dead in his yard.");
    await say(b, "Dawn Reyes is now hurt: a cut across the palm.");
    await nextScene(a, "The end of the row", "2026-03-04T08:00", ["Dawn Reyes"]);
    await say(a, "Sam says good morning.");
    expect(handed()).toContain("found dead");
    expect(handed()).toContain("a cut across the palm");
    t.world.setMeta("stories_linked", "no");
    await say(a, "Sam asks Dawn how she is.");
    expect(handed()).not.toContain("found dead");
    expect(handed()).not.toContain("a cut across the palm");
  });

  describe("a big change", () => {
    const BURNED = "Hollin's corner shop burned down in the night.";
    let b: number;
    beforeEach(async () => {
      b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" });
      await say(b, `For all to see, and it is a big change: ${BURNED}`);
    });

    it("does not arrive by itself: it asks when a scene ends", async () => {
      await say(a, "Sam walks past Hollin's corner shop.");
      expect(everHanded()).not.toContain(BURNED);
      expect(t.play.getState(t.world, a).changes).toBe(0);
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      expect(t.play.getState(t.world, a).changes).toBe(1);
      const [ask] = t.play.changes(t.world, a).waiting;
      expect(ask).toMatchObject({ what: BURNED, where: "Hollin's corner shop", canChange: false, answer: "" });
      expect(ask!.cause).toContain('"The other story"');
      expect(ask!.hears).toContain("talk of the place");
      expect(ask!.touches).toEqual(expect.arrayContaining(["A quiet night", "The other story"]));
      // Unanswered, it stays out, and it is not asked twice.
      await say(a, "Sam walks past Hollin's corner shop.");
      await nextScene(a, "The kitchen at home", "2026-03-05T08:00");
      expect(everHanded()).not.toContain(BURNED);
      expect(waitingChanges(t.world, a)).toBe(1);
    });

    it("is true for every story once it is let through", async () => {
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      const [ask] = t.play.changes(t.world, a).waiting;
      t.play.answerChange(t.world, a, ask!.id, "let", "");
      expect(t.play.getState(t.world, a).changes).toBe(0);
      expect(t.play.changes(t.world, a).answered).toMatchObject([{ answer: "let" }]);
      const reply = await say(a, "Sam goes out for milk.");
      expect(reply).toContain(`Word reaches you: ${BURNED}`);
    });

    it("cannot be rewritten once another story has played it out", async () => {
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      const [ask] = t.play.changes(t.world, a).waiting;
      expect(() => t.play.answerChange(t.world, a, ask!.id, "change", "It was only the awning.")).toThrow(/already shown this happen/);
    });

    it("stays out for good after Never, even through someone who was there", async () => {
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      const [ask] = t.play.changes(t.world, a).waiting;
      t.play.answerChange(t.world, a, ask!.id, "never", "");
      await nextScene(a, "Hollin's corner shop", "2026-03-06T08:00", ["Callum Reyes"]);
      await say(a, "Sam asks Callum what happened to Hollin's corner shop.");
      expect(everHanded()).not.toContain(BURNED);
      expect(waitingChanges(t.world, a)).toBe(0);
    });

    it("comes back after Not now, two scenes on", async () => {
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      t.play.answerChange(t.world, a, t.play.changes(t.world, a).waiting[0]!.id, "not_now", "");
      await nextScene(a, "The kitchen at home", "2026-03-05T08:00");
      expect(waitingChanges(t.world, a)).toBe(0);
      await say(a, "Sam walks past Hollin's corner shop.");
      expect(everHanded()).not.toContain(BURNED);
      await nextScene(a, "The kitchen at home", "2026-03-06T08:00");
      expect(waitingChanges(t.world, a)).toBe(1);
    });

    it("is kept out of memory too while it waits", async () => {
      await nextScene(a, "The end of the row", "2026-03-04T08:00", ["Callum Reyes"]);
      await say(a, "Sam asks Callum about Hollin's corner shop.");
      expect(everHanded()).not.toContain(BURNED);
      t.play.answerChange(t.world, a, t.play.changes(t.world, a).waiting[0]!.id, "let", "");
      await say(a, "Sam asks Callum about Hollin's corner shop again.");
      expect(handed()).toContain(BURNED);
    });

    describe("and what its story wrote down after it", () => {
      const SMOKE = "A pall of smoke hangs over the turning circle.";
      const CHILD = "Callum Reyes carried a child out through the back yard.";

      it("waits with it, and comes through with it: one question, not a trickle of small news", async () => {
        await say(b, `For all to see: ${SMOKE}`);
        // By itself the smoke is a small thing close by, and would be the talk of the place.
        expect(listHappenings(t.world, t.world.rules.open).map((h) => [h.what, h.state])).toEqual(expect.arrayContaining([[SMOKE, "true"], [BURNED, "waiting"]]));
        await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
        await say(a, "Sam looks out towards the turning circle.");
        expect(everHanded()).not.toContain(SMOKE);
        expect(changesView(t.world, a).moved).toEqual([]);
        expect(waitingChanges(t.world, a)).toBe(1);
        t.play.answerChange(t.world, a, t.play.changes(t.world, a).waiting[0]!.id, "let", "");
        await say(a, "Sam looks out towards the turning circle again.");
        expect(handed()).toContain(`- New, as the talk of this part of the world: ${BURNED}`);
        expect(handed()).toContain(`- New, as the talk of this part of the world: ${SMOKE}`);
      });

      it("stays out with it after Never", async () => {
        await say(b, `For all to see: ${SMOKE}`);
        await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
        t.play.answerChange(t.world, a, t.play.changes(t.world, a).waiting[0]!.id, "never", "");
        await nextScene(a, "The end of the row", "2026-03-06T08:00");
        await say(a, "Sam walks up to the turning circle.");
        expect(everHanded()).not.toContain(SMOKE);
      });

      it("waits in memory too, with whoever was there in the room", async () => {
        await say(b, `Seen only by those here: ${CHILD}`);
        await nextScene(a, "The end of the row", "2026-03-04T08:00", ["Callum Reyes"]);
        await say(a, "Sam asks Callum about the child and the back yard.");
        expect(everHanded()).not.toContain(CHILD);
        t.play.answerChange(t.world, a, t.play.changes(t.world, a).waiting[0]!.id, "let", "");
        await say(a, "Sam asks Callum about the child and the back yard again.");
        expect(handed()).toContain(CHILD);
      });

      it("keeps back what was done to someone in the same scene", async () => {
        t.play.setCast(t.world, b, { personId: id("Dawn Reyes"), present: true, state: "" });
        await say(b, "Dawn Reyes is now hurt: both hands burned.");
        await nextScene(a, "The end of the row", "2026-03-04T08:00", ["Dawn Reyes"]);
        await say(a, "Sam says good morning to Dawn.");
        expect(everHanded()).not.toContain("both hands burned");
        t.play.answerChange(t.world, a, t.play.changes(t.world, a).waiting[0]!.id, "let", "");
        await say(a, "Sam asks Dawn how she is.");
        expect(handed()).toContain("both hands burned");
      });

      it("waits from a later scene only when it is about the same place or people, or tells it", async () => {
        const FENCED = "The ruin of Hollin's corner shop has been fenced off.";
        const WALL = "The low wall at the turning circle has been knocked flat.";
        t.play.endScene(t.world, b, { scene: { place: "The end of the row", storyTime: "2026-03-03T15:00", weather: "" }, castIds: [] });
        await t.play.settled(t.world, b);
        await say(b, `For all to see: ${FENCED}`);
        await say(b, `For all to see: ${WALL}`);
        await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
        await say(a, "Sam puts the kettle on.");
        expect(handed()).toContain(`- New, as the talk of this part of the world: ${WALL}`);
        expect(everHanded()).not.toContain(FENCED);
      });

      it("asks when only the small thing would arrive: the smoke is seen from further off than the fire", async () => {
        setArea("Hollin's corner shop", "Marle");
        setArea("The end of the row", "Marle");
        setArea("Number 9, Tallow Row", "Tallow Row");
        await say(b, "For all to see: Nine Coins lost a month of stock that was kept at the back.");
        await nextScene(a, "Number 9, Tallow Row", "2026-03-08T08:00");
        await say(a, "Sam reads the post.");
        expect(everHanded()).not.toContain("a month of stock");
        // The fire itself is far away and about nobody Sam knows. What happened to Nine Coins would be sent word of.
        await nextScene(a, "Number 9, Tallow Row", "2026-03-09T08:00");
        const [ask] = t.play.changes(t.world, a).waiting;
        expect(ask).toMatchObject({ what: BURNED });
        expect(ask!.hears).toContain("Word would be sent");
        t.play.answerChange(t.world, a, ask!.id, "let", "");
        await say(a, "Sam reads the post again.");
        expect(handed()).toContain("- New, as word sent to Sam Calloway, the way it would come in life: Nine Coins lost a month of stock that was kept at the back.");
        expect(handed()).not.toContain(BURNED);
      });
    });
  });

  describe("a story nobody may read yet", () => {
    let b: number;
    beforeEach(async () => {
      b = await other({ place: "The end of the row", storyTime: "2026-03-03T10:00" });
      t.world.setStorySealed(b, true);
    });

    it("is listed nowhere", () => {
      expect(t.world.listStories().map((s) => s.id)).toEqual([a]);
      expect(t.world.listStories({ sealed: "all" }).map((s) => s.id).sort()).toEqual([a, b].sort());
      expect(t.worlds.summaries().find((w) => w.id === t.world.id)!.storyCount).toBe(1);
    });

    it("still reaches the story you play, and no screen shows where from", async () => {
      await say(b, `For all to see: ${SHUTS}`);
      await say(b, "Seen only by those here: Callum Reyes hid a spare key under the low wall.");
      expect(t.play.moves(t.world).happenings).toEqual([]);
      const reply = await say(a, "Sam puts the kettle on.");
      expect(handed()).toContain(`- New, as the talk of this part of the world: ${SHUTS}`);
      expect(reply).toContain(`Word reaches you: ${SHUTS}`);
      expect(shown(a)).not.toContain(SHUTS);
      expect(t.play.changes(t.world, a).moved).toEqual([]);

      await nextScene(a, "The end of the row", "2026-03-04T18:00", ["Callum Reyes"]);
      await say(a, "Sam asks Callum about the spare key.");
      expect(handed()).toContain("spare key under the low wall. (Since Tuesday 3 March 2026, 10:00 am. From another story in this world. Here, only Callum Reyes knows this.)");
      expect(shown(a)).not.toContain("spare key under the low wall");
      expect(handed()).not.toContain("The other story");
    });

    it("has its big changes asked about without being named", async () => {
      await say(b, "For all to see, and it is a big change: Hollin's corner shop burned down in the night.");
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      const [ask] = t.play.changes(t.world, a).waiting;
      expect(ask!.cause).toBe("It happened in another story of this world.");
      expect(ask!.touches).toEqual(["A quiet night", "Another story in this world"]);
    });

    it("is simply told what the story you play has shown, big or not, because there is nobody in it to ask", async () => {
      await say(a, "For all to see, and it is a big change: Number 11, Tallow Row burned down in the night.");
      t.play.endScene(t.world, b, { scene: { place: "The end of the row", storyTime: "2026-03-04T10:00", weather: "" }, castIds: [] });
      await t.play.settled(t.world, b);
      const reply = await say(b, "Callum looks down the row.");
      expect(reply).toContain("Word reaches you: Number 11, Tallow Row burned down in the night.");
    });
  });
});

describe("plots", () => {
  let t: TestApp;
  let a: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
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
  const nextScene = async (storyTime: string, place = "The kitchen at home"): Promise<void> => {
    t.play.endScene(t.world, a, { scene: { place, storyTime, weather: "" }, castIds: [id("Nine Coins")] });
    await t.play.settled(t.world, a);
  };
  const plot = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    title: "The shop changes hands",
    who: "Dawn Reyes",
    wants: "to buy Hollin's corner shop before anyone else hears it is for sale",
    where: "Hollin's corner shop",
    starts: "2026-03-03T08:00",
    steps: [
      { what: "A FOR SALE board has gone up over the door of Hollin's corner shop.", afterDays: 1, size: "small", seen: "open" },
      { what: "Hollin's corner shop has shut for good and its windows are boarded.", afterDays: 2, size: "big", seen: "open" },
      { what: "Dawn Reyes has opened the shop again under her own name.", afterDays: 3, size: "small", seen: "open" },
    ],
    ...over,
  });

  it("refuses a step that does not say what, who and where", () => {
    expect(() => addPlot(t.world, plot({ who: "" }))).toThrow(/who is behind it/);
    expect(() => addPlot(t.world, plot({ starts: "soon" }))).toThrow(/as a date/);
    expect(() => addPlot(t.world, plot({ steps: [] }))).toThrow(/at least one step/);
    expect(() => addPlot(t.world, plot({ steps: [{ what: "", afterDays: 1 }] }))).toThrow(/Step 1 does not say what changes/);
    expect(() => addPlot(t.world, plot({ where: "", steps: [{ what: "Trouble.", afterDays: 1 }] }))).toThrow(/Step 1 does not say where/);
    expect(() => addPlot(t.world, plot({ steps: [{ what: "Something.", afterDays: -2 }] }))).toThrow(/number of days/);
  });

  it("moves by the story's clock whether or not anyone is in the room", async () => {
    t.play.addPlot(t.world, plot());
    expect(listPlots(t.world)).toMatchObject([{ done: 0, state: "moving", dates: ["2026-03-04T08:00", "2026-03-06T08:00", "2026-03-09T08:00"] }]);
    await say(a, "Sam puts the kettle on.");
    expect(t.play.moves(t.world).happenings).toEqual([]);

    // Close by, a step that has come due happens as story time passes, and is news at once where it is.
    await nextScene("2026-03-04T12:00", "Hollin's corner shop");
    expect(t.play.moves(t.world).happenings).toMatchObject([{ what: "A FOR SALE board has gone up over the door of Hollin's corner shop.", when: "2026-03-04T08:00", from: "plot", state: "true", who: "Dawn Reyes" }]);
    const reply = await say(a, "Sam looks up at the shop front.");
    expect(reply).toContain("Word reaches you: A FOR SALE board has gone up over the door of Hollin's corner shop.");
  });

  it("waits at a big step until it is answered, and Change it rewrites what happens", async () => {
    t.play.addPlot(t.world, plot());
    await nextScene("2026-03-10T08:00");
    // The first step happened, the second is big and asks, the third waits behind it.
    expect(listPlots(t.world)).toMatchObject([{ done: 2, state: "waiting" }]);
    const [ask] = t.play.changes(t.world, a).waiting;
    expect(ask).toMatchObject({ what: "Hollin's corner shop has shut for good and its windows are boarded.", when: "2026-03-06T08:00", canChange: true });
    expect(ask!.cause).toContain('"The shop changes hands"');
    expect(ask!.cause).toContain("Dawn Reyes");
    t.play.answerChange(t.world, a, ask!.id, "change", "Hollin's corner shop has shut for a week while the roof is mended");
    // Let through, the plot is never behind: the step that came due meanwhile happens too.
    expect(listPlots(t.world)).toMatchObject([{ done: 3, state: "done" }]);
    expect(t.play.moves(t.world).happenings.map((h) => h.what)).toEqual([
      "Dawn Reyes has opened the shop again under her own name.",
      "Hollin's corner shop has shut for a week while the roof is mended.",
      "A FOR SALE board has gone up over the door of Hollin's corner shop.",
    ]);
  });

  it("stops where a step was refused for good", async () => {
    t.play.addPlot(t.world, plot());
    await nextScene("2026-03-10T08:00");
    t.play.answerChange(t.world, a, t.play.changes(t.world, a).waiting[0]!.id, "never", "");
    await nextScene("2026-04-10T08:00");
    expect(listPlots(t.world)).toMatchObject([{ done: 2, state: "stopped" }]);
    expect(t.play.moves(t.world).happenings.filter((h) => h.state === "true")).toHaveLength(1);
    await say(a, "Sam walks to Hollin's corner shop.");
    expect(standinHeard.map((h) => h.last).join("\n")).not.toContain("shut for good");
  });

  it("does not ask about a big step nobody anyone plays would ever hear of: it happens", async () => {
    for (const p of t.world.listPlaces()) t.world.updatePlace(p.id, { ...p, area: "Tallow Row" });
    t.world.createPlace({ name: "The quay at Marle", description: "", area: "Marle" });
    await nextScene("2026-03-03T20:00", "Number 9, Tallow Row");
    addPlot(t.world, plot({ who: "The harbour board", where: "The quay at Marle", steps: [{ what: "The quay at Marle has been closed for good.", afterDays: 1, size: "big", seen: "open" }] }));
    await nextScene("2026-03-10T08:00", "Number 9, Tallow Row");
    expect(waitingChanges(t.world, a)).toBe(0);
    expect(t.play.moves(t.world).happenings).toMatchObject([{ state: "true", size: "big" }]);
    expect(listPlots(t.world)[0]).toMatchObject({ state: "done" });
  });

  it("keeps a sealed plot off every screen until its step is news", async () => {
    addPlot(t.world, plot({ steps: [{ what: "A FOR SALE board has gone up over the door of Hollin's corner shop.", afterDays: 1, size: "small", seen: "open" }] }), { sealed: true });
    expect(listPlots(t.world)).toEqual([]);
    expect(advancePlots(t.world, "2026-03-05T08:00")).toBe(1);
    expect(t.play.moves(t.world).happenings).toEqual([]);
    await nextScene("2026-03-05T09:00");
    const reply = await say(a, "Sam goes out for milk.");
    expect(reply).toContain("Word reaches you: A FOR SALE board has gone up");
  });
});

describe("the second story", () => {
  let t: TestApp;
  let a: number;
  let api: Hono;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    a = await startStory(t);
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  const call = async <T,>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> => {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  };
  const say = async (text: string): Promise<string> => {
    t.play.send(t.world, a, { text, note: "" });
    await t.play.settled(t.world, a);
    return t.play.getState(t.world, a).messages.filter((m) => m.role === "narrator").at(-1)!.text;
  };
  /** End a scene of your own story, and wait for the second story to play the scene that matches it. */
  const nextScene = async (storyTime: string, place = "The kitchen at home"): Promise<void> => {
    t.play.endScene(t.world, a, { scene: { place, storyTime, weather: "" }, castIds: [id("Nine Coins")] });
    await t.play.settled(t.world, a);
    await t.play.second.settled(t.world);
  };
  const WALL = "The low wall at the turning circle has been knocked flat.";
  const BURNED = "Hollin's corner shop burned down in the night.";
  const begin = (): number =>
    t.play.second.begin(t.world, {
      title: "What Callum did",
      playerId: id("Callum Reyes"),
      kind: "wrecker",
      goal: "To be feared on the row.",
      opening: "Callum is out and about.",
      followsStoryId: a,
      scenes: [
        { place: "The end of the row", castIds: [], turns: 2, moments: [{ turn: 2, does: `For all to see: ${WALL}` }] },
        { place: "Hollin's corner shop", castIds: [id("Dawn Reyes")], turns: 1, moments: [{ turn: 1, does: `For all to see, and it is a big change: ${BURNED}` }] },
      ],
    });

  it("is played by the app, a scene for each of yours, on the same story dates", async () => {
    const b = begin();
    await t.play.second.settled(t.world);
    expect(t.play.moves(t.world).second).toEqual({ followsStoryId: a, replies: 0, playing: false, problem: "", opened: false });
    expect(t.world.getStory(b)!.sealed).toBe(1);

    await nextScene("2026-03-04T08:00");
    expect(t.play.moves(t.world).second).toMatchObject({ replies: 2, problem: "" });
    const played = t.play.getState(t.world, b);
    expect(played.scene).toMatchObject({ place: "The end of the row", storyTime: "2026-03-03T19:40" });
    expect(played.messages.filter((m) => m.role === "player").map((m) => m.text)).toEqual(["I look about and keep to myself.", `For all to see: ${WALL}`]);
    // The pretend player is told who it is and what it wants, and never what is being tested.
    const brief = standinHeard.filter((h) => h.job === "The pretend player's rules").at(-1)!.all;
    expect(brief).toContain("Name: Callum Reyes");
    expect(brief).toContain("What you want: To be feared on the row.");
    expect(brief).toContain("You push until something gives.");
    expect(brief).not.toMatch(/test|sealed|answer sheet/i);
    // What it did is news in your story the next morning.
    const reply = await say("Sam comes down for breakfast.");
    expect(reply).toContain(`Word reaches you: ${WALL}`);

    await nextScene("2026-03-05T08:00");
    expect(t.play.getState(t.world, b).scene).toMatchObject({ place: "Hollin's corner shop", storyTime: "2026-03-04T08:00", seq: 2 });
    expect(t.play.moves(t.world).second).toMatchObject({ replies: 3 });
    // Its big change asks you when your next scene ends, and names nothing.
    expect(t.play.getState(t.world, a).changes).toBe(0);
    await nextScene("2026-03-06T08:00");
    expect(t.play.changes(t.world, a).waiting).toMatchObject([{ what: BURNED, cause: "It happened in another story of this world.", canChange: false }]);
    // With nothing more planned, it goes round its places again and keeps to itself.
    expect(t.play.getState(t.world, b).scene).toMatchObject({ place: "The end of the row", seq: 3 });
  });

  it("is on no screen until it is opened", async () => {
    const b = begin();
    await nextScene("2026-03-04T08:00");
    expect((await call("GET", `/api/worlds/${t.world.id}/stories/${b}`)).status).toBe(404);
    expect((await call("POST", `/api/worlds/${t.world.id}/stories/${b}/send`, { text: "Hello.", note: "" })).status).toBe(404);
    expect((await call("GET", `/api/worlds/${t.world.id}/stories/${b}/changes`)).status).toBe(404);
    const world = await call<{ stories: { id: number }[] }>("GET", `/api/worlds/${t.world.id}`);
    expect(world.json.stories.map((s) => s.id)).toEqual([a]);
    const memory = await call<{ facts: { text: string; id: number }[]; sceneNotes: { storyId: number }[]; stories: { id: number }[] }>("GET", `/api/worlds/${t.world.id}/memory`);
    expect(JSON.stringify(memory.json)).not.toContain("low wall");
    expect(memory.json.sceneNotes.every((n) => n.storyId === a)).toBe(true);
    const hidden = t.world.memory.listFacts().find((f) => f.text === WALL)!;
    expect((await call("DELETE", `/api/worlds/${t.world.id}/memory/${hidden.id}`)).status).toBe(404);
    const moves = await call<{ happenings: unknown[]; second: { replies: number } }>("GET", `/api/worlds/${t.world.id}/moves`);
    expect(moves.json.happenings).toEqual([]);
    expect(moves.json.second.replies).toBe(2);
    // The file itself holds none of it in plain words either.
    expect(JSON.stringify(t.world.db.all("SELECT body FROM entries WHERE kind IN ('happening', 'second_story')"))).not.toContain("low wall");
  });

  it("is refused by every address a story has, whichever part of the app added it", async () => {
    const b = begin();
    await nextScene("2026-03-04T08:00");
    const sealedBefore = JSON.stringify(t.world.db.all("SELECT id, text FROM messages WHERE story_id = :story ORDER BY id", { story: b }));
    // Every address of a story, as the app itself lists them, so one added later is tried too.
    const addresses = new Map<string, { method: string; path: string }>();
    for (const r of api.routes) {
      if (r.method === "ALL" || !r.path.includes("/stories/:story")) continue;
      addresses.set(`${r.method} ${r.path}`, { method: r.method, path: r.path });
    }
    expect(addresses.size).toBeGreaterThan(40);
    const fill = (path: string, story: number): string =>
      path.replace(":world", t.world.id).replace(":story", String(story)).replace(/:[a-zA-Z]+/g, "1");
    for (const { method, path } of addresses.values()) {
      const res = await api.request(`http://localhost${fill(path, b)}`, {
        method,
        headers: { host: "localhost:42070", "content-type": "application/json" },
        body: method === "GET" ? undefined : "{}",
      });
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(await res.json(), `${method} ${path}`).toEqual({ error: "That story doesn't exist in this world." });
    }
    // And nothing was done to it on the way.
    expect(JSON.stringify(t.world.db.all("SELECT id, text FROM messages WHERE story_id = :story ORDER BY id", { story: b }))).toBe(sealedBefore);
    expect(t.world.getStory(b)).toMatchObject({ sealed: 1 });
  });

  it("is no story at all when it is named in what is sent, not in the address", async () => {
    const b = begin();
    await nextScene("2026-03-04T08:00");
    await nextScene("2026-03-05T08:00");
    // Its clock is not the clock of the story you play, so it would show if it came back.
    expect(t.world.currentScene(b)!.storyTime).toBe("2026-03-04T08:00");
    expect(t.world.currentScene(a)!.storyTime).toBe("2026-03-05T08:00");
    const w = `/api/worlds/${t.world.id}`;
    const notesInIt = (): number => t.world.memory.listFacts({ includeRemoved: true }).filter((f) => f.source?.storyId === b).length;
    const before = notesInIt();

    // A note written by hand is kept where you can see it, and nothing is filed in the sealed story.
    const noted = await call<{ facts: { text: string; since: string; source: unknown }[] }>("POST", `${w}/memory`, { text: "Dawn keeps the till key on a string.", about: [], knowerIds: [], storyId: b });
    expect(noted.status).toBe(200);
    expect(noted.json.facts.find((f) => f.text === "Dawn keeps the till key on a string.")).toMatchObject({ since: "", source: null });
    expect(notesInIt()).toBe(before);

    // A condition given by hand carries neither the story nor its clock, and ending it does not either.
    type Listed = { conditions: { id: number; name: string; storyId: number | null; since: string; ended: { until: string } | null }[] };
    const given = await call<Listed>("POST", `${w}/people/${id("Dawn Reyes")}/conditions`, { name: "Tired", rank: "body", must: "yawns", cant: "run", endsWhen: "she sleeps", storyId: b });
    expect(given.status).toBe(200);
    const tired = given.json.conditions.find((c) => c.name === "Tired")!;
    expect(tired).toMatchObject({ storyId: null, since: "" });
    await call("POST", `${w}/conditions/${tired.id}/end`, { reason: "She slept.", storyId: b });
    const ended = await call<Listed>("GET", `${w}/conditions?ended=1`);
    expect(ended.json.conditions.find((c) => c.id === tired.id)!.ended).toMatchObject({ until: "" });

    // Named the same way, the story you play still gives its place and its clock.
    const mine = await call<Listed>("POST", `${w}/people/${id("Dawn Reyes")}/conditions`, { name: "Hurt", rank: "body", must: "limps", cant: "run", endsWhen: "it heals", storyId: a });
    expect(mine.json.conditions.find((c) => c.name === "Hurt")).toMatchObject({ storyId: a, since: "2026-03-05T08:00" });
  });

  it("can be opened, and then it is a story like any other", async () => {
    const b = begin();
    await nextScene("2026-03-04T08:00");
    const opened = await call<{ storyId: number; happenings: { what: string }[]; second: { opened: boolean } }>("POST", `/api/worlds/${t.world.id}/second/open`);
    expect(opened.json).toMatchObject({ storyId: b, second: { opened: true }, happenings: [{ what: WALL }] });
    expect((await call("GET", `/api/worlds/${t.world.id}/stories/${b}`)).status).toBe(200);
    expect(t.world.listStories().map((s) => s.id).sort()).toEqual([a, b].sort());
    // Opened, it no longer plays on.
    await nextScene("2026-03-05T08:00");
    expect(t.play.getState(t.world, b).scenes).toHaveLength(1);
  });

  it("stops and says why when its AI is missing, and your story carries on", async () => {
    begin();
    t.app.setPretend({ ...t.app.getPretend(), enabled: false });
    await nextScene("2026-03-04T08:00");
    expect(t.play.moves(t.world).second).toMatchObject({ replies: 0, problem: "No AI is set up for the pretend player. Choose one in Settings." });
    expect(await say("Sam comes down for breakfast.")).toContain("Stand-in narrator");
    t.app.setPretend({ ...t.app.getPretend(), enabled: true });
    await call("POST", `/api/worlds/${t.world.id}/second/retry`);
    await t.play.second.settled(t.world);
    expect(t.play.moves(t.world).second).toMatchObject({ replies: 2, problem: "" });
  });

  it("can be started from a few choices on the world's page, and refuses a second one", async () => {
    const started = await call<{ second: { followsStoryId: number } }>("POST", `/api/worlds/${t.world.id}/second`, {
      playerId: id("Callum Reyes"),
      kind: "quiet",
      goal: "To get through the week without trouble.",
      followsStoryId: a,
      places: ["The end of the row", "Hollin's corner shop"],
      turns: 1,
    });
    expect(started.json.second).toMatchObject({ followsStoryId: a });
    const again = await call<{ error: string }>("POST", `/api/worlds/${t.world.id}/second`, { playerId: id("Dawn Reyes"), kind: "liar", goal: "x", followsStoryId: a, places: ["The end of the row"] });
    expect(again.status).toBe(400);
    expect(again.json.error).toContain("already running");
    const self = t.play.second;
    expect(() => self.begin(t.worlds.create({ name: "Elsewhere", premise: "", style: "" }), { title: "", playerId: 1, kind: "quiet", goal: "x", opening: "", followsStoryId: 99, scenes: [] })).toThrow(/keeps pace with/);
    // Its opening is still being written. Let it finish before the world is put away.
    await t.play.second.settled(t.world);
  });

  it("knows when the pretend player would be the narrator's own AI", () => {
    expect(t.play.second.sameAsNarrator()).toBe(true);
    t.app.setPretend({ ...t.app.getPretend(), model: "stand-in-slow" });
    expect(t.play.second.sameAsNarrator()).toBe(false);
  });
});
