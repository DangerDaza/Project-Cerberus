// The address that hands a story over as a file to keep.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { createApp } from "../../src/server/app.ts";
import { downloadAs, localStamp, storyFileRoutes } from "../../src/server/storyfile.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: Hono;

beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

const ask = (path: string, on: Hono = api): Promise<Response> => Promise.resolve(on.request(`http://localhost${path}`, { headers: { host: "localhost:42070" } }));
const at = (storyId: number): string => `/api/worlds/${t.world.id}/stories/${storyId}/file`;

describe("a story as a file, asked of the server", () => {
  it("comes as a Markdown download named after the story, with the words the screen shows", async () => {
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "Sam hangs up his coat.", note: "keep it slow" });
    await t.play.settled(t.world, storyId);
    const shown = t.play.getState(t.world, storyId);

    const res = await ask(at(storyId));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="A-quiet-night.md"; filename*=UTF-8''A%20quiet%20night.md`);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const file = await res.text();
    expect(file.startsWith('---\ntitle: "A quiet night"\n')).toBe(true);
    expect(file).toMatch(/\nsaved: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\n/);
    expect(file).toContain("\n# A quiet night\n");
    expect(file).toContain("(you):** Sam hangs up his coat.");
    // The private note to the narrator is never part of the story.
    expect(file).not.toContain("keep it slow");
    // Every reply that has words is in it.
    for (const m of shown.messages.filter((x) => x.role === "narrator" && x.text.trim())) {
      expect(file).toContain(m.text.trim().split("\n")[0]!.replace(/^\[[^\]]+\]\s*/, "").slice(0, 30));
    }
  });

  it("is refused for a story the app plays behind the page, in the words used for one that is not there", async () => {
    const storyId = await startStory(t);
    t.world.setStorySealed(storyId, true);
    const res = await ask(at(storyId));
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toBe("That story doesn't exist in this world.");
  });

  it("is refused for a deleted story and for one that was never there", async () => {
    const storyId = await startStory(t);
    await api.request(`http://localhost/api/worlds/${t.world.id}/stories/${storyId}`, { method: "DELETE", headers: { host: "localhost:42070" } });
    expect((await ask(at(storyId))).status).toBe(404);
    expect((await ask(at(9999))).status).toBe(404);
  });

  it("stamps the file with the time it was made", async () => {
    const storyId = await startStory(t);
    const own = new Hono();
    storyFileRoutes(own, { play: t.play, world: () => t.world, id: () => storyId, now: () => new Date(2026, 2, 3, 19, 40, 5) });
    const file = await (await ask(at(storyId), own)).text();
    expect(file).toContain("\nsaved: 2026-03-03T19:40:05\n");
    expect(file).toContain("Saved from Cerberus on 3 March 2026.");
  });
});

describe("the time and the download's name", () => {
  it("writes the PC's own time the way notes apps read a date and time", () => {
    expect(localStamp(new Date(2026, 0, 9, 4, 5, 6))).toBe("2026-01-09T04:05:06");
  });

  it("names a download in plain letters, with the full name beside it", () => {
    expect(downloadAs("The blue pot.md")).toBe(`attachment; filename="The-blue-pot.md"; filename*=UTF-8''The%20blue%20pot.md`);
    expect(downloadAs("Ødegård's (first) night*.md")).toBe(`attachment; filename="-deg-rd-s--first--night-.md"; filename*=UTF-8''%C3%98deg%C3%A5rd%27s%20%28first%29%20night%2A.md`);
  });
});
