import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { byHand, json, openSheet, openStory, quickStart, openPerson } from "./helpers.ts";

// Choosing a sheet's spells by hand. It was a box with the browser's own list
// of suggestions under it: 339 names with nothing beside them, in a pop-up the
// app's window would not scroll. Now it is a page of its own: every spell of
// the rule book by spell level, each with what it does, and one too high for
// the person cannot be chosen.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

/** A world played the Full way, with Sam Calloway a level 1 caster: two level 1 spell slots and no spells yet. */
async function levelOneCaster(page: Page, request: APIRequestContext): Promise<{ worldId: string; sam: number }> {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: { casting: { ability: "int", level: 1, slots: [2, 0, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [] } },
    }),
  );
  return { worldId, sam };
}

const chooserOf = (page: Page): Locator => page.getByRole("dialog", { name: "Choose spells" });
const row = (chooser: Locator, name: string): Locator => chooser.locator(`[data-spell-row="${name}"]`);

test("a sheet's spells are chosen from a list that scrolls: by spell level, each with what it does, and none too high for them", async ({ page, request }) => {
  const { worldId, sam } = await levelOneCaster(page, request);
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  const casting = sheet.locator("[data-sheet-casting]");

  // The box and its pop-up of names are gone; one button opens the list.
  await expect(sheet.locator("datalist")).toHaveCount(0);
  await expect(field(casting, "Add a spell")).toHaveCount(0);
  await casting.locator("[data-spell-choose]").click();
  const chooser = chooserOf(page);
  await expect(chooser.locator("[data-spell-count]")).toHaveText("All 339 spells of the rule book, by spell level. 0 on the sheet.");

  // By spell level, cantrips first, and by name within a level.
  expect(await chooser.locator("[data-spell-level]").evaluateAll((all) => all.map((el) => el.getAttribute("data-spell-level")))).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
  await expect(chooser.locator('[data-spell-level="0"] h3')).toHaveText("Cantrips 27");
  await expect(chooser.locator('[data-spell-level="9"] h3')).toHaveText("Level 9 16");
  const ones = await chooser.locator('[data-spell-level="1"] [data-spell-row]').evaluateAll((all) => all.map((el) => el.getAttribute("data-spell-row")!));
  expect(ones).toHaveLength(57);
  expect(ones).toEqual([...ones].sort((a, b) => a.localeCompare(b)));

  // Each spell has its name, what it is, and what the book says it does.
  await expect(row(chooser, "Magic Missile").locator(".spell-row-name")).toHaveText("Magic Missile");
  await expect(row(chooser, "Magic Missile").locator("[data-spell-facts]")).toHaveText("Evocation. Action; 120 feet; Instantaneous. Sorcerer, Wizard.");
  await expect(row(chooser, "Magic Missile").locator("[data-spell-about]")).toContainText("You create three glowing darts of magical force.");
  await expect(row(chooser, "Fireball").locator("[data-spell-about]")).toContainText("Each creature in a 20-foot-radius Sphere centered on that point makes a Dexterity saving throw");
  await expect(chooser.locator("[data-rule-credit]").last()).toContainText("System Reference Document 5.2.1");

  // It scrolls: the list is many screens long, the wheel moves it, and its last spell can be reached.
  const before = await chooser.evaluate((d) => ({ long: d.scrollHeight / d.clientHeight, top: d.scrollTop }));
  expect(before.long).toBeGreaterThan(10);
  expect(before.top).toBe(0);
  await row(chooser, "Acid Splash").hover();
  await page.mouse.wheel(0, 2400);
  await expect.poll(() => chooser.evaluate((d) => d.scrollTop)).toBeGreaterThan(1000);
  await row(chooser, "Wish").scrollIntoViewIfNeeded();
  await expect(row(chooser, "Wish")).toBeInViewport();
  // On a wide screen what is shown stays in reach while the list goes by.
  await expect(field(chooser, "Find by name")).toBeInViewport();

  // A level 1 caster with two level 1 slots: level 1 can be chosen, and nothing above it. A level 9 spell is there to read only.
  await expect(chooser.locator("[data-spell-reach]")).toContainText("Their highest spell slot is level 1, so spells up to level 1 can be chosen.");
  await expect(chooser.locator('[data-spell-level="0"] [data-spell-why]')).toHaveCount(0);
  await expect(chooser.locator('[data-spell-level="1"] [data-spell-why]')).toHaveCount(0);
  await expect(chooser.locator('[data-spell-level="2"] [data-spell-why]')).toHaveText("Too high for them: it takes a level 2 spell slot or a higher one, and they have none. They are here to read.");
  await expect(chooser.locator('[data-spell-level="9"] [data-spell-why]')).toHaveText("Too high for them: it takes a level 9 spell slot, and they have none. They are here to read.");
  await expect(row(chooser, "Wish")).toHaveAttribute("data-locked", "");
  await expect(row(chooser, "Wish").locator("[data-spell-high]")).toHaveText("Too high for them");
  await expect(row(chooser, "Wish").getByRole("button", { name: "Add Wish" })).toHaveCount(0);
  await expect(chooser.locator("[data-spell-add]")).toHaveCount(27 + 57);
  await row(chooser, "Wish").getByRole("button", { name: "All of Wish" }).click();
  await expect(chooser.locator('[data-spell-words="Wish"]')).toContainText("The basic use of this spell is to duplicate any other spell of level 8 or lower.");
  await chooser.locator('[data-spell-words="Wish"] [data-spell-words-close]').click();
  await expect(chooser.locator("[data-spell-words]")).toHaveCount(0);

  // Found by part of its name. Enter in that box is not the sheet's Save.
  await field(chooser, "Find by name").fill("magic mis");
  await expect(chooser.locator("[data-spell-row]")).toHaveCount(1);
  await expect(chooser.locator("[data-spell-count]")).toHaveText("1 of the rule book's 339 spells, by spell level. 0 on the sheet.");
  await field(chooser, "Find by name").press("Enter");
  await expect(chooser).toBeVisible();
  await row(chooser, "Magic Missile").getByRole("button", { name: "Add Magic Missile" }).click();
  await expect(row(chooser, "Magic Missile").locator("[data-spell-on]")).toHaveText("On the sheet: with a spell slot");
  await expect(chooser.locator("[data-spell-count]")).toHaveText("1 of the rule book's 339 spells, by spell level. 1 on the sheet.");
  await field(chooser, "Find by name").fill("no such spell");
  await expect(chooser).toContainText("No spell of the rule book fits that.");
  await field(chooser, "Find by name").fill("");

  // One level alone, and one class's own list.
  await field(chooser, "Spell level").selectOption({ label: "Level 3" });
  await expect(chooser.locator("[data-spell-level]")).toHaveCount(1);
  await expect(chooser.locator("[data-spell-row]")).toHaveCount(42);
  await field(chooser, "Whose spells").selectOption({ label: "Wizard" });
  await expect(row(chooser, "Fireball")).toHaveCount(1);
  await field(chooser, "Whose spells").selectOption({ label: "Cleric" });
  await expect(row(chooser, "Fireball")).toHaveCount(0);
  await expect(row(chooser, "Revivify")).toHaveCount(1);
  await field(chooser, "Whose spells").selectOption({ label: "Every class" });

  // Cast by the day, a spell spends no slot: what a caster of their level casts by the book is the bar, and Fireball stays out of reach.
  await field(chooser, "Cast how often").selectOption({ label: "1 a day" });
  await expect(chooser.locator("[data-spell-reach]")).toContainText("1 a day, a spell spends no slot. A level 1 caster can be given spells up to level 1 this way");
  await expect(row(chooser, "Fireball").locator("[data-spell-high]")).toBeVisible();
  await expect(chooser.locator('[data-spell-level="3"] [data-spell-why]')).toHaveText("Too high for a level 1 caster. They are here to read.");

  // Escape closes this page only. The sheet under it has the spell, and nothing is saved yet.
  await page.keyboard.press("Escape");
  await expect(chooser).toBeHidden();
  await expect(sheet).toBeVisible();
  await expect(casting.locator('[data-spell="Magic Missile"]')).toContainText("Level 1. With a spell slot.");
  let view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[sam]!.casting!.spells).toEqual([]);

  // Give them a level 3 slot and Fireball can be chosen; taking one off works from the list too.
  await casting.getByLabel("Level 3 spell slots").fill("2");
  await casting.locator("[data-spell-choose]").click();
  await expect(chooser.locator("[data-spell-reach]")).toContainText("Their highest spell slot is level 3, so spells up to level 3 can be chosen.");
  await field(chooser, "Find by name").fill("fireball");
  await expect(chooser.locator("[data-spell-row]")).toHaveCount(2);
  await row(chooser, "Fireball").getByRole("button", { name: "Add Fireball" }).click();
  // Level 7 is still too high.
  await expect(row(chooser, "Delayed Blast Fireball").locator("[data-spell-high]")).toBeVisible();
  await field(chooser, "Find by name").fill("fire bolt");
  await row(chooser, "Fire Bolt").getByRole("button", { name: "Add Fire Bolt" }).click();
  await expect(row(chooser, "Fire Bolt").locator("[data-spell-on]")).toHaveText("On the sheet");
  await row(chooser, "Fire Bolt").getByRole("button", { name: "Take Fire Bolt off the sheet" }).click();
  await expect(row(chooser, "Fire Bolt").getByRole("button", { name: "Add Fire Bolt" })).toBeVisible();
  await chooser.getByRole("button", { name: "Done" }).click();
  await expect(chooser).toBeHidden();
  await expect(casting.locator("[data-spell]")).toHaveCount(2);

  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[sam]!.casting!.spells).toEqual([
    { name: "Magic Missile", per: 0, asLevel: 0 },
    { name: "Fireball", per: 0, asLevel: 0 },
  ]);
  expect(view.sheets[sam]!.casting!.slots).toEqual([2, 0, 2, 0, 0, 0, 0, 0, 0]);
});

