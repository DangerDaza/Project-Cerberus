import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: Divine Intervention casts a Cleric spell that is not on the sheet, in a fight and on Cast
// (docs/rulebook.md R151).

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
type Press = (at: ReturnType<Page["locator"]>) => Promise<void>;

async function ready(page: Page, request: APIRequestContext, level: number): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 18, cha: 10 };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, {
      data: {
        scores,
        proficiency: 4,
        vitals: { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 80, ac: 15, initiative: 9 },
        casting: { ability: "wis", level, slots: [4, 3, 3, 3, 2], spells: [{ name: "Bless" }] },
        character: { cls: "class:cleric", level, background: null, species: null, choices: { method: "own", scores, subclass: true, picks: {} } },
      },
    }),
  );
  await page.reload();
  await finished(page);
}

async function calls(page: Page, press: Press): Promise<void> {
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(page.locator("[data-fight-turn]")).toHaveText("Your turn", { timeout: 15_000 });
  await press(button(page, "Cast"));
  const god = screen(page).locator("[data-cast-divine]");
  await expect(screen(page).getByRole("button", { name: /^Hallow/ })).toHaveCount(0);
  await expect(god).toHaveAttribute("aria-pressed", "false");
  await press(god);
  await expect(god).toHaveAttribute("aria-pressed", "true");
  // Level 5 first, and any level below it. Hallow takes a day by itself, and one action this way.
  await expect(screen(page).getByRole("button", { name: /^Bless/ })).toHaveCount(0);
  await expect(screen(page).getByRole("button", { name: /^Hallow/ })).toBeEnabled();
  await screen(page).locator("[data-cast-divine-level]").selectOption("2");
  await press(screen(page).getByRole("button", { name: /^Prayer of Healing/ }));
  await screen(page).locator("[data-cast-divine-level]").selectOption("4");
  await press(screen(page).getByRole("button", { name: /^Divination/ }));
  await page.screenshot({ path: test.info().outputPath("divine.png") });
  await press(button(page, "Cast Divination"));
  await expect(screen(page).locator("[data-cast]").last()).toContainText("Sam Calloway casts Divination");
  await press(button(page, "Features"));
  await expect(screen(page).locator('[data-counted="divine-intervention"]')).toContainText("0 of 1");
}

test("Divine Intervention is pressed in a fight, and casts a spell that is not on the sheet", async ({ page, request }) => {
  await ready(page, request, 10);
  await calls(page, (at) => at.click());
});

test("on a phone it is the same, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request, 10);
  await calls(page, (at) => at.tap());
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

test("on Cast it is ticked, picks nothing by itself, and a Wish says how long it is gone for", async ({ page, request }) => {
  await ready(page, request, 20);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  await expect(form.locator("[data-cast-spell]")).toHaveText("Bless");
  await form.locator("[data-cast-divine]").check();
  await expect(form.locator("[data-cast-spell]")).toHaveCount(0);
  await form.getByRole("button", { name: /^Wish/ }).click();
  await expect(form.locator("[data-cast-pay]")).toHaveText("Divine Intervention: one Magic action, and no spell slot. After a Wish it is gone for 2d4 Long Rests.");
  await page.screenshot({ path: test.info().outputPath("wish.png") });
  await form.locator('button[type="submit"]').click();
  await expect(page.locator("[data-cast]").last()).toContainText("Sam Calloway casts Wish");
  await expect(page.locator("body")).toContainText("it comes back when 6 Long Rests have gone by");
});
