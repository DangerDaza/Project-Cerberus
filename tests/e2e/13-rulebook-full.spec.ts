import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { PlayState, PromptView, WorldDetail } from "../../src/shared/types.ts";
import { atRest, choose, chosen, closeOver, finished, json, openRoll, openSheet, openStory, say, told, openPerson } from "./helpers.ts";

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
  await told(page, "How this world is played", "light").click();
  // Light keeps no Hit Points: nothing of a fight is on the page or on a sheet.
  // What Full brings can be read while it is not picked.
  await expect(page.locator(`[data-told="full"]`)).toContainText("Death Saving Throws");
  await expect(page.locator("[data-own-may-die]")).toHaveCount(0);
  await expect(page.getByLabel("The narrator calls for rolls")).toBeChecked();
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  await expect(sheet.locator("[data-sheet-fight]")).toHaveCount(0);
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await atRest(page);

  await page.goto(`/#/world/${worldId}/rulebook`);
  await told(page, "How this world is played", "full").click();
  await expect(page.locator("[data-told=\"full\"]")).toContainText("Hit Points");
  // Your own character is not killed by the dice unless you say so.
  await expect(page.locator("[data-own-may-die]")).not.toBeChecked();
  // The book's Disadvantage for a ranged attack with an enemy beside them is on, and can be switched off (R183).
  const close = page.locator("[data-close-shots]");
  await expect(close).toBeChecked();
  await close.click();
  await expect(close).not.toBeChecked();
  await close.click();
  await expect(close).toBeChecked();
  await expect(page.getByLabel("The narrator calls for rolls")).toBeChecked();
  // Someone with no sheet is the book's ordinary person.
  await page.goto(`/#/world/${worldId}/people`);
  await openPerson(page, worldId, "Sam Calloway", "Attributes");
  await expect(page.locator('[data-vitals-of="Sam Calloway"]')).toHaveText("Hit Points 4, Armor Class 10, speed 30 feet, Initiative +0.");

  // The numbers of a fight, with Armor Class worked out from the book's armour table.
  await openSheet(page, worldId, "Sam Calloway");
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
  const hers = await openSheet(page, worldId, "Sarah");
  await field(hers, "Take the numbers from the rule book").fill("Skeleton");
  await hers.getByRole("button", { name: /^Skeleton/ }).first().click();
  await expect(field(hers, "Hit Points")).toHaveValue("13");
  await expect(field(hers, "Armor Class")).toHaveValue("14");
  await expect(hers.locator("[data-sheet-damage] > summary")).toContainText("Immune to Poison. Vulnerable to Bludgeoning. Conditions that never take hold: Exhaustion, Poisoned");
  await expect(hers.locator("[data-death-saves]")).not.toBeChecked();
  await hers.getByRole("button", { name: "Save" }).click();
  await expect(hers).toBeHidden();
  await expect(page.locator('[data-vitals-of="Sarah"]')).toHaveText(
    "Hit Points 13, Armor Class 14, speed 30 feet, Initiative +3. Immune to Poison. Vulnerable to Bludgeoning. Conditions that never take hold: Exhaustion, Poisoned. Darkvision 60 feet. Hit Point Dice: 2d8.",
  );

  // A number outside what a sheet holds is refused in words.
  await openSheet(page, worldId, "Sam Calloway");
  await field(sheet, "Hit Points").fill("0");
  await sheet.locator("form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Hit Points should be a whole number from 1 to 999");
  await sheet.getByRole("button", { name: "Cancel" }).click();

  // What was saved is what the server holds.
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  const id = await people(request, worldId);
  expect(view.setting).toEqual({ mode: "full", narratorAsks: true, ownMayDie: false, partyActs: false });
  expect(view.sheets[id("Sam Calloway")]!.vitals).toEqual({ hpMax: 24, ac: 17, speed: 30, initiative: 3, resist: [], immune: [], vulnerable: [], deathSaves: false });
  expect(view.sheets[id("Sarah")]!.vitals).toMatchObject({ hpMax: 13, ac: 14, immune: ["Poison"], vulnerable: ["Bludgeoning"] });
});

