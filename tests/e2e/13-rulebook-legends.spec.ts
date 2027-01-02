import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { finished, json, openStory } from "./helpers.ts";

// The rule book: what a dragon and the like have that nobody else does. A saving throw it failed is one it can succeed on
// all the same, and the form that starts a fight asks whether it is fought in its lair (docs/rulebook.md R251). Right
// after somebody else's turn it does one thing more (R252).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 10, dex: 10, con: 14, int: 18, wis: 10, cha: 10 };

async function defies(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 200, ac: 18, initiative: 30 };
  const casting = { ability: "int", level: 17, slots: [4, 3, 3, 3, 2, 1, 1, 1, 1], pact: null, dc: 25, attack: null, spells: [{ name: "Hold Monster" }] };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === "Sam Calloway")!.id}/sheet`, { data: { scores: SCORES, proficiency: 6, vitals, attacks: [], casting } }));
  await page.reload();
  await finished(page);

  await page.getByRole("button", { name: "Fight", exact: true }).click();
  const form = page.getByRole("form", { name: "Fight" });
  const lair = form.locator("[data-fight-lair]");
  // Nobody here has a lair, so nothing asks about one.
  await expect(lair).toHaveCount(0);
  const opponents = form.locator("[data-opponents]");
  await opponents.locator("summary").click();
  await opponents.locator(".field").filter({ hasText: "Look up a stat block" }).locator("input").fill("Adult Red Dragon");
  await opponents.getByRole("button", { name: /^Adult Red Dragon page/ }).click();
  await opponents.locator("[data-opponents-bring]").click();
  await expect(lair).toContainText("It is fought in the lair of Adult Red Dragon");
  await lair.getByRole("checkbox").check();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/lair-${name}.png`, fullPage: true });
  const asked = page.waitForRequest((r) => r.method() === "POST" && (r.postData() ?? "").includes('"start"'));
  await form.getByRole("button", { name: "Roll Initiative" }).click();
  expect((await asked).postDataJSON()).toMatchObject({ do: "start", lair: true });

  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await button(page, "Cast").click();
  await screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: /Hold Monster/ }).click();
  await page.locator('[data-fighter-card="Adult Red Dragon"]').click();
  await button(page, "Cast Hold Monster").click();
  await expect(screen(page)).toContainText("Legendary Resistance: Adult Red Dragon fails the Wisdom saving throw, and succeeds instead.");
  await expect(page.locator('[data-fighter-card="Adult Red Dragon"]')).not.toContainText("Paralyzed");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/defies-${name}.png` });

  // Sam's turn is over, and the dragon does something before its own begins.
  await button(page, "End turn").click();
  const told = screen(page).getByText(/^Legendary Action\. Adult Red Dragon uses (Pounce|Fiery Rays|Commanding Presence)\.$/);
  await expect(told.first()).toBeAttached({ timeout: 15_000 });
  // And then it has its turn, without anybody pressing for it, and Sam has his again.
  await expect(screen(page)).toContainText("Round 2", { timeout: 30_000 });
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/legend-${name}.png` });
}

test("a dragon that fails a saving throw succeeds on it all the same, and the form asks about its lair", async ({ page, request }) => {
  await defies(page, request, "desk");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a dragon that fails a saving throw succeeds on it all the same, and the form asks about its lair", async ({ page, request }) => {
    await defies(page, request, "phone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
