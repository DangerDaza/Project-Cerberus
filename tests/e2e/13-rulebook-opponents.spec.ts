import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { finished, json, openSheet, openStory } from "./helpers.ts";

// The rule book, the Full way: opponents are brought into a fight straight
// from the book's stat blocks, and the Fight panel says how hard the fight is
// by the book's own sums.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

async function world(request: APIRequestContext, worldId: string): Promise<WorldDetail> {
  return json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
}

test("opponents come into a fight from the rule book, and the panel says how hard the fight is by the book", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const before = await world(request, worldId);
  const sam = before.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  // Three Hit Point Dice: a character of level 3.
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: {
        vitals: { hpMax: 28, ac: 16, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 3, die: 10 } },
        attacks: [{ name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" }],
      },
    }),
  );
  await page.reload();
  await finished(page);

  await page.getByRole("button", { name: "Fight", exact: true }).click();
  const form = page.getByRole("form", { name: "Fight" });
  // Sarah is in the scene with no Challenge Rating. She stays out of this fight.
  await form.locator('[data-fight-setup="Sarah"]').getByRole("checkbox").first().uncheck();
  await expect(form.locator("[data-how-hard]")).toHaveCount(0);

  // Look a stat block up by name, and say how many.
  const opponents = form.locator("[data-opponents]");
  await opponents.locator("summary").click();
  await field(opponents, "Look up a stat block").fill("Bandit");
  await opponents.getByRole("button", { name: /^Bandit page/ }).click();
  const bandit = opponents.locator('[data-opponent="Bandit"]');
  await expect(bandit).toContainText("Challenge 1/8, 25 XP each");
  await opponents.getByLabel("How many of Bandit").fill("2");
  // How the fight would read with them in it, before anybody is made.
  await expect(opponents.locator("[data-encounter]")).toHaveAttribute("data-encounter", "low");
  await expect(opponents.locator(".encounter-words")).toHaveText(
    "By the rule book this is a fight of low difficulty for 1 character of level 3: the opponents come to 50 XP, against a budget of 150 XP for low, 225 XP for moderate and 400 XP for high. The book expects one or two scary moments and no casualties.",
  );
  expect((await world(request, worldId)).people).toHaveLength(before.people.length);
  await opponents.locator("[data-opponents-bring]").click();

  // Each is a person of the world now, in the scene, and set against you in the fight about to begin.
  await expect(form.getByLabel("Side of Bandit", { exact: true })).toHaveValue("against");
  await expect(form.getByLabel("Side of Bandit 2", { exact: true })).toHaveValue("against");
  await expect(opponents.locator("[data-opponent]")).toHaveCount(0);
  const after = await world(request, worldId);
  expect(after.people.map((p) => p.name)).toEqual(expect.arrayContaining(["Bandit", "Bandit 2"]));
  expect(after.people.find((p) => p.name === "Bandit")).toMatchObject({ role: "cast", summary: "A bandit: medium or small humanoid." });
  // What they are worth is not said until it is asked for.
  const hard = form.locator("[data-how-hard]");
  await expect(hard.locator("[data-encounter]")).toBeHidden();
  await hard.locator("summary").click();
  await expect(hard.locator("[data-encounter]")).toBeVisible();
  await expect(hard.locator("[data-encounter]")).toHaveAttribute("data-encounter", "low");

  await form.getByRole("button", { name: "Roll Initiative" }).click();
  // The fight has a screen of its own; the panel under the line works from the story as well.
  await page.getByRole("link", { name: "The story", exact: true }).click();
  await page.getByRole("button", { name: "Fight", exact: true }).click();
  await expect(page.locator(".book-line").last()).toContainText("A fight begins.");
  await expect(form.locator('[data-fighter="Bandit"]')).toHaveAttribute("data-side", "against");
  await expect(form.locator('[data-fighter="Bandit 2"]')).toHaveAttribute("data-side", "against");
  await expect(form.locator("[data-fighter]")).toHaveCount(3);
  await expect(hard.locator("[data-encounter]")).toHaveAttribute("data-encounter", "low");

  // With a fight on, whoever is brought in joins it against you, with a roll of their own.
  const more = form.locator("[data-opponents]");
  await more.locator("summary").click();
  await field(more, "Look up a stat block").fill("Ogre");
  await more.getByRole("button", { name: /^Ogre page/ }).click();
  await expect(more.locator('[data-opponent="Ogre"]')).toContainText("Challenge 2, 450 XP each");
  // 500 XP is more than the 400 a character of level 3 has for a fight of high difficulty.
  await expect(more.locator("[data-encounter]")).toHaveAttribute("data-encounter", "beyond");
  await expect(more.locator(".encounter-words")).toContainText("harder than a fight of high difficulty for 1 character of level 3: the opponents come to 500 XP");
  await more.locator("[data-opponents-bring]").click();
  await expect(form.locator('[data-fighter="Ogre"]')).toHaveAttribute("data-side", "against");
  await expect(page.locator(".book-line").last()).toContainText("Ogre joins the fight");
  await expect(hard.locator("[data-encounter]")).toHaveAttribute("data-encounter", "beyond");

  // The sheet each one got is the stat block's own, and says what it is worth as an opponent.
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  const ogre = (await world(request, worldId)).people.find((p) => p.name === "Ogre")!;
  expect(view.sheets[ogre.id]).toMatchObject({ challenge: { rating: "2", xp: 450 }, vitals: { hpMax: 68, ac: 11 } });
  const sheet = await openSheet(page, worldId, "Ogre");
  await expect(field(sheet, "Challenge Rating")).toHaveValue("2");
  await expect(field(sheet, "XP they are worth")).toHaveValue("450");
  // A rating picked by hand brings the XP the book's table gives it; none takes the box away.
  await field(sheet, "Challenge Rating").selectOption("5");
  await expect(field(sheet, "XP they are worth")).toHaveValue("1800");
  await field(sheet, "Challenge Rating").selectOption("");
  await expect(field(sheet, "XP they are worth")).toHaveCount(0);
});

test("on a phone, the opponents and the reading fit the Fight panel", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { worldId } = await openStory(page, request);
  const sam = (await world(request, worldId)).people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: { vitals: { hpMax: 28, ac: 16, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 3, die: 10 } } },
    }),
  );
  await page.reload();
  await finished(page);
  await page.getByRole("button", { name: "Fight", exact: true }).click();
  const form = page.getByRole("form", { name: "Fight" });
  const opponents = form.locator("[data-opponents]");
  await opponents.locator("summary").click();
  await field(opponents, "Look up a stat block").fill("Adult Red Dragon");
  await opponents.getByRole("button", { name: /^Adult Red Dragon page/ }).click();
  await expect(opponents.locator("[data-encounter]")).toHaveAttribute("data-encounter", "beyond");
  await expect(opponents.locator("[data-encounter-warning]")).toContainText("Adult Red Dragon has a Challenge Rating above level 3");
  // Nothing runs off the side of the screen.
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
  for (const part of [opponents.locator('[data-opponent="Adult Red Dragon"]'), opponents.locator("[data-encounter]"), opponents.locator("[data-opponents-bring]")]) {
    const box = (await part.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
});