test("the app keeps Hit Points through a story: hurt, down, dying, dead, and your own character spared", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { ac: 12, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: false };
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, { data: { vitals: { ...vitals, hpMax: 24 } } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 13, vulnerable: ["Bludgeoning"] } } }));
  await page.reload();
  await finished(page);

  await hpButton(page).click();
  const form = page.getByRole("form", { name: "Hit Points" });
  await expect(standing(page, "Sam Calloway")).toContainText("24 of 24");
  await expect(standing(page, "Sam Calloway")).toContainText("unhurt");
  await expect(standing(page, "Sarah")).toContainText("13 of 13");

  // A blow. The line in the story says it in words; the numbers are beside it for the player.
  await field(form, "How many").fill("13");
  await form.locator("[data-hp-blow] > summary").click();
  await field(form, "Type of damage").selectOption("Slashing");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(form).toBeHidden();
  await hpButton(page).click();
  await expect(standing(page, "Sam Calloway")).toContainText("11 of 24");
  await expect(standing(page, "Sam Calloway")).toContainText("Bloodied: badly hurt");
  await expect(bookLines(page).last()).toContainText("Sam Calloway takes Slashing damage: a grave hurt. Sam Calloway is now Bloodied: badly hurt.");
  await expect(bookLines(page).last().locator(".book-numbers")).toHaveText("13 damage. 11 of 24 Hit Points.");

  // She is vulnerable to it: doubled. A monster dies at 0.
  await standing(page, "Sarah").click();
  await field(form, "How many").fill("7");
  await form.locator("[data-hp-blow] > summary").click();
  await field(form, "Type of damage").selectOption("Bludgeoning");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(form).toBeHidden();
  await hpButton(page).click();
  await expect(standing(page, "Sarah")).toHaveAttribute("data-state", "dead");
  await expect(bookLines(page).last()).toContainText("Vulnerable to Bludgeoning damage: doubled. Sarah dies.");
  await expect(bookLines(page).last().locator(".book-numbers")).toHaveText("7 dealt, 14 taken.");
  // Nothing more is offered for the dead but bringing them back.
  await standing(page, "Sarah").click();
  await expect(form.getByRole("group", { name: "What happens" }).locator("button")).toHaveText(["Bring them back to life"]);

  // Your own character falls, and makes a Death Saving Throw with the app's die.
  await standing(page, "Sam Calloway").click();
  await field(form, "How many").fill("11");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(bookLines(page).last()).toContainText("Sam Calloway falls: unconscious and dying.");
  // Opened again, the screen is already on the throw that is due.
  await hpButton(page).click();
  await expect(standing(page, "Sam Calloway")).toHaveAttribute("data-state", "dying");
  await expect(form.locator("[data-hp-why]")).toHaveText("Sam Calloway is dying: a Death Saving Throw is next.");
  await expect(chosen(form, "What happens")).toHaveText("Death Saving Throw");
  await form.getByRole("button", { name: "Roll it" }).click();
  await expect(bookLines(page).last()).toContainText("Death Saving Throw for Sam Calloway: d20 rolled 12. Succeeded. Sam Calloway is still unconscious and dying.");
  await hpButton(page).click();
  await expect(standing(page, "Sam Calloway")).toContainText("Death Saving Throws: 1 succeeded, 0 failed");

  // A blow that the book says kills: they are left at death's door, and the story goes on.
  await choose(form, "What happens", "Damage");
  await field(form, "How many").fill("40");
  await expect(form).toContainText("Sam Calloway is your own character");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(form).toBeHidden();
  await hpButton(page).click();
  await expect(standing(page, "Sam Calloway")).toHaveAttribute("data-state", "stable");
  await expect(standing(page, "Sam Calloway")).toContainText("The dice would have killed them");
  await expect(bookLines(page).last()).toContainText("is left unconscious at death's door and does not die");
  await closeOver(page);
  await expect(form).toBeHidden();

  // The narrator is told who is down and who is dead, and never a number.
  await say(page, "Everything goes dark.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("Hurt, falling and dying");
  expect(sent).toContain("<hurt>\nHow the people here stand now. It is settled: write it as it is.\n- Sam Calloway: down: unconscious, no longer dying.\n- Sarah: dead.\n</hurt>");
  expect(sent).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+/);

  // Healing brings them round. Undo takes the newest thing back.
  await hpButton(page).click();
  await expect(chosen(form, "What happens")).toHaveText("Healing");
  await field(form, "How many").fill("5");
  await form.getByRole("button", { name: "Heal", exact: true }).click();
  await expect(form).toBeHidden();
  await hpButton(page).click();
  await expect(standing(page, "Sam Calloway")).toContainText("5 of 24");
  await expect(bookLines(page).last()).toContainText("Sam Calloway is healed and comes round.");
  await closeOver(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await hpButton(page).click();
  await expect(standing(page, "Sam Calloway")).toHaveAttribute("data-state", "stable");
});

