// Who a reply is about, and how much of the story goes with it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { watchRequests } from "../../src/server/ai/connect.ts";
import type { AiRequest } from "../../src/server/ai/types.ts";
import { cutStory, leaving, tokensIn, type CutInput } from "../../src/server/narrator/buffer.ts";
import { inFocus, lastNamed } from "../../src/server/narrator/focus.ts";
import { contextFrom, USUAL_CONTEXT } from "../../src/shared/context.ts";
import type { MessageRow } from "../../src/server/db/worlddb.ts";
import type { Fact, Scene } from "../../src/shared/types.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("who a reply is about", () => {
  const present = [
    { id: 1, name: "Hope Arden" },
    { id: 2, name: "Old Perrin" },
    { id: 3, name: "Captain Ilse Marr" },
    { id: 4, name: "Tobin Marl" },
    { id: 5, name: "Wen" },
  ];
  const moment = { present, said: "", happens: "", replies: [] as string[] };

  it("is whoever the player named, then whoever a head's note is about, then whoever acted last", () => {
    const m = { ...moment, said: "I turn to Perrin.", happens: "Wen has sold the horses.", replies: ['[Tobin Marl] "No." Ilse laughs.', "[Hope Arden] \"Yes.\""] };
    expect(inFocus(m, 5)).toEqual([2, 5, 3, 4, 1]);
    expect(inFocus(m, 2)).toEqual([2, 5]);
  });

  it("gives places left over to the others who are here", () => {
    expect(inFocus({ ...moment, said: "I ask Tobin." }, 3)).toEqual([4, 1, 2]);
    expect(inFocus(moment, 12)).toEqual([1, 2, 3, 4, 5]);
  });

  it("looks two replies back and no further", () => {
    expect(inFocus({ ...moment, replies: ["Rain.", "Rain.", "Wen coughs."] }, 1)).toEqual([1]);
  });

  it("knows a name by its capital, whole, and never by a title", () => {
    expect(lastNamed("I hope so.", "Hope Arden")).toBe(-1);
    expect(lastNamed("The Captain nods.", "Captain Ilse Marr")).toBe(-1);
    expect(lastNamed("Marrow soup.", "Captain Ilse Marr")).toBe(-1);
    expect(lastNamed("Ilse and Marr's boat", "Captain Ilse Marr")).toBe(9);
  });
});

describe("where the word-for-word part begins", () => {
  const message = (id: number, scene: number, role: MessageRow["role"] = id % 2 === 1 ? "player" : "narrator"): MessageRow => ({ id, scene_id: scene, role, text: `m${id}`, kind: "", data: null, turn_id: id }) as unknown as MessageRow;
  const fact = (id: number, messageId: number, more: Partial<Fact> = {}): Fact => ({ id, text: `Fact ${id}.`, ended: null, saidById: null, knowerIds: [7, 8], source: { messageId, storyId: 1 }, ...more }) as unknown as Fact;
  const scenes = [{ id: 1, seq: 1, status: "ended" }, { id: 2, seq: 2, status: "open" }] as unknown as Scene[];
  const input = (over: Partial<CutInput>): CutInput => ({ history: [], scenes, accounts: new Map(), tails: new Map(), accountOf: () => "", facts: [], nameOf: (id) => `P${id}`, leave: 0, ...over });

  it("moves ten at a time, and never leaves fewer than were asked for", () => {
    expect([10, 20, 29, 30, 39, 40].map((n) => leaving(n, 20))).toEqual([0, 0, 0, 10, 10, 20]);
    expect(leaving(500, 0)).toBe(0);
  });

  it("tells the earlier part of an open scene by its notes, and leaves out what stopped being true", () => {
    const history = Array.from({ length: 30 }, (_, i) => message(i + 1, 2));
    const cut = cutStory(input({ history, leave: 10, facts: [fact(2, 4, { knowerIds: [7] }), fact(1, 1), fact(3, 5, { ended: {} as Fact["ended"] }), fact(4, 6, { saidById: 8 }), fact(5, 20)] }));
    expect(cut.earlier.get(2)).toEqual({ through: 10, text: "- Fact 1.\n- Fact 2. (Only P7 knows this.)\n- Fact 4. (P8's word, not something the story has shown.)" });
    expect(cut.left).toBe(10);
    expect(cut.unseen.size).toBe(0);
  });

  it("never falls between a line and the reply to it", () => {
    const history = Array.from({ length: 31 }, (_, i) => message(i + 1, 2, i % 2 === 0 ? "narrator" : "player"));
    expect(cutStory(input({ history, leave: 10, facts: [fact(1, 1)] })).earlier.get(2)!.through).toBe(11);
  });

  it("tells a finished scene by its account, and lets memory bring up what it held", () => {
    const history = [...Array.from({ length: 14 }, (_, i) => message(i + 1, 1)), ...Array.from({ length: 16 }, (_, i) => message(i + 15, 2))];
    const cut = cutStory(input({ history, leave: 10, accountOf: () => "They met.", facts: [fact(1, 1)] }));
    expect(cut.accounts.get(1)).toBe("They met.");
    expect(cut.tails.get(1)).toBe(4);
    expect(cut.earlier.size).toBe(0);
    expect(cut.unseen).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
  });

  it("keeps what nothing stands in for, unless there is no room", () => {
    const history = Array.from({ length: 30 }, (_, i) => message(i + 1, 2));
    expect(cutStory(input({ history, leave: 10 }))).toMatchObject({ left: 0 });
    const forced = cutStory(input({ history, leave: 500, forced: true }));
    expect(forced.left).toBe(24);
    expect(forced.earlier.get(2)!.text).toBe("");
  });

  it("reads its limits out of whatever was saved", () => {
    expect(contextFrom({})).toEqual(USUAL_CONTEXT);
    expect(contextFrom({ focusMost: 0, keepMessages: 0, mostTokens: -1 })).toEqual({ focusMost: 1, keepMessages: 0, mostTokens: 0 });
    expect(contextFrom({ focusMost: 99, keepMessages: 3, mostTokens: "x" })).toEqual({ focusMost: 12, keepMessages: 10, mostTokens: USUAL_CONTEXT.mostTokens });
  });
});

