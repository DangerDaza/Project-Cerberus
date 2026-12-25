import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getFresh, setFresh, stockOf, wornOf } from "../../src/server/fresh/freshening.ts";
import { afterReply, buildStockPrompt, deal, emptyStock, freshPart, MOMENTS, nextWay, readStock, readStockAnswer, STOCK_RULES, used, WAYS_EACH, type Stock } from "../../src/server/fresh/stock.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

// Fresh material: each person's own ways of showing a moment, dealt least
// recently used first, and worn phrases cut from the copy the narrator rereads.
// The people and ways here are made up for these tests.

const stockOfThree = (): Stock => {
  const s = emptyStock();
  s.uneasy = ["Winds the brass whistle cord round two fingers.", "Counts the ledger pages without reading them.", "Checks the lantern wick that was trimmed an hour ago."].map((text) => ({ text, back: 0, offered: 0 }));
  s.angry = [{ text: "Stacks the enamel mugs louder than they need.", back: 0, offered: 0 }];
  return s;
};

describe("a person's own ways", () => {
  it("deals the way that has waited longest, the first written among equals", () => {
    const s = stockOfThree();
    expect(nextWay(s.uneasy)!.text).toContain("whistle");
    s.uneasy[0]!.back = 1;
    expect(nextWay(s.uneasy)!.text).toContain("ledger");
    expect(nextWay([])).toBeNull();
  });

  it("deals one for each kind of moment a person has ways for, and nothing for someone with no stock", () => {
    const dealt = deal([
      { id: 1, name: "Hanne Lund", stock: stockOfThree() },
      { id: 2, name: "Piet Oduya", stock: null },
    ]);
    expect(dealt).toHaveLength(1);
    expect(dealt[0]!.ways.map((w) => w.moment)).toEqual(["uneasy", "angry"]);
    const part = freshPart(dealt);
    expect(part).toContain("Hanne Lund\n- uneasy or on edge: Winds the brass whistle cord round two fingers.");
    expect(part).toContain("never bend the scene to fit one in");
    expect(freshPart([])).toBe("");
  });

  it("knows a way was used from its telling words, however the narrator bent them", () => {
    expect(used("Winds the brass whistle cord round two fingers.", "She has the whistle's cord wound tight around her fingers again.")).toBe(true);
    expect(used("Winds the brass whistle cord round two fingers.", "She looks at the door.")).toBe(false);
  });

  it("puts a used way to the back, and one passed over three times", () => {
    const dealt = deal([{ id: 1, name: "Hanne Lund", stock: stockOfThree() }])[0]!.ways;
    const usedIt = afterReply(stockOfThree(), dealt, "The whistle cord goes round her fingers.");
    expect(nextWay(usedIt.uneasy)!.text).toContain("ledger");
    // Passed over: still first, twice; the third time it gives way.
    let s = stockOfThree();
    for (let i = 0; i < 2; i++) {
      s = afterReply(s, deal([{ id: 1, name: "Hanne Lund", stock: s }])[0]!.ways, "Nothing of the kind.");
      expect(nextWay(s.uneasy)!.text).toContain("whistle");
    }
    s = afterReply(s, deal([{ id: 1, name: "Hanne Lund", stock: s }])[0]!.ways, "Nothing of the kind.");
    expect(nextWay(s.uneasy)!.text).toContain("ledger");
    // And it comes round again once the others have had their turn.
    s.uneasy[1]!.back = 5;
    s.uneasy[2]!.back = 6;
    expect(nextWay(s.uneasy)!.text).toContain("whistle");
  });

  it("is kept and read back, and what is not a stock reads as none", () => {
    expect(readStock(JSON.stringify(stockOfThree()))!.uneasy).toHaveLength(3);
    expect(readStock("")).toBeNull();
    expect(readStock("{broken")).toBeNull();
    expect(readStock('{"uneasy": [{"text": "  "}]}')).toBeNull();
  });

  it("is asked for with only what the narrator's card of them holds", () => {
    const prompt = buildStockPrompt({ name: "Hanne Lund", summary: "Keeps the ferry office.", look: "", voice: "Dry.", sampleLines: "", want: "", refuses: "", notes: "" });
    expect(prompt.system[0]!.text).toBe(STOCK_RULES);
    const text = prompt.messages[0]!.parts[0]!.text;
    expect(text).toContain("Name: Hanne Lund\nWho: Keeps the ferry office.\nVoice: Dry.");
    expect(text).not.toContain("Look:");
    expect(PROMPT_LIST.find((p) => p.id === "stock")?.theDefault).toBe(STOCK_RULES);
  });

  it("is read out of an answer, and an answer with too little in it is none", () => {
    const answer = `Here:\n${JSON.stringify(Object.fromEntries(MOMENTS.map((m) => [m.id, ["1. Does a thing.", "Does a thing.", "Does another.", "A third.", "A fourth.", "A fifth."]])))}`;
    const stock = readStockAnswer(answer)!;
    expect(stock.uneasy.map((w) => w.text)).toEqual(["Does a thing.", "Does another.", "A third.", "A fourth."]);
    expect(stock.uneasy).toHaveLength(WAYS_EACH);
    expect(readStockAnswer('{"uneasy": ["One."], "angry": ["Two."]}')).toBeNull();
    expect(readStockAnswer("nothing")).toBeNull();
  });
});

