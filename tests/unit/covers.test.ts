// What a person hides, and what they say instead. The narrator is given the
// answer and never what is really so; a second reader, who is told both, keeps
// the record of what was said: the answer given, a detail added, a slip, or
// the truth coming out.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Cover, CoverInput } from "../../src/shared/rules.ts";
import { STARTER_CONDITIONS } from "../../src/shared/rules.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { checkCovers, coverLines, coverLinesOf, coversToCheck, listCovers, setCovers, strainFrom, type CoverState } from "../../src/server/rules/covers.ts";
import { buildKeeperPrompt, checkSaid, keeperHasWork, type KeeperInput } from "../../src/server/rules/keeper.ts";
import { NARRATOR_RULES } from "../../src/server/narrator/rules.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const ONE: CoverInput = {
  matter: "MATTER-ONE where she was on Monday night",
  truth: "TRUTH-ONE she was somewhere she will not name",
  because: "BECAUSE-ONE it would cost her the house",
  story: "STORY-ONE she worked late and came straight home",
  admits: "ADMITS-ONE that she was out late",
};
const TWO: CoverInput = {
  matter: "MATTER-TWO the letter from the bank",
  truth: "TRUTH-TWO she opened it and burned it",
  because: "",
  story: "STORY-TWO no letter ever came",
  admits: "",
};

function cover(more: Partial<CoverState> = {}): CoverState {
  return { id: 1, personId: 1, ...ONE, skill: "ordinary", tellings: [], out: null, sealed: false, ...more };
}

const NONE = { wornDown: false, cornered: false };

