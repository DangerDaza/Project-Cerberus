import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openStory } from "./helpers.ts";

// The rule book: what a weapon asks of whoever holds it. A Heavy weapon in
// hands too weak for it is rolled with Disadvantage, nothing that takes two
// hands is used with a Shield on, every shot takes a piece of ammunition from
// what the shooter carries, and after a fight half of what was shot can be
// gathered. The Attack panel says each before the roll.
//
// The test server's d20 always comes up 12 and every other die 3.

const bookLines = (page: Page) => page.locator(".book-line");
const withWhat = (form: Locator, weapon: string): Promise<string[]> =>
  form
    .locator(".field")
    .filter({ has: form.page().locator(".field-label").getByText("With", { exact: true }) })
    .locator("select")
    .selectOption({ label: weapon });
const under = (page: Page, word: string) => page.locator(".next").getByRole("button", { name: word, exact: true });

const SCORES = { str: 10, dex: 16, con: 14, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longbow = { name: "Longbow", reach: "ranged", span: "range 150/600 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Piercing" }], rider: "" };
const greatsword = { name: "Greatsword", reach: "melee", span: "reach 5 ft.", bonus: 2, damage: [{ count: 2, sides: 6, plus: 0, kind: "Slashing" }], rider: "Heavy, Two-Handed." };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 2, damage: [{ count: 1, sides: 8, plus: 0, kind: "Slashing" }], rider: "" };

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

