import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: a Bearded Devil's glaive opens a wound that bleeds as each turn begins, until somebody stanches it
// (docs/rulebook.md R262).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const screen = (page: Page) => page.locator("[data-fight-screen]");
// A Constitution of 8 makes the saving throw 11 against 12, and a Wisdom of 10 makes the Medicine check 12 against 12.
const SCORES = { str: 14, dex: 10, con: 8, int: 10, wis: 10, cha: 10 };
const SWORD = { name: "Shortsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };

async function bleeds(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  for (const [who, initiative] of [["Sam Calloway", 9], ["Sarah", 7]] as const)
    await json(
      await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === who)!.id}/sheet`, {
        data: { scores: SCORES, proficiency: 2, vitals: { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: true, hpMax: 90, ac: 11, initiative }, attacks: [SWORD] },
      }),
    );
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the field. This comes to blows: against Bearded Devil; for a fight in an open field.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "End turn", exact: true }).click();
  await expect(screen(page)).toContainText("will not close, and bleeds as each of their turns begins.", { timeout: 30_000 });
  const close = screen(page).locator('[data-grab="stanch"]');
  await expect(close.first()).toBeVisible({ timeout: 20_000 });
  await expect(screen(page).locator(".fighter-given").filter({ hasText: "bleeding" }).first()).toBeVisible();
  if (name === "desk") await expect(screen(page)).toContainText("bleeds, and loses 3 Hit Points.");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/wound-open-${name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await close.first().click();
  await expect(screen(page)).toContainText("and it bleeds no more.");
  await expect(close).toHaveCount(0);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/wound-closed-${name}.png` });
}

for (const [name, size] of [["desk", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const) {
  test.describe(`on a ${name}`, () => {
    test.use({ viewport: size, hasTouch: name === "phone" });
    test("a devil's wound bleeds until somebody stanches it", async ({ page, request }) => bleeds(page, request, name));
  });
}
