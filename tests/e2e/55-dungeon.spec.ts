// A dungeon on its map: going in with somebody, walking by tap and by key, a door, what is said over a head, talking,
// and the way to the story and back.

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState } from "../../src/shared/types.ts";
import { json, openStory, say } from "./helpers.ts";

const map = (page: Page) => page.locator("[data-dungeon-at]");
const stands = (page: Page, at: string) => expect(map(page)).toHaveAttribute("data-dungeon-at", at);
const now = async (request: APIRequestContext, s: { worldId: string; storyId: number }) => (await json<PlayState>(await request.get(`/api/worlds/${s.worldId}/stories/${s.storyId}`))).dungeon!.now!;

/** Where on the screen the square is that is this far from the one the party's leader stands on, which the map has in its middle away from its edges. */
async function spotOf(page: Page, dx: number, dy: number, cell: number, lead: { x: number; y: number }, wide = 35, high = 27): Promise<[number, number]> {
  const box = (await map(page).boundingBox())!;
  const mid = (at: number, all: number, long: number): number => (all <= long ? all / 2 : Math.min(Math.max(at, long / 2), all - long / 2));
  const [cx, cy] = [mid(lead.x + 0.5, wide, box.width / cell), mid(lead.y + 0.5, high, box.height / cell)];
  return [box.x + box.width / 2 + (lead.x + dx + 0.5 - cx) * cell, box.y + box.height / 2 + (lead.y + dy + 0.5 - cy) * cell];
}
const tap = async (page: Page, ...at: [dx: number, dy: number, cell: number, lead: { x: number; y: number }]): Promise<void> => page.mouse.click(...(await spotOf(page, ...at)));
/** The same with the button held while the mouse slips away over two squares. */
async function dragTap(page: Page, ...at: [dx: number, dy: number, cell: number, lead: { x: number; y: number }]): Promise<void> {
  const [x, y] = await spotOf(page, ...at);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 110, y - 20, { steps: 5 });
  await page.mouse.up();
}

async function goIn(page: Page, request: APIRequestContext) {
  const story = await openStory(page, request);
  await json(await request.put(`/api/worlds/${story.worldId}/rulebook`, { data: { mode: "full" } }));
  // The crypt stands in no story until somebody has been there.
  const url = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  const sarah = (await json<PlayState>(await request.get(url))).people.find((p) => p.name === "Sarah")!.id;
  await json(await request.post(`${url}/dungeon`, { data: { do: "enter", dungeon: "crypt", party: [sarah] } }));
  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}/dungeon`);
  await expect(map(page)).toHaveAttribute("data-ready", "");
  // The wipe between pages covers the map for a moment longer, and takes what is pressed.
  await expect(page.locator(".wipe")).toHaveCount(0);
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
  await expect(page.locator(".dungeon-log [data-deed=room]")).toContainText("(Stand-in) As they come into the foot of the stairs");
  await expect(page.locator(".dungeon-bubble")).toContainText("has something to say (room:foot)");

  // It stands beside the map as it would in the story, with who says it and their face.
  const row = page.locator(".dungeon-log [data-deed=say]");
  await expect(row.locator(".speech-name")).toHaveText("Sarah");
  await expect(row.locator(".face")).toBeVisible();

  // The left button only walks, also where the mouse slips. The right one looks around, and nobody walks.
  await page.waitForTimeout(500);
  const box = (await map(page).boundingBox())!;
  const spot = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(spot.x + 60, spot.y + 40, { steps: 4 });
  await page.mouse.up({ button: "right" });
  await page.waitForTimeout(400);
  await stands(page, "19,23");
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(90);
  await page.keyboard.up("ArrowLeft");
  await stands(page, "18,23");
  await page.waitForTimeout(500);
  await dragTap(page, 1, 0, 64, { x: 18, y: 23 });
  await stands(page, "19,23");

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
  const reply = page.locator(".dungeon-log .msg-narrator:not([data-deed])");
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
  await expect.poll(async () => (await lines())[entered + 1]?.deed?.do).toBe("room");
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

/** In the crypt with Sarah, both hard to fell, and she with eyes as good as this. */
async function goInSeeing(page: Page, request: APIRequestContext, wis: number) {
  const story = await openStory(page, request);
  await json(await request.put(`/api/worlds/${story.worldId}/rulebook`, { data: { mode: "full" } }));
  const url = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  const people = (await json<PlayState>(await request.get(url))).people;
  const id = (name: string): number => people.find((p) => p.name === name)!.id;
  for (const who of ["Sam Calloway", "Sarah"]) {
    await json(await request.put(`/api/worlds/${story.worldId}/people/${id(who)}/sheet`, { data: { scores: { ...SCORES, wis: who === "Sarah" ? wis : 1 }, proficiency: 2, attacks: [], vitals: { hpMax: 200, ac: 20, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false } } }));
  }
  await json(await request.post(`${url}/dungeon`, { data: { do: "enter", dungeon: "crypt", party: [id("Sarah")] } }));
  await page.goto(`/#/world/${story.worldId}/story/${story.storyId}/dungeon`);
  await expect(map(page)).toHaveAttribute("data-ready", "");
  // The map has drawn itself once, and can be pressed.
  await page.waitForTimeout(400);
  return story;
}