describe("what the narrator is sent", () => {
  let t: TestApp;
  let storyId: number;
  let asked: AiRequest["prompt"][];
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    asked = [];
    watchRequests((req) => {
      if (req.prompt.system[0]?.label === "The narrator's rules") asked.push(req.prompt);
    });
    storyId = await startStory(t);
  });
  afterEach(() => {
    watchRequests(null);
    t.cleanup();
  });
  const say = async (text: string): Promise<AiRequest["prompt"]> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
    return asked.at(-1)!;
  };
  const parts = (p: AiRequest["prompt"]) => [...p.system, ...p.messages.flatMap((m) => m.parts)];
  const part = (p: AiRequest["prompt"], label: string): string => parts(p).find((x) => x.label === label)?.text ?? "";

  it("has every card at the start while they are few, and the cards of those in focus once they are many", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), focusMost: 1 });
    const few = await say("I put the kettle on.");
    expect(part(few, "The cast")).toContain("## Sarah");
    expect(part(few, "Who matters now")).toBe("");
    const walter = t.world.getPerson(personId(t.world, "Walter Brask"))!;
    t.play.setCast(t.world, storyId, { personId: walter.id, present: true, state: "" });
    const many = await say("I look at Walter.");
    expect(part(many, "The cast")).not.toContain("## Sarah");
    expect(part(many, "The cast")).toMatch(/^- Sarah: /m);
    expect(part(many, "The cast")).toMatch(/^- Walter Brask: /m);
    expect(part(many, "Who matters now")).toContain("## Walter Brask");
    expect(part(many, "Who matters now")).not.toContain("## Sarah");
    const next = await say("I smile at Sarah.");
    expect(part(next, "The cast")).toBe(part(many, "The cast"));
    expect(part(next, "Who matters now")).toContain("## Sarah");
    expect(parts(next).filter((p) => p.cache)).toHaveLength(3);
  });

  it("tells the beginning of a long scene by its notes, and starts the same way for ten messages on", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), keepMessages: 10 });
    const starts: string[] = [];
    let last = asked.at(-1)!;
    for (let i = 1; i <= 15; i++) {
      last = await say(`The ${i}th jar is full of buttons.`);
      starts.push(part(last, "Earlier in this scene"));
    }
    expect(starts[0]).toBe("");
    expect(starts.at(-1)).toContain("- The 1th jar is full of buttons.");
    const sent = parts(last).filter((p) => p.label === "Player").map((p) => p.text);
    expect(sent.length).toBeGreaterThanOrEqual(5);
    expect(sent).not.toContain("The 1th jar is full of buttons.");
    expect(sent.at(-1)).toBe("The 15th jar is full of buttons.");
    expect(part(last, "Opening")).toBe("");
    expect(new Set(starts).size).toBeLessThanOrEqual(4);
    expect(parts(last).filter((p) => p.cache).map((p) => p.label)).toContain("Earlier in this scene");
    expect(parts(last).filter((p) => p.cache)).toHaveLength(3);
    // What stands there in short is not recalled a second time.
    expect(part(last, "From memory")).not.toContain("The 1th jar");
  });

  it("keeps a request inside its size, oldest messages first", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), keepMessages: 0 });
    for (let i = 1; i <= 14; i++) await say(`Line ${i}. ${"The clock ticks. ".repeat(80)}`);
    const size = (p: AiRequest["prompt"]): number => tokensIn(parts(p).reduce((n, x) => n + x.text.length, 0));
    const whole = size(asked.at(-1)!);
    expect(part(asked.at(-1)!, "Earlier in this scene")).toBe("");
    t.app.setNarrator({ ...t.app.getNarrator(), mostTokens: 8000 });
    const less = await say("And now?");
    expect(whole).toBeGreaterThan(8000);
    expect(size(less)).toBeLessThan(whole);
    expect(parts(less).filter((p) => p.label === "Player").at(-1)!.text).toBe("And now?");
    expect(part(less, "Earlier in this scene")).not.toBe("");
  });
});
