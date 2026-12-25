// What rests on someone's word, and what the story has shown.
//
// A line on record that somebody only said is not a fact. The reader of each
// reply is told which lines those are. When the story later shows the thing,
// it becomes a fact with its own proof. When people only say it again, what
// is noted from them rests on a word too, whatever the reader calls it.

import { describe, expect, it } from "vitest";
import type { Fact } from "../../src/shared/types.ts";
import { NOTE_RULES, buildNotesPrompt, checkNotes, forTheList, leansOn, saysAgain, speakerOf, speaksOf, type NotesInput, type RawNotes } from "../../src/server/memory/notetaker.ts";
import { nameWords } from "../../src/server/rules/quests.ts";
import { claimOf } from "../../src/server/rules/rumours.ts";

const HANNE = 1;
const PIET = 2;
const JORY = 3;
const PEOPLE = [
  { id: HANNE, name: "Hanne Lund" },
  { id: PIET, name: "Piet Oduya" },
  { id: JORY, name: "Jory" },
];
const WHO = nameWords(PEOPLE);

function line(id: number, text: string, more: Partial<Fact> = {}): Fact {
  return {
    id,
    text,
    about: [],
    foundBy: [],
    aboutIds: [],
    knowerIds: [HANNE, PIET],
    saidById: null,
    quest: "",
    questOf: null,
    since: "",
    ended: null,
    pinned: false,
    origin: "notes",
    edited: false,
    removed: false,
    live: true,
    source: { storyId: 1, storyTitle: "Test", sceneSeq: 1, messageId: 900 + id, turnId: 800 + id, quote: text },
    createdAt: "2026-12-25T00:00:00Z",
    ...more,
  };
}

const CLAIM = line(11, "Piet Oduya told Hanne Lund that Jory sank the harbour master's skiff on purpose.", { saidById: PIET, about: ["Piet Oduya", "Hanne Lund", "Jory"], aboutIds: [PIET, HANNE, JORY] });
const BOAT = line(12, "Piet Oduya's boat is tied up at the east jetty.", { about: ["Piet Oduya"], aboutIds: [PIET] });

function input(passage: string, onRecord: Fact[] = [CLAIM, BOAT]): NotesInput {
  return {
    people: PEOPLE,
    places: [],
    playerId: HANNE,
    presentIds: [HANNE, PIET],
    scene: { seq: 3, place: "The east jetty", storyTime: "2026-05-02T10:00" },
    onRecord,
    passage: [{ kind: "narrator", messageId: 77, text: passage }],
  };
}

function raw(notes: unknown[]): RawNotes {
  return { notes, ended: [], learned: [], over: [], body: [], moved: [], settled: [], said: [], found: [], doubt: [], heard: [] };
}

describe("what the reader of a reply is told about a line that rests on someone's word", () => {
  it("is shown which lines on record those are, and whose word", () => {
    const text = buildNotesPrompt(input("Nothing much happens.")).messages[0]!.parts[0]!.text;
    expect(text).toContain("[11] Piet Oduya told Hanne Lund that Jory sank the harbour master's skiff on purpose. (rests on Piet Oduya's word)");
    expect(text).toContain("[12] Piet Oduya's boat is tied up at the east jetty.\n");
  });

  it("is told what to do when the story shows it, and when people only repeat it", () => {
    expect(NOTE_RULES).toContain("If the new passage itself shows the thing");
    expect(NOTE_RULES).toContain("Ten people repeating a thing do not make it so.");
    expect(NOTE_RULES).toContain("One thing counts as taking place in this passage although it began earlier");
  });
});

