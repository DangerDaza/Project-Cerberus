import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, doorsOpen, finished, json, openStory } from "./helpers.ts";

// The rule book: how monsters get about, on the map (docs/rulebook.md R243). Anybody can stop among a swarm, and
// whoever goes through walls is told what stopping in one costs.
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const SARAH = "Sarah";
const RATS = "Swarm Of Rats";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const at = (page: Page, name: string): Promise<string> => page.locator(`[data-token="${name}"]`).getAttribute("data-at").then((x) => x!);
const SWORD = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const INCORPOREAL = {
  name: "Incorporeal Movement",
  text: "The specter can move through other creatures and objects as if they were Difficult Terrain. It takes 5 (1d10) Force damage if it ends its turn inside an object.",
  trait: true,
};

async function meets(page: Page, request: APIRequestContext, more: object = {}): Promise<void> {
  const story = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${story.worldId}`));
  await json(await request.put(`/api/worlds/${story.worldId}/rulebook`, { data: { mode: "full" } }));
  for (const name of [SAM, SARAH]) {
    const vitals = { speed: 60, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 120, ac: 11, initiative: name === SAM ? 30 : 20 };
    const scores = { str: 14, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
    await json(await request.put(`/api/worlds/${story.worldId}/people/${world.people.find((p) => p.name === name)!.id}/sheet`, { data: { scores, proficiency: 2, vitals, attacks: [SWORD], ...(name === SAM ? more : {}) } }));
  }
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step out onto the grass. This comes to blows: against Swarm of Rats; beside ${SARAH}; for a fight in an open field.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
}

/** Sam walks in among the rats, and both are there to be seen and pressed. */
async function among(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request);
  await card(page, RATS).click();
  await expect(button(page, "Walk up and attack")).toBeVisible();
  await button(page, "Into their space").click();
  await expect(page.locator("[data-map-walk]")).toContainText(`${SAM} walks`);
  await button(page, "Walk there").click();
  await expect.poll(() => at(page, SAM)).toBe(await at(page, RATS));
  const [mine, theirs] = [(await page.locator(`[data-token="${SAM}"]`).boundingBox())!, (await page.locator(`[data-token="${RATS}"]`).boundingBox())!];
  expect(Math.hypot(mine.x - theirs.x, mine.y - theirs.y)).toBeGreaterThan(6);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/ways-${name}.png` });
  // Nobody is asked to walk in where they are already, and the blow is struck from there.
  await card(page, RATS).click();
  await expect(button(page, "Into their space")).toHaveCount(0);
  await button(page, `Attack ${RATS}`).click();
  await expect(screen(page)).toContainText("Longsword");
}

test("a person walks in among a swarm, and both are drawn on the one square", async ({ page, request }) => {
  await among(page, request, "desk");
});

test("whoever goes through walls is told what stopping in one costs, and pays it as their turn ends", async ({ page, request }) => {
  await meets(page, request, { acts: [INCORPOREAL] });
  // The wall at the left, straight across from them.
  const [x, y] = (await at(page, SAM)).split(",").map(Number) as [number, number];
  expect(x).toBeGreaterThan(0);
  const map = page.locator("[data-fight-map]");
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map.getAttribute(a))));
  const box = (await map.locator("> svg").boundingBox())!;
  await page.mouse.click(box.x + (0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!);
  const offer = page.locator("[data-map-walk]");
  await expect(offer).toContainText("It is inside something solid: a turn that ends there hurts them.");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/ways-wall.png` });
  await button(page, /^(?:Walk|Dash) there$/).click();
  await expect.poll(() => at(page, SAM)).toBe(`0,${y}`);
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Incorporeal Movement");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the walk in among a swarm is a press there too", async ({ page, request }) => {
    await among(page, request, "phone");
  });
});
