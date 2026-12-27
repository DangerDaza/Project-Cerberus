import { expect, test, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { json, openSheet, openStory } from "./helpers.ts";

// The feats that come with a background and with a Warlock's invocation: asked in the steps and on the sheet, and
// held once they are saved.

const pick = (scope: Locator, ask: string, option: string) => scope.locator(`[data-pick="${ask}"] [data-pick-option="${option}"] input`);
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("a Sage made in the steps chooses the spells of their Magic Initiate, and they stay once saved", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const sam = (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people.find((p) => p.name === "Sam Calloway")!.id;
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const start = sheet.locator("[data-sheet-from-class]");
  const box = (label: string): Locator => start.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select");
  await box("Class").selectOption({ label: "Fighter" });
  await box("Level").fill("1");
  await box("Background").selectOption({ label: "Sage" });
  await box("Species").selectOption({ label: "Orc" });
  await start.getByRole("button", { name: "Make the choices step by step" }).click();
  const step = sheet.locator('[data-maker-step="feats"]');
  await expect(step).toContainText("Magic Initiate, from being a Sage");
  await expect(sheet.locator("[data-maker-open]")).toContainText("Magic Initiate, from being a Sage: Two cantrips.");
  // The list is the background's own, so it is not asked.
  await expect(step.locator('[data-pick="list"]')).toHaveCount(0);
  await pick(step, "spells", "Light").check();
  await pick(step, "spells", "Mage Hand").check();
  await pick(step, "spell", "Shield").check();
  await expect(sheet.locator("[data-maker-open]")).not.toContainText("Magic Initiate");
  await sheet.getByRole("button", { name: "Put it on the sheet" }).click();
  const fold = sheet.locator('[data-sheet-feat="background"]');
  await expect(fold.locator("[data-born-sum]")).toHaveText("Light, Mage Hand, Shield");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toBeHidden();
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[sam]!.character?.feats?.background).toMatchObject({ spells: ["Light", "Mage Hand"], spell: "Shield" });

  await page.reload();
  const again = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const held = again.locator('[data-sheet-feat="background"]');
  await held.locator("summary").first().click();
  await expect(held.locator('[data-pick="spell"] [data-pick-hold]')).toContainText("Those saved stay until they gain a level");
  await expect(pick(held, "spells", "Light")).toBeDisabled();
});

test.describe("on a small touch screen", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test("a Warlock with Lessons of the First Ones chooses the feat on the sheet", async ({ page, request }) => {
    const { worldId } = await openStory(page, request);
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    const sam = (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people.find((p) => p.name === "Sam Calloway")!.id;
    const scores = { str: 8, dex: 14, con: 12, int: 10, wis: 10, cha: 16 };
    const character = { cls: "class:warlock", level: 2, background: null, species: null, choices: { method: "own", scores, picks: { invocations: ["lessons-of-the-first-ones"] } } };
    await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { scores, proficiency: 2, vitals: { hpMax: 15, ac: 12, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true }, character } }));
    await page.reload();
    const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
    const fold = sheet.locator('[data-sheet-feat="lessons"]');
    await expect(fold.locator("[data-born-sum]")).toHaveText("Still to choose: An Origin feat");
    await pick(fold, "feat", "skilled").tap();
    await expect(fold.locator("[data-born-sum]")).toHaveText("Still to choose: Three skills or tools");
    await pick(fold, "feat", "alert").tap();
    await expect(fold.locator("[data-born-sum]")).toHaveText("Alert");
    expect(await fits(page)).toBe(true);
    await sheet.getByRole("button", { name: "Save", exact: true }).click();
    await expect(sheet).toBeHidden();
    const kept = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
    expect(kept.character?.feats).toEqual({ lessons: { feat: "alert" } });
    const refused = await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { ...kept, character: { ...kept.character!, feats: { lessons: { feat: "skilled" } } } } });
    expect(refused.status()).toBe(409);
  });
});
