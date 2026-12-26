import { devices, expect, test } from "@playwright/test";
import type { UpdateView } from "../../src/shared/update.ts";
import { ensureConnected, json } from "./helpers.ts";

const OUTSIDE = "http://localhost:42172";
const PASSWORD = "gravel-otter-seventeen-lamps";

// The Update part of Settings. The server these tests run against was pointed
// at two throwaway git folders (scripts/e2e-server.mjs): the copy "on the PC"
// is one change behind, and there is one other branch. One test, start to
// end, because each step leaves that copy somewhere else than it found it.

test("Settings looks for a newer version, fetches it, and switches to another branch after asking", async ({ page, request, browser }) => {
  await ensureConnected(request);
  const first = await json<UpdateView>(await request.get("/api/update"));
  test.skip(!first.can, "this machine has no git");
  expect(first).toMatchObject({ branch: "main", behind: null, waiting: false, canRestart: false });

  // A phone that signed in has the part too, without the choice of branch. It looks, and is told what waits.
  await json(await request.put("/api/remote/password", { data: { password: PASSWORD } }));
  await json(await request.post("/api/remote/on", { data: {} }));
  try {
    const phone = await browser.newContext({ ...devices["iPhone 13"], baseURL: OUTSIDE });
    const away = await phone.newPage();
    await away.goto("/");
    await away.getByLabel("Password").fill(PASSWORD);
    await away.getByRole("button", { name: "Sign in" }).click();
    await away.getByRole("heading", { name: "Worlds" }).first().waitFor();
    await away.goto("/#/settings/update");
    const there = away.locator("section", { has: away.getByRole("heading", { name: "Update", exact: true }) });
    await expect(there.locator('[data-update="in-use"]')).toContainText("Cerberus is on main");
    await expect(there.getByRole("combobox")).toHaveCount(0);
    await expect(there).toContainText("Switching to another branch is done at the PC.");
    await there.getByRole("button", { name: "Look for updates" }).click();
    await expect(there.locator('[data-update="status"]')).toHaveText("1 change is waiting.");
    await expect(there.locator('[data-update="news"]')).toContainText("A door that creaks");
    // The branch is the PC's to choose, whatever a device asks for.
    const refused = await away.request.post("/api/update/switch", { data: { branch: "another-branch" }, headers: { origin: OUTSIDE } });
    expect(refused.status()).toBe(403);
    expect(await away.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await phone.close();
  } finally {
    await request.post("/api/remote/off", { data: {} });
  }

  await page.goto("/#/settings/update");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Update", exact: true }) });
  await expect(section.locator('[data-update="in-use"]')).toContainText("Cerberus is on main");
  await expect(section.locator('[data-update="in-use"]')).toContainText("The first version");
  await section.getByRole("button", { name: "Look for updates" }).click();
  await expect(section.locator('[data-update="status"]')).toHaveText("1 change is waiting.");
  await expect(section.locator('[data-update="news"]')).toContainText("A door that creaks");
  // Looking changed nothing.
  await expect(section.locator('[data-update="in-use"]')).toContainText("The first version");

  await section.getByRole("button", { name: "Update", exact: true }).click();
  await expect(section.locator('[data-update="status"]')).toHaveText("Updated.");
  await expect(section.locator('[data-update="in-use"]')).toContainText("A door that creaks");
  // Reached through a browser there is no window that could start over by itself.
  await expect(section.locator('[data-update="waiting"]')).toContainText("Close Cerberus and start it again");
  await expect(section.locator('[data-update="news"]')).toHaveCount(0);

  // Switching asks first, and "No" leaves everything where it was.
  await expect(section.getByRole("combobox")).toHaveValue("another-branch");
  await section.getByRole("button", { name: "Switch", exact: true }).click();
  await expect(section.locator('[data-update="asking"]')).toContainText("Switch Cerberus to another-branch?");
  await section.getByRole("button", { name: "No", exact: true }).click();
  await expect(section.locator('[data-update="asking"]')).toHaveCount(0);
  expect((await json<UpdateView>(await request.get("/api/update"))).branch).toBe("main");

  await section.getByRole("button", { name: "Switch", exact: true }).click();
  await section.getByRole("button", { name: "Yes, switch" }).click();
  await expect(section.locator('[data-update="status"]')).toHaveText("Switched to another-branch.");
  await expect(section.locator('[data-update="in-use"]')).toContainText("Cerberus is on another-branch");
  await expect(section.getByRole("combobox")).toHaveValue("main");
});

test("the Update part fits a phone-sized window without running off the side", async ({ page, request }) => {
  await ensureConnected(request);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/#/settings/update");
  await expect(page.getByRole("heading", { name: "Update", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