describe("how a note is to be worded", () => {
  it("holds one thing in one plain sentence, and may say he, she or they once the name is in the note", () => {
    expect(NOTE_RULES).toContain("One note holds one thing, in one plain sentence of the kind a person would say.");
    // What is left out is what stood around the thing, never when or where it was: the story is asked about days.
    expect(NOTE_RULES).toContain("Keep the day, the time and the place the passage gives for the thing: they are part of it.");
    expect(NOTE_RULES).toContain("Give each person their full name the first time the note mentions them.");
    expect(NOTE_RULES).toContain('never "he", "she" or "they" for someone the note has not named');
    expect(NOTE_RULES).not.toContain('Never write "he", "she", "they"');
  });

  it("keeps who was told out of a note of what someone said, so that it reads as a person would say it", () => {
    expect(NOTE_RULES).toContain('Who was told goes in "knows" and not into the note.');
    expect(NOTE_RULES).not.toMatch(/ told (?:Hanne Lund|Piet Oduya|Jory) that /);
  });

  it("gives no example of what someone said that the claim could not be taken out of", () => {
    const examples = [...NOTE_RULES.matchAll(/"([A-Z][^"]* said that [^"]*)"/g)].map((m) => m[1]!);
    expect(examples.length).toBeGreaterThanOrEqual(4);
    for (const example of examples) expect(claimOf(example), example).not.toBeNull();
  });

  it("does not count a question asked in passing as a note", () => {
    expect(NOTE_RULES).toContain("A question asked in passing is not a note.");
  });
});

describe("taking what was claimed out of a note", () => {
  it("reads the plain shape, and leaves the speaker's own he or she as it is", () => {
    expect(claimOf("Hanne Lund said that Piet Oduya cut Jory's nets.")).toBe("Piet Oduya cut Jory's nets.");
    expect(claimOf("Hanne Lund said that she was at the mill all night.")).toBe("She was at the mill all night.");
  });

  it("still reads a note that names who was told, as worlds played before have them", () => {
    expect(claimOf("Piet Oduya told Hanne Lund that Jory sank the harbour master's skiff on purpose.")).toBe("Jory sank the harbour master's skiff on purpose.");
  });

  it("takes the first speaker's claim whole when the claim is itself about something said", () => {
    expect(claimOf("Hanne Lund said that Piet Oduya told Jory that the nets were cut.")).toBe("Piet Oduya told Jory that the nets were cut.");
  });

  it("finds no claim in a note that is not of that shape", () => {
    expect(claimOf("Piet Oduya's boat is tied up at the east jetty.")).toBeNull();
  });
});

describe("finding who is speaking where a quote stands", () => {
  const passage = input('The tide is out and the mud shines.\n\n[Piet Oduya] "Jory sank that skiff on purpose, mark me." He spits over the rail.\n\nThe skiff lies on its side below the wall, a plank stove in.').passage;

  it("names the speaker of the paragraph", () => {
    expect(speakerOf("Jory sank that skiff on purpose", passage, PEOPLE)).toBe("Piet Oduya");
  });

  it("names nobody for narration, or for words that are not there", () => {
    expect(speakerOf("The skiff lies on its side below the wall", passage, PEOPLE)).toBeNull();
    expect(speakerOf("the skiff was never his", passage, PEOPLE)).toBeNull();
  });
});

describe("telling a claim said again from something else", () => {
  it("knows it in other words, with the names left out of the count", () => {
    expect(saysAgain(CLAIM.text, "Hanne Lund believes Jory sank the skiff on purpose.", WHO)).toBe(true);
    expect(saysAgain(CLAIM.text, "Jory mends nets for Piet Oduya on Fridays.", WHO)).toBe(false);
    expect(saysAgain(CLAIM.text, "Jory.", WHO)).toBe(false);
  });
});

