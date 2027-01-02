import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: Darkness cast on something its caster picks up is around them from then on, and goes along as they walk
// (docs/rulebook.md R249).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const WALTER = "Walter Brask";
const DARKNESS = "Darkness";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const map = (page: Page) => page.locator("[data-fight-map]");
const zone = (page: Page) => page.locator(`[data-map-zone="${DARKNESS}"]`);
const placeOf = async (page: Page, name: string): Promise<[number, number]> => (await page.locator(`[data-token="${name}"]`).getAttribute("data-at"))!.split(",").map(Number) as [number, number];

/** A press on one square of the map: a finger's on a phone. */
async function press(page: Page, x: number, y: number): Promise<void> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  const [px, py] = [box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!];
  await (page.viewportSize()!.width < 500 ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
}

/** Sam, a Wizard, against Walter Brask in an open field in daylight. */
async function meets(page: Page, request: APIRequestContext): Promise<void> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A dark field", playerId: id(SAM), scene: { place: "The field behind the houses", storyTime: "2026-03-03T19:40", weather: "Clear" }, castIds: [id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  for (const name of [SAM, WALTER]) {
    // Walter Brask has no legs to speak of, so the darkness has to come to him.
    const vitals = { speed: name === SAM ? 30 : 0, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 120, ac: 11, initiative: name === SAM ? 30 : 1 };
    const scores = { str: 14, dex: 10, con: 14, int: 16, wis: 10, cha: 10 };
    const own = name === SAM ? { casting: { ability: "int", level: 5, slots: [4, 3, 2, 0, 0, 0, 0, 0, 0], pact: null, dc: 14, attack: 6, spells: [{ name: DARKNESS, per: 0, asLevel: 0 }] } } : {};
    await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data: { scores, proficiency: 3, vitals, ...own } }));
  }
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json<PlayState>(
    await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/fight`, {
      data: { do: "start", ground: "open", light: "bright", fighters: [SAM, WALTER].map((name) => ({ personId: id(name), side: name === SAM ? "with" : "against", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
}

async function carries(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request);
  await button(page, "Cast").click();
  await spell(page, DARKNESS).click();
  const offer = page.locator("[data-map-aim]");
  await expect(offer).toContainText("a 15-foot-radius Sphere");
  const choice = screen(page).locator("[data-cast-choice]");
  await expect(choice).toHaveValue("");
  await choice.selectOption("On something they pick up");
  await expect(offer).toContainText("a 15-foot Emanation");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/dark-aim-${name}.png` });
  await page.locator("[data-map-go]").click();
  await expect(screen(page)).toContainText(`It goes along with ${SAM}.`);
  await expect(zone(page)).toBeVisible();
  await expect(screen(page)).not.toContainText(`${WALTER} is in the darkness now.`);

  // Seven squares lie between them. Four of them walked, and the dark that came along reaches him.
  const edge = zone(page).locator("path").first();
  const was = await edge.getAttribute("d");
  const [x, y] = await placeOf(page, SAM);
  // On a phone he is past the edge of the map, and the mark there goes to him. Sam is past it then, and has the mark.
  if (await page.locator(".map-away").count()) await page.locator(".map-away").first().click();
  await press(page, x + 2, y - 4);
  await button(page, "Walk there").click();
  await expect.poll(() => placeOf(page, SAM)).toEqual([x + 2, y - 4]);
  await expect(screen(page)).toContainText(`${WALTER} is in the darkness now.`);
  expect(await edge.getAttribute("d")).not.toBe(was);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/dark-walked-${name}.png` });
}

test("Darkness on something they pick up goes along with them", async ({ page, request }) => {
  await carries(page, request, "desk");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("Darkness on something they pick up goes along with them", async ({ page, request }) => {
    await carries(page, request, "phone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
