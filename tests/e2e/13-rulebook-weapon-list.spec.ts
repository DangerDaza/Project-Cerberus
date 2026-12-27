import { expect, test, type Locator } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { json, openSheet, openStory } from "./helpers.ts";

// The weapons someone has the mastery of are chosen from a list, as spells
// are: each with its damage, the hands it takes, whether it is Light, and what
// its mastery does. The same list opens from the sheet, the steps and a level.

const row = (chooser: Locator, name: string): Locator => chooser.locator(`[data-weapon-row="${name}"]`);
const pick = (chooser: Locator, label: string): Locator => 
  chooser
    .locator(".field")
    .filter({ has: chooser.page().locator(".field-label").getByText(label, { exact: true }) })
    .locator("input, select");

test("weapon masteries are chosen from a list of weapons on the sheet, only from what the class can choose, and one more when a level gives it", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const attack = (name: string) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" });
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: { attacks: [attack("Greataxe"), attack("Mace"), attack("Maul")], character: { cls: "class:barbarian", level: 3, background: null, species: null, choices: null }, experience: 2700 },
    }),
  );
  const saved = async () => (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;

  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const part = sheet.locator("[data-sheet-masteries]");
  await expect(part.locator("[data-pick-count]")).toContainText("0 of 2 chosen.");
  await expect(part.locator("[data-weapon-hint]")).toHaveText("Until some are chosen, the first weapons under Attacks count: Greataxe, Mace.");
  await part.locator("[data-weapon-choose]").click();
  const chooser = page.getByRole("dialog", { name: "Choose weapon masteries" });

  // A Barbarian chooses among Melee weapons. The others can be read, and not chosen.
  expect(await chooser.locator("[data-weapon-group]").evaluateAll((all) => all.map((el) => el.getAttribute("data-weapon-group")))).toEqual(["Simple Melee Weapons", "Martial Melee Weapons"]);
  await pick(chooser, "Whose weapons").selectOption("every");
  await expect(chooser.locator("[data-weapon-row]")).toHaveCount(38);
  await expect(row(chooser, "Longbow")).toContainText("Not one their class can choose");
  await expect(row(chooser, "Longbow").getByRole("button")).toHaveCount(0);

  // What each is: damage, hands, Light, and what its mastery does.
  await expect(row(chooser, "Longsword").locator("[data-weapon-facts] > div")).toHaveText(["Damage1d8 Slashing, 1d10 in two hands", "HandsOne or two", "LightNo"]);
  await expect(row(chooser, "Handaxe").locator("[data-weapon-facts] > div")).toHaveText(["Damage1d6 Slashing", "HandsOne", "LightYes", "AlsoThrown (Range 20/60)"]);
  await expect(row(chooser, "Maul").locator("[data-weapon-facts]")).toContainText("HandsTwo");
  await expect(row(chooser, "Maul").locator("[data-weapon-about]")).toContainText("Topple. A hit can force a Constitution saving throw");

  // The list is longer than the page and scrolls to its end.
  await row(chooser, "Pistol").scrollIntoViewIfNeeded();
  await expect(row(chooser, "Pistol")).toBeInViewport();

  // Narrowed. Enter in the box is not the sheet's Save.
  await pick(chooser, "Find by name").fill("axe");
  await pick(chooser, "Find by name").press("Enter");
  await expect(chooser.locator("[data-weapon-row] .spell-row-name")).toHaveText(["Handaxe", "Battleaxe", "Greataxe"]);
  await pick(chooser, "How it is held").selectOption("light");
  await expect(chooser.locator("[data-weapon-row] .spell-row-name")).toHaveText(["Handaxe"]);
  await pick(chooser, "Find by name").fill("");
  await pick(chooser, "How it is held").selectOption("");
  await pick(chooser, "Mastery").selectOption("Topple");
  await expect(chooser.locator("[data-weapon-row]")).toHaveCount(5);

  // Two and no third, until one is taken off.
  await chooser.getByRole("button", { name: "Choose Maul" }).click();
  await chooser.getByRole("button", { name: "Choose Trident" }).click();
  await expect(chooser.locator("[data-weapon-count]")).toContainText("2 of 2 chosen: Maul, Trident. Take one off to choose another.");
  await expect(chooser.getByRole("button", { name: "Choose Battleaxe" })).toBeDisabled();
  await chooser.getByRole("button", { name: "Take Trident off" }).click();
  await pick(chooser, "Mastery").selectOption("");
  await chooser.getByRole("button", { name: "Choose Greataxe" }).click();
  await chooser.getByRole("button", { name: "Done" }).click();
  await expect(part.locator("[data-weapon-chosen]")).toHaveCount(2);

  // Saved with the sheet, and on the attacks a fight is made with.
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  const first = await saved();
  expect(first.character).toMatchObject({ level: 3, masteries: ["weapon:maul", "weapon:greataxe"] });
  expect(first.attacks!.map((a) => /Mastery, \w+/.exec(a.rider)?.[0])).toEqual(["Mastery, Cleave", undefined, "Mastery, Topple"]);

  // Level 4 gives a Barbarian a third. This sheet was filled without the steps, so it is chosen on the sheet once the level is there.
  const again = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await again.locator("[data-level-open]").click();
  await expect(again.locator("[data-sheet-masteries] [data-weapon-choose]")).toBeDisabled();
  await expect(again.locator("[data-level-left]")).toContainText("Level 4 gives the mastery of 1 more kind of weapon: choose under Weapon Mastery.");
  await again.locator("[data-level-take]").click();
  await expect(again.locator("[data-sheet-masteries] [data-pick-count]")).toContainText("2 of 3 chosen.");
});

