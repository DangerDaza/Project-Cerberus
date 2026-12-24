// Recall under the conditions a real AI creates: hundreds of notes, and a long
// reply just before the question that shares words with many of them.
//
// The first long test with a real narrator put only 28 of 50 asked-about facts
// among the notes it was handed. The reply before each question was a thousand
// characters about something else, and the notes that matched it crowded out
// the one note that answered the question. These tests hold that door shut.

import { describe, expect, it } from "vitest";
import type { Fact } from "../../src/shared/types.ts";
import { MEMORY_LINES, recall, recallForNotes } from "../../src/server/memory/recall.ts";
import { cleanFoundBy } from "../../src/server/memory/words.ts";

const SAM = 1;
const MARA = 2;
const DAWN = 3;

function fact(id: number, text: string, aboutIds: number[] = [], knowerIds: number[] = [SAM, MARA]): Fact {
  return {
    id,
    text,
    about: [],
    foundBy: [],
    saidById: null,
    quest: "",
    questOf: null,
    aboutIds,
    knowerIds,
    since: "2026-03-03T19:40",
    ended: null,
    pinned: false,
    origin: "notes",
    edited: false,
    removed: false,
    live: true,
    source: { storyId: 1, storyTitle: "Test", sceneSeq: 1, messageId: 1000 + id, turnId: 500 + id, quote: text },
    createdAt: "2026-12-24T00:00:00Z",
  };
}

/** A few hundred notes of the kind a real note-taker writes about one street. */
function crowd(from: number): Fact[] {
  const things = ["canal", "collar", "lock", "poster", "towpath", "reward", "fence", "yard", "frost", "kettle", "plates", "shed"];
  const doings = ["walked along", "looked at", "talked about", "pointed to", "stood by", "came back from", "worried about", "was cold near"];
  const out: Fact[] = [];
  let id = from;
  for (let i = 0; i < 300; i++) {
    const a = things[i % things.length]!;
    const b = things[(i * 5 + 3) % things.length]!;
    const d = doings[i % doings.length]!;
    out.push(fact(id++, `Mara ${d} the ${a} and the ${b} with Sam on day ${i}.`, [MARA, SAM]));
  }
  return out;
}

const LONG_REPLY =
  "Mara sets the torn red collar down between you on the table and turns it over with one finger. " +
  "The towpath was frozen hard this morning, she says, and the lock gates had frost on them like fur. " +
  "She saw one of your posters by the canal lock, taped to the fence, already curling at the corners. " +
  "Nobody had rung about the reward. She pours the kettle and stacks the plates and looks out at the yard, " +
  "where the shed door is banging in the wind, and says the walk back along the canal took her twenty minutes.";

describe("recall with hundreds of notes and a long reply before the question", () => {
  it("still hands over the one old note that answers what was just asked", () => {
    const target = fact(5, "Mara's sister is called Odile.", [MARA]);
    const picked = recall({
      facts: [target, fact(6, "Our rent is due on the 28th of every month."), ...crowd(100)],
      storyId: 1,
      presentIds: [SAM, MARA],
      place: "The kitchen at number 9",
      storyTime: "2026-03-07T20:00",
      recentText: "I ask Mara what her sister's name is.",
      contextText: LONG_REPLY,
      inViewMessageIds: new Set(),
      limit: 24,
    });
    expect(picked).toHaveLength(24);
    expect(picked.map((p) => p.fact.text)).toContain("Mara's sister is called Odile.");
    // And it is among the strongest, not the last one squeezed in.
    const rank = [...picked].sort((a, b) => b.score - a.score).findIndex((p) => p.fact.id === target.id);
    expect(rank).toBeLessThan(3);
  });

  it("lets the message before the question pull notes in, but never outvote the question", () => {
    const answer = fact(5, "The boiler was last serviced in October.");
    const picked = recall({
      facts: [answer, ...crowd(100)],
      storyId: 1,
      presentIds: [SAM, MARA],
      place: "The kitchen at number 9",
      storyTime: "2026-03-07T20:00",
      recentText: "I ask Mara when the boiler was last serviced.",
      contextText: LONG_REPLY,
      inViewMessageIds: new Set(),
      limit: 24,
    });
    const strongest = [...picked].sort((a, b) => b.score - a.score)[0]!;
    expect(strongest.fact.id).toBe(answer.id);
    // The rest of the places go to notes about what was being talked about, each well behind the answer.
    expect(picked).toHaveLength(24);
    for (const p of picked) if (p.fact.id !== answer.id) expect(p.score).toBeLessThan(strongest.score / 2);
  });

  it("shows the note-taker the old fact that a new message has just made untrue", () => {
    const debt = fact(7, "Dawn owes the corner shop sixty pounds on the slate.", [DAWN], [SAM, DAWN]);
    const passage =
      "Dawn has paid off everything she owed the corner shop.\n" +
      "Dawn folds the receipt twice and puts it in her coat. Petra counted it out at the till this morning, " +
      "she says, every note, and crossed the page through in the book. She looks at the kerb where the lads are " +
      "kicking a can, and at Callum, and says nobody on this row can say she doesn't pay what she owes.";
    const shown = recall({
      facts: [debt, ...crowd(100)],
      storyId: 1,
      presentIds: [SAM, DAWN],
      place: "The end of the row",
      storyTime: "2026-03-05T18:00",
      recentText: passage,
      inViewMessageIds: new Set(),
      limit: 40,
    });
    const rank = [...shown].sort((a, b) => b.score - a.score).findIndex((p) => p.fact.id === debt.id);
    expect(rank).toBeGreaterThanOrEqual(0);
    expect(rank).toBeLessThan(5);
  });

  it("shows the note-taker an old fact the player's own words have replaced, under a long reply", () => {
    // From the first test with a real AI: the old note came 83rd when the list
    // was chosen by the whole passage, and was never ended.
    const old = fact(7, "Sam Calloway has a van, which Sam Calloway said was parked on Mill Lane on the evening of Tuesday 3 March 2026.", [SAM]);
    const otherVans = [
      fact(8, "Callum Reyes saw a grey van outside number 11 on Monday night.", [DAWN]),
      fact(9, "The grey van had a ladder on its roof and no number plate at the back.", []),
    ];
    const playerText = "I moved my van this morning. My van is parked behind the chapel.";
    const reply =
      "Mara looks up from the collar. Walter has both hands round his mug and is watching the fence, where the frost has not " +
      "lifted from the yard. She says the towpath by the canal lock was white over, and that one of the posters had come down " +
      "off the shed and blown against the kettle of fish that is the back lane. Nobody says anything about the reward. " +
      "Walter asks whether the plates were washed, and whether anybody walked the canal as far as the lock.";
    const shown = recallForNotes({
      facts: [old, ...otherVans, ...crowd(100)],
      storyId: 1,
      presentIds: [SAM, MARA],
      place: "The yard of number 9",
      storyTime: "2026-03-06T07:30",
      playerText,
      passageText: `${playerText}\n${reply}`,
    });
    expect(shown.length).toBeLessThanOrEqual(40);
    expect(shown.map((f) => f.id)).toContain(7);
    // In the order they happened, as the note-taker reads them.
    expect(shown.map((f) => f.id)).toEqual([...shown.map((f) => f.id)].sort((a, b) => a - b));
  });

  it("always includes a pinned note, however little it shares", () => {
    const pinned = { ...fact(9, "Tallow Row has only one working streetlight."), pinned: true };
    const picked = recall({
      facts: [pinned, ...crowd(100)],
      storyId: 1,
      presentIds: [SAM, MARA],
      place: "The kitchen at number 9",
      storyTime: "2026-03-07T20:00",
      recentText: "I ask Mara about the canal lock, the collar, the posters and the reward.",
      contextText: LONG_REPLY,
      inViewMessageIds: new Set(),
      limit: 24,
    });
    expect(picked.map((p) => p.fact.id)).toContain(9);
  });
});

