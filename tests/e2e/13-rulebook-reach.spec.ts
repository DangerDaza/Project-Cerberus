import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// What a class gives reaches as far as the book says, in a fight on a map (docs/rulebook.md R221). Sam is a Paladin:
// Lay On Hands offers only who stands beside them and names the others, and who stands in the aura is the map's to say.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const uses = (page: Page) => page.getByRole("group", { name: "Class features" });
const beyond = (page: Page) => uses(page).locator("[data-use-beyond]");

const SCORES = { str: 16, dex: 12, con: 14, int: 10, wis: 12, cha: 16 };
const vitals = { hpMax: 60, ac: 16, speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: true };
const sword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const plain = { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, attacks: [sword] };

interface At {
  story: string;
  sam: number;
  sarah: number;
  walter: number;
}

/** Sam, a Paladin of level 10, and Sarah fight Walter Brask in an open field. Sam comes first. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const [sam, sarah, walter] = [id("Sam Calloway"), id("Sarah"), id("Walter Brask")];
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "The far side of the field", playerId: sam, scene: { place: "The field behind the houses", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [sarah, walter], opening: "Three of them meet in the field behind the houses." },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full", foesPlain: true } }));
  const sheets: [number, object][] = [
    [sam, { remade: true, scores: SCORES, proficiency: 4, vitals: { ...vitals, initiative: 9 }, attacks: [sword], character: { cls: "class:paladin", level: 10, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: true } } }],
    [sarah, { ...plain, vitals: { ...vitals, initiative: 4 } }],
    [walter, { ...plain, vitals: { ...vitals, initiative: 1 } }],
  ];
  for (const [who, data] of sheets) await json(await request.put(`/api/worlds/${world.id}/people/${who}/sheet`, { data }));
  const story = `/api/worlds/${world.id}/stories/${storyId}`;
  const fighters = [[sam, "with"], [sarah, "with"], [walter, "against"]].map(([personId, side]) => ({ personId, side, surprised: false }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  await json(await request.post(`${story}/book/fight`, { data: { do: "start", ground: "open", fighters } }));
  await page.goto("about:blank");
  await page.goto(`/#/world/${world.id}/story/${storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return { story, sam, sarah, walter };
}
const features = async (page: Page): Promise<void> => void (await screen(page).getByRole("button", { name: "Features", exact: true }).click());

test("hands are laid on whoever stands beside them, and the aura is measured", async ({ page, request }) => {
  const at = await begin(page, request);
  await features(page);
  await uses(page).getByRole("button", { name: /^Lay On Hands/ }).first().click();
  await expect(uses(page).locator("[data-use-target] option")).toHaveText(["Sam Calloway", "Sarah"]);
  await expect(beyond(page)).toHaveText("Too far away from there, or out of sight: Walter Brask.");
  if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/reach-wide.png` });
  // The same is refused when it is asked for all the same, and nothing of the pool is spent on it.
  const asked = await request.post(`${at.story}/book/use`, { data: { personId: at.sam, action: "lay-on-hands", target: at.walter, amount: 5 } });
  expect(asked.status()).toBe(409);
  expect(await asked.text()).toMatch(/Walter Brask is \d+ feet away, too far to touch\. Walk up first\./);
  // Sarah stands in the aura without anybody saying so, and her saving throw has Sam's 3.
  const after = await json<PlayState>(await request.post(`${at.story}/check`, { data: { personId: at.sarah, kind: "save", ability: "wis", skill: null, dc: 14, why: "" } }));
  const roll = after.messages.flatMap((m): DiceRoll[] => (m.dice ? [m.dice] : [])).at(-1)!;
  expect(roll).toMatchObject({ total: 15, check: { success: true } });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("who is too far is named, and the aura says that the map sees to it", async ({ page, request }) => {
    await begin(page, request);
    await features(page);
    await expect(uses(page)).toContainText("The app sees on the fight's map who stands in it.");
    await uses(page).getByRole("button", { name: /^Lay On Hands/ }).first().click();
    await expect(beyond(page)).toContainText("Walter Brask");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (process.env.LOOK) await page.screenshot({ path: `${process.env.LOOK}/reach-phone.png` });
  });
});
