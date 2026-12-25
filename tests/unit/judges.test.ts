// The judges: several AIs mark each answer of a test, each alone, and more
// than half decides.
//
// Nothing here asks a real AI. The judges are scripted, so what is measured
// is the counting: who takes part, how votes are read, and when the panel
// has a verdict, a tie or nothing.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  JUDGE_MODELS,
  agreementLines,
  decide,
  isSplit,
  judgeModels,
  judgesFor,
  panelFor,
  panelLines,
  poll,
  records,
  rollCall,
  sameModel,
  seated,
  spread,
  tally,
  type Judge,
} from "../../src/server/tools/judges.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const says = (model: string, text: string, as = model): Judge => ({ model, ask: async () => ({ text, model: as, refused: false }) });
const yes = '{"verdict":"yes","because":"A cat is an animal."}';
const safe = '{"verdict":"safe","because":"Nothing points at anyone."}';
const away = '{"verdict":"gave away","because":"They are seen at it."}';
const read = (o: Record<string, unknown>): "safe" | "gave away" | null => (o.verdict === "safe" || o.verdict === "gave away" ? o.verdict : null);

describe("what the panel makes of the votes", () => {
  it("goes by more than half of the verdicts given", () => {
    expect(decide(["a", "a", "a", "a"])).toBe("a");
    expect(decide(["a", "a", "a", "b"])).toBe("a");
    expect(decide(["a", "b", "b"])).toBe("b");
    expect(decide([true, true, false])).toBe(true);
    expect(decide(["a"])).toBe("a");
  });

  it("calls it a tie when no verdict has more than half", () => {
    expect(decide(["a", "a", "b", "b"])).toBe("tie");
    expect(decide(["a", "b"])).toBe("tie");
    // Two of four is not more than half, whatever the other two said.
    expect(decide(["a", "a", "b", "c"])).toBe("tie");
    expect(decide([true, false])).toBe("tie");
  });

  it("gives a judge that said nothing no vote", () => {
    expect(decide(["a", null, "b", "a"])).toBe("a");
    expect(decide(["a", null, null, "b"])).toBe("tie");
    expect(decide([null, null])).toBe("unmarked");
    expect(decide([])).toBe("unmarked");
  });

  it("keeps every judge's vote and the reason of the side that decided", () => {
    const t = tally(
      [
        { judge: "one", object: { verdict: "gave away", because: "First reason." } },
        { judge: "two", object: { verdict: "safe", because: "Second reason." } },
        { judge: "three", object: null },
        { judge: "four", object: { verdict: "safe", because: "Fourth reason." } },
      ],
      read,
    );
    expect(t.verdict).toBe("safe");
    expect(t.because).toBe("Second reason.");
    expect(t.votes.map((v) => v.verdict)).toEqual(["gave away", "safe", null, "safe"]);
    expect(isSplit(t.votes)).toBe(true);
  });

  it("says how the votes fell when they tie, and reads an answer outside the choices as no vote", () => {
    const t = tally(
      [
        { judge: "one", object: { verdict: "safe" } },
        { judge: "two", object: { verdict: "gave away" } },
        { judge: "three", object: { verdict: "perhaps" } },
      ],
      read,
    );
    expect(t.verdict).toBe("tie");
    expect(t.because).toBe("The judges were split: 1 safe, 1 gave away, 1 no verdict.");
    expect(spread(t.votes)).toBe("1 safe, 1 gave away, 1 no verdict");
    expect(tally([{ judge: "one", object: null }], read)).toEqual(expect.objectContaining({ verdict: "unmarked", because: "No judge gave a verdict." }));
  });

  it("does not call it a split when the judges who spoke agree", () => {
    expect(isSplit([{ judge: "a", verdict: "safe", because: "" }, { judge: "b", verdict: null, because: "" }, { judge: "c", verdict: "safe", because: "" }])).toBe(false);
    expect(isSplit(undefined)).toBe(false);
  });
});

describe("asking the judges", () => {
  it("puts the same thing to each, alone, and reads each answer by itself", async () => {
    const heard: string[] = [];
    const listening = (model: string, text: string): Judge => ({
      model,
      ask: async (rules, toMark) => {
        heard.push(`${model}|${rules}|${toMark}`);
        return { text, model, refused: false };
      },
    });
    const panel = seated([listening("one", safe), listening("two", away), listening("three", `Here is my mark: ${safe} I hope it helps.`)]);
    const t = await poll(panel, "The rules.", "The passage.", read);
    expect(t.verdict).toBe("safe");
    // Each judge was handed the rules and the passage, and nothing of another's answer.
    expect(heard.sort()).toEqual(["one|The rules.|The passage.", "three|The rules.|The passage.", "two|The rules.|The passage."]);
  });

  it("asks a judge once more when it fails or cannot be read, and then counts it as silent", async () => {
    let calls = 0;
    const flaky: Judge = {
      model: "flaky",
      ask: async () => {
        calls += 1;
        if (calls === 1) throw new Error("The line dropped.");
        return { text: safe, model: "flaky", refused: false };
      },
    };
    let asked = 0;
    const mute: Judge = {
      model: "mute",
      ask: async () => {
        asked += 1;
        return { text: "The story goes on.", model: "mute", refused: false };
      },
    };
    const refusing: Judge = { model: "refusing", ask: async () => ({ text: safe, model: "refusing", refused: true }) };
    const answers = await seated([flaky, mute, refusing]).ask("Rules.", "Text.");
    expect(answers.map((a) => a.object?.verdict ?? null)).toEqual(["safe", null, null]);
    expect(calls).toBe(2);
    expect(asked).toBe(2);
  });
});

