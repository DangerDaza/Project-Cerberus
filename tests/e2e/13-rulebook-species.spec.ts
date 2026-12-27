import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { closeOver, closeRoll, finished, json, openRoll, openStory, replies, say } from "./helpers.ts";

// The rule book: what a species gives, held by the app and not left to the
// player. A roll knows which condition it is made against, an Orc is kept on
// their feet once before each Long Rest, and what a species can use is under
// Features beside what the class gives.
//
// The test server's d20 always comes up 12 and every other die 3. The stand-in
// narrator asks for a roll when the player's line says "This needs a saving
// throw: Wisdom, medium, against Frightened."

function field(scope: Page | Locator, label: string): Locator {
  const page = "goto" in scope ? scope : scope.page();
  return scope.locator(".field").filter({ has: page.locator(".field-label").getByText(label, { exact: true }) }).locator("input, select, textarea");
}

const bookLines = (page: Page) => page.locator(".book-line");
const checks = (page: Page) => page.locator(".check-line");
const askCard = (page: Page) => page.getByRole("region", { name: "The narrator asks for a roll" });
const standing = (page: Page, name: string) => page.locator(`[data-standing-of="${name}"]`);

const SCORES = { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 10 };

async function sam(request: APIRequestContext, worldId: string): Promise<number> {
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  return world.people.find((p) => p.name === "Sam Calloway")!.id;
}

/** Their sheet, with a class and a species and nothing chosen by hand. */
async function born(request: APIRequestContext, worldId: string, personId: number, cls: string, species: string, level = 1): Promise<void> {
  await json(
    await request.put(`/api/worlds/${worldId}/people/${personId}/sheet`, {
      data: {
        scores: SCORES,
        proficiency: 2,
        saves: ["str", "con"],
        vitals: { hpMax: 20, ac: 14, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true },
        character: { cls: `class:${cls}`, level, background: null, species: `species:${species}`, choices: null },
      },
    }),
  );
}

test("an Orc's Adrenaline Rush is under Features, and Relentless Endurance holds them at 1 Hit Point once before a Long Rest", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const id = await sam(request, worldId);
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await born(request, worldId, id, "fighter", "orc", 2);
  await page.reload();
  await finished(page);

  // What the species counts is beside what the class counts.
  await page.getByRole("button", { name: "Features", exact: true }).click();
  const uses = page.getByRole("group", { name: "Class features" });
  await expect(uses.locator('[data-counted="second-wind"] b')).toHaveText(/^2 of 2/);
  await expect(uses.locator('[data-counted="adrenaline-rush"] b')).toHaveText(/^2 of 2/);
  await expect(uses.locator('[data-counted="relentless-endurance"] b')).toHaveText(/^1 of 1/);
  // Relentless Endurance is not pressed: it happens by itself.
  await expect(uses.locator('[data-action="relentless-endurance"]')).toHaveCount(0);

  // Adrenaline Rush: Temporary Hit Points equal to their Proficiency Bonus.
  await uses.locator('[data-action="adrenaline-rush"] .use-name').click();
  await uses.locator("[data-use-go]").click();
  await expect(uses).toHaveCount(0);
  await expect(bookLines(page).last()).toContainText("Sam Calloway takes the Dash action on a rush of adrenaline");
  await expect(bookLines(page).last()).toContainText("Temporary Hit Points: 2, their Proficiency Bonus.");
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses.locator('[data-counted="adrenaline-rush"] b')).toHaveText(/^1 of 2/);
  await closeOver(page);

  // A blow that would bring them to 0, and is not Massive Damage: 1 Hit Point instead.
  await page.getByRole("button", { name: "Hit Points", exact: true }).click();
  const form = page.getByRole("form", { name: "Hit Points" });
  await expect(standing(page, "Sam Calloway")).toContainText("20 of 20");
  await field(form, "How many").fill("25");
  await form.locator("[data-hp-blow] > summary").click();
  await field(form, "Type of damage").selectOption("Slashing");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(form).toBeHidden();
  await page.getByRole("button", { name: "Hit Points", exact: true }).click();
  await expect(standing(page, "Sam Calloway")).toContainText("1 of 20");
  await expect(standing(page, "Sam Calloway")).not.toHaveAttribute("data-state", "dying");
  await expect(bookLines(page).last()).toContainText(
    "It should have brought Sam Calloway down, and it does not: Relentless Endurance holds them at the last of their strength, once until they have had a long rest.",
  );
  await expect(bookLines(page).last().locator(".book-numbers")).toContainText("Relentless Endurance: 1 Hit Point instead of 0, and it is spent until a Long Rest");

  // It is spent: the next such blow brings them down.
  await field(form, "How many").fill("5");
  await form.getByRole("button", { name: "Deal it" }).click();
  await expect(bookLines(page).last()).toContainText("Sam Calloway falls: unconscious and dying.");
  await expect(form).toBeHidden();
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses.locator('[data-counted="relentless-endurance"] b')).toHaveText(/^0 of 1/);
});