describe("fresh material in a story", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
  });
  afterEach(() => t.cleanup());

  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
    await t.play.freshWork;
  };
  const lastPrompt = (storyId: number) => {
    const last = t.play
      .getState(t.world, storyId)
      .messages.filter((m) => m.role === "narrator")
      .at(-1)!;
    return t.play.promptView(t.world, storyId, last.id, last.variant!.id);
  };
  const told = (storyId: number): string =>
    lastPrompt(storyId)
      .messages.flatMap((m) => m.parts)
      .filter((p) => p.label === "Narrator")
      .map((p) => p.text)
      .join("\n");

  it("is off to begin with: nothing is cut, nothing is dealt, nothing is asked", async () => {
    expect(getFresh(t.app)).toEqual({ trim: false, stock: false });
    const storyId = await startStory(t);
    for (const line of ["One.", "Two.", "Three.", "Four."]) await say(storyId, line);
    expect(wornOf(t.world, storyId)).toEqual([]);
    expect(told(storyId)).toContain("Stand-in narrator: scripted text, no AI.");
    expect(
      lastPrompt(storyId)
        .messages.flatMap((m) => m.parts)
        .some((p) => p.label === "Fresh material"),
    ).toBe(false);
    expect(stockOf(t.world, personId(t.world, "Nine Coins"))).toBeNull();
  });

  it("cuts what the narrator has worn out from the copy it rereads, and leaves the story as it was written", async () => {
    setFresh(t.app, { trim: true });
    const storyId = await startStory(t);
    for (const line of ["One.", "Two.", "Three.", "Four."]) await say(storyId, line);
    const worn = wornOf(t.world, storyId);
    expect(worn.length).toBeGreaterThan(0);
    expect(worn).toContain("stand in narrator");
    expect(told(storyId)).not.toContain("Stand-in narrator");
    // The story the player reads still has every word.
    const shown = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator");
    expect(shown.every((m) => m.text.includes("Stand-in narrator: scripted text, no AI."))).toBe(true);
    // What someone said is never cut.
    expect(told(storyId)).toContain("[Nine Coins]");
  });

  it("has a person's ways written after a reply, deals them before the next, and puts a used one to the back", async () => {
    setFresh(t.app, { stock: true });
    const storyId = await startStory(t);
    const nine = personId(t.world, "Nine Coins");
    await t.play.freshWork;
    expect(stockOf(t.world, nine)!.uneasy).toHaveLength(WAYS_EACH);
    // The player's own character never gets ways.
    expect(stockOf(t.world, personId(t.world, "Sam Calloway"))).toBeNull();

    const first = nextWay(stockOf(t.world, nine)!.uneasy)!.text;
    await say(storyId, "Show how they are.");
    const fresh = lastPrompt(storyId)
      .messages.flatMap((m) => m.parts)
      .find((p) => p.label === "Fresh material")!;
    expect(fresh.text).toContain(`Nine Coins\n- uneasy or on edge: ${first}`);
    // It was used in the reply, so another is dealt next.
    expect(nextWay(stockOf(t.world, nine)!.uneasy)!.text).not.toBe(first);
    // The other kinds were dealt and passed over: still first in line, counted once.
    expect(stockOf(t.world, nine)!.angry[0]!.offered).toBe(1);
  });

  it("carries on without ways when the AI's answer cannot be read, and stops asking after three tries", async () => {
    setFresh(t.app, { stock: true });
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-unreadable-notes" });
    const storyId = await startStory(t);
    for (const line of ["One.", "Two.", "Three.", "Four."]) await say(storyId, line);
    const nine = personId(t.world, "Nine Coins");
    expect(stockOf(t.world, nine)).toBeNull();
    expect(t.world.getMeta(`fresh.tries.${nine}`)).toBe("3");
    expect(t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator")).toHaveLength(5);
  });
});
