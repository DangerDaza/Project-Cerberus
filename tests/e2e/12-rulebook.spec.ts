import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookInfo } from "../../src/shared/rulebook.ts";
import type { PlayState, PromptView } from "../../src/shared/types.ts";
import { atRest, backToStory, byHand, composer, expectOnlyDice, finished, json, openElse, openRoll, openSheet, openStory, openPerson, quickStart, replies, say, throwAway, told, worldRules } from "./helpers.ts";

// The rule book. A world is played without it unless it is turned on for that
// world. Turned on ("Light"), people have sheets, a check is rolled by the app,
// the book's conditions change rolls, and the narrator may call for a roll.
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
  await expectOnlyDice(page);
  expect(await lastPrompt(request, worldId, storyId)).not.toContain("[The rule book]");

  // The world's Rule book page says how it is played and where that is chosen: Settings, under Rules, turns it on.
  await page.goto(`/#/world/${worldId}/rulebook`);
  await expect(page.locator("[data-rules-moved]")).toContainText("This world is played without the rule book.");
  await worldRules(page, worldId);
  await expect(told(page, "How this world is played", "off")).toBeChecked();
  await expect(page.getByLabel("The narrator calls for rolls")).toHaveCount(0);
  await told(page, "How this world is played", "light").click();
  await expect(page.getByLabel("The narrator calls for rolls")).toBeChecked();
  await page.goto(`/#/world/${worldId}/rulebook`);
  const info = await json<RulebookInfo>(await request.get("/api/rulebook"));
  await expect(page.locator("[data-rule-credit]")).toHaveText(info.attribution);

  // The sheets are not on this page: it says how the world is played and where the sheets are.
  await expect(page.locator("[data-rules-moved]")).toContainText("This world is played by the rule book: Light.");
  await expect(page.locator("[data-rules-moved]")).toContainText("Everyone's class, level and sheet are on their own page");
  await page.locator("[data-rules-moved]").getByRole("link", { name: "Characters" }).click();

  // A sheet for the character you play, from the People page. Its loose numbers are behind a fold.
  const row = page.locator("[data-person-class]");
  await openPerson(page, worldId, "Sam Calloway", "Attributes");
  await expect(row).toContainText("No sheet");
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await expect(field(sheet, "Dexterity")).toBeHidden();
  await byHand(sheet);
  await field(sheet, "Dexterity").fill("16");
  await expect(sheet.locator(".field").filter({ hasText: "Dexterity" }).first()).toContainText("(+3)");
  await sheet.getByRole("group", { name: "Skills they are proficient in" }).getByLabel("Stealth").check();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toContainText("Dexterity 16 (+3)");
  await expect(row).toContainText("Proficient in Stealth.");

  // A number outside the book's range is refused in words.
  await openSheet(page, worldId, "Sam Calloway");
  await field(sheet, "Strength").fill("31");
  await sheet.locator("form").evaluate((f: HTMLFormElement) => f.noValidate = true);
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Strength should be a whole number from 1 to 30");
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await throwAway(page);
  // Their own page is still there behind the sheet.
  await page.getByRole("dialog", { name: "Sam Calloway", exact: true }).getByRole("button", { name: "Close" }).click();
  await atRest(page);

  // Back in the story there is a Check, and it rolls from the sheet.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await openRoll(page);
  const form = page.getByRole("form", { name: "Roll a check" });
  await field(form, "Skill").selectOption("stealth");
  await expect(field(form, "Ability")).toHaveValue("dex");
  await field(form, "What the roll is for").fill("crossing the yard");
  await expect(form.locator("[data-check-plan]")).toContainText("d20 +3 (Dexterity 16) +2 (proficient).");
  await form.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(checks(page)).toHaveText(["Sam Calloway, Dexterity (Stealth) against medium (13), crossing the yard: d20 rolled 12 plus 5, total 17. Succeeded."]);

  // The narrator is told how it came out and writes from it.
  await say(page, "I go.");
  await expect(replies(page).last()).toContainText("Sam Calloway manages it.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("[The rule book]");
  expect(sent).toContain("<dice>Check for Sam Calloway, Dexterity (Stealth), for: crossing the yard. Difficulty: medium (13). d20 rolled 12, plus 5, total 17. Succeeded.</dice>");

  // Turned off again, the Check is gone and so is the part that told the narrator about the book.
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "off" } }));
  await page.reload();
  await finished(page);
  await expectOnlyDice(page);
  await say(page, "I keep walking.");
  expect(await lastPrompt(request, worldId, storyId)).not.toContain("[The rule book]");
});

