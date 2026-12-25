import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookInfo } from "../../src/shared/rulebook.ts";
import type { PlayState, PromptView } from "../../src/shared/types.ts";
import { backToStory, composer, finished, json, openElse, openStory, replies, say } from "./helpers.ts";

// The rule book. A world is played without it unless it is turned on for that
// world. Turned on ("Light"), people have sheets, a check is rolled by the app,
// the book's conditions change rolls, and the narrator may ask for a roll.
//
// The test server's d20 always comes up 12. The stand-in narrator asks for a
// roll when the player's line says "This needs a roll: Dexterity (Stealth), hard."
// and writes "NAME manages it." or "NAME does not manage it." from a roll's result.

/** One box of a form, by the words above it and nothing else, so a hint under another box is never taken for it. */
function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

const checks = (page: Page) => page.locator(".check-line");
const askCard = (page: Page) => page.getByRole("region", { name: "The narrator asks for a roll" });

async function turnOn(request: APIRequestContext, worldId: string, more: Record<string, unknown> = {}): Promise<void> {
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "light", ...more } }));
}

async function lastPrompt(request: APIRequestContext, worldId: string, storyId: number): Promise<string> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const view = await json<PromptView>(await request.get(`/api/worlds/${worldId}/stories/${storyId}/messages/${last.id}/versions/${last.variant!.id}/prompt`));
  return [...view.system.map((p) => `[${p.label}]\n${p.text}`), ...view.messages.flatMap((m) => m.parts.map((p) => p.text))].join("\n");
}

test("a world is played without the rule book until you turn it on, then a sheet and a check work", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  // Off: nothing of the book is on the play screen, and nothing of it is sent.
  await expect(page.getByRole("button", { name: "Check", exact: true })).toHaveCount(0);
  expect(await lastPrompt(request, worldId, storyId)).not.toContain("[The rule book]");

  // The world's Rule book page turns it on.
  await page.goto(`/#/world/${worldId}/rulebook`);
  await expect(field(page, "How this world is played")).toHaveValue("off");
  await expect(page.getByLabel("The narrator may ask for a roll")).toHaveCount(0);
  await field(page, "How this world is played").selectOption("light");
  await expect(page.getByLabel("The narrator may ask for a roll")).toBeChecked();
  const info = await json<RulebookInfo>(await request.get("/api/rulebook"));
  await expect(page.locator("[data-rule-credit]")).toHaveText(info.attribution);

  // A sheet for the character you play.
  const row = page.locator('[data-sheet-of="Sam Calloway"]');
  await expect(row).toContainText("No sheet");
  await row.click();
  const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
  await field(sheet, "Dexterity").fill("16");
  await expect(sheet.locator(".field").filter({ hasText: "Dexterity" }).first()).toContainText("(+3)");
  await sheet.getByLabel("Stealth").check();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toContainText("Dexterity 16 (+3)");
  await expect(row).toContainText("Proficient in Stealth.");

  // A number outside the book's range is refused in words.
  await row.click();
  await field(sheet, "Strength").fill("31");
  await sheet.locator("form").evaluate((f: HTMLFormElement) => f.noValidate = true);
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Strength should be a whole number from 1 to 30");
  await sheet.getByRole("button", { name: "Cancel" }).click();

  // Back in the story there is a Check, and it rolls from the sheet.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const form = page.getByRole("form", { name: "Roll a check" });
  await field(form, "Skill").selectOption("stealth");
  await expect(field(form, "Ability")).toHaveValue("dex");
  await field(form, "What the roll is for").fill("crossing the yard");
  await expect(form.locator("[data-check-plan]")).toContainText("d20 +3 (Dexterity 16) +2 (proficient).");
  await form.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(checks(page)).toHaveText(["Sam Calloway, Dexterity (Stealth) against medium (15), crossing the yard: d20 rolled 12 plus 5, total 17. Succeeded."]);

  // The narrator is told how it came out and writes from it.
  await say(page, "I go.");
  await expect(replies(page).last()).toContainText("Sam Calloway manages it.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("[The rule book]");
  expect(sent).toContain("<dice>Check for Sam Calloway, Dexterity (Stealth), for: crossing the yard. Difficulty: medium (15). d20 rolled 12, plus 5, total 17. Succeeded.</dice>");

  // Turned off again, the Check is gone and so is the part that told the narrator about the book.
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "off" } }));
  await page.reload();
  await finished(page);
  await expect(page.getByRole("button", { name: "Check", exact: true })).toHaveCount(0);
  await say(page, "I keep walking.");
  expect(await lastPrompt(request, worldId, storyId)).not.toContain("[The rule book]");
});

