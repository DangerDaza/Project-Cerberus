import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { composer, ensureConnected, finished, json, newStreet, doorsOpen } from "./helpers.ts";

// A fight on a map (docs/rulebook.md R131): a press shows how something would go, and the button under the map does it.
//
// The test server's d20 always comes up 12 and every other die 3.

const PICTURES = process.env.CERBERUS_PICTURES;
const screen = (page: Page) => page.locator("[data-fight-screen]");
const map = (page: Page) => page.locator("[data-fight-map]");
const piece = (page: Page, name: string) => page.locator(`[data-token="${name}"]`);
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const button = (page: Page, name: string | RegExp) => screen(page).getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const go = (page: Page) => page.locator("[data-map-go]");
const turn = (page: Page) => page.locator("[data-fight-turn]");

const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const bow = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };

type At = { worldId: string; storyId: number; id: (name: string) => number };

/** Sam against Walter, who is hard to bring down, with Sarah beside Sam: Sam acts first, then Sarah, then Walter. */
async function ready(request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The yard behind the house", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { worldId: world.id, storyId };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "wis", level: 3, slots: [2, 2, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Fire Bolt", per: null }, { name: "Cure Wounds", per: null }, { name: "Misty Step", per: null }, { name: "Burning Hands", per: null }, { name: "Web", per: null }, { name: "Sleep", per: null }, { name: "Shatter", per: null }] };
  const sheets = { "Sam Calloway": { hpMax: 24, ac: 15, initiative: 9, attacks: [longsword, bow], casting }, Sarah: { hpMax: 16, ac: 14, initiative: 8, attacks: [longsword] }, "Walter Brask": { hpMax: 60, ac: 12, initiative: -5, attacks: [longsword] } };
  for (const [name, { hpMax, ac, initiative, ...rest }] of Object.entries(sheets)) await json(await request.put(`/api/worlds/${at.worldId}/people/${id(name)}/sheet`, { data: { vitals: { ...vitals, hpMax, ac, initiative }, ...rest } }));
  return { ...at, id };
}

async function fight(page: Page, request: APIRequestContext, at: At, ground?: string): Promise<PlayState> {
  // The opening is written first.
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const state = await json<PlayState>(
    await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/fight`, {
      data: { do: "start", ...(ground ? { ground } : {}), fighters: [{ personId: at.id("Sam Calloway"), side: "with", surprised: false }, { personId: at.id("Sarah"), side: "with", surprised: false }, { personId: at.id("Walter Brask"), side: "against", surprised: false }] },
    }),
  );
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(page.locator(".wipe")).toHaveCount(0);
  return state;
}

/** Where a square is on the screen. */
async function spotOf(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const [cell, left, top] = await Promise.all(["data-cell", "data-left", "data-top"].map(async (a) => Number(await map(page).getAttribute(a))));
  const box = (await map(page).locator("> svg").boundingBox())!;
  return { x: box.x + (x + 0.5 - left!) * cell!, y: box.y + (y + 0.5 - top!) * cell! };
}

async function press(page: Page, x: number, y: number): Promise<void> {
  const p = await spotOf(page, x, y);
  await page.mouse.click(p.x, p.y);
}

const placeOf = async (p: Locator): Promise<[number, number]> => (await p.getAttribute("data-at"))!.split(",").map(Number) as [number, number];
const picture = async (page: Page, name: string): Promise<void> => {
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/${name}.png` });
};

