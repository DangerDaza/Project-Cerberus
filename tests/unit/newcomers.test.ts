import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getNewcomers, keepNewcomers, setNewcomers } from "../../src/server/newcomers/keeping.ts";
import { buildNewcomerPrompt, dealWant, looksLikeName, NEWCOMER_RULES, passagesOf, readNewcomer, shownIn, strangersIn, toKeep, WANTS, type Dealt } from "../../src/server/newcomers/newcomers.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

// People the narrator makes up, kept as people of the world. The names and
// passages here are made up for these tests.

const people = [{ name: "Hanne Lund" }, { name: "Piet Oduya" }];
const replies = [
  'The bell goes.\n\n[Mrs Okafor] "Morning, love."\n\n[Hanne Lund] "Morning."',
  '[The guard] "Papers."\n\n[Hanne] "Here."',
  '[Okafor] "Did you hear about the ferry?"\n\n[Voice on the radio] "All stations."',
  '[Dr Imre Vass] "Sit down."',
];

describe("finding newcomers", () => {
  it("tells a name from a role", () => {
    expect(looksLikeName("Mrs Okafor")).toBe(true);
    expect(looksLikeName("Dr Imre Vass")).toBe(true);
    expect(looksLikeName("The guard")).toBe(false);
    expect(looksLikeName("Voice on the radio")).toBe(false);
    expect(looksLikeName("a man in grey")).toBe(false);
    expect(looksLikeName("Someone Else Entirely Too Long")).toBe(false);
  });

  it("finds who speaks and is on nobody's list, counts two forms of a name as one, and leaves out the world's own people however they are written", () => {
    expect(strangersIn(replies, people)).toEqual([
      { name: "Mrs Okafor", spokeIn: [0, 2] },
      { name: "Dr Imre Vass", spokeIn: [3] },
    ]);
  });

  it("keeps only someone who has spoken in two replies", () => {
    expect(toKeep(replies, people).map((s) => s.name)).toEqual(["Mrs Okafor"]);
    expect(toKeep(replies.slice(0, 2), people)).toEqual([]);
  });

  it("gathers the passages a name is in, by any form of it", () => {
    expect(passagesOf(replies, "Mrs Okafor")).toEqual([replies[0], replies[2]]);
  });
});

describe("what a newcomer wants", () => {
  const world = [
    { id: 1, name: "Sam Player" },
    { id: 2, name: "Hanne Lund" },
    { id: 3, name: "Piet Oduya" },
  ];
  const fixed =
    (...rolls: number[]) =>
    (n: number): number =>
      (rolls.shift() ?? 0) % n;

  it("is dealt by dice: a kind of want, hung on someone of the world who is not the player's character", () => {
    const dealt = dealWant(world, { playerId: 1, presentIds: [1, 3] }, fixed(0, 0, 1))!;
    // In the room two times in three: the first roll picks the room, where only Piet is.
    expect(dealt.onName).toBe("Piet Oduya");
    expect(dealt.want).toBe(WANTS[1]!.id);
    expect(dealt.says).toBe("is owed something by Piet Oduya, and means to collect it");
    // The third time it is anyone in the world.
    expect(dealWant(world, { playerId: 1, presentIds: [1, 3] }, fixed(2, 0, 0))!.onName).toBe("Hanne Lund");
    for (let i = 0; i < 50; i++) expect(dealWant(world, { playerId: 1, presentIds: [] }, (n) => Math.floor(Math.random() * n))!.onId).not.toBe(1);
  });

  it("puts a name in as it is written, whatever signs it holds", () => {
    const dealt = dealWant([{ id: 2, name: "$& Co" }], { playerId: 1, presentIds: [] }, () => 0)!;
    expect(dealt.says).toBe("owes $& Co something they cannot easily pay, and wants it settled or forgotten");
  });

  it("is not dealt in a world with nobody to hang it on", () => {
    expect(dealWant([{ id: 1, name: "Sam Player" }], { playerId: 1, presentIds: [1] }, () => 0)).toBeNull();
  });

  it("every kind of want names the person it hangs on", () => {
    for (const w of WANTS) expect(w.says).toContain("{them}");
  });
});

describe("a newcomer's card", () => {
  const dealt: Dealt = { want: "owed", onId: 3, onName: "Piet Oduya", says: "is owed something by Piet Oduya, and means to collect it" };

  it("is asked for with the passages and the want the app decided", () => {
    const prompt = buildNewcomerPrompt({ name: "Mrs Okafor", passages: [replies[0]!], dealt, premise: "A ferry town." });
    expect(prompt.system[0]!.text).toBe(NEWCOMER_RULES);
    const text = prompt.messages[0]!.parts[0]!.text;
    expect(text).toContain("Mrs Okafor is owed something by Piet Oduya, and means to collect it.");
    expect(text).toContain("<passage>\nThe bell goes.");
    expect(PROMPT_LIST.find((p) => p.id === "newcomer")?.theDefault).toBe(NEWCOMER_RULES);
  });

  it("keeps a want that names who it was dealt on, and throws away one that drifted", () => {
    const good = readNewcomer('{"summary": "Keeps the shop.", "look": "", "voice": "Warm.", "want": "Piet still owes her for the winter coal.", "refuses": "Will not ask twice."}', dealt)!;
    expect(good.want).toContain("Piet");
    expect(good.refuses).toBe("Will not ask twice.");
    const drifted = readNewcomer('{"summary": "Keeps the shop.", "look": "", "voice": "Warm.", "want": "Wants a quiet life.", "refuses": "Will not move."}', dealt)!;
    expect(drifted.want).toBe("");
    expect(drifted.refuses).toBe("");
    expect(drifted.summary).toBe("Keeps the shop.");
    expect(readNewcomer("nothing", dealt)).toBeNull();
    // With the passages handed over, who they are and how they look must rest on words that are in one.
    const passages = ["Mrs Okafor stands in the doorway in a wet green coat.", '[Mrs Okafor] "Evening. I will not keep you."'];
    const card = (o: object): string => JSON.stringify({ voice: "Brief.", want: "", refuses: "", ...o });
    const shown = readNewcomer(card({ summary: "A caller at the door.", summaryFrom: "stands in the doorway", look: "A wet green coat.", lookFrom: "In a wet, green coat" }), dealt, passages)!;
    expect(shown.summary).toBe("A caller at the door.");
    expect(shown.look).toBe("A wet green coat.");
    const invented = readNewcomer(card({ summary: "A retired midwife of sixty.", summaryFrom: "retired midwife of sixty", look: "Grey hair in a bun.", lookFrom: "" }), dealt, passages)!;
    expect(invented.summary).toBe("");
    expect(invented.look).toBe("");
    expect(invented.voice).toBe("Brief.");
    // Two words are too few to bear anything out, and words from no passage bear out nothing.
    expect(shownIn(passages, "green coat")).toBe(false);
    expect(shownIn(passages, "a dry red coat")).toBe(false);
    expect(shownIn(passages, "I will not keep you")).toBe(true);
    expect(readNewcomer('{"summary": "", "voice": "", "want": ""}', dealt)).toBeNull();
  });
});

