import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { atRest, finished, json, openRoll, openSheet, openStory, openPerson } from "./helpers.ts";

// The rule book: the armour and Shield a character wears are kept on their
// sheet, and the app counts by itself what they cost (docs/rulebook.md R71).
// A Wizard puts Chain Mail on, at a desk and on a phone.
//
// The test server's d20 always comes up 12.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

const UNTRAINED = "They lack training with it: Disadvantage on every roll made with Strength or Dexterity, and no spells.";
const SLOWER = "Chain Mail asks for Strength 13: their Speed is 10 feet less in it.";

/** Sam is a level 1 Wizard with a Strength of 10, in a world played the Full way. */
async function ready(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  const scores = { str: 10, dex: 14, con: 12, int: 16, wis: 10, cha: 10 };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, {
      data: {
        scores,
        proficiency: 2,
        vitals: { hpMax: 7, ac: 12, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: false },
        character: { cls: "class:wizard", level: 1, species: null, background: null, choices: { method: "own", scores, subclass: false } },
      },
    }),
  );
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. */
async function wears(page: Page, at: { worldId: string; storyId: number }, press: (at: Locator) => Promise<void>): Promise<void> {
  const { worldId, storyId } = at;
  await page.goto(`/#/world/${worldId}/people`);
  await openPerson(page, worldId, "Sam Calloway", "Attributes");
  await expect(page.locator('[data-vitals-of="Sam Calloway"]')).toHaveText("Hit Points 7, Armor Class 12, speed 30 feet, Initiative +2.");
  await expect(page.locator('[data-worn-of="Sam Calloway"]')).toHaveCount(0);

  // The sheet says what Chain Mail would do to a Wizard before anything is kept.
  let sheet = await openSheet(page, worldId, "Sam Calloway");
  const helper = sheet.locator("[data-sheet-from-armor]");
  await expect(helper.locator("[data-sheet-worn]")).toHaveText("Work Armor Class out from what they wear");
  await press(helper.locator(":scope > summary"));
  await field(helper, "Armour").selectOption({ label: "Chain Mail (16)" });
  await expect(helper.locator("[data-armor-follows] li")).toHaveText(["Chain Mail: 16.", UNTRAINED, "Disadvantage on Dexterity (Stealth) checks.", SLOWER]);
  await press(helper.getByLabel("A Shield (+2)"));
  await expect(helper.locator("[data-armor-follows] li")).toHaveText(["Chain Mail: 16.", "A Shield adds nothing without training with it.", UNTRAINED, "Disadvantage on Dexterity (Stealth) checks.", SLOWER]);
  await expect(helper.locator("[data-use-armor]")).toHaveText("Use Armor Class 16");
  await press(helper.locator("[data-use-armor]"));
  await expect(field(sheet, "Armor Class")).toHaveValue("16");
  await expect(helper.locator("[data-sheet-worn]")).toHaveText("They wear Chain Mail and a Shield");
  await press(sheet.getByRole("button", { name: "Save" }));
  await expect(sheet).toBeHidden();

  // Their line says what they wear and what it costs, and the Speed a fight counts is 10 feet less.
  await expect(page.locator('[data-vitals-of="Sam Calloway"]')).toHaveText("Hit Points 7, Armor Class 16, speed 20 feet, Initiative +2.");
  await expect(page.locator('[data-worn-of="Sam Calloway"]')).toHaveText(`Wears Chain Mail and a Shield. ${UNTRAINED} Disadvantage on Dexterity (Stealth) checks. ${SLOWER}`);

  // The Speed on the sheet is still its own: the 10 feet are never saved into it.
  sheet = await openSheet(page, worldId, "Sam Calloway");
  await expect(field(sheet, "Speed, in feet")).toHaveValue("30");
  await expect(sheet.locator("[data-sheet-worn]")).toHaveText("They wear Chain Mail and a Shield");
  await press(sheet.getByRole("button", { name: "Cancel" }));
  await atRest(page);

  // In the story, a Dexterity (Stealth) check has Disadvantage, and says why.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await openRoll(page);
  const form = page.getByRole("form", { name: "Roll a check" });
  await field(form, "Skill").selectOption("stealth");
  await expect(field(form, "Ability")).toHaveValue("dex");
  await expect(form.locator("[data-check-plan]")).toContainText("The lower of two d20");
  await expect(form.locator("[data-check-plan]")).toContainText("Chain Mail without training with Heavy armor: Disadvantage on every roll made with Strength or Dexterity.");
  await expect(form.locator("[data-check-plan]")).toContainText("Chain Mail: Disadvantage on Dexterity (Stealth) checks.");
  // A check with another ability is their own.
  await field(form, "Skill").selectOption("arcana");
  await expect(form.locator("[data-check-plan]")).not.toContainText("Chain Mail");
  await field(form, "Skill").selectOption("stealth");
  await press(form.getByRole("button", { name: "Roll", exact: true }));
  await expect(form).toBeHidden();
  await expect(page.locator(".check-line").last()).toContainText("the lower of 12 and 12");
  await expect(page.locator(".check-line").last()).toContainText("Chain Mail: Disadvantage on Dexterity (Stealth) checks.");

  // What they wear is taken off the sheet again, and with it everything it cost.
  sheet = await openSheet(page, worldId, "Sam Calloway");
  await press(sheet.locator("[data-sheet-from-armor] > summary"));
  await press(sheet.locator("[data-forget-armor]"));
  await expect(sheet.locator("[data-sheet-worn]")).toHaveText("Work Armor Class out from what they wear");
  await press(sheet.getByRole("button", { name: "Save" }));
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-vitals-of="Sam Calloway"]')).toHaveText("Hit Points 7, Armor Class 16, speed 30 feet, Initiative +2.");
  await expect(page.locator('[data-worn-of="Sam Calloway"]')).toHaveCount(0);
}

test("a sheet keeps the armour and Shield someone wears, and the app counts what they cost", async ({ page, request }) => {
  const at = await ready(page, request);
  await wears(page, at, (el) => el.click());
});

test("on a phone what they wear is chosen with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await ready(page, request);
  await wears(page, at, async (el) => {
    if ((await el.getAttribute("data-use-armor")) !== null || (await el.getAttribute("data-forget-armor")) !== null) {
      const box = (await el.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    await el.tap();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});
