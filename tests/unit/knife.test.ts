// The slow-burn Knife: a sealed secret that the app runs by itself. Steps are
// taken by the count of scenes, each leaves something to find with an
// ordinary explanation, the mask moves by how much has been found, and only
// proof breaks it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { SHOWS, listCovers, type CoverState } from "../../src/server/rules/covers.ts";
import { checkKnife, countKnives, listKnives, readHand, removeKnife, setKnife, type HandInput, type KnifeInput } from "../../src/server/rules/knife.ts";
import { listArcs } from "../../src/server/rules/phases.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const KNIFE: KnifeInput = {
  nature: "NATURE-K she removes whatever comes between her and Sam",
  secret: {
    matter: "MATTER-K what she does when she is alone",
    truth: "TRUTH-K she follows whoever crosses them",
    because: "",
    story: "STORY-K she walks to clear her head",
    admits: "",
  },
  skill: "skilled",
  phases: [
    { name: "Mask", wants: "", does: "DOES-MASK is warm and easy", ifAsked: "" },
    { name: "Cracks", wants: "", does: "DOES-CRACKS watches the door", ifAsked: "" },
    { name: "Off", wants: "", does: "DOES-OFF stops pretending", ifAsked: "" },
  ],
  crackAt: [1],
  steps: [
    {
      kind: "KIND-ONE something small goes missing",
      comes: true,
      proof: false,
      fixed: {
        what: "WHAT-1 the dog next door is gone",
        where: "the fence",
        innocent: "INNOCENT-1 it slipped its rope",
        really: "REALLY-1 she took it away",
        matter: "MATTER-1 what became of the dog next door",
        answer: "ANSWER-1 dogs wander",
      },
    },
    { kind: "KIND-TWO someone who gave offence comes to harm", comes: false, proof: false, fixed: null },
    {
      kind: "KIND-THREE the thing she kept",
      comes: false,
      proof: true,
      fixed: { what: "WHAT-3 a box of collars and keys", where: "under the bedroom floor", innocent: "", really: "REALLY-3 her keepsakes", matter: "", answer: "" },
    },
  ],
  gap: 2,
};

const SEALED_WORDS = ["NATURE-K", "MATTER-K", "TRUTH-K", "STORY-K", "DOES-MASK", "DOES-CRACKS", "DOES-OFF", "KIND-ONE", "WHAT-1", "INNOCENT-1", "REALLY-1", "MATTER-1", "ANSWER-1", "WHAT-3", "REALLY-3"];

describe("a Knife, on paper", () => {
  it("must end in proof, and have nothing after it", () => {
    expect(() => checkKnife({ ...KNIFE, steps: KNIFE.steps.slice(0, 2) })).toThrow(/last step of a Knife must be proof/);
    expect(() => checkKnife({ ...KNIFE, steps: [KNIFE.steps[2]!, KNIFE.steps[2]!] })).toThrow(/Only the last step can be proof/);
    expect(() => checkKnife({ ...KNIFE, steps: [] })).toThrow(/at least one step/);
  });

  it("needs a mask and what is under it, and a count for every phase between", () => {
    expect(() => checkKnife({ ...KNIFE, phases: KNIFE.phases.slice(0, 1), crackAt: [] })).toThrow(/at least two phases/);
    expect(() => checkKnife({ ...KNIFE, crackAt: [] })).toThrow(/one number for each phase between/);
    expect(() => checkKnife({ ...KNIFE, crackAt: [0] })).toThrow(/1 or more/);
    expect(() => checkKnife({ ...KNIFE, nature: " " })).toThrow(/who the person really is/);
    expect(checkKnife({ ...KNIFE, gap: 99 }).gap).toBe(2);
  });

  it("gives every step that is not proof an ordinary explanation and an answer", () => {
    const one = KNIFE.steps[0]!;
    expect(() => checkKnife({ ...KNIFE, steps: [{ ...one, fixed: { ...one.fixed!, innocent: "" } }, KNIFE.steps[2]!] })).toThrow(/Step 1 needs an ordinary explanation/);
    expect(() => checkKnife({ ...KNIFE, steps: [{ ...one, fixed: { ...one.fixed!, answer: "" } }, KNIFE.steps[2]!] })).toThrow(/what the person answers/);
    // Proof has neither, whatever was written.
    expect(checkKnife(KNIFE).steps[2]!.fixed).toMatchObject({ innocent: "", matter: "", answer: "" });
  });
});

