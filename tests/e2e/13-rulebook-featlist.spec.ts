// A feat taken with a level: read before it is picked, grey where they do not qualify, and on the sheet afterwards (docs/rulebook.md R185).

import { expect, test } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { json, makeFrom, makerPage, openSheet, openStory } from "./helpers.ts";

for (const phone of [false, true]) {
  test(`a feat is taken as a character is made, and another going up a level${phone ? ", on a phone" : ""}`, async ({ page, request }) => {
    if (phone) await page.setViewportSize({ width: 390, height: 844 });
    const { worldId } = await openStory(page, request);
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
    const maker = await makeFrom(sheet, { cls: "Fighter", level: "5", background: "Soldier", species: "Orc" });
    await makerPage(maker, "scores");
    const four = maker.locator('[data-feat-level="4"]');
    // The one level is open, and the improvement is what it starts as.
    await expect(four.locator('[data-pick-option="ability-score-improvement"] input')).toBeChecked();
    await expect(four.locator('[data-pick-option="savage-attacker"]')).toContainText("They have it already, and it is taken once.");
    await expect(four.locator('[data-pick-option="savage-attacker"] input')).toBeDisabled();
    await expect(four.locator('[data-pick-option="grappler"]')).toContainText("can also grapple, once a turn");
    await four.locator('[data-pick-option="grappler"] input').check();
    await expect(maker.locator("[data-maker-improve]")).toHaveCount(0);
    await four.locator('[data-feat-raise="4"]').selectOption("str");
    await expect(four.locator("summary")).toHaveText("Level 4: Grappler");
    await test.info().attach("maker", { body: await page.screenshot(), contentType: "image/png" });
    await makerPage(maker, "check");
    await maker.locator("[data-maker-take]").click();
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(sheet).toHaveCount(0);
    const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
    const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
    const saved = async () => (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
    expect((await saved()).character?.choices?.feats).toEqual({ 4: { id: "grappler", ability: "str" } });

    // Level 6 is a Fighter's second: an Origin feat, which asks its own questions here.
    const again = await openSheet(page, worldId, "Sam Calloway", { folded: true });
    await again.locator("[data-sheet-experience]").fill("14000");
    await again.locator("[data-level-open]").click();
    const rise = again.locator("[data-level-up]");
    const six = rise.locator('[data-feat-level="6"]');
    await expect(six.locator('[data-pick-option="grappler"]')).toContainText("They have it already");
    await six.locator('[data-pick-option="skilled"] input').check();
    await expect(rise.locator("[data-level-open-lines]")).toContainText("Skilled, from level 6");
    const asks = rise.locator('[data-level-step="improvement"] [data-pick="trained"]');
    for (const id of ["arcana", "stealth", "medicine"]) await asks.locator(`[data-pick-option="${id}"] input`).check();
    await six.scrollIntoViewIfNeeded();
    await test.info().attach("level", { body: await page.screenshot(), contentType: "image/png" });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
    await rise.locator("[data-level-take]").click();
    await again.getByRole("button", { name: "Save" }).click();
    await expect(again).toHaveCount(0);
    const now = await saved();
    expect(now.character).toMatchObject({ level: 6, choices: { feats: { 6: { id: "skilled" } } }, feats: { "level-6": { trained: ["arcana", "stealth", "medicine"] } } });
  });
}
