import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { subclassFile } from "../../src/shared/rulebook-subclass.ts";
import { coinTurner } from "../helpers/subclass.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: a Reaction that answers a hit is offered the moment an
// enemy's attack lands, and the enemy's turn waits for it (docs/rulebook.md
// R70). Shield on the fight's own screen, at a desk and on a phone, and a hit
// that is taken.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const offer = (page: Page) => screen(page).locator("[data-fight-answer]");

const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };

/** Sam has one Reaction spell, three level 1 spell slots and an Armor Class of 12, and acts before the bandit. */
async function ready(page: Page, request: APIRequestContext, spell = "Shield"): Promise<{ worldId: string; storyId: number }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: {
        scores: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
        proficiency: 3,
        vitals: { ...vitals, hpMax: 30, ac: 12, initiative: 9 },
        casting: { ability: "int", level: 5, slots: [3, 0, 0], spells: [{ name: spell }] },
      },
    }),
  );
  await page.reload();
  await finished(page);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. */
async function answers(page: Page, press: (at: ReturnType<Page["locator"]>) => Promise<void>): Promise<void> {
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("30 of 30");

  // The bandit's attack is a 12 on the die and 3 more: 15 against Armor Class 12, for 3 and 1 more.
  await press(button(page, "End turn"));
  await expect(offer(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Bandit's turn");
  await expect(screen(page).locator(".fight-turn")).toContainText(/Bandit hits Sam Calloway with [A-Z][A-Za-z ]+: 15 against Armor Class 12, for 4 damage\. A Reaction can answer it\./);
  await expect(card(page, "Sam Calloway")).toContainText("26 of 30");
  const shield = offer(page).locator('[data-answer="shield"]');
  await expect(shield).toHaveText("ShieldIt would miss: 15 against Armor Class 17.");
  await expect(offer(page).locator('[data-answer="none"]')).toHaveText("Take the hitNo Reaction is spent.");

  // The enemy's turn waits for as long as it takes.
  await page.waitForTimeout(2_500);
  await expect(turn(page)).toHaveText("Bandit's turn");
  await expect(offer(page)).toBeVisible();

  // Shield: the same 15 is a miss against 17, the harm is undone, and the bandit's turn ends.
  await press(shield);
  await expect(offer(page)).toHaveCount(0);
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toContainText("30 of 30");
  const blows = screen(page).locator("[data-attack]");
  await expect(blows).toHaveCount(1);
  await expect(blows.last()).toContainText(/Bandit misses Sam Calloway with [A-Z][A-Za-z ]+\. Shield answered it\./);
  await expect(screen(page).locator("[data-cast]").last()).toContainText("Sam Calloway casts Shield");
  // On a phone what has happened is a panel beside the map (R191).
  const panel = page.locator("[data-chat-open]");
  const aside = await panel.isVisible();
  if (aside) await press(panel);
  await press(blows.last().getByRole("button", { name: "Dice" }));
  await expect(blows.last()).toContainText("total 15 against Armor Class 17");
  if (aside) await press(button(page, "Back to the map"));

  // The next time round the Reaction is back. The hit is taken, and the fight goes on.
  await press(button(page, "End turn"));
  await expect(offer(page)).toBeVisible({ timeout: 15_000 });
  await press(offer(page).locator('[data-answer="none"]'));
  await expect(offer(page)).toHaveCount(0);
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toContainText("26 of 30");
  await expect(blows).toHaveCount(2);
  await expect(blows.last()).toContainText(/Bandit hits Sam Calloway with [A-Z][A-Za-z ]+\./);
  await expect(blows.last()).not.toContainText("answered it");
}

test("an enemy's hit waits for Shield, which turns the same attack roll into a miss, and a hit that is taken stands", async ({ page, request }) => {
  await ready(page, request);
  await answers(page, (at) => at.click());
});

test("on a phone the answer is pressed with a thumb, is big enough for one, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request);
  await answers(page, async (at) => {
    if ((await at.getAttribute("data-answer")) !== null) {
      const box = (await at.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    await at.tap();
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

/** Hellish Rebuke: nothing to press on their own turn, and one press the moment the bandit has hurt them (R148). */
async function rebukes(page: Page, press: (at: ReturnType<Page["locator"]>) => Promise<void>): Promise<void> {
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  await press(button(page, "Cast"));
  const row = screen(page).getByRole("button", { name: /^Hellish Rebuke/ });
  await expect(row).toBeDisabled();
  await expect(row).toContainText("Reaction");
  await press(button(page, "Cast"));

  await press(button(page, "End turn"));
  const rebuke = offer(page).locator('[data-answer="hellish-rebuke"]');
  await expect(rebuke).toContainText("Hellish Rebuke", { timeout: 15_000 });
  await expect(rebuke).toContainText("The hit stands, and Bandit takes 2d10 Fire damage, half with a Dexterity saving throw of 14.");
  await press(rebuke);
  await expect(offer(page)).toHaveCount(0);
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 15_000 });
  // The hit stood, and two d10 of 3 each came back.
  await expect(card(page, "Sam Calloway")).toContainText("26 of 30");
  await expect(card(page, "Bandit")).toContainText("Badly hurt");
  await expect(screen(page).locator("[data-cast]").last()).toContainText("Sam Calloway casts Hellish Rebuke");
}

test("Hellish Rebuke is not there to cast on their own turn, and is offered the moment a hit hurts them", async ({ page, request }) => {
  await ready(page, request, "Hellish Rebuke");
  await rebukes(page, (at) => at.click());
});

test("on a phone Hellish Rebuke is offered the same way, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request, "Hellish Rebuke");
  await rebukes(page, async (at) => {
    if ((await at.getAttribute("data-answer")) !== null) await page.screenshot({ path: "/tmp/rebuke-phone.png" });
    await at.tap();
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

/** Something that takes no Reaction answers the hit, which still lands: the fight asks again, with the Reaction there (R182). */
async function goesOn(page: Page, request: APIRequestContext, press: (at: ReturnType<Page["locator"]>) => Promise<void>, picture: string): Promise<void> {
  const at = await ready(page, request, "Hellish Rebuke");
  await json(await request.post(`/api/worlds/${at.worldId}/rulebook/subclasses`, { data: { files: [{ name: "a.json", text: subclassFile(coinTurner) }] } }));
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  const kept = await json<{ sheets: Record<string, object> }>(await request.get(`/api/worlds/${at.worldId}/rulebook`));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { ...kept.sheets[sam], character: { cls: "class:wizard", level: 5, species: null, background: null, choices: null, path: { id: "coin-turner", picks: {} } } } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  await press(button(page, "End turn"));
  const coin = offer(page).locator('[data-answer="own-turn"]');
  const rebuke = offer(page).locator('[data-answer="hellish-rebuke"]');
  await expect(coin).toBeVisible({ timeout: 15_000 });
  await expect(rebuke).toBeVisible();
  await press(coin);
  await expect(coin).toHaveCount(0);
  await expect(screen(page).locator(".fight-turn")).toContainText("Bandit still hits Sam Calloway");
  // The enemy's turn waits for this one as it did for the first.
  await page.waitForTimeout(2_500);
  await expect(turn(page)).toHaveText("Bandit's turn");
  await expect(rebuke).toBeVisible();
  await page.screenshot({ path: picture });
  await press(rebuke);
  await expect(card(page, "Sam Calloway")).toHaveAttribute("data-turn", "true", { timeout: 15_000 });
  await expect(card(page, "Bandit")).toContainText("Badly hurt");
}

test("something that takes no Reaction leaves Hellish Rebuke for the same hit", async ({ page, request }) => {
  await goesOn(page, request, (at) => at.click(), "/tmp/left-desk.png");
});

test("on a phone Hellish Rebuke is still there as well, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await goesOn(page, request, (at) => at.tap(), "/tmp/left-phone.png");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});
