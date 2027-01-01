import { expect, test } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { atRest, chooseMasteries, json, openSheet, openStory, told } from "./helpers.ts";

// A level taken in a second class (docs/rulebook.md R205 on): the class is chosen first, one they do not qualify for says
// why, the new class asks its own questions, and the sheet keeps each class apart.

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 13 };
const fighter = {
  scores: SCORES,
  proficiency: 2,
  skills: ["athletics", "intimidation", "perception", "survival"],
  saves: ["str", "con"],
  vitals: { hpMax: 12, ac: 16, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 1, die: 10 } },
  attacks: [{ name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" }],
  experience: 900,
  character: {
    cls: "class:fighter",
    level: 1,
    background: "background:soldier",
    species: "species:orc",
    choices: { method: "own", scores: SCORES, classSkills: ["perception", "survival"], picks: { style: ["defense"], masteries: ["weapon:longsword", "weapon:greatsword", "weapon:flail"] } },
  },
};

test("a Fighter takes a level as a Rogue, and the next one again", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: fighter }));
  const savedOf = async () => (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;

  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await sheet.locator("[data-level-open]").click();
  const level = sheet.locator("[data-level-up]");
  // Their own class is what a level goes into until they say otherwise.
  await expect(level).toContainText("Going up to level 2");
  await expect(level.locator("[data-level-news]")).toContainText("Level 2 gives a Fighter: Action Surge");
  const into = sheet.locator("[data-level-into]");
  await expect(into.locator("summary")).toContainText("Fighter, to level 2");
  await into.locator("summary").click();
  // One they do not qualify for can be read, and not picked.
  await expect(told(into, "Take the level in", "class:wizard")).toBeDisabled();
  await expect(into.locator('[data-told="class:wizard"]')).toContainText("It takes Intelligence of 13 or more for a Wizard. Gives Spellcasting");
  await expect(into.locator('[data-told="class:rogue"]')).toContainText("It brings training with Light armor, one more skill, Thieves' Tools, and no saving throws.");
  await told(into, "Take the level in", "class:rogue").check();
  await expect(level).toContainText("Going up to level 2, Rogue 1");
  await expect(level.locator("[data-level-news]")).toContainText("As a Rogue, level 1 gives them: Expertise, Sneak Attack, Thieves’ Cant and Weapon Mastery");

  // The Rogue's own questions. A skill they have already is not one to choose.
  const perception = level.locator('[data-level-skill="perception"]');
  await expect(perception).toBeDisabled();
  await level.locator('[data-level-skill="stealth"]').check();
  await level.locator('[data-level-expertise="stealth"]').check();
  await level.locator('[data-level-expertise="athletics"]').check();
  await chooseMasteries(level, ["Dagger", "Shortsword"]);
  await expect(level.locator("[data-level-changes]")).toContainText("Hit Points 12 to 19.");
  await expect(level.locator("[data-level-changes]")).toContainText("Skills added: Stealth.");
  await level.locator("[data-level-take]").click();
  await expect(sheet.locator("[data-sheet-level-words]")).toContainText("Level 2, Fighter 1 and Rogue 1");
  // What each class has stands by itself.
  await expect(sheet.locator("[data-sheet-gives]")).toHaveCount(2);
  await expect(sheet.locator("[data-sheet-gives]").nth(1)).toContainText("What a level 1 Rogue has");
  await expect(sheet.locator("[data-sheet-masteries]")).toHaveCount(2);
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  await atRest(page);

  const saved = await savedOf();
  expect(saved.character).toMatchObject({ cls: "class:fighter", level: 1, order: ["fighter", "rogue"], also: [{ cls: "class:rogue", level: 1 }] });
  expect(saved.saves).toEqual(["str", "con"]);
  expect(saved.vitals!.hitDice).toMatchObject({ count: 2, kinds: [{ count: 1, die: 10 }, { count: 1, die: 8 }] });

  // The next level starts at the class the last one was taken in.
  const again = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await again.locator("[data-level-open]").click();
  await expect(again.locator("[data-level-up]")).toContainText("Going up to level 3, Rogue 2");
  await again.locator("[data-level-take]").click();
  await again.getByRole("button", { name: "Save" }).click();
  await expect(again).toHaveCount(0);
  expect((await savedOf()).character).toMatchObject({ level: 1, order: ["fighter", "rogue", "rogue"], also: [{ level: 2 }] });
});

test("on a phone the classes to choose from fit the page", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: fighter }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await sheet.locator("[data-level-open]").click();
  const into = sheet.locator("[data-level-into]");
  await into.locator("summary").click();
  await expect(into.locator("[data-told]")).toHaveCount(12);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
