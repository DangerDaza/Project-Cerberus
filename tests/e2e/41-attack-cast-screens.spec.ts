import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import type { StoryUsage } from "../../src/shared/usage.ts";
import { choose, chosen, composer, finished, json, openStory, setNarratorModel, storyWord } from "./helpers.ts";

// An attack and a spell are made on screens of their own, filled in from the
// story and from the line that has been begun.
//
// The stand-in names the first weapon or spell, and the people, written in the
// line. The test server's d20 always comes up 12 and every other die 3.

const vitals = { hpMax: 40, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const shortbow = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };
const SPELLS = ["Fire Bolt", "Light", "Bless", "Cure Wounds", "Guiding Bolt", "Shield", "Fireball", "Hold Person"];

const attack = (page: Page) => page.getByRole("form", { name: "Attack" });
const cast = (page: Page) => page.getByRole("form", { name: "Cast" });
const reading = (page: Page) => page.locator("[data-filled-reading]");
const press = (page: Page, word: string) => page.getByRole("button", { name: word, exact: true }).click();

async function fullStory(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  const made = await openStory(page, request);
  const state = await json<PlayState>(await request.get(`/api/worlds/${made.worldId}/stories/${made.storyId}`));
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${made.worldId}/people/${state.story.playerId}/sheet`, {
      data: {
        scores: { str: 16, dex: 14, con: 12, int: 10, wis: 16, cha: 10 },
        proficiency: 3,
        vitals,
        attacks: [longsword, shortbow],
        casting: { ability: "wis", level: 5, slots: [4, 3, 2], spells: SPELLS.map((name) => ({ name })) },
      },
    }),
  );
  const sarah = state.people.find((p) => p.name === "Sarah")!.id;
  await json(await request.put(`/api/worlds/${made.worldId}/people/${sarah}/sheet`, { data: { vitals } }));
  await page.reload();
  await finished(page);
  return made;
}

test.afterEach(async ({ request }) => {
  await setNarratorModel(request, "");
});

test("Attack opens a screen filled in from the line, one press rolls it, and it is gone", async ({ page, request }) => {
  const { worldId, storyId } = await fullStory(page, request);
  await composer(page).fill("I loose my Shortbow at Sarah, behind the wall as she is, unseen.");
  await press(page, "Attack");
  await expect(page.getByRole("dialog", { name: "Attack" })).toBeVisible();
  await expect(reading(page)).toHaveText("Filled in from the story. Press Roll the attack, or change anything.");
  await expect(attack(page).locator("[data-attack-now]")).toHaveText("Sam Calloway attacks Sarah with Shortbow");
  await expect(attack(page).locator("[data-attack-sum]")).toHaveText("The higher of two d20 +4 against Armor Class 15");
  const plan = attack(page).locator("[data-attack-plan]");
  await expect(plan).toContainText("The higher of two d20 +4 against Armor Class 15.");
  await expect(plan).toContainText("Advantage: nobody saw it coming.");
  await expect(plan).not.toContainText("as asked");
  await expect(page.locator("[data-attack]")).toHaveCount(0);
  await press(page, "Roll the attack");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-attack]")).toContainText("Sam Calloway hits Sarah with Shortbow.");
  await expect(composer(page)).toHaveValue(/^I loose my Shortbow/);
  const usage = (await json<{ usage: StoryUsage }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}/usage`))).usage;
  expect(usage.rolls.requests).toBe(1);
});

test("Cast opens a screen filled in from the line, with the list of spells folded away until it is wanted", async ({ page, request }) => {
  await fullStory(page, request);
  await composer(page).fill("I raise my hand and throw a Fireball at Sarah.");
  await press(page, "Cast");
  await expect(reading(page)).toHaveText("Filled in from the story. Press Cast it, or change anything.");
  await expect(cast(page).locator("[data-cast-now]")).toHaveText("Sam Calloway: Fireball, at Sarah");
  const list = cast(page).getByRole("group", { name: "Which spell" });
  await expect(list).toBeHidden();
  await cast(page).locator("[data-cast-spells] > summary").click();
  await expect(chosen(cast(page), "Which spell")).toHaveText("Fireball");
  await choose(cast(page), "Which spell", "Hold Person");
  await expect(cast(page).locator("[data-cast-now]")).toHaveText("Sam Calloway: Hold Person, at Sarah");
  await press(page, "Cast it");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-cast]")).toContainText("Hold Person");
});

test("with nothing to fill in, or nothing that can be read, it says so and is picked by hand", async ({ page, request }) => {
  await fullStory(page, request);
  await press(page, "Attack");
  await expect(reading(page)).toHaveText("The story calls for no attack just now: nobody is being attacked. Pick one below.");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await setNarratorModel(request, "stand-in-unreadable-notes");
  await press(page, "Cast");
  await expect(reading(page)).toHaveText("The AI wrote nothing that could be read. Pick the spell below.");
  await choose(cast(page), "Which spell", "Light");
  await press(page, "Cast it");
  await expect(page.locator("[data-cast]")).toContainText("Light");
});

test("what is chosen by hand while the story is read is not changed by a late answer", async ({ page, request }) => {
  await fullStory(page, request);
  await composer(page).fill("I loose my Shortbow at Sarah.");
  let answer = (): void => {};
  const held = new Promise<void>((go) => (answer = go));
  await page.route("**/book/attack/which", async (route) => {
    await held;
    await route.continue();
  });
  await press(page, "Attack");
  await expect(reading(page)).toContainText("Reading the story for the attack it calls for");
  // Nothing can be rolled by a press meant for something else.
  await expect(attack(page).getByRole("button", { name: "Roll the attack" })).toBeDisabled();
  await choose(attack(page), "With", "Longsword");
  await expect(reading(page)).toHaveText("Picked by you.");
  const came = page.waitForResponse("**/book/attack/which");
  answer();
  await came;
  await page.waitForTimeout(150);
  await expect(chosen(attack(page), "With")).toContainText("Longsword");
  await expect(attack(page).getByRole("button", { name: "Roll the attack" })).toBeEnabled();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

  for (const [word, line, go] of [
    ["Attack", "I loose my Shortbow at Sarah.", "Roll the attack"],
    ["Cast", "I throw a Fireball at Sarah.", "Cast it"],
  ] as const) {
    test(`${word}: scrolls to its end and stays there, the button always in reach, everything big enough for a finger`, async ({ page, request }) => {
      await fullStory(page, request);
      await composer(page).fill(line);
      await (await storyWord(page, word)).click();
      await expect(reading(page)).toContainText("Filled in from the story.");
      const dialog = page.getByRole("dialog");
      await expect(page.getByRole("button", { name: go })).toBeInViewport({ ratio: 1 });
      await dialog.locator("details.roll-fold > summary").first().tap();
      // The foot leaves the screen to what is above it.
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
      for (const one of await dialog.locator("button:visible, summary:visible, select:visible").all()) {
        const box = (await one.boundingBox())!;
        expect(box.height, await one.evaluate((el) => el.outerHTML.slice(0, 90))).toBeGreaterThanOrEqual(43);
        expect(box.x + box.width).toBeLessThanOrEqual(390.5);
      }
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});
