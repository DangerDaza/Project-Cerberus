// The tracker: how things stand in a scene, read from each reply, and where
// everyone in the world was last seen.
//
// The scripted stand-in reads for it, so every change below is one the
// player's own sentence says outright. What is tested is everything around
// the reading: what is believed, how it is laid over a scene, and what undo,
// another version and a change by hand do to it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aiOptions, useAiOptions } from "../../src/server/ai/inforce.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { usePromptEdits } from "../../src/server/edited.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import type { AiSwitches, PromptEdit } from "../../src/shared/types.ts";
import { moveClock } from "../../src/server/db/trackdb.ts";
import { TRACK, TRACK_HERE, TRACK_READ } from "../../src/server/db/trackdb.ts";
import type { PassagePiece } from "../../src/server/memory/notetaker.ts";
import { lastSeen, ownFields, sceneNow, setLine, setOwnFields, standingLines, worldNow } from "../../src/server/rules/tracker.ts";
import { TRACKER_RULES, TRACKER_RULES_LABEL, buildTrackerPrompt, cutLine, hourNotWeather, readTracker, type TrackerInput } from "../../src/server/rules/tracker-reader.ts";
import { ownKey } from "../../src/shared/tracker.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("moving the clock", () => {
  it("counts minutes on from where it stands", () => {
    expect(moveClock("2026-03-03T19:40", { minutes: 25 })).toBe("2026-03-03T20:05");
    expect(moveClock("2026-03-03T23:50", { minutes: 20 })).toBe("2026-03-04T00:10");
  });

  it("jumps to a time of day, some days on", () => {
    expect(moveClock("2026-03-03T19:40", { days: 1, clock: "07:00" })).toBe("2026-03-04T07:00");
    expect(moveClock("2026-03-03T19:40", { days: 0, clock: "23:00" })).toBe("2026-03-03T23:00");
    expect(moveClock("2026-03-03T19:40", { days: 3, clock: "06:30" })).toBe("2026-03-06T06:30");
  });

  it("takes an early hour named late in the day for the night that follows", () => {
    expect(moveClock("2026-03-03T22:15", { days: 0, clock: "00:30" })).toBe("2026-03-04T00:30");
  });

  it("never goes backwards", () => {
    expect(moveClock("2026-03-03T19:40", { days: 0, clock: "09:00" })).toBe("");
    expect(moveClock("2026-03-03T19:40", { minutes: 0 })).toBe("");
    expect(moveClock("2026-03-03T19:40", { minutes: -5 })).toBe("");
  });

  it("leaves a time kept in words alone", () => {
    expect(moveClock("the evening after the fair", { minutes: 30 })).toBe("");
    expect(moveClock("", { days: 1, clock: "07:00" })).toBe("");
  });

  it("moves a clock that keeps only the day by whole days", () => {
    expect(moveClock("2026-03-03", { minutes: 30 })).toBe("");
    expect(moveClock("2026-03-03", { days: 2, clock: "07:00" })).toBe("2026-03-05");
  });
});

