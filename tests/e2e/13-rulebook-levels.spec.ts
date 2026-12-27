import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { byHand, finished, json, openSheet, openStory } from "./helpers.ts";

// The rule book: a world lists species of its own beside the book's nine, a
// character made as one keeps what it was made from, experience is added
// while playing, and with enough of it the sheet goes up a level by the book.
// The species here is made up for the test: the app ships none.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

async function people(request: APIRequestContext, worldId: string): Promise<(name: string) => number> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  return (name) => world.people.find((p) => p.name === name)!.id;
}

const sheetsOf = async (request: APIRequestContext, worldId: string): Promise<RulebookWorldView> => json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));

test("a world's own species, a character made as one, experience from jobs, and going up a level", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  const sam = id("Sam Calloway");
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await page.goto(`/#/world/${worldId}/rulebook`);

  // A species of the world's own: its name, your words, and which of the book's species it plays as.
  const own = page.locator("[data-own-species]");
  await expect(own).toContainText("This world has only the rule book's species.");
  await own.locator("[data-own-species-add]").click();
  const form = page.getByRole("dialog", { name: "A species of this world" });
  await field(form, "What they are called").fill("Mossling");
  await field(form, "What they are like").fill("Small folk of the deep woods.");
  await expect(form.locator("[data-own-species-like] option")).toHaveText([
    "None of the rule book's species",
    "Dragonborn",
    "Dwarf",
    "Elf",
    "Gnome",
    "Goliath",
    "Halfling",
    "Human",
    "Orc",
    "Tiefling",
  ]);
  await form.locator("[data-own-species-like]").selectOption({ label: "Elf" });
  await expect(form).toContainText("A character of this species has what the rule book gives an Elf:");
  await field(form, "Traits of their own").fill("Skin that greens in the sun\nA tail");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toHaveCount(0);
  const row = own.locator('[data-own-species-of="Mossling"]');
  await expect(row).toContainText("Small folk of the deep woods.");
  await expect(row.locator("[data-own-species-rules]")).toHaveText("Plays by the rule book's traits of an Elf. Of their own: Skin that greens in the sun; A tail.");

  // It is offered beside the book's nine where a character is made, under a heading of its own.
  // A person's class and sheet are on the People page. Class and level are the first thing on a sheet.
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await expect(sheet.locator("[data-sheet-level-words]")).toHaveText("No level kept");
  const start = sheet.locator("[data-sheet-from-class]");
  await field(start, "Class").selectOption({ label: "Fighter" });
  await field(start, "Level").fill("1");
  await field(start, "Background").selectOption({ label: "Soldier" });
  await expect(start.locator('[data-from-class-species] optgroup[label="Of this world"] option')).toHaveText(["Mossling"]);
  await field(start, "Species").selectOption({ label: "Mossling" });
  await start.getByRole("button", { name: "Make the choices step by step" }).click();
  const maker = sheet.locator("[data-maker]");
  await maker.locator("[data-maker-raise]").selectOption("2-1");
  await maker.locator("[data-maker-raise-two]").selectOption("str");
  await maker.locator("[data-maker-raise-one]").selectOption("con");
  await maker.locator('[data-maker-skill="perception"]').check();
  await maker.locator('[data-maker-skill="survival"]').check();
  // An Elf is proficient in Insight, Perception or Survival, and so is whoever plays as one.
  await expect(maker.getByText("One more from being a Mossling")).toBeVisible();
  await expect(maker.locator("[data-maker-species-skill] option")).toHaveText(["Not chosen yet", "Insight"]);
  await maker.locator("[data-maker-species-skill]").selectOption("insight");
  await maker.locator('[data-maker-tool="background-0"]').selectOption("dice");
  await maker.locator('[data-maker-equipment="class-A"]').check();
  await maker.locator('[data-maker-equipment="background-A"]').check();
  // What a Fighter chooses for themselves: a Fighting Style, and the three kinds of weapon whose mastery they use.
  await maker.locator('[data-pick="style"] [data-pick-option="great-weapon-fighting"] input').check();
  for (const weapon of ["greatsword", "flail", "javelin"]) await maker.locator(`[data-pick="masteries"] [data-pick-option="weapon:${weapon}"] input`).check();
  // Whoever plays as an Elf has an Elven Lineage to choose.
  await maker.locator('[data-pick="lineage"] [data-pick-option="wood"] input').check();
  await expect(maker.locator("[data-maker-done]")).toBeVisible();
  await maker.locator("[data-maker-take]").click();
  const taken = sheet.locator("[data-sheet-taken]");
  await expect(taken).toContainText("Filled from a level 1 Fighter, Soldier, Mossling, page");
  await expect(taken).toContainText("A Mossling plays by the rule book's traits of an Elf:");
  await expect(taken).toContainText("A Mossling of this world also has: Skin that greens in the sun; A tail. What these do is not on the sheet.");
  // The sheet now says what it was made from.
  await expect(sheet.locator("[data-sheet-level-words]")).toHaveText("Level 1 Fighter");
  await expect(sheet.locator("[data-sheet-character]")).toContainText("Made as a level 1 Fighter, Soldier, Mossling. The choices of the steps are kept with it.");
  await expect(field(sheet, "Experience Points")).toHaveValue("0");
  await expect(sheet.locator("[data-sheet-level]")).toContainText("0 of the 300 Experience Points level 2 takes. 300 to go.");
  await expect(sheet.locator("[data-level-open]")).toBeDisabled();
  await expect(field(sheet, "Hit Points")).toHaveValue("12");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('[data-level-of="Sam Calloway"]')).toHaveText("Level 1 Fighter. 0 Experience Points.");
  let saved = (await sheetsOf(request, worldId)).sheets[sam]!;
  expect(saved.character).toMatchObject({ cls: "class:fighter", level: 1, background: "background:soldier", species: "own:mossling" });
  expect(saved.character?.choices?.classSkills).toEqual(["perception", "survival"]);
  expect(saved.vitals).toMatchObject({ hpMax: 12, hitDice: { count: 1, die: 10 } });

  // While playing: the Experience part says how far level 2 is, and a job done adds to it.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await page.locator("[data-experience-open]").click();
  const xp = page.getByRole("form", { name: "Experience" });
  await expect(xp.locator("[data-experience-stands]")).toHaveText("Sam Calloway, level 1 Fighter. 0 of the 300 Experience Points level 2 takes. 300 to go.");
  await expect(xp.locator("[data-experience-jobs] button")).toHaveText(["An easy job: 50", "A job: 75", "A hard job: 100"]);
  await expect(xp.locator("[data-experience-foes]")).toHaveCount(0);
  await xp.locator('[data-experience-job="high"]').click();
  await expect(xp.locator("[data-experience-stands]")).toContainText("100 of the 300 Experience Points level 2 takes. 200 to go.");
  await expect(xp.locator("[data-experience-add]")).toBeDisabled();
  await xp.locator("[data-experience-amount]").fill("200");
  await xp.locator("[data-experience-why]").fill("the cellar");
  await xp.locator("[data-experience-add]").click();
  await expect(xp.locator("[data-experience-stands]")).toContainText("300 Experience Points, and level 2 takes 300: enough to go up a level.");
  await expect(xp.locator("[data-experience-recent]")).toHaveText("Added in this story last: +100 (a hard job), +200 (the cellar).");
  // Nothing of it is a line of the story.
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  expect(state.messages.filter((m) => m.kind === "dice")).toHaveLength(0);
  expect(state.rulebook?.experience).toMatchObject({ experience: 300, progress: { ready: true } });

  // Enough for level 2: the panel leads to the sheet, which opens by itself.
  await expect(xp.locator("[data-experience-ready]")).toContainText("Enough for level 2.");
  await xp.locator("[data-experience-ready] a").click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("[data-sheet-level-words]")).toHaveText("Level 1 Fighter, 300 Experience Points");
  // Something changed by hand since the sheet was made: it has to survive the level.
  await byHand(sheet);
  await field(sheet, "Hit Points").fill("14");
  await sheet.locator("[data-level-open]").click();
  const rise = sheet.locator("[data-level-up]");
  await expect(rise.locator("[data-level-news]")).toContainText("Level 2 gives a Fighter: Action Surge and Tactical Mind.");
  // A Fighter's fixed 6, and 2 for Constitution 14, on top of the 14 the box holds.
  await expect(rise.locator("[data-level-changes] li")).toHaveText(["Level 1 to 2.", "Hit Points 14 to 22.", "Hit Point Dice 1 to 2."]);
  // The die rolled at the table instead: a 3, and 2 for Constitution.
  await rise.locator("[data-level-rolled]").fill("3");
  await expect(rise.locator("[data-level-changes] li")).toHaveText(["Level 1 to 2.", "Hit Points 14 to 19.", "Hit Point Dice 1 to 2."]);
  await rise.locator("[data-level-rolled]").fill("11");
  await expect(rise.getByText("A d10 Hit Point Die shows a whole number from 1 to 10.")).toBeVisible();
  await expect(rise.locator("[data-level-take]")).toBeDisabled();
  await rise.locator("[data-level-rolled]").fill("");
  await rise.locator("[data-level-take]").click();
  await expect(rise).toHaveCount(0);
  await expect(taken).toContainText("Level 2 reached, as page 23 of the rule book has it. Not saved yet.");
  await expect(taken).toContainText("Hit Points 14 to 22.");
  await expect(field(sheet, "Hit Points")).toHaveValue("22");
  await expect(sheet.locator("[data-sheet-level-words]")).toHaveText("Level 2 Fighter, 300 Experience Points");
  // Level 3 takes 900: not yet, and the box says what a table that goes by milestones would type.
  await expect(sheet.locator("[data-level-open]")).toHaveText("Go up to level 3");
  await expect(sheet.locator("[data-level-open]")).toBeDisabled();
  await expect(sheet.locator("[data-sheet-level]")).toContainText("300 of the 900 Experience Points level 3 takes. 600 to go.");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('[data-level-of="Sam Calloway"]')).toHaveText("Level 2 Fighter. 300 Experience Points.");
  saved = (await sheetsOf(request, worldId)).sheets[sam]!;
  expect(saved.character).toMatchObject({ level: 2, species: "own:mossling" });
  expect(saved.experience).toBe(300);
  expect(saved.vitals).toMatchObject({ hpMax: 22, hitDice: { count: 2, die: 10 }, ac: 16 });

  // Level 3 by milestone: the number typed into the box, and a Fighter's subclass is asked for.
  await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await field(sheet, "Experience Points").fill("900");
  await sheet.locator("[data-level-open]").click();
  await expect(rise.locator("[data-level-news]")).toContainText("Level 3 gives a Fighter: Fighter Subclass.");
  await rise.locator("[data-level-subclass]").check();
  await expect(rise.locator("[data-level-changes]")).toContainText("Features added:");
  await rise.locator("[data-level-take]").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  saved = (await sheetsOf(request, worldId)).sheets[sam]!;
  expect(saved.character).toMatchObject({ level: 3, choices: { subclass: true } });
  expect(saved.vitals).toMatchObject({ hpMax: 30, hitDice: { count: 3, die: 10 } });
  expect(saved.experience).toBe(900);

  // The species can be changed and taken away again, on the world's Rule book page. A sheet made as it keeps its numbers.
  await page.goto(`/#/world/${worldId}/rulebook`);
  await own.locator('[data-own-species-of="Mossling"]').click();
  const again = page.getByRole("dialog", { name: "Mossling" });
  await again.locator("[data-own-species-remove]").click();
  await expect(again).toHaveCount(0);
  await expect(own).toContainText("This world has only the rule book's species.");
  expect((await sheetsOf(request, worldId)).sheets[sam]!.vitals).toMatchObject({ hpMax: 30 });
});

