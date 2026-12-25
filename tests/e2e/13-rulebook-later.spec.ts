import { expect, test, type Locator } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { finished, json, openStory } from "./helpers.ts";

// What the second reading of Full against the rule book changed on the screen
// (docs/rulebook-check.md): a spell whose saving throw comes later than the
// casting, a spell slot that needs no Concentration, and a saving throw of
// someone who is down.
//
// The test server's d20 always comes up 12.

const field = (form: Locator, label: string): Locator =>
  form.locator(".field").filter({ has: form.page().locator(".field-label").getByText(label, { exact: true }) }).locator("input, select");

test("the Cast panel waits with a saving throw that comes later, and Check knows who is down", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  const vitals = { speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], ac: 13 };
  await json(
    await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: {
        scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 },
        proficiency: 3,
        vitals: { ...vitals, hpMax: 24, deathSaves: false },
        casting: { ability: "wis", level: 9, slots: [4, 3, 3, 3, 1], spells: ["Sanctuary", "Bestow Curse"].map((name) => ({ name })) },
      },
    }),
  );
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Nine Coins")}/sheet`, { data: { vitals: { ...vitals, hpMax: 40, deathSaves: true } } }));
  await page.reload();
  await finished(page);

  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  const plan = form.locator("[data-cast-plan]");
  await field(form, "Which spell").selectOption("Sanctuary");
  await expect(plan).toContainText('Its saving throw comes later, in the moment the spell names: tick "It is already cast" then.');
  await expect(plan).not.toContainText("Each target makes");
  await form.getByRole("button", { name: "Cast it" }).click();
  const line = page.locator(".book-line").last();
  await expect(line).toContainText("Spell. Sam Calloway casts Sanctuary");
  await expect(line).not.toContainText("Saving throw");
  // Someone strikes at whoever it protects: now it is rolled, and no slot is spent.
  await form.getByLabel("It is already cast: only roll it again").check();
  await expect(plan).toContainText("Each target makes a Wisdom saving throw against 14.");

  // The highest slot needs no Concentration, a lower one does.
  await form.getByLabel("It is already cast: only roll it again").uncheck();
  await field(form, "Which spell").selectOption("Bestow Curse");
  await expect(plan).toContainText("It needs Concentration.");
  await field(form, "Spell slot").selectOption("5");
  await expect(plan).not.toContainText("Concentration");
  await form.getByRole("button", { name: "Close" }).click();

  // Someone lying unconscious fails a Dexterity saving throw, and the panel says so before the button is pressed.
  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/hp`, { data: { personId: id("Nine Coins"), action: "damage", amount: 40 } }));
  await page.reload();
  await finished(page);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const check = page.getByRole("form", { name: "Roll a check" });
  await field(check, "Who rolls").selectOption({ label: "Nine Coins" });
  await field(check, "What kind of roll").selectOption("save");
  await field(check, "Ability").selectOption("dex");
  await expect(check.locator("[data-check-plan]")).toContainText("No roll");
  await expect(check.locator("[data-check-plan]")).toContainText("Unconscious: this saving throw fails without a roll.");
});
