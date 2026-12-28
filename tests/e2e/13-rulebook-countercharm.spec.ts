import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory, replies, say } from "./helpers.ts";

// A Bard's Countercharm (docs/rulebook.md R97): the moment a saving throw against a fright or a charm fails, the app
// offers it for the Bard's Reaction, and the saving throw is made again with Advantage. On the story page, where the
// narrator waits for the choice, and on a phone in a fight.
//
// The test server's d20 always comes up 12 and every other die 3, so a saving throw made again fails again here: what
// the new roll does when it holds is in tests/unit/rulebook-countercharm.test.ts.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const turn = (page: Page) => page.locator("[data-fight-turn]");
const offer = (page: Page) => screen(page).locator("[data-fight-mend]");
const strip = (page: Page) => page.locator("[data-mend]");
const askCard = (page: Page) => page.getByRole("region", { name: "The narrator asks for a roll" });
const checks = (page: Page) => page.locator(".check-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const club = { name: "Club", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

/** A story played the Full way: Sam Calloway has a plain sheet, and Sarah beside them is a Bard of level 7. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  const made = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${made.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const at = { ...made, sam: id("Sam Calloway"), sarah: id("Sarah") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: { scores: { ...SCORES, cha: 10 }, proficiency: 2, vitals: { ...vitals, hpMax: 30, ac: 14, initiative: 9 }, attacks: [club] } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, {
      data: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 12, initiative: 0 }, character: { cls: "class:bard", level: 7, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false } } },
    }),
  );
  await page.reload();
  await finished(page);
  return at;
}

async function story(request: APIRequestContext, at: At): Promise<PlayState> {
  return json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
}
const rolls = async (request: APIRequestContext, at: At): Promise<DiceRoll[]> => (await story(request, at)).messages.flatMap((m) => (m.dice ? [m.dice] : []));

test("the narrator waits while Sarah can answer a failed saving throw against a fright, and carries on from the roll made again", async ({ page, request }) => {
  const at = await begin(page, request);
  await expect(strip(page)).toHaveCount(0);

  // A saving throw against nothing of the kind: 12 against 20 fails, nothing is offered, and the narrator carries on at once.
  await say(page, "The floor gives way under me. This needs a saving throw: Wisdom, hard.");
  const first = await replies(page).count();
  await askCard(page).getByRole("button", { name: "Roll", exact: true }).click();
  await expect(replies(page)).toHaveCount(first + 1);
  await finished(page);
  await expect(strip(page)).toHaveCount(0);

  // One against a fright: Sarah's Countercharm is offered, and the narrator has not written what came of it.
  await say(page, "The thing in the well looks back at me. This needs a saving throw: Wisdom, hard, against Frightened.");
  const before = await replies(page).count();
  await askCard(page).getByRole("button", { name: "Roll", exact: true }).click();
  await expect(checks(page).last().locator("[data-check-result]")).toHaveText("Failed.");
  await expect(strip(page)).toContainText("Sam Calloway's Wisdom saving throw failed by 8.");
  const counter = strip(page).locator('[data-mend-how="countercharm"]');
  await expect(counter).toHaveText("Countercharm: roll it again with Advantage, Sarah's Reaction");
  await expect(strip(page).locator("[data-mend-stand]")).toHaveText("Let it stand");
  await page.waitForTimeout(1_500);
  await expect(replies(page)).toHaveCount(before);

  // Made again with Advantage: two dice, the higher counts. Only then does the narrator carry on.
  await counter.click();
  await expect(replies(page)).toHaveCount(before + 1);
  await finished(page);
  await expect(checks(page)).toHaveCount(2);
  await expect(checks(page).last().locator("[data-mended]")).toHaveText("Countercharm (Sarah's Reaction): Sam Calloway makes the Wisdom saving throw again with Advantage, and fails it again.");
  await expect(strip(page)).toHaveCount(0);
  const again = (await rolls(request, at)).at(-1)!;
  expect(again.check).toMatchObject({ success: false, dice: [12, 12], mode: "advantage", against: ["frightened"] });
  expect(again.check!.because).toContain("Countercharm: the roll is made again, and the new roll has Advantage.");
  expect(again.mended).toMatchObject({ how: "countercharm", by: at.sarah, from: "Sarah", reaction: true, better: true, made: false });
});

test("on a phone in a fight it is pressed with a thumb, takes Sarah's Reaction, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(turn(page)).toHaveText("Your turn");

  // Something in the fight frightens: Sam's saving throw, 12 against 20.
  const scared = async (): Promise<void> => {
    await json(await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/check`, { data: { personId: at.sam, kind: "save", ability: "wis", dc: 20, against: ["frightened"] } }));
  };
  await scared();
  await page.reload();
  await expect(offer(page)).toBeVisible({ timeout: 15_000 });
  const counter = offer(page).locator('[data-mend-how="countercharm"]');
  await expect(counter).toHaveText("Countercharm: roll it again with Advantage, Sarah's ReactionSam Calloway's Wisdom saving throw failed by 8.");
  const box = (await counter.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await counter.tap();
  await expect(offer(page)).toHaveCount(0, { timeout: 15_000 });
  const again = (await rolls(request, at)).at(-1)!;
  expect(again.check).toMatchObject({ success: false, dice: [12, 12], mode: "advantage" });
  expect(again.mended).toMatchObject({ how: "countercharm", by: at.sarah, reaction: true, made: false });
  const told = (await story(request, at)).messages.at(-1)!.text;
  expect(told).toContain("Countercharm (Sarah's Reaction): Sam Calloway makes the Wisdom saving throw again with Advantage, and fails it again.");

  // Sarah's Reaction is spent until her own turn begins: the next such saving throw has nothing to answer it.
  await scared();
  expect((await story(request, at)).rulebook!.mend ?? []).toEqual([]);
  await page.reload();
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(offer(page)).toHaveCount(0);
  await context.close();
});