test("an attack is rolled against Armor Class, and a hit takes its damage off the target", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));

  // A sheet's attacks: from a stat block, from the book's weapons, and by hand.
  await page.goto(`/#/world/${worldId}/people`);
  await openPerson(page, worldId, "Sam Calloway", "Attributes");
  await expect(page.locator('[data-attacks-of="Sam Calloway"]')).toHaveText("Attacks: Unarmed Strike.");
  const hers = await openSheet(page, worldId, "Sarah");
  await field(hers, "Take the numbers from the rule book").fill("Skeleton");
  await hers.getByRole("button", { name: /^Skeleton/ }).first().click();
  await expect(hers.locator('[data-attack-of="Shortsword"]')).toContainText("Shortsword: +5 to hit, reach 5 ft. 1d6 + 3 Piercing.");
  await expect(hers.locator('[data-attack-of="Shortbow"]')).toContainText("Shortbow: +5 to hit, range 80/320 ft. 1d6 + 3 Piercing.");
  await hers.getByRole("button", { name: "Save" }).click();
  await expect(hers).toBeHidden();
  await expect(page.locator('[data-attacks-of="Sarah"]')).toHaveText("Attacks: Shortsword, Shortbow, Unarmed Strike.");

  const sheet = await openSheet(page, worldId, "Sam Calloway");
  await field(sheet, "Strength").fill("16");
  await field(sheet, "Hit Points").fill("24");
  await field(sheet, "Armor Class").fill("15");
  const list = sheet.locator("[data-sheet-attacks]");
  await expect(list).toContainText("Everyone also has the Unarmed Strike: +5 to hit, reach 5 ft. 4 Bludgeoning.");
  await list.locator("[data-add-weapon] > summary").click();
  await field(list, "Weapon").selectOption({ label: "Longsword (1d8 Slashing)" });
  // Strength 16 gives +3, and proficiency +2 more.
  await expect(list.locator("[data-weapon-made]")).toContainText("Longsword: +5 to hit, reach 5 ft. 1d8 + 3 Slashing.");
  await list.getByLabel("Held in two hands").check();
  await expect(list.locator("[data-weapon-made]")).toContainText("Longsword (two hands): +5 to hit, reach 5 ft. 1d10 + 3 Slashing.");
  await list.getByLabel("Held in two hands").uncheck();
  await list.getByRole("button", { name: "Add this weapon" }).click();
  await expect(list.locator('[data-attack-of="Longsword"]')).toContainText("Longsword: +5 to hit, reach 5 ft. 1d8 + 3 Slashing.");
  await list.locator("[data-add-attack] > summary").click();
  await field(list, "Name of the attack").fill("Hidden knife");
  await field(list, "Bonus to hit").fill("4");
  await field(list, "Damage").fill("1d4 + x");
  await expect(list.locator("[data-add-attack]")).toContainText('Write the damage as dice and a number, such as "1d8 + 3"');
  await expect(list.getByRole("button", { name: "Add this attack" })).toBeDisabled();
  await field(list, "Damage").fill("1d4 + 2");
  await field(list, "Type of its damage").selectOption("Piercing");
  await list.getByRole("button", { name: "Add this attack" }).click();
  await expect(list.locator('[data-attack-of="Hidden knife"]')).toContainText("Hidden knife: +4 to hit. 1d4 + 2 Piercing.");
  // One can be taken away again.
  await list.getByRole("button", { name: "Take away Hidden knife" }).click();
  await expect(list.locator('[data-attack-of="Hidden knife"]')).toHaveCount(0);
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-attacks-of="Sam Calloway"]')).toHaveText("Attacks: Longsword, Unarmed Strike.");
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[id("Sam Calloway")]!.attacks).toEqual([{ name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "Versatile (1d10). In two hands it deals 1d10." }]);
  expect(view.sheets[id("Sarah")]!.attacks!.map((a) => a.name)).toEqual(["Shortsword", "Shortbow"]);

  // In the story: the panel says what the roll will be before it is made. The d20 falls 12 and every damage die 3.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const form = page.getByRole("form", { name: "Attack" });
  await expect(chosen(form, "Who attacks")).toHaveText("Sam Calloway");
  await expect(chosen(form, "Whom")).toHaveText("Sarah");
  await expect(form.locator("[data-attack-plan]")).toContainText("d20 +5 against Armor Class 14. A hit deals 1d8 + 3 Slashing.");
  await form.getByRole("button", { name: "Roll the attack" }).click();
  const line = bookLines(page).last();
  await expect(line).toHaveAttribute("data-attack", "hit");
  await expect(line.locator(".told-short")).toContainText("Sam Calloway hits Sarah with Longsword. 6 Slashing damage. Sarah is hurt.");
  await expect(line).toContainText(
    "Attack roll for Sam Calloway against Sarah, with Longsword: d20 rolled 12, plus 5, total 17 against Armor Class 14. It hits. Sarah takes Slashing damage: a hard hurt. Sarah is now hurt.",
  );
  await expect(line.locator(".book-numbers")).toHaveText("Damage: 1d8 + 3 Slashing: 3 + 3 = 6. 6 damage. 7 of 13 Hit Points.");

  // Behind three-quarters cover the same roll misses, and nothing is taken off.
  await expect(form).toHaveCount(0);
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  await form.locator("[data-attack-hand] > summary").click();
  await field(form, "Cover the target has").selectOption("three-quarters");
  await expect(form.locator("[data-attack-plan]")).toContainText("against Armor Class 19");
  await expect(form.locator("[data-attack-plan]")).toContainText("Three-quarters cover: 5 more Armor Class.");
  await form.getByRole("button", { name: "Roll the attack" }).click();
  await expect(bookLines(page).last()).toHaveAttribute("data-attack", "miss");
  await expect(bookLines(page).last()).toContainText("total 17 against Armor Class 19. It misses.");
  await expect(bookLines(page).last().locator(".book-numbers")).toHaveCount(0);
  await page.getByRole("button", { name: "Attack", exact: true }).click();

  // She shoots back from beside him: two dice, the lower.
  await choose(form, "Who attacks", "Sarah");
  await choose(form, "With", "Shortbow");
  await expect(form.locator("[data-attack-plan]")).toContainText("d20 +5 against Armor Class 15");
  await form.locator("[data-attack-hand] > summary").click();
  await form.getByLabel("Within 5 feet of the target").check();
  await expect(form.locator("[data-attack-plan]")).toContainText("The lower of two d20");
  await expect(form.locator("[data-attack-plan]")).toContainText("A ranged attack with an enemy within 5 feet: Disadvantage.");
  await form.getByRole("button", { name: "Roll the attack" }).click();
  await expect(bookLines(page).last()).toContainText(
    "Attack roll for Sarah against Sam Calloway, with Shortbow: d20 rolled 12 (the lower of 12 and 12), plus 5, total 17 against Armor Class 15. It hits. Sam Calloway takes Piercing damage: a hard hurt. Sam Calloway is now hurt.",
  );
  await expect(bookLines(page).last().locator(".book-numbers")).toHaveText("Damage: 1d6 + 3 Piercing: 3 + 3 = 6. 6 damage. 18 of 24 Hit Points.");
  await expect(bookLines(page).last().locator(".book-because")).toHaveText("A ranged attack with an enemy within 5 feet: Disadvantage.");
  await expect(form).toBeHidden();

  // Hit Points follow from the attacks, and from nothing else.
  await hpButton(page).click();
  await expect(standing(page, "Sam Calloway")).toContainText("18 of 24");
  await expect(standing(page, "Sarah")).toContainText("7 of 13");
  await closeOver(page);

  // The narrator is sent every attack as it fell, and no number of Hit Points.
  await say(page, "I circle to her left.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("<dice>Attack roll for Sam Calloway against Sarah, with Longsword: d20 rolled 12, plus 5, total 17 against Armor Class 14. It hits.");
  expect(sent).toContain("total 17 against Armor Class 19. It misses.</dice>");
  expect(sent).toContain('A dice line that begins "Attack roll" says who struck at whom');
  expect(sent).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+/);
});