describe("what a person hides, on paper", () => {
  it("needs to say what it is about, what is really so, and what they answer instead", () => {
    expect(() => checkCovers([{ ...ONE, matter: "" }])).toThrow(/what it is about/);
    expect(() => checkCovers([{ ...ONE, truth: "" }])).toThrow(/what is really so/);
    expect(() => checkCovers([{ ...ONE, story: " " }])).toThrow(/the answer they give instead/);
    expect(() => checkCovers([ONE, { ...TWO, story: "" }])).toThrow(/^Thing 2 needs the answer/);
    expect(checkCovers([TWO])[0]).toMatchObject({ because: "", admits: "" });
  });

  it("stops at three, so nobody becomes someone who lies about everything", () => {
    expect(checkCovers([ONE, TWO, ONE])).toHaveLength(3);
    expect(() => checkCovers([ONE, TWO, ONE, TWO])).toThrow(/at most 3 things/);
  });

  it("gives the narrator the answer, and never what is really so or why", () => {
    const lines = coverLinesOf("Nine Coins", cover(), NONE);
    expect(lines).toBe(
      "Nine Coins, about MATTER-ONE where she was on Monday night:\n" +
        "- Their answer: STORY-ONE she worked late and came straight home.\n" +
        "- If what is asked about can be seen or checked on the spot, they own up to this much and no more: ADMITS-ONE that she was out late.",
    );
    expect(lines).not.toContain("TRUTH-ONE");
    expect(lines).not.toContain("BECAUSE-ONE");
  });

  it("never tells the narrator that anyone lies", () => {
    const everything = [
      coverLinesOf("Nine Coins", cover(), NONE),
      coverLinesOf("Nine Coins", cover({ skill: "clumsy", admits: "" }), { wornDown: true, cornered: true }),
      /<says>[^\n]*/.exec(NARRATOR_RULES)?.[0] ?? "",
    ].join("\n");
    expect(everything).toContain("<says>");
    for (const word of ["lie", "lying", "liar", "false", "untrue", "cover", "secret", "pretend", "truth", "hide", "hiding"]) {
      expect(everything.toLowerCase(), word).not.toMatch(new RegExp(`\\b${word}`));
    }
  });

  it("has them own up to nothing more than they must when it can be checked", () => {
    expect(coverLinesOf("Nine Coins", cover({ admits: "" }), NONE)).toContain("they do not deny it. They say as little as they can and move the talk on.");
  });

  it("has a clumsy or cornered one give the answer against plain sight, and a worn-down one get a detail wrong", () => {
    const against = "- They give this answer even when what is in plain sight says otherwise.";
    expect(coverLinesOf("Nine Coins", cover({ skill: "clumsy" }), NONE)).toContain(against);
    expect(coverLinesOf("Nine Coins", cover(), { wornDown: false, cornered: true })).toContain(against);
    expect(coverLinesOf("Nine Coins", cover({ skill: "skilled" }), NONE)).not.toContain(against);
    // Someone who denies what is in plain sight is not also told what to own up to.
    expect(coverLinesOf("Nine Coins", cover({ skill: "clumsy" }), NONE)).not.toContain("ADMITS-ONE");
    const worn = coverLinesOf("Nine Coins", cover(), { wornDown: true, cornered: false });
    expect(worn).toContain("one small detail comes out different from how they have told it");
    expect(coverLinesOf("Nine Coins", cover(), NONE)).not.toContain("comes out different");
  });

  it("works strain out from the conditions a person is under", () => {
    const conditions = [
      { personId: 1, name: "Exhausted", ended: null },
      { personId: 1, name: "Cornered", ended: { reason: "" } },
      { personId: 2, name: "Cornered", ended: null },
    ];
    expect(strainFrom(conditions, 1)).toEqual({ wornDown: true, cornered: false });
    expect(strainFrom(conditions, 2)).toEqual({ wornDown: false, cornered: true });
    expect(strainFrom(conditions, 3)).toEqual(NONE);
  });

  it("lists what they have added since, each thing once and in the order it was said", () => {
    const telling = (id: number, how: "told" | "added" | "against", detail: string) => ({ id, how, quote: "q", detail, toIds: [], at: "", forced: false });
    const c = cover({
      tellings: [telling(1, "told", ""), telling(2, "added", "The lift home was in a blue van"), telling(3, "against", "She said she walked"), telling(4, "added", "the lift home was in a blue van"), telling(5, "added", "It was raining.")],
    });
    const lines = coverLinesOf("Nine Coins", c, NONE);
    expect(lines).toContain("- They have since added, and keep to it: The lift home was in a blue van. It was raining.");
    // A slip is not something to keep to.
    expect(lines).not.toContain("walked");
    expect(coversToCheck([c], [1])[0]!.added).toEqual(["The lift home was in a blue van", "It was raining."]);
  });

  it("makes a second rendering with nothing sealed in it, not even how a sealed condition bears on a visible answer", () => {
    const people = [
      { id: 1, name: "Nine Coins" },
      { id: 2, name: "Walter Brask" },
    ];
    const covers = [cover({ sealed: true }), cover({ id: 2, personId: 2, ...TWO })];
    const both = coverLines(people, covers, { sent: () => ({ wornDown: true, cornered: false }), shown: () => NONE });
    expect(both.text).toContain("STORY-ONE");
    expect(both.text).toContain("STORY-TWO");
    expect(both.shown).not.toContain("ONE");
    expect(both.shown).toContain("Walter Brask, about MATTER-TWO the letter from the bank:");
    // The narrator is told Walter is in no state to keep it straight. The screen's copy does not say so.
    expect(both.text.split("comes out different").length - 1).toBe(2);
    expect(both.shown).not.toContain("comes out different");
    expect(coverLines(people, [cover({ sealed: true })]).shown).toBe("");
    // Once the truth is out there is no answer left to give.
    expect(coverLines(people, [cover({ out: { quote: "", reason: "", at: "", origin: "player" } })]).text).toBe("");
  });
});