describe("a note read out of someone's mouth that says such a line again", () => {
  const SAID = 'The tide is out.\n\n[Hanne Lund] "So Jory sank the skiff on purpose. I would not have thought it of him."\n\nThe skiff lies on its side below the wall, a plank stove in from the inside.';

  it("rests on that person's word, though its reader called it a fact, and is never something that happened", () => {
    const out = checkNotes(
      raw([{ text: "Jory sank the harbour master's skiff on purpose.", about: ["Jory"], knows: "present", said_by: "", happened: "open", quote: "So Jory sank the skiff on purpose" }]),
      input(SAID),
    );
    expect(out.notes).toMatchObject([{ saidById: HANNE, happened: "" }]);
  });

  it("is a fact when the storyteller's own narration shows it", () => {
    const out = checkNotes(
      raw([{ text: "The harbour master's skiff was sunk on purpose: a plank is stove in from the inside.", about: ["Jory"], knows: "present", said_by: "", happened: "open", outside: "The harbour master's skiff lies sunk below the wall.", quote: "a plank stove in from the inside" }]),
      input(SAID),
    );
    expect(out.notes).toMatchObject([{ saidById: null, happened: "open", outside: "The harbour master's skiff lies sunk below the wall." }]);
  });

  it("is left alone when it says something else, or the line on record has been ended", () => {
    const other = checkNotes(raw([{ text: "Hanne Lund thinks well of Jory.", about: ["Jory", "Hanne Lund"], knows: "present", said_by: "", quote: "I would not have thought it of him" }]), input(SAID));
    expect(other.notes).toMatchObject([{ saidById: null }]);
    const ended = { ...CLAIM, ended: { id: 1, until: "", reason: "Piet took it back.", quote: "", origin: "notes" as const } };
    const gone = checkNotes(
      raw([{ text: "Jory sank the harbour master's skiff on purpose.", about: ["Jory"], knows: "present", said_by: "", quote: "So Jory sank the skiff on purpose" }]),
      input(SAID, [ended, BOAT]),
    );
    expect(gone.notes).toMatchObject([{ saidById: null }]);
  });

  it("marks a claim grave only when it rests on someone's word", () => {
    const out = checkNotes(
      raw([
        { text: "Piet Oduya told Hanne Lund that Jory has been taking fish from her smokehouse.", about: ["Jory", "Piet Oduya", "Hanne Lund"], knows: "present", said_by: "Piet Oduya", grave: true, quote: "The tide is out" },
        { text: "The skiff lies on its side below the wall.", about: [], knows: "present", said_by: "", grave: true, quote: "The skiff lies on its side below the wall" },
      ]),
      input(SAID),
    );
    expect(out.notes.map((n) => n.grave)).toEqual([true, false]);
  });
});

