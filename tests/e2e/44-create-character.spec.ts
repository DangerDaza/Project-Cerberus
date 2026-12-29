import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import { subclassFile, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { backgroundFile } from "../../src/shared/rulebook-background.ts";
import { lamplighter } from "../helpers/background.ts";
import { inkWitness } from "../helpers/subclass.ts";
import { json, makeFrom, makerPage, openSheet, openStory, quickStart, openPerson } from "./helpers.ts";

// Making a character on pages of their own, one at a time. Every option says
// what it does before it is chosen, choosing one opens and closes nothing,
// and the screen never moves by itself but to the top of a new page. Walked
// on a computer's screen and on two phones.

/** With PICTURES set to a folder, each page is also drawn there. */
const PICTURES = process.env["PICTURES"];
async function picture(page: Page, name: string): Promise<void> {
  if (!PICTURES) return;
  mkdirSync(PICTURES, { recursive: true });
  await page.screenshot({ path: `${PICTURES}/${name}.png` });
}

const SIZES = [
  { name: "a computer", width: 1440, height: 900, touch: false },
  { name: "a phone", width: 390, height: 844, touch: true },
  { name: "a narrow phone", width: 360, height: 640, touch: true },
] as const;

/** Something made up for the test: a Warlock's subclass of the world's own. */
const lanternKeeper: OwnSubclass = { ...inkWitness, id: "lantern-keeper", name: "Lantern Keeper", about: "Their patron is a light nobody else can see." };

async function begin(page: Page, request: APIRequestContext, subclasses: OwnSubclass[] = []): Promise<{ worldId: string; sam: number }> {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  if (subclasses.length > 0)
    await json(await request.post(`/api/worlds/${worldId}/rulebook/subclasses`, { data: { files: subclasses.map((s) => ({ name: `${s.id}.json`, text: subclassFile(s) })) } }));
  await page.goto(`/#/world/${worldId}/people`);
  await openPerson(page, worldId, "Sam Calloway", "Attributes");
  await page.locator("[data-person-class-open]").click();
  return { worldId, sam: world.people.find((p) => p.name === "Sam Calloway")!.id };
}

const scrolled = (maker: Locator): Promise<number> => maker.evaluate((el) => el.closest("dialog")!.scrollTop);

/** Ticks or picks something, and holds that nothing on the screen moved, opened or closed for it. */
async function still(maker: Locator, box: Locator): Promise<void> {
  // Brought to the middle first, clear of the foot, so that the test itself has nothing to scroll.
  await box.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const folds = () => maker.locator("details[open], [data-read-whole]").count();
  const before = { y: (await box.boundingBox())!.y, folds: await folds() };
  await box.check();
  await expect(box).toBeChecked();
  // Long enough for a late scroll or a list that closes behind the last choice.
  await maker.page().waitForTimeout(120);
  expect(Math.abs((await box.boundingBox())!.y - before.y)).toBeLessThan(2);
  expect(await folds()).toBe(before.folds);
}

/** Every option on the page says what it is, nothing is wider than the screen, and a finger can hit what is there to press. */
async function reads(page: Page, maker: Locator, touch: boolean): Promise<void> {
  const bare = await maker.evaluate((el) =>
    [...el.querySelectorAll(".option, .class-pick, .spell-pick")]
      .filter((o) => (o.closest(".option") ?? o).textContent!.trim().length < (o.querySelector(".pick-name")?.textContent ?? "").trim().length + 10 && !(o.closest(".option") ?? o).querySelector(".field-hint"))
      .map((o) => o.textContent!.trim()),
  );
  expect(bare, "options with no words").toEqual([]);
  const wide = await maker.evaluate((el) => {
    const dialog = el.closest("dialog")!;
    if (dialog.scrollWidth <= dialog.clientWidth) return [];
    return [...el.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > dialog.clientWidth).map((x) => `${x.className} ${x.textContent!.slice(0, 40)}`);
  });
  expect(wide, "wider than the screen").toEqual([]);
  if (!touch) return;
  const small = await maker.evaluate((el) =>
    [...el.querySelectorAll<HTMLElement>("button, select, input:not([type=radio]):not([type=checkbox]), label.pick, summary")]
      .filter((b) => b.offsetParent !== null && b.getBoundingClientRect().height < 43.5)
      .map((b) => `${b.tagName} ${b.textContent!.slice(0, 30)} ${b.getBoundingClientRect().height}`),
  );
  expect(small, "too small for a finger").toEqual([]);
  await expect(page.locator("[data-create-next], [data-maker-save]").first()).toBeVisible();
}

for (const size of SIZES) {
  test.describe(`on ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch, isMobile: size.touch, ...(PICTURES ? { deviceScaleFactor: 2 } : {}) });
    const tag = `${size.width}`;

    test("a level 1 Fighter is made page by page and saved", async ({ page, request }) => {
      test.setTimeout(45_000);
      const { worldId, sam } = await begin(page, request);
      const maker = page.locator("[data-maker]");
      const next = maker.locator("[data-create-next]");
      const on = (id: string): Locator => maker.locator(`[data-maker-step="${id}"]`);

      // The race comes first. What each is can be read before one is chosen, in short and in full.
      await expect(on("race")).toBeVisible();
      await expect(next).toBeDisabled();
      await reads(page, maker, size.touch);
      await picture(page, `${tag}-1-race`);
      const elf = on("race").locator('[data-option="Elf"]');
      await elf.getByRole("button", { name: /Every trait in full/ }).click();
      await expect(elf.locator("[data-read-whole]")).toContainText("Fey Ancestry.");
      await expect(on("race").getByRole("radio", { checked: true })).toHaveCount(0);
      await still(maker, on("race").getByRole("radio", { name: /^Human/ }));
      // What was opened to read stays open.
      await expect(elf.locator("[data-read-whole]")).toBeVisible();

      // Another page starts at its top.
      await next.click();
      await expect(on("born")).toBeVisible();
      expect(await scrolled(maker)).toBe(0);
      await reads(page, maker, size.touch);
      await still(maker, on("born").locator('[data-pick="size"] [data-pick-option="medium"] input'));
      await still(maker, on("born").locator('[data-pick="feat"] [data-pick-option="alert"] input'));
      await next.click();

      await reads(page, maker, size.touch);
      await picture(page, `${tag}-2-class`);
      await still(maker, on("class").getByRole("radio", { name: /^Fighter/ }));
      await next.click();
      await reads(page, maker, size.touch);
      await picture(page, `${tag}-3-background`);
      await still(maker, on("background").getByRole("radio", { name: /^Soldier/ }));
      await next.click();

      await expect(maker.locator('[data-maker-score="str"]')).toHaveValue("15");
      await still(maker, maker.locator('[data-maker-raise="2-1"]'));
      await maker.locator("[data-maker-raise-two]").selectOption("str");
      await maker.locator("[data-maker-raise-one]").selectOption("con");
      await reads(page, maker, size.touch);
      await picture(page, `${tag}-4-scores`);
      await next.click();

      await reads(page, maker, size.touch);
      await picture(page, `${tag}-5-skills`);
      await still(maker, maker.locator('[data-maker-skill="perception"]'));
      await still(maker, maker.locator('[data-maker-skill="survival"]'));
      await expect(maker.locator('[data-maker-skill="history"]')).toBeDisabled();
      await still(maker, maker.locator('[data-maker-species-skill="stealth"]'));
      await still(maker, maker.locator('[data-maker-tool="background-dice"]'));
      await expect(maker.locator("[data-create-left]")).toHaveText("Done here.");
      await next.click();

      await still(maker, on("options").locator('[data-pick="style"] [data-pick-option="defense"] input'));
      await reads(page, maker, size.touch);
      await next.click();
      await expect(on("gear")).toBeVisible();
      await expect(on("gear").locator('[data-gear-thing]', { hasText: "Dungeoneer" }).first()).toContainText("Caltrops");
      await expect(on("gear").getByText("Chain Mail").first()).toBeVisible();
      await reads(page, maker, size.touch);
      await picture(page, `${tag}-7-gear`);
      await still(maker, maker.locator('[data-maker-equipment="class-A"]'));
      await still(maker, maker.locator('[data-maker-equipment="background-A"]'));
      await next.click();

      // The last page names what is still open, and leads to it.
      await expect(maker.locator("[data-maker-open] li")).toHaveText(["Weapon Mastery: 3 more to choose."]);
      await reads(page, maker, size.touch);
      await picture(page, `${tag}-8-check`);
      await maker.locator('[data-create-open="options"]').click();
      await expect(on("options")).toBeVisible();
      await makerPage(maker, "check");
      await expect(maker.locator("[data-maker-vitals]")).toHaveText("Armor Class 17, Hit Points 12, Initiative +4, Proficiency Bonus +2.");
      await maker.locator("[data-maker-save]").click();
      await expect(page.getByRole("dialog", { name: "Sam Calloway's sheet" })).toHaveCount(0);
      const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
      expect(view.sheets[sam]).toMatchObject({ scores: { str: 17, dex: 14, con: 14 }, character: { cls: "class:fighter", level: 1, species: "species:human", born: { size: "medium", feat: "alert" } } });
    });

    test("a level 3 Warlock with a subclass of the world's own and the Pact of the Tome", async ({ page, request }) => {
      test.setTimeout(45_000);
      const { worldId, sam } = await begin(page, request, [lanternKeeper]);
      const maker = page.locator("[data-maker]");
      const next = maker.locator("[data-create-next]");
      await maker.getByRole("radio", { name: /^Tiefling/ }).check();
      await next.click();
      await maker.locator('[data-pick="lineage"] input').first().check();
      await makerPage(maker, "class");
      await maker.locator("[data-create-level]").selectOption("3");
      await maker.getByRole("radio", { name: /^Warlock/ }).check();
      await next.click();
      await maker.getByRole("radio", { name: /^Acolyte/ }).check();

      // The world's own subclass stands beside the book's, with what it gives in full before it is taken.
      const sub = await makerPage(maker, "subclass");
      const own = sub.locator('[data-option="Lantern Keeper"]');
      await expect(own).toContainText("Their patron is a light nobody else can see.");
      await expect(own.locator("[data-own-subclass-features] li").first()).toBeVisible();
      await expect(sub.locator('[data-option="Fiend Patron"]')).toContainText("Temporary Hit Points");
      await reads(page, maker, size.touch);
      await picture(page, `${tag}-6-subclass`);
      await still(maker, sub.locator('[data-maker-subclass="lantern-keeper"]'));

      // The invocations: every one is told, and the last tick shuts nothing.
      const step = await makerPage(maker, "options");
      const invocations = step.locator('[data-pick="invocations"]');
      await picture(page, `${tag}-6-options`);
      await reads(page, maker, size.touch);
      const tick = (id: string): Locator => invocations.locator(`[data-pick-option="${id}"] input`);
      await invocations.getByRole("button", { name: "All of it: Devil's Sight" }).click();
      await expect(invocations.locator("[data-read-whole]")).toContainText("120 feet");
      for (const id of ["devils-sight", "armor-of-shadows", "pact-of-the-tome"]) await still(maker, tick(id));
      await expect(tick("misty-visions")).toBeVisible();
      await expect(tick("misty-visions")).toBeDisabled();
      // The book it gives asks for its own spells, each with what it does.
      const tome = step.locator('[data-pick="tome-cantrips"]');
      await expect(tome.locator('[data-pick-option="spell:mending"]')).toContainText("repairs a single break");
      await still(maker, tome.locator('[data-pick-option="spell:mending"] input'));

      const spells = await makerPage(maker, "spells");
      await expect(spells.locator('[data-spell-about="Eldritch Blast"]')).toContainText("beam");
      await reads(page, maker, size.touch);
      await picture(page, `${tag}-7-spells`);
      await still(maker, maker.locator('[data-maker-spell="Eldritch Blast"]'));

      // Closed half-way, it is all still there, and Save on the sheet puts it on.
      await page.getByRole("dialog", { name: "Make Sam Calloway" }).getByRole("button", { name: "Close" }).click();
      const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
      await expect(sheet.locator("[data-maker-begun]")).toContainText("a level 3 Warlock, Acolyte, Tiefling");
      await sheet.locator("[data-maker-open-steps]").click();
      await expect(maker.locator('[data-maker-step="spells"]')).toBeVisible();
      await expect(maker.locator('[data-maker-spell="Eldritch Blast"]')).toBeChecked();
      await makerPage(maker, "check");
      await maker.locator("[data-maker-save]").click();
      await expect(page.getByRole("dialog", { name: "Sam Calloway's sheet" })).toHaveCount(0);
      const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
      expect(view.sheets[sam]).toMatchObject({ character: { cls: "class:warlock", level: 3, path: { id: "lantern-keeper" }, choices: { picks: { invocations: ["devils-sight", "armor-of-shadows", "pact-of-the-tome"] } } } });
    });
  });
}

test("a phone's Back goes to the page before, and what was chosen outlives the sheet being closed", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const maker = await makeFrom(sheet, { cls: "Fighter", level: "2", background: "Soldier", species: "Dwarf" });
  await page.goBack();
  await expect(maker.locator('[data-maker-step="background"]')).toBeVisible();
  await page.goBack();
  await expect(maker.locator('[data-maker-step="class"]')).toBeVisible();
  await maker.getByRole("button", { name: /^Next: / }).click();
  await expect(maker.locator('[data-maker-step="background"]')).toBeVisible();

  // Escape closes the pages, a second one the sheet: opened again, they are where they were left.
  const at = page.url();
  await page.keyboard.press("Escape");
  await expect(maker).toHaveCount(0);
  await expect(sheet).toBeVisible();
  expect(page.url()).toBe(at);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  const again = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await expect(again.locator('[data-maker-step="background"]')).toBeVisible();
  await expect(again.getByRole("radio", { name: /^Soldier/ })).toBeChecked();
  // Back from the first page left leaves the pages, and never the app's own page under them.
  await page.goBack();
  await expect(again.locator("[data-maker]")).toHaveCount(0);
  await expect(again).toBeVisible();
  await again.locator("[data-maker-anew]").click();
  await expect(again.locator('[data-maker-step="race"]')).toBeVisible();
  await expect(again.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("the world's own backgrounds stand beside the book's four, told as fully, and their feat has a page", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.post(`/api/worlds/${worldId}/rulebook/backgrounds`, { data: { files: [{ name: "a.json", text: backgroundFile(lamplighter) }] } }));
  await page.reload();
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const maker = await makeFrom(sheet, { cls: "Fighter", level: "1", background: "Lamplighter", species: "Orc" });
  const step = await makerPage(maker, "background");
  await expect(step.getByRole("radio")).toHaveCount(5);
  await expect(step.locator("[data-create-own-backgrounds]")).toHaveText("Of this world");
  // What it is and what its feat gives are told before it is chosen, as they are for the book's.
  for (const words of ["They lit the quay every dusk.", "Strength, Constitution, Charisma", "Steady Flame", "Two instruments, and a song that gives heart."]) await expect(step).toContainText(words);
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-open]")).toContainText("Steady Flame, from being a Lamplighter");
  const feat = await makerPage(maker, "feats");
  await feat.locator('[data-pick-option="lute"] input').check();
  await feat.locator('[data-pick-option="drum"] input').check();
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-open]")).not.toContainText("Steady Flame");
});

test("a sheet filled in quickly leads to the pages for what it leaves open", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const start = await quickStart(sheet);
  const box = (label: string): Locator => start.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("select");
  await box("Class").selectOption({ label: "Wizard" });
  await box("Background").selectOption({ label: "Sage" });
  await box("Species").selectOption({ label: "Orc" });
  await start.getByRole("button", { name: "Fill the sheet" }).click();
  await sheet.locator("[data-sheet-to-pages]").click();
  const maker = sheet.locator("[data-maker]");
  await expect(maker.getByRole("radio", { name: /^Orc/ })).toBeChecked();
  const spells = await makerPage(maker, "spells");
  await spells.locator('[data-maker-spell="Fire Bolt"]').check();
  await expect(spells.locator("[data-maker-cantrips]")).toHaveText("1 of 3 chosen.");
});
