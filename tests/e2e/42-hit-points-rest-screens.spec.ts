import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import type { StoryUsage } from "../../src/shared/usage.ts";
import { choose, chosen, closeOver, composer, finished, json, openStory, storyWord } from "./helpers.ts";

// Hit Points and Rest are done on screens of their own, filled in by the app
// from what it already keeps. No AI is asked for either.
//
// The test server's d20 always comes up 12 and every other die 3.

const vitals = { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 5, die: 8 } };
const hp = (page: Page) => page.getByRole("form", { name: "Hit Points" });
const rest = (page: Page) => page.getByRole("form", { name: "Rest" });
const press = (page: Page, word: string) => page.getByRole("button", { name: word, exact: true }).click();

async function fullStory(page: Page, request: APIRequestContext) {
  const made = await openStory(page, request);
  const path = `/api/worlds/${made.worldId}/stories/${made.storyId}`;
  const state = await json<PlayState>(await request.get(path));
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  const sam = state.story.playerId;
  const sarah = state.people.find((p) => p.name === "Sarah")!.id;
  for (const id of [sam, sarah]) await json(await request.put(`/api/worlds/${made.worldId}/people/${id}/sheet`, { data: { vitals } }));
  const hurt = async (personId: number, amount: number) => json(await request.post(`${path}/book/hp`, { data: { action: "damage", personId, amount } }));
  const again = async () => {
    await page.reload();
    await finished(page);
  };
  await again();
  const asked = async () => (await json<{ usage: StoryUsage }>(await request.get(`${path}/usage`))).usage.rolls.requests;
  return { sam, sarah, hurt, again, asked };
}

test("Hit Points opens filled in from the line, one press does it, and it is gone", async ({ page, request }) => {
  const { asked } = await fullStory(page, request);
  await composer(page).fill("The beam comes down on Sarah for 7 bludgeoning damage.");
  await press(page, "Hit Points");
  await expect(page.getByRole("dialog", { name: "Hit Points" })).toBeVisible();
  await expect(hp(page).locator("[data-hp-why]")).toHaveText("Filled in from the line you have begun.");
  await expect(hp(page).locator("[data-hp-now]")).toHaveText("Sarah takes 7 Bludgeoning damage");
  await expect(chosen(hp(page), "Who")).toContainText("Sarah");
  await press(page, "Deal it");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".book-line").last()).toContainText("Sarah");
  await expect(composer(page)).toHaveValue(/^The beam comes down/);
  expect(await asked()).toBe(0);
});

test("Hit Points opens on whoever is dying, and anything can be changed by hand", async ({ page, request }) => {
  const { sarah, hurt, again } = await fullStory(page, request);
  await hurt(sarah, 30);
  await again();
  await press(page, "Hit Points");
  await expect(hp(page).locator("[data-hp-why]")).toHaveText("Sarah is dying: a Death Saving Throw is next.");
  await expect(hp(page).locator("[data-hp-now]")).toHaveText("Sarah: a Death Saving Throw");
  await choose(hp(page), "Who", "Sam Calloway");
  await choose(hp(page), "What happens", "Healing");
  await expect(hp(page).getByRole("button", { name: "Heal", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page, "Hit Points");
  await press(page, "Roll it");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".book-line").last()).toContainText("Death Saving Throw for Sarah");
});

test("Rest opens with everyone, the dice they need, and the rest the line speaks of", async ({ page, request }) => {
  const { sam, hurt, again, asked } = await fullStory(page, request);
  await hurt(sam, 10);
  await again();
  await composer(page).fill("We stop for an hour.");
  await press(page, "Rest");
  await expect(rest(page).locator("[data-rest-why]")).toHaveText("Your line speaks of a short stop.");
  await expect(chosen(rest(page), "Which rest")).toHaveText("Short Rest: an hour");
  await expect(rest(page).locator("[data-rest-now]")).toHaveText("Sam Calloway and Sarah rest for an hour");
  const dice = (name: string) => rest(page).getByRole("group", { name: `Hit Point Dice for ${name}` }).locator("[data-rest-dice]");
  await expect(dice("Sam Calloway")).toHaveText("3");
  // Nobody whole spends any, so nothing is asked of them.
  await expect(dice("Sarah")).toHaveCount(0);
  await closeOver(page);
  await composer(page).fill("We make camp.");
  await press(page, "Rest");
  await expect(chosen(rest(page), "Which rest")).toHaveText("Long Rest: eight hours");
  await rest(page).getByRole("checkbox", { name: "Sarah" }).uncheck();
  await expect(rest(page).locator("[data-rest-now]")).toHaveText("Sam Calloway rests for eight hours");
  await press(page, "Take a Long Rest");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".book-line").last()).toHaveAttribute("data-rest", "long");
  expect(await asked()).toBe(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

  for (const [word, go] of [
    ["Hit Points", "Deal it"],
    ["Rest", "Take a Short Rest"],
  ] as const) {
    test(`${word}: scrolls to its end and stays there, the button always in reach, everything big enough for a finger`, async ({ page, request }) => {
      const { sam, hurt, again } = await fullStory(page, request);
      await hurt(sam, 10);
      await again();
      await composer(page).fill(word === "Rest" ? "We stop for an hour." : "I take 4 fire damage.");
      await (await storyWord(page, word)).click();
      const dialog = page.getByRole("dialog");
      await expect(page.getByRole("button", { name: go })).toBeInViewport({ ratio: 1 });
      expect((await dialog.locator(".roll-now").boundingBox())!.height).toBeLessThan(230);
      let last = -1;
      for (;;) {
        const at = await dialog.evaluate((el) => {
          el.scrollTop += 120;
          return el.scrollTop;
        });
        await page.waitForTimeout(40);
        expect(await dialog.evaluate((el) => el.scrollTop)).toBeCloseTo(at, 0);
        await expect(page.getByRole("button", { name: go })).toBeInViewport({ ratio: 1 });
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
