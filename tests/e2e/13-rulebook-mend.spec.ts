import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, replies, say } from "./helpers.ts";

// The rule book: a roll of one's own that failed is offered what can still
// mend it the moment it fails (docs/rulebook.md R72). A Fighter's Tactical
// Mind on a roll the narrator asked for, where the narrator waits for the
// choice, and a Bardic Inspiration die in a fight, where the next enemy waits
// for it. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const offer = (page: Page) => screen(page).locator("[data-fight-mend]");
const strip = (page: Page) => page.locator("[data-mend]");
const askCard = (page: Page) => page.getByRole("region", { name: "The narrator asks for a roll" });
const checks = (page: Page) => page.locator(".check-line");

const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const club = { name: "Club", reach: "melee", span: "reach 5 ft.", bonus: -1, damage: [{ count: 1, sides: 4, plus: 0, kind: "Bludgeoning" }], rider: "" };

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  return { ...at, sam: id("Sam Calloway"), sarah: id("Sarah") };
}

/** Sam is a level 2 Fighter with a Strength of 12. */
async function fighter(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(page, request);
  const scores = { str: 12, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, {
      data: { scores, proficiency: 2, vitals: { ...vitals, hpMax: 20, ac: 12, initiative: 0 }, character: { cls: "class:fighter", level: 2, species: null, background: null, choices: { method: "own", scores, subclass: false } } },
    }),
  );
  await page.reload();
  await finished(page);
  return at;
}

/**
 * Sam misses with a Club by 1, has an Armor Class of 10, a Constitution of 4 and holds Detect Magic. Sarah is a
 * level 1 Bard who has given Sam a Bardic Inspiration die. Sam acts first, then the enemies, then Sarah.
 */
async function inspired(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(page, request);
  const mine = { str: 10, dex: 10, con: 4, int: 10, wis: 16, cha: 10 };
  const hers = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 };
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, {
      data: { scores: mine, proficiency: 2, vitals: { ...vitals, hpMax: 30, ac: 10, initiative: 9 }, attacks: [club], casting: { ability: "wis", level: 1, slots: [2], spells: [{ name: "Detect Magic" }] } },
    }),
  );
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, {
      data: { scores: hers, proficiency: 2, vitals: { ...vitals, hpMax: 20, ac: 12, initiative: 0 }, character: { cls: "class:bard", level: 1, species: null, background: null, choices: { method: "own", scores: hers, subclass: false } } },
    }),
  );
  const story = `/api/worlds/${at.worldId}/stories/${at.storyId}`;
  await json(await request.post(`${story}/book/cast`, { data: { personId: at.sam, spell: "Detect Magic", slot: 1, targets: [] } }));
  await json(await request.post(`${story}/book/use`, { data: { personId: at.sarah, action: "bardic-inspiration", target: at.sam } }));
  await page.reload();
  await finished(page);
  return at;
}

test("the narrator waits while a roll it asked for can be mended, and carries on from the mended roll", async ({ page, request }) => {
  await fighter(page, request);
  await expect(strip(page)).toHaveCount(0);

  // 12 on the die and Strength 1 is 13: two short of 15.
  await say(page, "I haul myself over the wall. This needs a roll: Strength (Athletics), medium.");
  const before = await replies(page).count();
  await askCard(page).getByRole("button", { name: "Roll", exact: true }).click();
  await expect(checks(page).last().locator("[data-check-result]")).toHaveText("Failed.");
  await expect(strip(page)).toContainText("Sam Calloway's Strength (Athletics) check failed by 2.");
  await expect(strip(page).locator("[data-mend-stand]")).toHaveText("Let it stand");
  // The narrator has not written what came of it: the roll may still change.
  await page.waitForTimeout(1_500);
  await expect(replies(page)).toHaveCount(before);

  // A d10 comes up 3: 16 against 15. The same check is made again, and only then does the narrator carry on.
  await strip(page).getByRole("button", { name: "Tactical Mind: add 1d10" }).click();
  await expect(replies(page)).toHaveCount(before + 1);
  await finished(page);
  await expect(checks(page)).toHaveCount(1);
  await expect(checks(page).last().locator("[data-check-result]")).toHaveText("Succeeded.");
  await expect(checks(page).last().locator("[data-mended]")).toHaveText("Tactical Mind: Sam Calloway adds a 3 (1d10) to the Strength (Athletics) check, and it succeeds after all.");
  await expect(replies(page).last()).toContainText("Sam Calloway manages it.");
  await expect(strip(page)).toHaveCount(0);

  // Seven short of 20: the die is offered all the same, and the roll can be let stand.
  await say(page, "I try the higher wall. This needs a roll: Strength (Athletics), hard.");
  const then = await replies(page).count();
  await askCard(page).getByRole("button", { name: "Roll", exact: true }).click();
  await expect(strip(page)).toContainText("Sam Calloway's Strength (Athletics) check failed by 7.");
  await strip(page).locator("[data-mend-stand]").click();
  await expect(replies(page)).toHaveCount(then + 1);
  await finished(page);
  await expect(replies(page).last()).toContainText("Sam Calloway does not manage it.");
  await expect(checks(page).last().locator("[data-mended]")).toHaveCount(0);
  await expect(strip(page)).toHaveCount(0);

  // One Second Wind went on the check that then succeeded, and none on the one let stand.
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(page.getByRole("list", { name: "What is left" })).toContainText("1 of 2");
});

