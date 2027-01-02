import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet, openElse, say, stateNow } from "./helpers.ts";

// Evil's bargain on the screen. The stand-in Evil sees a loss in a line that
// says "has lost", and the first person the player's character knows pays.

const LOST = "Sam has lost the whole purse. The tension is 6.";
const PRICE = "Walter Brask breaks a leg. It will never be right.";

async function begin(page: Page, request: APIRequestContext): Promise<string> {
  await ensureConnected(request);
  await json(await request.put("/api/heads", { data: { on: true, evilWait: 20, evilDice: 0, chaosWait: 20, bargains: true } }));
  const world = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A bad night", playerId: id("Sam Calloway"), scene: { place: "The end of the row", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Walter Brask")], opening: "Sam gets home." },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  return `/api/worlds/${world.id}/stories/${storyId}`;
}

const smoke = (page: Page) => page.getByRole("dialog", { name: "An offer out of the smoke" });
const offers = (page: Page) => page.locator(".bargain-offer");

test.afterEach(async ({ request }) => {
  // After a longer test the server may just have closed the connection this would go over: then once more, over a new one.
  await request.put("/api/heads", { data: { on: false, evilWait: 4, evilDice: 0, chaosWait: 3, bargains: true }, maxRetries: 2 });
});

for (const [size, viewport] of [["a PC", { width: 1280, height: 760 }], ["a phone", { width: 390, height: 844 }]] as const) {
  test(`a loss brings the smoke, and the price is said only after the choice, on ${size}`, async ({ page, request }) => {
    test.slow();
    await page.setViewportSize(viewport);
    const base = await begin(page, request);
    const seen: string[] = [];
    page.on("response", (r) => void r.text().then((t) => seen.push(t)).catch(() => {}));
    await say(page, LOST);
    await expect(smoke(page)).toBeVisible();
    await expect(offers(page).first()).toBeEnabled({ timeout: 40_000 });
    await expect(page.locator(".bargain")).toContainText("You have lost whole purse.");
    // Nothing that has reached this device knows what it will cost.
    expect(JSON.stringify(await json<PlayState>(await request.get(base)))).not.toContain("breaks a leg");
    expect(seen.join("\n")).not.toContain("breaks a leg");
    if (process.env.BARGAIN_PICTURES) await page.screenshot({ path: `${process.env.BARGAIN_PICTURES}/${viewport.width}-offers.png` });

    await offers(page).first().click();
    await expect(page.locator(".bargain-cost")).toContainText(PRICE, { timeout: 40_000 });
    if (process.env.BARGAIN_PICTURES) await page.screenshot({ path: `${process.env.BARGAIN_PICTURES}/${viewport.width}-price.png` });
    await page.getByRole("button", { name: "Back to the story" }).click();
    await expect(page.locator(".bargain")).toHaveCount(0, { timeout: 30_000 });

    await say(page, "I get up.");
    await expect(page.locator("main")).toContainText("All that was lost is back as it was.");
    await say(page, "I walk on.");
    await expect(page.locator("main")).toContainText("Walter Brask falls on the stairs");
    await page.goto("/#/settings/heads");
    await expect(page.locator(".head-bargain")).toContainText(PRICE);
    await expect(page.locator(".head-bargain")).toContainText("It is over.");
  });
}

test("with less motion it stands at once; it can be looked away from, brought back and refused", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await begin(page, request);
  await say(page, LOST);
  await expect(offers(page).first()).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.locator(".bargain")).toHaveCount(0);
  await page.getByRole("button", { name: "Something is still waiting in the smoke." }).click();
  await expect(offers(page).first()).toBeEnabled();
  await page.getByRole("button", { name: "Walk away" }).click();
  await expect(page.locator(".bargain")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Something is still waiting in the smoke." })).toHaveCount(0);
  await openElse(page, "The two heads");
  await expect(page.locator(".head-bargain")).toHaveCount(0);
});

test("the switch in Settings keeps it away", async ({ page, request }) => {
  const base = await begin(page, request);
  await page.goto("/#/settings/heads");
  await page.getByRole("checkbox", { name: "Evil may offer a bargain" }).click();
  // For this world alone.
  await expect.poll(async () => (await stateNow(request, base.split("/")[3])).bargains).toBe(false);
  expect((await json<{ bargains: boolean }>(await request.get("/api/state"))).bargains).toBe(true);
});