test("a fight: Initiative sets the order, the turn passes round by round, and the app can play someone else's turn", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
  await json(
    await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: { vitals: { ...vitals, hpMax: 24, ac: 15, initiative: 1 }, attacks: [{ name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" }] },
    }),
  );
  await json(
    await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, {
      data: { vitals: { ...vitals, hpMax: 13, ac: 14, initiative: 3 }, attacks: [{ name: "Shortsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" }], rider: "" }] },
    }),
  );
  await page.reload();
  await finished(page);
  await expect(page.locator("[data-fight-now]")).toHaveCount(0);

  // Before it begins: who is in it, on which side, and who is caught unawares.
  const fightButton = page.getByRole("button", { name: "Fight", exact: true });
  await fightButton.click();
  const form = page.getByRole("form", { name: "Fight" });
  await expect(form.getByLabel("Side of Sam Calloway")).toHaveValue("with");
  // Nothing says whose side Sarah is on, so she stands by, and once ticked the fight waits for her side.
  await expect(form.locator('[data-fight-setup="Sarah"]').getByRole("checkbox").first()).not.toBeChecked();
  await expect(form.getByRole("button", { name: "Roll Initiative" })).toBeDisabled();
  await form.locator('[data-fight-setup="Sarah"]').getByRole("checkbox").first().check();
  await expect(form.getByRole("button", { name: "Roll Initiative" })).toBeDisabled();
  await form.getByLabel("Side of Sarah").selectOption({ label: "Against you" });
  await form.getByLabel("Sarah is surprised").check();
  await form.getByRole("button", { name: "Roll Initiative" }).click();
  // It has a screen of its own (35-fight-screen.spec.ts). Everything under the line works from the story as well.
  await page.getByRole("link", { name: "The story", exact: true }).click();

  // The d20 falls 12 for everyone: she has 15 even with the lower of two dice, he has 13.
  const start = bookLines(page).last();
  await expect(start).toHaveAttribute("data-fight", "start");
  await expect(start).toContainText("A fight begins.");
  await expect(start.locator(".fight-order li")).toHaveText(["Sarah goes first", "Sam Calloway"]);
  // The dice are there for whoever presses for them, one to a line.
  await expect(start.locator(".book-numbers")).toBeHidden();
  await start.getByRole("button", { name: "Dice" }).click();
  await expect(start.locator(".book-numbers")).toBeVisible();
  await expect(start.locator(".book-numbers")).toHaveText("Sarah: d20 12 (the lower of 12 and 12) + 3 = 15 Sam Calloway: d20 12 + 1 = 13");
  await expect(start.locator(".book-because")).toHaveText("Sarah: Surprised: Disadvantage.");
  await expect(page.locator("[data-fight-now]")).toHaveText("Fight, round 1. Sarah's turn.");
  await fightButton.click();
  await expect(form.locator("[data-fight-round]")).toHaveText("Round 1");
  await expect(form.locator('[data-fighter="Sarah"]')).toHaveAttribute("data-turn", "true");
  await expect(form.locator('[data-fighter="Sarah"]')).toContainText("Against you. Initiative 15. Unhurt.");
  await expect(form.locator('[data-fighter="Sam Calloway"]')).not.toHaveAttribute("data-turn", "true");

  // The app plays her turn: her first attack at him, and the turn passes.
  await form.getByRole("button", { name: "Play their turn" }).click();
  await expect(form).toHaveCount(0);
  await expect(bookLines(page).last()).toHaveText("It is Sam Calloway's turn.");
  await expect(bookLines(page).nth(-2)).toContainText(
    "Attack roll for Sarah against Sam Calloway, with Shortsword: d20 rolled 12, plus 5, total 17 against Armor Class 15. It hits. Sam Calloway takes Piercing damage: a hard hurt. Sam Calloway is now hurt.",
  );
  await expect(page.locator("[data-fight-now]")).toHaveText("Fight, round 1. Sam Calloway's turn.");
  await fightButton.click();
  await expect(form.locator('[data-fighter="Sam Calloway"]')).toHaveAttribute("data-turn", "true");
  await expect(form.locator('[data-fighter="Sam Calloway"]')).toContainText("With you. Initiative 13. Hurt.");
  // Your own character is never played for you.
  await expect(form.getByRole("button", { name: "Play their turn" })).toHaveCount(0);
  await closeOver(page);

  // Your turn: the Attack panel opens on you, aimed at her.
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const attack = page.getByRole("form", { name: "Attack" });
  await expect(chosen(attack, "Who attacks")).toHaveText("Sam Calloway");
  await expect(chosen(attack, "Whom")).toHaveText("Sarah");
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  await expect(bookLines(page).last()).toContainText("It hits. Sarah takes Slashing damage: a hard hurt. Sarah is now hurt.");
  await fightButton.click();
  await expect(form.locator('[data-fighter="Sarah"]')).toContainText("Against you. Initiative 15. Hurt.");
  await form.getByRole("button", { name: "End your turn" }).click();
  await expect(bookLines(page).last()).toHaveText("Round 2 begins. It is Sarah's turn.");
  await expect(page.locator("[data-fight-now]")).toHaveText("Fight, round 2. Sarah's turn.");

  // The narrator is told the round, the order and whose turn it is, and no roll or Hit Point.
  await say(page, "I back toward the door.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("<fight>\nA fight is on, round 2. They act in this order, one turn each in a round: Sarah, then Sam Calloway. It is Sarah's turn now. Sam Calloway fights alone against Sarah.\n</fight>");
  expect(sent).toContain("A fight\nWhen a fight is on, a block named <fight> before your reply gives the round");
  expect(sent).toContain("<dice>Round 2 begins. It is Sarah's turn.</dice>");
  expect(sent).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+|Initiative/);

  // She yields. With two in it, that ends the fight, and another can begin.
  await fightButton.click();
  await form.getByRole("button", { name: "Sarah is out of the fight" }).click();
  await expect(bookLines(page).last()).toHaveText("Sarah is out of the fight. The fight is over.");
  await expect(page.locator("[data-fight-now]")).toHaveCount(0);
  await expect(form.getByRole("button", { name: "Roll Initiative" })).toBeVisible();
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  expect(state.rulebook?.fight).toBeNull();
});

