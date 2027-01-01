import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { atRest, choose, chooseMasteries, closeOver, finished, json, makeFrom, makerPage, openStory, quickStart } from "./helpers.ts";

// The rule book: a class played whole. The class is given on the character's
// own page; the steps ask what that class chooses and offer only its own
// spells; and while playing, what the class lets them use is under Features,
// with the ticks it adds to an attack and the castings it has without a
// spell slot.
//
// The test server's d20 always comes up 12 and every other die 3.

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

const bookLines = (page: Page) => page.locator(".book-line");

async function people(request: APIRequestContext, worldId: string): Promise<(name: string) => number> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  return (name) => world.people.find((p) => p.name === name)!.id;
}

/** From the People page: the person's own page, its class box, and the sheet that opens from it. */
async function classFromOwnPage(page: Page, worldId: string, name: string): Promise<Locator> {
  await page.goto(`/#/world/${worldId}/people`);
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).first().click();
  await page.getByRole("tab", { name: "Attributes" }).click();
  await expect(page.locator("[data-person-class]")).toBeVisible();
  await page.locator("[data-person-class-open]").click();
  const sheet = page.getByRole("dialog", { name: `${name}'s sheet` });
  await expect(sheet).toBeVisible();
  return sheet;
}

const pick = (maker: Locator, id: string, option: string): Locator => maker.locator(`[data-pick="${id}"] [data-pick-option="${option}"] input`);

