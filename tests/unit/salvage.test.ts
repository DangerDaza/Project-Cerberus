// One malformed item must not cost a reply all of its notes.
//
// A real run with a small model taking the notes lost a whole reply's notes:
// the answer was a complete JSON object with four notes, one of them with a
// stray string between two keys. Nothing could be read, so nothing was kept.

import { describe, expect, it } from "vitest";
import { parseNotes, salvageNotes } from "../../src/server/memory/notetaker.ts";

const note = (text: string): string => JSON.stringify({ text, about: ["Hanne Lund"], quote: text });
const broken = `{"text":"Spoiled.","","about":["Hanne Lund"],"about":["Piet Oduya"],"quote":"Spoiled."}`;

describe("reading the note reader's answer", () => {
  it("reads a whole answer as before, and says nothing about anything left out", () => {
    const raw = parseNotes(`Here are the notes.\n\n\`\`\`json\n{"notes":[${note("The harbour master keeps the keys.")}],"ended":[],"tension":2}\n\`\`\``);
    expect(raw?.notes).toHaveLength(1);
    expect(raw?.tension).toBe(2);
    expect(raw?.unread).toBeUndefined();
  });

  it("still forgives a comma left before a closing bracket", () => {
    const raw = parseNotes(`{"notes":[${note("Pilot sleeps on the chart table.")},],"ended":[],}`);
    expect(raw?.notes).toHaveLength(1);
    expect(raw?.unread).toBeUndefined();
  });

  it("keeps the other notes when one of four is malformed, and counts the one", () => {
    const answer = `{"tension":1,"notes":[${note("Jory owes the harbour master a week's mooring.")},${broken},${note("Pilot sleeps on the chart table.")},${note("Arne Vik sails on the morning tide.")}],"ended":[{"number":3,"quote":"gone"}],"learned":[]}`;
    expect(() => JSON.parse(answer) as unknown).toThrow();
    const raw = parseNotes(answer);
    expect(raw?.notes.map((n) => (n as { text: string }).text)).toEqual(["Jory owes the harbour master a week's mooring.", "Pilot sleeps on the chart table.", "Arne Vik sails on the morning tide."]);
    expect(raw?.ended).toEqual([{ number: 3, quote: "gone" }]);
    expect(raw?.tension).toBe(1);
    expect(raw?.unread).toBe(1);
  });

  it("leaves a broken item out of the list it is in and leaves the other lists whole", () => {
    const answer = `{"notes":[${note("The harbour master keeps the keys.")}],"ended":[{"number":2,"quote":"a"},{"number":,"quote":"b"}],"settled":[{"number":7,"how":"done","quote":"paid"}]}`;
    const raw = parseNotes(answer);
    expect(raw?.notes).toHaveLength(1);
    expect(raw?.ended).toEqual([{ number: 2, quote: "a" }]);
    expect(raw?.settled).toEqual([{ number: 7, how: "done", quote: "paid" }]);
    expect(raw?.unread).toBe(1);
  });

  it("is not thrown by brackets and quotes inside a note's words", () => {
    const tricky = note('Hanne Lund said "the lock [the old one] sticks" and laughed {twice}.');
    const raw = parseNotes(`{"notes":[${tricky},${broken},${tricky}],"ended":[]}`);
    expect(raw?.notes).toHaveLength(2);
    expect((raw?.notes[0] as { text: string }).text).toContain('"the lock [the old one] sticks"');
    expect(raw?.unread).toBe(1);
  });

  it("keeps the whole items of an answer that was cut off inside a list", () => {
    const answer = `{"notes":[${note("Jory owes the harbour master a week's mooring.")},${note("Pilot sleeps on the chart table.")},{"text":"Arne Vik sails on the`;
    const raw = parseNotes(answer);
    expect(raw?.notes).toHaveLength(2);
  });

  it("gives up where not one item can be read", () => {
    expect(parseNotes("I read the passage, but I have nothing in the form you asked for.")).toBeNull();
    expect(parseNotes(`{"notes":[${broken}]}`)).toBeNull();
    expect(parseNotes("{ nothing here is JSON }")).toBeNull();
    expect(salvageNotes("no object at all")).toBeNull();
  });

  it("never makes an item up: what it keeps is exactly what was written", () => {
    const saved = salvageNotes(`{"notes":[{"text":"One."},{"text":"Two.",,"quote":},{"text":"Three."}],"brought":true}`);
    expect(saved).toEqual({ object: { notes: [{ text: "One." }, { text: "Three." }], brought: true }, unread: 1 });
  });
});