test("a Halfling's Brave counts when a saving throw is against being Frightened: by a tick, or because the narrator said so", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const id = await sam(request, worldId);
  // The edge a species has against a condition counts in a world played Light too.
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "light" } }));
  await born(request, worldId, id, "rogue", "halfling");
  // A sheet made before the app knew the trait has it all the same.
  const view = await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.sheets[id]!.features).toContain("brave");
  await page.reload();
  await finished(page);

  await openRoll(page);
  const check = page.getByRole("form", { name: "Roll a check" });
  const plan = check.locator("[data-check-plan]");
  // The tick is offered for a saving throw only: Brave says nothing of an ability check.
  await expect(check.locator('[data-check-against="frightened"]')).toHaveCount(0);
  await field(check, "What kind of roll").selectOption("save");
  await field(check, "Ability").selectOption("wis");
  const tick = check.locator('[data-check-against="frightened"]');
  await expect(tick).not.toBeChecked();
  await expect(check).toContainText("This is a saving throw to avoid or end the Frightened condition (Brave)");
  await expect(plan).not.toContainText("Brave");
  await tick.check();
  await expect(plan).toContainText("Brave: Advantage on a saving throw to avoid or end the Frightened condition.");
  await check.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(check).toBeHidden();
  await expect(checks(page).last()).toContainText("Brave: Advantage on a saving throw to avoid or end the Frightened condition.");

  // The narrator says what the roll is against: nothing is left to tick, and the edge is counted.
  await say(page, "I stand my ground. This needs a saving throw: Wisdom, medium, against Frightened.");
  await expect(askCard(page)).toContainText("against the Frightened condition");
  await expect(askCard(page).locator('[data-check-against="frightened"]')).toHaveCount(0);
  await expect(askCard(page)).toContainText("Brave: Advantage on a saving throw to avoid or end the Frightened condition.");
  // The narrator writes on from the roll: wait for that reply before the next line is said.
  const before = await replies(page).count();
  await askCard(page).getByRole("button", { name: "Roll", exact: true }).click();
  await expect(checks(page)).toHaveCount(2);
  await expect(checks(page).last()).toContainText("Brave: Advantage on a saving throw to avoid or end the Frightened condition.");
  await expect(replies(page)).toHaveCount(before + 1);
  await finished(page);

  // Asked without saying so, the card offers the tick.
  await say(page, "I hold the door. This needs a saving throw: Wisdom, medium.");
  await expect(askCard(page).locator('[data-check-against="frightened"]')).not.toBeChecked();
  await expect(askCard(page)).not.toContainText("Brave: Advantage");
  await askCard(page).locator('[data-check-against="frightened"]').check();
  await expect(askCard(page)).toContainText("Brave: Advantage on a saving throw to avoid or end the Frightened condition.");
  await askCard(page).getByRole("button", { name: "Roll", exact: true }).click();
  await expect(checks(page)).toHaveCount(3);
  await expect(checks(page).last()).toContainText("Brave: Advantage");
});

test.describe("on a small touch screen", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test("the tick for what a saving throw is against, and a species' features, fit a phone and a finger", async ({ page, request }) => {
    const { worldId } = await openStory(page, request);
    const id = await sam(request, worldId);
    await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
    await born(request, worldId, id, "fighter", "dwarf", 2);
    await page.reload();
    await finished(page);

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

    await openRoll(page);
    const check = page.getByRole("form", { name: "Roll a check" });
    await field(check, "What kind of roll").selectOption("save");
    await field(check, "Ability").selectOption("con");
    await expect(check).toContainText("This is a saving throw to avoid or end the Poisoned condition (Dwarven Resilience)");
    await check.locator('[data-check-against="poisoned"]').check();
    await expect(check.locator("[data-check-plan]")).toContainText("Dwarven Resilience: Advantage on a saving throw to avoid or end the Poisoned condition.");
    const form = await measure(check);
    expect(form.short).toEqual([]);
    expect(form.over).toEqual([]);
    expect(form.wide).toBeLessThanOrEqual(0);
    await closeRoll(page);

    // Stonecunning, as many times as their Proficiency Bonus, back with a Long Rest.
    await page.getByRole("button", { name: "Features", exact: true }).click();
    const uses = page.getByRole("group", { name: "Class features" });
    await expect(uses.locator('[data-counted="stonecunning"] b')).toHaveText(/^2 of 2/);
    await uses.locator('[data-action="stonecunning"] .use-name').click();
    const panel = await measure(uses);
    expect(panel.short).toEqual([]);
    expect(panel.over).toEqual([]);
    expect(panel.wide).toBeLessThanOrEqual(0);
    await uses.locator("[data-use-go]").click();
    await expect(uses).toHaveCount(0);
    await page.getByRole("button", { name: "Features", exact: true }).click();
    await expect(uses.locator('[data-counted="stonecunning"] b')).toHaveText(/^1 of 2/);
  });
});
