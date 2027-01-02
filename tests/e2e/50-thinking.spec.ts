// Thinking: its part of Settings, and reading what the narrator thought beside a reply.

import { expect, test } from "@playwright/test";
import { stateNow, composer, ensureConnected, finished, json, openStory, replies, job, settingSwitch } from "./helpers.ts";

const PICTURES = process.env.CERBERUS_PICTURES;
const THOUGHT = /Who is in the room/;

test.afterEach(async ({ request }) => {
  await json(await request.put("/api/thinking", { data: { show: false, open: false, effort: "medium", start: "", end: "" } }));
});

test("how hard the narrator thinks is chosen in Settings, and holds", async ({ page, request }) => {
  await ensureConnected(request);
  // How hard is the narrator's Effort, in the table of who does what.
  await page.goto("/#/settings/jobs");
  const hard = job(page, "Narrator").effort;
  await hard.selectOption("high");
  await expect(hard).toHaveValue("high");
  await expect.poll(async () => (await stateNow(request)).narrator.effort).toBe("high");
  await page.goto("/#/settings/thinking");
  await expect(settingSwitch(page, "Open the thinking on the newest reply")).toBeDisabled();
  // The switch moves once the server has taken the change.
  await settingSwitch(page, "Show the narrator's thinking").click();
  await expect(settingSwitch(page, "Show the narrator's thinking")).toBeChecked();
  await expect(settingSwitch(page, "Open the thinking on the newest reply")).toBeEnabled();
  // A mark left empty goes back to the usual one. The marks are under Advanced.
  await page.goto("/#/settings/marks");
  const begins = page.getByLabel("Thinking begins with");
  await begins.fill("[hm]");
  await begins.blur();
  await expect.poll(async () => (await stateNow(request)).thinking.start).toBe("[hm]");
  await begins.fill("");
  await begins.blur();
  await expect(begins).toHaveValue("<think>");
  await page.goto("/#/settings/jobs");
  await page.reload();
  await expect(job(page, "Narrator").effort).toHaveValue("high");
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
    await last.getByRole("button", { name: "More for this line" }).click();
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
