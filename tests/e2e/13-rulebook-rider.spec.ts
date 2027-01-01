import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: what a monster's hit does beyond its damage (docs/rulebook.md
// R218). A boar that runs at somebody throws them down, a centipede's bite
// leaves them sick until its next turn, and the panel of an attack says before
// the roll what the app will see to and what is left to whoever plays. And what
// goes on after the blow (R219): a fire that burns until it is put out.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const blows = (page: Page, who: string) => screen(page).locator("[data-attack]").filter({ hasText: who });

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const attack = (name: string, rider: string) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Slashing" }], rider });
const POISON = "And the target has the Poisoned condition until the start of the centipede's next turn.";
const RUSTS = "Nonmagical armor worn by the target takes a \u22121 penalty to the AC it offers.";

async function ready(page: Page, request: APIRequestContext, call: string, attacks: unknown[] = [attack("Shortsword", "")], more: { sarah?: number } = {}): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  for (const [name, initiative] of [["Sam Calloway", 9], ["Sarah", more.sarah ?? 8]] as const)
    await json(await request.put(`/api/worlds/${at.worldId}/people/${id(name)}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 60, ac: 11, initiative }, attacks } }));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the field. This comes to blows: ${call}.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

test("a boar runs at somebody, deals more for it and throws them down", async ({ page, request }) => {
  await ready(page, request, "against Boar; for a fight in an open field");
  await button(page, "End turn").click();
  const gore = blows(page, "Gore").first();
  await expect(gore).toContainText("came 20 feet or more straight at", { timeout: 20_000 });
  await expect(gore).toContainText("1d6 Piercing damage more.");
  await expect(gore).toContainText("is knocked to the ground.");
  // The book's own sentence is not left standing for somebody to see to.
  await expect(gore).not.toContainText("has the Prone condition");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a centipede's bite leaves somebody sick until its next turn", async ({ page, request }) => {
    await ready(page, request, "against Giant Centipede; for a fight in an open field");
    await button(page, "End turn").click();
    const bite = blows(page, "Bite").first();
    await expect(bite).toContainText("is sick with poison until Giant Centipede's next turn begins.", { timeout: 20_000 });
    await expect(bite).not.toContainText("has the Poisoned condition");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("somebody a magmin sets on fire burns as their turn begins, and puts it out on the ground", async ({ page, request }) => {
    await ready(page, request, "against Magmin; for a fight in an open field", undefined, { sarah: 7 });
    await button(page, "End turn").click();
    await expect(screen(page)).toContainText("is on fire, and burns as each of their turns begins until it is put out.", { timeout: 30_000 });
    const out = screen(page).locator('[data-grab="douse"]');
    await expect(out.first()).toBeVisible({ timeout: 20_000 });
    await expect(screen(page)).toContainText("Burning: 1d4 as their turn begins, 3.");
    await out.first().click();
    await expect(screen(page)).toContainText("until the fire is out.");
    await expect(out).toHaveCount(0);
  });
});

test("the attack's panel says what the app sees to, and what is left to whoever plays", async ({ page, request }) => {
  await ready(page, request, "against Goblin Warrior; for a fight in an open field", [attack("Beard", `${POISON} ${RUSTS}`)]);
  await button(page, "Attack").click();
  await screen(page).locator(".fight-choice-more").first().click();
  const plan = page.getByRole("form", { name: "Attack" }).locator("[data-attack-plan]");
  await expect(plan.locator("[data-rider-app]")).toHaveText(`The book adds, and the app sees to it: ${POISON}`);
  await expect(plan).toContainText(`The book adds, for you to see to: ${RUSTS}`);
});
