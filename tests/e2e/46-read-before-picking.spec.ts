// What an option does can be read before it is picked (docs/decisions.md, P27).

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openElse, openStory, told } from "./helpers.ts";

const VITALS = { hpMax: 24, ac: 15, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: false };
const BOW = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };
const SPELLS = ["Sacred Flame", "Bless", "Cure Wounds"];

/** Sam, who casts and shoots, in a world played in full. */
async function ready(page: Page, request: APIRequestContext): Promise<string> {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "wis", level: 3, slots: [4, 2, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: null })) };
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, { data: { vitals: VITALS, attacks: [BOW], casting } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...VITALS, initiative: 0 } } }));
  await page.reload();
  await finished(page);
  return worldId;
}

const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const size of [
  { name: "PC", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 780 },
]) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test("every condition says what it does before one is picked, and picking moves nothing", async ({ page, request }) => {
      // The list of pages is beside the story only on a wide screen: the size is changed once the form is up.
      await page.setViewportSize({ width: 1280, height: 800 });
      await openStory(page, request);
      await openElse(page, "Who is here");
      const row = page.locator(".cast-item", { hasText: "Sarah" });
      await row.hover();
      await row.getByRole("button", { name: "Give Sarah a condition" }).click();
      const dialog = page.getByRole("dialog", { name: "Give Sarah a condition" });
      await page.setViewportSize({ width: size.width, height: size.height });
      const options = dialog.getByRole("radiogroup", { name: "Condition" }).locator(".told-option");
      for (const words of await options.locator(".field-hint").all()) await expect(words).toBeVisible();
      await expect(options.locator(".field-hint")).toHaveCount(await options.count());
      await expect(dialog.locator('[data-told="sealed"]')).toContainText("Only the story can end it.");
      const smitten = told(dialog, "Condition", "Smitten");
      await expect(smitten).not.toBeChecked();
      await smitten.scrollIntoViewIfNeeded();
      const before = (await smitten.boundingBox())!.y;
      await smitten.check();
      expect(Math.abs((await smitten.boundingBox())!.y - before)).toBeLessThan(2);
      expect(await sideways(page)).toBe(0);
      await page.screenshot({ path: test.info().outputPath("conditions.png") });
    });

    test("every spell on the Cast screen says what it does, picked or not", async ({ page, request }) => {
      await ready(page, request);
      await page.getByRole("button", { name: "Cast", exact: true }).click();
      const form = page.getByRole("form", { name: "Cast" });
      const list = form.locator("[data-cast-spells]");
      // The story names no spell, so the list opens by itself once it has been read. A press then would shut it.
      await expect(list).toHaveAttribute("open", "");
      await expect(list.locator('[data-told-about="Bless"]')).toContainText("Whenever a target makes an attack roll or a saving throw");
      for (const name of SPELLS) await expect(list.locator(`[data-told-about="${name}"]`)).toBeVisible();
      expect(await sideways(page)).toBe(0);
      await page.screenshot({ path: test.info().outputPath("spells.png") });
    });

    test("in a fight, what each spell and each grip does opens without choosing one, and stays open", async ({ page, request }) => {
      await ready(page, request);
      await composer(page).fill("I step into the yard. This comes to blows: against Goblin Warrior.");
      await composer(page).press("Enter");
      const screen = page.locator("[data-fight-screen]");
      await expect(screen).toBeVisible({ timeout: 15_000 });
      await screen.getByRole("button", { name: "Attack", exact: true }).click();
      const does = screen.locator(".fight-choices [data-fight-told]");
      await does.locator("> summary").click();
      await expect(does).toContainText("Grapple. They are held");
      await screen.getByRole("button", { name: "Cast", exact: true }).click();
      await does.locator("> summary").click();
      await expect(does).toContainText("Whenever a target makes an attack roll or a saving throw");
      await screen.getByRole("button", { name: /^Bless/ }).click();
      await expect(does).toHaveAttribute("open", "");
      expect(await sideways(page)).toBe(0);
      await page.screenshot({ path: test.info().outputPath("fight.png") });
    });

    test("a world says what Light and Full are before one is picked", async ({ page, request }) => {
      const { worldId } = await openStory(page, request);
      await page.goto(`/#/world/${worldId}/rulebook`);
      await expect(told(page, "How this world is played", "off")).toBeChecked();
      await expect(page.locator('[data-told="light"]')).toContainText("the book's fifteen conditions");
      await expect(page.locator('[data-told="full"]')).toContainText("Death Saving Throws");
      expect(await sideways(page)).toBe(0);
      await expect(page.locator(".wipe")).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath("world.png") });
    });
  });
}
