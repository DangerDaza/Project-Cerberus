// Opponents filled in from the story: what the AI is asked, how its answer is
// held against the rule book's own stat blocks, what becomes of the panel's
// list, and one press of the button played in a story with the stand-in.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { ClassEntry, CreatureEntry } from "../../src/shared/rulebook.ts";
import { OPPONENTS_MOST, filledWords, withFilled, type OpponentsFilled, type PickedOpponent } from "../../src/shared/rulebook-encounter.ts";
import { sheetFromClass } from "../../src/shared/rulebook-character.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import { fillAsk, fillOpponents } from "../../src/server/rulebook/filling.ts";
import { FILL_LIST_LABEL, FILL_MISSED, FILL_RULES, FILL_RULES_LABEL, FILL_SEEN, FILL_TEXT, buildFillPrompt, fillStory, foldName, readFill, statBlockLine, statBlockList, type FillAsk } from "../../src/server/rulebook/fromstory.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { usageRows } from "../../src/server/usage.ts";
import { listUses } from "../../src/server/used.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const creatures = book.ofKind("creature") as CreatureEntry[];
const answer = (o: unknown): string => "Here you are.\n```json\n" + JSON.stringify(o) + "\n```";
const read = (opponents: unknown): OpponentsFilled => readFill(answer({ opponents }), creatures)!;

const ask: FillAsk = {
  player: "Mara Quist",
  present: ["Tobias Renn", "Bandit"],
  seen: Array.from({ length: 12 }, (_, i) => ({ from: i % 2 ? ("you" as const) : ("story" as const), text: `line ${i}` })),
};

describe("what the AI is asked", () => {
  it("is handed every stat block the rule book has, by its own name, kind and Challenge Rating", () => {
    const list = statBlockList(creatures);
    const lines = list.split("\n").slice(1);
    expect(creatures).toHaveLength(336);
    expect(lines).toHaveLength(336);
    for (const [i, c] of creatures.entries()) expect(lines[i]).toBe(`- ${c.name} (${c.type}, CR ${c.challenge.rating ?? "none"})`);
    expect(statBlockLine(creatures.find((c) => c.name === "Bandit")!)).toBe("- Bandit (Humanoid, CR 1/8)");
    expect(statBlockLine(creatures.find((c) => c.name === "Ogre")!)).toBe("- Ogre (Giant, CR 2)");
  });

  it("is told the rules, then the list, then who is here and only the newest of the story", () => {
    const prompt = buildFillPrompt(ask, creatures);
    expect(prompt.system.map((p) => p.label)).toEqual([FILL_RULES_LABEL, FILL_LIST_LABEL]);
    expect(prompt.system[0]!.text).toBe(FILL_RULES);
    // What is the same from press to press ends at the list, so it is re-read at the cheap rate.
    expect(prompt.system.map((p) => p.cache === true)).toEqual([false, true]);
    const text = prompt.messages[0]!.parts[0]!.text;
    expect(text).toContain("# The player's character\nMara Quist");
    expect(text).toContain("# In the scene already\nTobias Renn, Bandit");
    expect(text).toContain(`line ${12 - FILL_SEEN}`);
    expect(text).not.toContain(`line ${12 - FILL_SEEN - 1}\n`);
    expect(text).toContain("<player>\nline 11\n</player>");
    expect(text).toContain("<storyteller>\nline 10\n</storyteller>");
    expect(text.endsWith("Say which stat blocks to bring in, and how many of each.")).toBe(true);
  });

  it("says so when the player's character is alone, and shows the end of a very long message", () => {
    const long = `${"old ".repeat(FILL_TEXT)}the end of it`;
    const text = fillStory({ player: "Mara Quist", present: [], seen: [{ from: "story", text: long }] });
    expect(text).toContain("# In the scene already\nNobody else.");
    expect(text).toContain("the end of it\n</storyteller>");
    expect(text.length).toBeLessThan(FILL_TEXT + 400);
    expect(fillStory({ player: "", present: [], seen: [] })).toContain("Nothing yet.");
  });

  it("has rules that name the most that can be brought in, the shape of the answer, and only stat blocks the book has", () => {
    expect(FILL_RULES).toContain(`No more than ${OPPONENTS_MOST} in all.`);
    expect(FILL_RULES).toContain('{"opponents": [{"name": "a name from the list", "count": 2, "for": "the two men at the door"}]}');
    expect(FILL_RULES).toContain('With nobody to bring in: {"opponents": []}');
    // The stat blocks the rules use as examples are the book's own.
    for (const name of ["Bandit", "Tough", "Guard"]) expect(creatures.some((c) => c.name === name), name).toBe(true);
  });

  it("has rules that can be changed in Settings like every other prompt", () => {
    const listed = PROMPT_LIST.find((p) => p.id === "opponents");
    expect(listed?.theDefault).toBe(FILL_RULES);
    expect(listed?.name).toBe("The rules for opponents from the story");
  });
});

