import { describe, expect, it } from "vitest";
import { Transcript } from "../../src/web/play/Transcript.tsx";

describe("the list of a story's rows", () => {
  it("is drawn again only when something it is handed has changed", () => {
    // A letter typed on the line changes nothing the rows are drawn from. Kept as a
    // remembered component, the list is passed over then; as a plain one, its code ran
    // over every line of the story for every letter.
    expect((Transcript as unknown as { $$typeof: symbol }).$$typeof).toBe(Symbol.for("react.memo"));
  });
});