test("on a PC: a square is pressed, the way shows, and the button walks it; a far enemy is walked up to and struck", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "yard");
  await expect(map(page)).toBeVisible();
  const [x, y] = await placeOf(piece(page, "Sam Calloway"));
  await picture(page, "pc-1-your-turn");

  // The first press only shows.
  await press(page, x, y - 3);
  await expect(page.locator("[data-map-walk]")).toContainText("Sam Calloway walks 15 feet, and has 15 left.");
  expect(await placeOf(piece(page, "Sam Calloway"))).toEqual([x, y]);
  await picture(page, "pc-2-a-walk");
  // Cancel puts it back, and so does Esc.
  await button(page, "Cancel").click();
  await expect(page.locator("[data-map-walk]")).toHaveCount(0);
  await press(page, x, y - 3);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-map-walk]")).toHaveCount(0);

  await press(page, x, y - 3);
  await go(page).click();
  await expect(piece(page, "Sam Calloway")).toHaveAttribute("data-at", `${x},${y - 3}`);
  await expect(page.locator('[data-left="Move"]')).toContainText("15 feet");
  await expect(page.locator("[data-map-walk]")).toHaveCount(0);

  // Whoever is pressed next is walked up to, where the feet allow it.
  await piece(page, "Walter Brask").click();
  const offer = page.locator("[data-map-strike]");
  await expect(offer).toBeVisible();
  await picture(page, "pc-3-an-attack");
  await go(page).click();
  await expect(card(page, "Walter Brask")).not.toContainText("Unhurt");

  // Taken back, a step at a time, he is whole again.
  await button(page, "Take it back").click();
  await expect(card(page, "Walter Brask")).toContainText("Unhurt");
});

test("the arrow keys pick a square and Enter goes there", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "open");
  const [x, y] = await placeOf(piece(page, "Sam Calloway"));
  await map(page).locator("> svg").focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("[data-map-walk]")).toContainText("walks 10 feet");
  await page.keyboard.press("Enter");
  await expect(piece(page, "Sam Calloway")).toHaveAttribute("data-at", `${x - 2},${y}`);
});

test("leaving somebody's reach says who may strike, and the Disengage action takes that away", async ({ page, request }) => {
  const at = await ready(request);
  // Whom Walter goes for is the plain rules' here (docs/rulebook.md R210), so that Sam's action is left for the end.
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full", foesPlain: true } }));
  await fight(page, request, at, "open");
  // Walter's own turn brings him up to somebody.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn");
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  const [wx, wy] = await placeOf(piece(page, "Walter Brask"));
  const [x, y] = await placeOf(piece(page, "Sam Calloway"));
  await picture(page, "pc-4-they-came");
  // Beside him first, if he went for Sarah.
  if (Math.max(Math.abs(wx - x), Math.abs(wy - y)) > 1) {
    await piece(page, "Walter Brask").click();
    await go(page).click();
    await expect(card(page, "Walter Brask")).not.toContainText("Unhurt");
  }
  const [sx, sy] = await placeOf(piece(page, "Sam Calloway"));
  const awayY = sy >= wy ? sy + 2 : sy - 2;
  await press(page, sx, awayY);
  await expect(page.locator("[data-map-past]")).toContainText("Walter Brask may strike as they leave their reach.");
  await picture(page, "pc-5-who-may-strike");
  await page.locator("[data-map-slips]").click();
  await expect(page.locator("[data-map-past]")).toHaveCount(0);
  await page.locator("[data-map-slips]").click();
  await expect(page.locator("[data-map-past]")).toHaveCount(1);
  await go(page).click();
  await expect(screen(page).locator(".fight-log")).toContainText(/Walter Brask (hits|misses) Sam Calloway/);
});

test("a shot says its cover and distance, and a spell its range", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "yard");
  await button(page, "Attack").click();
  await screen(page).getByRole("button", { name: /^Shortbow/ }).click();
  await piece(page, "Walter Brask").click();
  await expect(page.locator("[data-map-strike]")).toContainText("feet away");
  await button(page, "Cancel").click();

  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Fire Bolt/ }).click();
  await piece(page, "Walter Brask").click();
  await expect(page.locator("[data-map-cast]")).toContainText("feet away");
  await picture(page, "pc-6-a-spell");
  await go(page).click();
  await expect(card(page, "Walter Brask")).not.toContainText("Unhurt");
});

test("Cure Wounds is refused from too far, in words, before it is cast", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "yard");
  const [x, y] = await placeOf(piece(page, "Sam Calloway"));
  const [sx, sy] = await placeOf(piece(page, "Sarah"));
  // Away from Sarah first.
  await press(page, x + (sx > x ? -4 : 4), y);
  await go(page).click();
  await expect(page.locator("[data-map-walk]")).toHaveCount(0);
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Cure Wounds/ }).click();
  await press(page, sx, sy);
  await expect(turn(page).locator("..")).toContainText("this spell reaches 5 feet");
  await expect(button(page, "Cast Cure Wounds")).toBeDisabled();
});