describe("the keeper's reading of what was said", () => {
  const input: KeeperInput = {
    people: [
      { id: 1, name: "Nine Coins" },
      { id: 2, name: "Sam Calloway" },
    ],
    playerId: 2,
    presentIds: [1, 2],
    scene: { seq: 1, place: "The kitchen", storyTime: "" },
    passage: [
      { kind: "player", messageId: 10, text: "I ask where she was on Monday." },
      { kind: "narrator", messageId: 11, text: '[Nine Coins] "At work. Late, then straight home. Dev gave me a lift."' },
    ],
    covers: coversToCheck([cover({ id: 7 }), cover({ id: 8, ...TWO })], [1]),
  };

  it("is shown the answer and what is really so, for each matter of someone present", () => {
    const text = buildKeeperPrompt(input).messages[0]!.parts[0]!.text;
    expect(text).toContain(
      "# Matters\n(7) Nine Coins, about MATTER-ONE where she was on Monday night.\n    Their answer: STORY-ONE she worked late and came straight home.\n    What is really so: TRUTH-ONE she was somewhere she will not name.",
    );
    expect(text).toContain("(8) Nine Coins, about MATTER-TWO the letter from the bank.");
    expect(keeperHasWork(input)).toBe(true);
    expect(keeperHasWork({ ...input, covers: [] })).toBe(false);
    // Someone who is not in the room cannot say anything about it.
    expect(coversToCheck([cover({ id: 7 })], [2])).toEqual([]);
  });

  it("keeps only what quotes the passage, about a matter it was shown", () => {
    const said = checkSaid(
      [
        { number: 7, how: "told", quote: "Late, then straight home.", detail: "" },
        { number: 8, how: "told", quote: "words that are not there", detail: "" },
        { number: 99, how: "told", quote: "At work.", detail: "" },
        { number: 7, how: "shrugged", quote: "At work.", detail: "" },
      ],
      input,
    );
    expect(said).toEqual([{ coverId: 7, personId: 1, how: "told", quote: "Late, then straight home.", detail: "", messageId: 11 }]);
  });

  it("counts the worst thing that happened to an answer in one passage", () => {
    const said = checkSaid(
      [
        { number: 7, how: "told", quote: "At work.", detail: "" },
        { number: 7, how: "added", quote: "Dev gave me a lift.", detail: "Dev gave her a lift home." },
        { number: 7, how: "told", quote: "Late, then straight home.", detail: "" },
      ],
      input,
    );
    expect(said).toEqual([{ coverId: 7, personId: 1, how: "added", quote: "Dev gave me a lift.", detail: "Dev gave her a lift home.", messageId: 11 }]);
  });

  it("reads 'added' with nothing added as the answer again", () => {
    expect(checkSaid([{ number: 7, how: "added", quote: "At work.", detail: " " }], input)[0]).toMatchObject({ how: "told", detail: "" });
  });
});

