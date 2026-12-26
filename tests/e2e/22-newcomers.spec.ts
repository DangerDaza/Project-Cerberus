import { expect, test } from "@playwright/test";
import { finished, json, openStory, say } from "./helpers.ts";

// People the narrator makes up, kept as people of the world. Off until switched on in Settings.

test("someone the narrator made up, who speaks in two replies, becomes a person of the world", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await page.goto("/#/settings/newcomers");
  const box = page.locator("[data-newcomers] input[type=checkbox]");
  await expect(box).not.toBeChecked();
  await box.click();
  await expect(box).toBeChecked();

  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await say(page, "Mrs Okafor comes in.");
  await finished(page);
  await say(page, "Mrs Okafor comes in.");
  await finished(page);

  await expect.poll(async () => (await json<{ people: { name: string }[] }>(await request.get(`/api/worlds/${worldId}`))).people.some((p) => p.name === "Mrs Okafor")).toBe(true);
  const people = (await json<{ people: { name: string; want: string; look: string; role: string }[] }>(await request.get(`/api/worlds/${worldId}`))).people;
  const kept = people.find((p) => p.name === "Mrs Okafor")!;
  expect(kept.role).toBe("cast");
  expect(kept.look).toBe("A wet green coat.");
  expect(people.some((p) => p.name !== "Mrs Okafor" && kept.want.includes(p.name))).toBe(true);
  await expect(page.getByText("Mrs Okafor is now one of this world's people, and is in the scene.")).toBeVisible();
  // Off again, so no later test meets it.
  await request.put("/api/newcomers", { data: { on: false } });
});

test("with the switch off, a stranger stays a stranger", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await request.put("/api/newcomers", { data: { on: false } });
  await say(page, "Mrs Okafor comes in.");
  await finished(page);
  await say(page, "Mrs Okafor comes in.");
  await finished(page);
  const people = (await json<{ people: { name: string }[] }>(await request.get(`/api/worlds/${worldId}`))).people;
  expect(people.some((p) => p.name === "Mrs Okafor")).toBe(false);
});
