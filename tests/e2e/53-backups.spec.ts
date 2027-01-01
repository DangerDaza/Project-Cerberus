import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { KeyLockInfo } from "../../src/shared/backups.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { json, newStreet } from "./helpers.ts";

// The Backups part of Settings, and what the connections say about how their keys are kept.

test("a world is backed up, also in a second place, and brought back as a new one", async ({ page, request }) => {
  // Late in a whole run there are some two hundred worlds here, and each is backed up.
  test.setTimeout(90_000);
  // A name of its own: other tests leave worlds with the street's name here, and the list is picked from by name.
  const world = await newStreet(request);
  world.name = `The street kept twice ${world.id}`;
  await json(await request.put(`/api/worlds/${world.id}`, { data: world }));
  const place = mkdtempSync(join(tmpdir(), "cerberus-e2e-second-"));
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#/settings/backups");
    const part = page.locator("#settings-backups");
    await part.getByRole("button", { name: "Back up now" }).click();
    await expect(part.getByText("Every world is backed up.")).toBeVisible({ timeout: 40_000 });

    await part.getByRole("button", { name: "Pick a second place" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Folder").fill(join(place, "nowhere"));
    await dialog.getByRole("button", { name: "Use this folder" }).click();
    await expect(dialog.getByRole("alert")).toContainText("no such folder");
    await dialog.getByLabel("Folder").fill(place);
    await dialog.getByRole("button", { name: "Use this folder" }).click();
    await expect(dialog).toHaveCount(0, { timeout: 20_000 });
    await expect(part).toContainText(place);
    expect(readdirSync(place, { recursive: true }).map(String).some((f) => f.includes(world.id) && f.endsWith(".cerberus"))).toBe(true);
    // Nothing pushes the page sideways on a phone, however long an address is.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (process.env.CERBERUS_SHOTS) await page.screenshot({ path: join(process.env.CERBERUS_SHOTS, "backups-phone.png"), fullPage: true });

    await part.locator("li").filter({ hasText: world.name }).last().getByRole("button").click();
    await dialog.getByRole("button", { name: /^Bring back the backup of/ }).first().click();
    await expect(page).toHaveURL(/#\/world\//);
    const back = await json<WorldDetail>(await request.get(`/api/worlds/${/#\/world\/([^/]+)/.exec(page.url())![1]!}`));
    expect(back.people.map((p) => p.name).sort()).toEqual(world.people.map((p) => p.name).sort());
  } finally {
    await request.put("/api/backups/second", { data: { folder: "" } });
    rmSync(place, { recursive: true, force: true });
  }
});

test("the connections say whether their keys are encrypted, and offer to clear older copies", async ({ page }) => {
  const info: KeyLockInfo = { possible: true, keys: 2, open: 0, stuck: [], refused: false, problem: "", older: 2 };
  let asked = 0;
  await page.route("**/api/keys", (r) => r.fulfill({ json: info }));
  await page.route("**/api/keys/clear-older", (r) => {
    asked++;
    return r.fulfill({ json: { ...info, older: 0 } });
  });
  await page.goto("/#/settings/connections");
  const part = page.locator("#settings-connections");
  await expect(part).toContainText("Your keys are saved encrypted.");
  await part.getByRole("button", { name: "Clear old keys" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Clear old keys" }).click();
  await expect(part.getByRole("button", { name: "Clear old keys" })).toHaveCount(0);
  expect(asked).toBe(1);

  Object.assign(info, { stuck: ["My proxy"], refused: true, older: 0 });
  await page.reload();
  await expect(part.getByRole("alert")).toContainText("My proxy was locked on another PC");
});

test("a world that can't be opened is named above the others, with the way to its backup", async ({ page, request }) => {
  const world = await newStreet(request);
  await page.route("**/api/worlds", async (r) => {
    if (r.request().method() !== "GET") return r.fallback();
    const all = (await (await r.fetch()).json()) as { unreadable: unknown[] };
    const at = new Date(Date.now() - 3 * 3_600_000).toISOString();
    return r.fulfill({ json: { ...all, unreadable: [{ id: "lost-1a2b", name: "The lost harbour", backedUpAt: at }, { id: "gone-1a2b", name: "The far shore", backedUpAt: null }] } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/");
  const said = page.getByRole("alert").filter({ hasText: "The lost harbour could not be opened" });
  await expect(said).toContainText("The last backup was made");
  await expect(page.getByRole("alert").filter({ hasText: "The far shore could not be opened" })).toContainText("There is no backup of it");
  await expect(page.locator(`a.world-card[href*="${world.id}"]`)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (process.env.CERBERUS_SHOTS) await page.screenshot({ path: join(process.env.CERBERUS_SHOTS, "unreadable-phone.png") });
  await said.getByRole("link", { name: "Bring it back from Backups" }).click();
  await expect(page.locator("#settings-backups")).toBeVisible();
  // Settings asks for the worlds too, for its chooser: that answer may still be on its way.
  await page.unrouteAll({ behavior: "ignoreErrors" });
});
