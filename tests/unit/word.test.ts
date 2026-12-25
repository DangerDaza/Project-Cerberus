// What rests on someone's word, and what the story has shown.
//
// A line on record that somebody only said is not a fact. The reader of each
// reply is told which lines those are. When the story later shows the thing,
// it becomes a fact with its own proof. When people only say it again, what
// is noted from them rests on a word too, whatever the reader calls it.

import { describe, expect, it } from "vitest";
import type { Fact } from "../../src/shared/types.ts";
import { NOTE_RULES, buildNotesPrompt, checkNotes, saysAgain, speakerOf, type NotesInput, type RawNotes } from "../../src/server/memory/notetaker.ts";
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
      raw([{ text: "The harbour master's skiff was sunk on purpose: a plank is stove in from the inside.", about: ["Jory"], knows: "present", said_by: "", happened: "open", quote: "a plank stove in from the inside" }]),
      input(SAID),
    );
    expect(out.notes).toMatchObject([{ saidById: null, happened: "open" }]);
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
