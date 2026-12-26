// Material to start a world from: what is dealt, how an answer is read, and
// that nothing reaches a world that was not picked.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createApp } from "../../src/server/app.ts";
import { listBlades, listCards } from "../../src/server/rules/heads.ts";
import { buildSeedPrompt, dealLetters, readSeeds } from "../../src/server/seeds/seeds.ts";
import { getSeeds, setSeeds } from "../../src/server/seeds/seeding.ts";
import type { SeedAnswer, SeedKept } from "../../src/shared/seeds.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const lowest = (): number => 0;

describe("dealing the first letters of names", () => {
  it("gives each person a different letter, and none a name in the world already starts with", () => {
    const letters = dealLetters(4, ["Anna", "Bo", "carl"], lowest);
    expect(letters).toEqual(["D", "E", "F", "G"]);
    expect(new Set(dealLetters(6, [], (n) => n - 1)).size).toBe(6);
  });

  it("still deals when the world's names have used every letter", () => {
    const all = [..."ABCDEFGHIJKLMNOPRSTVW"].map((l) => `${l}x`);
    expect(dealLetters(3, all, lowest)).toHaveLength(3);
  });
});

describe("what the AI is asked", () => {
  it("names the letters, who is already here, and asks for no plots without a first day", () => {
    const text = buildSeedPrompt({ worldName: "Saltmarsh", premise: "A fishing town.", line: "The herring have not come.", people: ["Ada Marsh"], places: [], letters: ["D", "K"], starts: "" }).messages[0]!.parts[0]!
      .text;
    expect(text).toContain("names start with: D, K.");
    expect(text).toContain("Ada Marsh");
    expect(text).toContain("No plots");
    expect(text).toContain("The herring have not come.");
  });
});

