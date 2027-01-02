import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: how light it is in a fight, on the map (docs/rulebook.md R244). It is dark but for what somebody
// sheds, whoever stands in the dark is seen only by those who see there, and the player can say how light it is.
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const SARAH = "Sarah";
const WALTER = "Walter Brask";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const light = (page: Page) => page.locator("[data-map-light]");
const SWORD = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const GLOW = { name: "Illumination", text: "The beetle sheds Bright Light in a 10-foot radius and Dim Light for an additional 10 feet.", trait: true };

type At = { worldId: string; storyId: number; id: (name: string) => number };

/** Sam, Sarah and Walter in a field at dusk. Walter sees in the dark, and Sarah gives light. */
async function ready(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "An evening out", playerId: id(SAM), scene: { place: "The field behind the houses", storyTime: "2026-03-03T19:40", weather: "Clear" }, castIds: [id(SARAH), id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  for (const name of [SAM, SARAH, WALTER]) {
    const vitals = { speed: 60, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 120, ac: 11, initiative: { [SAM]: 30, [SARAH]: 20, [WALTER]: 1 }[name], ...(name === WALTER ? { darkvision: { feet: 120 } } : {}) };
    const scores = { str: 14, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
    await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data: { scores, proficiency: 2, vitals, attacks: [SWORD], ...(name === SARAH ? { acts: [GLOW] } : {}) } }));
  }
  // The opening is written first.
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  return { worldId: world.id, storyId, id };
}

/** Sam and Sarah against Walter, in an open field. */
async function meets(page: Page, request: APIRequestContext): Promise<void> {
  const at = await ready(page, request);
  await json<PlayState>(
    await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/fight`, {
      data: { do: "start", ground: "open", fighters: [SAM, SARAH, WALTER].map((name) => ({ personId: at.id(name), side: name === WALTER ? "against" : "with", surprised: false })) },
    }),
  );
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
}

async function darkens(page: Page, request: APIRequestContext, name: string): Promise<void> {
  await meets(page, request);
  await expect(light(page)).toHaveText("Dim light");
  await expect(page.locator('[data-map-shade="dim"]')).toBeAttached();
  await button(page, "Change the light").click();
  const form = page.getByRole("form", { name: "The light" });
  await expect(form).toContainText("Dim light. Everybody sees, and somebody hidden is harder to find.");
  await expect(form.getByRole("button", { name: "It is like this now" })).toBeDisabled();
  await form.locator(`[data-told="dark"]`).click();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/lit-form-${name}.png` });
  await form.getByRole("button", { name: "Make it so" }).click();
  // Sam stands in the light that Sarah gives.
  await expect(light(page)).toHaveText("Darkness: you have light where you stand");
  await expect(page.locator('[data-map-shade="dark"]')).toBeAttached();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/lit-${name}.png` });
  // Who does see there is said where the light is changed.
  await button(page, "Change the light").click();
  await expect(form).toContainText(`Darkness. ${WALTER} sees in the dark.`);
  await form.getByRole("button", { name: "Close" }).click();
}

test("the light of a fight is said on its map, and the player can change it", async ({ page, request }) => {
  await darkens(page, request, "desk");
  // A blow at somebody in the dark: he is not seen, and sees.
  await page.locator(`[data-fighter-card="${WALTER}"]`).click();
  await button(page, "Walk up and attack").click();
  await expect(screen(page)).toContainText(`${SAM} cannot see ${WALTER} in the dark`);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/lit-blow.png` });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("the light of a fight is said on its map, and the player can change it", async ({ page, request }) => {
    await darkens(page, request, "phone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test("how light it is can be said as a fight begins", async ({ page, request }) => {
  await ready(page, request);
  await page.getByRole("button", { name: "Fight", exact: true }).click();
  const form = page.getByRole("form", { name: "Fight" });
  if (!(await form.getByLabel(`Side of ${WALTER}`).isEnabled())) await form.getByRole("checkbox", { name: WALTER, exact: true }).check();
  await form.getByLabel(`Side of ${WALTER}`).selectOption("against");
  const how = form.locator("[data-fight-light]");
  await expect(how).toContainText("How light it is: as the story has it");
  await how.locator("summary").click();
  await how.locator('[data-told="dark"]').click();
  await expect(how).toContainText("How light it is: darkness");
  await form.getByRole("button", { name: "Roll Initiative" }).click();
  await expect(light(page)).toHaveText("Darkness: you cannot see in it");
});
