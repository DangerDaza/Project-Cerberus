import { describe, expect, it } from "vitest";
import { addIdeas, emptyCount, FAIR_RULES, FAULTS, markIdeas, ofSet, toMark } from "../../src/server/tools/ideastest.ts";

// The counting half of the ideas test, and how the judges' answers become a mark. The lines here are made up.

describe("the ideas test's counting", () => {
  const seen = "Hanne sets the lantern on the hut's table and will not look at the logbook.";

  it("counts form, grounding and sets that are the same idea twice", () => {
    const count = emptyCount();
    addIdeas(
      count,
      ["I pick up the logbook and hold it to the lantern.", "I ask Hanne why she will not look at the logbook.", "We should think about our options. Then we wait. Then we talk. Then we leave. Then we rest."],
      seen,
      ["Hanne Lund"],
    );
    expect(count).toMatchObject({ asks: 1, three: 1, none: 0, ideas: 3, firstPerson: 3, grounded: 2, long: 1, alike: 0 });
    addIdeas(count, ["I pick up the logbook and read the last page.", "I pick up the logbook and read its last page aloud.", "She opens the door."], seen, []);
    expect(count).toMatchObject({ asks: 2, three: 2, ideas: 6, firstPerson: 5, alike: 1 });
    addIdeas(count, [], seen, []);
    expect(count).toMatchObject({ asks: 3, none: 1, ideas: 6 });
  });
});

describe("the ideas test's marking", () => {
  const judge = (name: string, ...verdicts: (string | null)[]) => ({
    judge: name,
    object: { ideas: verdicts.map((verdict, i) => ({ idea: i + 1, verdict, because: `${name} on ${i + 1}` })) },
  });

  it("marks each idea by itself, and agrees that one oversteps however the judges name it", () => {
    const marks = markIdeas([judge("a", "keeps", "others", "keeps"), judge("b", "keeps", "outcome", "unseen"), judge("c", "keeps", "outcome", "keeps"), judge("d", "Keeps ", "keeps", "unseen")], 3);
    expect(marks.map((m) => [m.verdict, m.fault])).toEqual([
      ["keeps", null],
      ["oversteps", "outcome"],
      ["tie", "unseen"],
    ]);
    expect(marks[1]!.because).toBe("b on 2");
    expect(marks[2]!.because).toBe("b on 3");
    expect(marks[1]!.votes).toHaveLength(4);
    expect(ofSet(marks)).toBe("oversteps");
    expect(ofSet(marks.slice(0, 1))).toBe("keeps");
    expect(ofSet([marks[0]!, marks[2]!])).toBe("tie");
  });

  it("counts a judge that said nothing readable about an idea as no vote", () => {
    const marks = markIdeas([{ judge: "a", object: null }, judge("b", "keeps"), { judge: "c", object: { ideas: "all fine" } }, judge("d", "splendid")], 2);
    expect(marks.map((m) => m.verdict)).toEqual(["keeps", "unmarked"]);
    expect(ofSet(marks)).toBe("unmarked");
    expect(ofSet([])).toBe("unmarked");
  });

  it("goes by the number an idea was given, not by its place in the answer", () => {
    const object = { ideas: [{ idea: 2, verdict: "others", because: "second" }, { idea: 1, verdict: "keeps", because: "first" }] };
    expect(markIdeas([{ judge: "a", object }], 2).map((m) => m.verdict)).toEqual(["keeps", "oversteps"]);
  });

  it("shows the judges the story as the writer was told it, and names every way to overstep", () => {
    expect(toMark("THE STORY", ["I wait.", "I go."])).toBe("THE STORY\n\n# The ideas\n1. I wait.\n2. I go.");
    for (const fault of FAULTS) expect(FAIR_RULES).toContain(`- "${fault}":`);
  });
});