// The second long test with a real narrator: "I ask Walter what work he did
// before he retired" shares nothing but a name with "Walter Brask was a
// signalman on the railway for thirty-one years". The note came 62nd and was
// not handed over, and the narrator made up another trade.
describe("a question that shares no words with its answer", () => {
  const WALTER = 4;
  const about = (from: number): Fact[] => {
    const things = ["ladder", "torch", "gate", "bin", "lead", "slippers", "fence", "bucket", "brush", "step"];
    const out: Fact[] = [];
    for (let i = 0; i < 120; i++) {
      out.push(fact(from + i, `Walter Brask stood by the ${things[i % things.length]} near the ${things[(i * 3 + 1) % things.length]} on day ${i}.`, [WALTER], [SAM, MARA, WALTER]));
    }
    return out;
  };
  const question = {
    storyId: 1,
    presentIds: [SAM, MARA, WALTER],
    place: "The yard of number 11",
    storyTime: "2026-03-08T16:00",
    recentText: "I ask Walter what work he did before he retired.",
    contextText: LONG_REPLY,
    inViewMessageIds: new Set<number>(),
    limit: MEMORY_LINES,
  };
  const job = fact(7, "Walter Brask was a signalman on the railway for thirty years.", [WALTER], [SAM, MARA, WALTER]);

  it("is lost among the notes about the same person when the note has only its own words", () => {
    const picked = recall({ ...question, facts: [job, ...about(100), ...crowd(400)] });
    expect(picked.map((p) => p.fact.id)).not.toContain(7);
  });

  it("is found by the words someone would ask with", () => {
    const found = { ...job, foundBy: ["job", "work", "trade", "career", "retired"] };
    const picked = recall({ ...question, facts: [found, ...about(100), ...crowd(400)] });
    expect(picked.map((p) => p.fact.id)).toContain(7);
    const rank = [...picked].sort((a, b) => b.score - a.score).findIndex((p) => p.fact.id === 7);
    expect(rank).toBeLessThan(3);
  });

  it("does not let those words pull a note in when the question is about something else", () => {
    const found = { ...job, foundBy: ["job", "work", "trade", "career", "retired"] };
    const picked = recall({ ...question, recentText: "I ask Walter where the torch is.", facts: [found, ...about(100), ...crowd(400)] });
    const rank = [...picked].sort((a, b) => b.score - a.score).findIndex((p) => p.fact.id === 7);
    expect(rank === -1 || rank > 10).toBe(true);
  });
});

describe("the words a note is also found by", () => {
  it("keeps single everyday words, each once, and at most eight", () => {
    expect(cleanFoundBy(["Job", "work", "job", "old trade", "a", "career", "retired", "living", "employment", "wage", "pension"], "Walter Brask was a signalman.")).toEqual([
      "job",
      "work",
      "old",
      "trade",
      "career",
      "retired",
      "living",
      "employment",
    ]);
  });

  it("drops a word the note already has, in any form, and words that carry no meaning", () => {
    expect(cleanFoundBy(["railway", "railways", "worked", "the", "before", "signalman"], "Walter Brask worked as a signalman on the railway.")).toEqual([]);
  });
});