test("after Misty Step the player says which square they are on, and it takes none of their feet", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "open");
  const [x, y] = await placeOf(piece(page, "Sam Calloway"));
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Misty Step/ }).click();
  await button(page, "Cast Misty Step").click();
  await expect(button(page, "Stay where they were")).toBeVisible();
  await press(page, x - 5, y);
  await expect(go(page)).toHaveText("Stand here");
  await go(page).click();
  await expect(piece(page, "Sam Calloway")).toHaveAttribute("data-at", `${x - 5},${y}`);
  await expect(page.locator('[data-left="Move"]')).toContainText("30 feet");
});

test("a fight without a map goes onto one, the next one starts on it, and it comes off again", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at);
  await expect(map(page)).toHaveCount(0);
  await button(page, "Put it on a map").click();
  // Every ground says what it is before one is picked.
  await expect(screen(page).locator('[data-told="ford"]')).toContainText("A shallow river across the middle");
  await screen(page).locator('[data-told="ford"]').click();
  await button(page, "Put the fight on it").click();
  await expect(map(page)).toHaveAttribute("data-fight-map", "ford");
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  expect(state.rulebook?.lastGround).toBe("ford");
  await button(page, "Change the map").click();
  await screen(page).locator('[data-told="none"]').click();
  await button(page, "Go on without a map").click();
  await expect(map(page)).toHaveCount(0);
});

const squaresOf = async (page: Page): Promise<string[]> => ((await page.locator("[data-map-area]").getAttribute("data-map-area")) ?? "").split(" ");

test("a circle is put on the map: it says who is in it, a press and a drag move it, and the server catches the same people", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "open");
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Shatter/ }).click();
  const offer = page.locator("[data-map-aim]");
  // It opens where it catches an enemy and none of theirs.
  await expect(offer).toContainText("10-foot-radius Sphere");
  await expect(offer).toContainText("It catches Walter Brask.");
  expect(await squaresOf(page)).toHaveLength(12);
  await picture(page, "pc-7-a-circle");
  // On their own side it says so.
  const [sx, sy] = await placeOf(piece(page, "Sarah"));
  await press(page, sx, sy);
  await expect(page.locator("[data-map-own]")).toContainText("Sarah");
  // Where nobody stands it cannot be cast.
  await press(page, 15, 13);
  await expect(offer).toContainText("Nobody stands in it there.");
  await expect(go(page)).toBeDisabled();
  // The mouse slides it, and the map stays where it is.
  const view = async () => Promise.all(["data-cell", "data-left", "data-top"].map((a) => map(page).getAttribute(a)));
  const before = await view();
  const was = await squaresOf(page);
  const [a, b] = [await spotOf(page, 15, 13), await spotOf(page, 12, 10)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  expect(await view()).toEqual(before);
  const now = await squaresOf(page);
  expect(now).toEqual(was.map((k) => k.split(",").map(Number)).map(([x, y]) => `${x! - 3},${y! - 3}`).sort());
  // And the arrow keys, a square at a time.
  await map(page).locator("> svg").focus();
  await page.keyboard.press("ArrowLeft");
  expect(await squaresOf(page)).toEqual(now.map((k) => k.split(",").map(Number)).map(([x, y]) => `${x! - 1},${y}`).sort());

  await piece(page, "Walter Brask").click();
  await expect(offer).toContainText("It catches Walter Brask.");
  await go(page).click();
  await expect(card(page, "Walter Brask")).not.toContainText("Unhurt");
  await expect(card(page, "Sarah")).toContainText("Unhurt");
  await expect(page.locator("[data-map-struck]")).toHaveCount(1);
  await button(page, "Take it back").click();
  await expect(card(page, "Walter Brask")).toContainText("Unhurt");
});