describe("what is believed of the tracker's answer", () => {
  const passage: PassagePiece[] = [
    { kind: "player", messageId: 11, text: "I put the kettle on and wait for Hanne to speak." },
    {
      kind: "narrator",
      messageId: 12,
      text: "Hanne Lund pulls her wet coat off and hangs it by the stove. It is close to an hour before the rain lets up. Piet Oduya comes in through the yard door with mud to his knees.",
    },
  ];
  const input = (over: Partial<TrackerInput> = {}): TrackerInput => ({
    people: [
      { id: 1, name: "Edda Marsh" },
      { id: 2, name: "Hanne Lund" },
      { id: 3, name: "Piet Oduya" },
    ],
    places: ["The mill house", "The weir"],
    playerId: 1,
    before: { seq: 1, place: "The mill house", storyTime: "2026-03-03T19:40", weather: "Heavy rain", presentIds: [1, 2], lines: new Map() },
    locked: [],
    fields: [],
    passage,
    ...over,
  });
  const read = (answer: unknown, over: Partial<TrackerInput> = {}) => readTracker(JSON.stringify(answer), input(over))!;

  it("keeps a change whose quote is in the passage, and says which message showed it", () => {
    const found = read({ people: [{ who: "Hanne Lund", doing: "Hanging her coat by the stove.", quote: "hangs it by the stove" }] });
    expect(found.lines).toEqual([{ personId: 2, line: "doing", text: "Hanging her coat by the stove.", quote: "hangs it by the stove", messageId: 12 }]);
    expect(found.rejected).toEqual([]);
  });

  it("throws out a change whose quote is not there, and says why", () => {
    const found = read({ weather: { now: "Clear and cold", quote: "the sky had cleared completely" } });
    expect(found.facts).toEqual([]);
    // The quote it offered is kept beside the reason, so that it can be seen what went wrong with it.
    expect(found.rejected).toEqual([{ text: "Weather: Clear and cold", reason: "Its quote is not in the passage.", quote: "the sky had cleared completely" }]);
    expect(read({ left: [{ who: "Hanne Lund", quote: "" }] }).rejected).toEqual([{ text: "Hanne Lund left", reason: "Its quote is not in the passage." }]);
  });

  it("throws out a weather that is only the hour, however true its quote, and keeps one that names what the air is doing", () => {
    for (const hour of ["Night", "Dark now", "Dusk falling", "Evening, lamps lit", "Night, the yard gone black", "Morning light", "Nearly dark outside"]) expect(hourNotWeather(hour), hour).toBe(true);
    for (const weather of ["Night fog", "Cold morning, clear", "Dark clouds, wind rising", "Evening, rain easing", "Morning sun", "Clear and cold", "Heavy rain", "Ash falling", "Close and airless", "Night, stars out"])
      expect(hourNotWeather(weather), weather).toBe(false);
    // A word this does not know is doubted only when a part of the day comes first.
    expect(hourNotWeather("Sporefall")).toBe(false);

    const dusk = read({ weather: { now: "Evening, yard dark", quote: "comes in through the yard door" } });
    expect(dusk.facts).toEqual([]);
    expect(dusk.rejected).toEqual([{ text: "Weather: Evening, yard dark", reason: "That is the hour, not the weather.", quote: "comes in through the yard door" }]);
    const eased = read({ weather: { now: "Evening, rain easing", quote: "before the rain lets up" } });
    expect(eased.facts).toEqual([{ fact: "weather", value: "Evening, rain easing", quote: "before the rain lets up", messageId: 12 }]);
  });

  it("tells the reader what weather is, and that the hour is not it", () => {
    expect(TRACKER_RULES).toContain("Weather is what the air is doing");
    expect(TRACKER_RULES).toContain("is never the weather");
  });

  it("lets a few minutes pass without a quote, and no more than that", () => {
    expect(read({ minutes: 4 }).facts).toEqual([{ fact: "time", value: "2026-03-03T19:44", move: { minutes: 4 }, quote: "", messageId: null }]);
    const long = read({ minutes: 240 });
    expect(long.facts[0]).toMatchObject({ value: "2026-03-03T19:55", move: { minutes: 15 } });
    expect(long.rejected[0]?.reason).toContain("Counted as 15 minutes");
  });

  it("believes a long stretch when the passage says so", () => {
    const found = read({ minutes: 60, quote: "close to an hour before the rain lets up" });
    expect(found.facts[0]).toMatchObject({ fact: "time", value: "2026-03-03T20:40", messageId: 12 });
  });

  it("needs a quote for a jump, and refuses one that would turn the clock back", () => {
    expect(read({ jump: { days: 1, clock: "07:00", quote: "nothing like this was written" } }).facts).toEqual([]);
    const back = read({ jump: { days: 0, clock: "09:00", quote: "hangs it by the stove" } });
    expect(back.facts).toEqual([]);
    expect(back.rejected[0]?.reason).toBe("It would turn the clock back.");
    expect(read({ jump: { days: 1, clock: "7:00", quote: "hangs it by the stove" } }).facts[0]).toMatchObject({ value: "2026-03-04T07:00" });
  });

  it("reports no time for a story that keeps its time in words", () => {
    const found = read({ minutes: 5, jump: { days: 1, clock: "07:00", quote: "hangs it by the stove" } }, { before: { ...input().before, storyTime: "the evening after the fair" } });
    expect(found.facts).toEqual([]);
    expect(found.rejected).toEqual([]);
  });

  it("uses a listed place's own name, and leaves a place that did not change", () => {
    expect(read({ place: { name: "the weir.", quote: "comes in through the yard door" } }).facts[0]).toMatchObject({ fact: "place", value: "The weir" });
    expect(read({ place: { name: "The Mill House", quote: "comes in through the yard door" } }).facts).toEqual([]);
  });

  it("brings in only people the world has, and never moves whoever is played", () => {
    const found = read({
      arrived: [
        { who: "Piet", quote: "comes in through the yard door" },
        { who: "A drover", quote: "comes in through the yard door" },
      ],
      left: [{ who: "Edda Marsh", quote: "hangs it by the stove" }],
    });
    expect(found.here).toEqual([{ personId: 3, here: true, quote: "comes in through the yard door", messageId: 12 }]);
    expect(found.rejected.map((r) => r.reason)).toEqual(["Nobody of that name is in this world.", "Your own character is always in the scene."]);
  });

  it("keeps how the place itself has been left, with the words that show it", () => {
    const found = read({ stands: { now: "Mud tracked across the floor.", quote: "mud to his knees" } });
    expect(found.stands).toEqual({ text: "Mud tracked across the floor.", quote: "mud to his knees", messageId: 12 });
    expect(read({}).stands).toBeUndefined();
  });

  it("throws that away without a quote or when it is fixed by hand, and says nothing when it already stands so", () => {
    expect(read({ stands: { now: "Roof gone.", quote: "the roof is gone" } }).rejected).toEqual([{ text: "The place itself: Roof gone.", reason: "Its quote is not in the passage.", quote: "the roof is gone" }]);
    const same = read({ stands: { now: "Roof gone.", quote: "mud to his knees" } }, { stands: [{ place: "The mill house", text: "Roof gone", locked: false }] });
    expect(same.stands).toBeUndefined();
    expect(same.rejected).toEqual([]);
    const fixed = read({ stands: { now: "Door off its hinges.", quote: "mud to his knees" } }, { stands: [{ place: "The mill house", text: "Roof gone", locked: true }] });
    expect(fixed.stands).toBeUndefined();
    expect(fixed.rejected).toEqual([{ text: "The place itself: Door off its hinges.", reason: "How the place stands is fixed by hand." }]);
  });

  it("takes it to be about the place the scene has moved to", () => {
    // The weir already stands so: nothing new. The mill house's own state does not come into it.
    const held = { stands: [{ place: "The weir", text: "Sluice jammed open", locked: false }] };
    const moved = read({ place: { name: "The weir", quote: "comes in through the yard door" }, stands: { now: "Sluice jammed open.", quote: "mud to his knees" } }, held);
    expect(moved.facts.map((f) => f.fact)).toContain("place");
    expect(moved.stands).toBeUndefined();
    const stayed = read({ stands: { now: "Sluice jammed open.", quote: "mud to his knees" } }, held);
    expect(stayed.stands?.text).toBe("Sluice jammed open.");
  });

  it("shows the reader how places have been left", () => {
    const text = buildTrackerPrompt(
      input({
        stands: [
          { place: "The mill house", text: "Roof gone.", locked: false },
          { place: "The weir", text: "Sluice jammed open", locked: true },
        ],
      }),
    ).messages[0]!.parts[0]!.text;
    expect(text).toContain("Place: The mill house.\nThe place itself: Roof gone.\n");
    expect(text).toContain("- The weir (as it has been left: Sluice jammed open)");
    expect(buildTrackerPrompt(input()).messages[0]!.parts[0]!.text).not.toContain("The place itself");
  });

  it("takes someone who speaks in the passage and is only heard to be apart, with the words that show it", () => {
    const joined = { before: { ...input().before, joinedIds: [3] } };
    const found = read({ apart: [{ who: "Piet Oduya", quote: "comes in through the yard door" }], people: [{ who: "Piet Oduya", doing: "Talking.", quote: "mud to his knees" }] }, joined);
    expect(found.here).toEqual([{ personId: 3, here: false, quote: "comes in through the yard door", messageId: 12, apart: true }]);
    // Nothing is kept about how someone looks who is not there to be seen.
    expect(found.lines).toEqual([]);
    expect(found.rejected).toEqual([{ text: "Piet Oduya: Talking.", reason: "They are not in the scene." }]);
  });

  it("only believes that of someone the passage itself brought in", () => {
    // Hanne was there before the reply: being heard does not take her out of the room.
    expect(read({ apart: [{ who: "Hanne Lund", quote: "hangs it by the stove" }] }).rejected).toEqual([
      { text: "Hanne Lund is only heard", reason: "They were in the scene before this reply. If they have gone, that is leaving." },
    ]);
    // Piet did not speak in it, so nothing put him in the scene.
    expect(read({ apart: [{ who: "Piet Oduya", quote: "mud to his knees" }] }).rejected).toEqual([{ text: "Piet Oduya is only heard", reason: "This reply did not bring them into the scene." }]);
    const joined = { before: { ...input().before, joinedIds: [3] } };
    expect(read({ apart: [{ who: "Piet Oduya", quote: "words that are not there at all" }] }, joined).here).toEqual([]);
  });

  it("is told who joined by speaking, apart from who was there before", () => {
    const text = buildTrackerPrompt(input({ before: { ...input().before, joinedIds: [3] } })).messages[0]!.parts[0]!.text;
    expect(text).toContain("Present: Edda Marsh, Hanne Lund.");
    expect(text).toContain("Joined by speaking in this passage: Piet Oduya.");
    expect(buildTrackerPrompt(input()).messages[0]!.parts[0]!.text).not.toContain("Joined by speaking");
  });

  it("says nothing new about someone who was already here, or already gone", () => {
    expect(read({ arrived: [{ who: "Hanne Lund", quote: "hangs it by the stove" }] }).here).toEqual([]);
    expect(read({ left: [{ who: "Piet Oduya", quote: "comes in through the yard door" }] }).here).toEqual([]);
  });

  it("writes someone who came and went within the passage down as gone", () => {
    const found = read({ arrived: [{ who: "Piet Oduya", quote: "comes in through the yard door" }], left: [{ who: "Piet Oduya", quote: "mud to his knees" }] });
    expect(found.here).toEqual([{ personId: 3, here: false, quote: "mud to his knees", messageId: 12 }]);
  });

  it("keeps lines only about people in the scene, never about whoever is played", () => {
    const found = read({
      arrived: [{ who: "Piet Oduya", quote: "comes in through the yard door" }],
      people: [
        { who: "Piet Oduya", look: "Mud to his knees.", quote: "mud to his knees" },
        { who: "Edda Marsh", doing: "Waiting by the kettle.", quote: "I put the kettle on" },
      ],
    });
    expect(found.lines).toEqual([{ personId: 3, line: "look", text: "Mud to his knees.", quote: "mud to his knees", messageId: 12 }]);
    const away = read({ people: [{ who: "Piet Oduya", look: "Mud to his knees.", quote: "mud to his knees" }] });
    expect(away.lines).toEqual([]);
    expect(away.rejected[0]?.reason).toBe("They are not in the scene.");
  });

  it("leaves out a line that says what already stands, and one that is fixed by hand", () => {
    const lines = new Map<number | null, Record<string, { text: string; locked: boolean }>>([
      [2, { doing: { text: "Hanging her coat by the stove", locked: false }, look: { text: "Soaked through.", locked: true } }],
    ]);
    const found = read(
      { people: [{ who: "Hanne Lund", doing: "hanging her coat by the stove.", look: "Coat off, hair dripping.", seems: "Worn out.", quote: "pulls her wet coat off" }] },
      { before: { ...input().before, lines } },
    );
    expect(found.lines.map((l) => l.line)).toEqual(["seems"]);
  });

  it("does not touch a fact that is fixed by hand", () => {
    const found = read({ place: { name: "The weir", quote: "comes in through the yard door" }, minutes: 5 }, { locked: ["place", "time"] });
    expect(found.facts).toEqual([]);
    expect(found.rejected.map((r) => r.reason)).toEqual(["The time is fixed by hand.", "The place is fixed by hand."]);
  });

  it("keeps a field of the world's own, for the scene or for one person", () => {
    const fields = [
      { id: 1, name: "Moon", about: "scene" as const, hint: "" },
      { id: 2, name: "Wounds", about: "person" as const, hint: "" },
    ];
    const found = read(
      {
        fields: [
          { field: "moon", who: "", now: "Waning", quote: "before the rain lets up" },
          { field: "Wounds", who: "Hanne", now: "A scraped palm", quote: "pulls her wet coat off" },
          { field: "Luck", who: "", now: "Bad", quote: "pulls her wet coat off" },
          { field: "Wounds", who: "", now: "None", quote: "pulls her wet coat off" },
        ],
      },
      { fields },
    );
    expect(found.lines).toEqual([
      { personId: null, line: ownKey(1), text: "Waning", quote: "before the rain lets up", messageId: 12 },
      { personId: 2, line: ownKey(2), text: "A scraped palm", quote: "pulls her wet coat off", messageId: 12 },
    ]);
  });

  it("reads an answer with words around it, and gives up on one with no object in it", () => {
    expect(readTracker('Here you go:\n```json\n{"minutes": 2,}\n```', input())?.facts).toHaveLength(1);
    expect(readTracker("Nothing changed.", input())).toBeNull();
  });

  it("ends a line that runs too long after its last whole clause, never in the middle of one", () => {
    const long = "Grey coat over a work shirt, one cuff torn, both hands black with oil, a rag tied round the left palm, hair stuck down with rain, a split lip going dark at the corner and still bleeding";
    expect(long.length).toBeGreaterThan(160);
    const kept = cutLine(long, 160);
    expect(kept.length).toBeLessThanOrEqual(160);
    expect(long.startsWith(`${kept}, `)).toBe(true);
    expect(kept.endsWith("hair stuck down with rain")).toBe(true);
    // A line that fits is left as it is.
    expect(cutLine("Left sleeve torn, a cut over one eye.", 160)).toBe("Left sleeve torn, a cut over one eye.");
    // With no such place in its second half, the end of a word has to do.
    const flat = `${"very ".repeat(40)}muddy`;
    expect(cutLine(flat, 160).length).toBeLessThanOrEqual(160);
    expect(cutLine(flat, 160).endsWith("very")).toBe(true);
    // It is what a line the reader reports goes through.
    const found = read({ people: [{ who: "Hanne Lund", look: long, quote: "hangs it by the stove" }] });
    expect(found.lines[0]?.text).toBe(kept);
  });

  it("tells the reader that a line takes the place of the one before, and how long it may be", () => {
    expect(TRACKER_RULES).toContain("takes the place of the line that stood");
    expect(TRACKER_RULES).toContain("under 25 words");
  });

  it("is shown how things stood, and nothing about anyone's thoughts", () => {
    const lines = new Map<number | null, Record<string, { text: string; locked: boolean }>>([[2, { doing: { text: "Mending a net", locked: false } }]]);
    const prompt = buildTrackerPrompt(input({ before: { ...input().before, lines }, locked: ["weather"] }));
    const text = prompt.messages[0]!.parts[0]!.text;
    expect(prompt.system[0]!.label).toBe(TRACKER_RULES_LABEL);
    expect(text).toContain("# How things stood before the passage");
    expect(text).toContain("Time: Tuesday 3 March 2026, 7:40 pm.");
    expect(text).toContain("Weather: Heavy rain. (fixed by hand: do not report it)");
    expect(text).toContain("Present: Edda Marsh, Hanne Lund.");
    expect(text).toContain("- Hanne Lund. doing: Mending a net");
    expect(text).toContain("- Edda Marsh (the player's character)");
  });
});