describe("reading the AI's answer", () => {
  it("keeps each stat block of the book's, with how many and who they stand for", () => {
    expect(read([{ name: "Bandit", count: 3, for: "the three toll men on the bridge" }, { name: "Ogre", count: 1, for: "their brute" }])).toEqual({
      list: [
        { id: "creature:bandit", name: "Bandit", challenge: { rating: "1/8", xp: 25 }, count: 3, why: "the three toll men on the bridge" },
        { id: "creature:ogre", name: "Ogre", challenge: { rating: "2", xp: 450 }, count: 1, why: "their brute" },
      ],
      missed: [],
      cut: false,
    });
  });

  it("reads every one of the book's stat blocks back as itself, however its name is cased", () => {
    for (const c of creatures) {
      for (const written of [c.name, c.name.toUpperCase(), c.name.toLowerCase().replace(/\u2019/g, "'")]) {
        const got = read([{ name: written, count: 1 }]);
        expect(got.missed, written).toEqual([]);
        expect(got.list.map((l) => l.id), written).toEqual([c.id]);
        expect(got.list[0]!.name).toBe(c.name);
      }
    }
  });

  it("reads a name written for many as the one stat block it is", () => {
    const ids = (name: string): string[] => read([{ name, count: 2 }]).list.map((l) => l.id);
    expect(ids("Bandits")).toEqual(["creature:bandit"]);
    expect(ids("giant rats")).toEqual(["creature:giant-rat"]);
    expect(ids("Wolves")).toEqual(["creature:wolf"]);
    expect(ids("Zombies")).toEqual(["creature:zombie"]);
    // A name that ends in s as the book writes it is itself.
    expect(ids("Swarm of Bats")).toEqual([creatures.find((c) => c.name === "Swarm of Bats")!.id]);
    expect(foldName("Will-o\u2019-Wisp")).toBe("will o' wisp");
    expect(ids("will-o'-wisp")).toEqual([creatures.find((c) => c.name === "Will-o\u2019-Wisp")!.id]);
  });

  it("leaves out a name that is no stat block of the book's, and tells it back", () => {
    const got = read([
      { name: "Bandit", count: 2 },
      { name: "Lantern Wight", count: 1, for: "the thing in the well" },
      { name: "lantern wight", count: 4 },
      { name: "Fireball", count: 1 },
      { name: "", count: 3 },
      { count: 3 },
      7,
    ]);
    expect(got.list.map((l) => [l.name, l.count])).toEqual([["Bandit", 2]]);
    expect(got.missed).toEqual(["Lantern Wight", "Fireball"]);
    // However many it gets wrong, only so many are told back.
    const many = read(Array.from({ length: FILL_MISSED + 4 }, (_, i) => ({ name: `Nothing ${i}`, count: 1 })));
    expect(many.missed).toHaveLength(FILL_MISSED);
  });

  it("makes one line of a stat block named twice, takes a missing count as 1, and leaves out a count below 1", () => {
    const got = read([
      { name: "Wolf", count: "2", for: "the pair at the gate" },
      { name: "Bandit" },
      { name: "wolf", count: 1.4, for: "one more behind" },
      { name: "Ogre", count: 0 },
      { name: "Guard", count: -2 },
      { name: "Tough", count: "many" },
      "Mage",
    ]);
    expect(got.list.map((l) => [l.name, l.count, l.why])).toEqual([
      ["Wolf", 3, "the pair at the gate"],
      ["Bandit", 1, ""],
      ["Tough", 1, ""],
      ["Mage", 1, ""],
    ]);
    expect(got.cut).toBe(false);
  });

  it("holds the whole to what can be brought in at once, and says that some were left out", () => {
    const got = read([
      { name: "Bandit", count: 8 },
      { name: "Wolf", count: 9 },
      { name: "Ogre", count: 1 },
    ]);
    expect(got.list.map((l) => [l.name, l.count])).toEqual([
      ["Bandit", 8],
      ["Wolf", OPPONENTS_MOST - 8],
    ]);
    expect(got.cut).toBe(true);
    expect(read([{ name: "Bandit", count: OPPONENTS_MOST }]).cut).toBe(false);
  });

  it("reads an answer that names nobody as nobody, and nothing at all out of one with no list", () => {
    expect(readFill('{"opponents": []}', creatures)).toEqual({ list: [], missed: [], cut: false });
    expect(readFill('{"opponents": [{"name": "Bandit", "count": 2,},]}', creatures)?.list).toHaveLength(1);
    expect(readFill("I see three bandits.", creatures)).toBeNull();
    expect(readFill('{"moves": []}', creatures)).toBeNull();
    expect(readFill('{"opponents": "three bandits"}', creatures)).toBeNull();
    expect(readFill("{not json}", creatures)).toBeNull();
  });

  it("keeps who they stand for to one short line", () => {
    const got = read([{ name: "Bandit", count: 1, for: `the  man\nat the door ${"x".repeat(400)}` }]);
    expect(got.list[0]!.why.startsWith("the man at the door x")).toBe(true);
    expect(got.list[0]!.why).toHaveLength(120);
  });
});