test("a spell is cast from a sheet: the slot is spent, the app rolls for each target, and Concentration is kept", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false };
  await json(
    await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: {
        scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 },
        proficiency: 3,
        vitals: { ...vitals, hpMax: 24, ac: 15 },
        casting: { ability: "wis", level: 5, slots: [4, 3, 2], spells: ["Fire Bolt", "Fireball", "Cure Wounds", "Hold Person", "Bless"].map((name) => ({ name })) },
      },
    }),
  );
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 40, ac: 13 } } }));
  await page.reload();
  await finished(page);

  // The panel says what they cast with and what is left, and what the app will roll before anything is cast.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  await expect(form.locator("[data-cast-slots]")).toHaveText("Spell save DC 14, +6 to hit with a spell. Spell slots left: 4 of 4 at level 1, 3 of 3 at level 2, 2 of 2 at level 3.");
  await choose(form, "Which spell", "Fire Bolt");
  await expect(form.locator("[data-cast-meta]")).toContainText("Evocation cantrip. Action. 120 feet. Instantaneous.");
  await expect(form.locator("[data-cast-pay]")).toHaveText("A cantrip: it costs no spell slot.");
  await expect(form.locator("[data-cast-plan]")).toContainText("A ranged spell attack, +6 to hit, against each target. On a hit: 2d10 Fire damage.");
  await expect(form.getByRole("button", { name: "Cast it" })).toBeDisabled();
  const at = form.getByRole("group", { name: "Cast at" });
  // Nobody aims a spell attack at themselves.
  await expect(at.getByLabel("Sam Calloway")).toBeDisabled();
  await at.getByLabel("Sarah").check();
  await form.getByRole("button", { name: "Cast it" }).click();

  // The d20 falls 12 and every other die 3: 12 + 6 against Armor Class 13 hits, for 2d10 at caster level 5.
  const bolt = bookLines(page).last();
  await expect(bolt).toHaveAttribute("data-cast", "cantrip");
  await expect(bolt).toContainText(
    "Spell. Sam Calloway casts Fire Bolt at Sarah. Attack roll for Sam Calloway against Sarah, with Fire Bolt: d20 rolled 12, plus 6, total 18 against Armor Class 13. It hits. Sarah takes Fire damage",
  );
  await expect(bolt.locator(".book-numbers")).toContainText("A cantrip: no spell slot. Damage to Sarah: 2d10 Fire: 3 + 3 = 6.");
  const hpOf = async (name: string): Promise<number> =>
    (await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`))).rulebook!.standing!.find((x) => x.name === name)!.standing.hp;
  expect(await hpOf("Sarah")).toBe(34);

  // A spell with a saving throw: a slot of its level, the damage rolled once, half on a success.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await choose(form, "Which spell", "Fireball");
  await at.getByLabel("Sarah").check();
  await expect(field(form, "Spell slot")).toHaveValue("3");
  await expect(form.locator("[data-cast-plan]")).toContainText("Each target makes a Dexterity saving throw against 14. 8d6 Fire damage, rolled once for all of them, half on a success.");
  await form.getByRole("button", { name: "Cast it" }).click();
  const ball = bookLines(page).last();
  await expect(ball).toHaveAttribute("data-cast", "slot");
  await expect(ball).toContainText("Spell. Sam Calloway casts Fireball at Sarah. Saving throw for Sarah, Dexterity, against Fireball: d20 rolled 12, total 12 against 14. Failed.");
  await expect(ball.locator(".told-each li")).toHaveText(["Sarah: fails the save, 24 Fire damage, is badly hurt."]);
  await expect(ball.locator(".book-numbers")).toContainText("A level 3 spell slot. Damage, rolled once: 8d6 Fire: 3 + 3 + 3 + 3 + 3 + 3 + 3 + 3 = 24.");
  expect(await hpOf("Sarah")).toBe(10);

  // A spell that needs Concentration: the app rolls the saving throw and keeps track of who holds what.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(form.locator("[data-cast-slots]")).toContainText("1 of 2 at level 3");
  await choose(form, "Which spell", "Hold Person");
  await at.getByLabel("Sarah").check();
  await expect(form.locator("[data-cast-plan]")).toContainText("Each target makes a Wisdom saving throw against 14. The app rolls the saving throw only.");
  await expect(form.locator("[data-cast-plan]")).toContainText("It needs Concentration.");
  await form.getByRole("button", { name: "Cast it" }).click();
  await expect(bookLines(page).last()).toContainText("Saving throw for Sarah, Wisdom, against Hold Person: d20 rolled 12, total 12 against 14. Failed. Sam Calloway is concentrating on Hold Person now.");
  // Another spell that needs it would end the first, and the panel says so beforehand.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(form.locator("[data-cast-holding]")).toHaveText("Concentrating on Hold Person.");
  await expect(form.locator("[data-cast-slots]")).toContainText("2 of 3 at level 2");
  await choose(form, "Which spell", "Bless");
  await expect(form.locator("[data-cast-plan]")).toContainText("It needs Concentration, so Hold Person ends.");

  // Hurt while holding it: a Constitution saving throw in the same line as the blow. 12 against 10 keeps it.
  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/hp`, { data: { action: "damage", personId: id("Sam Calloway"), amount: 6 } }));
  await page.reload();
  await finished(page);
  const blow = bookLines(page).last();
  await expect(blow).toContainText("Sam Calloway keeps concentrating on Hold Person.");
  await expect(blow.locator('[data-held="kept"]')).toContainText("Concentration, a Constitution saving throw: d20 12 + 0 = 12 against 10.");

  // The narrator is told what the spell does in the rule book's words, and who is concentrating on it.
  await say(page, "I keep my hand raised and do not look away from her.");
  const prompt = await lastPrompt(request, worldId, storyId);
  expect(prompt).toContain("Spells\nA spell that the dice have a say in is cast by the dice, too.");
  expect(prompt).toContain("<spells>\n- Sam Calloway is concentrating on Hold Person.\nWhat Hold Person does, in the rule book's words. Range: 60 feet.");
  expect(prompt).toContain("The target must succeed on a Wisdom saving throw or have the Paralyzed condition for the duration.");
  expect(prompt).not.toMatch(/\d+ of \d+|level \d spell slot/);

  // Letting go of it is a line of its own, and Undo gives it back.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await form.getByRole("button", { name: "Stop concentrating" }).click();
  const stop = bookLines(page).last();
  await expect(stop).toHaveAttribute("data-cast", "stop");
  await expect(stop).toHaveText("Sam Calloway stops concentrating on Hold Person. It ends.");
  await expect(form.getByRole("button", { name: "Stop concentrating" })).toHaveCount(0);
  await closeOver(page);

  // On the People page the sheet lists the spellcasting, and a spell is added from the list of the book's spells.
  await page.goto(`/#/world/${worldId}/people`);
  await openPerson(page, worldId, "Sam Calloway", "Attributes");
  await expect(page.locator('[data-casting-of="Sam Calloway"]')).toHaveText(
    "Casts spells with Wisdom. Spell slots: 4 of level 1, 3 of level 2, 2 of level 3. Spells: Fire Bolt, Fireball, Cure Wounds, Hold Person, Bless.",
  );
  await openPerson(page, worldId, "Sarah", "Attributes");
  await expect(page.locator('[data-casting-of="Sarah"]')).toHaveCount(0);
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  const casting = sheet.locator("[data-sheet-casting]");
  await expect(casting.locator('[data-spell="Fireball"]')).toContainText("Level 3. With a spell slot.");
  await expect(casting.locator('[data-spell="Fire Bolt"]')).toContainText("Cantrip.");
  await casting.locator("[data-spell-choose]").click();
  const chooser = page.getByRole("dialog", { name: "Choose spells" });
  await field(chooser, "Find by name").fill("Fireball of Doom");
  await expect(chooser).toContainText("No spell of the rule book fits that.");
  await field(chooser, "Find by name").fill("sacred flame");
  await chooser.getByRole("button", { name: "Add Sacred Flame" }).click();
  await chooser.getByRole("button", { name: "Done" }).click();
  await expect(chooser).toBeHidden();
  await expect(casting.locator('[data-spell="Sacred Flame"]')).toContainText("Cantrip.");
  await casting.getByRole("button", { name: "Take Bless off the sheet" }).click();
  await expect(casting.locator('[data-spell="Bless"]')).toHaveCount(0);
  await casting.getByLabel("Level 4 spell slots").fill("1");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-casting-of="Sam Calloway"]')).toContainText("Spell slots: 4 of level 1, 3 of level 2, 2 of level 3, 1 of level 4.");
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[id("Sam Calloway")]!.casting!.spells.map((s) => s.name).sort()).toEqual(["Cure Wounds", "Fire Bolt", "Fireball", "Hold Person", "Sacred Flame"]);
  expect(view.sheets[id("Sam Calloway")]!.casting!.slots).toEqual([4, 3, 2, 1, 0, 0, 0, 0, 0]);
});

