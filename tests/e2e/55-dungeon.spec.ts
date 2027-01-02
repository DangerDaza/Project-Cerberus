// A dungeon on its map: going in with somebody, walking by tap and by key, a door, what is said over a head, talking,
// and the way to the story and back.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import { json, openStory, storyWord } from "./helpers.ts";

const map = (page: Page) => page.locator("[data-dungeon-at]");
const stands = (page: Page, at: string) => expect(map(page)).toHaveAttribute("data-dungeon-at", at);
const now = async (request: APIRequestContext, s: { worldId: string; storyId: number }) => (await json<PlayState>(await request.get(`/api/worlds/${s.worldId}/stories/${s.storyId}`))).dungeon!.now!;

/** Presses the square that is this far from the one the party's leader stands on, which the map has in its middle away from its edges. */
async function tap(page: Page, dx: number, dy: number, cell: number, lead: { x: number; y: number }, wide = 35, high = 27): Promise<void> {
  const box = (await map(page).boundingBox())!;
  const mid = (at: number, all: number, long: number): number => (all <= long ? all / 2 : Math.min(Math.max(at, long / 2), all - long / 2));
  const [cx, cy] = [mid(lead.x + 0.5, wide, box.width / cell), mid(lead.y + 0.5, high, box.height / cell)];
  await page.mouse.click(box.x + box.width / 2 + (lead.x + dx + 0.5 - cx) * cell, box.y + box.height / 2 + (lead.y + dy + 0.5 - cy) * cell);
}

async function goIn(page: Page, request: APIRequestContext) {
  const story = await openStory(page, request);
  await json(await request.put(`/api/worlds/${story.worldId}/rulebook`, { data: { mode: "full" } }));
  await page.reload();
  await (await storyWord(page, "Go into a dungeon")).click();
  await expect(page.getByRole("checkbox", { name: "Sarah" })).toBeChecked();
  await page.getByRole("button", { name: "Go in" }).click();
  await expect(map(page)).toHaveAttribute("data-ready", "");
  return story;
}

test("the crypt is walked with the mouse and the keys, and the map stands still while somebody talks", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const story = await goIn(page, request);
  await stands(page, "17,22");

  // A tap walks there, and Sarah comes after.
  await tap(page, 2, 1, 64, { x: 17, y: 22 });
  await stands(page, "19,23");
  await expect.poll(async () => (await now(request, story)).at).toEqual({ x: 19, y: 23 });
  await expect(page.locator(".dungeon-bubble")).toContainText("has something to say (start)");

  // A tap on a door goes up to it and opens it.
  await page.waitForTimeout(500);
  await tap(page, -2, -4, 64, { x: 19, y: 23 });
  await stands(page, "17,20");
  await expect.poll(async () => (await now(request, story)).open).toEqual(["hall-door"]);

  // The keys walk on through it, into a room that is then told of.
  await page.keyboard.down("w");
  await expect(page.locator(".dungeon-log")).toContainText("hooded stone saints");
  await page.keyboard.up("w");
  await page.keyboard.down("ArrowUp");
  await stands(page, "17,11");
  await page.keyboard.up("ArrowUp");

  // The gate is locked. Nothing is written but what somebody says of it.
  await page.getByRole("button", { name: "Open: the iron gate" }).click();
  await expect(page.getByText("The gate is locked.")).toBeVisible();
  expect((await now(request, story)).open).toEqual(["hall-door"]);

  // A bubble is answered from the line, which the narrator takes up, and the map goes on after.
  await page.locator(".dungeon-bubble").first().click();
  const line = page.getByRole("textbox", { name: /does or says/ });
  await expect(line).toBeFocused();
  await expect(line).toHaveAttribute("placeholder", "Answer Sarah");
  await line.fill("Stay close to me.");
  await line.press("Enter");
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  // The stand-in's words change with what was asked before, so the bubble is held to what the reply says.
  const reply = page.locator(".dungeon-log .msg-narrator");
  await expect(reply).toContainText(/"[^"]+"/);
  const said = /"([^"]+)"/.exec(await reply.innerText())![1]!;
  await expect(page.locator(".dungeon-bubble").first()).toContainText(said.slice(0, 20));

  // Undo says what it took, hands the words back to the line, and puts them back.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Taken back: Stay close to me.")).toBeVisible();
  await expect(reply).toHaveCount(0);
  await expect(line).toHaveValue("Stay close to me.");
  await page.getByRole("button", { name: "Put it back" }).click();
  await expect(reply).toBeVisible();
  await expect(line).toHaveValue("");

  // Out to the story, where all of it stands, and back to the same square.
  await page.getByRole("link", { name: "Into the story" }).click();
  await expect(page.getByText("hooded stone saints")).toBeVisible();
  await page.getByRole("link", { name: "Back to the map" }).click();
  await stands(page, "17,11");
  expect(errors).toEqual([]);
});

