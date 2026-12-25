import { describe, expect, it } from "vitest";
import type { Person } from "../../src/shared/types.ts";
import { countCard, countNewcomers, readVerdict, speechOf } from "../../src/server/tools/extrastest.ts";

// The counting half of the extras test. The lines here are made up.

const person = (id: number, name: string, over: Partial<Person> = {}): Person =>
  ({ id, name, role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "", ...over }) as Person;

describe("the extras test's counting", () => {
  it("gathers what one person says, by any form of their name", () => {
    const replies = ['[Benedikt] "Good morning, friend."\n\n[Calum Brodie] "Sign here."', 'The rain comes on.\n\n[Benedikt Rasmussen-Hale] "The glass is falling."'];
    expect(speechOf(replies, "Benedikt Rasmussen-Hale")).toHaveLength(2);
    expect(speechOf(replies, "Isla Rendall")).toEqual([]);
  });

  it("counts contractions and not possessives, and who is called friend", () => {
    const c = countCard(['"I do not drink, friend."', '"The boat\'s keel is sound."', '"I don\u2019t know."', '"It\'s late."']);
    expect(c).toEqual({ lines: 4, contractions: 2, friend: 1 });
  });

  it("counts strangers, who was kept, and whether a want names someone of the world", () => {
    const listed = [person(1, "Mirren Tait", { role: "player" }), person(2, "Calum Brodie")];
    const kept = person(3, "Morag Sinclair", { summary: "Runs the ferry desk.", voice: "Brisk.", want: "Calum still owes her for the winter fuel." });
    const drifted = person(4, "Ewan Flett", { summary: "Keeps the chandlery.", voice: "Slow.", want: "Wants Mirren Tait gone." });
    const replies = ['[Morag Sinclair] "Morag. Boats at nine and four."', '[Morag] "There is post for him."\n\n[Ewan Flett] "Aye."', '[Ewan Flett] "She needs a new shaft."', '[Morag Sinclair] "Mind how you go."'];
    const { count } = countNewcomers(replies, listed, [...listed, kept, drifted]);
    expect(count).toEqual({ strangers: 2, twice: 2, kept: 2, summary: 2, look: 0, voice: 2, want: 2, wantNames: 1, spokeAfter: 2 });
  });

  it("reads a judge's verdict only when it is one of the two allowed", () => {
    const read = readVerdict("supported", "invented");
    expect(read({ verdict: " Supported " })).toBe("supported");
    expect(read({ verdict: "maybe" })).toBeNull();
    expect(read({})).toBeNull();
  });
});
