import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { doorsOpen, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rule book: a rope somebody is tied up with (docs/rulebook.md R270), oil that is poured out and lit (R271), and the
// storm that Call Lightning takes hold of (R272). And a Roper, whose tentacle is struck off (R273).
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const map = (page: Page) => page.locator("[data-fight-map]");
const piece = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const go = (page: Page) => page.locator("[data-map-go]");
const items = (page: Page) => page.getByRole("group", { name: "Things carried" });
const turn = (page: Page) => page.locator("[data-fight-turn]");
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const look = async (page: Page, name: string): Promise<void> => void (process.env.LOOK && (await page.screenshot({ path: `${process.env.LOOK}/${name}.png` })));

const SCORES = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const sword = { name: "Shortsword", reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" }], rider: "" };

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  walter: number;
}

/** Sam with what is in their pack, and Walter Brask, in a field in the rain. */
async function story(page: Page, request: APIRequestContext, pack: string, weather = "Rain", more: Record<string, unknown> = {}): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The field behind the house", storyTime: "2026-03-03T19:40", weather }, castIds: [id("Walter Brask")], opening: "Sam steps out." },
    }),
  );
  await json(await request.put(`/api/worlds/${world.id}/rulebook`, { data: { mode: "full" } }));
  const sheets = {
    "Sam Calloway": { proficiency: 3, vitals: { ...vitals, hpMax: 44, ac: 15, initiative: 9 }, attacks: [sword], character: { cls: "class:fighter", level: 5 }, ...more },
    "Walter Brask": { vitals: { ...vitals, hpMax: 60, ac: 12, initiative: 1 }, attacks: [sword] },
  };
  for (const [name, sheet] of Object.entries(sheets)) await json(await request.put(`/api/worlds/${world.id}/people/${id(name)}/sheet`, { data: { scores: SCORES, ...sheet } }));
  await json(await request.put(`/api/worlds/${world.id}/people/${id("Sam Calloway")}/goods`, { data: { text: pack } }));
  await page.goto(`/#/world/${world.id}/story/${storyId}`);
  await finished(page);
  return { worldId: world.id, storyId, sam: id("Sam Calloway"), walter: id("Walter Brask") };
}

/** One of the story's own buttons. On a phone most of them are on the sheet that *More* opens. */
const tool = async (page: Page, name: string, phone: boolean): Promise<void> => {
  if (phone) await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name, exact: true }).first().click();
};