test("a sheet is filled from one of the book's stat blocks, Expertise and all, and rolls the book's numbers", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await turnOn(request, worldId);
  const row = page.locator("[data-person-class]");
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  const proficient = sheet.getByRole("group", { name: "Skills they are proficient in" });
  const expert = sheet.getByRole("group", { name: "Skills they have Expertise in" });
  const tools = sheet.locator("[data-sheet-tools]");

  // The tools are folded away until asked for, and say that none is ticked.
  await expect(tools.locator("[data-sheet-tools-ticked]")).toHaveText("None");
  await expect(tools.getByLabel("Forgery Kit")).toBeHidden();

  // Expertise is only ever in a skill they are proficient in, and leaves with it.
  await expect(expert).toContainText("Tick a skill above first.");
  await proficient.getByLabel("Arcana").check();
  await expert.getByLabel("Arcana").check();
  await proficient.getByLabel("Arcana").uncheck();
  await expect(expert.getByLabel("Arcana")).toHaveCount(0);

  // Looking a name up finds the book's stat blocks, and nothing else of the book.
  const lookup = field(sheet, "Take the numbers from the rule book");
  await lookup.fill("zzzz");
  await expect(sheet).toContainText("The rule book has no stat block by that name.");
  const hits = sheet.getByRole("group", { name: "Stat blocks in the rule book" });
  // Stat blocks with the letters in their name come alone, ahead of any that only mention them.
  await lookup.fill("gua");
  await expect(hits.getByRole("button")).toHaveText(["Guardian Naga page 296", "Guard page 296", "Guard Captain page 296", "Shield Guardian page 323"]);
  await lookup.fill("spy");
  await expect(hits.getByRole("button")).toHaveText(["Spy page 329"]);
  await hits.getByRole("button", { name: "Spy" }).click();

  // The Spy's numbers fill the boxes: Dexterity 15, Stealth +6 taken apart as +2 and twice the bonus of +2.
  await expect(sheet.locator("[data-sheet-taken]")).toContainText("Filled from Spy, page 329 of the rule book. Not saved yet.");
  await expect(lookup).toHaveValue("");
  await expect(field(sheet, "Dexterity")).toHaveValue("15");
  await expect(field(sheet, "Charisma")).toHaveValue("16");
  await expect(field(sheet, "Proficiency Bonus")).toHaveValue("2");
  for (const name of ["Deception", "Insight", "Investigation", "Perception", "Sleight of Hand", "Stealth"]) await expect(proficient.getByLabel(name)).toBeChecked();
  await expect(proficient.getByLabel("Arcana")).not.toBeChecked();
  for (const name of ["Investigation", "Perception", "Stealth"]) await expect(expert.getByLabel(name)).toBeChecked();
  for (const name of ["Deception", "Insight", "Sleight of Hand"]) await expect(expert.getByLabel(name)).not.toBeChecked();
  for (const name of ["Strength", "Dexterity", "Wisdom"]) await expect(sheet.getByRole("group", { name: "Saving throws they are proficient in" }).getByLabel(name)).not.toBeChecked();
  // The Spy carries Thieves' Tools, and the book says a stat block is proficient with any tool it lists. The list opens to show it.
  await expect(tools.locator("[data-sheet-tools-ticked]")).toHaveText("Thieves' Tools");
  await expect(tools.getByRole("group", { name: "Kits and tools" }).getByLabel("Thieves' Tools")).toBeChecked();
  await expect(tools.getByRole("group", { name: "Musical instruments" }).getByLabel("Lute", { exact: true })).not.toBeChecked();

  // Nothing was saved by looking. The boxes can still be changed, and Save keeps what they hold.
  await expect(row).toContainText("No sheet");
  await field(sheet, "Strength").fill("12");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toContainText("Strength 12 (+1), Dexterity 15 (+2)");
  await expect(row).toContainText("Proficient in Deception, Insight, Investigation, Perception, Sleight of Hand, Stealth.");
  await expect(row).toContainText("Expertise in Investigation, Perception, Stealth.");
  await expect(row).toContainText("Tools: Thieves' Tools.");

  // In the story the roll is the one the book prints for a Spy: Stealth +6.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await openRoll(page);
  const form = page.getByRole("form", { name: "Roll a check" });
  await field(form, "Skill").selectOption("stealth");
  await expect(form.locator("[data-check-plan]")).toContainText("d20 +2 (Dexterity 15) +4 (Expertise).");
  await field(form, "Skill").selectOption("sleight-of-hand");
  await expect(form.locator("[data-check-plan]")).toContainText("d20 +2 (Dexterity 15) +2 (proficient).");
  await field(form, "Skill").selectOption("stealth");
  await form.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(checks(page)).toHaveText(["Sam Calloway, Dexterity (Stealth) against medium (13): d20 rolled 12 plus 6, total 18. Succeeded."]);

  // With a tool they are proficient with, the bonus counts though no skill is named. A tool they lack adds nothing.
  await openRoll(page);
  await field(form, "Ability").selectOption("str");
  await field(form, "Tool").selectOption("thieves-tools");
  // Picking a tool picks the ability the book lists for it.
  await expect(field(form, "Ability")).toHaveValue("dex");
  await expect(form.locator("[data-check-plan]")).toContainText("d20 +2 (Dexterity 15) +2 (proficient with the tool).");
  await field(form, "Tool").selectOption("forgery-kit");
  await expect(form.locator("[data-check-plan]")).toContainText("d20 +2 (Dexterity 15).");
  // Proficient with the tool and in the skill used with it: the bonus once, and two dice.
  await field(form, "Tool").selectOption("thieves-tools");
  await field(form, "Skill").selectOption("sleight-of-hand");
  await expect(form.locator("[data-check-plan]")).toContainText("The higher of two d20 +2 (Dexterity 15) +2 (proficient).");
  await expect(form.locator("[data-check-plan]")).toContainText("Proficient with the tool and in the skill: Advantage.");
  await form.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(checks(page).last()).toContainText(
    "Sam Calloway, Dexterity (Sleight of Hand) with Thieves' Tools against medium (13): d20 rolled 12 (the higher of 12 and 12) plus 4, total 16. Succeeded.",
  );
});

