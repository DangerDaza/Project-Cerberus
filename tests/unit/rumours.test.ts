// What is going round: a rumour is a record of who has heard which telling
// and from whom, with what is really so beside it. Dice move it, an AI only
// words a bent telling, and the narrator is never told whether it is so.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RumourInput } from "../../src/shared/rules.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { setCovers } from "../../src/server/rules/covers.ts";
import { acceptBend, addRumour, listRumours, passOn, removeRumour, toRumour, updateRumour, type BendAsk, type RumourState } from "../../src/server/rules/rumours.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const ABOUT = "ABOUT-R what happened to the hives on the green";
const TEXT = "TEXT-R the hives on the green were poisoned in the night";
const TRUTH = "TRUTH-R the hives died of damp and nobody touched them";

describe("a bent telling", () => {
  const ask: BendAsk = { about: "what happened to the hives on the green", text: "The hives on the green were poisoned in the night.", bend: "bigger", blame: "" };

  it("is refused when it is the same telling again", () => {
    expect(acceptBend(ask, "the hives on the green were poisoned in the night")).toBeNull();
    expect(acceptBend(ask, "")).toBeNull();
    expect(acceptBend(ask, null)).toBeNull();
  });

  it("is refused when it is no longer about the same thing", () => {
    expect(acceptBend(ask, "The baker has run off with the takings.")).toBeNull();
    expect(acceptBend(ask, "Every hive on the green was poisoned, and the orchard ones too.")).toBe("Every hive on the green was poisoned, and the orchard ones too.");
  });

  it("must name the one the dice picked when it lays blame", () => {
    const blame: BendAsk = { ...ask, bend: "blame", blame: "Piet Oduya" };
    expect(acceptBend(blame, "The hives on the green were poisoned, and they say the miller did it.")).toBeNull();
    expect(acceptBend(blame, "The hives on the green were poisoned, and they say Piet did it.")).toContain("Piet");
  });
});

