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

test("an attack is rolled against Armor Class, and a hit takes its damage off the target", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));

  // A sheet's attacks: from a stat block, from the book's weapons, and by hand.
  await page.goto(`/#/world/${worldId}/rulebook`);
  await expect(page.locator('[data-attacks-of="Sam Calloway"]')).toHaveText("Attacks: Unarmed Strike.");
  await page.locator('[data-sheet-of="Nine Coins"]').click();
  const hers = page.getByRole("dialog", { name: "Nine Coins's sheet" });
  await field(hers, "Take the numbers from the rule book").fill("Skeleton");
  await hers.getByRole("button", { name: /^Skeleton/ }).first().click();
  await expect(hers.locator('[data-attack-of="Shortsword"]')).toContainText("Shortsword: +5 to hit, reach 5 ft. 1d6 + 3 Piercing.");
  await expect(hers.locator('[data-attack-of="Shortbow"]')).toContainText("Shortbow: +5 to hit, range 80/320 ft. 1d6 + 3 Piercing.");
  await hers.getByRole("button", { name: "Save" }).click();
  await expect(hers).toBeHidden();
  await expect(page.locator('[data-attacks-of="Nine Coins"]')).toHaveText("Attacks: Shortsword, Shortbow, Unarmed Strike.");

  await page.locator('[data-sheet-of="Sam Calloway"]').click();
  const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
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
  expect(view.sheets[id("Nine Coins")]!.attacks!.map((a) => a.name)).toEqual(["Shortsword", "Shortbow"]);

  // In the story: the panel says what the roll will be before it is made. The d20 falls 12 and every damage die 3.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const form = page.getByRole("form", { name: "Attack" });
  await expect(field(form, "Who attacks")).toHaveValue(String(id("Sam Calloway")));
  await expect(field(form, "Whom")).toHaveValue(String(id("Nine Coins")));
  await expect(form.locator("[data-attack-plan]")).toContainText("d20 +5 against Armor Class 14. A hit deals 1d8 + 3 Slashing.");
  await form.getByRole("button", { name: "Roll the attack" }).click();
  const line = bookLines(page).last();
  await expect(line).toHaveAttribute("data-attack", "hit");
  await expect(line).toContainText(
    "Attack roll for Sam Calloway against Nine Coins, with Longsword: d20 rolled 12, plus 5, total 17 against Armor Class 14. It hits. Nine Coins takes Slashing damage: a hard hurt. Nine Coins is now hurt.",
  );
  await expect(line.locator(".book-numbers")).toHaveText("Damage: 1d8 + 3 Slashing: 3 + 3 = 6. 6 damage. 7 of 13 Hit Points.");

  // Behind three-quarters cover the same roll misses, and nothing is taken off.
  await field(form, "Cover the target has").selectOption("three-quarters");
  await expect(form.locator("[data-attack-plan]")).toContainText("against Armor Class 19");
  await expect(form.locator("[data-attack-plan]")).toContainText("Three-quarters cover: 5 more Armor Class.");
  await form.getByRole("button", { name: "Roll the attack" }).click();
  await expect(bookLines(page).last()).toHaveAttribute("data-attack", "miss");
  await expect(bookLines(page).last()).toContainText("total 17 against Armor Class 19. It misses.");
  await expect(bookLines(page).last().locator(".book-numbers")).toHaveCount(0);
  await field(form, "Cover the target has").selectOption("none");

  // She shoots back from beside him: two dice, the lower.
  await field(form, "Who attacks").selectOption({ label: "Nine Coins" });
  await field(form, "With").selectOption({ label: "Shortbow (+5, 1d6 + 3 Piercing)" });
  await expect(form.locator("[data-attack-plan]")).toContainText("d20 +5 against Armor Class 15");
  await form.getByLabel("Within 5 feet of the target").check();
  await expect(form.locator("[data-attack-plan]")).toContainText("The lower of two d20");
  await expect(form.locator("[data-attack-plan]")).toContainText("A ranged attack with an enemy within 5 feet: Disadvantage.");
  await form.getByRole("button", { name: "Roll the attack" }).click();
  await expect(bookLines(page).last()).toContainText(
    "Attack roll for Nine Coins against Sam Calloway, with Shortbow: d20 rolled 12 (the lower of 12 and 12), plus 5, total 17 against Armor Class 15. It hits. Sam Calloway takes Piercing damage: a hard hurt. Sam Calloway is now hurt.",
  );
  await expect(bookLines(page).last().locator(".book-numbers")).toHaveText("Damage: 1d6 + 3 Piercing: 3 + 3 = 6. 6 damage. 18 of 24 Hit Points.");
  await expect(bookLines(page).last().locator(".book-because")).toHaveText("A ranged attack with an enemy within 5 feet: Disadvantage.");
  await form.getByRole("button", { name: "Close" }).click();
  await expect(form).toBeHidden();

  // Hit Points follow from the attacks, and from nothing else.
  await hpButton(page).click();
  await expect(standing(page, "Sam Calloway")).toContainText("18 of 24");
  await expect(standing(page, "Nine Coins")).toContainText("7 of 13");
  await page.getByRole("form", { name: "Hit Points" }).getByRole("button", { name: "Close" }).click();

  // The narrator is sent every attack as it fell, and no number of Hit Points.
  await say(page, "I circle to her left.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("<dice>Attack roll for Sam Calloway against Nine Coins, with Longsword: d20 rolled 12, plus 5, total 17 against Armor Class 14. It hits.");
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
    await request.put(`/api/worlds/${worldId}/people/${id("Nine Coins")}/sheet`, {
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
  await expect(form.getByLabel("Side of Nine Coins")).toHaveValue("against");
  await form.locator('[data-fight-setup="Nine Coins"]').getByRole("checkbox").first().uncheck();
  await expect(form.getByRole("button", { name: "Roll Initiative" })).toBeDisabled();
  await form.locator('[data-fight-setup="Nine Coins"]').getByRole("checkbox").first().check();
  await form.getByLabel("Nine Coins is surprised").check();
  await form.getByRole("button", { name: "Roll Initiative" }).click();

  // The d20 falls 12 for everyone: she has 15 even with the lower of two dice, he has 13.
  const start = bookLines(page).last();
  await expect(start).toHaveAttribute("data-fight", "start");
  await expect(start).toContainText("A fight begins. They act in this order: Nine Coins, then Sam Calloway. Round 1. It is Nine Coins's turn.");
  await expect(start.locator(".book-numbers")).toHaveText("Initiative. Nine Coins: d20 12 (the lower of 12 and 12) + 3 = 15; Sam Calloway: d20 12 + 1 = 13.");
  await expect(start.locator(".book-because")).toHaveText("Nine Coins: Surprised: Disadvantage.");
  await expect(page.locator("[data-fight-now]")).toHaveText("Fight, round 1. Nine Coins's turn.");
  await expect(form.locator("[data-fight-round]")).toHaveText("Round 1");
  await expect(form.locator('[data-fighter="Nine Coins"]')).toHaveAttribute("data-turn", "true");
  await expect(form.locator('[data-fighter="Nine Coins"]')).toContainText("Against you. Initiative 15. Unhurt.");
  await expect(form.locator('[data-fighter="Sam Calloway"]')).not.toHaveAttribute("data-turn", "true");

  // The app plays her turn: her first attack at him, and the turn passes.
  await form.getByRole("button", { name: "Play their turn" }).click();
  await expect(bookLines(page).last()).toHaveText("It is Sam Calloway's turn.");
  await expect(bookLines(page).nth(-2)).toContainText(
    "Attack roll for Nine Coins against Sam Calloway, with Shortsword: d20 rolled 12, plus 5, total 17 against Armor Class 15. It hits. Sam Calloway takes Piercing damage: a hard hurt. Sam Calloway is now hurt.",
  );
  await expect(page.locator("[data-fight-now]")).toHaveText("Fight, round 1. Sam Calloway's turn.");
  await expect(form.locator('[data-fighter="Sam Calloway"]')).toHaveAttribute("data-turn", "true");
  await expect(form.locator('[data-fighter="Sam Calloway"]')).toContainText("With you. Initiative 13. Hurt.");
  // Your own character is never played for you.
  await expect(form.getByRole("button", { name: "Play their turn" })).toHaveCount(0);

  // Your turn: the Attack panel opens on you, aimed at her.
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const attack = page.getByRole("form", { name: "Attack" });
  await expect(field(attack, "Who attacks")).toHaveValue(String(id("Sam Calloway")));
  await expect(field(attack, "Whom")).toHaveValue(String(id("Nine Coins")));
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  await expect(bookLines(page).last()).toContainText("It hits. Nine Coins takes Slashing damage: a hard hurt. Nine Coins is now hurt.");
  await fightButton.click();
  await expect(form.locator('[data-fighter="Nine Coins"]')).toContainText("Against you. Initiative 15. Hurt.");
  await form.getByRole("button", { name: "End your turn" }).click();
  await expect(bookLines(page).last()).toHaveText("Round 2 begins. It is Nine Coins's turn.");
  await expect(form.locator("[data-fight-round]")).toHaveText("Round 2");

  // The narrator is told the round, the order and whose turn it is, and no roll or Hit Point.
  await say(page, "I back toward the door.");
  const sent = await lastPrompt(request, worldId, storyId);
  expect(sent).toContain("<fight>\nA fight is on, round 2. They act in this order, one turn each in a round: Nine Coins, then Sam Calloway. It is Nine Coins's turn now.\n</fight>");
  expect(sent).toContain("A fight\nWhen a fight is on, a block named <fight> before your reply gives the round");
  expect(sent).toContain("<dice>Round 2 begins. It is Nine Coins's turn.</dice>");
  expect(sent).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+|Initiative/);

  // She yields. With two in it, that ends the fight, and another can begin.
  await form.getByRole("button", { name: "Nine Coins is out of the fight" }).click();
  await expect(bookLines(page).last()).toHaveText("Nine Coins is out of the fight. The fight is over.");
  await expect(page.locator("[data-fight-now]")).toHaveCount(0);
  await expect(form.getByRole("button", { name: "Roll Initiative" })).toBeVisible();
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  expect(state.rulebook?.fight).toBeNull();
});