/** Sam has a bow, a Greatsword and a Longsword, and this written down as what he carries; Sarah has Hit Points to spare. */
async function ready(page: Page, request: APIRequestContext, carried: string, more: Record<string, unknown> = {}): Promise<At> {
  const at = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${at.worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${id("Sam Calloway")}/sheet`, {
      data: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 60, ac: 13, initiative: 9 }, attacks: [longbow, greatsword, longsword], ...more },
    }),
  );
  await json(await request.put(`/api/worlds/${at.worldId}/people/${id("Sarah")}/sheet`, { data: { vitals: { ...vitals, hpMax: 200, ac: 13, initiative: 8 }, attacks: [longsword] } }));
  if (carried) await json(await request.put(`/api/worlds/${at.worldId}/people/${id("Sam Calloway")}/goods`, { data: { text: carried } }));
  await page.reload();
  await finished(page);
  return { ...at, sam: id("Sam Calloway"), sarah: id("Sarah") };
}

/** A fight in which Sam shoots so many times, a round each, and which then ends. */
async function fought(request: APIRequestContext, at: At, shots: number): Promise<void> {
  const base = `/api/worlds/${at.worldId}/stories/${at.storyId}/book`;
  const fight = async (data: Record<string, unknown>): Promise<void> => {
    await json(await request.post(`${base}/fight`, { data }));
  };
  await fight({ do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "against", surprised: false }] });
  for (let i = 0; i < shots; i++) {
    await json(await request.post(`${base}/attack`, { data: { personId: at.sam, targetId: at.sarah, attack: "Longbow", how: "ranged" } }));
    await fight({ do: "next" });
    await fight({ do: "next" });
  }
  await fight({ do: "end" });
}

async function openAttack(page: Page) {
  const form = page.getByRole("form", { name: "Attack" });
  if (!(await form.isVisible())) await under(page, "Attack").click();
  await expect(form).toBeVisible();
  return form;
}

test("the Attack panel says what a weapon asks before the roll, and a shot takes an arrow", async ({ page, request }) => {
  const at = await ready(page, request, "3 Arrows\nRope");
  let attack = await openAttack(page);
  const plan = attack.locator("[data-attack-plan]");
  // The bow is the first attack on the sheet. It is Heavy, and a Dexterity of 16 is enough for it.
  await expect(plan).toContainText("It takes one arrow: they have 3.");
  await expect(plan).not.toContainText("Heavy:");
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  await expect(bookLines(page).last()).toContainText("One arrow is spent: 2 arrows left.");

  // The Greatsword asks for a Strength of 13, and theirs is 10.
  attack = await openAttack(page);
  await withWhat(attack, "Greatsword (+2, 2d6 Slashing)");
  await expect(plan).toContainText("The lower of two d20");
  await expect(plan).toContainText("Heavy: a Greatsword asks for a Strength of 13, and theirs is 10. Disadvantage.");
  await expect(plan).not.toContainText("It takes one");
  await attack.getByRole("button", { name: "Roll the attack" }).click();
  await expect(bookLines(page).last()).toContainText("Heavy: a Greatsword asks for a Strength of 13, and theirs is 10. Disadvantage.");
  await (await openAttack(page)).getByRole("button", { name: "Close" }).click();

  await under(page, "Belongings").click();
  const panel = page.getByRole("form", { name: "Belongings" });
  await expect(panel.locator('[data-thing="Arrows"]')).toContainText("2 Arrows");
  await panel.getByRole("button", { name: "Close" }).click();

  // With a Shield on, nothing is used with two hands: the panel says so, and nothing can be rolled.
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, {
      data: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 60, ac: 15, initiative: 9 }, attacks: [longbow, greatsword, longsword], worn: { armor: "", shield: true } },
    }),
  );
  await page.reload();
  await finished(page);
  attack = await openAttack(page);
  const cannot = attack.locator("[data-attack-cannot]");
  await expect(cannot).toContainText("No attack. Sam Calloway has a Shield on, and a Longbow is used with two hands.");
  await expect(attack.getByRole("button", { name: "Roll the attack" })).toBeDisabled();
  await withWhat(attack, "Greatsword (+2, 2d6 Slashing)");
  await expect(cannot).toContainText("a Greatsword is used with two hands. The Shield comes off on their sheet, where it says what they wear.");
  await expect(attack.getByRole("button", { name: "Roll the attack" })).toBeDisabled();
  await withWhat(attack, "Longsword (+2, 1d8 Slashing)");
  await expect(cannot).toHaveCount(0);
  await expect(attack.getByRole("button", { name: "Roll the attack" })).toBeEnabled();
});

test("the last arrow gone, the bow is refused before the roll, and after a fight half of what was shot is gathered", async ({ page, request }) => {
  const at = await ready(page, request, "5 Arrows");
  await fought(request, at, 5);
  await page.reload();
  await finished(page);

  const attack = await openAttack(page);
  await expect(attack.locator("[data-attack-cannot]")).toContainText("No attack. Sam Calloway has no arrows for the Longbow. Each shot takes one of what they carry: it is written down under Belongings.");
  await expect(attack.getByRole("button", { name: "Roll the attack" })).toBeDisabled();
  await attack.getByRole("button", { name: "Close" }).click();

  await under(page, "Belongings").click();
  const panel = page.getByRole("form", { name: "Belongings" });
  const gather = panel.locator("[data-goods-gather]");
  await expect(gather).toContainText("In the fight that just ended Sam Calloway shot 5 Arrows. A minute spent looking finds half again, rounded down, and the rest is lost.");
  await gather.getByRole("button", { name: "Gather 2 Arrows" }).click();
  await expect(gather).toHaveCount(0);
  await expect(panel.locator('[data-thing="Arrows"]')).toContainText("2 Arrows");
  await expect(bookLines(page).last()).toContainText("Sam Calloway spends a minute gathering what was shot in the fight: of 5 Arrows, 2 Arrows can be used again. The rest is lost.");
  await panel.getByRole("button", { name: "Close" }).click();

  // The bow shoots again.
  await expect((await openAttack(page)).locator("[data-attack-plan]")).toContainText("It takes one arrow: they have 2.");
});

test("on the fight's screen a weapon refused says why, and the next weapon strikes", async ({ page, request }) => {
  await ready(page, request, "", { worn: { armor: "", shield: true }, attacks: [greatsword, longsword] });
  await composer(page).fill("I step into the yard. This comes to blows: against Goblin Warrior; for a brawl in the yard.");
  await composer(page).press("Enter");
  const screen = page.locator("[data-fight-screen]");
  await expect(screen).toBeVisible({ timeout: 15_000 });
  await screen.getByRole("button", { name: "Attack", exact: true }).click();
  await screen.locator('[data-fighter-card="Goblin Warrior"]').click();
  const refusal = page.getByRole("alert").filter({ hasText: "Sam Calloway has a Shield on, and a Greatsword is used with two hands. The Shield comes off on their sheet, where it says what they wear." });
  await expect(refusal).toBeVisible();
  await refusal.getByRole("button", { name: "Dismiss" }).click();
  await expect(screen.locator("[data-attack]").filter({ hasText: "Sam Calloway" })).toHaveCount(0);
  await screen.getByRole("group", { name: "With what" }).getByRole("button", { name: /^Longsword/ }).click();
  await screen.locator('[data-fighter-card="Goblin Warrior"]').click();
  await expect(screen.locator("[data-attack]").filter({ hasText: "Sam Calloway" })).toHaveCount(1);
});

test("on a phone the refusal and the gathering fit, and the button is big enough for a thumb", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await ready(page, request, "9 Arrows", { worn: { armor: "", shield: true } });
  const fits = (): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const attack = await openAttack(page);
  await expect(attack.locator("[data-attack-cannot]")).toContainText("Sam Calloway has a Shield on, and a Longbow is used with two hands.");
  expect(await fits()).toBe(true);
  await attack.getByRole("button", { name: "Close" }).tap();

  // The Shield off, a fight with three shots in it.
  await json(
    await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, {
      data: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 60, ac: 13, initiative: 9 }, attacks: [longbow, greatsword, longsword] },
    }),
  );
  await fought(request, at, 3);
  await page.reload();
  await finished(page);
  await under(page, "Belongings").tap();
  const panel = page.getByRole("form", { name: "Belongings" });
  const go = panel.locator("[data-goods-gather-go]");
  await expect(go).toHaveText("Gather 1 Arrow");
  expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  expect(await fits()).toBe(true);
  await go.tap();
  await expect(panel.locator('[data-thing="Arrows"]')).toContainText("7 Arrows");
  await context.close();
});
