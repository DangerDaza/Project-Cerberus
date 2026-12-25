import { describe, expect, it } from "vitest";
import { addIdeas, emptyCount } from "../../src/server/tools/ideastest.ts";

// The counting half of the ideas test. The lines here are made up.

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
