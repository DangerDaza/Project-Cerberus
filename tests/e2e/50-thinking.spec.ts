// Thinking: its part of Settings, and reading what the narrator thought beside a reply.

import { expect, test } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import { composer, ensureConnected, finished, json, openStory, replies } from "./helpers.ts";

const PICTURES = process.env.CERBERUS_PICTURES;
const THOUGHT = /Who is in the room/;

test.afterEach(async ({ request }) => {
  await json(await request.put("/api/thinking", { data: { show: false, open: false, effort: "medium", start: "", end: "" } }));
});

test("how hard the narrator thinks is chosen in Settings, and holds", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/thinking");
  const hard = page.getByLabel("How hard it thinks");
  await hard.selectOption("high");
  await expect(hard).toHaveValue("high");
  await expect.poll(async () => (await json<AppState>(await request.get("/api/state"))).narrator.effort).toBe("high");
  await expect(page.getByLabel("Open it by itself on the newest reply")).toBeDisabled();
  await page.getByLabel(/^Show me the thinking/).check();
  await expect(page.getByLabel("Open it by itself on the newest reply")).toBeEnabled();
  // A mark left empty goes back to the usual one.
  const begins = page.getByLabel("Thinking begins with");
  await begins.fill("[hm]");
  await begins.blur();
  await expect.poll(async () => (await json<AppState>(await request.get("/api/state"))).thinking.start).toBe("[hm]");
  await begins.fill("");
  await begins.blur();
  await expect(begins).toHaveValue("<think>");
  await page.reload();
  await expect(page.getByLabel("How hard it thinks")).toHaveValue("high");
  // Saving the narrator's own part leaves it alone.
  await page.goto("/#/settings/narrator");
  await expect(page.getByLabel("Effort").filter({ visible: true })).toHaveCount(0);
});

for (const [name, size] of [["a phone", { width: 390, height: 844 }], ["a computer", { width: 1440, height: 900 }]] as const) {
  test(`on ${name}, a reply's thinking opens beside it once it is switched on`, async ({ page, request }) => {
    await page.setViewportSize(size);
    await openStory(page, request);
    await expect(page.getByRole("button", { name: "Show what the narrator thought" })).toHaveCount(0);
    await json(await request.put("/api/thinking", { data: { show: true } }));
    await page.reload();
    await composer(page).fill("I listen.");
    await composer(page).press("Control+Enter");
    await expect(replies(page)).toHaveCount(2);
    await finished(page);
    const last = replies(page).last();
    await expect(last.getByText(THOUGHT)).toHaveCount(0);
    // On a phone the words beside a reply come up when it is tapped.
    if (size.width < 700) await last.click({ position: { x: 4, y: 4 } });
    await last.getByRole("button", { name: "Show what the narrator thought" }).click();
    await expect(last.getByText(THOUGHT)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (PICTURES) await page.screenshot({ path: `${PICTURES}/reply-${size.width}.png` });
    await last.getByRole("button", { name: "Hide what the narrator thought" }).click();
    await expect(last.getByText(THOUGHT)).toHaveCount(0);
    if (PICTURES) {
      await page.goto("/#/settings/thinking");
      await expect(page.getByLabel("How hard it thinks")).toBeVisible();
      await expect(page.locator(".wipe")).toHaveCount(0);
      await page.screenshot({ path: `${PICTURES}/settings-${size.width}.png` });
    }
  });
}

test("the newest reply's thinking stands open when that is asked for", async ({ page, request }) => {
  await openStory(page, request);
  await json(await request.put("/api/thinking", { data: { show: true, open: true } }));
  await page.reload();
  await composer(page).fill("I listen.");
  await composer(page).press("Control+Enter");
  await expect(replies(page)).toHaveCount(2);
  await finished(page);
  await expect(replies(page).last().getByText(THOUGHT)).toBeVisible();
});