test("a Paladin is given their class on their own page, makes the class's choices, and plays them with what the class adds", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  const sam = id("Sam Calloway");
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { hpMax: 60, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false } } }));

  // The character's own page says they have no class yet, and leads to it.
  await page.goto(`/#/world/${worldId}/people`);
  await page.getByRole("button", { name: /^Sam Calloway/ }).first().click();
  await page.getByRole("tab", { name: "Attributes" }).click();
  await expect(page.locator("[data-person-class-words]")).toHaveText("No class yet.");
  await expect(page.locator("[data-person-class-open]")).toHaveText("Give them a class");
  await page.locator("[data-person-class-open]").click();
  const sheet = page.getByRole("dialog", { name: "Sam Calloway's sheet" });
  // The pages come up over the sheet. Behind them its loose numbers wait behind a fold.
  await expect(sheet.locator("[data-sheet-from-class]")).toBeVisible();
  await expect(sheet.locator("[data-sheet-by-hand]")).not.toHaveAttribute("open", "");
  const maker = await makeFrom(sheet, { cls: "Paladin", level: "3", background: "Soldier", species: "Human" });

  // What a Paladin chooses for themselves: the subclass, a Fighting Style and two kinds of weapon.
  const path = await makerPage(maker, "subclass");
  await expect(path.locator("[data-maker-subclass]")).not.toBeChecked();
  await expect(path).toContainText("Oath of Devotion");
  const step = maker.locator('[data-maker-step="options"]');
  await makerPage(maker, "options");
  await expect(step.locator("[data-pick]")).toHaveCount(2);
  await expect(step.locator('[data-pick="masteries"] [data-pick-count]')).toContainText("They use the mastery property of 2 kinds of weapon.");
  await expect(step.locator('[data-pick="masteries"] [data-pick-count]')).toContainText("0 of 2 chosen.");
  await expect(step.locator('[data-pick="style"] [data-pick-option]')).toHaveCount(5);
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-open]")).toContainText("Subclass: the rule book prints one for a Paladin, the Oath of Devotion. Tick it to have its features.");
  await expect(maker.locator("[data-maker-open]")).toContainText("Fighting Style: 1 more to choose.");
  await expect(maker.locator("[data-maker-open]")).toContainText("Weapon Mastery: 2 more to choose.");

  await makerPage(maker, "scores");
  await maker.locator('[data-maker-raise="2-1"]').check();
  await maker.locator("[data-maker-raise-two]").selectOption("str");
  await maker.locator("[data-maker-raise-one]").selectOption("con");
  await makerPage(maker, "skills");
  await maker.locator('[data-maker-skill="insight"]').check();
  await maker.locator('[data-maker-skill="persuasion"]').check();
  await maker.locator('[data-maker-species-skill="perception"]').check();
  await maker.locator('[data-maker-tool="background-dice"]').check();
  await makerPage(maker, "gear");
  await maker.locator('[data-maker-equipment="class-A"]').check();
  await maker.locator('[data-maker-equipment="background-A"]').check();

  // Chain Mail and a Shield are 18. The Defense style is 1 more, and choosing another takes it off again.
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-vitals]")).toContainText("Armor Class 18,");
  await makerPage(maker, "options");
  await pick(maker, "style", "defense").check();
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-vitals]")).toContainText("Armor Class 19,");
  await makerPage(maker, "options");
  await pick(maker, "style", "archery").check();
  await expect(pick(maker, "style", "defense")).not.toBeChecked();
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-vitals]")).toContainText("Armor Class 18,");
  await makerPage(maker, "options");
  await pick(maker, "style", "defense").check();
  // Two kinds of weapon, from a list of their own.
  await chooseMasteries(step, ["Longsword", "Javelin"]);
  await expect(step.locator('[data-pick="masteries"] [data-pick-count]')).toContainText("2 of 2 chosen.");
  await expect(step.locator("[data-weapon-chosen]")).toHaveCount(2);
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-attacks]")).toContainText("Mastery, Sap:");

  // Spells: only the Paladin's own, only of a level they have slots for, and only as many as their table gives.
  const spells = maker.locator('[data-maker-step="spells"]');
  await makerPage(maker, "spells");
  await expect(spells.locator("[data-maker-spell-rule]")).toContainText("Only the class's own spells are offered, and only of a level they have spell slots for.");
  await expect(spells.locator("[data-maker-prepared]")).toContainText("0 of 4 chosen");
  // Fireball is no Paladin spell, and Aid is one of level 2, which a Paladin of level 3 has no slot for.
  await expect(spells.locator('[data-maker-spell="Fireball"]')).toHaveCount(0);
  await expect(spells.locator('[data-maker-spell="Aid"]')).toHaveCount(0);
  await expect(spells.locator('[data-maker-spell="Bless"]')).toHaveCount(1);
  // What the class always has prepared is said, and is not among the ones to choose.
  await expect(spells.locator("[data-maker-always]")).toHaveText("Always prepared, and counted against nothing: Divine Smite (Paladin's Smite, once without a spell slot before a Long Rest).");
  await expect(spells.locator('[data-maker-spell="Divine Smite"]')).toHaveCount(0);
  await makerPage(maker, "subclass");
  await path.locator("[data-maker-subclass]").check();
  await makerPage(maker, "spells");
  await expect(spells.locator("[data-maker-always]")).toContainText("Protection from Evil and Good (Oath of Devotion Spells), Shield of Faith (Oath of Devotion Spells)");
  await expect(spells.locator('[data-maker-spell="Shield of Faith"]')).toHaveCount(0);
  for (const name of ["Bless", "Command", "Cure Wounds", "Heroism"]) await spells.locator(`[data-maker-spell="${name}"]`).check();
  await expect(spells.locator('[data-maker-spell="Detect Magic"]')).toBeDisabled();
  // What a Human chooses: their size and an Origin feat.
  await makerPage(maker, "born");
  await maker.locator('[data-pick="size"] [data-pick-option="medium"] input').check();
  await maker.locator('[data-pick="feat"] [data-pick-option="alert"] input').check();
  await makerPage(maker, "check");
  await expect(maker.locator("[data-maker-open]")).toHaveCount(0);

  // Onto the sheet and saved: the choices are kept with the character.
  await maker.locator("[data-maker-take]").click();
  const taken = sheet.locator("[data-sheet-taken]");
  await expect(taken).toContainText("Fighting Style, Defense: 1 more Armor Class while they wear armour. The steps add it.");
  await expect(taken).toContainText("Weapon Mastery: Longsword (Sap) and Javelin (Slow).");
  await expect(taken).toContainText("Always prepared, beyond the ones they choose: Divine Smite (Paladin's Smite), Protection from Evil and Good (Oath of Devotion Spells) and Shield of Faith (Oath of Devotion Spells).");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!;
  expect(saved.character).toMatchObject({ cls: "class:paladin", level: 3, choices: { subclass: true, picks: { style: ["defense"], masteries: ["weapon:longsword", "weapon:javelin"] } } });
  expect(saved.vitals).toMatchObject({ ac: 19 });
  expect(saved.casting!.spells.map((s) => s.name)).toEqual(["Bless", "Command", "Cure Wounds", "Heroism", "Divine Smite", "Protection from Evil and Good", "Shield of Faith"]);
  expect(saved.casting!.spells.find((s) => s.name === "Divine Smite")).toMatchObject({ free: 1 });
  // Their own page now says what they are.
  await expect(page.locator("[data-person-class-words]")).toHaveText(/^Level 3 Paladin/);
  await expect(page.locator("[data-person-class-open]")).toHaveText("Class and sheet");

  // While playing: what the class lets them use, with what is left of each.
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await page.getByRole("button", { name: "Features", exact: true }).click();
  const uses = page.getByRole("group", { name: "Class features" });
  await expect(uses).toHaveAttribute("data-uses-of", "Sam Calloway");
  await expect(uses.locator(".use-title")).toContainText("Sam Calloway, Level 3 Paladin");
  await expect(uses.locator('[data-counted="lay-on-hands"] b')).toHaveText(/^15 of 15/);
  await expect(uses.locator('[data-counted="channel-divinity"] b')).toHaveText(/^2 of 2/);
  await uses.locator('[data-action="sacred-weapon"] .use-name').click();
  await expect(uses.locator("[data-use-says]")).toBeVisible();
  await uses.locator("[data-use-go]").click();
  await expect(bookLines(page).last()).toContainText("Class feature. Sam Calloway imbues their weapon with holy power (Sacred Weapon)");
  // The screen is gone once it is used, and opened again it says what is on.
  await expect(uses).toHaveCount(0);
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses.locator("[data-use-on]")).toHaveText("On now: Sacred Weapon.");
  await expect(uses.locator('[data-counted="channel-divinity"] b')).toHaveText(/^1 of 2/);
  await closeOver(page);

  // The attack has a tick for it, ticked already: Charisma 14 is 2 more on the roll. Strength 17 and the Proficiency Bonus are 5.
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const attack = page.getByRole("form", { name: "Attack" });
  const extras = attack.locator("[data-attack-extras]");
  await expect(extras.locator('[data-attack-extra="sacred-weapon"]')).toBeChecked();
  await expect(extras).toContainText("With the Sacred Weapon");
  await expect(attack.locator("[data-attack-plan]")).toContainText("d20 +7 against Armor Class 13.");
  await expect(attack.locator("[data-attack-plan]")).toContainText("Sacred Weapon: +2.");
  await extras.locator('[data-attack-extra="sacred-weapon"]').uncheck();
  await expect(attack.locator("[data-attack-plan]")).toContainText("d20 +5 against Armor Class 13.");
  await extras.locator('[data-attack-extra="sacred-weapon"]').check();
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  const blow = bookLines(page).last();
  await expect(blow).toHaveAttribute("data-attack", "hit");
  await expect(blow).toContainText("d20 rolled 12, plus 7, total 19 against Armor Class 13. It hits.");
  await expect(blow).toContainText("Sacred Weapon: +2.");
  // The mastery property chosen for the Longsword happens by itself after a hit.
  await expect(blow).toContainText("has Disadvantage on their next attack.");

  // Divine Smite once without a spell slot; after that only a slot casts it.
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const cast = page.getByRole("form", { name: "Cast" });
  await expect(cast.locator("[data-cast-slots]")).toContainText("Spell slots left: 3 of 3 at level 1.");
  await choose(cast, "Which spell", "Divine Smite");
  await expect(cast.locator("[data-cast-pay]")).toHaveText("Cast without a spell slot: once more before a Long Rest.");
  await expect(cast.locator("[data-cast-with-slot]")).not.toBeChecked();
  await cast.getByRole("button", { name: "Cast it" }).click();
  await expect(bookLines(page).last()).toContainText("Sam Calloway casts Divine Smite");
  // It went with the hit just made, and the next one waits for another hit (docs/rulebook.md R134).
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  await expect(bookLines(page).last()).toHaveAttribute("data-attack", "hit");
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(cast.locator("[data-cast-slots]")).toContainText("Spell slots left: 3 of 3 at level 1.");
  await choose(cast, "Which spell", "Divine Smite");
  await expect(cast.locator("[data-cast-with-slot]")).toHaveCount(0);
  // A spell slot is asked for in its place.
  await expect(cast.locator("[data-cast-pay]")).toHaveCount(0);
  await cast.getByRole("button", { name: "Cast it" }).click();
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(cast.locator("[data-cast-slots]")).toContainText("Spell slots left: 2 of 3 at level 1.");
  await closeOver(page);

  // A Long Rest brings the Channel Divinity, the spell slot and the free casting back, and the Sacred Weapon is over.
  await page.getByRole("button", { name: "Rest", exact: true }).click();
  const rest = page.getByRole("form", { name: "Rest" });
  await choose(rest, "Which rest", "Long Rest");
  await rest.getByRole("button", { name: "Take a Long Rest" }).click();
  await expect(bookLines(page).last()).toHaveAttribute("data-rest", "long");
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses.locator('[data-counted="channel-divinity"] b')).toHaveText(/^2 of 2/);
  await expect(uses.locator("[data-use-on]")).toHaveCount(0);
  await closeOver(page);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  await expect(cast.locator("[data-cast-slots]")).toContainText("Spell slots left: 3 of 3 at level 1.");
  await choose(cast, "Which spell", "Divine Smite");
  await expect(cast.locator("[data-cast-pay]")).toHaveText("Cast without a spell slot: once more before a Long Rest.");
  await closeOver(page);
  // With no weapon imbued the attack has no tick from their class.
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  await expect(attack.locator("[data-attack-plan]")).toContainText("d20 +5 against Armor Class 13.");
  await expect(attack.locator("[data-attack-extras]")).toHaveCount(0);
});