test("a rest: a Short Rest spends Hit Point Dice, a Long Rest brings everything back, and a fight refuses one", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  await json(
    await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: {
        scores: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 10 },
        proficiency: 3,
        vitals: { ...vitals, hpMax: 30, hitDice: { count: 5, die: 8 } },
        casting: { ability: "wis", level: 5, slots: [4, 3], spells: ["Bless", "Hold Person"].map((name) => ({ name })) },
      },
    }),
  );
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 40 } } }));
  const path = `/api/worlds/${worldId}/stories/${storyId}`;
  await json(await request.post(`${path}/book/hp`, { data: { action: "damage", personId: id("Sam Calloway"), amount: 20 } }));
  await json(await request.post(`${path}/book/hp`, { data: { action: "damage", personId: id("Sarah"), amount: 10 } }));
  await page.reload();
  await finished(page);

  // The panel lists who can rest, how they stand, and the Hit Point Dice each has left.
  const restButton = page.getByRole("button", { name: "Rest", exact: true });
  await restButton.click();
  const form = page.getByRole("form", { name: "Rest" });
  const stands = (name: string) => form.locator(`[data-rest-of="${name}"] [data-rest-stands]`);
  await expect(stands("Sam Calloway")).toHaveText("10 of 30 Hit Points. 5 of 5 Hit Point Dice left, d8+2 each.");
  await expect(stands("Sarah")).toHaveText("30 of 40 Hit Points. No Hit Point Dice on their sheet.");
  await expect(form.locator("[data-rest-plan]")).toContainText("An hour of quiet. Each Hit Point Die spent gives back its roll plus their Constitution modifier, at least 1");
  await expect(form.getByRole("group", { name: "Hit Point Dice for Sarah" })).toHaveCount(0);

  // A Short Rest: two dice of d8, each 3 on the fixed die, plus 2 for Constitution. 10 becomes 20.
  // Twenty short, at 6.5 a die: the screen opens with four.
  const spends = form.getByRole("group", { name: "Hit Point Dice for Sam Calloway" });
  await expect(spends.locator("[data-rest-dice]")).toHaveText("4");
  await spends.getByRole("button", { name: "One less" }).click();
  await spends.getByRole("button", { name: "One less" }).click();
  await form.getByRole("button", { name: "Take a Short Rest" }).click();
  const short = bookLines(page).last();
  await expect(short).toHaveAttribute("data-rest", "short");
  await expect(short).toContainText("Short Rest. Sam Calloway and Sarah rest for an hour, doing nothing strenuous, and nothing breaks it. Sam Calloway is healed. Sam Calloway is now hurt.");
  await expect(short.locator(".book-numbers")).toHaveText(
    "Sam Calloway: 2 Hit Point Dice (d8+2): 3 + 2, 3 + 2. 10 healed. 20 of 30 Hit Points. 3 of 5 Hit Point Dice left. Sarah: No Hit Point Die spent.",
  );
  await expect(form).toBeHidden();
  await restButton.click();
  await expect(stands("Sam Calloway")).toHaveText("20 of 30 Hit Points. 3 of 5 Hit Point Dice left, d8+2 each.");

  // A spell slot spent and a spell held, then a Long Rest: Hit Points, dice and slots are back, and nobody is concentrating.
  await json(await request.post(`${path}/book/cast`, { data: { personId: id("Sam Calloway"), spell: "Hold Person", targets: [id("Sarah")] } }));
  await page.reload();
  await finished(page);
  await restButton.click();
  await choose(form, "Which rest", "Long Rest");
  await expect(form.locator("[data-rest-plan]")).toContainText("At least eight hours, six of them asleep; four, when only elves rest. All lost Hit Points and all spent Hit Point Dice come back");
  await expect(spends).toHaveCount(0);
  await form.getByRole("button", { name: "Take a Long Rest" }).click();
  const long = bookLines(page).last();
  await expect(long).toHaveAttribute("data-rest", "long");
  await expect(long).toContainText("Long Rest. Sam Calloway and Sarah rest for at least eight hours, most of them asleep, and nothing breaks it.");
  await expect(long).toContainText("Sam Calloway is rested and whole again. Sam Calloway is now unhurt. Sam Calloway is no longer concentrating on Hold Person.");
  await expect(long.locator(".book-numbers")).toHaveText(
    "Sam Calloway: 30 of 30 Hit Points. All 5 Hit Point Dice are back. Spell slots and the day's spells are back. Sarah: 40 of 40 Hit Points.",
  );
  await restButton.click();
  await expect(stands("Sam Calloway")).toHaveText("30 of 30 Hit Points. 5 of 5 Hit Point Dice left, d8+2 each.");
  await closeOver(page);
  const now = async () => (await json<PlayState>(await request.get(path))).rulebook!;
  expect((await now()).casting![0]).toMatchObject({ holding: "", slots: [{ level: 1, left: 4 }, { level: 2, left: 3 }] });

  // The narrator is told what a rest is, and reads the line with no number of the game in it.
  await say(page, "I wake, and put the kettle on.");
  const prompt = await lastPrompt(request, worldId, storyId);
  expect(prompt).toContain('A dice line that begins "Short Rest" or "Long Rest" says who rested');
  expect(prompt).toContain("<dice>Long Rest. Sam Calloway and Sarah rest for at least eight hours");
  expect(prompt).not.toMatch(/\d+ of \d+|Hit Point Di/);

  // Rolling Initiative breaks a rest, so none is taken while a fight is on.
  await json(
    await request.post(`${path}/book/fight`, {
      data: { do: "start", fighters: [{ personId: id("Sam Calloway"), side: "with", surprised: false }, { personId: id("Sarah"), side: "against", surprised: false }] },
    }),
  );
  // The open page went to the fight's own screen when it began. A story opened afresh stays on the story.
  await page.goto("about:blank");
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await restButton.click();
  await expect(form.locator("[data-rest-plan]")).toHaveText("A fight is on, and rolling Initiative breaks a rest. End the fight first.");
  await expect(form.getByRole("button", { name: "Take a Short Rest" })).toBeDisabled();

  // The sheet holds the Hit Point Dice, and a class fills them in: one for each level.
  await page.goto(`/#/world/${worldId}/people`);
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  const diceBox = sheet.locator("[data-sheet-hit-dice]");
  await expect(field(diceBox, "Hit Point Dice")).toHaveValue("5");
  await expect(field(diceBox, "Size of the die")).toHaveValue("8");
});