describe("what is passed on of something anyone could come to know", () => {
  const FOUND = "The harbour master holds up his lantern. The lamp of the east jetty hangs smashed on its post, glass all over the planks.";
  const note = (more: Record<string, unknown>): unknown => ({ text: "The harbour master found the lamp of the east jetty smashed.", about: [], knows: "present", said_by: "", happened: "open", quote: "The lamp of the east jetty hangs smashed on its post", ...more });
  /** What only those who were there could know, already on this story's record. */
  const HIDDEN = [{ text: "Piet Oduya smashed the lamp of the east jetty with a boathook in the night.", aboutIds: [PIET] }];

  it("is the sentence written for those who were not there, never the note", () => {
    const out = checkNotes(raw([note({ outside: "The lamp of the east jetty has been smashed." })]), { ...input(FOUND), hidden: HIDDEN });
    expect(out.notes).toMatchObject([{ happened: "open", outside: "The lamp of the east jetty has been smashed." }]);
  });

  it("travels only with those who were there when no such sentence is given and the note names someone", () => {
    const named = { text: "Piet Oduya found the lamp of the east jetty smashed.", about: ["Piet Oduya"] };
    const out = checkNotes(raw([note(named), note({ ...named, text: "Jory swept the glass off the planks of the east jetty.", about: ["Jory"], outside: "   ", quote: "glass all over the planks" })]), input(FOUND));
    expect(out.notes.map((n) => [n.happened, n.outside])).toEqual([
      ["witnessed", ""],
      ["witnessed", ""],
    ]);
  });

  it("goes out as it stands when no such sentence is given and the note names nobody", () => {
    const out = checkNotes(raw([note({})]), input(FOUND));
    expect(out.notes).toMatchObject([{ happened: "open", outside: "The harbour master found the lamp of the east jetty smashed." }]);
  });

  it("travels only with those who were there when the sentence names who a hidden line is about and speaks of that line", () => {
    const out = checkNotes(raw([note({ outside: "Piet Oduya smashed the lamp of the east jetty." })]), { ...input(FOUND), hidden: HIDDEN });
    expect(out.notes).toMatchObject([{ happened: "witnessed", outside: "" }]);
  });

  it("is left alone when it names that person for something else", () => {
    const out = checkNotes(raw([note({ text: "Piet Oduya has taken the east berth.", outside: "Piet Oduya's boat lies at the east berth.", quote: "The harbour master holds up his lantern" })]), { ...input(FOUND), hidden: HIDDEN });
    expect(out.notes).toMatchObject([{ happened: "open" }]);
  });

  it("gives no such sentence for anything else", () => {
    const out = checkNotes(raw([note({ happened: "witnessed", outside: "The lamp has been smashed." }), note({ text: "Glass lies on the planks.", happened: "", outside: "Glass.", quote: "glass all over the planks" })]), input(FOUND));
    expect(out.notes.map((n) => n.outside)).toEqual(["", ""]);
  });

  it("puts on the world's list only that sentence and the people it names", () => {
    const text = "The harbour master found the lamp of the east jetty smashed, which Piet Oduya did in the night with a boathook.";
    const open = { happened: "open" as const, text, outside: "Hanne Lund's lamp on the east jetty has been smashed.", aboutIds: [PIET, HANNE] };
    // The note is about Piet Oduya too. The line other stories read is not, and neither is the name beside it.
    expect(forTheList(open, PEOPLE)).toEqual({ what: "Hanne Lund's lamp on the east jetty has been smashed.", whoIds: [HANNE] });
    // What only those who were there could know goes on whole: it travels with nobody else.
    expect(forTheList({ ...open, happened: "witnessed", outside: "" }, PEOPLE)).toEqual({ what: text, whoIds: [PIET, HANNE] });
  });

  it("tells its reader so", () => {
    expect(NOTE_RULES).toContain('"outside"');
    expect(NOTE_RULES).toContain('An "open" note with nothing in "outside" is treated as "witnessed".');
  });
});

describe("a debt, a promise or a goal taken on because of what someone said", () => {
  const SWORN = '[Piet Oduya] "The harbour master has been selling berths for years, I tell you."\n\n[Hanne Lund] "Then I will have him out of that office before the regatta."';
  const people = [...PEOPLE, { id: 4, name: "Arne Vik" }];
  const claim = { text: "Piet Oduya said that Arne Vik has been selling berths for years.", about: ["Arne Vik", "Piet Oduya"], knows: "present", said_by: "Piet Oduya", grave: true, quote: "has been selling berths for years" };
  const goal = { text: "Hanne Lund means to have Arne Vik put out of his office for selling berths.", about: ["Hanne Lund", "Arne Vik"], knows: "present", said_by: "", open: "goal", quote: "Then I will have him out of that office before the regatta" };

  it("rests on the word the claim rests on, though both were read from the same passage, in either order", () => {
    for (const notes of [
      [claim, goal],
      [goal, claim],
    ]) {
      const out = checkNotes(raw(notes), { ...input(SWORN, [BOAT]), people });
      const kept = out.notes.find((n) => n.quest === "goal");
      expect(kept).toMatchObject({ saidById: PIET, quest: "goal", happened: "" });
      expect(out.notes.find((n) => n.quest === "")).toMatchObject({ saidById: PIET, grave: true });
    }
  });

  it("rests on the word of a line already on record too", () => {
    const onRecord = line(21, "Piet Oduya said that Arne Vik has been selling berths for years.", { saidById: PIET, about: ["Arne Vik", "Piet Oduya"], aboutIds: [4, PIET] });
    const out = checkNotes(raw([goal]), { ...input(SWORN, [onRecord, BOAT]), people });
    expect(out.notes).toMatchObject([{ saidById: PIET, quest: "goal" }]);
  });

  it("is left alone when it is about someone else, or about something else", () => {
    const other = { ...goal, text: "Hanne Lund means to mend Jory's nets before the regatta.", about: ["Hanne Lund", "Jory"] };
    const out = checkNotes(raw([claim, other]), { ...input(SWORN, [BOAT]), people });
    expect(out.notes.find((n) => n.quest === "goal")).toMatchObject({ saidById: null });
  });

  it("knows a note that only speaks of a line in passing", () => {
    expect(leansOn(claim.text, "Hanne Lund means to see Arne Vik answer for selling the berths.", nameWords(people))).toBe(true);
    expect(leansOn(claim.text, "Hanne Lund means to win the regatta.", nameWords(people))).toBe(false);
    expect(leansOn(claim.text, "Arne Vik.", nameWords(people))).toBe(false);
  });

  it("tells its reader so", () => {
    expect(NOTE_RULES).toContain("The same holds inside one passage.");
  });
});