test("the narrator asks for a roll, and the story goes on from how it came out", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await turnOn(request, worldId);
  await page.reload();
  await finished(page);

  await say(page, "I slip out by the back door. This needs a roll: Dexterity (Stealth), hard.");
  // The request is not part of the story. It is a card under it.
  await expect(replies(page).last()).not.toContainText("<check");
  await expect(replies(page).last()).not.toContainText("what was just tried");
  await expect(askCard(page)).toContainText("Sam Calloway: Dexterity (Stealth), hard (20), for what was just tried.");
  await expect(askCard(page)).toContainText("They have no sheet");

  const before = await replies(page).count();
  await askCard(page).getByRole("button", { name: "Roll", exact: true }).click();
  await expect(checks(page)).toHaveText(["Sam Calloway, Dexterity (Stealth) against hard (20), what was just tried: d20 rolled 12, total 12. Failed."]);
  await expect(replies(page)).toHaveCount(before + 1);
  await finished(page);
  await expect(replies(page).last()).toContainText("Sam Calloway does not manage it.");
  await expect(askCard(page)).toHaveCount(0);

  // Not now: no roll, and the card goes.
  await say(page, "I listen at the door. This needs a roll: Wisdom (Perception), easy.");
  await expect(askCard(page)).toContainText("Wisdom (Perception), easy (10)");
  await askCard(page).getByRole("button", { name: "Not now" }).click();
  await expect(askCard(page)).toHaveCount(0);
  await expect(checks(page)).toHaveCount(1);

  // With the narrator not allowed to ask, the same line asks for nothing.
  await turnOn(request, worldId, { narratorAsks: false });
  await say(page, "I try the window. This needs a roll: Strength (Athletics), medium.");
  await expect(askCard(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check", exact: true })).toBeVisible();
});

test("one of the book's conditions changes a roll, and the narrator is never told its name", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await turnOn(request, worldId);
  await page.reload();
  await finished(page);

  await openElse(page, "Who is here");
  const castRow = page.locator(".cast-item", { hasText: "Nine Coins" });
  await castRow.hover();
  await castRow.getByRole("button", { name: "Give Nine Coins a condition" }).click();
  const dialog = page.getByRole("dialog", { name: "Give Nine Coins a condition" });
  await dialog.getByLabel("Condition").selectOption("book:Poisoned");
  await expect(dialog).toContainText("Disadvantage on ability checks.");
  await dialog.getByRole("button", { name: "Give it" }).click();
  await expect(dialog).toBeHidden();
  await expect(castRow.locator(".condition:not(.condition-add)")).toHaveText(["Poisoned"]);

  // Your own character is offered only the book's conditions of the body.
  const mine = page.locator(".cast-item", { hasText: "Sam Calloway" });
  await mine.hover();
  await mine.getByRole("button", { name: "Give Sam Calloway a condition" }).click();
  const own = page.getByRole("dialog", { name: "Give Sam Calloway a condition" });
  const offered = await own.getByLabel("Condition").locator("option").allTextContents();
  expect(offered).toContain("Poisoned");
  expect(offered).not.toContain("Charmed");
  expect(offered).not.toContain("Frightened");
  await own.getByRole("button", { name: "Cancel" }).click();

  await backToStory(page);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const form = page.getByRole("form", { name: "Roll a check" });
  await field(form, "Who rolls").selectOption({ label: "Nine Coins" });
  await expect(form.locator("[data-check-plan]")).toContainText("The lower of two d20");
  await expect(form.locator("[data-check-plan]")).toContainText("Poisoned: Disadvantage.");
  await form.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(checks(page)).toHaveText(["Nine Coins, Dexterity against medium (15): d20 rolled 12 (the lower of 12 and 12), total 12. Failed.Poisoned: Disadvantage."]);

  await say(page, "I watch her try.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("<dice>Check for Nine Coins, Dexterity. Difficulty: medium (15). d20 rolled 12 (the lower of 12 and 12), total 12. Failed.</dice>");
  expect(sent).not.toContain("Poisoned");
  await expect(replies(page).last()).toContainText("Nine Coins does not manage it.");
});

test("the rule book can be read and searched, with its credit line, on a wide screen and a narrow one", async ({ page, request }) => {
  const info = await json<RulebookInfo>(await request.get("/api/rulebook"));
  expect(info.attribution).toContain("System Reference Document 5.2.1");
  expect(info.attribution).toContain("Wizards of the Coast LLC");
  expect(info.attribution).toContain("https://creativecommons.org/licenses/by/4.0/legalcode");

  await page.goto("/#/");
  await page.getByRole("navigation", { name: "Cerberus" }).getByRole("link", { name: "Rule book" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The rule book" })).toBeVisible();
  await expect(page.locator("[data-rule-credit]")).toHaveText(info.attribution);

  await field(page, "Look something up").fill("fireball");
  const hit = page.locator("[data-rule-hits] a").first();
  await expect(hit).toContainText("Fireball");
  await expect(hit).toContainText("Spell");
  await hit.click();
  await expect(page.getByRole("heading", { level: 1, name: "Fireball" })).toBeVisible();
  await expect(page.locator(".rule-text")).toContainText("8d6 Fire damage");
  await expect(page.locator("[data-rule-credit]")).toHaveText(info.attribution);

  // What was looked up is still there on the way back, and a chapter can be read from its headings down.
  await page.locator(".rule-path").getByRole("link", { name: "The rule book" }).click();
  await expect(field(page, "Look something up")).toHaveValue("fireball");
  await page.getByRole("link", { name: "Playing the Game", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Playing the Game" })).toBeVisible();
  await page.getByRole("navigation", { name: "Under Playing the Game" }).getByRole("link", { name: "D20 Tests", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "D20 Tests" })).toBeVisible();
  await expect(page.locator(".rule-table caption", { hasText: "Typical Difficulty Classes" })).toBeVisible();

  // A creature shows its own stat block.
  await page.goto("/#/rulebook/entry/creature:aboleth");
  await expect(page.getByRole("heading", { level: 1, name: "Aboleth" })).toBeVisible();
  await expect(page.locator(".rule-stat")).toHaveCount(1);

  // On a phone the book's tables scroll inside themselves, and the page never scrolls sideways.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/#/rulebook/section/classes/wizard");
  await expect(page.getByRole("heading", { level: 1, name: "Wizard" })).toBeVisible();
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sideways).toBeLessThanOrEqual(0);
  await expect(page.locator("[data-rule-credit]")).toHaveText(info.attribution);
});