test("features that change a roll are ticked on a sheet, named before the roll, and applied by the app", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  await json(
    await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: {
        scores: { str: 10, dex: 16, con: 10, int: 10, wis: 16, cha: 16 },
        proficiency: 4,
        skills: ["stealth"],
        vitals: { ...vitals, hpMax: 30 },
        attacks: [{ name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" }],
        casting: { ability: "wis", level: 5, slots: [4, 3], spells: [{ name: "Burning Hands" }] },
      },
    }),
  );
  // A feature the app does not know is refused in words; Evasion is one it does.
  const refused = await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 40 }, features: ["second-wind"] } });
  expect(refused.status()).toBe(400);
  expect(((await refused.json()) as { error: string }).error).toBe('"second-wind" is not a feature the app knows.');
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 40 }, features: ["evasion"] } }));

  // On a person's sheet the features are a list of tick boxes, each with where it is from and what it does.
  await page.goto(`/#/world/${worldId}/people`);
  await openPerson(page, worldId, "Sarah", "Attributes");
  await expect(page.locator('[data-features-of="Sarah"]')).toHaveText("Features: Evasion.");
  await openPerson(page, worldId, "Sam Calloway", "Attributes");
  await expect(page.locator('[data-features-of="Sam Calloway"]')).toHaveCount(0);
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  const features = sheet.locator("[data-sheet-features]");
  const ticked = features.locator("[data-sheet-features-ticked]");
  await expect(ticked).toHaveText("None");
  await features.locator("> summary").click();
  await expect(features.locator("[data-feature]")).toHaveCount(37);
  await expect(features.locator('[data-feature="blindsight"]')).toContainText("Blindsight (30 feet or more)");
  await expect(features.locator('[data-feature="blindsight-close"]')).toContainText("Blindsight (10 feet)");
  await expect(features.locator('[data-feature="reliable-talent"]')).toContainText("Rogue, level 7. ");
  await expect(features.locator('[data-feature="luck"]')).toContainText("Halfling");
  for (const f of ["improved-critical", "jack-of-all-trades", "reliable-talent", "aura-of-protection"]) await features.locator(`[data-feature="${f}"] input`).check();
  await expect(ticked).toHaveText("Jack of All Trades, Reliable Talent, Aura of Protection, Improved Critical");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-features-of="Sam Calloway"]')).toHaveText("Features: Jack of All Trades, Reliable Talent, Aura of Protection, Improved Critical.");
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[id("Sam Calloway")]!.features).toEqual(["jack-of-all-trades", "reliable-talent", "aura-of-protection", "improved-critical"]);
  // Saving from the form kept the rest of the sheet.
  expect(view.sheets[id("Sam Calloway")]!.casting!.spells.map((s) => s.name)).toEqual(["Burning Hands"]);

  // In the story, the Check panel names each feature before the button is pressed.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await openRoll(page);
  const check = page.getByRole("form", { name: "Roll a check" });
  const plan = check.locator("[data-check-plan]");
  await field(check, "Skill").selectOption("stealth");
  await expect(plan).toContainText("d20 +3 (Dexterity 16) +4 (proficient).");
  await expect(plan).toContainText("Reliable Talent: a 9 or lower on the die counts as 10.");
  // A skill they lack takes half the Proficiency Bonus.
  await field(check, "Skill").selectOption("acrobatics");
  await expect(plan).toContainText("d20 +3 (Dexterity 16) +2 (Jack of All Trades).");
  await expect(plan).not.toContainText("Reliable Talent");
  // A saving throw takes the Aura's bonus, and the roll's line shows it.
  await field(check, "What kind of roll").selectOption("save");
  await field(check, "Ability").selectOption("con");
  await expect(plan).toContainText("d20 +0 (Constitution 10) +3 (Aura of Protection).");
  await check.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(check).toBeHidden();
  const rolled = page.locator(".check-line").last();
  await expect(rolled).toContainText("Sam Calloway, Constitution saving throw against medium (13): d20 rolled 12 plus 3, total 15. Succeeded.");
  await expect(rolled).toContainText("Aura of Protection: +3.");

  // The Attack panel says from which number a hit is a Critical Hit.
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const attack = page.getByRole("form", { name: "Attack" });
  await expect(attack.locator("[data-attack-plan]")).toContainText("Improved Critical: a 19 or 20 on the die that hits is a Critical Hit.");
  await closeOver(page);

  // Evasion: Burning Hands asks a Dexterity saving throw for half. Sarah rolls 12 against 15 and fails, and takes half of 9.
  const path = `/api/worlds/${worldId}/stories/${storyId}`;
  await json(await request.post(`${path}/book/cast`, { data: { personId: id("Sam Calloway"), spell: "Burning Hands", targets: [id("Sarah")] } }));
  await page.reload();
  await finished(page);
  const cast = bookLines(page).last();
  await expect(cast).toContainText("Sam Calloway casts Burning Hands at Sarah.");
  await expect(cast).toContainText("Sarah: Evasion: half the damage on a failure.");
  const now = (await json<PlayState>(await request.get(path))).rulebook!;
  expect(now.standing!.find((x) => x.name === "Sarah")!.standing.hp).toBe(36);
});