const fight = async (page: Page, request: APIRequestContext, at: At): Promise<void> => {
  const fighters = [
    { personId: at.sam, side: "with", surprised: false },
    { personId: at.walter, side: "against", surprised: false },
  ];
  await json(await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/fight`, { data: { do: "start", ground: "open", fighters } }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(page.locator(".wipe")).toHaveCount(0);
};

const placeOf = async (page: Page, name: string): Promise<[number, number]> => (await piece(page, name).getAttribute("data-at"))!.split(",").map(Number) as [number, number];

async function press(page: Page, x: number, y: number): Promise<void> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  await page.mouse.click(box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - top!) * cell!);
}

for (const [name, viewport] of [["at a desk", null], ["on a phone", { width: 390, height: 844 }]] as const) {
  test.describe(name, () => {
    if (viewport) test.use({ viewport, hasTouch: true });
    const on = viewport ? "phone" : "desk";

    test("somebody knocked out is tied up after the fight, and untied again", async ({ page, request }) => {
      const at = await story(page, request, "Rope\nManacles");
      const base = `/api/worlds/${at.worldId}/stories/${at.storyId}/book`;
      await json(await request.post(`${base}/hp`, { data: { personId: at.walter, action: "damage", amount: 60, kind: "Bludgeoning", knockOut: true } }));
      await page.reload();
      await finished(page);
      await tool(page, "Features", viewport !== null);
      const uses = page.getByRole("group", { name: "Class features" });
      await uses.getByRole("button", { name: /^Manacles/ }).first().click();
      await expect(uses).toContainText("Their wrists, and a chain or hook that is fixed in place");
      await look(page, `bonds-manacles-${on}`);
      await uses.getByRole("button", { name: /^Rope/ }).first().click();
      await uses.locator("[data-use-target]").selectOption({ label: "Walter Brask" });
      await look(page, `bonds-rope-${on}`);
      expect(await fits(page)).toBe(true);
      await uses.getByRole("button", { name: "Use Rope" }).click();
      await expect(page.locator("main")).toContainText("Sam Calloway ties Walter Brask up with a rope.");
      await finished(page);
      await look(page, `bonds-tied-${on}`);
      await tool(page, "Features", viewport !== null);
      await uses.getByRole("button", { name: /^Untie somebody/ }).first().click();
      await look(page, `bonds-untie-${on}`);
      await uses.getByRole("button", { name: "Use Untie somebody" }).click();
      await expect(page.locator("main")).toContainText("Sam Calloway unties Walter Brask.");
    });

    test("oil is poured out on a square and lit with a tinderbox", async ({ page, request }) => {
      await fight(page, request, await story(page, request, "2 flasks of Oil\nTinderbox"));
      const [x, y] = await placeOf(page, "Sam Calloway");
      await button(page, "Items").click();
      await look(page, `oil-items-${on}`);
      await items(page).getByRole("button", { name: /^Pour out oil/ }).first().click();
      await items(page).getByRole("button", { name: "Choose where" }).click();
      await press(page, x, y - 1);
      await look(page, `oil-aim-${on}`);
      expect(await fits(page)).toBe(true);
      await go(page).click();
      await expect(screen(page)).toContainText("Sam Calloway pours");
      await look(page, `oil-poured-${on}`);
      await button(page, "Items").click();
      await items(page).getByRole("button", { name: /^Light the oil/ }).first().click();
      await look(page, `oil-light-${on}`);
      await items(page).getByRole("button", { name: "Use Light the oil" }).click();
      await expect(screen(page)).toContainText("Sam Calloway sets the oil on the ground alight.");
      await look(page, `oil-lit-${on}`);
    });

    test("Call Lightning under a storm has the storm ticked, and a die more", async ({ page, request }) => {
      const casting = { ability: "wis", level: 5, slots: [4, 3, 2, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Call Lightning", per: 0, asLevel: 0 }] };
      const at = await story(page, request, "Component Pouch", "A thunderstorm right overhead", { character: { cls: "class:druid", level: 5 }, casting });
      await tool(page, "Cast", viewport !== null);
      const tick = page.locator("[data-cast-storm]");
      await expect(tick).toBeVisible();
      await expect(tick).toBeChecked();
      await look(page, `storm-story-${on}`);
      expect(await fits(page)).toBe(true);
      await fight(page, request, at);
      await button(page, "Cast").click();
      await screen(page).getByRole("button", { name: /^Call Lightning/ }).first().click();
      await look(page, `storm-fight-${on}`);
      await expect(screen(page).locator("[data-cast-storm]")).toHaveAttribute("aria-pressed", "true");
      expect(await fits(page)).toBe(true);
    });

    test("a Roper takes hold, and its tentacle can be struck at by itself", async ({ page, request }) => {
      await story(page, request, "", "Rain", { vitals: { ...vitals, hpMax: 200, ac: 12, initiative: 30 } });
      await page.getByRole("button", { name: "Fight", exact: true }).click();
      const form = page.getByRole("form", { name: "Fight" });
      const opponents = form.locator("[data-opponents]");
      await opponents.locator("summary").click();
      await opponents.locator(".field").filter({ hasText: "Look up a stat block" }).locator("input").fill("Roper");
      await opponents.getByRole("button", { name: /^Roper page/ }).click();
      await opponents.locator("[data-opponents-bring]").click();
      await form.getByRole("button", { name: "Roll Initiative" }).click();
      await expect(screen(page)).toBeVisible({ timeout: 15_000 });
      await doorsOpen(page);
      await expect(turn(page)).toHaveText("Your turn");
      await button(page, "End turn").click();
      await expect(screen(page)).toContainText("Round 2", { timeout: 30_000 });
      await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
      await look(page, `roper-${on}`);
      await button(page, "Strike the tentacle").click();
      await expect(screen(page).locator(".fight-log")).toContainText("tentacle");
      await look(page, `roper-struck-${on}`);
      expect(await fits(page)).toBe(true);
    });
  });
}
