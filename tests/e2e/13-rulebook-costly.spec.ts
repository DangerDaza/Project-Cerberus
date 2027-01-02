import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: what a spell is cast with (docs/rulebook.md R267). Stoneskin asks for diamond dust worth 100 GP and uses it
// up; Hold Person asks for a Component Pouch, a focus or a piece of iron. Both say so before they are cast.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const look = async (page: Page, name: string): Promise<void> => {
  if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/${name}.png` });
};
const NO_FOCUS = "Hold Person asks for a straight piece of iron, or a Spellcasting Focus or a Component Pouch in its place";

/** Sam, who casts spells and carries what is given. */
async function ready(page: Page, request: APIRequestContext, pack: string): Promise<{ carried: () => Promise<string> }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, {
      data: {
        scores: { str: 10, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
        proficiency: 3,
        vitals: { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false, hpMax: 44, ac: 15, initiative: 9 },
        attacks: [{ name: "Mace", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 1, kind: "Bludgeoning" }], rider: "" }],
        casting: { ability: "wis", level: 7, slots: [4, 3, 3, 1], spells: ["Guiding Bolt", "Hold Person", "Stoneskin"].map((name) => ({ name })) },
      },
    }),
  );
  const goods = `/api/worlds/${at.worldId}/people/${sam}/goods`;
  await json(await request.put(goods, { data: { text: pack } }));
  await page.reload();
  await finished(page);
  return { carried: async () => (await json<{ things: { name: string }[] }>(await request.get(goods))).things.map((t) => t.name).join(", ") };
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("in a fight a spell says what it takes, and uses it up; one with nothing for it says why not", async ({ page, request }) => {
    const { carried } = await ready(page, request, "Mace\nDiamond dust worth 250 GP");
    await composer(page).fill("I step into the field. This comes to blows: against Ogre; for a fight in an open field.");
    await composer(page).press("Enter");
    await expect(screen(page)).toBeVisible({ timeout: 15_000 });
    await button(page, "Cast").click();
    await expect(spell(page, "Hold Person")).toBeDisabled();
    await expect(spell(page, "Hold Person")).toContainText("Not now");
    await screen(page).getByText("What each one does").click();
    await expect(screen(page)).toContainText(`Not now: ${NO_FOCUS}`);
    await look(page, "phone-why");
    await screen(page).getByText("What each one does").click();
    await spell(page, "Stoneskin").click();
    await expect(screen(page).locator("[data-cast-asks]")).toHaveText("It takes: 100 GP worth of Diamond dust, used up.");
    await screen(page).locator("[data-cast-asks]").scrollIntoViewIfNeeded();
    await look(page, "phone-asks");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator('[data-fighter-card="Sam Calloway"]').click();
    await button(page, "Cast Stoneskin").click();
    await expect(screen(page).locator(".book-line").filter({ hasText: "Stoneskin" }).last()).toContainText("It uses up");
    await look(page, "phone-cast");
    expect(await carried()).toContain("150 GP");
  });
});

test("on the Cast panel of a story the same is said", async ({ page, request }) => {
  await ready(page, request, "Mace\nDiamond dust worth 250 GP");
  await page.getByRole("button", { name: "Cast", exact: true }).click();
  const form = page.getByRole("form", { name: "Cast" });
  const list = form.getByRole("group", { name: "Which spell" });
  // The list folds itself away once a spell is filled in, which may come while it is being pressed.
  const pick = (name: string) =>
    expect(async () => {
      if (!(await list.isVisible())) await form.locator("[data-cast-spells] > summary").click({ timeout: 1000 });
      await list.getByText(name, { exact: true }).click({ timeout: 1000 });
    }).toPass();
  await pick("Hold Person");
  await expect(form.locator("[data-cast-barred]")).toContainText(NO_FOCUS);
  await expect(form.locator("[data-cast-why]")).toContainText(`It cannot be cast: ${NO_FOCUS}`);
  await look(page, "desk-why");
  await pick("Stoneskin");
  await expect(form.locator("[data-cast-asks]")).toHaveText("It takes: 100 GP worth of Diamond dust, used up.");
  await form.locator("[data-cast-asks]").scrollIntoViewIfNeeded();
  await look(page, "desk-asks");
});
