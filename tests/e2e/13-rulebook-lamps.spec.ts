import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: a torch lit, set down and seen on the map (docs/rulebook.md R245), and spells that are cast once and
// strike with an action of their own after that (R246).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const SARAH = "Sarah";
const WALTER = "Walter Brask";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const light = (page: Page) => page.locator("[data-map-light]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const SWORD = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };

/** Sam, a Druid with a pack, against Walter Brask in an open field in the dark. */
async function meets(page: Page, request: APIRequestContext, spells: string[], pack = ""): Promise<void> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A walk in the dark", playerId: id(SAM), scene: { place: "The field behind the houses", storyTime: "2026-03-03T23:40", weather: "Clear" }, castIds: [id(SARAH), id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  for (const name of [SAM, WALTER]) {
    const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 120, ac: 11, initiative: name === SAM ? 30 : 1 };
    const scores = { str: 14, dex: 10, con: 14, int: 10, wis: 16, cha: 10 };
    const own = name === SAM ? { character: { cls: "class:druid", level: 5 }, casting: { ability: "wis", level: 5, slots: [4, 3, 2, 0, 0, 0, 0, 0, 0], pact: null, dc: 14, attack: 6, spells: spells.map((x) => ({ name: x, per: 0, asLevel: 0 })) } } : {};
    await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data: { scores, proficiency: 3, vitals, attacks: [SWORD], ...own } }));
  }
  if (pack) await json(await request.put(`/api/worlds/${world.id}/people/${id(SAM)}/goods`, { data: { text: pack } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json<PlayState>(
    await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/fight`, {
      data: { do: "start", ground: "open", light: "dark", fighters: [SAM, WALTER].map((name) => ({ personId: id(name), side: name === SAM ? "with" : "against", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
}

async function torch(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request, [], "Torches x2, Tinderbox");
  await expect(light(page)).toHaveText("Darkness: you cannot see in it");
  await button(page, "Light a Torch").click();
  await expect(screen(page)).toContainText(`${SAM} lights a torch.`);
  await expect(button(page, "Light a Torch")).toHaveCount(0);
  await expect(light(page)).toHaveText("Darkness: you have light where you stand");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/torch-hand-${name}.png` });
  await button(page, "Items").click();
  await page.getByRole("button", { name: /^Set down the torch/ }).click();
  await page.locator("[data-use-go]").click();
  await expect(page.locator('[data-map-lamp="Torch"]')).toBeAttached();
  const at = await page.locator(`[data-token="${SAM}"]`).getAttribute("data-at");
  expect(await page.locator('[data-map-lamp="Torch"]').getAttribute("data-at")).toBe(at);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/torch-down-${name}.png` });
}

test("a torch is lit from the fight's own screen, and lies on the map where it is set down", async ({ page, request }) => {
  await torch(page, request, "desk");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("a torch is lit from the fight's own screen, and lies on the map where it is set down", async ({ page, request }) => {
    await torch(page, request, "phone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test("Produce Flame is taken in hand, thrown with an action of its own, and put out", async ({ page, request }) => {
  await meets(page, request, ["Produce Flame"]);
  await button(page, "Cast").click();
  await spell(page, "Produce Flame").click();
  await expect(page.locator("[data-cast-waits]")).toContainText("Nothing is rolled as it is cast");
  await button(page, "Cast Produce Flame").click();
  await expect(light(page)).toHaveText("Darkness: you have light where you stand");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/flame-hand.png` });
  await button(page, "Cast").click();
  await spell(page, "Produce Flame").click();
  await expect(screen(page)).toContainText("Press whom it strikes. A Magic action.");
  await page.locator(`[data-fighter-card="${WALTER}"]`).click();
  await button(page, /^Throw .*Produce Flame|^Hurl/).click();
  await expect(screen(page)).toContainText(/Produce Flame/);
  await expect(screen(page)).toContainText(/Fire damage/);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/flame-thrown.png` });
  await button(page, "Cast").click();
  await button(page, "End Produce Flame").click();
  await expect(button(page, "End Produce Flame")).toHaveCount(0);
  await expect(light(page)).toHaveText("Darkness: you cannot see in it");
});
