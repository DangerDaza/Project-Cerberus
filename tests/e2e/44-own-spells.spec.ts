import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { ownSpellFile, type OwnSpell } from "../../src/shared/rulebook-own-spell.ts";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { OWN } from "../helpers/ownspells.ts";
import { atRest, choose, finished, json, openSheet, openStory } from "./helpers.ts";

// A world's own spells: brought in as files, saved as files, chosen for a sheet beside the book's, and cast.

const own = (name: string): OwnSpell => OWN.find((s) => s.name === name)!;
const asFile = (s: OwnSpell) => ({ name: `${s.id}.json`, mimeType: "application/json", buffer: Buffer.from(ownSpellFile(s)) });

test("files bring spells into a world, one is saved as a file again, and one is taken out", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await page.goto(`/#/world/${worldId}/rulebook`);
  const section = page.locator("[data-own-spells]");
  await expect(section).toContainText("only the rule book's spells");
  await section.locator('input[type="file"]').setInputFiles([asFile(own("Gravel Toss")), asFile(own("Tin Halo"))]);
  await expect(section).toContainText("2 spells are in this world.");
  await expect(section.locator("[data-own-spell]")).toHaveCount(2);

  // A file that is none says what is wrong with it, and nothing is changed.
  await section.locator('input[type="file"]').setInputFiles([{ name: "letter.json", mimeType: "application/json", buffer: Buffer.from('{"dear":"Sam"}') }]);
  await expect(section.locator(".notice")).toContainText("letter.json");
  await expect(section.locator("[data-own-spell]")).toHaveCount(2);

  await section.locator('[data-own-spell="tin-halo"]').click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.locator("[data-own-spell-save]").click()]);
  expect(JSON.parse(await readFile(await saved.path(), "utf8"))).toEqual(JSON.parse(ownSpellFile(own("Tin Halo"))));
  await page.locator("[data-own-spell-remove]").click();
  await page.getByRole("button", { name: "Take it out", exact: true }).click();
  await expect(section.locator("[data-own-spell]")).toHaveCount(1);
  expect((await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).spells.map((s) => s.name)).toEqual(["Gravel Toss"]);
});

test("a spell of the world's own is chosen for a sheet like the book's, and cast from the story, on a phone", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { worldId, storyId } = await openStory(page, request);
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  const vitals = { hpMax: 40, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false };
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const files = ["Gravel Toss", "Loud Colours"].map((n) => ({ name: n, text: ownSpellFile(own(n)) }));
  await json(await request.post(`/api/worlds/${worldId}/rulebook/spells`, { data: { files } }));
  await json(
    await request.put(`/api/worlds/${worldId}/people/${state.story.playerId}/sheet`, {
      data: { scores: { str: 10, dex: 14, con: 12, int: 16, wis: 10, cha: 10 }, proficiency: 3, vitals, attacks: [], casting: { ability: "int", level: 5, slots: [4, 3, 2], spells: [{ name: "Light" }] } },
    }),
  );
  await json(await request.put(`/api/worlds/${worldId}/people/${state.people.find((p) => p.name === "Sarah")!.id}/sheet`, { data: { vitals } }));
  await page.reload();
  const sheet = await openSheet(page, worldId, "Sam Calloway");
  await sheet.locator("[data-spell-choose]").click();
  const chooser = page.getByRole("dialog", { name: "Choose spells" });
  for (const name of ["Gravel Toss", "Loud Colours"]) {
    const row = chooser.locator(`[data-spell-row="${name}"]`);
    await expect(row).toContainText("Something made up for a test.");
    await row.locator(`[data-spell-add="${name}"]`).click();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toBeHidden();
  await atRest(page);

  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const cast = page.getByRole("form", { name: "Cast" });
  await choose(cast, "Which spell", "Gravel Toss");
  await cast.locator("[data-cast-own-words] > summary").click();
  await expect(cast.locator("[data-cast-own-words]")).toContainText("Something made up for a test.");
  // What is chosen with the casting is asked for as the book's own spells ask it.
  await choose(cast, "Which spell", "Loud Colours");
  await page.screenshot({ path: test.info().outputPath("cast.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