describe("the tracker in a story", () => {
  let t: TestApp;
  let a: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    a = await startStory(t, ["Sarah", "Walter Brask"]);
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  const say = async (text: string, storyId = a): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const now = () => sceneNow(t.world, a)!;
  const scene = () => t.play.getState(t.world, a).scene;
  const present = (): string[] =>
    t.play
      .getState(t.world, a)
      .cast.filter((c) => c.present)
      .map((c) => t.world.getPerson(c.personId)!.name);
  const handed = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.last;

  it("asks the tracker once for each reply, beside the note-taker", async () => {
    expect(standinHeard.filter((h) => h.job === TRACKER_RULES_LABEL)).toHaveLength(1);
    await say("I sit down at the table.");
    expect(standinHeard.filter((h) => h.job === TRACKER_RULES_LABEL)).toHaveLength(2);
    expect(now().read).toEqual({ state: "read", changes: [], rejected: [] });
  });

  it("moves the clock, the place and the weather from what a reply shows", async () => {
    await say("We go to Hollin's corner shop. 20 minutes pass. The weather turns to dry and cold.");
    expect(scene()).toMatchObject({ place: "Hollin's corner shop", storyTime: "2026-03-03T20:00", weather: "dry and cold" });
    expect(now().moved).toEqual({ place: "We go to Hollin's corner shop.", time: "20 minutes pass.", weather: "The weather turns to dry and cold." });
    expect(now().read.changes.map((c) => `${c.about}: ${c.text}`)).toEqual(["Time: 20 min later", "Place: Hollin's corner shop", "Weather: dry and cold"]);
    // The scene's own row still holds what was set by hand.
    expect(t.world.rawScene(scene().id)).toMatchObject({ place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" });
  });

  it("adds up the time of every reply, in order", async () => {
    await say("20 minutes pass.");
    await say("An hour passes.");
    expect(scene().storyTime).toBe("2026-03-03T21:00");
    await say("The next morning comes.");
    expect(scene().storyTime).toBe("2026-03-04T07:00");
    await say("5 minutes pass.");
    expect(scene().storyTime).toBe("2026-03-04T07:05");
  });

  it("takes back what a reply changed when the reply is undone", async () => {
    await say("20 minutes pass.");
    await say("We go to The end of the row. An hour passes. Walter walks out.");
    expect(scene()).toMatchObject({ place: "The end of the row", storyTime: "2026-03-03T21:00" });
    expect(present()).not.toContain("Walter Brask");
    t.play.undo(t.world, a);
    expect(scene()).toMatchObject({ place: "The kitchen at home", storyTime: "2026-03-03T20:00" });
    expect(present()).toContain("Walter Brask");
    t.play.undo(t.world, a);
    expect(scene().storyTime).toBe("2026-03-03T19:40");
  });

  it("goes by the version of a reply that is shown", async () => {
    await say("An hour passes.");
    expect(scene().storyTime).toBe("2026-03-03T20:40");
    const reply = t.play.getState(t.world, a).messages.filter((m) => m.role === "narrator").at(-1)!;
    t.play.regenerate(t.world, a);
    await t.play.settled(t.world, a);
    // The same line of the player's is read again for the new version: one hour, not two.
    expect(scene().storyTime).toBe("2026-03-03T20:40");
    expect(t.world.rules.open.list(TRACK, { storyId: a }).length).toBe(1);
    expect(t.play.getState(t.world, a).messages.find((m) => m.id === reply.id)!.variantCount).toBe(2);
    t.play.chooseVariant(t.world, a, reply.id, 0);
    await t.play.settled(t.world, a);
    expect(scene().storyTime).toBe("2026-03-03T20:40");
    expect(t.world.rules.open.list(TRACK, { storyId: a }).length).toBe(1);
  });

  it("lets someone leave and come back", async () => {
    await say("Walter walks out.");
    expect(present()).toEqual(["Sam Calloway", "Sarah"]);
    expect(now().people.find((p) => p.name === "Walter Brask")).toMatchObject({ present: false, moved: { here: false, quote: "Walter walks out." } });
    await say("Walter walks in.");
    expect(present()).toContain("Walter Brask");
  });

  it("brings in someone the world has, and nobody it has not", async () => {
    await say("Dawn walks in. A stranger walks in.");
    expect(present()).toContain("Dawn Reyes");
    expect(now().read.rejected).toEqual([{ text: "A stranger arrived", reason: "Nobody of that name is in this world." }]);
    expect(t.world.storyCastIds(a)).toContain(id("Dawn Reyes"));
  });

  it("keeps how a place itself has been left, for the place and not for the scene", async () => {
    await say("This place is now front window broken.");
    expect(now().stands).toMatchObject({ text: "front window broken", origin: "tracker", locked: false, quote: "This place is now front window broken." });
    expect(now().read.changes).toEqual([{ about: "The kitchen at home", text: "Its state: front window broken", quote: "This place is now front window broken." }]);
    // The narrator is told from the next reply on.
    await say("I look at it.");
    expect(handed()).toContain("The kitchen at home, as it has been left: front window broken");
    // Somewhere else it is not so, and back here it still is.
    await say("We go to Hollin's corner shop.");
    expect(now().stands).toBeNull();
    expect(handed()).toContain("as it has been left");
    await say("I look round the shop.");
    expect(handed()).not.toContain("as it has been left");
    await say("We go to The kitchen at home.");
    expect(now().stands?.text).toBe("front window broken");
  });

  it("still holds it in a later scene at the same place, and lets go of it when the reply is undone", async () => {
    await say("This place is now front window broken.");
    t.play.endScene(t.world, a, { scene: { place: "The kitchen at home", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [id("Sarah")] });
    await t.play.settled(t.world, a);
    expect(now().stands?.text).toBe("front window broken");
    await say("This place is now front window boarded up.");
    expect(now().stands?.text).toBe("front window boarded up");
    t.play.undo(t.world, a);
    expect(now().stands?.text).toBe("front window broken");
  });

  it("lets how a place stands be written and fixed by hand", async () => {
    t.play.setTrackLine(t.world, a, { line: "stands", text: "Back door nailed shut." });
    expect(now().stands).toMatchObject({ text: "Back door nailed shut.", origin: "hand", locked: false });
    t.play.setTrackLock(t.world, a, { what: "stands", locked: true });
    await say("This place is now burned to the ground.");
    expect(now().stands).toMatchObject({ text: "Back door nailed shut.", locked: true });
    expect(now().read.rejected).toEqual([{ text: "The place itself: burned to the ground", reason: "How the place stands is fixed by hand." }]);
    // The reader is told not to report it.
    expect(standinHeard.filter((h) => h.job === TRACKER_RULES_LABEL).at(-1)!.last).toContain("The place itself: Back door nailed shut. (fixed by hand: do not report it)");
    t.play.setTrackLock(t.world, a, { what: "stands", locked: false });
    await say("This place is now burned to the ground.");
    expect(now().stands).toMatchObject({ text: "burned to the ground", origin: "tracker" });
    // Cleared by hand, it says nothing.
    t.play.setTrackLine(t.world, a, { line: "stands", text: "" });
    expect(now().stands).toBeNull();
  });

  /** Rewrites the newest reply, the way "Edit" does. Whoever speaks in the new words is put in the scene. */
  const rewrite = async (text: string): Promise<void> => {
    const reply = t.play.getState(t.world, a).messages.filter((m) => m.role === "narrator").at(-1)!;
    t.play.editMessage(t.world, a, reply.id, text);
    await t.play.settled(t.world, a);
  };
  const listed = (): string[] => t.play.getState(t.world, a).cast.map((c) => t.world.getPerson(c.personId)!.name);

  it("leaves someone who is only a voice on the telephone out of the scene", async () => {
    await say("Dawn is only a voice.");
    // The reply has Dawn speak, which by itself would put her in the room.
    await rewrite('The telephone rings in the hall.\n\n[Dawn Reyes] "Are you still up? I am at the depot till six."');
    expect(present()).not.toContain("Dawn Reyes");
    expect(listed()).not.toContain("Dawn Reyes");
    expect(now().read.changes).toEqual([{ about: "Dawn Reyes", text: "Only heard, not in the scene.", quote: "Dawn is only a voice." }]);
    // Nobody saw her anywhere: she is not placed by that call.
    expect(lastSeen(t.world, a).get(id("Dawn Reyes"))).toBeUndefined();
  });

  it("still takes someone who speaks to be there when the reader says nothing against it", async () => {
    await say("I look up from the table.");
    await rewrite('The back door opens.\n\n[Dawn Reyes] "Only me."');
    expect(present()).toContain("Dawn Reyes");
  });

  it("keeps someone who had left as gone when they are heard from again", async () => {
    await say("Walter walks out.");
    await say("Walter is only a voice.");
    await rewrite('From the yard, through the shut door:\n\n[Walter Brask] "Have you seen my torch?"');
    expect(present()).not.toContain("Walter Brask");
    expect(now().people.find((p) => p.name === "Walter Brask")).toMatchObject({ present: false });
    // When he walks back in, he is back.
    await say("Walter walks in.");
    expect(present()).toContain("Walter Brask");
  });

  it("takes a voice back when the reply that carried it is undone", async () => {
    await say("Dawn is only a voice.");
    await rewrite('[Dawn Reyes] "Hello?"');
    await say("Dawn walks in.");
    expect(present()).toContain("Dawn Reyes");
    t.play.undo(t.world, a);
    expect(present()).not.toContain("Dawn Reyes");
    expect(listed()).not.toContain("Dawn Reyes");
    t.play.undo(t.world, a);
    expect(listed()).not.toContain("Dawn Reyes");
  });

  it("keeps someone the story brought in on the scene's list once the story shows them going", async () => {
    await say("Dawn walks in.");
    await say("Dawn walks out.");
    expect(present()).not.toContain("Dawn Reyes");
    expect(now().people.find((p) => p.name === "Dawn Reyes")).toMatchObject({ present: false, moved: { here: false, quote: "Dawn walks out." } });
  });

  it("lets a change by hand stand over what the tracker read before it", async () => {
    await say("Walter walks out.");
    t.play.setCast(t.world, a, { personId: id("Walter Brask"), present: true, state: "" });
    expect(present()).toContain("Walter Brask");
    // Undoing the hand's move brings back what the tracker read.
    await say("I pour the tea.");
    t.play.undo(t.world, a);
    expect(present()).not.toContain("Walter Brask");
  });

  it("puts back the scene's own record when someone the narrator brought in is taken back", async () => {
    await say("Walter walks out.");
    expect(t.world.rawCastMember(scene().id, id("Walter Brask"))?.present).toBe(true);
    t.play.setCast(t.world, a, { personId: id("Walter Brask"), present: false, state: "" });
    expect(t.world.rawCastMember(scene().id, id("Walter Brask"))?.present).toBe(false);
    expect(present()).not.toContain("Walter Brask");
  });

  it("does not tell the narrator what someone was doing before a fight that is over", async () => {
    await say("Walter is busy with the fuse box. Walter now wears a borrowed coat.");
    const fight = (type: "start" | "end"): void => {
      t.world.addMessage({ storyId: a, sceneId: scene().id, turnId: null, role: "event", kind: "dice", text: "A fight.", data: { fight: { type } } });
    };
    fight("start");
    expect(standingLines(t.world, a)).toContain("Busy with the fuse box");
    fight("end");
    expect(standingLines(t.world, a)).toBe("Walter Brask: looks: Wears a borrowed coat.");
    // What the next reply shows, and what is set by hand, counts again.
    await say("Walter is busy with the kettle.");
    expect(standingLines(t.world, a)).toContain("Busy with the kettle");
    fight("end");
    setLine(t.world, a, { line: "doing", personId: id("Walter Brask"), text: "Guarding the door." });
    fight("end");
    expect(standingLines(t.world, a)).toContain("Guarding the door");
  });

  it("asks for whoever goes a little ahead to be counted as still there", () => {
    expect(TRACKER_RULES).toContain("going a little ahead or falling a little behind");
  });

  it("keeps what can be seen of each person, and tells the narrator what they do and how they look", async () => {
    await say("Walter is busy with the fuse box. Walter now wears a borrowed coat. Walter seems uneasy.");
    const walter = now().people.find((p) => p.name === "Walter Brask")!;
    expect(walter.lines.doing).toMatchObject({ text: "Busy with the fuse box.", origin: "tracker", locked: false });
    // The scripted reader gives one quote for each person: the last sentence about them.
    expect(walter.lines.doing?.quote).toBe("Walter seems uneasy.");
    expect(walter.lines.look?.text).toBe("Wears a borrowed coat.");
    expect(walter.lines.seems?.text).toBe("Uneasy.");
    expect(standingLines(t.world, a)).toBe("Walter Brask: Busy with the fuse box; looks: Wears a borrowed coat.");
    await say("I watch him work.");
    expect(handed()).toContain("<standing>");
    expect(handed()).toContain("Walter Brask: Busy with the fuse box; looks: Wears a borrowed coat.");
    // How someone seems is for the screen, not for the narrator.
    expect(handed()).not.toContain("Uneasy");
  });

  it("keeps no lines about whoever is played", async () => {
    await say("Sam is busy with the washing up. Sam seems tired.");
    expect(now().people.find((p) => p.player)?.lines).toEqual({});
  });

  it("only changes what was really changed by hand, and leaves the rest following the story", async () => {
    await say("20 minutes pass.");
    // The screen sends all three back; only the weather was touched.
    t.play.updateScene(t.world, a, { place: "The kitchen at home", storyTime: "2026-03-03T20:00", weather: "Fog" });
    expect(t.world.rawScene(scene().id)).toMatchObject({ storyTime: "2026-03-03T19:40", weather: "Fog" });
    await say("An hour passes.");
    expect(scene()).toMatchObject({ storyTime: "2026-03-03T21:00", weather: "Fog" });
    expect(now().moved.weather).toBeUndefined();
  });

  it("counts on from a clock that was set by hand", async () => {
    await say("20 minutes pass.");
    t.play.updateScene(t.world, a, { place: "The kitchen at home", storyTime: "2026-03-05T09:00", weather: "Rain" });
    expect(scene().storyTime).toBe("2026-03-05T09:00");
    await say("An hour passes.");
    expect(scene().storyTime).toBe("2026-03-05T10:00");
    // Undo takes the hour back, and what was set by hand stays.
    t.play.undo(t.world, a);
    expect(scene().storyTime).toBe("2026-03-05T09:00");
  });

  it("gives the clock of any moment the same, whichever moment is asked for first", async () => {
    await say("20 minutes pass.");
    await say("An hour passes.");
    await say("The next morning comes.");
    await say("5 minutes pass.");
    const replies = (): number[] =>
      t.play
        .getState(t.world, a)
        .messages.filter((m) => m.role === "narrator")
        .map((m) => m.id);
    const first = replies().slice(-4);
    const clock = (messageId: number): string => t.world.track.clockAt(a, scene().id, t.world.rawScene(scene().id)!, messageId);
    const want = ["2026-03-03T20:00", "2026-03-03T21:00", "2026-03-04T07:00", "2026-03-04T07:05"];
    // The clock after each move is worked out once and kept. Asked for latest first, then earlier, then in order: the same sums.
    expect([3, 0, 2, 1].map((i) => clock(first[i]!))).toEqual([3, 0, 2, 1].map((i) => want[i]));
    expect(first.map(clock)).toEqual(want);

    // Set by hand with the fourth reply on the screen: the clock counts on from there, and every moment before is still what it was.
    t.play.updateScene(t.world, a, { place: "The kitchen at home", storyTime: "2026-03-05T09:00", weather: "Rain" });
    await say("An hour passes.");
    const last = replies().at(-1)!;
    const after = [...want.slice(0, 3), "2026-03-05T09:00"];
    expect(clock(last)).toBe("2026-03-05T10:00");
    expect(first.map(clock)).toEqual(after);
    expect(clock(last)).toBe("2026-03-05T10:00");

    // Undone, the hour is gone and the rest stands.
    t.play.undo(t.world, a);
    expect(scene().storyTime).toBe("2026-03-05T09:00");
    expect(first.map(clock)).toEqual(after);
  });

  it("leaves a fact that is fixed alone until it is let go", async () => {
    t.play.setTrackLock(t.world, a, { what: "place", locked: true });
    expect(now().locked).toEqual(["place"]);
    await say("We go to The end of the row. 20 minutes pass.");
    expect(scene()).toMatchObject({ place: "The kitchen at home", storyTime: "2026-03-03T20:00" });
    expect(now().read.rejected).toEqual([{ text: "Place: The end of the row", reason: "The place is fixed by hand." }]);
    t.play.setTrackLock(t.world, a, { what: "place", locked: false });
    await say("We go to Hollin's corner shop.");
    expect(scene().place).toBe("Hollin's corner shop");
  });

  it("fixes a fact as it stands, with everything the tracker had read", async () => {
    await say("An hour passes.");
    t.play.setTrackLock(t.world, a, { what: "time", locked: true });
    expect(scene().storyTime).toBe("2026-03-03T20:40");
    await say("An hour passes.");
    expect(scene().storyTime).toBe("2026-03-03T20:40");
    // Undoing the reply before the fix does not move what was fixed.
    t.play.undo(t.world, a);
    t.play.undo(t.world, a);
    expect(scene().storyTime).toBe("2026-03-03T20:40");
  });

  it("lets a line be written and fixed by hand", async () => {
    const walter = id("Walter Brask");
    t.play.setTrackLine(t.world, a, { personId: walter, line: "look", text: "  Grey overalls,   paint on the cuffs. " });
    expect(now().people.find((p) => p.personId === walter)!.lines.look).toMatchObject({ text: "Grey overalls, paint on the cuffs.", origin: "hand", locked: false });
    await say("Walter now wears a borrowed coat.");
    expect(now().people.find((p) => p.personId === walter)!.lines.look?.text).toBe("Wears a borrowed coat.");
    t.play.setTrackLock(t.world, a, { what: "look", personId: walter, locked: true });
    await say("Walter now wears a rain cape.");
    expect(now().people.find((p) => p.personId === walter)!.lines.look).toMatchObject({ text: "Wears a borrowed coat.", locked: true });
    t.play.setTrackLine(t.world, a, { personId: walter, line: "look", text: "" });
    expect(now().people.find((p) => p.personId === walter)!.lines.look).toMatchObject({ text: "", locked: true });
    t.play.setTrackLock(t.world, a, { what: "look", personId: walter, locked: false });
    expect(now().people.find((p) => p.personId === walter)!.lines.look).toBeUndefined();
    expect(() => t.play.setTrackLine(t.world, a, { personId: id("Dawn Reyes"), line: "look", text: "x" })).toThrow("isn't in this scene");
    expect(() => t.play.setTrackLine(t.world, a, { personId: walter, line: "thoughts", text: "x" })).toThrow("keeps no such line");
  });

  it("throws out what the tracker reports without a real quote, and says so", async () => {
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-bad-notes" });
    await say("We go to The end of the row. Walter walks out.");
    expect(scene().place).toBe("The kitchen at home");
    expect(present()).toContain("Walter Brask");
    expect(now().read.rejected.map((r) => r.reason)).toEqual(["Its quote is not in the passage.", "Its quote is not in the passage."]);
  });

  it("carries how someone looks into the next scene of the same day, and nothing else", async () => {
    await say("Walter now wears a borrowed coat. Walter is busy with the fuse box.");
    t.play.endScene(t.world, a, { scene: { place: "The end of the row", storyTime: "2026-03-03T22:00", weather: "" }, castIds: [id("Walter Brask")] });
    await t.play.settled(t.world, a);
    const walter = now().people.find((p) => p.name === "Walter Brask")!;
    expect(walter.lines.look).toMatchObject({ text: "Wears a borrowed coat.", origin: "carried" });
    expect(walter.lines.doing).toBeUndefined();
    t.play.endScene(t.world, a, { scene: { place: "The kitchen at home", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [id("Walter Brask")] });
    await t.play.settled(t.world, a);
    expect(now().people.find((p) => p.name === "Walter Brask")!.lines.look).toBeUndefined();
  });

  it("moves the plots of the world when the tracker moves the clock", async () => {
    const { addPlot, listPlots } = await import("../../src/server/rules/plots.ts");
    addPlot(t.world, {
      title: "The shop changes hands",
      who: "The Hollins",
      wants: "To sell up and leave.",
      where: "Hollin's corner shop",
      starts: "2026-03-03T19:40",
      steps: [{ what: "A sold sign goes up outside the shop.", who: "", where: "", afterDays: 1, size: "small", seen: "open", wide: false }],
    });
    await say("I look out of the window.");
    expect(listPlots(t.world)[0]!.done).toBe(0);
    await say("2 days go by.");
    // The reader moved the clock two days on. The plot catches up when the next reply is asked for.
    await say("I look out of the window again.");
    expect(listPlots(t.world)[0]!.done).toBe(1);
  });

  it("keeps the fields of a world's own, and carries them from scene to scene", async () => {
    const fields = setOwnFields(t.world, [
      { name: "Moon", about: "scene", hint: "Its phase tonight." },
      { name: "Wounds", about: "person", hint: "What hurts, and where." },
    ]);
    expect(fields.map((f) => f.id)).toEqual([1, 2]);
    await say("The moon is now waning. Walter's wounds is now a split lip.");
    expect(now().own[ownKey(1)]).toMatchObject({ text: "waning", origin: "tracker" });
    expect(now().people.find((p) => p.name === "Walter Brask")!.own[ownKey(2)]?.text).toBe("a split lip");
    expect(standingLines(t.world, a)).toBe("Moon: waning\nWalter Brask: wounds: a split lip.");
    t.play.setTrackLine(t.world, a, { line: ownKey(1), text: "New moon" });
    expect(now().own[ownKey(1)]).toMatchObject({ text: "New moon", origin: "hand" });
    t.play.endScene(t.world, a, { scene: { place: "The end of the row", storyTime: "2026-03-09T22:00", weather: "" }, castIds: [id("Walter Brask")] });
    await t.play.settled(t.world, a);
    expect(now().own[ownKey(1)]).toMatchObject({ text: "New moon", origin: "carried" });
    expect(now().people.find((p) => p.name === "Walter Brask")!.own[ownKey(2)]?.text).toBe("a split lip");
    // A field that is taken out keeps its number free of any other.
    const next = setOwnFields(t.world, [{ id: 2, name: "Wounds", about: "person", hint: "" }, { name: "Tide", about: "scene", hint: "" }]);
    expect(next.map((f) => f.id)).toEqual([2, 3]);
    expect(ownFields(t.world).map((f) => f.name)).toEqual(["Wounds", "Tide"]);
    expect(() => setOwnFields(t.world, [{ name: "Weather", about: "scene", hint: "" }])).toThrow("already keeps");
  });

  it("rests when it is switched off, and sends the narrator nothing of its own", async () => {
    t.app.setTracker({ ...t.app.getTracker(), enabled: false });
    standinHeard.length = 0;
    await say("An hour passes. Walter is busy with the fuse box.");
    expect(standinHeard.filter((h) => h.job === TRACKER_RULES_LABEL)).toHaveLength(0);
    expect(scene().storyTime).toBe("2026-03-03T19:40");
    expect(t.play.getState(t.world, a).now).toBeNull();
    await say("I wait.");
    expect(handed()).not.toContain("<standing>");
  });

  it("writes nothing that a query through the open door cannot account for", async () => {
    await say("An hour passes. Walter walks out. Sarah seems calm.");
    const kinds = t.world.rules.open.list(TRACK, { storyId: a }).length + t.world.rules.open.list(TRACK_HERE, { storyId: a }).length + t.world.rules.open.list(TRACK_READ, { storyId: a }).length;
    expect(kinds).toBe(t.world.rules.open.listOfStory([TRACK, TRACK_HERE, TRACK_READ], a).length);
    expect(kinds).toBe(5);
  });
});

describe("where everyone was last seen", () => {
  let t: TestApp;
  let a: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    a = await startStory(t, ["Sarah", "Walter Brask"]);
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  const say = async (text: string, storyId = a): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const seen = (name: string, storyId = a) => lastSeen(t.world, storyId).get(id(name));

  it("says where someone still in the scene is, and where someone who left was", async () => {
    await say("20 minutes pass. Walter walks out.");
    await say("We go to Hollin's corner shop. An hour passes.");
    expect(seen("Sarah")).toMatchObject({ place: "Hollin's corner shop", when: "2026-03-03T21:00", there: true });
    expect(seen("Walter Brask")).toMatchObject({ place: "The kitchen at home", when: "2026-03-03T20:00", there: false, story: "" });
  });

  it("takes someone left behind when the scene moved to have stayed where it was", async () => {
    await say("We go to Hollin's corner shop. Walter walks out.");
    expect(seen("Walter Brask")).toMatchObject({ place: "The kitchen at home", there: false });
  });

  it("goes by the newest scene someone was in", async () => {
    await say("Walter is busy with the fuse box.");
    expect(seen("Walter Brask")).toMatchObject({ there: true, doing: "Busy with the fuse box." });
    t.play.endScene(t.world, a, { scene: { place: "The end of the row", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [id("Sarah")] });
    await t.play.settled(t.world, a);
    expect(seen("Walter Brask")).toMatchObject({ place: "The kitchen at home", when: "2026-03-03T19:40", there: false, doing: "" });
    expect(seen("Sarah")).toMatchObject({ place: "The end of the row", there: true });
  });

  it("sees people in the other stories of the world, and never in one that is sealed", async () => {
    const b = t.play.createStory(t.world, {
      title: "The other story",
      playerId: id("Callum Reyes"),
      scene: { place: "Hollin's corner shop", storyTime: "2026-03-05T10:00", weather: "" },
      castIds: [id("Dawn Reyes")],
      opening: "Callum is out and about.",
    });
    await t.play.settled(t.world, b);
    expect(seen("Dawn Reyes")).toMatchObject({ place: "Hollin's corner shop", story: "The other story", there: true });
    const page = worldNow(t.world, a)!;
    expect(page.far.flatMap((p) => p.people.map((s) => `${s.name} at ${p.name}`))).toContain("Dawn Reyes at Hollin's corner shop");
    expect(page.unseen).toEqual([]);
    t.world.setStorySealed(b, true);
    expect(seen("Dawn Reyes")).toBeUndefined();
    expect(worldNow(t.world, a)!.unseen).toEqual(["Callum Reyes", "Dawn Reyes"]);
  });

  it("shows how each place has been left, to every story of the world that has reached that day", async () => {
    await say("We go to Hollin's corner shop. This place is now shutters torn off.");
    expect(worldNow(t.world, a)!.here.stands?.text).toBe("shutters torn off");
    await say("We go to The end of the row.");
    const shop = (storyId: number) => [...worldNow(t.world, storyId)!.near, ...worldNow(t.world, storyId)!.far].find((p) => p.name === "Hollin's corner shop");
    expect(shop(a)?.state).toBe("shutters torn off");
    // A place the story named itself is on the page too, once something is kept about it.
    expect(worldNow(t.world, a)!.far.map((p) => p.name)).not.toContain("The kitchen at home");
    t.play.setTrackLine(t.world, a, { line: "stands", text: "Gate off its post." });
    await say("We go to The kitchen at home. This place is now front window broken.");
    await say("We go to Hollin's corner shop.");
    expect(worldNow(t.world, a)!.far.find((p) => p.name === "The kitchen at home")).toMatchObject({ state: "front window broken", people: [] });
    expect(worldNow(t.world, a)!.far.find((p) => p.name === "The end of the row")).toMatchObject({ state: "Gate off its post." });
    // Another story, two days on, finds the shop as this one left it.
    const later = t.play.createStory(t.world, {
      title: "Two days on",
      playerId: id("Callum Reyes"),
      scene: { place: "Hollin's corner shop", storyTime: "2026-03-05T10:00", weather: "" },
      castIds: [],
      opening: "Callum goes for milk.",
    });
    await t.play.settled(t.world, later);
    expect(sceneNow(t.world, later)!.stands).toMatchObject({ text: "shutters torn off", origin: "tracker" });
    // A story set the day before does not: there it has not happened yet.
    const earlier = t.play.createStory(t.world, {
      title: "The day before",
      playerId: id("Dawn Reyes"),
      scene: { place: "Hollin's corner shop", storyTime: "2026-03-02T10:00", weather: "" },
      castIds: [],
      opening: "Dawn goes for bread.",
    });
    await t.play.settled(t.world, earlier);
    expect(sceneNow(t.world, earlier)!.stands).toBeNull();
    // What the later story does to the shop has not happened yet in the first one.
    await say("This place is now shutters mended.", later);
    expect(sceneNow(t.world, later)!.stands?.text).toBe("shutters mended");
    expect(shop(a)?.state).toBe("shutters torn off");
    // And a story nobody may read yet shows nothing of what it did to a place.
    t.world.setStorySealed(a, true);
    await say("This place is now shutters gone.", later);
    t.play.undo(t.world, later);
    t.play.undo(t.world, later);
    expect(sceneNow(t.world, later)!.stands).toBeNull();
  });

  it("leaves out whoever and whatever has been deleted, and has them back when they are put back", async () => {
    await say("We go to Hollin's corner shop. Walter is busy with the till. This place is now shutters torn off.");
    await say("We go to The end of the row.");
    const walter = id("Walter Brask");
    // A person: off the scene, off the page, and out of what the newest reply changed.
    await say("Walter now wears a wet oilskin.");
    t.world.setDeleted("people", walter, true);
    expect(sceneNow(t.world, a)!.people.map((p) => p.name)).not.toContain("Walter Brask");
    expect(sceneNow(t.world, a)!.read.changes).toEqual([]);
    expect(lastSeen(t.world, a).has(walter)).toBe(false);
    expect(standingLines(t.world, a)).not.toContain("Walter");
    // The story goes on being read without them.
    await say("20 minutes pass. Walter walks out.");
    expect(sceneNow(t.world, a)!.read).toMatchObject({ state: "read", rejected: [{ text: "Walter left", reason: "Nobody of that name is in this world." }] });
    t.world.setDeleted("people", walter, false);
    expect(sceneNow(t.world, a)!.people.find((p) => p.name === "Walter Brask")).toMatchObject({ present: true, lines: { doing: { text: "Busy with the till." }, look: { text: "Wears a wet oilskin." } } });

    // A place: what is kept about it is not shown while it is off the list.
    const shop = t.world.listPlaces().find((p) => p.name === "Hollin's corner shop")!;
    const named = (): string[] => [...worldNow(t.world, a)!.near, ...worldNow(t.world, a)!.far].map((p) => p.name);
    t.world.setDeleted("places", shop.id, true);
    expect(named()).not.toContain("Hollin's corner shop");
    t.world.setDeleted("places", shop.id, false);
    expect([...worldNow(t.world, a)!.near, ...worldNow(t.world, a)!.far].find((p) => p.name === "Hollin's corner shop")?.state).toBe("shutters torn off");

    // A story: what it showed of people and places is gone with it, for every other story.
    const b = t.play.createStory(t.world, {
      title: "Two days on",
      playerId: id("Callum Reyes"),
      scene: { place: "Hollin's corner shop", storyTime: "2026-03-05T10:00", weather: "" },
      castIds: [],
      opening: "Callum goes for milk.",
    });
    await t.play.settled(t.world, b);
    expect(sceneNow(t.world, b)!.stands?.text).toBe("shutters torn off");
    expect(lastSeen(t.world, b).get(id("Sarah"))?.place).toBe("The end of the row");
    t.world.setDeleted("stories", a, true);
    expect(sceneNow(t.world, b)!.stands).toBeNull();
    expect(lastSeen(t.world, b).has(id("Sarah"))).toBe(false);
    t.world.setDeleted("stories", a, false);
    expect(sceneNow(t.world, b)!.stands?.text).toBe("shutters torn off");
  });

  it("keeps a sealed story's tracker sealed", async () => {
    const b = t.play.createStory(t.world, {
      title: "The other story",
      playerId: id("Callum Reyes"),
      scene: { place: "Hollin's corner shop", storyTime: "2026-03-05T10:00", weather: "" },
      castIds: [id("Dawn Reyes")],
      opening: "Callum is out and about.",
    });
    await t.play.settled(t.world, b);
    t.world.setStorySealed(b, true);
    await say("An hour passes. Dawn seems worried.", b);
    expect(t.world.rules.open.list(TRACK, { storyId: b })).toEqual([]);
    expect(t.world.rules.all.list(TRACK, { storyId: b }).length).toBe(2);
    // The engine still plays it by the clock the tracker keeps.
    expect(t.world.currentScene(b)?.storyTime).toBe("2026-03-05T11:00");
  });

  it("reads the open stories of a world together, and gives each exactly what is its own", async () => {
    const other = (title: string): number =>
      t.play.createStory(t.world, {
        title,
        playerId: id("Callum Reyes"),
        scene: { place: "Hollin's corner shop", storyTime: "2026-03-05T10:00", weather: "" },
        castIds: [id("Dawn Reyes")],
        opening: "Callum is out and about.",
      });
    const b = other("The other story");
    const c = other("The one nobody may read");
    await t.play.settled(t.world, b);
    await t.play.settled(t.world, c);
    t.world.setStorySealed(c, true);
    await say("An hour passes. Walter walks out. This place is now strewn with glass.");
    await say("20 minutes pass. Dawn seems worried.", b);
    await say("We go to The end of the row. Dawn walks out.", c);
    await say("Walter walks in.");
    t.play.undo(t.world, a);

    const kinds = [TRACK, TRACK_HERE, TRACK_READ];
    const together = t.world.rules.open.listOfKinds(kinds);
    // One pass over the world answers what asking story by story answers, undone replies left out of both.
    for (const story of [a, b, c]) expect(together.filter((e) => e.storyId === story).map((e) => e.id)).toEqual(t.world.rules.open.listOfStory(kinds, story).map((e) => e.id));
    expect(together.filter((e) => e.storyId === a).length).toBeGreaterThan(3);
    // What the sealed story has written since it was sealed is behind the other door only, and it still keeps its own tracker there.
    const behind = t.world.rules.all.listOfKinds(kinds).filter((e) => e.storyId === c);
    expect(together.filter((e) => e.storyId === c).every((e) => !e.sealed)).toBe(true);
    expect(behind.filter((e) => e.sealed).length).toBeGreaterThan(1);
    expect(behind.map((e) => e.id)).toEqual(t.world.rules.all.listOfStory(kinds, c).map((e) => e.id));
    expect(t.world.currentScene(c)?.place).toBe("The end of the row");

    // Each story's view is its own: the clock, who is here, and the glass only where it was left.
    expect(sceneNow(t.world, a)).toMatchObject({ storyTime: "2026-03-03T20:40", place: "The kitchen at home" });
    expect(sceneNow(t.world, a)!.stands?.text).toBe("strewn with glass");
    expect(sceneNow(t.world, b)).toMatchObject({ storyTime: "2026-03-05T10:20", place: "Hollin's corner shop" });
    expect(sceneNow(t.world, b)!.stands).toBeNull();
    expect(seen("Walter Brask")).toMatchObject({ there: false });
    expect(seen("Dawn Reyes")).toMatchObject({ place: "Hollin's corner shop", story: "The other story", there: true });
  });

  it("lays the world out by how far from the story it is", async () => {
    await say("Walter walks out.");
    const page = worldNow(t.world, a)!;
    expect(page.here.place).toBe("The kitchen at home");
    expect(page.here.people.filter((p) => p.present).map((p) => p.name)).toEqual(["Sam Calloway", "Sarah"]);
    expect(page.elsewhere.map((s) => s.name)).toEqual(["Walter Brask"]);
    expect(page.unseen.sort()).toEqual(["Callum Reyes", "Dawn Reyes"]);
    expect([...page.near, ...page.far].map((p) => p.name).sort()).toEqual(["Hollin's corner shop", "Number 11, Tallow Row", "Number 9, Tallow Row", "The end of the row"]);
  });
});

describe("the tracker among the app's settings", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
  });
  afterEach(() => {
    t.cleanup();
    usePromptEdits({});
    useAiOptions({});
  });

  const api = () => createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await api().request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as T;
  }
  const lastAsked = (): string => standinHeard.filter((h) => h.job === TRACKER_RULES_LABEL).at(-1)!.all;

  it("has its rules on the list of prompts a person can change", async () => {
    expect(PROMPT_LIST.find((p) => p.id === "tracker")?.theDefault).toBe(TRACKER_RULES);
    const got = await call<{ prompts: PromptEdit[] }>("GET", "/api/prompts");
    expect(got.prompts.find((p) => p.id === "tracker")).toMatchObject({ name: "The scene tracker's rules", text: null });
  });

  it("reads by the person's own version of its rules once they have one, and by the default again when it is restored", async () => {
    const a = await startStory(t, ["Sarah"]);
    expect(lastAsked()).toContain(TRACKER_RULES);

    const mine = `${TRACKER_RULES}\n\nA change of season counts as weather.`;
    await call("PUT", "/api/prompts/tracker", { text: mine });
    t.play.send(t.world, a, { text: "I sit down at the table.", note: "" });
    await t.play.settled(t.world, a);
    expect(lastAsked()).toContain("A change of season counts as weather.");

    await call("DELETE", "/api/prompts/tracker");
    t.play.send(t.world, a, { text: "I get up again.", note: "" });
    await t.play.settled(t.world, a);
    expect(lastAsked()).not.toContain("A change of season counts as weather.");
  });

  it("is listed with the other jobs for the AI's own switches, on the note-taker's AI unless it has its own", async () => {
    const first = await call<{ jobs: AiSwitches[] }>("GET", "/api/ai-switches");
    const notes = first.jobs.find((j) => j.id === "noteTaker")!;
    expect(first.jobs.find((j) => j.id === "tracker")).toMatchObject({ name: "The scene tracker", connection: notes.connection, model: notes.model, effort: "low", changed: false });

    t.app.setTracker({ ...t.app.getTracker(), model: "stand-in-small", effort: "medium" });
    const next = await call<{ jobs: AiSwitches[] }>("GET", "/api/ai-switches");
    expect(next.jobs.find((j) => j.id === "tracker")).toMatchObject({ connection: notes.connection, model: "stand-in-small", effort: "medium" });
  });

  it("keeps switches of its own, apart from the note-taker's", async () => {
    const saved = await call<{ jobs: AiSwitches[] }>("PUT", "/api/ai-switches/tracker", { ...first(), maxTokens: 900 });
    expect(saved.jobs.find((j) => j.id === "tracker")).toMatchObject({ changed: true, options: { maxTokens: 900 } });
    expect(aiOptions("tracker")).toMatchObject({ maxTokens: 900 });
    expect(aiOptions("noteTaker")).toBeUndefined();

    // A story still plays, and the tracker still reads, with them set.
    const a = await startStory(t, ["Sarah"]);
    t.play.send(t.world, a, { text: "An hour passes.", note: "" });
    await t.play.settled(t.world, a);
    expect(sceneNow(t.world, a)!.read.changes.map((c) => c.quote)).toEqual(["An hour passes."]);
  });

  /** What Settings sends for a job with nothing set. */
  function first(): Record<string, unknown> {
    return { ...(t.app.getAiOptions().tracker as Record<string, unknown> | undefined) };
  }
});
