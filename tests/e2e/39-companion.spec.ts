import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import { subclassFile } from "../../src/shared/rulebook-subclass.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { kennelKeeper } from "../helpers/subclass.ts";
import { composer, finished, json, openStory, openPerson, offMap } from "./helpers.ts";

// A companion that a world's own subclass gives, on the fight's own screen: its
// attacks under its own name in its holder's turn, and what else it is told.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const HOUND = "Sam Calloway's Mastiff";
const axe = { name: "Axe", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };

/** Sam as a Kennel Keeper of level 7 with the big dog called, and a fight with an Ogre begun. */
async function fighting(page: Page, request: APIRequestContext): Promise<{ worldId: string }> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json<RulebookWorldView>(await request.post(`/api/worlds/${at.worldId}/rulebook/subclasses`, { data: { files: [{ name: "a.json", text: subclassFile(kennelKeeper) }] } }));
  const vitals = { hpMax: 60, ac: 25, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: true };
  const character = { cls: "class:ranger", level: 7, background: null, species: null, choices: null, path: { id: "kennel-keeper", picks: {} } };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${sam}/sheet`, { data: { scores: { str: 16, dex: 14, con: 14, int: 8, wis: 16, cha: 10 }, proficiency: 3, vitals, attacks: [axe], character } }));
  await page.reload();
  await finished(page);
  await json(await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/use`, { data: { personId: sam, action: "own-call", choice: "mastiff" } }));
  await page.reload();
  await finished(page);
  await composer(page).fill("I step into the yard. This comes to blows: against Ogre; for a brawl in the yard.");
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await offMap(page);
  return at;
}

for (const [device, size] of Object.entries({ desk: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } })) {
  test(`a companion strikes and is told what to do in its holder's turn, at a ${device}`, async ({ page, request }, info) => {
    await page.setViewportSize(size);
    await fighting(page, request);
    await expect(card(page, HOUND)).toContainText("32 of 32");
    await button(page, "Attack").click();
    const jaws = screen(page).locator(`[data-companion-attack="${HOUND}"]`);
    await expect(jaws).toContainText("Jaws");
    await jaws.click();
    await expect(jaws).toHaveAttribute("aria-pressed", "true");
    await page.screenshot({ path: info.outputPath("choices.png") });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await card(page, "Ogre").click();
    await expect(screen(page)).toContainText("says a word to");
    await expect(screen(page)).toContainText(`${HOUND} hits Ogre with Jaws`);
    // It has had its strike, and Sam still has both attacks.
    await button(page, "Attack").click();
    await expect(jaws).toBeDisabled();
    await expect(screen(page).getByRole("button", { name: /^Axe/ })).toBeEnabled();
    await card(page, "Ogre").click();
    await expect(screen(page)).toContainText("One more attack this turn");

    // One thing more, after a word this turn.
    await button(page, "Features").click();
    const more = page.locator('[data-action="own-more"]');
    await more.locator(".use-name").click();
    await more.locator("[data-use-choice]").selectOption({ label: "Guard itself (Dodge)" });
    await page.screenshot({ path: info.outputPath("features.png") });
    await more.locator("[data-use-go]").click();
    await expect(more).toHaveAttribute("data-blocked", "");
    await page.keyboard.press("Escape");
    await expect(screen(page)).toContainText(`${HOUND} guards itself`);
    await button(page, "End turn").click();
    await expect(screen(page)).toContainText("Round 2");
    await page.screenshot({ path: info.outputPath("later.png") });
  });
}

test("a companion that is held gets free at a word", async ({ page, request }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { worldId } = await fighting(page, request);
  const ogre = (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people.find((p) => p.name === "Ogre")!.id;
  // By the plain rules the Ogre goes for who struck it last, whoever stands nearer (docs/rulebook.md R210).
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full", foesPlain: true } }));
  const claw = { name: "Claw", reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 1, sides: 4, plus: 1, kind: "Slashing" }], rider: "The target has the Grappled condition (escape DC 13)." };
  await json(await request.put(`/api/worlds/${worldId}/people/${ogre}/sheet`, { data: { vitals: { hpMax: 90, ac: 11, speed: 40, initiative: -1, resist: [], immune: [], vulnerable: [], deathSaves: false }, attacks: [claw] } }));
  await page.reload();
  await button(page, "Attack").click();
  await screen(page).locator(`[data-companion-attack="${HOUND}"]`).click();
  await card(page, "Ogre").click();
  await expect(screen(page)).toContainText(`${HOUND} hits Ogre with Jaws`);
  // The Ogre goes for who struck it last, and its claw holds on.
  await button(page, "End turn").click();
  await expect(screen(page)).toContainText("Round 2");
  const free = button(page, `${HOUND}: get free of Ogre`);
  await expect(free).toBeEnabled();
  await page.screenshot({ path: info.outputPath("held.png") });
  await free.click();
  await expect(screen(page)).toContainText(`${HOUND} is free.`);
  await expect(free).toHaveCount(0);
});

test("its sheet has nothing to fill in", async ({ page, request }) => {
  const { worldId } = await fighting(page, request);
  await page.goto(`/#/world/${worldId}/people`);
  await openPerson(page, worldId, HOUND, "Attributes");
  await page.locator(`[data-sheet-of="${HOUND}"]`).click();
  await expect(page.locator(`[data-companion-sheet="${HOUND}"]`)).toContainText("Jaws");
  await page.screenshot({ path: test.info().outputPath("sheet.png") });
});
