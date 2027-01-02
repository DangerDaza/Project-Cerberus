import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: a fight in deep water and under it (docs/rulebook.md R284), and Alter Self (R285). A shot under water
// has Disadvantage and the map says so first, whoever breathes air holds their breath, and a map that is all under
// water can be drawn.
//
// The test server's d20 always comes up 12 and every other die 3. CERBERUS_PICTURES=<folder> saves a picture.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const WALTER = "Walter Brask";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const SCORES = { str: 14, dex: 14, con: 14, int: 16, wis: 10, cha: 10 };
const BOW = { name: "Longbow", reach: "ranged", span: "range 150/600 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Piercing" }], rider: "" };
const CASTING = { ability: "int", level: 5, slots: [4, 3, 2, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Alter Self", per: 0, asLevel: 0 }] };

/** Sam against Walter on a ready map, and it is Sam's turn. */
async function begun(page: Page, request: APIRequestContext, ground: string): Promise<{ worldId: string; sam: number }> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (who: string): number => world.people.find((p) => p.name === who)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "By the lake", playerId: id(SAM), scene: { place: "The lake below the houses", storyTime: "2026-03-03T12:40", weather: "Clear" }, castIds: [id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  for (const who of [SAM, WALTER]) {
    const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 90, ac: 11, initiative: who === SAM ? 30 : 1 };
    await json(await request.put(`/api/worlds/${world.id}/people/${id(who)}/sheet`, { data: { scores: SCORES, proficiency: 3, vitals, ...(who === SAM ? { attacks: [BOW], casting: CASTING } : {}) } }));
  }
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json<PlayState>(
    await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/fight`, {
      data: { do: "start", ground, light: "bright", fighters: [SAM, WALTER].map((who) => ({ personId: id(who), side: who === SAM ? "with" : "against", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  return { worldId: world.id, sam: id(SAM) };
}

async function drags(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await begun(page, request, "under");
  await expect(page.locator("[data-map-under]")).toBeAttached();
  await button(page, "Attack").click();
  await screen(page).getByRole("button", { name: /^Longbow/ }).click();
  // On a phone somebody far off is past the map's edge: their name there brings them in.
  const away = page.getByRole("button", { name: `${WALTER} is out of sight: go there` });
  if (await away.count()) await away.click();
  await expect(away).toHaveCount(0);
  const box = (await page.locator(`[data-token="${WALTER}"]`).boundingBox())!;
  if (name === "phone") await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  else await page.locator(`[data-token="${WALTER}"]`).click();
  await expect(page.locator("[data-map-strike]")).toContainText("under water: Disadvantage");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/under-${name}.png` });
  await button(page, "Cancel").click();
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Sam Calloway holds their breath: it lasts 3 minutes.", { timeout: 20_000 });
}

test.describe("on a desk", () => {
  test("a bow under water has Disadvantage, and breath is held", async ({ page, request }) => drags(page, request, "desk"));

  test("the shore has deep water, and Alter Self is cast with the form it takes", async ({ page, request }) => {
    await begun(page, request, "shore");
    await expect(page.locator("[data-map-deep]")).toBeAttached();
    if (PICTURES) await page.screenshot({ path: `${PICTURES}/shore-desk.png` });
    await button(page, "Cast").click();
    await screen(page).getByRole("button", { name: /^Alter Self/ }).click();
    const form = page.getByRole("combobox", { name: /form/i });
    await form.selectOption("Aquatic Adaptation");
    if (PICTURES) await page.screenshot({ path: `${PICTURES}/alter-desk.png` });
    await button(page, "Cast Alter Self").click();
    await expect(screen(page)).toContainText("breathes under water", { timeout: 15_000 });
  });

  test("a Swim Speed is put on a sheet, and a map under water is drawn", async ({ page, request }) => {
    const { worldId } = await begun(page, request, "shore");
    await page.goto(`/#/world/${worldId}/rulebook`);
    const section = page.locator("[data-own-grounds]");
    await section.getByRole("button", { name: "Draw a map" }).click();
    const dialog = page.getByRole("dialog", { name: "Draw a map" });
    await dialog.getByLabel("Name").fill("The drowned hall");
    await dialog.getByRole("button", { name: "Deep water" }).click();
    await dialog.locator("[data-ground-deep]").check();
    if (PICTURES) await dialog.screenshot({ path: `${PICTURES}/draw-desk.png` });
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(section.locator('[data-own-ground="The drowned hall"]')).toBeVisible();
    const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
    expect(JSON.stringify(view)).toContain('"deep":true');
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a bow under water has Disadvantage, and breath is held", async ({ page, request }) => drags(page, request, "phone"));
});
