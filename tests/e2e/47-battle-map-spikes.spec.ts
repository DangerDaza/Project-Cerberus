import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet, doorsOpen } from "./helpers.ts";

// Spike Growth on a map (docs/rulebook.md R136): the screen says what a way through the spikes costs before it is
// walked, every square of them deals its damage as it is stepped onto, and Take it back takes the whole walk.
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const screen = (page: Page) => page.locator("[data-fight-screen]");
const map = (page: Page) => page.locator("[data-fight-map]");
const piece = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const go = (page: Page) => page.locator("[data-map-go]");
const log = (page: Page) => screen(page).locator(".fight-log");
const walkSays = (page: Page) => page.locator("[data-map-walk]");

const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };

type At = { worldId: string; storyId: number; id: (name: string) => number };

/** Sam, who can cast Spike Growth, against Walter, with Sarah beside Sam: Sam acts first. */
async function ready(request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The yard behind the house", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { worldId: world.id, storyId };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "wis", level: 3, slots: [2, 2, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Spike Growth", per: null }] };
  const sheets = { "Sam Calloway": { hpMax: 40, ac: 15, initiative: 9, attacks: [longsword], casting }, Sarah: { hpMax: 16, ac: 14, initiative: 8, attacks: [longsword] }, "Walter Brask": { hpMax: 60, ac: 12, initiative: -5, attacks: [longsword] } };
  for (const [name, { hpMax, ac, initiative, ...rest }] of Object.entries(sheets)) await json(await request.put(`/api/worlds/${at.worldId}/people/${id(name)}/sheet`, { data: { vitals: { ...vitals, hpMax, ac, initiative }, ...rest } }));
  return { ...at, id };
}

async function fight(page: Page, request: APIRequestContext, at: At): Promise<void> {
  // The opening is written first.
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  await json(
    await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/fight`, {
      data: { do: "start", ground: "open", fighters: [{ personId: at.id("Sam Calloway"), side: "with", surprised: false }, { personId: at.id("Sarah"), side: "with", surprised: false }, { personId: at.id("Walter Brask"), side: "against", surprised: false }] },
    }),
  );
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await expect(page.locator("[data-fight-turn]")).toHaveText("Your turn");
  await expect(page.locator(".wipe")).toHaveCount(0);
}

/** Where a square is on the screen. */
async function spotOf(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  return { x: box.x + (x + 0.5 - left!) * cell!, y: box.y + (y + 0.5 - top!) * cell! };
}
const placeOf = async (p: Locator): Promise<[number, number]> => (await p.getAttribute("data-at"))!.split(",").map(Number) as [number, number];
const squaresOf = async (page: Page): Promise<string[]> => ((await page.locator("[data-map-area]").getAttribute("data-map-area")) ?? "").split(" ");
const picture = async (page: Page, name: string): Promise<void> => {
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/${name}.png` });
};

/** The spikes are laid as they open, and a square of them two steps in from Sam's side is found: the way there, and how many of its squares are spikes. */
async function laid(page: Page, press: (x: number, y: number) => Promise<void>, pressOn: (l: Locator) => Promise<void>): Promise<{ from: [number, number]; to: [number, number] }> {
  const from = await placeOf(piece(page, "Sam Calloway"));
  await pressOn(button(page, "Cast"));
  await pressOn(screen(page).getByRole("button", { name: /^Spike Growth/ }));
  await expect(page.locator("[data-map-aim]")).toContainText("20-foot-radius Sphere");
  // Their middle is put on the corner six squares ahead of Sam, so that two squares lie between Sam and the spikes.
  await press(from[0] - 0.5, from[1] - 6.5);
  const spikes = new Set(await squaresOf(page));
  expect(spikes.has(`${from[0]},${from[1] - 3}`)).toBe(true);
  expect(spikes.has(`${from[0]},${from[1] - 2}`)).toBe(false);
  await pressOn(go(page));
  await expect(page.locator('[data-map-zone="Spike Growth"]')).toHaveCount(1);
  return { from, to: [from[0], from[1] - 4] };
}

test("on a map the spikes say what a way through them costs, deal it square by square, and Take it back takes the whole walk", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at);
  const click = async (x: number, y: number): Promise<void> => {
    const p = await spotOf(page, x, y);
    await page.mouse.click(p.x, p.y);
  };
  const { from, to } = await laid(page, click, (l) => l.click());

  // A square beside them costs nothing but its feet.
  await click(from[0], from[1] - 2);
  await expect(walkSays(page)).toContainText("Sam Calloway walks 10 feet, and has 20 left.");
  await expect(walkSays(page)).not.toContainText("Piercing");
  await button(page, "Cancel").click();

  // Two squares into them: every foot there costs two, and each square its damage.
  await click(to[0], to[1]);
  await expect(walkSays(page)).toContainText("Sam Calloway walks 30 feet, and has 0 left. On that way they take 2d4 Piercing damage twice in the spikes.");
  await picture(page, "pc-spikes-a-way");
  await go(page).click();
  await expect(piece(page, "Sam Calloway")).toHaveAttribute("data-at", `${to[0]},${to[1]}`);
  await expect(log(page)).toContainText("2d4 Piercing damage for 5 feet travelled in the spikes (1 of 2), 3 + 3 = 6.");
  await expect(log(page)).toContainText("2d4 Piercing damage for 5 feet travelled in the spikes (2 of 2), 3 + 3 = 6.");
  await expect(card(page, "Sam Calloway")).not.toContainText("Unhurt");
  await picture(page, "pc-spikes-walked");

  // The walk is one doing: taken back, they stand where they stood, whole.
  await button(page, "Take it back").click();
  await expect(piece(page, "Sam Calloway")).toHaveAttribute("data-at", `${from[0]},${from[1]}`);
  await expect(card(page, "Sam Calloway")).toContainText("Unhurt");
  await expect(log(page)).not.toContainText("travelled in the spikes");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("the cost of a way through the spikes is told and dealt, and the page does not run over", async ({ page, request }) => {
    const at = await ready(request);
    await fight(page, request, at);
    const tap = async (x: number, y: number): Promise<void> => {
      const p = await spotOf(page, x, y);
      await page.touchscreen.tap(p.x, p.y);
    };
    // The whole map is in view, so that a finger reaches every square of it.
    await button(page, "All").tap();
    const { to } = await laid(page, tap, (l) => l.tap());
    await tap(to[0], to[1]);
    await expect(walkSays(page)).toContainText("On that way they take 2d4 Piercing damage twice in the spikes.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await picture(page, "phone-spikes-a-way");
    await go(page).tap();
    await expect(piece(page, "Sam Calloway")).toHaveAttribute("data-at", `${to[0]},${to[1]}`);
    await expect(log(page)).toContainText("travelled in the spikes (2 of 2)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