test("going up a level opens the same list", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const scores = { str: 15, dex: 14, con: 13, int: 8, wis: 10, cha: 12 };
  const choices = {
    method: "array", scores, raise: null, improvements: [], classSkills: ["perception", "survival"], speciesSkill: null, expertise: [], tools: [], equipment: [], cantrips: [], spells: [], subclass: true,
    picks: { style: ["defense"], masteries: ["weapon:greatsword", "weapon:flail", "weapon:javelin"] },
  };
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { scores, character: { cls: "class:fighter", level: 3, background: null, species: null, choices }, experience: 2700 } }));
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await sheet.locator("[data-level-open]").click();
  const rise = sheet.locator("[data-level-up]");
  await expect(rise.locator('[data-pick="masteries"] [data-pick-count]')).toContainText("3 of 4 chosen.");
  await rise.locator("[data-weapon-choose]").click();
  const chooser = page.getByRole("dialog", { name: "Choose weapon masteries" });
  await expect(chooser.locator("[data-weapon-on]")).toHaveCount(3);
  await chooser.getByRole("button", { name: "Choose Longbow" }).click();
  await chooser.getByRole("button", { name: "Done" }).click();
  await expect(rise.locator('[data-weapon-chosen="Longbow"]')).toContainText("Damage1d8 Piercing");
  await expect(rise.locator("[data-weapon-chosen]")).toHaveCount(4);
  await rise.locator("[data-level-take]").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  const saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  expect(saved.character).toMatchObject({ level: 4, choices: { picks: { masteries: ["weapon:greatsword", "weapon:flail", "weapon:javelin", "weapon:longbow"] } } });
});

test("a weapon already saved is changed only after a Long Rest, and a Fighter changes one", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: { vitals, character: { cls: "class:fighter", level: 1, background: null, species: null, choices: null, masteries: ["weapon:maul", "weapon:mace"] } },
    }),
  );
  const chooser = page.getByRole("dialog", { name: "Choose weapon masteries" });

  // One place is open and is filled freely. The two that are saved are held.
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await sheet.locator("[data-weapon-choose]").click();
  await expect(row(chooser, "Maul").locator("[data-weapon-held]")).toHaveText("Can be changed after a Long Rest");
  await expect(row(chooser, "Maul").getByRole("button")).toHaveCount(0);
  await chooser.getByRole("button", { name: "Choose Club" }).click();
  await expect(chooser.getByRole("button", { name: "Take Club off" })).toBeVisible();
  await chooser.getByRole("button", { name: "Done" }).click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);

  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/rest`, { data: { kind: "long", people: [{ personId: sam }] } }));
  await page.reload();
  const rested = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await expect(rested.locator("[data-weapon-swap]")).toHaveText("They have finished a Long Rest: one of those already saved can be changed.");
  await rested.locator("[data-weapon-choose]").click();
  await chooser.getByRole("button", { name: "Take Maul off" }).click();
  await expect(chooser.locator("[data-weapon-held]")).toHaveCount(2);
  await chooser.getByRole("button", { name: "Choose Longsword" }).click();
  await chooser.getByRole("button", { name: "Done" }).click();
  await rested.getByRole("button", { name: "Save" }).click();
  await expect(rested).toHaveCount(0);

  // That rest is used up.
  const after = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await expect(after.locator("[data-weapon-swap]")).toHaveText("Those already saved can be changed after a Long Rest.");
  await expect(after.locator("[data-weapon-chosen]")).toHaveCount(3);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("the list of weapons keeps inside the screen", async ({ page, request }) => {
    const { worldId } = await openStory(page, request);
    const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
    const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: { character: { cls: "class:fighter", level: 1, background: null, species: null, choices: null } } }));
    const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
    await sheet.locator("[data-weapon-choose]").click();
    const chooser = page.getByRole("dialog", { name: "Choose weapon masteries" });
    await expect(chooser.locator("[data-weapon-row]")).toHaveCount(38);
    const past = await chooser.locator(".modal-body").evaluate((body) => {
      const right = body.getBoundingClientRect().right;
      return [...body.querySelectorAll("*")].filter((el) => el.getBoundingClientRect().right > right + 1).map((el) => el.className);
    });
    expect(past).toEqual([]);
  });
});