describe("reading an answer", () => {
  const have = { people: ["Ada Marsh"], places: ["The quay"], plots: true };
  const answer = (o: unknown): string => "Here you are.\n```json\n" + JSON.stringify(o) + "\n```";

  it("keeps what is whole and new, and throws the rest away", () => {
    const got = readSeeds(
      answer({
        people: [
          { name: "Dell Vane", summary: "Keeps the ferry.", look: "Grey coat.", voice: "Short.", want: "Wants Kit gone.", refuses: "Will not beg." },
          { name: "ada marsh", summary: "Already here." },
          { name: "Dell Vane", summary: "Twice." },
          { name: "No [Brackets]", summary: "Bad name." },
          { name: "Nameless wonder" },
        ],
        places: [
          { name: "The quay", description: "Already here." },
          { name: "The lamp room", description: "A stair and a lens.", area: "The river" },
        ],
        knives: [
          { on: "dell vane", text: "Let the bell go unrung." },
          { on: "ADA MARSH", text: "Owes the chandler." },
          { on: "Somebody Else", text: "Nobody here." },
        ],
        cards: [
          { luck: "bad", text: "The rope parts." },
          { luck: "sideways", text: "The fog lifts." },
          { luck: "good", text: "" },
        ],
        plots: [
          {
            title: "The stage changes hands",
            who: "Dell Vane",
            wants: "The stage.",
            where: "The quay",
            steps: [
              { what: "The lease is bought.", afterDays: 2.4 },
              { what: "", afterDays: 1 },
              { what: "The toll doubles.", afterDays: 9999 },
            ],
          },
          { title: "No steps", who: "x", wants: "y", where: "z", steps: [] },
        ],
      }),
      have,
    )!;
    expect(got.people.map((p) => p.name)).toEqual(["Dell Vane"]);
    expect(got.places.map((p) => p.name)).toEqual(["The lamp room"]);
    // A Knife is on someone suggested or someone the world has, spelled as the world spells them.
    expect(got.knives.map((k) => k.on)).toEqual(["Dell Vane", "Ada Marsh"]);
    expect(got.cards).toEqual([
      { luck: "bad", text: "The rope parts." },
      { luck: "good", text: "The fog lifts." },
    ]);
    expect(got.plots).toHaveLength(1);
    expect(got.plots[0]!.steps).toEqual([
      { what: "The lease is bought.", afterDays: 2 },
      { what: "The toll doubles.", afterDays: 365 },
    ]);
  });

  it("reads no plots when none were asked for, and stays within the limits", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ name: `Person ${i}`, summary: "Someone." }));
    const got = readSeeds(answer({ people: many, plots: [{ title: "T", who: "w", wants: "x", where: "y", steps: [{ what: "z", afterDays: 1 }] }] }), { people: [], places: [], plots: false })!;
    expect(got.people).toHaveLength(4);
    expect(got.plots).toHaveLength(0);
  });

  it("gives nothing for an answer that cannot be read, or that holds nothing usable", () => {
    expect(readSeeds("I would rather not.", have)).toBeNull();
    expect(readSeeds("{ not json }", have)).toBeNull();
    expect(readSeeds(answer({ people: [{ name: "Ada Marsh", summary: "Here already." }] }), have)).toBeNull();
  });

  it("does not hang on a long answer with many braces", () => {
    const started = Date.now();
    expect(readSeeds("{".repeat(200_000), have)).toBeNull();
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe("asked of the server", () => {
  let t: TestApp;
  let api: Hono;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  afterEach(() => t.cleanup());

  const post = (path: string, data: unknown): Promise<Response> =>
    Promise.resolve(api.request(`http://localhost/api/worlds/${t.world.id}${path}`, { method: "POST", headers: { host: "localhost:42070", "content-type": "application/json" }, body: JSON.stringify(data) }));
  const counts = () => ({ people: t.world.listPeople().length, places: t.world.listPlaces().length, knives: listBlades(t.world.rules.open).length, cards: listCards(t.world.rules.open).length });

  it("is on from the start and asks nothing by itself; switched off, it neither suggests nor keeps", async () => {
    expect(getSeeds(t.app)).toBe(true);
    setSeeds(t.app, false);
    expect((await post("/seeds", { line: "A river town." })).status).toBe(409);
    expect((await post("/seeds/keep", { people: [{ name: "Dell Vane", summary: "x" }] })).status).toBe(409);
  });

  it("suggests with one request and adds nothing; keeping adds exactly what was picked", async () => {
    setSeeds(t.app, true);
    const before = counts();
    const res = await post("/seeds", { line: "A river town in fog.", starts: "1953-11-02T08:00" });
    expect(res.status).toBe(200);
    const { suggestions, requests } = (await res.json()) as SeedAnswer;
    expect(requests).toBe(1);
    expect(suggestions.people).toHaveLength(4);
    // Nobody the world already has came back as new, and the Knife on a stranger is gone.
    const here = t.world.listPeople().map((p) => p.name);
    expect(suggestions.people.some((p) => here.includes(p.name))).toBe(false);
    expect(suggestions.knives).toHaveLength(1);
    expect(suggestions.plots).toHaveLength(1);
    expect(counts()).toEqual(before);

    const one = suggestions.people[0]!;
    const kept = (
      (await (
        await post("/seeds/keep", {
          people: [{ ...one, summary: "Changed by me." }],
          places: [suggestions.places[0]],
          knives: suggestions.knives,
          cards: [suggestions.cards[1]],
          plots: suggestions.plots,
          starts: "1953-11-02T08:00",
        })
      ).json()) as { kept: SeedKept }
    ).kept;
    expect(kept).toMatchObject({ people: 1, places: 1, knives: 1, cards: 1, plots: 1, leftOut: [] });
    expect(counts()).toEqual({ people: before.people + 1, places: before.places + 1, knives: before.knives + 1, cards: before.cards + 1 });
    const made = t.world.listPeople().find((p) => p.name === one.name)!;
    expect(made.role).toBe("cast");
    expect(made.summary).toBe("Changed by me.");
    expect(made.privateNotes).toContain("Suggested by the AI");
  });

  it("without a first day no plot is suggested", async () => {
    setSeeds(t.app, true);
    const { suggestions } = (await (await post("/seeds", { line: "A river town." })).json()) as SeedAnswer;
    expect(suggestions.plots).toHaveLength(0);
  });

  it("leaves out what cannot go in, says why, and still adds the rest", async () => {
    setSeeds(t.app, true);
    const here = t.world.listPeople()[0]!.name;
    const kept = (
      (await (
        await post("/seeds/keep", {
          people: [
            { name: here, summary: "Twice." },
            { name: "Dell Vane", summary: "Keeps the ferry." },
          ],
          knives: [
            { on: "Kit Quill", text: "Not kept, so not here." },
            { on: "Dell Vane", text: "Let the bell go unrung." },
          ],
          plots: [{ title: "No day", who: "Dell Vane", wants: "The stage.", where: "The quay", steps: [{ what: "It begins.", afterDays: 1 }] }],
          starts: "",
        })
      ).json()) as { kept: SeedKept }
    ).kept;
    expect(kept).toMatchObject({ people: 1, knives: 1, plots: 0 });
    expect(kept.leftOut).toHaveLength(3);
    // By their places in what was sent, so that the page can keep them on its list.
    expect(kept.missed).toEqual([
      { kind: "people", at: 0 },
      { kind: "knives", at: 0 },
      { kind: "plots", at: 0 },
    ]);
    expect(kept.leftOut[0]).toContain(`${here} was left out`);
    expect(kept.leftOut[1]).toContain("The Knife on Kit Quill was left out");
    expect(kept.leftOut[2]).toContain('The plot "No day" was left out');
  });

  it("refuses an empty line, a day that is not a date, and says so when the AI's answer cannot be read", async () => {
    setSeeds(t.app, true);
    expect((await post("/seeds", { line: "  " })).status).toBe(400);
    expect((await post("/seeds", { line: "A town.", starts: "soon" })).status).toBe(400);
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), model: "stand-in-unreadable-notes" });
    const res = await post("/seeds", { line: "A town." });
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).toContain("Nothing was added");
  });
});