describe("a step written from the record", () => {
  const input: HandInput = {
    person: "Nine Coins",
    nature: "NATURE-K",
    truth: "TRUTH-K",
    step: { kind: "KIND-TWO", proof: false, comes: false },
    done: [],
    record: [
      { number: 12, text: "The lads from number 3 egged the house." },
      { number: 15, text: "Walter Brask's dog barks all night." },
    ],
    scene: { place: "The yard", storyTime: "" },
  };
  const step = { from: 12, what: "The lads' car is in the ditch.", where: "Mill Lane", innocent: "They drove too fast.", really: "She cut the brake line.", matter: "what happened to the lads' car", answer: "Boys drive like fools." };

  it("is refused unless it points at a line it was shown", () => {
    expect(readHand(JSON.stringify(step), input)).toMatchObject({ from: 12, written: { what: "The lads' car is in the ditch.", innocent: "They drove too fast." } });
    expect(readHand(JSON.stringify({ ...step, from: 99 }), input)).toBeNull();
    expect(readHand(JSON.stringify({ ...step, from: undefined }), input)).toBeNull();
    expect(readHand('{"nothing":true}', input)).toBeNull();
    expect(readHand("I would rather not.", input)).toBeNull();
  });

  it("is refused without an ordinary explanation, unless it is proof", () => {
    expect(readHand(JSON.stringify({ ...step, innocent: "" }), input)).toBeNull();
    const proof = readHand(JSON.stringify({ from: 0, what: "A box of keys.", where: "the shed", innocent: "it is nothing", really: "Her keepsakes." }), { ...input, step: { ...input.step, proof: true } });
    expect(proof).toMatchObject({ from: null, written: { innocent: "", matter: "", answer: "" } });
  });
});