test("opponents who are down are worth the rule book's number, once, and a sheet that names no class is told what it is", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  const sam = id("Sam Calloway");
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  // A sheet as an older version left it: numbers, and nothing about a class.
  const vitals = { hpMax: 12, ac: 16, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 1, die: 10 } };
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: { scores: { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 12 }, proficiency: 2, saves: ["str", "con"], skills: ["athletics"], vitals },
    }),
  );
  const path = `/api/worlds/${worldId}/stories/${storyId}`;
  const brought = await json<PlayState>(await request.post(`${path}/book/opponents`, { data: { list: [{ id: "creature:bandit", count: 2 }] } }));
  const bandits = (brought.rulebook?.standing ?? []).filter((s) => s.name.startsWith("Bandit"));
  expect(bandits).toHaveLength(2);
  await json(
    await request.post(`${path}/book/fight`, {
      data: { do: "start", fighters: [{ personId: sam, side: "with", surprised: false }, ...bandits.map((b) => ({ personId: b.personId, side: "against", surprised: false }))] },
    }),
  );
  for (const b of bandits) await json(await request.post(`${path}/book/hp`, { data: { action: "damage", personId: b.personId, amount: 99 } }));
  // The open page went to the fight's own screen when it began. A story opened afresh stays on the story.
  await page.goto("about:blank");
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);

  await page.locator("[data-experience-open]").click();
  const xp = page.getByRole("form", { name: "Experience" });
  // The level is read from the Hit Point Dice, and the sheet is asked to say its class before going up.
  await expect(xp.locator("[data-experience-stands]")).toHaveText("Sam Calloway, level 1. 0 of the 300 Experience Points level 2 takes. 300 to go.");
  await expect(xp).toContainText("Their sheet does not say which class it was made from.");
  // A Bandit is Challenge Rating 1/8: 25 each.
  await expect(xp.locator("[data-experience-foes]")).toContainText("Bandit: 25. Bandit 2: 25.");
  await expect(xp.locator("[data-experience-shared]")).toHaveValue("1");
  await expect(xp.locator("[data-experience-fight]")).toHaveText("Take 50 Experience Points");
  await xp.locator("[data-experience-shared]").fill("2");
  await expect(xp.locator("[data-experience-fight]")).toHaveText("Take 25 Experience Points");
  await xp.locator("[data-experience-shared]").fill("1");
  await xp.locator("[data-experience-fight]").click();
  await expect(xp.locator("[data-experience-stands]")).toContainText("50 of the 300 Experience Points level 2 takes. 250 to go.");
  // Each is counted once.
  await expect(xp.locator("[data-experience-foes]")).toHaveCount(0);
  await expect(xp.locator("[data-experience-recent]")).toHaveText("Added in this story last: +50 (Bandit and Bandit 2 overcome).");

  // Too much taken is given back with a number below 0.
  await xp.locator("[data-experience-amount]").fill("-10");
  await xp.locator("[data-experience-add]").click();
  await expect(xp.locator("[data-experience-stands]")).toContainText("40 of the 300 Experience Points");

  // On the sheet: say what they are, and nothing else on it changes. Then a level can be gained.
  await xp.locator("[data-experience-sheet]").first().click();
  const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
  await expect(sheet.locator("[data-sheet-level-words]")).toHaveText("Level 1 by their Hit Point Dice, 40 Experience Points");
  await expect(sheet.locator("[data-sheet-no-character]")).toBeVisible();
  const what = sheet.locator("[data-sheet-what]");
  await expect(what.locator("[data-what-level]")).toHaveValue("1");
  await expect(what.locator("[data-what-say]")).toBeDisabled();
  await what.locator("[data-what-class]").selectOption({ label: "Fighter" });
  await what.locator("[data-what-say]").click();
  await expect(sheet.locator("[data-sheet-character]")).toContainText("Made as a level 1 Fighter. It was filled in without the steps, so no choices are kept with it.");
  await expect(field(sheet, "Strength")).toHaveValue("16");
  await field(sheet, "Experience Points").fill("300");
  await sheet.locator("[data-level-open]").click();
  const rise = sheet.locator("[data-level-up]");
  await expect(rise.locator("[data-level-plain]")).toBeVisible();
  await expect(rise.locator("[data-level-changes] li")).toHaveText(["Level 1 to 2.", "Hit Points 12 to 20.", "Hit Point Dice 1 to 2."]);
  await rise.locator("[data-level-take]").click();
  await expect(field(sheet, "Hit Points")).toHaveValue("20");
  await expect(field(sheet, "Strength")).toHaveValue("16");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  const saved = (await sheetsOf(request, worldId)).sheets[sam]!;
  expect(saved.character).toEqual({ cls: "class:fighter", level: 2, background: null, species: null, choices: null });
  expect(saved.skills).toEqual(["athletics"]);
  expect(saved.vitals).toMatchObject({ hpMax: 20, ac: 16, hitDice: { count: 2, die: 10 } });
});

