import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import type { StoryUsage } from "../../src/shared/usage.ts";
import { chosen, closeOver, composer, finished, json, openStory, storyWord } from "./helpers.ts";

// Features, Belongings, Experience and a fight about to begin are done on
// screens of their own, filled in by the app from what it already keeps. No AI
// is asked for any of them.
//
// The test server's d20 always comes up 12 and every other die 3.

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
const vitals = { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false };
const club = { name: "Club", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 3, kind: "Bludgeoning" }], rider: "" };
const press = (page: Page, word: string) => page.locator(".next").getByRole("button", { name: word, exact: true }).click();
const features = (page: Page) => page.getByRole("group", { name: "Class features" });
const goods = (page: Page) => page.getByRole("form", { name: "Belongings" });
const fight = (page: Page) => page.getByRole("form", { name: "Fight" });
const experience = (page: Page) => page.getByRole("form", { name: "Experience" });

/** A Barbarian of level 3 beside Sarah, who has a class of her own and so starts on the player's side. */
async function fullStory(page: Page, request: APIRequestContext) {
  const made = await openStory(page, request);
  const path = `/api/worlds/${made.worldId}/stories/${made.storyId}`;
  const state = await json<PlayState>(await request.get(path));
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  const sam = state.story.playerId;
  const sarah = state.people.find((p) => p.name === "Sarah")!.id;
  const of = (cls: string) => ({ cls: `class:${cls}`, level: 3, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false } });
  await json(await request.put(`/api/worlds/${made.worldId}/people/${sam}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [club], character: of("barbarian") } }));
  await json(await request.put(`/api/worlds/${made.worldId}/people/${sarah}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals, attacks: [club], character: of("fighter") } }));
  await json(await request.post(`${path}/goods`, { data: { personId: sam, gains: "20 GP, 3 torches, a silver key" } }));
  await page.reload();
  await finished(page);
  const asked = async () => {
    const { usage } = await json<{ usage: StoryUsage }>(await request.get(`${path}/usage`));
    return usage.rolls.requests + usage.opponents.requests;
  };
  return { ...made, asked };
}

test("Features opens on the one the line names, one press uses it, and it is gone", async ({ page, request }) => {
  const { asked } = await fullStory(page, request);
  await composer(page).fill("I rage and go for the door.");
  await press(page, "Features");
  await expect(page.getByRole("dialog", { name: "Features" })).toBeVisible();
  await expect(chosen(features(page), "Whose")).toHaveText("Sam Calloway");
  await expect(features(page).locator("[data-use-now]")).toHaveText("Sam Calloway: Rage");
  await expect(features(page).locator('[data-action="rage"] [data-use-says]')).toBeVisible();
  await features(page).locator("[data-use-go]").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".book-line").last()).toContainText("Class feature.");
  // The line is still there to be sent.
  await expect(composer(page)).toHaveValue("I rage and go for the door.");
  expect(await asked()).toBe(0);
});

test("Belongings opens with what the line pays or gives up, and one press does it", async ({ page, request }) => {
  const { asked } = await fullStory(page, request);
  await composer(page).fill("I pay the ferryman 3 gold and step aboard.");
  await press(page, "Belongings");
  const box = goods(page).getByLabel(/What changes hands/);
  await expect(box).toHaveValue("3 gold pieces");
  await expect(goods(page).locator("[data-goods-why]")).toHaveText("Filled in from the line you have begun.");
  // Enter does what the line says, and not the other way round.
  await box.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await composer(page).fill("I hand Sarah the silver key.");
  await press(page, "Belongings");
  await expect(goods(page).locator("[data-goods-coins]")).toHaveText("Sam Calloway has 17 GP.");
  await expect(box).toHaveValue("1 silver key");
  // Several can go one after another from the list without the screen closing.
  const torches = goods(page).locator('[data-thing="torches"]');
  await torches.getByRole("button").click();
  await expect(torches).toContainText("2 torches");
  await torches.getByRole("button").click();
  await expect(torches).not.toContainText("2");
  await goods(page).getByRole("button", { name: "They give or use it" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await composer(page).fill("I wave.");
  await press(page, "Belongings");
  await expect(box).toHaveValue("");
  await expect(goods(page).locator('[data-thing="silver key"]')).toHaveCount(0);
  await expect(goods(page).getByRole("button", { name: "They get it" })).toBeDisabled();
  expect(await asked()).toBe(0);
});

test("a fight opens with everyone on a side, and whoever the line goes for against you", async ({ page, request }) => {
  const { asked } = await fullStory(page, request);
  await press(page, "Fight");
  await expect(fight(page).getByLabel("Side of Sarah")).toHaveValue("with");
  await closeOver(page);
  await composer(page).fill("I swing at Sarah.");
  await press(page, "Fight");
  await expect(fight(page).getByLabel("Side of Sarah")).toHaveValue("against");
  await expect(fight(page).locator("[data-fight-setup-now]")).toHaveText("Sam Calloway against Sarah");
  // Enter in the search for a stat block does not begin the fight.
  await fight(page).locator("[data-opponents] > summary").click();
  const search = fight(page).getByPlaceholder("A name from the rule book");
  await search.fill("Wolf");
  await search.press("Enter");
  await expect(fight(page).getByRole("button", { name: /^Wolf page/ })).toBeVisible();
  await expect(page.locator("[data-fight-now]")).toHaveCount(0);
  await fight(page).getByRole("button", { name: "Roll Initiative" }).click();
  await expect(page.locator("[data-fight-screen]")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await asked()).toBe(0);
});

test("Experience stays open and shows where the new count stands", async ({ page, request }) => {
  const { asked } = await fullStory(page, request);
  await press(page, "Experience");
  const stands = experience(page).locator("[data-experience-stands]");
  const before = await stands.textContent();
  await experience(page).locator('[data-experience-job="moderate"]').click();
  await expect(stands).not.toHaveText(before!);
  await expect(page.getByRole("dialog", { name: "Experience" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await asked()).toBe(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

  for (const [word, line, go] of [
    ["Features", "I rage.", "Use Rage"],
    ["Belongings", "I light a torch.", "They give or use it"],
    ["Fight", "I swing at Sarah.", "Roll Initiative"],
    ["Experience", "", ""],
  ] as const) {
    test(`${word}: scrolls to its end and stays there, everything big enough for a finger`, async ({ page, request }, info) => {
      await fullStory(page, request);
      await composer(page).fill(line);
      await (await storyWord(page, word)).click();
      const dialog = page.getByRole("dialog");
      const reach = async () => {
        if (go) await expect(page.getByRole("button", { name: go, exact: true })).toBeInViewport({ ratio: 1 });
      };
      await reach();
      await page.screenshot({ path: info.outputPath(`${word}.png`) });
      let last = -1;
      for (;;) {
        const at = await dialog.evaluate((el) => {
          el.scrollTop += 120;
          return el.scrollTop;
        });
        await page.waitForTimeout(40);
        expect(await dialog.evaluate((el) => el.scrollTop)).toBeCloseTo(at, 0);
        await reach();
        if (at === last) break;
        last = at;
      }
      for (const box of await dialog.locator("button:visible, summary:visible, select:visible, label.check:visible").all()) {
        const size = (await box.boundingBox())!;
        expect(size.height, await box.evaluate((el) => el.outerHTML.slice(0, 90))).toBeGreaterThanOrEqual(43);
        expect(size.x + size.width).toBeLessThanOrEqual(390.5);
      }
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});