describe("what a person hides, in a world", () => {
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
  const narrator = () => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!;
  const noteTaker = () => standinHeard.filter((h) => h.job === "The note-taker's rules").at(-1)!;
  const keeperCalls = () => standinHeard.filter((h) => h.job === "The keeper's rules");
  const shown = (storyId: number): string => {
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    return view.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  };
  const onScreen = (storyId: number): Cover[] => t.play.getState(t.world, storyId).covers;
  const engine = (): CoverState[] => listCovers(t.world.rules.all, { personId: nine(), includeOut: true });

  it("gives the narrator her answer, the keeper what is really so, and the note-taker neither", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE], "ordinary");
    await say(storyId, "I sit down at the table.");

    expect(narrator().last).toContain("<says>\nNine Coins, about MATTER-ONE where she was on Monday night:\n- Their answer: STORY-ONE");
    expect(narrator().all).not.toContain("TRUTH-ONE");
    expect(narrator().all).not.toContain("BECAUSE-ONE");
    // The answer comes after where she stands and before what she must do.
    expect(shown(storyId)).toContain("STORY-ONE");
    expect(shown(storyId)).not.toContain("TRUTH-ONE");

    expect(noteTaker().all).not.toContain("MATTER-ONE");
    expect(noteTaker().all).not.toContain("STORY-ONE");
    expect(noteTaker().all).not.toContain("TRUTH-ONE");
    expect(keeperCalls().at(-1)!.all).toContain("What is really so: TRUTH-ONE she was somewhere she will not name.");

    // You wrote it, so you can read all of it.
    expect(onScreen(storyId)).toMatchObject([{ personId: nine(), ...ONE, skill: "ordinary", tellings: [], out: null }]);
  });

  it("sends nothing about someone who is not in the scene", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, personId(t.world, "Walter Brask"), [ONE], "ordinary");
    await say(storyId, "I sit down at the table.");
    expect(narrator().all).not.toContain("<says>\n");
    expect(narrator().all).not.toContain("STORY-ONE");
    expect(keeperCalls()).toEqual([]);
  });

  it("writes down each time the story shows her giving her answer", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE], "ordinary");
    await say(storyId, "Nine Coins gives her answer.");
    const [c] = onScreen(storyId);
    expect(c!.tellings).toMatchObject([{ how: "told", quote: "Nine Coins gives her answer.", detail: "", forced: false }]);
    // Who was there to hear it: everyone present but her.
    expect(c!.tellings[0]!.toIds).toEqual([personId(t.world, "Sam Calloway")]);
  });

  it("keeps to a detail once she has added it", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE], "ordinary");
    await say(storyId, "Nine Coins adds that Dev gave her a lift in a blue van.");
    expect(onScreen(storyId)[0]!.tellings).toMatchObject([{ how: "added", detail: "Dev gave her a lift in a blue van" }]);
    await say(storyId, "I ask who Dev is.");
    expect(narrator().last).toContain("- They have since added, and keep to it: Dev gave her a lift in a blue van.");
    // The keeper is shown it too, so a later clash with it can be seen.
    expect(keeperCalls().at(-1)!.all).toContain("    Added since: Dev gave her a lift in a blue van.");
  });

  it("writes down a slip, and whether she was in a state to make one", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE], "ordinary");
    await say(storyId, "Nine Coins slips and says she walked home.");
    expect(onScreen(storyId)[0]!.tellings).toMatchObject([{ how: "against", detail: "she walked home", forced: false }]);
    // A slip is not added to her answer.
    await say(storyId, "I let it pass.");
    expect(narrator().last).not.toContain("walked home.\n");
    expect(narrator().last).not.toContain("They have since added");

    const exhausted = STARTER_CONDITIONS.find((c) => c.name === "Exhausted")!;
    giveCondition(t.world, { ...exhausted, cause: "", target: "", how: "", strength: 2, seen: "open" }, { personId: nine(), origin: "player", since: "" });
    await say(storyId, "Nine Coins slips and says she took the bus.");
    expect(narrator().last).toContain("one small detail comes out different");
    expect(onScreen(storyId)[0]!.tellings.at(-1)).toMatchObject({ how: "against", detail: "she took the bus", forced: true });
  });

  it("stops giving the answer once the truth is out", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE], "ordinary");
    await say(storyId, "The truth about Nine Coins is out.");
    expect(onScreen(storyId)[0]!.out).toMatchObject({ origin: "notes", quote: "The truth about Nine Coins is out." });
    await say(storyId, "I say nothing for a while.");
    expect(narrator().last).not.toContain("<says>");
    expect(narrator().last).not.toContain("STORY-ONE");
    // Nothing is left for the keeper to watch.
    const before = keeperCalls().length;
    await say(storyId, "Nine Coins gives her answer.");
    expect(keeperCalls().length).toBe(before);
  });

  it("takes back what was said when the reply that showed it is undone, and keeps one record when notes are taken again", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE], "ordinary");
    await say(storyId, "Nine Coins adds that it rained all night.");
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(onScreen(storyId)[0]!.tellings).toHaveLength(1);
    t.play.undo(t.world, storyId);
    expect(onScreen(storyId)[0]!.tellings).toEqual([]);

    await say(storyId, "The truth about Nine Coins is out.");
    expect(onScreen(storyId)[0]!.out).not.toBeNull();
    t.play.undo(t.world, storyId);
    expect(onScreen(storyId)[0]!.out).toBeNull();
  });

  it("will not write down words that are not in the message", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE], "ordinary");
    t.connect({ model: "stand-in-bad-notes" });
    await say(storyId, "Nine Coins adds that it rained all night.");
    expect(onScreen(storyId)[0]!.tellings).toEqual([]);
  });

  it("tells one matter from another when she hides two", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE, TWO], "skilled");
    await say(storyId, "Nine Coins gives her answer (about the letter).");
    const [first, second] = onScreen(storyId);
    expect(first!.tellings).toEqual([]);
    expect(second!.tellings).toMatchObject([{ how: "told" }]);
    expect(narrator().last).toContain("STORY-ONE");
    expect(narrator().last).toContain("STORY-TWO");
  });

  it("can be marked as out by hand and taken back, changed with its record kept, and removed", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE, TWO], "ordinary");
    await say(storyId, "Nine Coins gives her answer.");
    const [first, second] = onScreen(storyId);

    t.play.truthOut(t.world, storyId, first!.id, "She told Sam herself.");
    expect(onScreen(storyId)[0]!.out).toMatchObject({ origin: "player", reason: "She told Sam herself." });
    expect(() => t.play.truthOut(t.world, storyId, first!.id, "")).toThrow(/already out/);
    t.play.truthBackIn(t.world, first!.id);
    expect(onScreen(storyId)[0]!.out).toBeNull();
    expect(() => t.play.truthBackIn(t.world, first!.id)).toThrow(/not marked by hand/);

    // Sent back with its id it is the same one, and what was told of it stays. The one left out goes.
    t.play.setCovers(t.world, nine(), [{ ...ONE, id: first!.id, story: "STORY-REWRITTEN she was at her sister's" }], "clumsy");
    const after = onScreen(storyId);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: first!.id, story: "STORY-REWRITTEN she was at her sister's", skill: "clumsy" });
    expect(after[0]!.tellings).toHaveLength(1);
    expect(after.find((c) => c.id === second!.id)).toBeUndefined();

    t.play.removeCover(t.world, first!.id);
    expect(onScreen(storyId)).toEqual([]);
    expect(() => t.play.removeCover(t.world, first!.id)).toThrow(/isn't on record/);
  });

  it("is never given to the character you play, and stops at three", async () => {
    await startStory(t);
    expect(() => t.play.setCovers(t.world, personId(t.world, "Sam Calloway"), [ONE], "ordinary")).toThrow(/character you play/);
    expect(() => t.play.setCovers(t.world, nine(), [ONE, TWO, ONE, TWO], "ordinary")).toThrow(/at most 3/);
    expect(engine()).toEqual([]);
  });

  describe("sealed", () => {
    const seal = (covers: CoverInput[] = [ONE]): void => {
      const made = setCovers(t.world, nine(), covers, "skilled", { byHand: false });
      expect(made.every((c) => c.sealed)).toBe(true);
    };

    it("is played without any screen being able to see it", async () => {
      const storyId = await startStory(t);
      seal();
      await say(storyId, "Nine Coins adds that it rained all night.");
      await say(storyId, "I sit down at the table.");
      expect(narrator().last).toContain("- Their answer: STORY-ONE");
      expect(narrator().last).toContain("- They have since added, and keep to it: it rained all night.");
      expect(engine()[0]!.tellings).toMatchObject([{ how: "added" }]);

      const state = t.play.getState(t.world, storyId);
      expect(state.covers).toEqual([]);
      for (const word of ["MATTER-ONE", "STORY-ONE", "TRUTH-ONE", "BECAUSE-ONE", "ADMITS-ONE"]) {
        expect(JSON.stringify(state)).not.toContain(word);
        expect(shown(storyId)).not.toContain(word);
        expect(noteTaker().all).not.toContain(word);
      }
      expect(shown(storyId)).not.toContain("<says>");
      expect(shown(storyId)).not.toContain("They have since added");
      // Nothing about the second reading reaches the notes the screen is shown.
      expect(JSON.stringify(state.notes)).not.toContain("answer");

      // On disk: scrambled where it is kept, absent from the prompt saved with the reply, and nowhere in the file in plain words.
      const rows = t.world.db.all<{ body: string }>("SELECT body FROM entries WHERE sealed = 1");
      expect(rows.length).toBe(2);
      expect(rows.every((r) => r.body.startsWith("s1:"))).toBe(true);
      const prompts = t.world.db.all<{ prompt: string | null }>("SELECT prompt FROM variants");
      expect(prompts.map((r) => r.prompt ?? "").join("\n")).not.toContain("STORY-ONE");
      const file = readFileSync(join(t.dir, "worlds", `${t.world.id}.db`)).toString("latin1");
      for (const word of ["MATTER-ONE", "STORY-ONE", "TRUTH-ONE", "BECAUSE-ONE", "ADMITS-ONE"]) expect(file).not.toContain(word);

      // The screen cannot mark it as out or remove it either.
      const id = engine()[0]!.id;
      expect(() => t.play.truthOut(t.world, storyId, id, "")).toThrow(/isn't on record/);
      expect(() => t.play.removeCover(t.world, id)).toThrow(/isn't on record/);
      expect(engine()).toHaveLength(1);
    });

    it("stands beside what is written by hand, and neither touches the other", async () => {
      const storyId = await startStory(t);
      seal([ONE, ONE, ONE]);
      // Three sealed things do not count against the three you may write.
      t.play.setCovers(t.world, nine(), [TWO, TWO, TWO], "clumsy");
      expect(onScreen(storyId)).toHaveLength(3);
      expect(engine()).toHaveLength(6);
      // Rewriting yours leaves the sealed ones, and their skill, alone.
      t.play.setCovers(t.world, nine(), [], "clumsy");
      expect(onScreen(storyId)).toEqual([]);
      expect(engine().map((c) => [c.sealed, c.skill])).toEqual([
        [true, "skilled"],
        [true, "skilled"],
        [true, "skilled"],
      ]);
      // And the app rewriting its own leaves yours alone.
      t.play.setCovers(t.world, nine(), [TWO], "ordinary");
      seal([]);
      expect(engine().map((c) => c.sealed)).toEqual([false]);
    });

    it("lets a sealed condition bear on a sealed answer, and not show through a visible one", async () => {
      const storyId = await startStory(t);
      t.play.setCovers(t.world, nine(), [TWO], "ordinary");
      const cornered = STARTER_CONDITIONS.find((c) => c.name === "Cornered")!;
      giveCondition(t.world, { ...cornered, cause: "", target: "", how: "", strength: 2, seen: "sealed" }, { personId: nine(), origin: "knife", since: "" });
      await say(storyId, "I sit down at the table.");
      expect(narrator().last).toContain("- They give this answer even when what is in plain sight says otherwise.");
      // The screen's copy is worked out as if the sealed condition were not there.
      expect(shown(storyId)).toContain("STORY-TWO");
      expect(shown(storyId)).not.toContain("in plain sight says otherwise");
    });

    it("says nothing when the keeper fails", async () => {
      const storyId = await startStory(t);
      seal();
      t.connect({ model: "stand-in-unreadable-notes" });
      await say(storyId, "Nine Coins adds that it rained all night.");
      expect(engine()[0]!.tellings).toEqual([]);
      const notes = t.play.getState(t.world, storyId).notes;
      expect(JSON.stringify(notes)).not.toContain("keeper");
      expect(JSON.stringify(notes)).not.toContain("STORY-ONE");
    });
  });
});
