import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: a casting without a spell slot that a feature gives goes on its own spell (docs/rulebook.md R150).
// Natural Recovery is asked for in a fight and on Cast; a Signature Spell goes before a spell slot does.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
type Press = (at: ReturnType<Page["locator"]>) => Promise<void>;

async function ready(page: Page, request: APIRequestContext, cls: string, level: number, picks: object, spells: string[], slots: number[]): Promise<void> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  const scores = { str: 10, dex: 10, con: 10, int: 16, wis: 16, cha: 10 };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, {
      data: {
        scores,
        proficiency: 3,
        vitals: { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 60, ac: 12, initiative: 9 },
        casting: { ability: cls === "wizard" ? "int" : "wis", level, slots, spells: spells.map((name) => ({ name })) },
        character: { cls: `class:${cls}`, level, background: null, species: null, choices: { method: "own", scores, subclass: true, picks } },
      },
    }),
  );
  await page.reload();
  await finished(page);
}

async function recovers(page: Page, press: Press): Promise<void> {
  await composer(page).fill("I step into the yard. This comes to blows: against Bandit; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(page.locator("[data-fight-turn]")).toHaveText("Your turn", { timeout: 15_000 });
  await press(button(page, "Cast"));
  const free = screen(page).locator("[data-cast-free]");
  // Not a Circle spell: nothing to ask for.
  await press(screen(page).getByRole("button", { name: /^Entangle/ }));
  await expect(free).toHaveCount(0);
  // A Circle spell goes on a slot until Natural Recovery is pressed.
  await press(screen(page).getByRole("button", { name: /^Blur/ }));
  await expect(free).toHaveText("Natural RecoveryNo spell slot, once before a Long Rest");
  await expect(free).toHaveAttribute("aria-pressed", "false");
  await press(free);
  await expect(free).toHaveAttribute("aria-pressed", "true");
  await press(button(page, "Cast Blur"));
  await expect(screen(page).locator("[data-cast]").last()).toContainText("Sam Calloway casts Blur");
  await press(button(page, "Features"));
  await expect(screen(page).locator('[data-counted="natural-recovery-spell"]')).toContainText("0 of 1");
}

const druid = ["druid", 6, { land: ["arid"] }, ["Blur", "Entangle"], [4, 3, 3]] as const;

test("Natural Recovery is pressed for a Circle spell in a fight, and is there for no other", async ({ page, request }) => {
  await ready(page, request, druid[0], druid[1], druid[2], [...druid[3]], [...druid[4]]);
  await recovers(page, (at) => at.click());
});

test("on a phone it is the same, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await ready(page, request, druid[0], druid[1], druid[2], [...druid[3]], [...druid[4]]);
  await recovers(page, (at) => at.tap());
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

test("on Cast a Signature Spell goes on its own casting first, and a spell slot can be asked for", async ({ page, request }) => {
  await ready(page, request, "wizard", 20, { signature: ["spell:fly", "spell:fireball"] }, ["Fly"], [4, 3, 3, 3]);
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.locator("form").filter({ has: page.locator("[data-cast-pay], [data-cast-with-slot]") });
  await expect(form.locator("[data-cast-pay]")).toHaveText("Cast without a spell slot: Signature Spells, once before a Short or a Long Rest.");
  const slot = form.locator("[data-cast-with-slot]");
  await expect(slot).not.toBeChecked();
  await slot.check();
  await expect(form.locator("select").filter({ hasText: "Level 3" })).toHaveValue("3");
});
