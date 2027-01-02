import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, offMap, openStory, doorsOpen } from "./helpers.ts";

// Whoever fights beside the player takes their own turn (docs/rulebook.md R179): by themselves, with the reason in a
// line, unless the player takes it over. The test server's worlds are started the other way (CERBERUS_PARTY), so that
// every other fight's test makes their moves by hand; this one switches it on, as the world's page does.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });

const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };

async function ready(page: Page, request: APIRequestContext, against = "Ogre", plus = 3, pack = ""): Promise<string> {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full", partyActs: true } }));
  const sheet = (hpMax: number, initiative: number) => ({ vitals: { ...vitals, hpMax, ac: 15, initiative }, attacks: [{ ...longsword, damage: [{ ...longsword.damage[0]!, plus }] }] });
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/sheet`, { data: sheet(40, 9) }));
  await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/sheet`, { data: sheet(40, 8) }));
  if (pack) await json(await request.put(`/api/worlds/${worldId}/people/${id("Sarah")}/goods`, { data: { text: pack } }));
  await page.reload();
  await finished(page);
  await composer(page).fill(`I step into the yard. This comes to blows: against ${against}; beside Sarah; for an ambush in the yard.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await expect(turn(page)).toHaveText("Your turn");
  return worldId;
}

test("a companion takes their own turn and says why, and Take it back gives it to the player", async ({ page, request }) => {
  await ready(page, request);
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  await expect(button(page, "Take over")).toBeVisible();
  await expect(button(page, "Let them decide")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("deciding.png") });
  // Nobody presses anything: she acts, the ogre acts, and it is the player's turn again.
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
  await expect(screen(page)).toContainText("Sarah goes for Ogre.");
  await expect(card(page, "Ogre")).not.toContainText("Unhurt");

  await page.screenshot({ path: test.info().outputPath("decided.png") });

  // Taken back, her turn is the player's to make, and nothing plays it for them.
  await button(page, "Take it back").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  await expect(card(page, "Ogre")).toContainText("Unhurt");
  await expect(button(page, "Let them decide")).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(turn(page)).toHaveText("Sarah's turn");
  await button(page, "Let them decide").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
});

test("a turn taken over waits for the player, and so does one begun for them", async ({ page, request }) => {
  await ready(page, request);
  // Without the squares a press on the ogre is an attack, wherever she stands.
  await offMap(page);
  await button(page, "End turn").click();
  await button(page, "Take over").click();
  await expect(button(page, "Let them decide")).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(turn(page)).toHaveText("Sarah's turn");
  await card(page, "Ogre").click();
  await expect(card(page, "Ogre")).not.toContainText("Unhurt");
  await page.waitForTimeout(3000);
  await expect(turn(page)).toHaveText("Sarah's turn");
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
});

test("a companion throws what is in their pack where no blow of theirs gets to anybody (R266)", async ({ page, request }) => {
  await ready(page, request, "Ogre", -3, "3 Acid");
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Sarah throws a vial of acid at Ogre.", { timeout: 20_000 });
  await expect(screen(page)).toContainText("Sarah has something in their pack for Ogre.");
  if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/thrown.png` });
});

test("the world's page has the switch", async ({ page, request }) => {
  const worldId = await ready(page, request);
  await page.goto(`/#/world/${worldId}/rulebook`);
  const tick = page.locator("[data-party-acts]");
  await expect(tick).toBeChecked();
  await tick.click();
  await expect(tick).not.toBeChecked();
  const foes = page.locator("[data-foes-think]");
  await expect(foes).toBeChecked();
  await foes.click();
  await expect(foes).not.toBeChecked();
  const asks = page.locator("[data-party-asks]");
  await expect(asks).not.toBeChecked();
  await asks.click();
  await expect(asks).toBeChecked();
  await page.screenshot({ path: test.info().outputPath("ticks.png"), fullPage: true });
  const view = await json<{ setting: { partyActs: boolean; foesPlain?: true; partyAsks?: true } }>(await request.get(`/api/worlds/${worldId}/rulebook`));
  expect(view.setting).toMatchObject({ partyActs: false, foesPlain: true, partyAsks: true });
});

test("a beast that is badly hurt runs, and the fight is over with nobody left against them (R210)", async ({ page, request }) => {
  // A Wolf has 11 Hit Points, and the blow takes 9 of them.
  await ready(page, request, "Wolf", 6);
  await offMap(page);
  await card(page, "Wolf").click();
  await expect(card(page, "Wolf")).not.toContainText("Unhurt");
  await button(page, "End turn").click();
  await button(page, "Take over").click();
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Wolf has had enough, and runs.", { timeout: 20_000 });
  await expect(screen(page)).toContainText("Nobody against you is still standing.");
  await page.screenshot({ path: test.info().outputPath("ran.png") });
});

test("between two who are as good as each other, the AI says which, where the world is set to it (R211)", async ({ page, request }) => {
  const worldId = await ready(page, request, "Bandit x2");
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { partyAsks: true } }));
  await offMap(page);
  await button(page, "End turn").click();
  // Left alone the app takes the first of the two. The stand-in always says the second.
  await expect(screen(page)).toContainText("Sarah goes for Bandit 2.", { timeout: 20_000 });
  await expect(screen(page)).not.toContainText("Sarah goes for Bandit 1.");
});
