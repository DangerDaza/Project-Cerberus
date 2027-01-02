import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: a Flaming Sphere is made in a free square, burns whoever ends a turn beside it, and is rolled along on a
// later turn (docs/rulebook.md R247).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const WALTER = "Walter Brask";
const SPHERE = "Flaming Sphere";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const map = (page: Page) => page.locator("[data-fight-map]");
const sphere = (page: Page) => page.locator(`[data-map-sits="${SPHERE}"]`);
const placeOf = async (page: Page, name: string): Promise<[number, number]> => (await page.locator(`[data-token="${name}"]`).getAttribute("data-at"))!.split(",").map(Number) as [number, number];

/** A press on one square of the map: a finger's on a phone. */
async function press(page: Page, x: number, y: number): Promise<void> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  const [px, py] = [box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!];
  await (page.viewportSize()!.width < 500 ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
}

/** Sam, a Druid, against Walter Brask in an open field at dusk. */
async function meets(page: Page, request: APIRequestContext): Promise<void> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A fire in the field", playerId: id(SAM), scene: { place: "The field behind the houses", storyTime: "2026-03-03T19:40", weather: "Clear" }, castIds: [id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  for (const name of [SAM, WALTER]) {
    // Walter Brask has no legs to speak of, so he stays where the sphere is.
    const vitals = { speed: name === SAM ? 30 : 0, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 120, ac: 11, initiative: name === SAM ? 30 : 1 };
    const scores = { str: 14, dex: 10, con: 14, int: 10, wis: 16, cha: 10 };
    const own = name === SAM ? { casting: { ability: "wis", level: 5, slots: [4, 3, 2, 0, 0, 0, 0, 0, 0], pact: null, dc: 14, attack: 6, spells: [{ name: SPHERE, per: 0, asLevel: 0 }] } } : {};
    await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data: { scores, proficiency: 3, vitals, ...own } }));
  }
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json<PlayState>(
    await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/fight`, {
      data: { do: "start", ground: "open", light: "dim", fighters: [SAM, WALTER].map((name) => ({ personId: id(name), side: name === SAM ? "with" : "against", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
}

async function rolls(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request);
  const [x, y] = await placeOf(page, WALTER);
  await button(page, "Cast").click();
  await spell(page, SPHERE).click();
  const offer = page.locator("[data-map-aim]");
  await expect(offer).toContainText(`It catches ${WALTER}.`);
  const go = page.locator("[data-map-go]");
  await expect(offer).toContainText("a square of fire and the 5 feet around it");
  // On a phone he is past the edge of the map, and the mark there goes to him.
  if (await page.locator(".map-away").count()) await page.locator(".map-away").first().click();
  // Not in the square he stands in.
  await press(page, x, y);
  await expect(screen(page)).toContainText("Somebody stands there, and it is made in a free space.");
  await expect(go).toBeDisabled();
  await press(page, x, y + 1);
  await expect(go).toBeEnabled();
  await go.click();
  await expect(sphere(page)).toHaveAttribute("data-at", `${x},${y + 1}`);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/sphere-made-${name}.png` });
  // Nobody has made a saving throw yet, and he makes his as his own turn ends.
  const burned = `${WALTER} takes`;
  await expect(screen(page)).not.toContainText(burned);
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText(burned);

  // His turn is over, and Sam rolls it into the square he stands in.
  await expect(button(page, "End turn")).toBeEnabled();
  await button(page, "Cast").click();
  await expect(spell(page, SPHERE)).toContainText("Move it");
  await spell(page, SPHERE).click();
  await expect(screen(page)).toContainText("Bonus Action");
  await press(page, x, y);
  await go.click();
  await expect(screen(page)).toContainText(`The sphere rolls into the space of ${WALTER}, and stops there.`);
  await expect(sphere(page)).toHaveAttribute("data-at", `${x},${y}`);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/sphere-rolled-${name}.png` });
  // The Bonus Action is gone, and the action is not.
  await expect(button(page, "Attack")).toBeEnabled();
}

test("a Flaming Sphere is made beside somebody, burns them as their turn ends, and is rolled into them on the next", async ({ page, request }) => {
  await rolls(page, request, "desk");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("a Flaming Sphere is made beside somebody, burns them as their turn ends, and is rolled into them on the next", async ({ page, request }) => {
    await rolls(page, request, "phone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
