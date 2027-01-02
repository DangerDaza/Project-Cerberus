import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, doorsOpen, finished, json, openStory } from "./helpers.ts";

// The rule book: a monster goes over people and takes them in (docs/rulebook.md R235). A Gelatinous Cube rolls over
// whoever is slow enough; they are drawn in it, and fight their way out or are pulled out by a friend.
//
// The test server's d20 always comes up 12 and every other die 3.

const SAM = "Sam Calloway";
const SARAH = "Sarah";
const CUBE = "Gelatinous Cube";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const token = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
// Slow on their feet, a 12 is not enough against the cube; quick, it is.
const SLOW = { str: 16, dex: 6, con: 14, int: 10, wis: 10, cha: 10 };
const QUICK = { ...SLOW, dex: 18 };

/** A fight with the cube, until it has one of them in it. */
async function engulfed(page: Page, request: APIRequestContext, who: string): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  for (const name of [SAM, SARAH]) {
    const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 120, ac: 11, initiative: name === SAM ? 30 : 20 };
    await json(await request.put(`/api/worlds/${at.worldId}/people/${world.people.find((p) => p.name === name)!.id}/sheet`, { data: { scores: name === who ? SLOW : QUICK, proficiency: 2, vitals, attacks: [] } }));
  }
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the passage. This comes to blows: against ${CUBE}; beside ${who === SAM ? "nobody" : SARAH}; for a fight in an open field.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  for (let round = 2; round < 8 && !(await card(page, who).innerText()).includes(`inside ${CUBE}`); round++) {
    await button(page, "End turn").click();
    if (who === SARAH) {
      await expect(card(page, SARAH)).toHaveAttribute("data-turn", "true", { timeout: 20_000 });
      await button(page, "End turn").click();
    }
    await expect(screen(page)).toContainText(`Round ${round}`, { timeout: 20_000 });
    await expect(button(page, "End turn")).toBeEnabled({ timeout: 20_000 });
  }
  await expect(card(page, who)).toContainText(`inside ${CUBE}`);
  await expect(token(page, who)).toHaveAttribute("data-at", (await token(page, CUBE).getAttribute("data-at"))!);
}

test("whoever a Gelatinous Cube closed over fights their way out of it", async ({ page, request }) => {
  await engulfed(page, request, SAM);
  await expect(screen(page)).toContainText(`${CUBE} closes over ${SAM}, who hangs in it and can hardly move or breathe.`);
  await button(page, `Get out of ${CUBE}`).click();
  await expect(screen(page)).toContainText(`${SAM} is out of it.`, { timeout: 15_000 });
  await expect(card(page, SAM)).not.toContainText(`inside ${CUBE}`);
  expect(await token(page, SAM).getAttribute("data-at")).not.toBe(await token(page, CUBE).getAttribute("data-at"));
  await button(page, "Take it back").click();
  await expect(card(page, SAM)).toContainText(`inside ${CUBE}`, { timeout: 15_000 });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a friend is pulled out of it, and the acid has the arms of whoever does it", async ({ page, request }) => {
    await engulfed(page, request, SARAH);
    await button(page, `Pull ${SARAH} out of ${CUBE}`).click();
    await expect(screen(page)).toContainText(`${SAM} reaches into ${CUBE} to pull ${SARAH} out.`, { timeout: 15_000 });
    await expect(screen(page)).toContainText("to whoever reaches in");
    await expect(card(page, SARAH)).not.toContainText(`inside ${CUBE}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