describe("a debt, a promise or a goal that only shares words with what someone said", () => {
  const people = [...PEOPLE, { id: 4, name: "Arne Vik" }];
  const who = nameWords(people);
  const promiseBy = (text: string, quote: string, more: Record<string, unknown> = {}) => ({ text, about: ["Hanne Lund", "Piet Oduya"], knows: "present", said_by: "", open: "promise", quote, ...more });
  const sayerOf = (passage: string, onRecord: Fact[], note: Record<string, unknown>, places: string[] = []): number | null => {
    const out = checkNotes(raw([note]), { ...input(passage, onRecord), people, places });
    return out.notes.find((n) => n.quest !== "")!.saidById;
  };

  it("counts what was claimed, not when, how many or where", () => {
    // A weekday and a sum are all the two share.
    expect(speaksOf("Piet Oduya said that Arne Vik took thirty crowns from the till on Friday.", "Hanne Lund promised to pay Piet Oduya thirty crowns on Friday.", who)).toBeNull();
    // Said again in other words: most of what was claimed is there.
    expect(speaksOf("Piet Oduya said that Arne Vik took thirty crowns from the till on Friday.", "Hanne Lund means to make Arne Vik give back what he took from the till.", who)).toEqual({ hit: 2, of: 3 });
    // Nothing is left of a claim that was only a day and a number.
    expect(speaksOf("Piet Oduya said that it was on Friday at nine.", "Hanne Lund promised to come on Friday at nine.", who)).toBeNull();
  });

  it("is left plain when it shares only a day and a sum with a claim on record", () => {
    const passage = '[Hanne Lund] "You will have your thirty crowns on Friday, Piet."';
    const claim = line(21, "Piet Oduya said that Arne Vik took thirty crowns from the till on Friday.", { saidById: PIET, about: ["Arne Vik", "Piet Oduya"], aboutIds: [4, PIET] });
    expect(sayerOf(passage, [claim, BOAT], promiseBy("Hanne Lund promised to pay Piet Oduya thirty crowns on Friday.", "You will have your thirty crowns on Friday"))).toBeNull();
  });

  it("is left plain when it shares only the name of a place with a claim on record", () => {
    const passage = '[Hanne Lund] "I will bring the nets round to the Old Salt Store myself, Piet."';
    const claim = line(22, "Piet Oduya said that Jory sleeps at the Old Salt Store.", { saidById: PIET, about: ["Jory", "Piet Oduya"], aboutIds: [JORY, PIET] });
    const note = promiseBy("Hanne Lund promised to bring Piet Oduya's nets to the Old Salt Store.", "I will bring the nets round to the Old Salt Store myself");
    // Without the world's places the words of the name would pass for the matter itself.
    expect(speaksOf(claim.text, note.text, who)).not.toBeNull();
    expect(sayerOf(passage, [{ ...claim, about: ["Jory", "Piet Oduya"], aboutIds: [JORY, PIET] }, BOAT], { ...note, about: ["Hanne Lund", "Piet Oduya", "Jory"] }, ["The Old Salt Store"])).toBeNull();
  });

  it("borrows nothing from a line that is itself a debt, a promise or a goal", () => {
    const passage = '[Hanne Lund] "Then I will mend the sail before the regatta as well."';
    // A promise that rests on a word (rightly or not) is someone's undertaking, not word about the world.
    const sworn = line(23, "Jory promised to mend Piet Oduya's sail before the regatta.", { saidById: PIET, quest: "promise", about: ["Jory", "Piet Oduya"], aboutIds: [JORY, PIET] });
    expect(sayerOf(passage, [sworn, BOAT], promiseBy("Hanne Lund promised to mend Piet Oduya's sail before the regatta.", "Then I will mend the sail before the regatta as well"))).toBeNull();
  });

  it("rests on the claim it says most of, not on the first one found", () => {
    const passage = '[Hanne Lund] "If Arne has been watering the lamp oil, I will have him answer for it."';
    const first = line(24, "Jory said that Arne Vik has been short with the lamp boys.", { saidById: JORY, about: ["Arne Vik", "Jory"], aboutIds: [4, JORY] });
    const best = line(25, "Piet Oduya said that Arne Vik has been watering the lamp oil.", { saidById: PIET, about: ["Arne Vik", "Piet Oduya"], aboutIds: [4, PIET] });
    const goal = { text: "Hanne Lund means to make Arne Vik answer for watering the lamp oil.", about: ["Hanne Lund", "Arne Vik"], knows: "present", said_by: "", open: "goal", quote: "I will have him answer for it" };
    expect(sayerOf(passage, [first, best, BOAT], goal)).toBe(PIET);
    expect(sayerOf(passage, [best, first, BOAT], goal)).toBe(PIET);
  });

  it("does not borrow a name for someone who owns up to what is said of them: that is their own voice", () => {
    const passage = '[Piet Oduya] "It is true, I broke the lock on the net shed. I will pay for a new lock by the end of the week."';
    const claim = line(26, "Jory said that Piet Oduya broke the lock on the net shed.", { saidById: JORY, about: ["Piet Oduya", "Jory"], aboutIds: [PIET, JORY] });
    const note = { text: "Piet Oduya promised to pay for a new lock for the net shed he broke.", about: ["Piet Oduya"], knows: "present", said_by: "", open: "promise", quote: "I will pay for a new lock by the end of the week" };
    // Not Jory's word. He says it himself, so it is his own word that it rests on.
    expect(sayerOf(passage, [claim, BOAT], note)).toBe(PIET);
  });
});

