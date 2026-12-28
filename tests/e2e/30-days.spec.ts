import { expect, test, type Page } from "@playwright/test";
import type { DaysView } from "../../src/shared/days.ts";
import type { Person } from "../../src/shared/types.ts";
import { backToStory, elseList, elseWord, finished, json, openElse, openStory, say, throwAway } from "./helpers.ts";

// Days of their own: where people usually are at an hour. Off until switched on in Settings.

test.afterEach(async ({ request }) => {
  // Off again, so no later test meets it.
  await request.put("/api/days", { data: { on: false } });
});

const person = (page: Page, name: string) => page.locator(`[data-day-person="${name}"]`);
const row = (page: Page, n: number) => page.locator("[data-day-row]").nth(n);
const base = { role: "cast", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" };

test("a day written by hand is what the story's page, the narrator and the next scene go by", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await json<{ person: Person }>(await request.post(`/api/worlds/${worldId}/people`, { data: { ...base, name: "Old Ferris", summary: "Runs the corner shop." } }));

  // Off: neither page is on a list.
  await page.keyboard.press("Tab");
  await expect(elseList(page)).toBeVisible();
  await expect(elseWord(page, "At this hour")).toHaveCount(0);
  await page.goto("/#/settings/days");
  const box = page.locator("[data-days] input[type=checkbox]");
  await expect(box).not.toBeChecked();
  await expect(page.locator("[data-days]")).toContainText("one request to the note-taker's AI each time you press it");
  await box.click();
  await expect(box).toBeChecked();

  // By hand, on the world's page.
  await page.goto(`/#/world/${worldId}`);
  await page.getByRole("link", { name: "Their days" }).click();
  await expect(person(page, "Old Ferris")).toContainText("No day written.");
  await page.getByRole("button", { name: "Write a day for Old Ferris" }).click();
  await row(page, 0).getByLabel("Where").fill("Hollin's corner shop");
  await row(page, 0).getByLabel("What they are at").fill("behind the counter");
  await page.getByRole("button", { name: "Add a line" }).click();
  await row(page, 1).getByLabel("Days").selectOption("Days you pick");
  await row(page, 1).getByLabel("From").fill("19:00");
  await row(page, 1).getByLabel("To", { exact: true }).fill("23:00");
  await row(page, 1).getByRole("checkbox", { name: "Tuesday" }).check();
  await row(page, 1).getByLabel("Where").fill("The kitchen at home");
  await row(page, 1).getByLabel("What they are at").fill("playing cards with the family");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(person(page, "Old Ferris")).toContainText("Hollin's corner shop, behind the counter Every day, 8:00 am to 6:00 pm.");
  await expect(person(page, "Old Ferris")).toContainText("The kitchen at home, playing cards with the family Tuesday, 7:00 pm to 11:00 pm.");

  const sarahId = (await json<{ people: Person[] }>(await request.get(`/api/worlds/${worldId}`))).people.find((p) => p.name === "Sarah")!.id;
  await json(await request.put(`/api/worlds/${worldId}/days/${sarahId}`, { data: { lines: [{ days: [0, 1, 2, 3, 4, 5, 6], from: "18:00", to: "02:00", place: "The night market", doing: "selling old coins" }] } }));

  // A Tuesday evening in the kitchen: he would be here, and the narrator is told so.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await say(page, "I listen for the door.");
  await finished(page);
  await openElse(page, "At this hour");
  const ferris = page.locator('[data-hour="here"] [data-hour-person="Old Ferris"]');
  await expect(ferris).toContainText("Playing cards with the family");
  await expect(ferris).toContainText("Until 11:00 pm.");
  // Whoever is here and ought to be elsewhere: the page says where, and not only what they would be at.
  const sarah = page.locator('[data-hour="here"] [data-hour-person="Sarah"]');
  await expect(sarah).toContainText("The night market, selling old coins");
  await expect(sarah).toContainText("In the scene, away from where their day has them.");
  const state = await json<{ messages: { id: number; role: string; variant: { id: number } | null }[] }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  const reply = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const sent = await (await request.get(`/api/worlds/${worldId}/stories/${storyId}/messages/${reply.id}/versions/${reply.variant!.id}/prompt`)).text();
  expect(sent).toContain("Old Ferris is not in the scene, and their day has them here: playing cards with the family, until 11:00 pm.");

  // The next scene, at his shop by day: he is offered, and nobody is ticked unasked.
  const dialog = page.locator("dialog[open]");
  const nextSceneAfter = async (line: string, time: string): Promise<void> => {
    await backToStory(page);
    await say(page, line);
    await expect.poll(async () => (await json<{ scene: { storyTime: string } }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`))).scene.storyTime).toBe(time);
    await openElse(page, "Who is here");
    await page.getByRole("button", { name: "End the scene" }).click();
    await dialog.getByLabel("Where").fill("Hollin's corner shop");
    await expect(dialog.locator("input[type=datetime-local]")).toHaveCount(0);
  };
  await nextSceneAfter("It is 10:00, 1 days on.", "2026-03-04T10:00");
  await expect(dialog.locator("[data-would]")).toContainText("Their day has Old Ferris here at this hour.");
  await expect(dialog.getByRole("checkbox", { name: "Old Ferris" })).not.toBeChecked();
  await dialog.getByRole("button", { name: "Tick Old Ferris" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Old Ferris" })).toBeChecked();
  await expect(dialog.getByRole("button", { name: "Tick Old Ferris" })).toHaveCount(0);
  // At night the shop is nobody's, and the line under the list goes.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await throwAway(page);
  await nextSceneAfter("It is 03:00, 1 days on.", "2026-03-05T03:00");
  await expect(dialog.locator("[data-would]")).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: "Old Ferris" }).check();
  await dialog.getByRole("button", { name: /Begin scene/ }).click();
  await expect(dialog).toHaveCount(0);
  await openElse(page, "At this hour");
  await expect(page.locator('[data-hour-person="Old Ferris"]')).toContainText("In the scene.");
});

test("days written by the AI are shown first, and only what is kept is saved", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put("/api/days", { data: { on: true } }));
  for (const name of ["Old Ferris", "Mara Vell"]) await json(await request.post(`/api/worlds/${worldId}/people`, { data: { ...base, name, summary: "Runs a stall." } }));
  const saved = async (): Promise<string[]> => (await json<DaysView>(await request.get(`/api/worlds/${worldId}/days`))).people.filter((p) => p.lines.length > 0).map((p) => p.name);

  await page.goto(`/#/world/${worldId}/days`);
  const write = page.locator("[data-day-write]");
  await expect(write).toContainText("one request to the note-taker's AI each time you press the button");
  // Everyone but whoever is yours to play is ticked to begin with.
  await expect(write.getByRole("checkbox", { name: "Sam Calloway" })).not.toBeChecked();
  for (const c of await write.getByRole("checkbox").all()) await c.uncheck();
  await expect(write.getByRole("button", { name: /^Write/ })).toBeDisabled();
  await write.getByRole("checkbox", { name: "Old Ferris" }).check();
  await write.getByRole("checkbox", { name: "Mara Vell" }).check();
  await write.getByRole("button", { name: "Write days for 2 people" }).click();

  const draft = (name: string) => page.locator(`[data-day-draft="${name}"]`);
  await expect(draft("Old Ferris")).toContainText("Home, asleep Every day, 10:00 pm to 6:00 am the next day.");
  expect(await saved()).toEqual([]);

  await page.getByRole("button", { name: "Change the day of Old Ferris first" }).click();
  await row(page, 1).getByLabel("Where").fill("the room over the shop");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(draft("Old Ferris")).toHaveCount(0);
  await expect(person(page, "Old Ferris")).toContainText("The room over the shop, asleep");
  expect(await saved()).toEqual(["Old Ferris"]);

  await page.getByRole("button", { name: "Leave out the day of Mara Vell" }).click();
  await expect(page.locator("[data-day-drafts]")).toHaveCount(0);
  await expect(person(page, "Mara Vell")).toContainText("No day written.");
  expect(await saved()).toEqual(["Old Ferris"]);
});