test("a Rogue's Sneak Attack is a tick on the attack, and the app rolls the dice their level gives", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { hpMax: 60, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false } } }));
  // The quick way: class and level, and the app fills the sheet.
  const sheet = await classFromOwnPage(page, worldId, "Sam Calloway");
  const start = await quickStart(sheet);
  await field(start, "Class").selectOption({ label: "Rogue" });
  await field(start, "Level").fill("5");
  await start.getByRole("button", { name: "Fill the sheet" }).click();
  await expect(sheet.locator("[data-sheet-taken]")).toContainText('A Rogue chooses a subclass at level 3. The rule book prints one, the Thief: "Make the choices step by step" takes it');
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await json(
    await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: {
        ...(await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[id("Sam Calloway")]!,
        attacks: [{ name: "Rapier", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Piercing" }], rider: "" }],
      },
    }),
  );

  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  const attack = page.getByRole("form", { name: "Attack" });
  const extras = attack.locator("[data-attack-extras]");
  await expect(extras.locator("[data-attack-extra]")).toHaveCount(2);
  await expect(extras.locator('[data-attack-extra="sneak-attack"]')).not.toBeChecked();
  await expect(extras).toContainText("Once a turn, with a Finesse or a Ranged weapon: 3d6 more");
  await expect(attack.locator("[data-attack-plan]")).toContainText("A hit deals 1d8 + 2 Piercing.");
  await extras.locator('[data-attack-extra="sneak-attack"]').check();
  await expect(attack.locator("[data-attack-plan]")).toContainText("Sneak Attack: 3d6 more.");
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  const blow = bookLines(page).last();
  await expect(blow).toHaveAttribute("data-attack", "hit");
  // 1d8 (a 3) + 2, and three d6 (a 3 each).
  await expect(blow.locator(".book-numbers")).toContainText("14 damage. 46 of 60 Hit Points.");
  await expect(blow).toContainText("Sneak Attack: 3d6 more.");
  // Once a turn: the tick is off again for the next attack.
  await page.getByRole("button", { name: "Attack", exact: true }).click();
  await expect(extras.locator('[data-attack-extra="sneak-attack"]')).not.toBeChecked();
});