test("someone made as a class is shown that class's own list first, and the others are one choice away", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await page.goto(`/#/world/${worldId}/people`);
  await openPerson(page, worldId, "Sam Calloway", "Attributes");
  await page.locator('[data-sheet-of="Sam Calloway"]').click();
  const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
  const start = await quickStart(sheet);
  await field(start, "Class").selectOption({ label: "Cleric" });
  await field(start, "Level").fill("1");
  await start.getByRole("button", { name: "Fill the sheet" }).click();
  await byHand(sheet);
  const casting = sheet.locator("[data-sheet-casting]");
  await casting.locator("[data-spell-choose]").click();
  const chooser = chooserOf(page);
  await expect(field(chooser, "Whose spells")).toHaveValue("Cleric");
  await expect(row(chooser, "Sacred Flame")).toHaveCount(1);
  await expect(row(chooser, "Fire Bolt")).toHaveCount(0);
  expect(await chooser.locator("[data-spell-row]").evaluateAll((all) => all.length)).toBeLessThan(339);
  await field(chooser, "Whose spells").selectOption({ label: "Every class" });
  await expect(row(chooser, "Fire Bolt")).toHaveCount(1);
  await expect(chooser.locator("[data-spell-count]")).toContainText("All 339 spells of the rule book");
});

