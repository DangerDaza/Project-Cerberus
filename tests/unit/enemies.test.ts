// The enemies a fight is given are people of the world, and are kept out of
// the lists of who lives there until somebody makes something of them.

import { afterEach, beforeEach, expect, it } from "vitest";
import type { Hono } from "hono";
import { isOnlyEnemy, keptNote, madeForFight, withoutEnemies } from "../../src/shared/enemies.ts";
import type { Person, WorldDetail, WorldSummary } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { daysView } from "../../src/server/rules/days.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

const bandit: Person = { id: 9, name: "Bandit", role: "cast", summary: "A bandit.", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: madeForFight("Bandit", 270), picture: "", colour: "" };

it("an enemy is one until somebody makes something of them", () => {
  // The words worlds already hold. They must go on being read.
  expect(bandit.privateNotes).toBe('Brought in from the rule book: the stat block "Bandit", page 270.');
  expect(isOnlyEnemy(bandit)).toBe(true);
  expect(isOnlyEnemy({ ...bandit, privateNotes: "" })).toBe(false);
  expect(isOnlyEnemy({ ...bandit, role: "player" })).toBe(false);
  for (const of of ["look", "voice", "sampleLines", "want", "refuses", "notes", "picture"] as const) expect(isOnlyEnemy({ ...bandit, [of]: "x" }), of).toBe(false);
  const kept = { ...bandit, privateNotes: keptNote(bandit.privateNotes) };
  expect(isOnlyEnemy(kept)).toBe(false);
  expect(keptNote(kept.privateNotes)).toBe(kept.privateNotes);
});

let t: TestApp;
let app: Hono;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  app = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());
const ask = async (path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => app.request(`http://localhost${path}`, { ...init, headers: { host: "localhost:42070", ...init.headers } });

it("a fight's enemies stay out of the lists, and one given a name of their own joins them", async () => {
  const storyId = await startStory(t);
  setSetting(t.world, { mode: "full" });
  const before = t.world.listPeople();
  const res = await ask(`/api/worlds/${t.world.id}/stories/${storyId}/book/opponents`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ list: [{ id: "creature:bandit", count: 2 }] }),
  });
  expect(res.status, await res.clone().text()).toBe(200);
  const folk = (): string[] => withoutEnemies(t.world.listPeople()).map((p) => p.name);
  expect(t.world.listPeople()).toHaveLength(before.length + 2);
  expect(folk()).toEqual(before.map((p) => p.name));
  expect(daysView(t.world, true).people.map((p) => p.name)).toEqual(before.map((p) => p.name));
  const { worlds } = (await (await ask("/api/worlds")).json()) as { worlds: WorldSummary[] };
  expect(worlds.find((w) => w.id === t.world.id)?.peopleCount).toBe(before.length);

  const put = async (p: Person, change: Partial<Person>): Promise<WorldDetail> =>
    (await (await ask(`/api/worlds/${t.world.id}/people/${p.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...p, ...change }) })).json()) as WorldDetail;
  const one = t.world.listPeople().find((p) => p.name === "Bandit 2")!;
  // Saved as they were, they are still one of the enemies.
  await put(one, {});
  expect(folk()).not.toContain("Bandit 2");
  await put(one, { name: "Rusk" });
  expect(folk()).toEqual([...before.map((p) => p.name), "Rusk"]);
});