test("in a world played Light a job still counts and a level still moves the Proficiency Bonus; without the rule book there is no Experience", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  const sam = id("Sam Calloway");
  // Without the rule book: no button.
  await expect(page.getByRole("button", { name: "Experience", exact: true })).toHaveCount(0);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "light" } }));
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: {
        scores: { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 12 },
        proficiency: 2,
        saves: ["str", "con"],
        skills: ["athletics"],
        character: { cls: "class:fighter", level: 4, background: null, species: null, choices: null },
        experience: 6400,
      },
    }),
  );
  await page.reload();
  await finished(page);
  await page.locator("[data-experience-open]").click();
  const xp = page.getByRole("form", { name: "Experience" });
  await expect(xp.locator("[data-experience-stands]")).toHaveText("Sam Calloway, level 4 Fighter. 6,400 of the 6,500 Experience Points level 5 takes. 100 to go.");
  await expect(xp.locator("[data-experience-jobs] button")).toHaveText(["An easy job: 250", "A job: 375", "A hard job: 500"]);
  await xp.locator('[data-experience-job="low"]').click();
  await expect(xp.locator("[data-experience-ready]")).toContainText("Enough for level 5.");
  await xp.locator("[data-experience-ready] a").click();
  const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
  await sheet.locator("[data-level-open]").click();
  const rise = sheet.locator("[data-level-up]");
  await expect(rise.locator("[data-level-rolled]")).toHaveCount(0);
  await expect(rise.locator("[data-level-changes] li")).toHaveText(["Level 4 to 5.", "Proficiency Bonus +2 to +3."]);
  await rise.locator("[data-level-take]").click();
  await expect(field(sheet, "Proficiency Bonus")).toHaveValue("3");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  const saved = (await sheetsOf(request, worldId)).sheets[sam]!;
  expect(saved).toMatchObject({ proficiency: 3, experience: 6650, character: { level: 5 } });
  expect(saved.vitals).toBeUndefined();
  void storyId;
});

