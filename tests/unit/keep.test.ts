// A story is fetched whole, again and again. What has not changed must come
// out as the very thing that was held before, or the screen draws every line
// of a long story again to show that one of them changed.

import { describe, expect, it } from "vitest";
import { keepSame, OLDEST_AGE } from "../../src/shared/keep.ts";

interface Line {
  id: number;
  text: string;
  variant: { id: number; usage: { in: number; out: number } | null } | null;
}

const line = (id: number, text = `line ${id}`): Line => ({ id, text, variant: { id: id * 10, usage: { in: 5, out: 7 } } });
const story = (lines: Line[], extra: Record<string, unknown> = {}) => ({
  story: { id: 1, title: "A quiet night" },
  people: [
    { id: 1, name: "Sam Calloway" },
    { id: 2, name: "Nine Coins" },
  ],
  messages: lines,
  live: null as { messageId: number; text: string } | null,
  ...extra,
});
/** As a fetch hands it over: the same words, in objects nobody has seen before. */
const fetched = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe("keeping what has not changed", () => {
  it("gives back the very same story when a fetch brings nothing new", () => {
    const before = story([line(1), line(2), line(3)]);
    expect(keepSame(before, fetched(before))).toBe(before);
  });

  it("keeps every old line when a new one is added, and only the list itself is new", () => {
    const before = story([line(1), line(2), line(3)]);
    const next = fetched(story([line(1), line(2), line(3), line(4)]));
    const kept = keepSame(before, next);
    expect(kept).toEqual(next);
    expect(kept).not.toBe(before);
    expect(kept.messages).not.toBe(before.messages);
    for (let i = 0; i < 3; i++) expect(kept.messages[i]).toBe(before.messages[i]);
    expect(kept.messages[3]).toBe(next.messages[3]);
    // What the lines are drawn with stays the same too.
    expect(kept.people).toBe(before.people);
    expect(kept.story).toBe(before.story);
  });

  it("replaces only the line whose words changed", () => {
    const before = story([line(1), line(2), line(3)]);
    const next = fetched(story([line(1), line(2, "line 2, rewritten"), line(3)]));
    const kept = keepSame(before, next);
    expect(kept.messages[0]).toBe(before.messages[0]);
    expect(kept.messages[1]).not.toBe(before.messages[1]);
    expect(kept.messages[1]!.text).toBe("line 2, rewritten");
    // The part of the changed line that says the same is still shared.
    expect(kept.messages[1]!.variant).toBe(before.messages[1]!.variant);
    expect(kept.messages[2]).toBe(before.messages[2]);
  });

  it("sees a change however deep it is", () => {
    const before = story([line(1), line(2)]);
    const changed = line(2);
    changed.variant!.usage!.out = 8;
    const kept = keepSame(before, fetched(story([line(1), changed])));
    expect(kept.messages[0]).toBe(before.messages[0]);
    expect(kept.messages[1]).not.toBe(before.messages[1]);
    expect(kept.messages[1]!.variant!.usage).toEqual({ in: 5, out: 8 });
  });

  it("knows a line by its number, so one taken out of the middle leaves the rest as they were", () => {
    const before = story([line(1), line(2), line(3), line(4)]);
    const kept = keepSame(before, fetched(story([line(1), line(3), line(4)])));
    expect(kept.messages.map((m) => m.id)).toEqual([1, 3, 4]);
    expect(kept.messages[0]).toBe(before.messages[0]);
    expect(kept.messages[1]).toBe(before.messages[2]);
    expect(kept.messages[2]).toBe(before.messages[3]);
  });

  it("always says what the fetch said, whatever was held before", () => {
    const cases: [unknown, unknown][] = [
      [null, story([line(1)])],
      [story([line(1)]), null],
      [story([line(1)]), story([])],
      [{ a: [1, 2, 3] }, { a: [3, 2, 1] }],
      [{ a: { b: 1 } }, { a: [1] }],
      [{ a: 1, b: 2 }, { a: 1 }],
      [{ a: 1 }, { a: 1, b: undefined }],
      [[{ id: 1 }, { id: 1 }], [{ id: 1 }, { id: 2 }]],
      [[{ id: "x", n: 1 }], [{ id: "x", n: 2 }, { id: "y", n: 3 }]],
      [{ live: { messageId: 4, text: "So" } }, { live: { messageId: 4, text: "So far" } }],
      ["one", "one"],
    ];
    for (const [before, next] of cases) expect(keepSame(before, fetched(next))).toEqual(next);
  });

  it("does not take a thing that was dropped for one that stayed", () => {
    const before = { a: 1, b: 2 };
    const kept = keepSame(before, { a: 1 });
    expect(kept).not.toBe(before);
    expect(Object.keys(kept)).toEqual(["a"]);
  });

  it("is quick on a long story", () => {
    const lines = Array.from({ length: 4000 }, (_, i) => line(i + 1, "A sentence of ordinary length, said by someone in the room. ".repeat(6)));
    const before = story(lines);
    const next = fetched(story([...lines, line(4001)]));
    const started = performance.now();
    const kept = keepSame(before, next);
    expect(performance.now() - started).toBeLessThan(250);
    expect(kept.messages[1234]).toBe(before.messages[1234]);
  });

  it("counts a line's age only as far as the screen draws it differently", () => {
    // The stylesheet has a look for the newest three replies. If the count went on, every old line would change with every reply.
    expect(OLDEST_AGE).toBe(3);
  });
});