describe("keeping newcomers in a story", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
  });
  afterEach(() => t.cleanup());
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
    await t.play.newcomerWork;
  };
  const named = (name: string) => t.world.listPeople().find((p) => p.name === name);

  it("is on to begin with, and switched off a stranger stays a stranger", async () => {
    expect(getNewcomers(t.app)).toBe(true);
    setNewcomers(t.app, false);
    const storyId = await startStory(t);
    await say(storyId, "Mrs Okafor comes in.");
    await say(storyId, "Mrs Okafor comes in.");
    expect(named("Mrs Okafor")).toBeUndefined();
  });

  it("keeps someone who has spoken in two replies: a card from the story, a want hung on someone of the world, a place in the scene", async () => {
    setNewcomers(t.app, true);
    const storyId = await startStory(t);
    await say(storyId, "Mrs Okafor comes in.");
    expect(named("Mrs Okafor")).toBeUndefined();
    await say(storyId, "Mrs Okafor comes in.");
    const kept = named("Mrs Okafor")!;
    expect(kept.role).toBe("cast");
    expect(kept.look).toBe("A wet green coat.");
    expect(kept.voice).toBe("Brief and polite.");
    // The want hangs on someone of the world who is not the player's character.
    const others = t.world.listPeople().filter((p) => p.id !== kept.id && p.id !== personId(t.world, "Sam Calloway"));
    expect(others.some((p) => kept.want.includes(p.name))).toBe(true);
    expect(kept.want).not.toContain("Sam Calloway");
    expect(kept.privateNotes).toContain("kept by the app");
    // In the scene, and said so in the story.
    const state = t.play.getState(t.world, storyId);
    expect(state.cast.find((c) => c.personId === kept.id)?.present).toBe(true);
    expect(state.messages.some((m) => m.text === "Mrs Okafor is now one of this world's people, and is in the scene.")).toBe(true);
    // Not kept twice.
    await say(storyId, "Mrs Okafor comes in.");
    expect(t.world.listPeople().filter((p) => p.name === "Mrs Okafor")).toHaveLength(1);
  });

  it("keeps the card and drops the want when the AI's want names nobody it was dealt", async () => {
    setNewcomers(t.app, true);
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-drifting-want" });
    const storyId = await startStory(t);
    await say(storyId, "Mrs Okafor comes in.");
    await say(storyId, "Mrs Okafor comes in.");
    const kept = named("Mrs Okafor")!;
    expect(kept.summary).toContain("Mrs Okafor");
    expect(kept.want).toBe("");
    expect(kept.refuses).toBe("");
  });

  it("leaves a stranger alone after two answers that could not be read, and the story goes on", async () => {
    setNewcomers(t.app, true);
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-unreadable-notes" });
    const storyId = await startStory(t);
    for (let i = 0; i < 4; i++) await say(storyId, "Mrs Okafor comes in.");
    expect(named("Mrs Okafor")).toBeUndefined();
    expect(t.world.getMeta("newcomer.tries.mrs okafor")).toBe("2");
  });

  it("does not make again someone the player deleted, so putting them back leaves one of them", async () => {
    setNewcomers(t.app, true);
    const storyId = await startStory(t);
    await say(storyId, "Mrs Okafor comes in.");
    await say(storyId, "Mrs Okafor comes in.");
    const kept = named("Mrs Okafor")!;
    t.world.setDeleted("people", kept.id, true);
    expect(named("Mrs Okafor")).toBeUndefined();
    // The story still has her speaking in two replies, and now a third.
    await say(storyId, "Mrs Okafor comes in.");
    expect(named("Mrs Okafor")).toBeUndefined();
    expect(t.world.listDeleted().people.map((p) => p.name)).toEqual(["Mrs Okafor"]);
    t.world.setDeleted("people", kept.id, false);
    expect(t.world.listPeople().filter((p) => p.name === "Mrs Okafor")).toHaveLength(1);
  });

  it("keeps nobody a second time when asked again for the same reply", async () => {
    setNewcomers(t.app, true);
    const storyId = await startStory(t);
    await say(storyId, "Mrs Okafor comes in.");
    await say(storyId, "Mrs Okafor comes in.");
    expect(await keepNewcomers(t.app, t.world, storyId)).toEqual([]);
  });
});