test("webs stay on the ground, a way into them says so, and the cone goes out from its caster", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "open");
  const [x, y] = await placeOf(piece(page, "Sam Calloway"));
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Burning Hands/ }).click();
  await press(page, x, y - 3);
  const cone = await squaresOf(page);
  expect(cone).toContain(`${x},${y - 1}`);
  expect(cone).not.toContain(`${x},${y}`);
  await picture(page, "pc-8-a-cone");
  await press(page, x - 3, y);
  expect(await squaresOf(page)).toContain(`${x - 1},${y}`);

  await screen(page).getByRole("button", { name: /^Web/ }).click();
  await press(page, x, y - 4);
  await expect(page.locator("[data-map-aim]")).toContainText("Nobody stands in it");
  await go(page).click();
  await expect(page.locator('[data-map-zone="Web"]')).toHaveCount(1);
  await press(page, x, y - 4);
  await expect(page.locator("[data-map-walk]")).toContainText("That way goes into the webs.");
  await picture(page, "pc-9-webs");
  await go(page).click();
  await expect(screen(page).locator(".fight-log")).toContainText("into the webs");
});

test("Sleep is for whom its caster chooses of those in it", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "open");
  const [x, y] = await placeOf(piece(page, "Sarah"));
  await button(page, "Cast").click();
  await screen(page).getByRole("button", { name: /^Sleep/ }).click();
  await press(page, x, y - 1);
  const offer = page.locator("[data-map-aim]");
  await expect(offer).toContainText("It leaves");
  await expect(go(page)).toBeDisabled();
  await piece(page, "Sarah").click();
  await expect(offer).toContainText("It catches Sarah.");
  await expect(go(page)).toBeEnabled();
  await button(page, "Cancel").click();
  await expect(offer).toHaveCount(0);
});

/** Where a square of the sheet a map is drawn on is on the screen. */
async function onPaper(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const paper = page.locator("[data-paper]");
  const cell = Number(await paper.getAttribute("data-paper"));
  const box = (await paper.boundingBox())!;
  return { x: box.x + (x + 0.5) * cell, y: box.y + (y + 0.5) * cell };
}
const letters = async (page: Page): Promise<string[]> => (await page.locator("[data-paper]").getAttribute("data-rows"))!.split("/");

test("a fight goes on a map drawn from the story, which is drawn again, kept for the world and offered next time", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "story");
  await expect(map(page)).toBeVisible();
  await picture(page, "pc-10-from-the-story");
  await button(page, "Change the map").click();
  const form = page.getByRole("form", { name: "The map" });
  await expect(form).toContainText('The fight is on "The yard behind the house", drawn from the story.');
  await form.getByRole("button", { name: "Keep this map for the world" }).click();
  await expect(form).toContainText('Kept as "The yard behind the house".');
  await form.getByRole("button", { name: "Draw it again" }).click();
  await expect(form).toHaveCount(0);
  await expect(map(page)).toBeVisible();
  await button(page, "Change the map").click();
  await expect(form.getByRole("radio", { name: "The yard behind the house" })).toBeVisible();
});

