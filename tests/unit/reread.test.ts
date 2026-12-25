// What the AI can read again at the cached price, reply after reply.
//
// Claude keeps what it has read up to a marked part, for a few minutes, and a
// request that starts with exactly the same parts pays about a twentieth for
// them. One changed letter, and everything after it is paid for in full. So
// these tests look at the requests themselves, exactly as they are sent.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { watchRequests } from "../../src/server/ai/connect.ts";
import type { AiRequest } from "../../src/server/ai/types.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

interface Piece {
  label: string;
  text: string;
  cache: boolean;
}

let t: TestApp;
let storyId: number;
let asked: Piece[][];

const pieces = (req: AiRequest): Piece[] =>
  [...req.prompt.system, ...req.prompt.messages.flatMap((m) => m.parts)].map((p) => ({ label: p.label, text: p.text, cache: p.cache === true }));

beforeEach(async () => {
  t = makeTestApp();
  t.connect({});
  asked = [];
  watchRequests((req) => {
    if (req.prompt.system[0]?.label === "The narrator's rules") asked.push(pieces(req));
  });
  storyId = await startStory(t);
});
afterEach(() => {
  watchRequests(null);
  t.cleanup();
});

const say = async (text: string): Promise<Piece[]> => {
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
  return asked.at(-1)!;
};
const nextScene = async (storyTime: string): Promise<void> => {
  t.play.endScene(t.world, storyId, { scene: { place: "The kitchen at home", storyTime, weather: "" }, castIds: [personId(t.world, "Nine Coins")] });
  await t.play.settled(t.world, storyId);
};

/** The parts at the start of `now` that were kept from `before`: up to the last mark of `before` that still reads the same. */
function reread(before: Piece[], now: Piece[]): string[] {
  let same = 0;
  while (same < before.length && same < now.length && before[same]!.text === now[same]!.text) same++;
  const upTo = before.slice(0, same).findLastIndex((p) => p.cache);
  return now.slice(0, upTo + 1).map((p) => p.label);
}

describe("what is re-read at the cached price", () => {
  it("is everything saved, from one reply to the next", async () => {
    const first = await say("I put the kettle on.");
    const second = await say("I sit down.");
    expect(reread(first, second)).toEqual(["The narrator's rules", "The world", "The cast", "Other people", "Scene 1", "Opening", "Narrator", "Player"]);
  });

  it("is still the rules and the world when someone new walks in", async () => {
    const before = await say("I put the kettle on.");
    expect(before.find((p) => p.label === "Other people")!.text).toContain("- Walter Brask");
    t.play.setCast(t.world, storyId, { personId: personId(t.world, "Walter Brask"), present: true, state: "" });
    const after = await say("I let him in.");
    expect(after.find((p) => p.label === "The cast")!.text).toContain("## Walter Brask");
    expect(after.find((p) => p.label === "Other people")!.text).not.toContain("Walter Brask");
    expect(reread(before, after)).toEqual(["The narrator's rules", "The world"]);
  });

  it("is still every scene told in short when the next scene ends", async () => {
    await say("I put the kettle on.");
    await nextScene("2026-03-04T08:00");
    const whole = await say("I open the curtains.");
    expect(whole.some((p) => p.label.endsWith("in short"))).toBe(false);
    await nextScene("2026-03-05T08:00");
    // The first scene to be told in short: all that stands before the story is kept.
    const one = await say("I sweep the step.");
    expect(one.filter((p) => p.label.endsWith("in short")).map((p) => p.label)).toEqual(["Scene 1, in short"]);
    expect(reread(whole, one)).toEqual(["The narrator's rules", "The world", "The cast", "Other people"]);
    await nextScene("2026-03-06T08:00");
    // From then on, so is every scene told in short before it.
    const two = await say("I look for the matches.");
    expect(two.filter((p) => p.label.endsWith("in short")).map((p) => p.label)).toEqual(["Scene 1, in short", "Scene 2, in short"]);
    expect(reread(one, two)).toEqual(["The narrator's rules", "The world", "The cast", "Other people", "Scene 1, in short"]);
  });

  it("never needs more than three marks, one short of what Claude allows", async () => {
    await say("I put the kettle on.");
    for (const day of ["04", "05", "06", "07"]) {
      await nextScene(`2026-03-${day}T08:00`);
      await say("I open the curtains.");
    }
    expect(asked.length).toBe(6);
    for (const req of asked) expect(req.filter((p) => p.cache)).toHaveLength(3);
  });

  it("leaves out the list of other people once everyone is in the story", async () => {
    for (const p of t.world.listPeople()) t.play.setCast(t.world, storyId, { personId: p.id, present: true, state: "" });
    const req = await say("I let them all in.");
    expect(req.map((p) => p.label)).not.toContain("Other people");
    expect(req.filter((p) => p.cache).map((p) => p.label)).toEqual(["The world", "The cast", "Player"]);
  });
});