test.describe("on a small touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the list fits a phone: nothing runs off the side, every button takes a finger, and it scrolls to its end", async ({ page, request }) => {
    const { worldId } = await levelOneCaster(page, request);
    const sheet = await openSheet(page, worldId, "Sam Calloway");
    const choose = sheet.locator("[data-sheet-casting] [data-spell-choose]");
    expect((await choose.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await choose.click();
    const chooser = chooserOf(page);
    await expect(row(chooser, "Wish")).toHaveCount(1);

    const found = await chooser.evaluate((el) => {
      const side = document.documentElement.clientWidth;
      const short: string[] = [];
      const over: string[] = [];
      let pressed = 0;
      for (const part of Array.from(el.querySelectorAll<HTMLElement>("button"))) {
        const box = part.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        pressed += 1;
        const words = (part.getAttribute("aria-label") ?? part.textContent ?? "").trim().slice(0, 40);
        if (box.height < 44) short.push(`${words}: ${Math.round(box.height)}`);
        if (box.left < -0.5 || box.right > side + 0.5) over.push(words);
      }
      const texts = Array.from(el.querySelectorAll<HTMLElement>(".spell-about, .spell-row-head, select, input")).filter((t) => t.getBoundingClientRect().right > side + 0.5).length;
      return { pressed, short, over, texts, wide: document.documentElement.scrollWidth - side, dialogWide: el.scrollWidth - el.clientWidth };
    });
    expect(found.pressed).toBeGreaterThan(400);
    expect(found.short).toEqual([]);
    expect(found.over).toEqual([]);
    expect(found.texts).toBe(0);
    expect(found.wide).toBeLessThanOrEqual(0);
    expect(found.dialogWide).toBeLessThanOrEqual(0);

    // Its end can be reached, and a spell is added with a finger.
    await row(chooser, "Wish").scrollIntoViewIfNeeded();
    await expect(row(chooser, "Wish")).toBeInViewport();
    expect(await chooser.evaluate((d) => d.scrollTop)).toBeGreaterThan(10_000);
    await row(chooser, "Shield").scrollIntoViewIfNeeded();
    await row(chooser, "Shield").getByRole("button", { name: "Add Shield" }).tap();
    await expect(row(chooser, "Shield").locator("[data-spell-on]")).toHaveText("On the sheet: with a spell slot");
  });
});