test("a sheet is started from a class, a level, a background and a species, and says what the book leaves to choose", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await turnOn(request, worldId);
  const row = page.locator("[data-person-class]");
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const from = await quickStart(sheet);

  // Class and level are the first thing on a sheet. Nothing can be filled without a class, or with a level the book does not have.
  await expect(sheet.locator("[data-sheet-level-words]")).toHaveText("No level kept");
  const fillIt = from.getByRole("button", { name: "Fill the sheet" });
  await expect(fillIt).toBeVisible();
  await expect(fillIt).toBeDisabled();
  await expect(field(from, "Class").locator("option")).toHaveCount(13);
  await expect(field(from, "Background").locator("option")).toHaveText(["No background", "Acolyte", "Criminal", "Sage", "Soldier"]);
  await expect(field(from, "Species").locator("option")).toHaveCount(10);
  await field(from, "Class").selectOption({ label: "Rogue" });
  await field(from, "Level").fill("21");
  await expect(fillIt).toBeDisabled();
  await field(from, "Level").fill("6");
  await field(from, "Background").selectOption({ label: "Criminal" });
  await field(from, "Species").selectOption({ label: "Human" });
  await fillIt.click();
  // The sheet now says what they are, and lists what a Rogue of that level has.
  await expect(sheet.locator("[data-sheet-level-words]")).toHaveText("Level 6 Rogue");
  await expect(sheet.locator('[data-sheet-gives] [data-gives="Sneak Attack"]')).toContainText("Level 1.");
  // The loose numbers are behind the fold for changes by hand.
  await expect(field(sheet, "Strength")).toBeHidden();
  await byHand(sheet);

  // What the book gives for certain is in the boxes: the Rogue's suggested scores and saving throws,
  // the bonus of level 6, the Criminal's two skills, and the Thieves' Tools both of them give.
  const taken = sheet.locator("[data-sheet-taken]");
  await expect(taken).toContainText(/Filled from a level 6 Rogue, Criminal, Human, page \d+ of the rule book\. Not saved yet\./);
  await expect(field(sheet, "Strength")).toHaveValue("12");
  await expect(field(sheet, "Dexterity")).toHaveValue("15");
  await expect(field(sheet, "Intelligence")).toHaveValue("14");
  await expect(field(sheet, "Proficiency Bonus")).toHaveValue("3");
  const proficient = sheet.getByRole("group", { name: "Skills they are proficient in" });
  for (const name of ["Sleight of Hand", "Stealth"]) await expect(proficient.getByLabel(name)).toBeChecked();
  await expect(proficient.getByRole("checkbox", { checked: true })).toHaveCount(2);
  const saves = sheet.getByRole("group", { name: "Saving throws they are proficient in" });
  for (const name of ["Dexterity", "Intelligence"]) await expect(saves.getByLabel(name)).toBeChecked();
  await expect(saves.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await expect(sheet.locator("[data-sheet-tools-ticked]")).toHaveText("Thieves' Tools");

  // What the book leaves to choose is said, a line each, and nothing is ticked on a guess.
  await expect(taken).toContainText("A Criminal then raises Dexterity, Constitution and Intelligence: one of them by 2 and another by 1, or all three by 1, none above 20.");
  await expect(taken).toContainText("By level 6 a Rogue has had 1 Ability Score Improvement.");
  await expect(taken).toContainText("A Rogue of level 6 chooses 4 skills from Acrobatics, Athletics, Deception");
  await expect(taken).toContainText("A Human is also proficient in one more skill of their choice.");
  await expect(taken).toContainText("A Rogue of level 6 has Expertise in 4 of their skills.");
  await expect(sheet.getByRole("group", { name: "Skills they have Expertise in" }).getByRole("checkbox", { checked: true })).toHaveCount(0);

  // The choices are made in the boxes, and Save keeps them.
  await proficient.getByLabel("Deception").check();
  await sheet.getByRole("group", { name: "Skills they have Expertise in" }).getByLabel("Stealth").check();
  await expect(row).toContainText("No sheet");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toContainText("Strength 12 (+1), Dexterity 15 (+2)");
  await expect(row).toContainText("Proficiency Bonus +3.");
  await expect(row).toContainText("Proficient in Deception, Sleight of Hand, Stealth.");
  await expect(row).toContainText("Expertise in Stealth.");
  await expect(row).toContainText("Saving throws: Dexterity, Intelligence.");
  await expect(row).toContainText("Tools: Thieves' Tools.");
});

