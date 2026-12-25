import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { PlayState, PromptView, WorldDetail } from "../../src/shared/types.ts";
import { finished, json, openStory, say } from "./helpers.ts";

// The rule book, the Full way: a world's switch has a third position, a sheet
// says what a fight needs, and the app keeps Hit Points through a story.
//
// The test server's d20 always comes up 12.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

const bookLines = (page: Page) => page.locator(".book-line");
const hpButton = (page: Page) => page.getByRole("button", { name: "Hit Points", exact: true });
const standing = (page: Page, name: string) => page.locator(`[data-standing-of="${name}"]`);

async function people(request: APIRequestContext, worldId: string): Promise<(name: string) => number> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  return (name) => world.people.find((p) => p.name === name)!.id;
}

async function lastPrompt(request: APIRequestContext, worldId: string, storyId: number): Promise<string> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const view = await json<PromptView>(await request.get(`/api/worlds/${worldId}/stories/${storyId}/messages/${last.id}/versions/${last.variant!.id}/prompt`));
  return [...view.system.map((p) => `[${p.label}]\n${p.text}`), ...view.messages.flatMap((m) => m.parts.map((p) => p.text))].join("\n");
}

test("Full is a third position on a world's switch, and a sheet then says what a fight needs", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await expect(hpButton(page)).toHaveCount(0);

  await page.goto(`/#/world/${worldId}/rulebook`);
  await field(page, "How this world is played").selectOption("light");
  // Light keeps no Hit Points: nothing of a fight is on the page or on a sheet.
  await expect(page.locator("[data-full-words]")).toHaveCount(0);
  await expect(page.locator("[data-own-may-die]")).toHaveCount(0);
  const row = page.locator('[data-sheet-of="Sam Calloway"]');
  await row.click();
  const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
  await expect(sheet.locator("[data-sheet-fight]")).toHaveCount(0);
  await sheet.getByRole("button", { name: "Cancel" }).click();

  await field(page, "How this world is played").selectOption("full");
  await expect(page.locator("[data-full-words]")).toContainText("Hit Points");
  // Your own character is not killed by the dice unless you say so.
  await expect(page.locator("[data-own-may-die]")).not.toBeChecked();
  await expect(page.getByLabel("The narrator may ask for a roll")).toBeChecked();
  // Someone with no sheet is the book's ordinary person.
  await expect(page.locator('[data-vitals-of="Sam Calloway"]')).toHaveText("Hit Points 4, Armor Class 10, speed 30 feet, Initiative +0.");

  // The numbers of a fight, with Armor Class worked out from the book's armour table.
  await row.click();
  await expect(sheet.locator("[data-sheet-fight]")).toBeVisible();
  await field(sheet, "Dexterity").fill("16");
  await field(sheet, "Hit Points").fill("24");
  await sheet.locator("[data-sheet-from-armor] > summary").click();
  await field(sheet, "Armour").selectOption({ label: "Chain Shirt (13 + Dex modifier (max 2))" });
  await sheet.getByLabel("A Shield (+2)").check();
  // 13, no more than +2 of the +3 Dexterity gives, and the Shield's 2.
  await sheet.locator("[data-use-armor]").click();
  await expect(field(sheet, "Armor Class")).toHaveValue("17");
  await field(sheet, "Initiative bonus").fill("3");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-vitals-of="Sam Calloway"]')).toHaveText("Hit Points 24, Armor Class 17, speed 30 feet, Initiative +3.");

  // A stat block fills them too, with what it shrugs off.
  await page.locator('[data-sheet-of="Nine Coins"]').click();
  const hers = page.getByRole("dialog", { name: "Nine Coins's sheet" });
  await field(hers, "Take the numbers from the rule book").fill("Skeleton");
  await hers.getByRole("button", { name: /^Skeleton/ }).first().click();
  await expect(field(hers, "Hit Points")).toHaveValue("13");
  await expect(field(hers, "Armor Class")).toHaveValue("14");
  await expect(hers.locator("[data-sheet-damage] > summary")).toContainText("Immune to Poison. Vulnerable to Bludgeoning");
  await expect(hers.locator("[data-death-saves]")).not.toBeChecked();
  await hers.getByRole("button", { name: "Save" }).click();
  await expect(hers).toBeHidden();
  await expect(page.locator('[data-vitals-of="Nine Coins"]')).toHaveText(
    "Hit Points 13, Armor Class 14, speed 30 feet, Initiative +3. Immune to Poison. Vulnerable to Bludgeoning.",
  );

  // A number outside what a sheet holds is refused in words.
  await row.click();
  await field(sheet, "Hit Points").fill("0");
  await sheet.locator("form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Hit Points should be a whole number from 1 to 999");
  await sheet.getByRole("button", { name: "Cancel" }).click();

  // What was saved is what the server holds.
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  const id = await people(request, worldId);
  expect(view.setting).toEqual({ mode: "full", narratorAsks: true, ownMayDie: false });
  expect(view.sheets[id("Sam Calloway")]!.vitals).toEqual({ hpMax: 24, ac: 17, speed: 30, initiative: 3, resist: [], immune: [], vulnerable: [], deathSaves: false });
  expect(view.sheets[id("Nine Coins")]!.vitals).toMatchObject({ hpMax: 13, ac: 14, immune: ["Poison"], vulnerable: ["Bludgeoning"] });
});