/** The narrator calls a fight in a world where nobody has ever picked a map. */
async function called(page: Page, at: At, against: string): Promise<void> {
  await composer(page).fill(`I step into the yard. This comes to blows: against ${against}; beside Sarah; for an ambush in the yard.`);
  await composer(page).press("Enter");
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await expect(turn(page)).toHaveText("Your turn", { timeout: 15_000 });
  await expect(page.locator(".wipe")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/story/${at.storyId}/fight$`));
}

test("a fight the narrator calls begins on a map drawn from the story, is fought there, and can go on without one", async ({ page, request }) => {
  const at = await ready(request);
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  await called(page, at, "Goblin Warrior x2");
  await expect(map(page)).toHaveAttribute("data-fight-map", "story");
  for (const name of ["Sam Calloway", "Sarah", "Goblin Warrior", "Goblin Warrior 2"]) await expect(piece(page, name)).toHaveCount(1);
  await picture(page, "pc-called");
  // A shot from where he stands.
  await button(page, "Attack").click();
  await screen(page).getByRole("button", { name: /^Shortbow/ }).click();
  await card(page, "Goblin Warrior").click();
  await go(page).click();
  await expect(screen(page).locator("[data-attack]").last()).toContainText("Shortbow");
  await button(page, "Change the map").click();
  await expect(screen(page).locator('[data-told="none"]')).toContainText("next fights go without one too");
  await screen(page).locator('[data-told="none"]').click();
  await button(page, "Go on without a map").click();
  await expect(map(page)).toHaveCount(0);
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  expect(state.rulebook?.lastGround).toBe("none");
});

test("a fight the player begins is offered the story's map, and No map is one pick away and remembered", async ({ page, request }) => {
  const at = await ready(request);
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  await page.getByRole("button", { name: "Fight", exact: true }).click();
  const form = page.getByRole("form", { name: "Fight" });
  const where = form.locator("[data-fight-ground]");
  await expect(where).toContainText("Where it is fought: as the story tells it");
  await form.getByLabel("Side of Walter Brask").isEnabled().then(async (on) => {
    if (!on) await form.getByRole("checkbox", { name: "Walter Brask", exact: true }).check();
  });
  await form.getByLabel("Side of Walter Brask").selectOption("against");
  await where.locator("summary").click();
  await where.locator('[data-told="none"]').click();
  await expect(where).toContainText("Where it is fought: no map");
  await form.getByRole("button", { name: "Roll Initiative" }).click();
  await expect(screen(page).getByRole("button", { name: "Put it on a map" })).toBeVisible();
  await expect(map(page)).toHaveCount(0);
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  expect(state.rulebook?.lastGround).toBe("none");
});

test("a map of the world's own is drawn, asks before it is lost, and is changed and taken out", async ({ page, request }) => {
  const at = await ready(request);
  await page.goto(`/#/world/${at.worldId}/rulebook`);
  const section = page.locator("[data-own-grounds]");
  await section.getByRole("button", { name: "Draw a map" }).click();
  const dialog = page.getByRole("dialog", { name: "Draw a map" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toContainText("Give the map a name.");
  await dialog.getByLabel("Name").fill("The mill");
  // A wall is drawn with a drag, without gaps, and Undo takes the whole stroke back.
  await page.locator("[data-paper]").scrollIntoViewIfNeeded();
  const [a, b] = [await onPaper(page, 2, 6), await onPaper(page, 12, 6)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.up();
  expect((await letters(page))[6]).toBe("..###########.....");
  await dialog.getByRole("button", { name: "Undo" }).click();
  expect((await letters(page))[6]).toBe("..................");
  // Left halfway, it asks.
  await page.keyboard.press("Escape");
  await expect(page.getByText("Leave without saving?")).toBeVisible();
  await page.getByRole("button", { name: /keep|stay/i }).click();
  await expect(dialog.getByLabel("Name")).toHaveValue("The mill");
  // From words, then with a side moved.
  await dialog.getByText("Start from something").click();
  await dialog.getByLabel("A place in your own words").fill("A great hall with pillars and tables");
  await dialog.getByRole("button", { name: "Draw it from these words" }).click();
  expect((await letters(page))[0]).toContain("####");
  await dialog.getByText("Start from something").click();
  await page.locator("[data-paper]").scrollIntoViewIfNeeded();
  await picture(page, "pc-11-drawing-a-map");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(section.locator('[data-own-ground="The mill"]')).toContainText("20 squares by 16");
  await section.scrollIntoViewIfNeeded();
  await picture(page, "pc-12-maps-of-this-world");

  // It is offered where a fight begins.
  const state = await json<{ grounds: { id: string }[] }>(await request.get(`/api/worlds/${at.worldId}/rulebook`));
  await fight(page, request, at, state.grounds[0]!.id);
  await expect(map(page)).toBeVisible();

  await page.goto(`/#/world/${at.worldId}/rulebook`);
  await section.locator('[data-own-ground="The mill"]').click();
  await page.getByRole("button", { name: "Take it out of this world" }).click();
  await page.getByRole("button", { name: "Take it out", exact: true }).click();
  await expect(section).toContainText("This world has no maps of its own yet.");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("a fight the narrator calls opens on its map, with room for it", async ({ page, request }) => {
    const at = await ready(request);
    await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
    await finished(page);
    await called(page, at, "Goblin Warrior x4");
    await expect(map(page)).toHaveAttribute("data-fight-map", "story");
    const box = (await map(page).boundingBox())!;
    expect(box.width).toBeGreaterThan(330);
    expect(box.height).toBeGreaterThan(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
    await picture(page, "phone-called");
    await button(page, "Change the map").tap();
    await screen(page).locator('[data-told="none"]').tap();
    await button(page, "Go on without a map").tap();
    await expect(map(page)).toHaveCount(0);
  });

  test("the map has room, a finger walks and strikes, drags and pinches it, and nothing moves by itself", async ({ page, request }) => {
    const at = await ready(request);
    await fight(page, request, at, "yard");
    const box = (await map(page).boundingBox())!;
    expect(box.width).toBeGreaterThan(330);
    expect(box.height).toBeGreaterThan(300);
    // The page itself never scrolls sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await picture(page, "phone-1-your-turn");
    const [x, y] = await placeOf(piece(page, "Sam Calloway"));
    const view = async () => Promise.all(["data-cell", "data-left", "data-top"].map((a) => map(page).getAttribute(a)));
    const before = await view();

    const p = await spotOf(page, x, y - 3);
    await page.touchscreen.tap(p.x, p.y);
    await expect(page.locator("[data-map-walk]")).toContainText("walks 15 feet");
    await picture(page, "phone-2-a-walk");
    await go(page).tap();
    await expect(piece(page, "Sam Calloway")).toHaveAttribute("data-at", `${x},${y - 3}`);
    expect(await view()).toEqual(before);

    // Whoever is out of sight has a mark at the edge, and a press on it goes there.
    const gone = page.locator(".map-away");
    if ((await gone.count()) > 0) {
      await gone.first().tap();
      expect(await view()).not.toEqual(before);
    }
    await button(page, "All").tap();
    await expect(gone).toHaveCount(0);
    const w = await placeOf(piece(page, "Walter Brask"));
    const q = await spotOf(page, w[0], w[1]);
    await page.touchscreen.tap(q.x, q.y);
    await expect(page.locator("[data-map-strike]")).toBeVisible();
    expect((await map(page).boundingBox())!.height).toBeGreaterThan(280);
    await picture(page, "phone-3-an-attack");
    await button(page, "Cancel").tap();

    // One finger moves the map and two make it larger, by the browser's own touches.
    const touch = await page.context().newCDPSession(page);
    const send = (type: string, points: [number, number][]) => touch.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: points.map(([px, py], id) => ({ x: px, y: py, id })) });
    const [mx, my] = [box.x + box.width / 2, box.y + box.height / 2];
    await button(page, /^Find/).tap();
    const still = await view();
    await send("touchStart", [[mx, my]]);
    await send("touchMove", [[mx + 30, my + 40]]);
    await send("touchMove", [[mx + 50, my + 60]]);
    await send("touchEnd", []);
    const dragged = await view();
    expect(dragged[0]).toBe(still[0]);
    expect(dragged.slice(1)).not.toEqual(still.slice(1));
    await expect(page.locator("[data-map-walk]")).toHaveCount(0);
    await send("touchStart", [[mx - 30, my], [mx + 30, my]]);
    await send("touchMove", [[mx - 50, my], [mx + 50, my]]);
    await send("touchMove", [[mx - 70, my], [mx + 70, my]]);
    await send("touchEnd", []);
    expect(Number((await view())[0])).toBeGreaterThan(Number(dragged[0]) * 1.5);

    // A form has the room of the map for as long as it is open.
    // The browser swallows a tap that comes straight after touches sent by hand.
    await page.waitForTimeout(600);
    await button(page, "Who is in it").tap();
    await expect(map(page)).toBeHidden();
    await button(page, "Close").tap();
    await expect(map(page)).toBeVisible();
  });

  test("a finger slides a spell's area, two still move the map, and the button casts it", async ({ page, request }) => {
    const at = await ready(request);
    await fight(page, request, at, "yard");
    await button(page, "Cast").tap();
    await screen(page).getByRole("button", { name: /^Shatter/ }).tap();
    await expect(page.locator("[data-map-aim]")).toContainText("Two fingers move the map.");
    const box = (await map(page).boundingBox())!;
    expect(box.height).toBeGreaterThan(240);
    await picture(page, "phone-4-a-circle");
    const view = async () => Promise.all(["data-cell", "data-left", "data-top"].map((a) => map(page).getAttribute(a)));
    const [before, was] = [await view(), await squaresOf(page)];
    const touch = await page.context().newCDPSession(page);
    const send = (type: string, points: [number, number][]) => touch.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: points.map(([px, py], id) => ({ x: px, y: py, id })) });
    const [mx, my] = [box.x + box.width / 2, box.y + box.height - 60];
    const cell = Number(before[0]);
    await send("touchStart", [[mx, my]]);
    await send("touchMove", [[mx - cell, my]]);
    await send("touchMove", [[mx - 2 * cell, my]]);
    await send("touchEnd", []);
    expect(await view()).toEqual(before);
    const now = await squaresOf(page);
    expect(now).not.toEqual(was);
    await send("touchStart", [[mx - 30, my], [mx + 30, my]]);
    await send("touchMove", [[mx - 30, my - 40], [mx + 30, my - 40]]);
    await send("touchMove", [[mx - 30, my - 80], [mx + 30, my - 80]]);
    await send("touchEnd", []);
    expect(await view()).not.toEqual(before);
    expect(await squaresOf(page)).toEqual(now);
    // Out of sight, it has a mark of its own at the edge that goes to it.
    // The browser takes a tap that follows two fingers at once for a part of what they did.
    await page.waitForTimeout(600);
    await expect(async () => {
      if (await page.locator("[data-map-lost]").count()) await page.locator("[data-map-lost]").tap();
      await expect(page.locator("[data-map-lost]")).toHaveCount(0, { timeout: 1000 });
    }).toPass();
    await button(page, "All").tap();
    const [wx, wy] = await placeOf(piece(page, "Walter Brask"));
    const p = await spotOf(page, wx, wy);
    await page.touchscreen.tap(p.x, p.y);
    await expect(page.locator("[data-map-aim]")).toContainText("It catches Walter Brask.");
    await picture(page, "phone-5-a-circle-put");
    await go(page).tap();
    await expect(card(page, "Walter Brask")).not.toContainText("Unhurt");
  });

  test("a map is drawn with a finger, and Look around draws nothing", async ({ page, request }) => {
    const at = await ready(request);
    await page.goto(`/#/world/${at.worldId}/rulebook`);
    await page.locator("[data-own-grounds]").getByRole("button", { name: "Draw a map" }).tap();
    const dialog = page.getByRole("dialog", { name: "Draw a map" });
    await dialog.getByLabel("Name").fill("The mill");
    await page.locator("[data-paper]").scrollIntoViewIfNeeded();
    const touch = await page.context().newCDPSession(page);
    const drag = async (from: [number, number], to: [number, number]): Promise<void> => {
      const [a, b] = [await onPaper(page, ...from), await onPaper(page, ...to)];
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
      for (const n of [0.4, 0.7, 1]) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: a.x + (b.x - a.x) * n, y: a.y + (b.y - a.y) * n, id: 1 }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await drag([3, 4], [3, 9]);
    await expect.poll(async () => (await letters(page)).map((r) => r[3]).join("")).toBe("....######......");
    await picture(page, "phone-6-drawing-a-map");
    // As above: the browser swallows a tap that comes straight after touches sent by hand.
    const look = dialog.getByRole("button", { name: "Look around" });
    await expect(async () => {
      await look.tap();
      await expect(look).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
    }).toPass();
    await drag([6, 4], [6, 9]);
    expect((await letters(page)).join("").replace(/\./g, "")).toBe("######");
    // The page itself never slides sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await dialog.getByRole("button", { name: "Save" }).tap();
    await expect(page.locator('[data-own-ground="The mill"]')).toBeVisible();
  });
});