test("the narrator calls for a roll, the app makes it at once, and the story goes on from how it came out", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await turnOn(request, worldId);
  await page.reload();
  await finished(page);

  // Nobody presses anything: the roll stands in the story, and the narrator has gone on from it.
  const before = await replies(page).count();
  await say(page, "I slip out by the back door. This needs a roll: Dexterity (Stealth), hard.");
  await expect(checks(page)).toHaveText(["Sam Calloway, Dexterity (Stealth) against hard (20), what was just tried: d20 rolled 12, total 12. Failed."]);
  await expect(replies(page)).toHaveCount(before + 2);
  await finished(page);
  await expect(replies(page).last()).toContainText("Sam Calloway does not manage it.");
  await expect(page.locator("main")).not.toContainText("<check");
  await expect(askCard(page)).toHaveCount(0);

  // A narrator may write the request and not a word more.
  await say(page, "I try the lock. This needs only a roll: Dexterity (Sleight of Hand), medium.");
  await expect(checks(page)).toHaveCount(2);
  await expect(replies(page)).toHaveCount(before + 4);
  await finished(page);
  await expect(page.locator("[data-only-asked]")).toHaveText("The narrator stopped here and asked for a roll.");
  await expect(replies(page).last()).toContainText("Sam Calloway does not manage it.");

  // Undo takes the last reply back and its roll with it. The request waits: it can be rolled, and nothing else.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(replies(page)).toHaveCount(before + 3);
  await expect(askCard(page)).toContainText("Sam Calloway: Dexterity (Sleight of Hand), medium (13), for what was just tried.");
  await expect(askCard(page).getByRole("button")).toHaveText(["Roll"]);
  await askCard(page).getByRole("button", { name: "Roll", exact: true }).click();
  await expect(replies(page)).toHaveCount(before + 4);
  await finished(page);
  await expect(checks(page)).toHaveCount(2);

  // With the narrator not allowed to ask, the same line asks for nothing.
  await turnOn(request, worldId, { narratorAsks: false });
  await say(page, "I try the window. This needs a roll: Strength (Athletics), medium.");
  await expect(askCard(page)).toHaveCount(0);
  await expect(checks(page)).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Roll", exact: true })).toBeVisible();
});

