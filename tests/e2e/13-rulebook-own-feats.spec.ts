import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { featFile, type OwnFeat } from "../../src/shared/rulebook-own-feat.ts";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { askingFeats, gongStriker, kiteRunner, stoneStance } from "../helpers/feats.ts";
import { json, makeFrom, makerPage, openSheet, openStory } from "./helpers.ts";

// A world's own feats: brought in as files, saved as files, and chosen where a feat is chosen.

const asFile = (f: OwnFeat) => ({ name: `${f.id}.json`, mimeType: "application/json", buffer: Buffer.from(featFile(f)) });

test("files bring feats into a world, one is saved as a file again, and one is taken out", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await page.goto(`/#/world/${worldId}/rulebook`);
  const section = page.locator("[data-own-feats]");
  await expect(section).toContainText("only the rule book's feats");
  await section.locator('input[type="file"]').setInputFiles([asFile(gongStriker), asFile(kiteRunner)]);
  await expect(section).toContainText("2 feats are in this world.");
  await expect(section.locator("[data-own-feat]")).toHaveCount(2);

  // A file that is none says what is wrong with it, and nothing is changed.
  await section.locator('input[type="file"]').setInputFiles([{ name: "letter.json", mimeType: "application/json", buffer: Buffer.from('{"dear":"Sam"}') }]);
  await expect(section.locator(".notice")).toContainText("letter.json");
  await expect(section.locator("[data-own-feat]")).toHaveCount(2);

  await section.locator('[data-own-feat="gong-striker"]').click();
  await expect(page.locator("[data-own-feat-gives]")).toContainText("level 4, and Strength or Wisdom of 13 or more");
  const [saved] = await Promise.all([page.waitForEvent("download"), page.locator("[data-own-feat-save]").click()]);
  expect(JSON.parse(await readFile(await saved.path(), "utf8"))).toEqual(JSON.parse(featFile(gongStriker)));

  await page.locator("[data-own-feat-remove]").click();
  await page.getByRole("button", { name: "Take it out", exact: true }).click();
  await expect(section.locator("[data-own-feat]")).toHaveCount(1);
  expect((await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).feats.map((f) => f.name)).toEqual(["Kite Runner"]);
});

for (const phone of [false, true]) {
  test(`a Human Fighter takes them from being Human, for a style and at level 4${phone ? ", on a phone" : ""}`, async ({ page, request }, info) => {
    if (phone) await page.setViewportSize({ width: 390, height: 844 });
    const { worldId } = await openStory(page, request);
    const sam = (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people.find((p) => p.name === "Sam Calloway")!.id;
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    await json(await request.post(`/api/worlds/${worldId}/rulebook/feats`, { data: { files: [gongStriker, kiteRunner, stoneStance].map((f) => ({ name: f.id, text: featFile(f) })) } }));
    await page.reload();
    const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
    const maker = await makeFrom(sheet, { cls: "Fighter", level: "4", background: "Soldier", species: "Human" });
    await makerPage(maker, "scores");
    const level = maker.locator('[data-feat-level="4"]');
    if ((await level.locator("[data-feat-fold][open]").count()) === 0) await level.locator("summary").click();
    await level.locator('[data-pick-option="own-feat:gong-striker"] input').check();
    await maker.locator('[data-feat-raise="4"]').selectOption("str");
    await info.attach("level", { body: await page.screenshot(), contentType: "image/png" });
    await makerPage(maker, "options");
    await maker.locator('[data-pick-option="own-feat:stone-stance"] input').check();
    await makerPage(maker, "born");
    await maker.locator('[data-pick="feat"] [data-pick-option="own-feat:kite-runner"] input').check();
    await expect(maker.locator('[data-pick="trained"]')).toContainText("Kite Runner: 2 skills");
    await maker.locator('[data-pick="trained"] [data-pick-option="nature"] input').check();
    await info.attach("human", { body: await page.screenshot(), contentType: "image/png" });
    await makerPage(maker, "check");
    await maker.locator("[data-maker-take]").click();
    await sheet.getByRole("button", { name: "Save", exact: true }).click();
    await expect(sheet).toHaveCount(0);
    const kept = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!.character!;
    expect(kept.choices!.feats).toEqual({ 4: { id: "own-feat:gong-striker", ability: "str" } });
    expect(kept.choices!.picks.style).toEqual(["own-feat:stone-stance"]);
    expect(kept.born).toMatchObject({ feat: "own-feat:kite-runner", trained: ["nature"] });
  });
}

test("what a feat taken with a level asks is answered in the steps: a skill and Expertise in it, and a spell", async ({ page, request }, info) => {
  const { worldId } = await openStory(page, request);
  const sam = (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.post(`/api/worlds/${worldId}/rulebook/feats`, { data: { files: askingFeats.map((f) => ({ name: f.id, text: featFile(f) })) } }));
  await page.reload();
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const maker = await makeFrom(sheet, { cls: "Fighter", level: "8", background: "Criminal", species: "Orc" });
  await makerPage(maker, "scores");
  for (const [level, feat] of [["4", "knot-tier"], ["6", "well-listener"]] as const) {
    const at = maker.locator(`[data-feat-level="${level}"]`);
    if ((await at.locator("[data-feat-fold][open]").count()) === 0) await at.locator("summary").first().click();
    await at.locator(`[data-pick-option="own-feat:${feat}"] input`).check();
  }
  await maker.locator('[data-feat-raise="6"]').selectOption("wis");
  const step = await makerPage(maker, "feats");
  await step.locator('[data-pick="trained"] [data-pick-option="arcana"] input').check();
  // The skill just chosen is one they can have Expertise in.
  await step.locator('[data-pick="expert"] [data-pick-option="arcana"] input').check();
  await info.attach("asked", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  await step.locator('[data-pick="learned"] [data-pick-option="Detect Magic"] input').check();
  await makerPage(maker, "check");
  await maker.locator("[data-maker-take]").click();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const kept = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!.character!;
  expect(kept.feats).toMatchObject({ "level-4": { trained: ["arcana"], expert: ["arcana"] }, "level-6": { learned: ["Detect Magic"] } });
});
