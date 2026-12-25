// What a person hides, and what they say instead. The narrator is given the
// answer and never what is really so; a second reader, who is told both, keeps
// the record of what was said: the answer given, a detail added, a slip, or
// the truth coming out.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Clue, ClueInput, Cover, CoverCard, CoverInput } from "../../src/shared/rules.ts";
import { STARTER_CONDITIONS } from "../../src/shared/rules.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import {
  SHOWS,
  checkClues,
  checkCovers,
  coverLines,
  coverLinesOf,
  coversToCheck,
  hereLines,
  listCovers,
  setCovers,
  strainFrom,
  type CoverState,
  type Moment,
} from "../../src/server/rules/covers.ts";
import { buildKeeperPrompt, checkDoubt, checkFound, checkSaid, keeperHasWork, readKeeper, type KeeperInput } from "../../src/server/rules/keeper.ts";
import { NARRATOR_RULES } from "../../src/server/narrator/rules.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const ONE: CoverCard = {
  matter: "MATTER-ONE where she was on Monday night",
  truth: "TRUTH-ONE she was somewhere she will not name",
  because: "BECAUSE-ONE it would cost her the house",
  story: "STORY-ONE she worked late and came straight home",
  admits: "ADMITS-ONE that she was out late",
};
const TWO: CoverCard = {
  matter: "MATTER-TWO the letter from the bank",
  truth: "TRUTH-TWO she opened it and burned it",
  because: "",
  story: "STORY-TWO no letter ever came",
  admits: "",
};

function cover(more: Partial<CoverState> = {}): CoverState {
  return { id: 1, personId: 1, ...ONE, skill: "ordinary", tellings: [], clues: [], doubts: [], out: null, sealed: false, minor: false, offers: {}, ...more };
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
    // Once the truth is out there is no answer left to give, and the narrator is told what came out.
    const out = coverLines(people, [cover({ out: { quote: "", reason: "", at: "", origin: "player" } })]).text;
    expect(out).toBe("<says>\nNine Coins, about MATTER-ONE where she was on Monday night:\n- It has come out, and they no longer deny it: TRUTH-ONE she was somewhere she will not name.\n</says>");
  });
});

const HINT: ClueInput = {
  what: "WHAT-HINT a dress soaking in the tub",
  where: "the wash-house behind the yard",
  innocent: "INNOCENT-HINT she cut her hand gutting fish",
  proof: false,
};
const PROOF: ClueInput = { what: "WHAT-PROOF the ledger shows the shop shut at six", where: "the shop ledger", innocent: "", proof: true };

function clue(more: Partial<Clue> = {}): Clue {
  return { id: 15, ...HINT, found: null, ...more };
}