test("one of the book's conditions changes a roll, and the narrator is never told its name", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await turnOn(request, worldId);
  await page.reload();
  await finished(page);

  await openElse(page, "Who is here");
  const castRow = page.locator(".cast-item", { hasText: "Sarah" });
  await castRow.hover();
  await castRow.getByRole("button", { name: "Give Sarah a tag or condition" }).click();
  const dialog = page.getByRole("dialog", { name: "Give Sarah a tag or condition" });
  await told(dialog, "Tag or condition", "book:Poisoned").check();
  await expect(dialog).toContainText("Disadvantage on ability checks.");
  await dialog.getByRole("button", { name: "Give it" }).click();
  await expect(dialog).toBeHidden();
  await expect(castRow.locator(".condition:not(.condition-add)")).toHaveText(["Poisoned"]);

  // Your own character is offered only the book's conditions of the body.
  const mine = page.locator(".cast-item", { hasText: "Sam Calloway" });
  await mine.hover();
  await mine.getByRole("button", { name: "Give Sam Calloway a tag or condition" }).click();
  const own = page.getByRole("dialog", { name: "Give Sam Calloway a tag or condition" });
  const offered = await own.getByRole("radiogroup", { name: "Tag or condition" }).getByRole("radio").evaluateAll((all) => all.map((r) => r.getAttribute("aria-label")));
  expect(offered).toContain("Poisoned");
  expect(offered).not.toContain("Charmed");
  expect(offered).not.toContain("Frightened");
  await own.getByRole("button", { name: "Cancel" }).click();

  await backToStory(page);
  await openRoll(page);
  const form = page.getByRole("form", { name: "Roll a check" });
  await form.getByRole("group", { name: "Who rolls" }).getByRole("button", { name: "Sarah" }).click();
  await field(form, "Ability").selectOption("dex");
  await expect(form.locator("[data-check-plan]")).toContainText("The lower of two d20");
  await expect(form.locator("[data-check-plan]")).toContainText("Poisoned: Disadvantage.");
  await form.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(checks(page)).toHaveText(["Sarah, Dexterity against medium (13): d20 rolled 12 (the lower of 12 and 12), total 12. Failed.Poisoned: Disadvantage."]);

  await say(page, "I watch her try.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("<dice>Check for Sarah, Dexterity. Difficulty: medium (13). d20 rolled 12 (the lower of 12 and 12), total 12. Failed.</dice>");
  expect(sent).not.toContain("Poisoned");
  await expect(replies(page).last()).toContainText("Sarah does not manage it.");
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
