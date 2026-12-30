import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import type { StoryUsage } from "../../src/shared/usage.ts";
import { closeOver, composer, finished, json, openStory, setNarratorModel } from "./helpers.ts";

// A roll is made on a screen of its own. In a world played by the rule book it
// is filled in from the story and from the line that has been begun.
//
// The stand-in names the first skill written in the line, as hard as the line
// says, and calls for no roll where the line names none. The test server's d20
// always comes up 12.

const screen = (page: Page) => page.getByRole("dialog", { name: "Roll" });
const form = (page: Page) => page.getByRole("form", { name: "Roll a check" });
const now = (page: Page) => form(page).locator("[data-roll-now]");
const open = (page: Page) => page.getByRole("button", { name: "Roll", exact: true }).click();
const press = (page: Page) => form(page).getByRole("button", { name: "Roll", exact: true });

async function bookStory(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  const made = await openStory(page, request);
  const state = await json<PlayState>(await request.get(`/api/worlds/${made.worldId}/stories/${made.storyId}`));
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${made.worldId}/people/${state.story.playerId}/sheet`, {
      data: { scores: { str: 10, dex: 16, con: 12, int: 10, wis: 8, cha: 10 }, proficiency: 2, skills: ["stealth"], saves: ["dex"] },
    }),
  );
  await page.reload();
  await finished(page);
  return made;
}

test.afterEach(async ({ request }) => {
  await setNarratorModel(request, "");
});

test("Roll opens a screen that is filled in already, and one press rolls it", async ({ page, request }) => {
  const { worldId, storyId } = await bookStory(page, request);
  await composer(page).fill("I cross the yard with Stealth, hard as it is, and a friend helps.");
  await open(page);
  await expect(screen(page)).toBeVisible();
  await expect(form(page).locator("[data-roll-reading]")).toHaveText("Filled in from the story. Press Roll, or pick another below.");
  await expect(now(page)).toContainText("Sam Calloway: Dexterity (Stealth), hard (20), for what was just begun");
  await expect(now(page)).toContainText("The higher of two d20 +3 (Dexterity 16) +2 (proficient).");
  await expect(now(page)).toContainText("Advantage: a friend helps.");
  await expect(now(page)).not.toContainText("as asked");
  // Nothing has been rolled by it.
  await expect(page.locator(".check-line")).toHaveCount(0);
  await press(page).click();
  await expect(screen(page)).toHaveCount(0);
  await expect(page.locator(".check-line")).toContainText("Sam Calloway, Dexterity (Stealth) against hard (20), what was just begun: d20 rolled 12 (the higher of 12 and 12) plus 5, total 17. Failed.");
  // What was on the line is still there to be sent.
  await expect(composer(page)).toHaveValue(/^I cross the yard/);
  const usage = (await json<{ usage: StoryUsage }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}/usage`))).usage;
  expect(usage.rolls.requests).toBe(1);
});

test("another skill is one press, with its number beside it, and keeps how hard it is", async ({ page, request }) => {
  await bookStory(page, request);
  await composer(page).fill("I try Stealth, hard, and a friend helps.");
  await open(page);
  await expect(now(page)).toContainText("Dexterity (Stealth)");
  const choice = (id: string) => form(page).locator(`[data-roll-choice="${id}"]`);
  await expect(choice("check stealth")).toHaveText("Stealth+5");
  await expect(choice("check stealth")).toHaveAttribute("aria-pressed", "true");
  await expect(choice("check perception")).toHaveText("Perception−1");
  await expect(choice("save dex")).toHaveText("Dexterity save+5");
  await choice("check perception").click();
  await expect(now(page)).toContainText("Wisdom (Perception), hard (20)");
  // What helped the other attempt does not help this one.
  await expect(now(page)).not.toContainText("Advantage");
  await expect(now(page)).toContainText("d20 −1 (Wisdom 8).");
});

test("with no roll called for, or nothing that can be read, it says so and a roll is still picked by hand", async ({ page, request }) => {
  await bookStory(page, request);
  await open(page);
  await expect(form(page).locator("[data-roll-reading]")).toHaveText("The story calls for no roll just now: nothing uncertain is being tried. To roll anyway, pick one below.");
  await expect(press(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(screen(page)).toHaveCount(0);

  await setNarratorModel(request, "stand-in-unreadable-notes");
  await open(page);
  await expect(form(page).locator("[data-roll-reading]")).toHaveText("The AI wrote nothing that could be read. Pick a roll below.");
  await form(page).locator('[data-roll-choice="check athletics"]').click();
  await press(page).click();
  await expect(page.locator(".check-line")).toContainText("Sam Calloway, Strength (Athletics) against medium (13)");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

  test("the screen scrolls to its end and stays there, Roll is always in reach, and everything is big enough for a finger", async ({ page, request }) => {
    await bookStory(page, request);
    await composer(page).fill("I try Stealth.");
    await open(page);
    await expect(now(page)).toContainText("Dexterity (Stealth)");
    await page.locator("[data-roll-hand] > summary").tap();
    await page.locator("[data-roll-loose] > summary").tap();
    const dialog = screen(page);
    const button = press(page);
    await expect(button).toBeInViewport({ ratio: 1 });
    // Down in small steps, as a finger goes: it never comes back up by itself.
    let last = -1;
    for (;;) {
      const at = await dialog.evaluate((el) => {
        el.scrollTop += 120;
        return el.scrollTop;
      });
      await page.waitForTimeout(40);
      expect(await dialog.evaluate((el) => el.scrollTop)).toBeCloseTo(at, 0);
      if (at === last) break;
      last = at;
    }
    await expect(page.getByRole("button", { name: "Roll d20" })).toBeInViewport({ ratio: 1 });
    for (const one of await dialog.locator("button:visible, summary:visible, select:visible, input:visible").all()) {
      const box = (await one.boundingBox())!;
      expect(box.height, await one.evaluate((el) => el.outerHTML.slice(0, 90))).toBeGreaterThanOrEqual(43);
      expect(box.x + box.width).toBeLessThanOrEqual(390.5);
    }
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });

  test("once a screen is shut nothing pulls the story back down", async ({ page, request }) => {
    await bookStory(page, request);
    await page.getByRole("button", { name: "Fight", exact: true }).click();
    await closeOver(page);
    const story = page.locator(".story");
    await story.evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.waitForTimeout(200);
    let last = 0;
    for (;;) {
      await story.evaluate((el) => {
        el.scrollTop += 100;
      });
      await page.waitForTimeout(60);
      const at = await story.evaluate((el) => el.scrollTop);
      expect(at).toBeGreaterThanOrEqual(last);
      if (at === last) break;
      last = at;
    }
  });
});
