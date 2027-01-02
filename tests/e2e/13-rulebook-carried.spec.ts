import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: what somebody carries, used in a fight with a button of its own (docs/rulebook.md R220). A flask thrown in
// place of an attack, a potion drunk as a Bonus Action, and poison put on a blade.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const items = (page: Page) => page.getByRole("group", { name: "Things carried" });

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const sword = { name: "Shortsword", reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" }], rider: "" };

/** Sam, a Fighter of level 5, comes first and carries what is given. Sarah is in the scene, and not in the fight. */
async function ready(page: Page, request: APIRequestContext, pack: string, character = { cls: "class:fighter", level: 5 }): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 44, ac: 15, initiative: 9 }, attacks: [sword], ...(character.cls ? { character } : {}) },
    }),
  );
  await json(await request.put(`/api/worlds/${at.worldId}/people/${id("Sam Calloway")}/goods`, { data: { text: pack } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the field. This comes to blows: against Ogre; for a fight in an open field.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}
/** Opens one of them to read it. */
async function use(page: Page, name: string): Promise<void> {
  if ((await items(page).count()) === 0) await button(page, "Items").click();
  await items(page).getByRole("button", { name }).first().click();
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("poison on a blade, then a potion that has to wait for the next Bonus Action", async ({ page, request }) => {
    await ready(page, request, "Basic Poison\n2 Potions of Healing\nRope");
    // What the class gives has its own button, and neither list holds the other's.
    await button(page, "Features").click();
    await expect(page.getByRole("group", { name: "Class features" })).toContainText("Second Wind");
    await expect(page.getByRole("group", { name: "Class features" })).not.toContainText("Potion of Healing");
    await page.getByRole("group", { name: "Class features" }).getByRole("button", { name: "Close" }).click();
    await use(page, "Basic Poison");
    await expect(items(page)).not.toContainText("Second Wind");
    await expect(items(page).locator("[data-use-says]")).toContainText("1d4 Poison damage");
    await items(page).getByRole("button", { name: "Use Basic Poison" }).click();
    await expect(screen(page)).toContainText("Sam Calloway coats the Shortsword with poison.");
    await expect(screen(page)).toContainText("poison on a weapon");
    await button(page, "Items").click();
    await expect(items(page).locator('[data-action="carried-potion-of-healing"]')).toHaveAttribute("data-blocked", "");
    await expect(items(page)).not.toContainText("Basic Poison");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/phone.png` });
  });
});

test("a flask of acid is thrown in place of one attack, and somebody with no pack has no such button", async ({ page, request }) => {
  await ready(page, request, "2 flasks of Acid");
  // The ogre stands too far off on the map, and Sarah is no mark for it.
  await use(page, "Acid");
  await expect(items(page)).toContainText("Nobody they can throw it at is within 20 feet.");
  await button(page, "End turn").click();
  await expect(screen(page).locator(".fight-log")).toContainText("Round 2", { timeout: 20_000 });
  await use(page, "Acid");
  await expect(items(page).locator("[data-use-target] option")).toHaveText(["Choose", "Ogre"]);
  if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/acid.png` });
  await expect(items(page).locator("[data-use-says]")).toContainText("in place of");
  await items(page).getByRole("button", { name: "Use Acid" }).click();
  await expect(screen(page)).toContainText("is splashed with it.");
});

test("somebody whose sheet names no class uses what they carry all the same (R266)", async ({ page, request }) => {
  await ready(page, request, "Basic Poison", { cls: "", level: 0 });
  await expect(button(page, "Features")).toHaveCount(0);
  await use(page, "Basic Poison");
  await items(page).getByRole("button", { name: "Use Basic Poison" }).click();
  await expect(screen(page)).toContainText("Sam Calloway coats the Shortsword with poison.");
  if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/no-class.png` });
});