describe("what is going round, in a world", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  const rumourBy = (over: Partial<RumourInput> = {}): RumourInput => ({
    about: ABOUT,
    text: TEXT,
    truth: TRUTH,
    sourceId: id("Callum Reyes"),
    sourceKnows: false,
    holderIds: [id("Walter Brask")],
    ...over,
  });
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const nextScene = async (storyId: number, place: string, cast: string[]): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place, storyTime: "2026-03-04T08:00", weather: "" }, castIds: cast.map(id) });
    await t.play.settled(t.world, storyId);
  };
  const narrator = () => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!;
  const everythingNarrated = () => standinHeard.filter((h) => h.job === "The narrator's rules").map((h) => h.all).join("\n");
  const keeper = () => standinHeard.filter((h) => h.job === "The keeper's rules");
  const shown = (storyId: number): string => {
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    return view.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  };
  const only = (): RumourState => listRumours(t.world.rules.all)[0]!;
  const holders = (r: RumourState): Record<string, string | null> => {
    const name = new Map(t.world.listPeople().map((p) => [p.id, p.name]));
    return Object.fromEntries(r.versions.flatMap((v) => v.holders.map((h) => [name.get(h.personId)!, h.fromId === null ? null : name.get(h.fromId)!])));
  };
  /** Dice that fall as told, and then on nought. */
  const loaded = (...falls: number[]) => {
    const asked: number[] = [];
    const roll = (n: number): number => {
      asked.push(n);
      return (falls.shift() ?? 0) % n;
    };
    return { roll, asked };
  };

  it("needs something said, about something, by or to someone", () => {
    expect(() => addRumour(t.world, rumourBy({ about: " " }), { byHand: true })).toThrow(/what the rumour is about/);
    expect(() => addRumour(t.world, rumourBy({ text: "" }), { byHand: true })).toThrow(/how the rumour is told/);
    expect(() => addRumour(t.world, rumourBy({ sourceId: null, holderIds: [] }), { byHand: true })).toThrow(/who has heard it/);
    expect(() => addRumour(t.world, rumourBy({ sourceId: id("Sam Calloway") }), { byHand: true })).toThrow(/character you play/);
    // The player's character is never handed one by a rule.
    addRumour(t.world, rumourBy({ sourceId: null, holderIds: [id("Sam Calloway"), id("Dawn Reyes")] }), { byHand: true });
    expect(holders(only())).toEqual({ "Dawn Reyes": null });
  });

  it("keeps what is really so beside it, and says how each telling stands", () => {
    addRumour(t.world, rumourBy(), { byHand: true });
    addRumour(t.world, rumourBy({ about: "who bought the mill", text: "The mill has been sold.", truth: "", sourceKnows: true }), { byHand: true });
    const [untrue, right] = listRumours(t.world.rules.open);
    expect(untrue).toMatchObject({ about: ABOUT, truth: TRUTH, versions: [{ text: TEXT, standing: "false", bend: null, fromVersionId: null }] });
    expect(holders(untrue!)).toEqual({ "Callum Reyes": null, "Walter Brask": "Callum Reyes" });
    // Nothing to know better: it is simply so, and nobody can be lying about it.
    expect(right).toMatchObject({ truth: "", sourceKnows: false, versions: [{ standing: "true" }] });
  });

  it("can be changed and taken away when it was written by hand", () => {
    const rumourId = addRumour(t.world, rumourBy(), { byHand: true });
    expect(updateRumour(t.world, rumourId, rumourBy({ text: "The hives were burnt.", holderIds: [id("Dawn Reyes")] }))).toBe(true);
    expect(only().versions[0]).toMatchObject({ text: "The hives were burnt." });
    expect(holders(only())).toEqual({ "Callum Reyes": null, "Dawn Reyes": "Callum Reyes" });
    expect(removeRumour(t.world.rules.open, rumourId)).toBe(true);
    expect(listRumours(t.world.rules.all)).toEqual([]);
    expect(t.world.rules.all.list("rumour_holder")).toEqual([]);
  });

  it("tells the narrator what one person here has heard and from whom, and never whether it is so", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    addRumour(t.world, rumourBy(), { byHand: true });
    await say(storyId, "I put the kettle on.");
    expect(narrator().last).toContain(`<heard>\n- Walter Brask has heard this and takes it for true: ${TEXT}. Walter Brask had it from Callum Reyes.\n</heard>`);
    expect(everythingNarrated()).not.toContain("TRUTH-R");
    expect(everythingNarrated()).not.toContain("ABOUT-R");
    // Written by hand, so the screen may see what was sent.
    expect(shown(storyId)).toContain("<heard>");
  });

  it("gives everyone here their own telling when the talk comes to it", async () => {
    const storyId = await startStory(t, ["Walter Brask", "Callum Reyes"]);
    addRumour(t.world, rumourBy(), { byHand: true });
    // Out of the blue, one of them brings it up.
    await say(storyId, "I put the kettle on.");
    expect(narrator().last.match(/^- /gm)).toHaveLength(1);
    await say(storyId, "What is this about the hives on the green?");
    expect(narrator().last).toContain("- Walter Brask has heard this and takes it for true");
    expect(narrator().last).toContain("- Callum Reyes says this as something they know for themselves");
    // Each of them can be shown telling it, and each telling is written down under its teller.
    await say(storyId, "Walter passes on what he heard. Callum passes on what he heard. Tell me about the hives on the green.");
    expect(only().heard.map((h) => h.fromId).sort()).toEqual([id("Walter Brask"), id("Callum Reyes")].sort());
  });

  it("does not make an eyewitness of someone who only heard it, when nobody knows who started it", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    addRumour(t.world, rumourBy({ sourceId: null }), { byHand: true });
    await say(storyId, "I put the kettle on.");
    expect(narrator().last).toContain(`- Walter Brask has heard this and takes it for true: ${TEXT}. Walter Brask could not say who first told it.`);
  });

  it("has the one who started it say it as their own, and someone who is away say nothing", async () => {
    const storyId = await startStory(t, ["Callum Reyes"]);
    addRumour(t.world, rumourBy(), { byHand: true });
    await say(storyId, "I put the kettle on.");
    expect(narrator().last).toContain(`- Callum Reyes says this as something they know for themselves: ${TEXT}.`);
    expect(narrator().last).not.toContain("Walter Brask has heard");
  });

  it("offers one person's telling for two replies, then lets it rest until the talk comes to it", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    addRumour(t.world, rumourBy(), { byHand: true });
    await say(storyId, "I put the kettle on.");
    // Writing the same reply again does not use an offer up.
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    await say(storyId, "I sit down.");
    expect(narrator().last).toContain("<heard>");
    await say(storyId, "I look out of the window.");
    expect(narrator().last).not.toContain("<heard>");
    await say(storyId, "Did anything happen to the hives on the green?");
    expect(narrator().last).toContain("<heard>");
  });

  it("writes down that the player's character heard it only when the story shows it, with the words", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    addRumour(t.world, rumourBy(), { byHand: true });
    // Nobody was handed anything yet, so there is nothing for the reader to find.
    await say(storyId, "I sit down.");
    expect(keeper().at(-1)!.last).toMatch(new RegExp(`# Talk\\n\\(\\d+\\) Walter Brask has heard: ${TEXT}\\.`));
    expect(keeper().at(-1)!.all).not.toContain("TRUTH-R");
    expect(only().heard).toEqual([]);

    await say(storyId, "Walter passes on what he heard.");
    expect(only().heard).toMatchObject([{ storyId, fromId: id("Walter Brask"), quote: "Walter passes on what he heard." }]);
    // It is theirs now. Nobody is handed that telling as news again.
    await say(storyId, "I look out of the window.");
    expect(narrator().last).not.toContain("<heard>");
    // Asked about, he still answers as the record has him, and the narrator knows it is not news.
    await say(storyId, "What else about the hives on the green?");
    expect(narrator().last).toContain(`Walter Brask had it from Callum Reyes. Walter Brask has told Sam Calloway this already and keeps to it.\n</heard>`);

    // Undo takes the hearing back with the reply that showed it.
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(only().heard).toEqual([]);
  });

  it("does not take a telling from someone it was not handed to", async () => {
    const storyId = await startStory(t, ["Walter Brask", "Dawn Reyes"]);
    addRumour(t.world, rumourBy(), { byHand: true });
    await say(storyId, "Dawn passes on what she heard.");
    expect(only().heard).toEqual([]);
  });

  it("passes from one person in the story to another when a scene ends, by the dice", async () => {
    const storyId = await startStory(t, ["Walter Brask", "Callum Reyes", "Dawn Reyes"]);
    addRumour(t.world, rumourBy(), { byHand: true });
    const dice = loaded(0, 0, 0);
    t.play.notes.dice = dice.roll;
    await nextScene(storyId, "The street", ["Dawn Reyes"]);
    // Two could tell it, one could hear it, and it did not bend.
    expect(dice.asked).toEqual([2, 1, 2]);
    expect(holders(only())).toEqual({ "Callum Reyes": null, "Walter Brask": "Callum Reyes", "Dawn Reyes": "Walter Brask" });
    expect(only().versions).toHaveLength(1);
    // She can bring it up now, and says who she had it from.
    await say(storyId, "I walk beside her.");
    expect(narrator().last).toContain(`- Dawn Reyes has heard this and takes it for true: ${TEXT}. Dawn Reyes had it from Walter Brask.`);

    // Everyone has it: nothing more moves, and no dice are thrown.
    await nextScene(storyId, "The shop", ["Dawn Reyes"]);
    expect(dice.asked).toHaveLength(3);
  });

  it("takes the passing back when the scene change is undone", async () => {
    const storyId = await startStory(t, ["Walter Brask", "Dawn Reyes"]);
    addRumour(t.world, rumourBy({ sourceId: null }), { byHand: true });
    t.play.notes.dice = loaded(0, 0, 1, 0).roll;
    await nextScene(storyId, "The street", ["Dawn Reyes"]);
    expect(only().versions).toHaveLength(2);
    expect(holders(only())).toMatchObject({ "Dawn Reyes": "Walter Brask" });
    t.play.undo(t.world, storyId);
    expect(only().versions).toHaveLength(1);
    expect(holders(only())).toEqual({ "Walter Brask": null });
  });

  it("bends on the way only as the dice say, and a telling never gets truer", async () => {
    const storyId = await startStory(t, ["Nine Coins", "Walter Brask", "Callum Reyes", "Dawn Reyes"]);
    addRumour(t.world, rumourBy({ truth: "" }), { byHand: true });
    const sceneId = t.world.currentScene(storyId)!.id;
    const asks: BendAsk[] = [];
    // Callum tells Dawn; it bends; it gains someone to blame; of the two it could be, the first.
    const dice = loaded(1, 1, 1, 1, 0);
    const passed = await passOn(t.world, {
      storyId,
      sceneId,
      roll: dice.roll,
      reword: async (ask) => {
        asks.push(ask);
        return `${ask.text}, and they say ${ask.blame} was behind it.`;
      },
      stillStands: () => true,
    });
    expect(passed).toBe(1);
    expect(asks).toEqual([{ about: ABOUT, text: TEXT, bend: "blame", blame: "Nine Coins" }]);
    const r = only();
    expect(r.versions).toMatchObject([
      { standing: "true", bend: null },
      { text: `${TEXT}, and they say Nine Coins was behind it.`, bend: "blame", standing: "bent", fromVersionId: r.versions[0]!.id },
    ]);
    expect(r.versions[1]!.holders).toEqual([{ personId: id("Dawn Reyes"), fromId: id("Callum Reyes"), passed: true }]);
    expect(r.versions[0]!.holders.map((h) => h.passed)).toEqual([false, false]);
  });

  it("never lays blame on someone the app keeps a secret for", async () => {
    const storyId = await startStory(t, ["Nine Coins", "Walter Brask", "Callum Reyes", "Dawn Reyes"]);
    addRumour(t.world, rumourBy(), { byHand: true });
    setCovers(t.world, id("Nine Coins"), [{ matter: "where she goes at night", truth: "she follows people", because: "", story: "she walks", admits: "" }], "skilled", { byHand: false });
    const asks: BendAsk[] = [];
    await passOn(t.world, {
      storyId,
      sceneId: t.world.currentScene(storyId)!.id,
      roll: loaded(1, 1, 1, 1, 0).roll,
      reword: async (ask) => {
        asks.push(ask);
        return null;
      },
      stillStands: () => true,
    });
    expect(asks).toMatchObject([{ bend: "blame", blame: "Walter Brask" }]);
  });

  it("passes the telling on as it was when the new wording is no good", async () => {
    const storyId = await startStory(t, ["Walter Brask", "Dawn Reyes"]);
    addRumour(t.world, rumourBy({ sourceId: null }), { byHand: true });
    for (const answer of ["The baker has run off.", TEXT, null]) {
      const passed = await passOn(t.world, { storyId, sceneId: t.world.currentScene(storyId)!.id, roll: loaded(0, 0, 1, 0).roll, reword: async () => answer, stillStands: () => true });
      expect(passed).toBe(answer === "The baker has run off." ? 1 : 0);
    }
    expect(only().versions).toHaveLength(1);
    expect(holders(only())).toEqual({ "Walter Brask": null, "Dawn Reyes": "Walter Brask" });
  });

  it("has no one to blame in a small circle, so it grows instead", async () => {
    const storyId = await startStory(t, ["Walter Brask", "Dawn Reyes"]);
    addRumour(t.world, rumourBy({ sourceId: null }), { byHand: true });
    t.play.notes.dice = loaded(0, 0, 1, 1).roll;
    await nextScene(storyId, "The street", ["Dawn Reyes"]);
    expect(only().versions[1]).toMatchObject({ bend: "bigger", text: `${TEXT}, and it was worse than first said.`, standing: "false" });
    expect(standinHeard.filter((h) => h.job === "The grapevine's rules")).toHaveLength(1);
    expect(standinHeard.find((h) => h.job === "The grapevine's rules")!.all).not.toContain("TRUTH-R");
  });

  it("stops bending after two turns along one chain", async () => {
    const storyId = await startStory(t, ["Nine Coins", "Walter Brask", "Callum Reyes", "Dawn Reyes"]);
    addRumour(t.world, rumourBy({ sourceId: null, holderIds: [id("Nine Coins")] }), { byHand: true });
    const sceneId = t.world.currentScene(storyId)!.id;
    const reword = async (ask: BendAsk): Promise<string> => `${ask.text.replace(/\.$/, "")}, and worse.`;
    // Each time the newest hearer tells it on, and the dice say bend.
    const first = loaded(0, 0, 1, 0);
    await passOn(t.world, { storyId, sceneId, roll: first.roll, reword, stillStands: () => true });
    const second = loaded(1, 0, 1, 0);
    await passOn(t.world, { storyId, sceneId, roll: second.roll, reword, stillStands: () => true });
    const third = loaded(2, 0, 1, 0);
    await passOn(t.world, { storyId, sceneId, roll: third.roll, reword, stillStands: () => true });
    expect(only().versions.map((v) => v.bend)).toEqual([null, "bigger", "bigger"]);
    // The third time nobody even asks the dice whether it bends.
    expect(third.asked).toEqual([3, 1]);
    expect(only().versions[2]!.holders).toHaveLength(2);
  });

  it("lets a second telling of the same thing still be news", async () => {
    const storyId = await startStory(t, ["Walter Brask", "Dawn Reyes"]);
    addRumour(t.world, rumourBy({ sourceId: null }), { byHand: true });
    t.play.notes.dice = loaded(0, 0, 1, 0).roll;
    await nextScene(storyId, "The street", ["Walter Brask", "Dawn Reyes"]);
    await say(storyId, "Walter passes on what he heard.");
    expect(only().heard).toHaveLength(1);
    // Walter's telling is theirs now. Dawn has it another way.
    await say(storyId, "I nod.");
    expect(narrator().last).toContain("- Dawn Reyes has heard this and takes it for true: TEXT-R the hives on the green were poisoned in the night, and it was worse than first said. Dawn Reyes had it from Walter Brask.");
    expect(narrator().last).not.toContain("Walter Brask has heard");
    await say(storyId, "Dawn passes on what she heard.");
    expect(only().heard.map((h) => h.versionId)).toEqual(only().versions.map((v) => v.id));
  });

  it("keeps one the app made sealed: no screen, no saved prompt and no file shows it", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    addRumour(t.world, rumourBy(), { byHand: false });
    await say(storyId, "I put the kettle on.");
    // The narrator is still handed the telling, and nothing else.
    expect(narrator().last).toContain("<heard>");
    expect(everythingNarrated()).not.toContain("TRUTH-R");
    await say(storyId, "Walter passes on what he heard.");
    expect(only().heard).toHaveLength(1);

    expect(listRumours(t.world.rules.open)).toEqual([]);
    const state = JSON.stringify(t.play.getState(t.world, storyId));
    const file = readFileSync(join(t.dir, "worlds", `${t.world.id}.db`)).toString("latin1");
    for (const word of ["ABOUT-R", "TEXT-R", "TRUTH-R"]) {
      expect(state).not.toContain(word);
      expect(shown(storyId)).not.toContain(word);
      expect(file).not.toContain(word);
    }
  });

  it("gives a screen the rumour without the engine's bookkeeping", () => {
    addRumour(t.world, rumourBy(), { byHand: true });
    const seen = toRumour(listRumours(t.world.rules.open)[0]!);
    expect(Object.keys(seen).sort()).toEqual(["about", "heard", "id", "sourceId", "sourceKnows", "text", "truth", "versions"]);
  });
});
