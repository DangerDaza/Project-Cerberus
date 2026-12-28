import { readFile } from "node:fs/promises";
import { expect, test, type Locator } from "@playwright/test";
import { backgroundFile, type OwnBackground } from "../../src/shared/rulebook-background.ts";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { bellringer, lamplighter } from "../helpers/background.ts";
import { chooseMasteries, json, makeFrom, makerPage, openSheet, openStory } from "./helpers.ts";

// A world's own backgrounds: brought in as files, saved as files, and one of
// them chosen step by step for a character, with what its feat gives.

const asFile = (b: OwnBackground) => ({ name: `${b.id}.json`, mimeType: "application/json", buffer: Buffer.from(backgroundFile(b)) });
const pick = (scope: Locator, ask: string, option: string) => scope.locator(`[data-pick="${ask}"] [data-pick-option="${option}"] input`);

test("files bring backgrounds into a world, one is saved as a file again, and one is taken out", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await page.goto(`/#/world/${worldId}/rulebook`);
  const section = page.locator("[data-own-backgrounds]");
  await expect(section).toContainText("only the rule book's backgrounds");
  await section.locator('input[type="file"]').setInputFiles([asFile(lamplighter), asFile(bellringer)]);
  await expect(section).toContainText("2 backgrounds are in this world.");
  await expect(section.locator("[data-own-background]")).toHaveCount(2);

  // A file that is none says what is wrong with it, and nothing is changed.
  await section.locator('input[type="file"]').setInputFiles([{ name: "letter.json", mimeType: "application/json", buffer: Buffer.from('{"dear":"Sam"}') }]);
  await expect(section.locator(".notice")).toContainText("letter.json");
  await expect(section.locator("[data-own-background]")).toHaveCount(2);

  // What is saved is what was brought in, and all of it can be read first.
  await section.locator('[data-own-background="lamplighter"]').click();
  await expect(page.locator("[data-own-background-gives]")).toContainText("Strength, Constitution and Charisma");
  await expect(page.locator("[data-own-background-gives]")).toContainText("Steady Flame");
  const [saved] = await Promise.all([page.waitForEvent("download"), page.locator("[data-own-background-save]").click()]);
  expect(JSON.parse(await readFile(await saved.path(), "utf8"))).toEqual(JSON.parse(backgroundFile(lamplighter)));

  await page.locator("[data-own-background-remove]").click();
  await page.getByRole("button", { name: "Take it out", exact: true }).click();
  await expect(section.locator("[data-own-background]")).toHaveCount(1);
  expect((await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).backgrounds.map((b) => b.name)).toEqual(["Bellringer"]);
});

test("a character is made step by step with a background of the world's own, on a phone", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { worldId } = await openStory(page, request);
  const sam = (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.post(`/api/worlds/${worldId}/rulebook/backgrounds`, { data: { files: [{ name: "a.json", text: backgroundFile(lamplighter) }] } }));
  await page.reload();
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const maker = await makeFrom(sheet, { cls: "Barbarian", level: "1", background: "Lamplighter", species: "Orc" });
  const open = maker.locator("[data-maker-open]");
  await makerPage(maker, "check");
  await expect(open).toContainText("a Lamplighter raises Strength, Constitution and Charisma");
  await makerPage(maker, "scores");
  await maker.locator('[data-maker-raise="1-1-1"]').check();
  await makerPage(maker, "options");
  await chooseMasteries(maker, ["Greataxe", "Handaxe"]);
  await makerPage(maker, "skills");
  for (const skill of ["athletics", "nature"]) await maker.locator(`[data-maker-skill="${skill}"]`).check();
  await maker.locator('[data-maker-tool="background-dice"]').check();
  await makerPage(maker, "feats");
  const feat = maker.locator('[data-maker-feat="background"]');
  await expect(feat).toContainText("Steady Flame, from being a Lamplighter");
  await pick(feat, "trained", "lute").check();
  await pick(feat, "trained", "drum").check();
  await makerPage(maker, "gear");
  await maker.locator('[data-maker-equipment="class-A"]').check();
  await maker.locator('[data-maker-equipment="background-A"]').check();
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-done]")).toBeVisible();
  await expect(open).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await maker.locator("[data-maker-take]").click();
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toBeHidden();
  const kept = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  expect(kept.character).toMatchObject({ background: "own-background:lamplighter", feats: { background: { trained: ["lute", "drum"] } } });
  expect(kept.skills).toEqual(expect.arrayContaining(["history", "survival", "athletics", "nature"]));
  expect(kept.tools).toContain("dice");
  expect(kept.attacks!.map((a) => a.name)).toContain("Spear");
});
