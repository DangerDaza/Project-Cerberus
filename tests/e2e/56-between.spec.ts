import { expect, test } from "@playwright/test";
import type { BetweenView } from "../../src/shared/between.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { ensureConnected, json, newStreet, openPerson } from "./helpers.ts";

// How people get on, on a person's page. The stand-in reads every scene as a 6
// unless the player's line says "The scene went 9.", and a 1 is a betrayal.

const PICTURES = process.env.CERBERUS_PICTURES;

test("a person's page shows how they get on with the others, over time, and every number can be set", async ({ page, request }) => {
  test.setTimeout(90_000);
  await ensureConnected(request);
  const world = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const walter = id("Walter Brask");
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The end of the row", storyTime: "2026-03-03T19:40", weather: "" }, castIds: [walter], opening: "Sam gets home." },
    }),
  );
  const base = `/api/worlds/${world.id}/stories/${storyId}`;
  const between = async (): Promise<BetweenView> => json<BetweenView>(await request.get(`/api/worlds/${world.id}/people/${walter}/between`));
  /** Until so many of the narrator's replies are in and nothing is being written. */
  const replies = async (count: number): Promise<void> => {
    await expect.poll(async () => { const s = await json<PlayState>(await request.get(base)); return s.live ? -1 : s.messages.filter((m) => m.role === "narrator" && m.text).length; }).toBe(count);
  };
  const scores = [9, 8, 1];
  for (const [n, score] of scores.entries()) {
    await replies(n + 1);
    await json(await request.post(`${base}/send`, { data: { text: `I talk to him. The scene went ${score}.`, note: "" } }));
    await replies(n + 2);
    await json(await request.post(`${base}/scene/end`, { data: { place: "The end of the row", storyTime: `2026-03-0${n + 4}T08:00`, weather: "", castIds: [walter] } }));
    await expect.poll(async () => (await between()).sides.find((s) => s.toName === "Sam Calloway")?.steps.length ?? 0).toBe(n + 1);
  }

  const sheet = await openPerson(page, world.id, "Walter Brask", "Relationships");
  await expect(page.locator(".wipe")).toHaveCount(0);
  const pane = sheet.locator("[data-between]");

  // The three versions are written for them, shown to be changed, and kept when they say so.
  await pane.getByRole("button", { name: "Write them for me" }).click();
  await expect(pane.getByLabel("With someone they barely know")).toHaveValue(/calls the other friend/);
  expect((await between()).manners.stranger).toBe("");
  await pane.getByRole("button", { name: "Keep these" }).click();
  await expect(pane.getByRole("status")).toHaveText("Saved");
  expect((await between()).manners.close).toContain("nickname");

  const sam = pane.locator(`[data-with="${id("Sam Calloway")}"]`);
  await expect(sam.locator("summary").first()).toContainText("Holds a grudge");
  await sam.locator("summary").first().click();
  await expect(sam.getByRole("img")).toHaveCount(3);
  await expect(sam).toContainText("Not forgiven: (Stand-in) They were sold out for forty crowns.");
  await sam.getByText("Every step (3)").click();
  await expect(sam.getByRole("row")).toHaveCount(4);
  if (PICTURES) {
    await sam.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${PICTURES}/between-desktop.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await sam.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${PICTURES}/between-phone.png` });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await sam.getByRole("button", { name: "Let it go" }).click();
  await expect(sam.getByRole("button", { name: "Hold it again" })).toBeVisible();
  await sam.getByLabel("Set trust toward Sam Calloway").selectOption("9");
  await expect(sam.locator("summary").first()).toContainText("Trust 9");
  // Nothing closed by itself.
  await expect(sam).toHaveAttribute("open", "");
});

test("how far a scene moves a number is set in Settings", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/between");
  await expect(page.locator(".wipe")).toHaveCount(0);
  const slider = page.getByRole("slider", { name: /A scene moves a number/ });
  await slider.focus();
  await slider.press("ArrowRight");
  await expect.poll(async () => (await json<{ between: { step: number } }>(await request.get("/api/state"))).between.step).toBe(1.25);
  await page.getByLabel("Keep how people get on").click();
  await expect(slider).toBeDisabled();
  await json(await request.put("/api/between", { data: { on: true, step: 1 } }));
});