test("going up a level asks what the class newly chooses, and keeps what was chosen before", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const id = await people(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const sheet = await classFromOwnPage(page, worldId, "Sam Calloway");
  const maker = await makeFrom(sheet, { cls: "Warlock", level: "1", background: "Acolyte", species: "Human" });
  // One invocation at level 1, and none that asks for level 2.
  await makerPage(maker, "options");
  await expect(maker.locator('[data-pick="invocations"] [data-pick-count]')).toContainText("0 of 1 chosen.");
  await expect(pick(maker, "invocations", "agonizing-blast")).toBeDisabled();
  await pick(maker, "invocations", "pact-of-the-tome").check();
  await makerPage(maker, "check");
  await maker.locator("[data-maker-take]").click();
  // Enough experience for level 2, typed in as a table that goes by milestones would.
  await field(sheet, "Experience Points").fill("300");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();

  await page.locator("[data-person-class-open]").click();
  await expect(sheet).toBeVisible();
  await sheet.locator("[data-level-open]").click();
  const rise = sheet.locator("[data-level-up]");
  await expect(rise.locator("[data-level-news]")).toContainText("Level 2 gives a Warlock: Magical Cunning.");
  // Three invocations at level 2: the one they have is ticked, and two more are asked for.
  const asks = rise.locator('[data-level-step="class"]');
  await expect(asks.locator('[data-pick="invocations"] [data-pick-count]')).toContainText("1 of 3 chosen: Pact of the Tome.");
  await expect(pick(asks, "invocations", "pact-of-the-tome")).toBeChecked();
  await expect(pick(asks, "invocations", "agonizing-blast:eldritch-blast")).toBeEnabled();
  await expect(pick(asks, "invocations", "ascendant-step")).toBeDisabled();
  await pick(asks, "invocations", "agonizing-blast:eldritch-blast").check();
  await pick(asks, "invocations", "mask-of-many-faces").check();
  await expect(asks.locator('[data-pick="invocations"] [data-pick-count]')).toContainText("3 of 3 chosen");
  await rise.locator("[data-level-take]").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const saved = (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[id("Sam Calloway")]!;
  expect(saved.character).toMatchObject({ level: 2, choices: { picks: { invocations: ["pact-of-the-tome", "agonizing-blast:eldritch-blast", "mask-of-many-faces"] } } });
  // Mask of Many Faces lets them cast Disguise Self without a spell slot: it is among their spells.
  expect(saved.casting!.spells.find((x) => x.name === "Disguise Self")).toMatchObject({ per: -1 });
});

test.describe("on a small touch screen", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test("a Warlock's choices, the Features part and the class ticks on an attack fit a phone and a finger", async ({ page, request }) => {
    const { worldId, storyId } = await openStory(page, request);
    const id = await people(request, worldId);
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    const sheet = await classFromOwnPage(page, worldId, "Sam Calloway");
    const maker = await makeFrom(sheet, { cls: "Warlock", level: "5", background: "Acolyte", species: "Human" });
    const step = maker.locator('[data-maker-step="options"]');
    // Twenty-eight invocations, three of them once for each cantrip they fit (3, 2 and 3), five to take: one that asks for more than they have says why and cannot be ticked.
    await makerPage(maker, "options");
    await expect(step.locator('[data-pick="invocations"] [data-pick-option]')).toHaveCount(33);
    await expect(step.locator('[data-pick="invocations"] [data-pick-count]')).toContainText("0 of 5 chosen.");
    await expect(pick(maker, "invocations", "thirsting-blade")).toBeDisabled();
    await expect(step.locator('[data-pick-option="thirsting-blade"]')).toContainText("It asks for Pact of the Blade.");
    await expect(step.locator('[data-pick-option="witch-sight"]')).toContainText("It asks for a Warlock of level 15.");
    await pick(maker, "invocations", "pact-of-the-blade").check();
    await expect(pick(maker, "invocations", "thirsting-blade")).toBeEnabled();
    await pick(maker, "invocations", "armor-of-shadows").check();
    await makerPage(maker, "spells");
    await expect(maker.locator("[data-maker-always]")).toContainText("Mage Armor (Armor of Shadows, without a spell slot)");

    const measure = (part: Locator) =>
      part.evaluate((el) => {
        const side = document.documentElement.clientWidth;
        const short: string[] = [];
        const over: string[] = [];
        let pressed = 0;
        for (const one of Array.from(el.querySelectorAll<HTMLElement>("label, summary, button"))) {
          const box = one.getBoundingClientRect();
          if (box.width === 0 && box.height === 0) continue;
          if (one.tagName === "LABEL" && !one.querySelector('input[type="checkbox"], input[type="radio"]')) continue;
          pressed += 1;
          const words = (one.textContent ?? "").trim().slice(0, 40);
          if (box.height < 44) short.push(`${words}: ${Math.round(box.height)}`);
          if (box.left < -0.5 || box.right > side + 0.5) over.push(words);
        }
        return { pressed, short, over, wide: document.documentElement.scrollWidth - side };
      });
    await makerPage(maker, "options");
    const steps = await measure(step);
    expect(steps.pressed).toBeGreaterThan(28);
    expect(steps.short).toEqual([]);
    expect(steps.over).toEqual([]);
    expect(steps.wide).toBeLessThanOrEqual(0);

    // In play, as a Barbarian of level 3 who took the subclass: Rage under Features, and its ticks on the attack.
    await page.getByRole("dialog", { name: /^Make / }).getByRole("button", { name: "Close" }).click();
    await sheet.getByRole("button", { name: "Cancel" }).click();
    await atRest(page);
    await json(
      await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, {
        data: {
          scores: { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 10 },
          proficiency: 2,
          vitals: { hpMax: 30, ac: 14, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true },
          attacks: [{ name: "Greataxe", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 12, plus: 3, kind: "Slashing" }], rider: "" }],
          character: { cls: "class:barbarian", level: 3, background: null, species: null, choices: { method: "own", scores: { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 10 }, subclass: true } },
        },
      }),
    );
    await page.goto(`/#/world/${worldId}/story/${storyId}`);
    await finished(page);
    await page.getByRole("button", { name: "Features", exact: true }).click();
    const uses = page.getByRole("group", { name: "Class features" });
    await expect(uses.locator('[data-counted="rage"] b')).toHaveText(/^3 of 3/);
    await uses.locator('[data-action="rage"] .use-name').click();
    const panel = await measure(uses);
    expect(panel.short).toEqual([]);
    expect(panel.over).toEqual([]);
    expect(panel.wide).toBeLessThanOrEqual(0);
    await uses.locator("[data-use-go]").click();
    await expect(uses).toHaveCount(0);
    await page.getByRole("button", { name: "Features", exact: true }).click();
    await expect(uses.locator("[data-use-on]")).toHaveText("On now: Rage.");
    await expect(uses.locator('[data-counted="rage"] b')).toHaveText(/^2 of 3/);
    await closeOver(page);

    await page.getByRole("button", { name: "Attack", exact: true }).click();
    const attack = page.getByRole("form", { name: "Attack" });
    const extras = attack.locator("[data-attack-extras]");
    await expect(extras.locator('[data-attack-extra="reckless-attack"]')).not.toBeChecked();
    await expect(extras.locator('[data-attack-extra="rage-damage"]')).toBeChecked();
    await expect(extras.locator('[data-attack-extra="frenzy"]')).not.toBeChecked();
    await expect(attack.locator("[data-attack-plan]")).toContainText("Rage Damage: 2 more.");
    await expect(attack.locator("[data-attack-plan]")).not.toContainText("Frenzy");
    // The Frenzy goes with a Reckless Attack, and is ticked and unticked with it.
    await extras.locator('[data-attack-extra="reckless-attack"]').check();
    await expect(extras.locator('[data-attack-extra="frenzy"]')).toBeChecked();
    await expect(attack.locator("[data-attack-plan]")).toContainText("Frenzy: 2d6 more.");
    await extras.locator('[data-attack-extra="reckless-attack"]').uncheck();
    await expect(extras.locator('[data-attack-extra="frenzy"]')).not.toBeChecked();
    const ticks = await measure(extras);
    // A Reckless Attack, Rage Damage and Frenzy.
    expect(ticks.pressed).toBe(3);
    expect(ticks.short).toEqual([]);
    expect(ticks.over).toEqual([]);
    expect(ticks.wide).toBeLessThanOrEqual(0);
  });
});
