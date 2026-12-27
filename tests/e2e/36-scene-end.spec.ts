// The end of a scene: offered on a new day and not for a walk, and what it did is said.

import { expect, test } from "@playwright/test";
import { composer, finished, openStory, say } from "./helpers.ts";

test("a scene's end is offered on a new day, and once it ends the story says what moved", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const base = `/api/worlds/${worldId}/stories/${storyId}`;
  const offer = page.locator("[data-scene-moved]");
  const since = page.locator("[data-since-scene]");
  const setScene = async (place: string, storyTime: string): Promise<void> => {
    expect((await request.put(`${base}/scene`, { data: { place, storyTime, weather: "Rain" } })).ok()).toBe(true);
    await page.reload();
    await finished(page);
  };

  await setScene("Hollin's corner shop", "2026-03-03T20:30");
  await expect(composer(page)).toBeVisible();
  await expect(offer).toHaveCount(0);

  await setScene("Hollin's corner shop", "2026-03-04T07:30");
  await expect(offer).toContainText("It began on Tuesday 3 March 2026, 7:40 pm, and it is now Wednesday 4 March 2026, 7:30 am.");
  await offer.getByRole("button", { name: "Not yet" }).click();
  await expect(offer).toHaveCount(0);
  // "Not yet" is kept with the story, so another look at it does not ask again.
  await page.reload();
  await finished(page);
  await expect(composer(page)).toBeVisible();
  await expect(offer).toHaveCount(0);

  await setScene("Hollin's corner shop", "2026-03-05T08:00");
  await offer.getByRole("button", { name: "End the scene" }).click();
  await page.getByRole("button", { name: "Begin scene 2" }).click();
  await expect(since).toContainText("The last scene has ended, about 2 days of story time after it began.");
  await expect(since).toContainText("No news has reached you.");
  await expect(offer).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/quiet.png` });

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(since).toHaveCount(0);
  await request.post(`/api/worlds/${worldId}/happenings`, {
    data: { what: "The bridge at the end of the row was shut", who: "The council", where: "The end of the row", when: "2026-03-04T06:00", size: "small", seen: "open", wide: true, cause: "" },
  });
  await page.reload();
  await finished(page);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/offer.png` });
  await offer.getByRole("button", { name: "End the scene" }).click();
  await page.getByRole("button", { name: "Begin scene 2" }).click();
  await expect(since).toContainText("Elsewhere, and on its way to you:");
  await expect(since).toContainText("The bridge at the end of the row was shut.");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/news.png` });

  await say(page, "Sam goes out for milk.");
  await expect(since).toHaveCount(0);
});