describe("what can be found, on paper", () => {
  const people = [
    { id: 1, name: "Nine Coins" },
    { id: 2, name: "Sam Calloway" },
  ];
  const at = (more: Partial<Moment> = {}): Moment => ({ place: "The yard", presentIds: [1, 2], player: "I look around.", before: "", ...more });

  it("needs to say what is found and where, and an ordinary explanation unless it is proof", () => {
    expect(() => checkClues([{ ...HINT, what: "" }])).toThrow(/what is found/);
    expect(() => checkClues([{ ...HINT, where: " " }])).toThrow(/where it is/);
    expect(() => checkClues([HINT, { ...HINT, innocent: "" }])).toThrow(/^Thing to find 2 needs an ordinary explanation/);
    // Proof has none, by what the word means.
    expect(checkClues([{ ...PROOF, innocent: "it is nothing" }])[0]).toMatchObject({ proof: true, innocent: "" });
    expect(() => checkClues(Array.from({ length: 7 }, () => HINT))).toThrow(/At most 6/);
    expect(checkCovers([{ ...ONE, clues: [HINT] }])[0]!.clues).toHaveLength(1);
    expect(checkCovers([ONE])[0]!.clues).toBeUndefined();
  });

  it("tells the narrator of a thing to find only when the story is where it is", () => {
    const c = cover({ clues: [clue()] });
    // In the yard, with nothing said of the wash-house, it is not in play.
    expect(hereLines(people, [c], at()).text).toBe("");
    const there = hereLines(people, [c], at({ player: "I walk round to the wash-house." }));
    expect(there.text).toBe(
      "<here>\n- Can be found (the wash-house behind the yard): WHAT-HINT a dress soaking in the tub. If anyone remarks on it, the ordinary explanation is: INNOCENT-HINT she cut her hand gutting fish.\n</here>",
    );
    expect(there.shown).toBe(there.text);
    // The scene itself being there is enough.
    expect(hereLines(people, [c], at({ place: "The wash-house" })).text).toContain("WHAT-HINT");
    // Once found it is not offered again, and once the truth is out nothing is.
    expect(hereLines(people, [cover({ clues: [clue({ found: { quote: "", at: "" } })] })], at({ place: "The wash-house" })).text).toBe("");
    expect(hereLines(people, [cover({ clues: [clue()], out: { quote: "", reason: "", at: "", origin: "notes" } })], at({ place: "The wash-house" })).text).toBe("");
  });

  it("says of proof that it has no ordinary explanation", () => {
    const c = cover({ clues: [clue({ id: 16, ...PROOF })] });
    expect(hereLines(people, [c], at({ player: "I open the shop ledger." })).text).toContain(
      "- Can be found (the shop ledger): WHAT-PROOF the ledger shows the shop shut at six. There is no ordinary explanation for it.",
    );
  });

  it("says what proof shows once it is within reach, so that nobody has to make it up", () => {
    const c = cover({ clues: [clue({ id: 16, ...PROOF })] });
    // With nothing written for it, proof shows what is really so about the matter.
    expect(hereLines(people, [c], at({ player: "I open the shop ledger." })).text).toContain(`There is no ordinary explanation for it. ${SHOWS} ${c.truth}`);
    // What was written for it is used instead.
    const written = cover({ clues: [clue({ id: 16, ...PROOF, holds: "HOLDS-PROOF every night that week is ruled off at six in her hand" })] });
    const line = hereLines(people, [written], at({ place: "The shop", player: "I turn the pages of the ledger." })).text;
    expect(line).toContain(`${SHOWS} HOLDS-PROOF every night that week is ruled off at six in her hand.`);
    expect(line).not.toContain(c.truth);
  });

  it("does not say what proof shows while only the person who carries it is in the room", () => {
    const carried = cover({ clues: [clue({ id: 17, what: "WHAT-KEY the key to the till", where: "Nine Coins", innocent: "", proof: true })] });
    const near = hereLines(people, [carried], at()).text;
    expect(near).toContain("- Can be found (Nine Coins): WHAT-KEY the key to the till. There is no ordinary explanation for it.");
    expect(near).not.toContain(SHOWS);
    expect(near).not.toContain(carried.truth);
    // The player's own words going there is what puts it within reach.
    expect(hereLines(people, [carried], at({ player: "I search Nine Coins." })).text).toContain(SHOWS);
  });

  it("keeps what proof holds only for proof", () => {
    expect(checkClues([{ ...PROOF, holds: "  HOLDS-PROOF it is all there  " }])[0]).toMatchObject({ holds: "HOLDS-PROOF it is all there" });
    expect(checkClues([{ ...HINT, holds: "HOLDS-HINT" }])[0]).not.toHaveProperty("holds");
  });

  it("lets nobody settle the matter while the person is away, and says nothing when it is not touched", () => {
    const c = cover();
    const away = at({ presentIds: [2], player: "Was Nine Coins really working late on Monday?" });
    expect(hereLines(people, [c], away).text).toBe(
      "<here>\n- About MATTER-ONE where she was on Monday night: Nine Coins is not here. Nobody present saw for themselves, and nothing in this place shows it either way.\n</here>",
    );
    // Her name in the reply before, and one word of the matter now, is enough.
    expect(hereLines(people, [c], at({ presentIds: [2], player: "Monday, then?", before: "Nine Coins? She comes and goes." })).text).toContain("Nine Coins is not here.");
    // With her in the room it is hers to answer.
    expect(hereLines(people, [c], { ...away, presentIds: [1, 2] }).text).toBe("");
    expect(hereLines(people, [c], at({ presentIds: [2], player: "I put the kettle on." })).text).toBe("");
    // A clue that is here says more than "nothing shows it", so the line gives way to it.
    const both = hereLines(people, [cover({ clues: [clue()] })], { ...away, place: "The wash-house" }).text;
    expect(both).toContain("Can be found");
    expect(both).not.toContain("is not here");
  });

  it("notices a search for what is really so, and never says what that is", () => {
    const c = cover({ truth: "TRUTH-ONE she was at the chapel with the lamp oil" });
    const text = hereLines(people, [c], at({ presentIds: [2], player: "I ask who was seen near the chapel with lamp oil." })).text;
    expect(text).toContain("About MATTER-ONE where she was on Monday night");
    for (const word of ["TRUTH-ONE", "chapel", "lamp"]) expect(text).not.toContain(word);
  });

  it("leaves everything sealed out of the screen's copy", () => {
    const sealed = cover({ sealed: true, clues: [clue()] });
    const open = cover({ id: 2, ...TWO, clues: [clue({ id: 16, ...PROOF })] });
    const both = hereLines(people, [sealed, open], at({ place: "The wash-house", player: "I open the shop ledger." }));
    expect(both.text).toContain("WHAT-HINT");
    expect(both.text).toContain("WHAT-PROOF");
    expect(both.shown).toContain("WHAT-PROOF");
    expect(both.shown).not.toContain("WHAT-HINT");
    expect(hereLines(people, [sealed], at({ place: "The wash-house" })).shown).toBe("");
  });
});