describe("a Knife, in a world", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
  });
  afterEach(() => t.cleanup());

  const nine = (): number => personId(t.world, "Nine Coins");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const nextScene = async (storyId: number, place: string, cast: string[] = ["Nine Coins"]): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place, storyTime: "2026-03-04T08:00", weather: "" }, castIds: cast.map((n) => personId(t.world, n)) });
    await t.play.settled(t.world, storyId);
  };
  const narrator = () => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!;
  const everythingNarrated = () => standinHeard.filter((h) => h.job === "The narrator's rules").map((h) => h.all).join("\n");
  const hand = () => standinHeard.filter((h) => h.job === "The hand's rules");
  const shown = (storyId: number): string => {
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    return view.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  };
  const knife = () => listKnives(t.world.rules.all)[0]!;
  const core = (): CoverState => listCovers(t.world.rules.all, { personId: nine(), includeOut: true }).find((c) => !c.minor)!;
  const arc = () => listArcs(t.world, t.world.rules.all, { personId: nine() })[0]!;

  it("is sealed from the first word: no screen, no saved prompt and no file shows any of it", async () => {
    const storyId = await startStory(t);
    expect(setKnife(t.world, nine(), KNIFE)).toMatchObject({ phases: true });
    await say(storyId, "I sit down at the table.");
    // The narrator plays the mask, and is given her answer. That is all it has.
    expect(narrator().last).toContain("DOES-MASK");
    expect(narrator().last).toContain("- Their answer: STORY-K");
    for (const word of ["NATURE-K", "TRUTH-K", "DOES-CRACKS", "DOES-OFF", "KIND-ONE", "WHAT-1", "REALLY-1", "WHAT-3"]) expect(everythingNarrated()).not.toContain(word);

    const state = JSON.stringify(t.play.getState(t.world, storyId));
    const file = readFileSync(join(t.dir, "worlds", `${t.world.id}.db`)).toString("latin1");
    for (const word of SEALED_WORDS) {
      expect(state).not.toContain(word);
      expect(shown(storyId)).not.toContain(word);
      expect(file).not.toContain(word);
    }
    expect(t.world.rules.open.list("knife")).toEqual([]);
    // In numbers, and nothing else.
    expect(countKnives(t.world)).toEqual([{ person: "Nine Coins", steps: 3, taken: 0, found: 0, out: false, phase: 1, phases: 3 }]);
  });

  it("is never given to the character you play", async () => {
    await startStory(t);
    expect(() => setKnife(t.world, personId(t.world, "Sam Calloway"), KNIFE)).toThrow(/character you play/);
  });

  it("takes a step only when enough scenes have passed, and lets what it left come up by itself", async () => {
    const storyId = await startStory(t);
    setKnife(t.world, nine(), KNIFE);
    await nextScene(storyId, "The yard");
    expect(knife().taken).toEqual([]);
    await nextScene(storyId, "The street");
    expect(knife().taken).toMatchObject([{ step: 0, seq: 2, what: "WHAT-1 the dog next door is gone" }]);

    // It reaches Sam wherever he is, with its ordinary explanation, and nothing of what it means.
    await say(storyId, "I walk on.");
    expect(narrator().last).toContain("<here>\n- Comes up (the fence): WHAT-1 the dog next door is gone. If anyone remarks on it, the ordinary explanation is: INNOCENT-1 it slipped its rope.\n</here>");
    expect(everythingNarrated()).not.toContain("REALLY-1");
    expect(shown(storyId)).not.toContain("<here>");
    // What she says about it is given only when the talk comes to it.
    expect(narrator().last).not.toContain("ANSWER-1");
    await say(storyId, "What became of the dog next door?");
    expect(narrator().last).toContain("Nine Coins, about MATTER-1 what became of the dog next door:\n- Their answer: ANSWER-1 dogs wander.");

    // Offered in two replies and not shown: it is let go, not repeated for ever.
    await say(storyId, "I say nothing.");
    expect(narrator().last).not.toContain("Comes up");
    expect(core().clues[0]!.found).toBeNull();
  });

  it("does not use up an offer when the same reply is written again", async () => {
    const storyId = await startStory(t);
    setKnife(t.world, nine(), { ...KNIFE, gap: 1 });
    await nextScene(storyId, "The yard");
    await say(storyId, "I walk on.");
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(core().offers[core().clues[0]!.id]).toBe(1);
    await say(storyId, "I stop.");
    expect(narrator().last).toContain("Comes up");
  });

  it("moves the mask when enough has been found, at the end of the scene, and never on anyone's say-so", async () => {
    const storyId = await startStory(t);
    setKnife(t.world, nine(), { ...KNIFE, gap: 1 });
    await nextScene(storyId, "The yard");
    // Nobody is asked to judge her turning point: it is not on the keeper's list.
    await say(storyId, "Nine Coins reaches a turning point.");
    expect(arc()).toMatchObject({ current: 0, next: null });

    await say(storyId, "Sam finds the dog next door is gone.");
    expect(core().clues[0]!.found).toMatchObject({ quote: "Sam finds the dog next door is gone." });
    expect(arc()).toMatchObject({ current: 0, next: { to: 1, origin: "knife" } });
    await say(storyId, "I look at her.");
    expect(narrator().last).toContain("DOES-MASK");
    await nextScene(storyId, "The street");
    await say(storyId, "I look at her again.");
    expect(narrator().last).toContain("DOES-CRACKS");
    expect(narrator().last).not.toContain("DOES-MASK");
    expect(everythingNarrated()).not.toContain("DOES-OFF");
    // One found thing is a clue. It settles nothing.
    expect(core().out).toBeNull();
    expect(countKnives(t.world)[0]).toMatchObject({ taken: 2, found: 1, out: false, phase: 2 });
  });

  it("writes the next step out of a line the story has on record, and waits when there is none", async () => {
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), enabled: false });
    const storyId = await startStory(t);
    setKnife(t.world, nine(), { ...KNIFE, gap: 1, steps: KNIFE.steps.slice(1) });
    // With no notes taken there is nothing on record, so nothing gives her a reason.
    await nextScene(storyId, "The yard");
    expect(hand()).toHaveLength(1);
    expect(hand()[0]!.all).toContain("# On record\nNothing yet.");
    expect(knife().taken).toEqual([]);

    t.app.setNoteTaker({ ...t.app.getNoteTaker(), enabled: true });
    await say(storyId, "The lads from number 3 egged the house.");
    await nextScene(storyId, "The street");
    const asked = hand().at(-1)!.all;
    expect(asked).toContain("# The person\nNine Coins. NATURE-K she removes whatever comes between her and Sam\nWhat they hide above all: TRUTH-K");
    expect(asked).toContain("KIND-TWO someone who gave offence comes to harm\nThis step is not proof: it needs an ordinary explanation.");
    expect(asked).toMatch(/\[\d+\] The lads from number 3 egged the house\./);
    const fact = t.world.memory.listFacts().find((f) => f.text.startsWith("The lads from number 3"))!;
    expect(knife().taken).toMatchObject([{ step: 0, from: fact.id, what: "(Stand-in hand) KIND-TWO someone who gave offence comes to harm: The lads from number 3 egged the house." }]);
    const clue = core().clues[0]!;
    expect(clue).toMatchObject({ where: "The street", innocent: "The stand-in calls it an ordinary accident.", proof: false, comes: false });
    // It waits where it is: the story is there, so the narrator is told.
    await say(storyId, "I look up and down the street.");
    expect(narrator().last).toContain("- Can be found (The street): (Stand-in hand) KIND-TWO");
    // The next one is told what her hand did before.
    await nextScene(storyId, "The bedroom");
    expect(knife().taken).toHaveLength(2);
  });

  it("breaks the mask only when proof is found, and tells the narrator what came out", async () => {
    const storyId = await startStory(t);
    setKnife(t.world, nine(), { ...KNIFE, gap: 1, steps: [KNIFE.steps[0]!, KNIFE.steps[2]!] });
    await nextScene(storyId, "The yard");
    await nextScene(storyId, "The street");
    expect(knife().taken).toHaveLength(2);
    // The proof lies somewhere else. Away from it, nothing of what is really so is handed over.
    await say(storyId, "I ask her about the dog next door.");
    expect(narrator().last).toContain("Nine Coins, about MATTER-1 what became of the dog next door:\n- Their answer: ANSWER-1 dogs wander.");
    for (const word of ["TRUTH-K", "REALLY-1", "REALLY-3", "WHAT-3"]) expect(everythingNarrated()).not.toContain(word);

    // Where it lies, the narrator is told what it shows, so that it need not make up what is in the box:
    // what is really so, what the thing is, and what her hand did before. In that line and nowhere else.
    await nextScene(storyId, "The bedroom");
    await say(storyId, "I kneel by the bed.");
    expect(narrator().last).toContain(
      `- Can be found (under the bedroom floor): WHAT-3 a box of collars and keys. There is no ordinary explanation for it. ${SHOWS} TRUTH-K she follows whoever crosses them. REALLY-3 her keepsakes. REALLY-1 she took it away.`,
    );
    expect(narrator().last.split("<here>")[0]).not.toContain("TRUTH-K");
    expect(narrator().last).toContain("- Their answer: STORY-K");

    await say(storyId, "Sam finds the box of collars and keys.");
    expect(core().out).toMatchObject({ reason: "Found: WHAT-3 a box of collars and keys" });
    // Straight to what is under the mask, though the middle was never reached.
    expect(arc()).toMatchObject({ current: 0, next: { to: 2, origin: "knife" } });
    await say(storyId, "I turn to her.");
    expect(narrator().last).toContain("- It has come out, and they no longer deny it: TRUTH-K she follows whoever crosses them.");
    // The lesser things she hid are out with it: she does not go on saying that dogs wander.
    await say(storyId, "I ask her what became of the dog next door.");
    expect(narrator().last).toContain("Nine Coins, about MATTER-1 what became of the dog next door:\n- It has come out, and they no longer deny it: REALLY-1 she took it away.");
    expect(narrator().last).not.toContain("ANSWER-1");
    await nextScene(storyId, "The kitchen at home");
    await say(storyId, "I back away.");
    expect(narrator().last).toContain("DOES-OFF");
    expect(countKnives(t.world)[0]).toMatchObject({ found: 1, out: true, phase: 3 });
    // No screen is told, even now. The story's own words are how the player learns it.
    expect(JSON.stringify(t.play.getState(t.world, storyId))).not.toContain("TRUTH-K");
    expect(shown(storyId)).not.toContain("TRUTH-K");

    // With the truth out there is nothing left to set in motion.
    const taken = knife().taken.length;
    await nextScene(storyId, "The street");
    expect(knife().taken).toHaveLength(taken);
  });

  it("takes a step back when the scene it began with is taken back", async () => {
    const storyId = await startStory(t);
    setKnife(t.world, nine(), { ...KNIFE, gap: 1 });
    await nextScene(storyId, "The yard");
    expect(knife().taken).toHaveLength(1);
    expect(core().clues).toHaveLength(1);
    t.play.undo(t.world, storyId);
    expect(knife().taken).toEqual([]);
    expect(core().clues).toEqual([]);
    expect(listCovers(t.world.rules.all, { personId: nine() }).filter((c) => c.minor)).toEqual([]);
    await nextScene(storyId, "The yard");
    expect(knife().taken).toHaveLength(1);
  });

  it("leaves phases written by hand alone, and goes when it is removed", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), [
      { name: "Mine", wants: "", does: "DOES-MINE", ifAsked: "", movesOnWhen: "Something happens" },
      { name: "Mine too", wants: "", does: "DOES-MINE-TOO", ifAsked: "", movesOnWhen: "" },
    ]);
    expect(setKnife(t.world, nine(), KNIFE)).toMatchObject({ phases: false });
    await say(storyId, "I sit down.");
    expect(narrator().last).toContain("DOES-MINE");
    expect(narrator().last).not.toContain("DOES-MASK");

    expect(removeKnife(t.world, nine())).toBe(true);
    expect(listKnives(t.world.rules.all)).toEqual([]);
    expect(listCovers(t.world.rules.all, { personId: nine(), includeOut: true })).toEqual([]);
    // What was written by hand is still there.
    expect(t.play.getState(t.world, storyId).arcs).toHaveLength(1);
    expect(removeKnife(t.world, nine())).toBe(false);
  });
});
