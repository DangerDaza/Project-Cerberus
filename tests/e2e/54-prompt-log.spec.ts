// The prompt log, the length of a reply as two sliders, and an opening that
// only repeats the player being cut before anyone sees it.

import { expect, test, type Page } from "@playwright/test";
import type { AppState } from "../../src/shared/types.ts";
import { ensureConnected, json, openStory, replies, say, setNarratorModel } from "./helpers.ts";

const PICTURES = process.env.CERBERUS_PICTURES;
const atRest = (page: Page) => expect(page.locator(".wipe")).toHaveCount(0);
async function picture(page: Page, name: string): Promise<void> {
  await atRest(page);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/${name}.png` });
}

test.afterEach(async ({ request }) => {
  const app = await json<AppState>(await request.get("/api/state"));
  await json(await request.put("/api/narrator", { data: { ...app.narrator, model: "", minWords: 120, maxWords: 220, cutEchoes: true } }));
});

test("the length of a reply is two sliders that never cross, and stays as set", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/narrator");
  await atRest(page);
  const least = page.getByRole("slider", { name: /at least/ });
  const most = page.getByRole("slider", { name: /^and at most/ });
  await expect(least).toHaveValue("120");
  await expect(most).toHaveValue("220");
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/narrator") && r.request().method() === "PUT");
  await least.fill("300");
  await expect(most).toHaveValue("300");
  await most.fill("450");
  await expect(page.locator("[data-length-line]")).toContainText("Write 300 to 450 words, in about");
  await saved;
  await picture(page, "length-desktop");
  await page.reload();
  await expect(least).toHaveValue("300");
  await expect(most).toHaveValue("450");
  await page.setViewportSize({ width: 390, height: 844 });
  await picture(page, "length-phone");
});

test("an opening that repeats the player is cut, and the log shows it beside everything sent", async ({ page, request }) => {
  await openStory(page, request);
  await setNarratorModel(request, "stand-in-echoes");
  await say(page, "I want to paint the kitchen yellow.");
  await expect(replies(page).last()).toContainText("I had not thought of that.");
  await expect(replies(page).last()).not.toContainText("paint the kitchen yellow?");

  await page.goto("/#/settings/log");
  await atRest(page);
  const lines = page.locator(".log-line");
  await expect(lines.first()).toBeVisible();
  await picture(page, "log-desktop");
  await page.locator("#settings-log select").selectOption("cut");
  await expect(lines).toHaveCount(1);
  await expect(lines.first()).toContainText("Opening cut");
  await lines.first().click();
  const request1 = page.getByRole("dialog");
  await expect(request1).toContainText("I want to paint the kitchen yellow?");
  await expect(request1.getByText("What was sent, in order")).toBeVisible();
  await expect(request1.getByText("For this reply", { exact: false }).first()).toBeVisible();
  await picture(page, "request-desktop");
  await page.setViewportSize({ width: 390, height: 844 });
  await picture(page, "request-phone");
  await request1.getByRole("button", { name: "Close" }).last().click();
  await picture(page, "log-phone");
});

test("the log can be switched off and emptied", async ({ page, request }) => {
  await openStory(page, request);
  await page.goto("/#/settings/log");
  await atRest(page);
  await expect(page.locator(".log-line").first()).toBeVisible();
  await page.getByRole("button", { name: "Empty the log" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Empty it" }).click();
  await expect(page.getByText("Nothing has been sent since the log was begun.")).toBeVisible();
  const keep = page.getByRole("checkbox", { name: "Keep the log" });
  await keep.click();
  await expect(keep).not.toBeChecked();
  await openStory(page, request);
  await page.goto("/#/settings/log");
  await expect(keep).not.toBeChecked();
  await expect(page.locator(".log-line")).toHaveCount(0);
  await keep.click();
  await expect(keep).toBeChecked();
});