test("a trap that is seen stops them, and is made safe by a press", async ({ page, request }) => {
  const story = await goInSeeing(page, request, 20);
  await page.getByRole("button", { name: "Search for traps" }).click();
  await expect(page.locator(".dungeon-log [data-deed=search]")).toContainText("looks the foot of the stairs over for traps");
  await expect(page.getByRole("button", { name: "Search for traps" })).toHaveCount(0);
  if ((await now(request, story)).noticed.length === 0) {
    await page.keyboard.down("d");
    await expect(page.locator(".dungeon-log [data-deed=notice]")).toContainText("A wire is stretched across the passage");
    await page.keyboard.up("d");
    await stands(page, "20,22");
  }
  // A press on the wire goes up to it and cuts it, and the way is free.
  const at = (await now(request, story)).at;
  await page.waitForTimeout(600);
  await tap(page, 22 - at.x, 22 - at.y, 64, at);
  await expect.poll(async () => (await now(request, story)).safe).toEqual(["wire"]);
  await stands(page, "21,22");
  await page.waitForTimeout(600);
  await tap(page, 2, 0, 64, { x: 21, y: 22 });
  await stands(page, "23,22");
  expect((await now(request, story)).sprung).toEqual([]);
});

test("a trap nobody sees goes off under them, and stops them there", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const story = await goInSeeing(page, request, 1);
  await tap(page, 6, 0, 64, { x: 17, y: 22 });
  await expect(page.locator(".dungeon-log [data-deed=spring]")).toContainText("the roof of the passage comes down");
  await stands(page, "22,22");
  await expect(page.locator(".dungeon-log .check-line")).toHaveCount(2);
  await expect(page.locator(".dungeon-log .check-line").first()).toContainText("the falling roof");
  expect((await now(request, story)).at).toEqual({ x: 22, y: 22 });
  expect(errors).toEqual([]);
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
    // A quick tap that slips is a tap still. A finger that stays down and drags looks around, and nobody walks.
    const finger = await page.context().newCDPSession(page);
    const drags = async ([x, y]: [number, number], dx: number, hold: number): Promise<void> => {
      // The touches carry their own times, so a slow machine makes no quick tap a slow one.
      const from = Date.now() / 1000;
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", ms: number, at?: number) =>
        finger.send("Input.dispatchTouchEvent", { type, timestamp: from + ms / 1000, touchPoints: at === undefined ? [] : [{ x: at, y }] });
      await touch("touchStart", 0, x);
      await page.waitForTimeout(hold);
      await touch("touchMove", hold + 20, x + dx / 2);
      await touch("touchMove", hold + 40, x + dx);
      await touch("touchEnd", hold + 60);
    };
    await drags(await spotOf(page, 2, 0, 52, { x: 17, y: 22 }), 24, 0);
    await stands(page, "19,22");
    await page.waitForTimeout(600);
    await drags(await spotOf(page, -1, 0, 52, { x: 19, y: 22 }), 60, 300);
    await page.waitForTimeout(500);
    await stands(page, "19,22");
    await page.keyboard.down("a");
    await page.waitForTimeout(90);
    await page.keyboard.up("a");
    await stands(page, "18,22");
    await page.waitForTimeout(600);
    await tap(page, -3, -2, 52, { x: 18, y: 22 });
    await stands(page, "15,20");
    await page.getByRole("button", { name: "Leave: the stairs up" }).click();
    await expect(page.getByText("comes back up out of The Lantern Crypt")).toBeVisible();
    const state = await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`));
    expect(state.dungeon!.now).toBeNull();
  });
});

/** A cave the story comes to: nothing to go into before, the way in under the reply, and a map of its own with everything the plan puts there. */
test("a dungeon is there to go into when the story comes to it, and it is made for that story", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const story = await openStory(page, request);
  const url = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  await json(await request.put(`/api/worlds/${story.worldId}/rulebook`, { data: { mode: "full" } }));
  await page.reload();
  const way = page.getByRole("link", { name: "Go into The Salt Cave" });
  await expect(page.getByRole("group", { name: "What to do next" })).toBeVisible();
  await expect(way).toHaveCount(0);
  await say(page, "This comes to a dungeon: The Salt Cave; who=goblins ground=cave size=small; for a lost girl.");
  await expect(way).toBeVisible();
  await expect(page.locator(".msg-narrator").last()).not.toContainText("<dungeon");
  await way.click();
  await expect(page.getByRole("heading", { name: "The Salt Cave" })).toBeVisible();
  await expect(page.getByText("A lost girl.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Sarah" })).toBeChecked();
  await page.getByRole("button", { name: "Go in" }).click();
  await expect(map(page)).toHaveAttribute("data-ready", "");
  const { plan } = await now(request, story);
  await expect(page.locator(".dungeon-log [data-deed=room]")).toContainText(`(Stand-in) As they come into ${plan.rooms[0]!.name}`);
  await stands(page, `${plan.begins.x},${plan.begins.y}`);
  await json(await request.post(`${url}/dungeon`, { data: { do: "leave" } }));
  await expect.poll(async () => (await json<PlayState>(await request.get(url))).dungeon!.ready).toMatchObject([{ name: "The Salt Cave", again: true }]);
  expect(errors).toEqual([]);
});