describe("what becomes of the panel's list", () => {
  const filled = (list: [string, number][], more: Partial<OpponentsFilled> = {}): OpponentsFilled => ({ ...read(list.map(([name, count]) => ({ name, count, for: `the ${name.toLowerCase()}s` }))), ...more });
  const byHand = (name: string, count: number): PickedOpponent => {
    const c = creatures.find((x) => x.name === name)!;
    return { id: c.id, name, challenge: { rating: c.challenge.rating!, xp: c.challenge.xp! }, count };
  };

  it("an empty list is filled, each line marked as from the story", () => {
    const got = withFilled([], filled([["Bandit", 3], ["Wolf", 1]]));
    expect(got.list.map((p) => [p.name, p.count, p.why])).toEqual([
      ["Bandit", 3, "the bandits"],
      ["Wolf", 1, "the wolfs"],
    ]);
    expect(got).toMatchObject({ kept: [], over: false });
  });

  it("asked again, what it filled in before is replaced, and what was picked by hand stays", () => {
    const first = withFilled([byHand("Ogre", 1)], filled([["Bandit", 3]]));
    expect(first.list.map((p) => p.name)).toEqual(["Ogre", "Bandit"]);
    const again = withFilled(first.list, filled([["Wolf", 2]]));
    expect(again.list.map((p) => [p.name, p.count])).toEqual([
      ["Ogre", 1],
      ["Wolf", 2],
    ]);
    // A stat block picked by hand is not filled in a second time, and is named as kept.
    const same = withFilled([byHand("Bandit", 1)], filled([["Bandit", 5], ["Wolf", 2]]));
    expect(same.list.map((p) => [p.name, p.count, p.why])).toEqual([
      ["Bandit", 1, undefined],
      ["Wolf", 2, "the wolfs"],
    ]);
    expect(same.kept).toEqual(["Bandit"]);
  });

  it("is held to what can be brought in at once, the hand's lines first", () => {
    const got = withFilled([byHand("Ogre", OPPONENTS_MOST - 2)], filled([["Bandit", 5], ["Wolf", 2]]));
    expect(got.list.map((p) => [p.name, p.count])).toEqual([
      ["Ogre", OPPONENTS_MOST - 2],
      ["Bandit", 2],
    ]);
    expect(got.over).toBe(true);
  });

  it("says in words what was filled in, kept, not found and left out", () => {
    const some = filled([["Bandit", 3]]);
    expect(filledWords(some, [], false)).toBe("Filled in from the latest of the story. Change a number or leave one out, then bring them in.");
    expect(filledWords({ list: [], missed: [], cut: false }, [], false)).toBe("The AI found nobody to fight in the latest of the story. Look a stat block up by name below.");
    expect(filledWords({ list: [], missed: ["Lantern Wight"], cut: false }, [], false)).toBe("The AI named Lantern Wight, which is no stat block of the rule book. Look for the nearest by name below.");
    expect(filledWords({ ...some, missed: ["Lantern Wight", "Well Thing"] }, [], false)).toBe(
      "Filled in from the latest of the story. Change a number or leave one out, then bring them in. The AI also named Lantern Wight and Well Thing, which are no stat blocks of the rule book. Look for the nearest by name below.",
    );
    expect(filledWords(some, ["Bandit"], false)).toBe("Bandit was on your list already and is left as you set it.");
    expect(filledWords(filled([["Bandit", 3], ["Wolf", 1], ["Ogre", 1]]), ["Bandit", "Wolf"], true)).toBe(
      `Filled in from the latest of the story. Change a number or leave one out, then bring them in. Bandit and Wolf were on your list already and are left as you set them. At most ${OPPONENTS_MOST} can be brought in at once, so some were left out.`,
    );
    expect(filledWords({ ...some, cut: true }, [], false)).toContain(`At most ${OPPONENTS_MOST} can be brought in at once`);
  });
});