const SCORES = { str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const sword = { name: "Sword", reach: "melee", span: "reach 5 ft.", bonus: 15, damage: [{ count: 1, sides: 4, plus: 30, kind: "Slashing" }], rider: "" };

/** Into the ossuary, and a fight by the dungeon's own pictures: a walk, a blow that fells one of them, and back to the map, where they lie. */
async function fightsThere(page: Page, request: APIRequestContext, press: (x: number, y: number) => Promise<void>): Promise<void> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const story = await openStory(page, request);
  await json(await request.put(`/api/worlds/${story.worldId}/rulebook`, { data: { mode: "full" } }));
  const url = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  const state = () => request.get(url).then((r) => json<PlayState>(r));
  const [sam, sarah] = ["Sam Calloway", "Sarah"] as const;
  const people = (await state()).people;
  const id = (name: string): number => people.find((p) => p.name === name)!.id;
  for (const who of [sam, sarah]) {
    await json(await request.put(`/api/worlds/${story.worldId}/people/${id(who)}/sheet`, { data: { scores: SCORES, proficiency: 2, attacks: [sword], vitals: { hpMax: 200, ac: 20, speed: 30, initiative: 9, resist: [], immune: [], vulnerable: [], deathSaves: false } } }));
  }
  const does = async (data: object) => json<PlayState>(await request.post(`${url}/dungeon`, { data }));
  await does({ do: "enter", dungeon: "crypt", party: [id(sarah)] });
  await does({ do: "move", to: { x: 17, y: 20 } });
  await does({ do: "use", id: "hall-door" });
  await does({ do: "move", to: { x: 11, y: 14 } });

  // A step into their room, and the fight is there.
  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}/dungeon`);
  await expect(map(page)).toHaveAttribute("data-ready", "");
  await page.keyboard.down("a");
  const fight = page.locator("[data-fight-map='dungeon:crypt']");
  await expect(fight).toBeVisible({ timeout: 15_000 });
  await page.keyboard.up("a");
  await expect(page.locator("canvas[data-fight-ground=ready]")).toBeVisible();
  await expect(page.locator(".map-foot[data-token^=Skeleton]")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Change the map" })).toHaveCount(0);

  // Passed from here to Sam, so that the screen makes no move of its own.
  await page.goto("about:blank");
  let on = (await state()).rulebook!;
  while (on.fight!.turn !== id(sam)) on = (await json<PlayState>(await request.post(`${url}/book/fight`, { data: { do: "next" } }))).rulebook!;
  const foe = on.map!.stands.find((s) => s.personId === on.fight!.fighters.find((f) => f.side === "against")!.personId)!;
  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}/fight`);
  await expect(page.locator("[data-fight-turn]")).toHaveText("Your turn");
  await expect(page.locator("canvas[data-fight-ground=ready]")).toBeVisible();
  const square = async (x: number, y: number, up = 0): Promise<void> => {
    const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await fight.getAttribute(a))));
    const box = (await fight.boundingBox())!;
    await press(box.x + (x + 0.5 - left!) * cell!, box.y + (y + 0.5 - up - top!) * cell!);
  };

  // Beside one of them, by a square that is lit, and then a press on their chest, which is in the square above.
  const near = { x: foe.x, y: foe.y + 1 };
  await square(near.x, near.y);
  await page.locator("[data-map-go]").click();
  await expect(page.locator(`[data-token="${sam}"]`)).toHaveAttribute("data-at", `${near.x},${near.y}`);
  await square(foe.x, foe.y, 0.7);
  await page.getByRole("button", { name: "Attack Skeleton", exact: true }).click();
  await expect(page.locator(".map-foot[data-token=Skeleton][data-down]")).toHaveCount(1);

  // Called off, and they are on the dungeon's map again where the fight left them, with the beaten one on the ground.
  await json(await request.post(`${url}/book/fight`, { data: { do: "end" } }));
  await expect(map(page)).toHaveAttribute("data-dungeon-at", `${near.x},${near.y}`, { timeout: 15_000 });
  await expect(map(page)).toHaveAttribute("data-ready", "");
  expect((await state()).dungeon!.now!.foes).toEqual([expect.objectContaining({ name: "Skeleton", down: true, x: foe.x, y: foe.y })]);
  expect(errors).toEqual([]);
}

test("a fight begins where they are met, on the same map", async ({ page, request }) => {
  await fightsThere(page, request, (x, y) => page.mouse.click(x, y));
});

test("Undo on the map stops where the party went in, and the story before it stays", async ({ page, request }) => {
  const story = await goIn(page, request);
  const lines = async () => (await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`))).messages;
  const entered = (await lines()).findIndex((m) => m.deed?.do === "enter");
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await tap(page, 0, -3, 64, { x: 17, y: 22 });
  await expect.poll(async () => (await now(request, story)).open).toEqual(["hall-door"]);
  const undo = page.getByRole("button", { name: "Undo" });
  // As somebody presses who sees nothing happen: until there is no button left.
  for (let i = 0; i < 12 && (await undo.count()) > 0; i++) await undo.click({ timeout: 1500 }).catch(() => {});
  await expect(undo).toHaveCount(0);
  await expect(page.getByText(/Taken back: /)).toBeVisible();
  expect((await lines()).length).toBe(entered + 2);
  expect((await now(request, story)).open).toEqual([]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("a fight down there is fought with a thumb", async ({ page, request }) => {
    await fightsThere(page, request, (x, y) => page.touchscreen.tap(x, y));
  });
  test("the map is above and the chat below, and the stairs lead back out", async ({ page, request }) => {
    const story = await goIn(page, request);
    const [m, c] = [(await map(page).boundingBox())!, (await page.locator(".dungeon-chat").boundingBox())!];
    expect(m.width).toBeGreaterThan(385);
    expect(c.y).toBeGreaterThanOrEqual(m.y + m.height - 1);
    expect(c.y + c.height).toBeLessThanOrEqual(845);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await tap(page, -2, -2, 52, { x: 17, y: 22 });
    await stands(page, "15,20");
    await page.getByRole("button", { name: "Leave: the stairs up" }).click();
    await expect(page.getByText("comes back up out of The Lantern Crypt")).toBeVisible();
    const state = await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`));
    expect(state.dungeon!.now).toBeNull();
  });
});