test("the app keeps Hit Points through a story: hurt, down, dying, dead, and your own character spared", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { ac: 12, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: false };
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, { data: { vitals: { ...vitals, hpMax: 24 } } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Nine Coins")}/sheet`, { data: { vitals: { ...vitals, hpMax: 13, vulnerable: ["Bludgeoning"] } } }));
  await page.reload();
  await finished(page);

  await hpButton(page).click();
  const form = page.getByRole("form", { name: "Hit Points" });
  await expect(standing(page, "Sam Calloway")).toContainText("24 of 24");
  await expect(standing(page, "Sam Calloway")).toContainText("unhurt");
  await expect(standing(page, "Nine Coins")).toContainText("13 of 13");

  // A blow. The line in the story says it in words; the numbers are beside it for the player.
  await field(form, "How many").fill("13");
  await field(form, "Type of damage").selectOption("Slashing");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(standing(page, "Sam Calloway")).toContainText("11 of 24");
  await expect(standing(page, "Sam Calloway")).toContainText("Bloodied: badly hurt");
  await expect(bookLines(page).last()).toContainText("Sam Calloway takes Slashing damage: a grave hurt. Sam Calloway is now Bloodied: badly hurt.");
  await expect(bookLines(page).last().locator(".book-numbers")).toHaveText("13 damage. 11 of 24 Hit Points.");

  // She is vulnerable to it: doubled. A monster dies at 0.
  await field(form, "Who").selectOption({ label: "Nine Coins" });
  await field(form, "How many").fill("7");
  await field(form, "Type of damage").selectOption("Bludgeoning");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(standing(page, "Nine Coins")).toHaveAttribute("data-state", "dead");
  await expect(bookLines(page).last()).toContainText("Vulnerable to Bludgeoning damage: doubled. Nine Coins dies.");
  await expect(bookLines(page).last().locator(".book-numbers")).toHaveText("7 dealt, 14 taken.");
  // Nothing more is offered for the dead but bringing them back.
  await expect(field(form, "What happens").locator("option")).toHaveText(["Bring them back to life"]);

  // Your own character falls, and makes a Death Saving Throw with the app's die.
  await field(form, "Who").selectOption({ label: "Sam Calloway" });
  await field(form, "How many").fill("11");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(standing(page, "Sam Calloway")).toHaveAttribute("data-state", "dying");
  await expect(bookLines(page).last()).toContainText("Sam Calloway falls: unconscious and dying.");
  await field(form, "What happens").selectOption({ label: "Death Saving Throw" });
  await form.getByRole("button", { name: "Roll it" }).click();
  await expect(bookLines(page).last()).toContainText("Death Saving Throw for Sam Calloway: d20 rolled 12. Succeeded. Sam Calloway is still unconscious and dying.");
  await expect(standing(page, "Sam Calloway")).toContainText("Death Saving Throws: 1 succeeded, 0 failed");

  // A blow that the book says kills: they are left at death's door, and the story goes on.
  await field(form, "What happens").selectOption({ label: "Damage" });
  await field(form, "How many").fill("40");
  await expect(form).toContainText("Sam Calloway is your own character");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(standing(page, "Sam Calloway")).toHaveAttribute("data-state", "stable");
  await expect(standing(page, "Sam Calloway")).toContainText("The dice would have killed them");
  await expect(bookLines(page).last()).toContainText("is left unconscious at death's door and does not die");
  await form.getByRole("button", { name: "Close" }).click();
  await expect(form).toBeHidden();

  // The narrator is told who is down and who is dead, and never a number.
  await say(page, "Everything goes dark.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("Hurt, falling and dying");
  expect(sent).toContain("<hurt>\nHow the people here stand now. It is settled: write it as it is.\n- Sam Calloway: down: unconscious, no longer dying.\n- Nine Coins: dead.\n</hurt>");
  expect(sent).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+/);

  // Healing brings them round. Undo takes the newest thing back.
  await hpButton(page).click();
  await field(form, "What happens").selectOption({ label: "Healing" });
  await field(form, "How many").fill("5");
  await form.getByRole("button", { name: "Heal" }).click();
  await expect(standing(page, "Sam Calloway")).toContainText("5 of 24");
  await expect(bookLines(page).last()).toContainText("Sam Calloway is healed and comes round.");
  await form.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await hpButton(page).click();
  await expect(standing(page, "Sam Calloway")).toHaveAttribute("data-state", "stable");
});