describe("who knows a note read out of the player's own line", () => {
  const OWN = "Piet Oduya owes me for the nets I mended in March.";
  const told = (): NotesInput => ({
    ...input("The gulls wheel over the jetty. Piet Oduya coils a rope and says nothing."),
    onRecord: [],
    passage: [
      { kind: "player", messageId: 76, text: OWN },
      { kind: "narrator", messageId: 77, text: "The gulls wheel over the jetty. Piet Oduya coils a rope and says nothing." },
    ],
  });
  const note = (knows: unknown, quote = "Piet Oduya owes me for the nets") => raw([{ text: "Piet Oduya owes Hanne Lund for nets she mended in March.", about: ["Piet Oduya", "Hanne Lund"], knows, said_by: "", quote }]);

  it("is the player's character at the least, though the reader said nobody knows it", () => {
    expect(checkNotes(note([]), told()).notes).toMatchObject([{ knowerIds: [HANNE] }]);
    // Named or not, they are there once.
    expect(checkNotes(note(["Piet Oduya"]), told()).notes[0]!.knowerIds.sort()).toEqual([HANNE, PIET].sort());
    expect(checkNotes(note("present"), told()).notes[0]!.knowerIds.sort()).toEqual([HANNE, PIET].sort());
  });

  it("leaves a note read out of the storyteller's words as the reader gave it", () => {
    const out = checkNotes(raw([{ text: "Piet Oduya coiled a rope on the jetty.", about: ["Piet Oduya"], knows: [], said_by: "", quote: "Piet Oduya coils a rope" }]), told());
    expect(out.notes).toMatchObject([{ knowerIds: [] }]);
  });
});
