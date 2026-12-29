import { expect, test } from "vitest";
import type { Person } from "../../src/shared/types.ts";
import { peopleShown } from "../../src/web/people/shown.ts";

const person = (id: number, name: string, role: Person["role"], summary = ""): Person => ({ id, name, role, summary, look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "", picture: "", colour: "" });
const people = [person(1, "Sam Calloway", "player"), person(2, "René Marsh", "cast", "Keeps the ferry"), person(3, "Odile Marsh", "cast")];
const names = (find: string, whose: "all" | "player" | "cast" = "all"): string[] => peopleShown(people, find, whose).map((p) => p.name);

test("finds people by name or by their line, whatever the capitals and accents", () => {
  expect(names("")).toEqual(["Sam Calloway", "René Marsh", "Odile Marsh"]);
  expect(names("rene")).toEqual(["René Marsh"]);
  expect(names("marsh FERRY")).toEqual(["René Marsh"]);
  expect(names("nobody")).toEqual([]);
});

test("shows only the people of one kind", () => {
  expect(names("", "player")).toEqual(["Sam Calloway"]);
  expect(names("marsh", "player")).toEqual([]);
});
