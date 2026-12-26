// The extras side by side. Each has tests of its own; what is held here is
// that a new Cerberus has every one of them off, and that with all of them on
// they keep out of each other's way: the narrator is told both what people
// have heard and where they would be, and going back to a telling that was
// left takes the notes, the tracker's past and the line you come back to
// with it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { FOR_THIS_REPLY } from "../../src/server/narrator/prompt.ts";
import { addHappening } from "../../src/server/rules/happenings.ts";
import { usageRows } from "../../src/server/usage.ts";
import type { AppState } from "../../src/shared/types.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: ReturnType<typeof createApp>;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  standinHeard.length = 0;
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await api.request(`http://localhost${path}`, {
    method,
    headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(res.status, `${method} ${path}`).toBe(200);
  return (await res.json()) as T;
}

/** The extras with one switch and nothing else to set, by the address of the switch. */
const EXTRAS = ["word", "days", "seeds", "tellings", "leftoff", "ideas", "newcomers"] as const;
const on = (s: AppState): boolean[] => [s.word, s.days, s.seeds, s.keepTellings, s.leftOff, s.ideas, s.newcomers, s.tracker.history === true];

async function allOn(): Promise<void> {
  for (const extra of EXTRAS) await call("PUT", `/api/${extra}`, { on: true });
  const { tracker } = await call<AppState>("GET", "/api/state");
  await call("PUT", "/api/tracker", { ...tracker, history: true });
}

const id = (name: string): number => personId(t.world, name);
const state = (storyId: number) => t.play.getState(t.world, storyId);
const say = async (storyId: number, text: string): Promise<void> => {
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
};
/** The last request the narrator was sent, from the newest line on. */
const handed = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.last;

/** How many requests "Time and cost" counts for each job. */
const asked = (storyId: number): Record<string, number> => {
  const many: Record<string, number> = {};
  for (const { job } of usageRows(t.world, storyId)) many[job] = (many[job] ?? 0) + 1;
  return many;
};

describe("the extras, all of them together", () => {
  it("are every one of them off in a new Cerberus but starting material, which asks nothing until it is pressed, and keeping newcomers, and each switch turns on its own part alone", async () => {
    const start = await call<AppState>("GET", "/api/state");
    expect(on(start)).toEqual([...EXTRAS.map((extra) => extra === "seeds" || extra === "newcomers"), false]);
    await call("PUT", "/api/seeds", { on: false });
    await call("PUT", "/api/newcomers", { on: false });
    expect(t.app.getSetting("voices.job", null)).toBeNull();
    for (const [i, extra] of EXTRAS.entries()) {
      expect(on(await call<AppState>("PUT", `/api/${extra}`, { on: true })).map(Number).reduce((a, b) => a + b)).toBe(1);
      expect(on(await call<AppState>("GET", "/api/state"))[i], extra).toBe(true);
      await call("PUT", `/api/${extra}`, { on: false });
    }
  });

  it("tell the narrator both where people would be and what they have heard, each in its own place", async () => {
    await allOn();
    const storyId = await startStory(t, ["Walter Brask"]);
    addHappening(t.world, {
      what: "Sam Calloway put a brick through the window of Hollin's corner shop.",
      who: "Sam Calloway",
      where: state(storyId).scene.place,
      when: "2026-03-03T10:00",
      size: "small",
      seen: "open",
      cause: "",
      from: "hand",
    });
    const place = t.world.listPlaces().find((p) => p.name !== state(storyId).scene.place)!.name;
    await call("PUT", `/api/worlds/${t.world.id}/days/${id("Walter Brask")}`, { lines: [{ days: [0, 1, 2, 3, 4, 5, 6], from: "00:00", to: "23:59", place, doing: "at the counter" }] });
    await say(storyId, "I ask Walter how his day has been.");
    expect(handed()).toContain("<hour>");
    expect(handed()).toContain("<word>");
    expect(handed().indexOf("<hour>")).toBeLessThan(handed().indexOf("<word>"));
    expect(FOR_THIS_REPLY.filter((l) => l === "At this hour" || l === "Word of you")).toEqual(["At this hour", "Word of you"]);
  });

  it("follow the story when it goes back to a telling that was left", async () => {
    await allOn();
    const storyId = await startStory(t, ["Walter Brask", "Nine Coins"]);
    const looks = () => (t.play.trackHistory(t.world, storyId).people.find((p) => p.name === "Walter Brask")?.lines.find((l) => l.key === "look")?.steps ?? []).map((s) => s.text);
    const lastLine = () => state(storyId).messages.filter((m) => m.role === "player").at(-1)!.text;
    await say(storyId, "Walter now wears a wet oilskin.");
    const leftAt = state(storyId).leftOff!.at;
    t.play.undo(t.world, storyId);
    await say(storyId, "Walter now wears a dry jersey.");
    expect(looks()).toEqual(["Wears a dry jersey."]);
    expect(state(storyId).tellings).toHaveLength(1);
    const spent = asked(storyId);
    expect(spent.reply).toBe(3); // the opening, and one reply in each telling
    expect(spent.tracker).toBeGreaterThanOrEqual(2);

    await call("POST", `/api/worlds/${t.world.id}/stories/${storyId}/telling`, { id: state(storyId).tellings[0]!.id });
    await t.play.settled(t.world, storyId);
    expect(lastLine()).toBe("Walter now wears a wet oilskin.");
    expect(looks()).toEqual(["Wears a wet oilskin."]);
    // Where the story was left is where the telling it is in was left.
    expect(state(storyId).leftOff!.at).toBe(leftAt);
    // And the way back is still there.
    expect(state(storyId).tellings).toHaveLength(1);
    // What either telling used was used, whichever of them the story is in.
    expect(asked(storyId)).toEqual(spent);
  });
});