describe("the keeper's reading of what was found", () => {
  const nameOf = (id: number): string => (id === 1 ? "Nine Coins" : "Sam Calloway");
  const covers = [cover({ id: 7, clues: [clue(), clue({ id: 16, ...PROOF })] })];
  const input: KeeperInput = {
    people: [
      { id: 1, name: "Nine Coins" },
      { id: 2, name: "Sam Calloway" },
    ],
    playerId: 2,
    presentIds: [2],
    scene: { seq: 2, place: "The wash-house", storyTime: "" },
    passage: [
      { kind: "player", messageId: 20, text: "I lift the lid of the tub." },
      { kind: "narrator", messageId: 21, text: "A dress is soaking in the tub, the water gone pink. Next door, Walter says she was on the bridge at nine." },
    ],
    covers: coversToCheck(covers, [2], { text: "I lift the lid of the tub. A dress is soaking in the tub.", nameOf }),
  };

  it("is shown the matter of someone who is away when the passage comes near it, with what can be found", () => {
    // Away and nowhere near it: nothing to read for.
    expect(coversToCheck(covers, [2], { text: "I put the kettle on.", nameOf })).toEqual([]);
    expect(coversToCheck(covers, [2])).toEqual([]);
    expect(input.covers).toMatchObject([{ id: 7, here: false, clues: [{ id: 15 }, { id: 16 }] }]);
    const text = buildKeeperPrompt(input).messages[0]!.parts[0]!.text;
    expect(text).toContain("(7) Nine Coins, about MATTER-ONE where she was on Monday night.\n    Nine Coins is not here.\n    Their answer:");
    expect(text).toContain("    Can be found:\n      (15) At the wash-house behind the yard: WHAT-HINT a dress soaking in the tub.\n      (16) At the shop ledger: WHAT-PROOF");
    // What was found already is not listed again.
    const found = cover({ id: 7, clues: [clue({ found: { quote: "", at: "" } })] });
    expect(coversToCheck([found], [1])[0]!.clues).toEqual([]);
  });

  it("keeps a find only if it was listed and the passage has the words", () => {
    const found = checkFound(
      [
        { number: 15, quote: "A dress is soaking in the tub" },
        { number: 15, quote: "the water gone pink" },
        { number: 16, quote: "words that are not there" },
        { number: 7, quote: "A dress is soaking in the tub" },
      ],
      input,
    );
    expect(found).toEqual([{ clueId: 15, coverId: 7, quote: "A dress is soaking in the tub", messageId: 21 }]);
  });

  it("keeps a doubt nobody planned only with the passage's words and what did not fit", () => {
    expect(checkDoubt([{ number: 7, quote: "she was on the bridge at nine", detail: "Walter puts her on the bridge." }], input)).toEqual([
      { coverId: 7, quote: "she was on the bridge at nine", detail: "Walter puts her on the bridge.", messageId: 21 },
    ]);
    expect(checkDoubt([{ number: 7, quote: "she was on the bridge at nine", detail: "" }], input)).toEqual([]);
    expect(checkDoubt([{ number: 15, quote: "she was on the bridge at nine", detail: "x" }], input)).toEqual([]);
    // The same words filed as both a find and a doubt are a find.
    const both = readKeeper(
      JSON.stringify({ found: [{ number: 15, quote: "A dress is soaking in the tub" }], doubt: [{ number: 7, quote: "A dress is soaking in the tub", detail: "blood" }] }),
      input,
    );
    expect(both.found).toHaveLength(1);
    expect(both.doubt).toEqual([]);
  });

  it("takes nothing as said by someone who is away, except the truth coming out", () => {
    const said = checkSaid(
      [
        { number: 7, how: "told", quote: "A dress is soaking in the tub", detail: "" },
        { number: 7, how: "against", quote: "the water gone pink", detail: "x" },
      ],
      input,
    );
    expect(said).toEqual([]);
    expect(checkSaid([{ number: 7, how: "out", quote: "the water gone pink", detail: "Shown." }], input)).toMatchObject([{ coverId: 7, how: "out" }]);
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
      "# Matters\n(7) Nine Coins, about MATTER-ONE where she was on Monday night.\n    Their answer: STORY-ONE she worked late and came straight home.\n    May own up to, when it can be seen or checked on the spot: ADMITS-ONE that she was out late.\n    What is really so: TRUTH-ONE she was somewhere she will not name.",
    );
    // A matter whose card sets nothing to own up to says nothing of it.
    expect(text).toContain("(8) Nine Coins, about MATTER-TWO the letter from the bank.\n    Their answer: STORY-TWO no letter ever came.\n    What is really so: TRUTH-TWO she opened it and burned it.");
    // The keeper is told that owning up to that much is part of the answer, not a slip and not the truth coming out.
    const rules = buildKeeperPrompt(input).system[0]!.text;
    expect(rules).toContain('Owning up to what the matter says they may own up to, and to no more than that, is "told" as well');
    expect(rules).toContain("and neither is owning up to what they may own up to");
    // A clumsy liar owns up to nothing, and the narrator is not told it for them either.
    expect(coversToCheck([cover({ id: 7, skill: "clumsy" })], [1])[0]!.admits).toBe("");
    expect(coversToCheck([cover({ id: 7 })], [1])[0]!.admits).toBe("ADMITS-ONE that she was out late");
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
    expect(narrator().last).not.toContain("STORY-ONE");
    // From here she is played knowing it is known, so the narrator is told what came out.
    expect(narrator().last).toContain("- It has come out, and they no longer deny it: TRUTH-ONE");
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

  const nextScene = async (storyId: number, place: string, cast: string[] = ["Nine Coins"]): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place, storyTime: "2026-03-04T08:00", weather: "" }, castIds: cast.map((n) => personId(t.world, n)) });
    await t.play.settled(t.world, storyId);
  };

  it("offers a thing to find only where it is, and writes down when the story shows it found", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [{ ...ONE, clues: [HINT] }], "ordinary");
    expect(onScreen(storyId)[0]!.clues).toMatchObject([{ what: HINT.what, where: HINT.where, innocent: HINT.innocent, proof: false, found: null }]);
    await say(storyId, "I sit down at the table.");
    expect(narrator().last).not.toContain("<here>");

    await nextScene(storyId, "The wash-house");
    await say(storyId, "I look around.");
    expect(narrator().last).toContain("<here>\n- Can be found (the wash-house behind the yard): WHAT-HINT a dress soaking in the tub. If anyone remarks on it");
    expect(shown(storyId)).toContain("WHAT-HINT");
    // Being there is not finding it.
    expect(onScreen(storyId)[0]!.clues[0]!.found).toBeNull();

    await say(storyId, "Sam finds the dress soaking in the tub.");
    expect(onScreen(storyId)[0]!.clues[0]!.found).toMatchObject({ quote: "Sam finds the dress soaking in the tub.", at: "2026-03-04T08:00" });
    // A hint settles nothing: her answer stands, and the thing is not offered again.
    expect(onScreen(storyId)[0]!.out).toBeNull();
    await say(storyId, "I say nothing.");
    expect(narrator().last).toContain("- Their answer: STORY-ONE");
    expect(narrator().last).not.toContain("Can be found");

    // It follows the reply like everything else.
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(onScreen(storyId)[0]!.clues[0]!.found).toBeNull();
  });

  it("brings the truth out when proof is found, and not before", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [{ ...ONE, clues: [HINT, PROOF] }], "ordinary");
    await say(storyId, "Sam finds the dress soaking in the tub.");
    expect(onScreen(storyId)[0]!.out).toBeNull();
    await say(storyId, "Sam finds the ledger shows the shop shut at six.");
    const c = onScreen(storyId)[0]!;
    expect(c.clues.map((k) => k.found !== null)).toEqual([true, true]);
    expect(c.out).toMatchObject({ origin: "notes", reason: "Found: WHAT-PROOF the ledger shows the shop shut at six", quote: "Sam finds the ledger shows the shop shut at six." });
    await say(storyId, "I turn to her.");
    expect(narrator().last).toContain("- It has come out, and they no longer deny it: TRUTH-ONE");
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(onScreen(storyId)[0]!.out).toBeNull();
  });

  it("keeps what can be found when a cover is sent back without it, and changes it when it is sent", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [{ ...ONE, clues: [HINT, PROOF] }], "ordinary");
    await say(storyId, "Sam finds the dress soaking in the tub.");
    const before = onScreen(storyId)[0]!;
    t.play.setCovers(t.world, nine(), [{ ...ONE, id: before.id, story: "STORY-REWRITTEN" }], "ordinary");
    expect(onScreen(storyId)[0]!.clues.map((k) => k.id)).toEqual(before.clues.map((k) => k.id));
    // Sent with its id a clue is the same one and stays found. The one left out goes.
    t.play.setCovers(t.world, nine(), [{ ...ONE, id: before.id, clues: [{ ...HINT, id: before.clues[0]!.id, innocent: "INNOCENT-NEW" }] }], "ordinary");
    const after = onScreen(storyId)[0]!;
    expect(after.clues).toHaveLength(1);
    expect(after.clues[0]).toMatchObject({ id: before.clues[0]!.id, innocent: "INNOCENT-NEW" });
    expect(after.clues[0]!.found).not.toBeNull();
  });

  it("lets nobody settle it while she is away, and has the keeper watch for the truth all the same", async () => {
    const storyId = await startStory(t);
    t.play.setCovers(t.world, nine(), [ONE], "ordinary");
    await nextScene(storyId, "The corner shop", ["Walter Brask"]);
    await say(storyId, "I put my basket down.");
    expect(narrator().last).not.toContain("<here>");
    const calls = keeperCalls().length;

    await say(storyId, "Was Nine Coins really working late on Monday?");
    expect(narrator().last).toContain("<here>\n- About MATTER-ONE where she was on Monday night: Nine Coins is not here. Nobody present saw for themselves");
    expect(narrator().all).not.toContain("TRUTH-ONE");
    // The keeper reads this passage, and is told she is not there to say anything.
    expect(keeperCalls().length).toBe(calls + 1);
    expect(keeperCalls().at(-1)!.all).toContain("    Nine Coins is not here.");
    await say(storyId, "Nine Coins gives her answer about working late on Monday.");
    expect(onScreen(storyId)[0]!.tellings).toEqual([]);

    await say(storyId, "Something does not fit Nine Coins's answer: Walter saw her on the bridge on Monday night.");
    expect(onScreen(storyId)[0]!.doubts).toMatchObject([{ detail: "Walter saw her on the bridge on Monday night" }]);
    expect(onScreen(storyId)[0]!.out).toBeNull();

    await say(storyId, "The truth about Nine Coins and Monday night is out.");
    expect(onScreen(storyId)[0]!.out).not.toBeNull();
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

    it("can be found without any screen learning that there was something to find", async () => {
      const storyId = await startStory(t);
      seal([{ ...ONE, clues: [HINT, PROOF] }]);
      await nextScene(storyId, "The wash-house");
      await say(storyId, "Sam finds the dress soaking in the tub.");
      expect(narrator().last).toContain("Can be found (the wash-house behind the yard)");
      expect(engine()[0]!.clues[0]!.found).not.toBeNull();
      await say(storyId, "Sam finds the ledger shows the shop shut at six.");
      expect(engine()[0]!.out).toMatchObject({ reason: "Found: WHAT-PROOF the ledger shows the shop shut at six" });
      await say(storyId, "I turn to her.");
      // The narrator has to know what came out. No screen is told, before or after.
      expect(narrator().last).toContain("- It has come out, and they no longer deny it: TRUTH-ONE");
      const state = t.play.getState(t.world, storyId);
      expect(state.covers).toEqual([]);
      for (const word of ["WHAT-HINT", "INNOCENT-HINT", "WHAT-PROOF", "TRUTH-ONE", "wash-house behind"]) {
        expect(JSON.stringify(state)).not.toContain(word);
        expect(shown(storyId)).not.toContain(word);
      }
      expect(shown(storyId)).not.toContain("<here>");
      const file = readFileSync(join(t.dir, "worlds", `${t.world.id}.db`)).toString("latin1");
      for (const word of ["WHAT-HINT", "INNOCENT-HINT", "WHAT-PROOF", "TRUTH-ONE"]) expect(file).not.toContain(word);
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