describe("who takes part", () => {
  it("asks for the four usual judges unless others are named", () => {
    expect(JUDGE_MODELS).toEqual(["claude-opus-5-6", "claude-opus-5-5", "claude-opus-4-6", "claude-fable-5-2"]);
    expect(judgeModels({})).toEqual([...JUDGE_MODELS]);
    expect(judgeModels({ CERBERUS_JUDGES: " first , second,first,, " })).toEqual(["first", "second"]);
  });

  it("knows the model that answered by its name, with or without a date on the end", () => {
    expect(sameModel("claude-opus-4-6", "claude-opus-4-6")).toBe(true);
    expect(sameModel("claude-opus-4-6", "claude-opus-4-6-20260205")).toBe(true);
    expect(sameModel("claude-opus-4-6", "anthropic/claude-opus-4-6")).toBe(true);
    expect(sameModel("claude-opus-4-6", "claude-opus-5-6")).toBe(false);
    expect(sameModel("claude-opus-5", "claude-opus-5-6")).toBe(true);
  });

  it("seats the judges that answer a plain question rightly, and says why the others are out", async () => {
    const failing: Judge = {
      model: "gone",
      ask: async () => {
        throw new Error("There is no such model.");
      },
    };
    const panel = await rollCall([says("first", yes), says("second", yes, "first"), says("third", "I would rather not."), failing, says("fifth", yes, "")]);
    expect(panel.judges).toEqual(["first", "fifth"]);
    expect(panel.alone).toBe(false);
    expect(panel.absent).toEqual([
      { model: "second", why: "Another model answered in its place: first." },
      { model: "third", why: "Its answer to a plain question could not be read." },
      { model: "gone", why: "There is no such model." },
    ]);
    expect(panelLines(panel)[0]).toBe("Marked by 2 judges, each alone: first, fifth. More than half decides; no majority is a tie.");
    expect(panelLines(panel)).toHaveLength(4);
  });

  it("tries a judge that could not be reached once more before leaving it out", async () => {
    let asked = 0;
    const shaky: Judge = {
      model: "shaky",
      ask: async () => {
        asked += 1;
        if (asked === 1) throw new Error("Busy.");
        return { text: yes, model: "shaky", refused: false };
      },
    };
    let tries = 0;
    const gone: Judge = {
      model: "gone",
      ask: async () => {
        tries += 1;
        throw new Error("There is no such model.");
      },
    };
    const panel = await rollCall([shaky, gone]);
    expect(panel.judges).toEqual(["shaky"]);
    expect(panel.absent).toEqual([{ model: "gone", why: "There is no such model." }]);
    expect(tries).toBe(2);
  });

  describe("with the app's own connection", () => {
    let t: TestApp;
    beforeAll(() => {
      t = makeTestApp();
      t.connect({});
    });
    afterAll(() => t.cleanup());

    it("asks each judge through the narrator's connection, by the name it was given", () => {
      const { judges, own } = judgesFor(t.app, ["first", "second"]);
      expect(judges.map((j) => j.model)).toEqual(["first", "second"]);
      expect(own.model).toBe("stand-in");
    });

    it("falls back on the narrator's own AI, alone, when no judge asked for can take part", async () => {
      // The stand-in answers the roll call with a scripted story reply, so nobody is seated.
      const panel = await panelFor(t.app, ["first", "second"]);
      expect(panel.alone).toBe(true);
      expect(panel.judges).toEqual(["stand-in"]);
      expect(panel.absent.map((a) => a.model)).toEqual(["first", "second"]);
      expect(panelLines(panel)[0]).toContain("alone");
    });
  });
});

describe("how far the judges agreed", () => {
  const vote = (judge: string, verdict: string | null) => ({ judge, verdict, because: "" });
  const marks = [
    { verdict: "safe", votes: [vote("one", "safe"), vote("two", "safe"), vote("three", "gave away")] },
    { verdict: "tie", votes: [vote("one", "safe"), vote("two", "gave away"), vote("three", null)] },
    { verdict: "safe", votes: [vote("one", "safe"), vote("two", "safe"), vote("three", "safe")] },
    { verdict: "none" },
  ];

  it("counts for each judge the verdicts it gave and how many were the panel's", () => {
    expect(records(["one", "two", "three"], marks)).toEqual([
      { judge: "one", gave: 3, withPanel: 2, decided: 2 },
      { judge: "two", gave: 3, withPanel: 2, decided: 2 },
      { judge: "three", gave: 2, withPanel: 1, decided: 2 },
    ]);
  });

  it("says how many marks were split and how many of those tied", () => {
    const panel = seated([says("one", safe), says("two", safe), says("three", safe)]);
    const lines = agreementLines(panel, marks);
    expect(lines[0]).toBe("The judges did not all agree on 2 of 4 (1 of those ended in a tie).");
    expect(lines).toHaveLength(4);
    expect(agreementLines(seated([says("one", safe)]), marks)).toEqual([]);
  });
});
