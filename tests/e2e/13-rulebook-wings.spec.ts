import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import { composer, doorsOpen, finished, json, openSheet, openStory } from "./helpers.ts";

// The rule book: a Fly Speed of somebody's own (docs/rulebook.md R236). It is put on a sheet with the rest of what they
// have in a fight, takes them up and over on the fight's map, and a Giant Owl strikes and is out of reach again, until
// somebody is ready for it. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const SAM = "Sam Calloway";
const OWL = "Giant Owl";
const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const log = (page: Page) => screen(page).locator(".fight-log");
const SCORES = { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 };
const axe = { name: "Axe", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 90, ac: 12, initiative: 30 };

/** Sam alone against a Giant Owl in an open field, and it is Sam's turn. */
async function against(page: Page, request: APIRequestContext, more: object = {}): Promise<{ worldId: string; storyId: string }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const sam = world.people.find((p) => p.name === SAM)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals: { ...vitals, ...more }, attacks: [axe] } }));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I walk out into the field. This comes to blows: against ${OWL}; beside nobody; for a fight in an open field.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  return at as unknown as { worldId: string; storyId: string };
}

const fits = async (page: Page): Promise<void> => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("a Fly Speed is put on a sheet, with whether they can hover", async ({ page, request }) => {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === SAM)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { vitals } }));
  const flies = async () => (await json<RulebookWorldView>(await request.get(`/api/worlds/${at.worldId}/rulebook`))).sheets[sam]!.vitals!.fly;
  const sheet = await openSheet(page, at.worldId, SAM);
  await expect(sheet.locator("[data-sheet-fly]")).toHaveValue("");
  await expect(sheet.locator("[data-sheet-hover]")).toHaveCount(0);
  await sheet.locator("[data-sheet-fly]").fill("40");
  await sheet.locator("[data-sheet-hover]").check();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(flies).toEqual({ feet: 40, hover: true });
  const again = await openSheet(page, at.worldId, SAM);
  await expect(again.locator("[data-sheet-fly]")).toHaveValue("40");
  await expect(again.locator("[data-sheet-hover]")).toBeChecked();
  await again.locator("[data-sheet-fly]").fill("");
  await again.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(flies).toBeUndefined();
});

for (const phone of [false, true]) {
  test.describe(phone ? "on a phone" : "at a desk", () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("an owl is out of reach again once it has struck, and a blow is ready for it", async ({ page, request }) => {
      await against(page, request);
      await button(page, "End turn").click();
      await expect(log(page)).toContainText("Round 2", { timeout: 20_000 });
      await expect(card(page, OWL)).toContainText("10 feet up");
      await screen(page).locator('[data-grab="ready"]').click();
      const choices = screen(page).locator("[data-ready-choices]");
      await expect(choices.getByLabel("What they wait for")).toHaveValue("near");
      await choices.locator("[data-ready-go]").click();
      await expect(choices).toHaveCount(0);
      await fits(page);
      await button(page, "End turn").click();
      await expect(log(page)).toContainText("Round 3", { timeout: 20_000 });
      const state = await page.evaluate(async () => {
        const [, world, story] = /world\/([^/]+)\/story\/(\d+)/.exec(location.hash)!;
        return (await (await fetch(`/api/worlds/${world}/stories/${story}`)).json()) as PlayState;
      });
      const blows = state.messages.flatMap((m) => (m.dice?.attack ? [[m.dice.attack.who, m.dice.fires !== undefined]] : []));
      expect(blows.slice(-2)).toEqual([[SAM, true], [OWL, false]]);
    });

    test("somebody with wings goes up with a press", async ({ page, request }) => {
      await against(page, request, { fly: { feet: 50 } });
      const high = screen(page).getByLabel(`How high ${SAM} is to be`);
      await expect(high.locator("option").first()).toHaveText("50 feet up");
      await high.selectOption("30");
      await button(page, "Fly there").click();
      await expect(card(page, SAM)).toContainText("30 feet up", { timeout: 15_000 });
      await expect(high.locator("option").first()).toHaveText("50 feet up");
      await expect(high.locator("option").last()).toHaveText("10 feet up");
      await fits(page);
    });
  });
}