/** The whole of the fight, pressed with a mouse or a thumb. */
async function fight(page: Page, press: (at: ReturnType<Page["locator"]>) => Promise<void>): Promise<void> {
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit x2; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");
  const held = card(page, "Sam Calloway").locator("[data-bardic-die]");
  await expect(held).toHaveText(", holds a d6");

  // Sam's Club: 12 on the die less 1 is 11 against Armor Class 12. The die is offered, and let stand this time.
  await press(button(page, "Attack"));
  await press(card(page, "Bandit"));
  await expect(offer(page)).toBeVisible({ timeout: 15_000 });
  const die = offer(page).locator('[data-mend-how="bardic-inspiration"]');
  await expect(die).toHaveText("Add the Bardic Inspiration die (1d6)Sam Calloway's attack roll missed by 1.");
  await expect(offer(page).locator('[data-mend-how="none"]')).toHaveText("Let it standNothing is spent.");
  await press(offer(page).locator('[data-mend-how="none"]'));
  await expect(offer(page)).toHaveCount(0);
  await expect(held).toHaveCount(1);

  // The first Bandit hits for 4, and Sam's saving throw to keep Detect Magic is 12 less 3: one short of 10.
  // The second Bandit waits for as long as the choice takes.
  await press(button(page, "End turn"));
  await expect(offer(page)).toBeVisible({ timeout: 15_000 });
  await expect(die).toHaveText("Add the Bardic Inspiration die (1d6)Sam Calloway's Constitution saving throw failed by 1.");
  const blows = screen(page).locator("[data-attack]");
  await expect(blows).toHaveCount(2);
  await page.waitForTimeout(2_500);
  await expect(blows).toHaveCount(2);
  await expect(offer(page)).toBeVisible();
  await expect(card(page, "Sam Calloway")).toContainText("26 of 30");

  // The die comes up 3: the same saving throw holds, the spell is kept, and the die is gone.
  await press(die);
  await expect(offer(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(screen(page)).toContainText("Bardic Inspiration: Sam Calloway adds a 3 (1d6, given by Sarah) to the Constitution saving throw, and it succeeds after all.");
  await expect(held).toHaveCount(0);

  // Now the second Bandit takes its turn. Nothing mends that saving throw, and nothing is offered.
  await expect(blows).toHaveCount(3, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).toContainText("22 of 30");
  await expect(offer(page)).toHaveCount(0);
}

test("in a fight a held Bardic Inspiration die is offered for a missed attack and a failed saving throw, and the next enemy waits for the choice", async ({ page, request }) => {
  await inspired(page, request);
  // Under Features the story page says who holds the die Sarah gave.
  await page.getByRole("button", { name: "Features", exact: true }).click();
  const uses = page.getByRole("group", { name: "Class features" });
  await expect(uses.locator('[data-bardic-held="Sam Calloway"]')).toHaveText("Sam Calloway holds a Bardic Inspiration die. A d6 from Sarah, for one roll of theirs that fails within the hour. The app offers it then.");
  await uses.getByRole("button", { name: "Close" }).first().click();
  await fight(page, (at) => at.click());
});

test("on a phone the choice is pressed with a thumb, is big enough for one, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await inspired(page, request);
  await fight(page, async (at) => {
    if ((await at.getAttribute("data-mend-how")) !== null) {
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