test.describe("on a small touch screen", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test("the Experience part, the level part of a sheet and a world's species fit a phone and a finger", async ({ page, request }) => {
    const { worldId, storyId } = await openStory(page, request);
    const id = await people(request, worldId);
    const sam = id("Sam Calloway");
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    await json(await request.put(`/api/worlds/${worldId}/rulebook/species`, { data: { species: [{ name: "Mossling", about: "Small folk of the deep woods.", like: "species:elf", speed: null, traits: ["Skin that greens in the sun"] }] } }));
    const vitals = { hpMax: 30, ac: 16, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 3, die: 8 } };
    await json(
      await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
        data: {
          scores: { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 8 },
          proficiency: 2,
          saves: ["int", "wis"],
          skills: ["arcana", "history"],
          vitals,
          casting: {
            ability: "int",
            level: 3,
            slots: [4, 2],
            spells: ["Light", "Mage Hand", "Fire Bolt", "Shield", "Magic Missile", "Sleep", "Detect Magic", "Mage Armor", "Misty Step"].map((name) => ({ name })),
          },
          experience: 2700,
          character: {
            cls: "class:wizard",
            level: 3,
            background: null,
            species: "own:mossling",
            choices: {
              method: "own",
              scores: { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 8 },
              raise: null,
              improvements: [],
              classSkills: ["arcana", "history"],
              speciesSkill: "insight",
              expertise: ["arcana"],
              tools: [],
              equipment: ["A"],
              cantrips: ["Light", "Mage Hand", "Fire Bolt"],
              spells: ["Shield", "Magic Missile", "Sleep", "Detect Magic", "Mage Armor", "Misty Step"],
              subclass: false,
              picks: {},
            },
          },
        },
      }),
    );
    const measure = (scope: Locator) =>
      scope.evaluate((el) => {
        const side = document.documentElement.clientWidth;
        const short: string[] = [];
        const over: string[] = [];
        let pressed = 0;
        for (const part of Array.from(el.querySelectorAll<HTMLElement>("label, summary, button, a"))) {
          const box = part.getBoundingClientRect();
          if (box.width === 0 && box.height === 0) continue;
          // A label takes the finger only where it holds a box to tick or a choice of one. A link inside a sentence is read, not aimed at.
          if (part.tagName === "LABEL" && !part.querySelector('input[type="checkbox"], input[type="radio"]')) continue;
          if (part.tagName === "A") {
            if (box.left < -0.5 || box.right > side + 0.5) over.push((part.textContent ?? "").trim().slice(0, 40));
            continue;
          }
          pressed += 1;
          const words = (part.textContent ?? "").trim().slice(0, 40);
          if (box.height < 44) short.push(`${words}: ${Math.round(box.height)}`);
          if (box.left < -0.5 || box.right > side + 0.5) over.push(words);
        }
        return { pressed, short, over, wide: document.documentElement.scrollWidth - side };
      });

    // While playing.
    await page.reload();
    await finished(page);
    await page.locator("[data-experience-open]").click();
    const xp = page.getByRole("form", { name: "Experience" });
    await expect(xp.locator("[data-experience-ready]")).toContainText("Enough for level 4.");
    const inPlay = await measure(xp);
    expect(inPlay.pressed).toBeGreaterThanOrEqual(5);
    expect(inPlay.short).toEqual([]);
    expect(inPlay.over).toEqual([]);
    expect(inPlay.wide).toBeLessThanOrEqual(0);

    // On the sheet: a Wizard reaching level 4 places an Ability Score Improvement and picks a cantrip and a spell more.
    await xp.locator("[data-experience-ready] a").click();
    const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
    await sheet.locator("[data-level-open]").click();
    const rise = sheet.locator("[data-level-up]");
    await expect(rise.locator("[data-level-news]")).toContainText("Level 4 gives a Wizard: Ability Score Improvement.");
    await rise.locator('[data-level-improve="0"]').selectOption("int");
    await rise.locator('[data-level-improve="1"]').selectOption("int");
    await expect(rise.locator("[data-level-changes]")).toContainText("Intelligence 16 to 18.");
    await expect(rise.locator("[data-maker-cantrips]")).toHaveText("3 of 4 chosen.");
    await rise.locator('[data-maker-spell="Ray of Frost"]').check();
    await expect(rise.locator("[data-level-changes]")).toContainText("Spells added: Ray of Frost.");
    const onSheet = await measure(sheet.locator("[data-sheet-level]"));
    expect(onSheet.pressed).toBeGreaterThan(15);
    expect(onSheet.short).toEqual([]);
    expect(onSheet.over).toEqual([]);
    expect(onSheet.wide).toBeLessThanOrEqual(0);
    await rise.locator("[data-level-take]").click();
    await expect(field(sheet, "Intelligence")).toHaveValue("18");
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(sheet).toHaveCount(0);
    const saved = (await sheetsOf(request, worldId)).sheets[sam]!;
    expect(saved.character).toMatchObject({ level: 4, choices: { improvements: [["int", "int"]] } });
    expect(saved.scores.int).toBe(18);

    // The world's species, on its Rule book page: the list, and the form that writes one.
    await page.goto(`/#/world/${worldId}/rulebook`);
    const own = page.locator("[data-own-species]");
    await own.scrollIntoViewIfNeeded();
    const listed = await measure(own);
    expect(listed.short).toEqual([]);
    expect(listed.over).toEqual([]);
    await own.locator('[data-own-species-of="Mossling"]').click();
    const form = page.getByRole("dialog", { name: "Mossling" });
    await expect(form.locator("[data-own-species-like]")).toHaveValue("species:elf");
    const inForm = await measure(form);
    expect(inForm.short).toEqual([]);
    expect(inForm.over).toEqual([]);
    expect(inForm.wide).toBeLessThanOrEqual(0);
    void storyId;
  });
});
