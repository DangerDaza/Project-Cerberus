import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: a werewolf's bite makes whoever falls with it into one, on the other side and played by the app, until
// the curse is lifted; and no rest heals what a mummy has touched (docs/rulebook.md R260).
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const SAM = "Sam Calloway";
const SARAH = "Sarah";
const WALTER = "Walter Brask";
const screen = (page: Page) => page.locator("[data-fight-screen]");
/** What is said beside somebody's name on their card. */
const beside = (page: Page, words: string) => screen(page).locator(".fighter-given").filter({ hasText: words });
const BITE =
  "If the target is a Humanoid, it is subjected to the following effect. Constitution Saving Throw: DC 15. Failure: The target is cursed. If the cursed target drops to 0 Hit Points, it instead becomes a Werewolf under the GM's control and has 10 Hit Points. Success: The target is immune to this werewolf's curse for 24 hours.";
const FIST =
  "If the target is a creature, it is cursed. While cursed, the target can't regain Hit Points, its Hit Point maximum doesn't return to normal when finishing a Long Rest, and its Hit Point maximum decreases by 10 (3d6) every 24 hours that elapse.";

async function street(page: Page, request: APIRequestContext) {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (who: string): number => world.people.find((p) => p.name === who)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "The bite", playerId: id(SAM), scene: { place: "The yard behind the shop", storyTime: "2026-03-03T19:40", weather: "Clear" }, castIds: [id(SARAH), id(WALTER)] },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  const scores = { str: 14, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: true, hpMax: 60, ac: 11, hitDice: { count: 5, die: 8 } };
  const hit = (name: string, rider: string) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider });
  const sheets = {
    [SAM]: { vitals: { ...vitals, initiative: 30 }, attacks: [], casting: { ability: "int", level: 9, slots: [4, 3, 3, 3, 1, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Remove Curse", per: 0, asLevel: 0 }] } },
    [SARAH]: { vitals: { ...vitals, initiative: 10 }, attacks: [hit("Shortsword", "")] },
    [WALTER]: { vitals: { ...vitals, hpMax: 90, initiative: 1, deathSaves: false }, attacks: [hit("Bite", BITE), hit("Rotting Fist", FIST)] },
  };
  for (const [who, more] of Object.entries(sheets)) await json(await request.put(`/api/worlds/${world.id}/people/${id(who)}/sheet`, { data: { scores, proficiency: 3, ...more } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  const book = async (path: string, data: object) => json<PlayState>(await request.post(`/api/worlds/${world.id}/stories/${storyId}/book/${path}`, { data }));
  return { sam: id(SAM), sarah: id(SARAH), walter: id(WALTER), book, at: `/#/world/${world.id}/story/${storyId}` };
}

async function turns(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const x = await street(page, request);
  await x.book("attack", { personId: x.walter, targetId: x.sarah, attack: "Bite" });
  await expect(page.getByText("The curse of it is in Sarah now: if they fall, they get up again as a Werewolf, and no longer themselves.").first()).toBeVisible();
  await x.book("fight", { do: "start", ground: "open", light: "bright", fighters: [x.sam, x.sarah, x.walter].map((personId) => ({ personId, side: personId === x.walter ? "against" : "with", surprised: false })) });
  await page.goto(`${x.at}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await expect(beside(page, "cursed")).toBeVisible();

  await x.book("hp", { personId: x.sarah, action: "damage", amount: 60, kind: "Slashing" });
  await expect(beside(page, "Werewolf now")).toBeVisible();
  if (name === "desk") await expect(screen(page).getByText("Sarah does not fall, and is a Werewolf now.")).toBeVisible();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/curse-turned-${name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await x.book("cast", { personId: x.sam, spell: "Remove Curse", slot: 3, targets: [x.sarah] });
  await expect(beside(page, "Werewolf now")).toHaveCount(0);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/curse-lifted-${name}.png` });
}

async function rests(page: Page, request: APIRequestContext, name: string): Promise<void> {
  const x = await street(page, request);
  await x.book("attack", { personId: x.walter, targetId: x.sarah, attack: "Rotting Fist" });
  // The form is filled in from what the page knows, so the blow has to be on it first.
  await expect(page.getByText(/Rotting Fist/).first()).toBeVisible();
  await page.getByRole("button", { name: "Rest", exact: true }).click();
  const form = page.getByRole("form", { name: "Rest" });
  await form.getByRole("button", { name: "Take a Short Rest" }).click();
  const line = page.locator('[data-rest="short"]');
  await expect(line).toContainText("No Hit Point Die spent, since nothing heals them (Rotting Fist)");
  if (PICTURES) await line.screenshot({ path: `${PICTURES}/curse-rest-${name}.png` });
}

for (const [name, size] of [["desk", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const) {
  test.describe(`on a ${name}`, () => {
    test.use({ viewport: size, hasTouch: name === "phone" });
    test("whoever a werewolf has bitten turns where they would fall, and is themselves again once the curse is lifted", async ({ page, request }) => turns(page, request, name));
    if (name === "desk") test("a rest says what keeps somebody cursed from healing", async ({ page, request }) => rests(page, request, name));
  });
}