describe("one press of the button, in a story", () => {
  let t: TestApp;
  let api: Hono;
  const fighter = (book.ofKind("class") as ClassEntry[]).find((c) => c.name === "Fighter")!;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  afterEach(() => t.cleanup());

  const sam = (): number => personId(t.world, "Sam Calloway");
  /** A world played the Full way, Sam a Fighter of level 1, alone in the scene, and one line said. */
  const ready = async (line: string): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheetFromClass(fighter, 1, null, null, { full: true }).sheet);
    const storyId = await startStory(t, []);
    t.play.send(t.world, storyId, { text: line, note: "" });
    await t.play.settled(t.world, storyId);
    return storyId;
  };
  const fill = (storyId: number): Promise<OpponentsFilled> => fillOpponents(t.app, t.play, t.world, storyId, book);
  async function call<T>(path: string): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, { method: "POST", headers: { host: "localhost:42070", "content-type": "application/json" }, body: "{}" });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("names the stat blocks the story calls for and how many, and brings nobody in", async () => {
    const storyId = await ready("Three bandits and a giant rat block the lane, and I draw my sword.");
    const people = t.world.listPeople().length;
    const lines = t.play.getState(t.world, storyId).messages.length;
    const got = await fill(storyId);
    expect(got.list.map((l) => [l.name, l.count, l.why])).toEqual(expect.arrayContaining([
      ["Bandit", 3, "three bandits"],
      ["Giant Rat", 1, "a giant rat"],
    ]));
    expect(got.list).toHaveLength(2);
    expect(got.list.find((l) => l.name === "Giant Rat")!.challenge).toEqual({ rating: "1/8", xp: 25 });
    expect(got).toMatchObject({ missed: [], cut: false });
    // Nothing was made, and nothing was written into the story.
    expect(t.world.listPeople()).toHaveLength(people);
    expect(t.play.getState(t.world, storyId).messages).toHaveLength(lines);
  });

  it("reads the plain plurals a story writes, and a longer name before a shorter one inside it", async () => {
    const storyId = await ready("Two wolves and two dire wolves come out of the dark, with three spies behind them.");
    const got = await fill(storyId);
    expect(got.list.map((l) => [l.name, l.count, l.why]).sort()).toEqual([
      ["Dire Wolf", 2, "two dire wolves"],
      ["Spy", 3, "three spies"],
      ["Wolf", 2, "two wolves"],
    ]);
  });

  it("tells the AI the story as the player has it, who is in the scene, and nothing else of the world", async () => {
    const storyId = await ready("Two wolves come out of the dark.");
    await fill(storyId);
    const heard = standinHeard.filter((h) => h.job === FILL_RULES_LABEL).at(-1)!;
    expect(heard.last).toContain("# The player's character\nSam Calloway");
    expect(heard.last).toContain("# In the scene already\nNobody else.");
    expect(heard.last).toContain("<player>\nTwo wolves come out of the dark.\n</player>");
    expect(heard.all).toContain("- Wolf (Beast, CR 1/4)");
    // What it was sent is what `fillAsk` reads off the play screen's own state, and no more.
    const ask = fillAsk(t.play, t.world, storyId);
    expect(ask.player).toBe("Sam Calloway");
    expect(ask.seen.at(-2)).toEqual({ from: "you", text: "Two wolves come out of the dark." });
    expect(heard.last).toBe(`${fillStory(ask)}\n\nSay which stat blocks to bring in, and how many of each.`);
    // Nobody of the world who is not in the scene is named to it.
    for (const p of t.world.listPeople()) if (p.id !== sam()) expect(heard.last, p.name).not.toContain(p.name);
  });

  it("counts the request on the story's Time and cost page, on a line of its own", async () => {
    const storyId = await ready("A bandit captain steps out with two bandits.");
    const before = listUses(t.world, storyId).filter((u) => u.body.job === "opponents").length;
    const got = await fill(storyId);
    // The longer name is read first: a bandit captain is not a Bandit.
    expect(got.list.map((l) => [l.name, l.count])).toEqual([
      ["Bandit Captain", 1],
      ["Bandit", 2],
    ]);
    const uses = listUses(t.world, storyId).filter((u) => u.body.job === "opponents");
    expect(uses).toHaveLength(before + 1);
    expect(uses.at(-1)!.body).toMatchObject({ ok: true });
    expect(usageRows(t.world, storyId).filter((r) => r.job === "opponents")).toHaveLength(1);
  });

  it("finds nobody where the story names nobody, and says which names are no stat block", async () => {
    const storyId = await ready("I put the kettle on and sit down.");
    expect(await fill(storyId)).toEqual({ list: [], missed: [], cut: false });
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-one-bad-note" });
    expect(await fill(storyId)).toEqual({ list: [], missed: ["Lantern Wight"], cut: false });
  });

  it("is refused in plain words when it cannot be done, and a failed request is counted as one that failed", async () => {
    const storyId = await ready("Three bandits block the lane.");
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-unreadable-notes" });
    await expect(fill(storyId)).rejects.toThrow("The AI wrote nothing that could be read. Nothing was filled in. Try again, or look the opponents up by name.");
    expect(listUses(t.world, storyId).filter((u) => u.body.job === "opponents").at(-1)!.body.ok).toBe(false);
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-refuses" });
    await expect(fill(storyId)).rejects.toThrow("The AI declined to read this part of the story. Nothing was filled in. Look the opponents up by name instead.");
    t.app.setNarrator({ ...t.app.getNarrator(), model: "" });
    await expect(fillOpponents(t.app, t.play, t.world, 9999, book)).rejects.toThrow("That story doesn't exist in this world.");
    // Only in a world played the Full way.
    setSetting(t.world, { mode: "light" });
    await expect(fill(storyId)).rejects.toThrow(/Full way/);
    setSetting(t.world, { mode: "full" });
    // Not while the narrator is writing.
    t.play.send(t.world, storyId, { text: "I step back.", note: "" });
    await expect(fill(storyId)).rejects.toThrow("The narrator is still writing. Wait for it to finish, or press Stop.");
    await t.play.settled(t.world, storyId);
    // With no AI set up at all.
    t.app.setNarrator({ ...t.app.getNarrator(), connectionId: null });
    await expect(fill(storyId)).rejects.toThrow("No AI is set up to read the story. Add a connection in Settings, or look the opponents up by name.");
  });

  it("answers at its address", async () => {
    const storyId = await ready("Two guards bar the door.");
    const path = `/api/worlds/${t.world.id}/stories/${storyId}/book/opponents/fill`;
    const got = await call<OpponentsFilled>(path);
    expect(got.status).toBe(200);
    expect(got.json.list.map((l) => [l.id, l.count])).toEqual([["creature:guard", 2]]);
    const none = await call<{ error: string }>(`/api/worlds/${t.world.id}/stories/9999/book/opponents/fill`);
    expect(none.status).toBe(404);
  });
});
