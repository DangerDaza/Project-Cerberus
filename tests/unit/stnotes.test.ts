// The notes a SillyTavern file carries for its writer, {{// like this}}, and
// taking them out of a file of any shape in time that grows with its length.

import { describe, expect, it } from "vitest";
import { personFromCard, plainCardText } from "../../src/shared/stcard.ts";
import { withoutNotes } from "../../src/shared/stnotes.ts";
import { plainMacros } from "../../src/shared/stpreset.ts";

describe("a file's notes to its own writer", () => {
  it("are taken out, wherever they stand", () => {
    expect(withoutNotes("One.{{// a note}} Two.")).toBe("One. Two.");
    expect(withoutNotes("{{//first}}One.{{ // second\nover two lines }}Two.{{//last}}")).toBe("One.Two.");
    expect(withoutNotes("{{{// a brace before it}}")).toBe("{");
    expect(withoutNotes("No notes here, only {{user}} and {{ char }}.")).toBe("No notes here, only {{user}} and {{ char }}.");
    expect(withoutNotes("")).toBe("");
  });

  it("leave a note that is never closed as it was written", () => {
    expect(withoutNotes("One. {{// never closed")).toBe("One. {{// never closed");
    expect(withoutNotes("{{//closed}}One. {{// not this one")).toBe("One. {{// not this one");
    expect(withoutNotes("One. {{")).toBe("One. {{");
  });

  it("read the same in a card and in a preset as before", () => {
    expect(plainCardText("{{char}} nods.{{// {{user}} is not told this}} Then waits.", "Hanne")).toBe("Hanne nods. Then waits.");
    expect(plainMacros("Write well.{{ // for {{char}} only }} Keep it short.")).toBe("Write well. Keep it short.");
  });

  it("take no longer for a file made of nothing but notes that never close", () => {
    // A pattern starts over at every "{{//": twice the file took it four times as long,
    // 15 seconds for a card of 400,000 letters and hours for the largest card taken.
    const open = "{{//".repeat(250_000);
    const started = performance.now();
    expect(withoutNotes(open)).toBe(open);
    expect(plainCardText(open, "Hanne")).toBe(open);
    expect(plainMacros(open)).toBe(open);
    expect(personFromCard({ name: "Hanne", description: open, first_mes: "Hello." })!.person.name).toBe("Hanne");
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("take no longer for braces and spaces without end either", () => {
    const braces = "{".repeat(400_000);
    const spaced = `{{${" ".repeat(400_000)}`;
    const started = performance.now();
    expect(withoutNotes(braces)).toBe(braces);
    expect(withoutNotes(spaced)).toBe(spaced);
    expect(plainCardText(spaced, "Hanne")).toBe("{{");
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
