import { expect, test, type Locator, type Page } from "@playwright/test";
import type { AppState, PlayState, PromptView, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, json, newStory } from "./helpers.ts";

// A preset as a list of panels: each has a switch, opens to show what is
// inside, and can be moved to another position, by its arrows and by
// dragging. The app's own parts stand in the same list and only describe
// themselves.

const section = (page: Page) => page.locator("[data-presets]");
const dialog = (page: Page) => page.getByRole("dialog");
const panel = (page: Page, id: string) => dialog(page).locator(`[data-panel-id="${id}"]`);
const idsIn = (page: Page, place: string): Promise<string[]> =>
  dialog(page)
    .locator(`[data-slot="${place}"] [data-panel-id]`)
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-panel-id") ?? ""));
async function open(row: Locator): Promise<Locator> {
  const name = row.locator(".preset-panel-name");
  if ((await name.getAttribute("aria-expanded")) !== "true") await name.click();
  return row;
}

test.afterEach(async ({ request }) => {
  const app = await json<AppState>(await request.get("/api/state"));
  for (const p of app.presets.filter((x) => !x.builtin)) await json(await request.delete(`/api/presets/${p.id}`));
});

test("every part of a preset is a panel with a switch, opens, and moves; the narrator reads them in that order", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/presets");
  await section(page).getByRole("button", { name: "New preset" }).click();
  await dialog(page).getByLabel("Name", { exact: true }).fill("Shuffled");

  // Shut, a panel shows the start of what it says. Open, it shows all of it.
  const echo = panel(page, "sw:noEcho");
  await expect(echo).toContainText("Begin with what happens next.");
  await echo.getByRole("checkbox").check();
  await open(echo);
  await expect(echo.locator(".preset-words")).toContainText("Begin with what happens next.");
  await (await open(panel(page, "prose"))).getByRole("textbox", { name: "The prose, in your own words" }).fill("Rain on tin.");
  await (await open(panel(page, "tone"))).getByRole("textbox", { name: "Sex and violence, in your own words" }).fill("Plainly.");
  await expect(dialog(page).locator(".preset-told").first()).toHaveText(/Begin with what happens next\.[\s\S]*Rain on tin\.\nSex and violence: Plainly\.$/);

  // The panels that had no switch before have one now, and keep their words while off.
  await panel(page, "tone").getByRole("checkbox").uncheck();
  await expect(dialog(page).locator(".preset-told").first()).not.toContainText("Sex and violence");
  await expect(panel(page, "tone").getByRole("textbox", { name: "Sex and violence, in your own words" })).toHaveValue("Plainly.");
  await panel(page, "tone").getByRole("checkbox").check();

  // The arrows move a panel one step: here the notes on the prose go above the switches.
  expect((await idsIn(page, "style")).slice(-2)).toEqual(["prose", "tone"]);
  await panel(page, "tone").getByRole("button", { name: "Move up" }).click();
  expect((await idsIn(page, "style")).slice(-2)).toEqual(["tone", "prose"]);
  await expect(dialog(page).locator(".preset-told").first()).toHaveText(/Sex and violence: Plainly\.\nRain on tin\.$/);
  await expect(dialog(page).locator("[data-order-note]")).toContainText("You have moved panels.");

  // Past the edge of a place, a panel steps into the next one. A standard switch can be read last.
  await echo.getByLabel("Where the narrator reads it").selectOption("last");
  expect(await idsIn(page, "last")).toEqual(["sw:noEcho"]);
  await expect(echo).toContainText("Moved");
  await expect(echo.locator("[data-panel-moved]")).toContainText("Read at the full price with every reply.");
  await expect(dialog(page).locator("[data-told-last]")).toHaveText(/^Begin with what happens next\./);
  await expect(dialog(page).locator(".preset-told").first()).not.toContainText("Begin with what happens next.");
  await echo.getByRole("button", { name: "Move up" }).click();
  expect((await idsIn(page, "people")).at(-1)).toBe("sw:noEcho");
  await echo.getByRole("button", { name: "Move down" }).click();
  expect(await idsIn(page, "last")).toEqual(["sw:noEcho"]);

  // Standard order puts every panel back, and changes no switch and no words.
  await dialog(page).getByRole("button", { name: "Standard order" }).click();
  expect((await idsIn(page, "style")).slice(-2)).toEqual(["prose", "tone"]);
  expect(await idsIn(page, "last")).toEqual([]);
  await expect(dialog(page).locator("[data-order-note]")).toHaveCount(0);
  await expect(echo.getByRole("checkbox")).toBeChecked();
  await expect(dialog(page).locator('[data-slot="last"]')).toContainText("Nothing stands here.");

  // Moved again and saved, the order is kept, and it is the order the narrator gets.
  await panel(page, "tone").getByRole("button", { name: "Move up" }).click();
  await echo.getByLabel("Where the narrator reads it").selectOption("last");
  await dialog(page).getByRole("button", { name: "Save preset" }).click();
  await expect(section(page).locator('[data-preset="Shuffled"]')).toBeVisible();
  await section(page).locator('[data-preset="Shuffled"]').getByRole("button", { name: "Edit" }).click();
  expect((await idsIn(page, "style")).slice(-2)).toEqual(["tone", "prose"]);
  expect(await idsIn(page, "last")).toEqual(["sw:noEcho"]);
  await dialog(page).getByRole("button", { name: "Cancel" }).click();

  const app = await json<AppState>(await request.get("/api/state"));
  const story = await newStory(request);
  const world0 = await json<WorldDetail>(await request.get(`/api/worlds/${story.worldId}`));
  await json(await request.put(`/api/worlds/${story.worldId}`, { data: { name: world0.name, premise: world0.premise, style: world0.style, presetId: app.presets.find((p) => p.name === "Shuffled")!.id } }));
  const done = async (): Promise<number> =>
    (await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`))).messages.filter((m) => m.role === "narrator" && m.variant?.status === "done").length;
  await expect.poll(done).toBe(1);
  await json(await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/send`, { data: { text: "I put the kettle on.", note: "" } }));
  await expect.poll(done).toBe(2);
  const state = await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`));
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const prompt = await json<PromptView>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}/messages/${last.id}/versions/${last.variant!.id}/prompt`));
  const world = prompt.system.find((x) => x.label === "The world")!.text;
  expect(world).toContain("Sex and violence: Plainly.\nRain on tin.");
  expect(world).not.toContain("Begin with what happens next.");
  expect(prompt.messages.at(-1)!.parts.at(-1)!.text).toContain("Begin with what happens next.");
});

test("a panel is dragged by its handle to another position", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/presets");
  await section(page).getByRole("button", { name: "New preset" }).click();
  expect((await idsIn(page, "style")).slice(0, 3)).toEqual(["pov", "speech", "sw:noEcho"]);
  // Dropped on the upper half of a panel it lands above it.
  const target = await panel(page, "pov").boundingBox();
  await panel(page, "sw:noEcho")
    .locator(".preset-panel-handle")
    .dragTo(panel(page, "pov"), { targetPosition: { x: 40, y: Math.max(2, target!.height / 4) } });
  expect((await idsIn(page, "style")).slice(0, 3)).toEqual(["sw:noEcho", "pov", "speech"]);
  // Dropped on the heading of a place with nothing in it, it stands there.
  const empty = dialog(page).locator('[data-slot="last"] .preset-slot-head');
  await dialog(page)
    .locator('[data-slot="people"]')
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await panel(page, "sw:civil").locator(".preset-panel-handle").dragTo(empty);
  expect(await idsIn(page, "last")).toEqual(["sw:civil"]);
  expect(await idsIn(page, "people")).not.toContain("sw:civil");
});

test("the app's own parts are in the list, cannot be moved or switched, and only describe themselves", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/presets");
  await section(page).getByRole("button", { name: "New preset" }).click();
  const parts = dialog(page).locator("[data-app-panel]");
  await expect(parts.first()).toHaveAttribute("data-app-panel", "The narrator's rules");
  await expect(parts.last()).toHaveAttribute("data-app-panel", "Reply length, and your private note");
  await expect(parts.getByRole("checkbox")).toHaveCount(0);
  await expect(parts.locator(".preset-panel-handle")).toHaveCount(0);
  await expect(parts.getByRole("button", { name: /^Move/ })).toHaveCount(0);
  // The list reads top to bottom: the app's parts and the three places of a preset, in the narrator's order.
  const order = await dialog(page)
    .locator("[data-prompt-map] > li")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-app-panel") ?? `slot:${r.getAttribute("data-slot")}`));
  expect(order.indexOf("slot:style")).toBeGreaterThan(order.indexOf("The world"));
  expect(order.indexOf("The story so far")).toBeGreaterThan(order.indexOf("slot:style"));
  expect(order.indexOf("slot:people")).toBeGreaterThan(order.indexOf("What the people here must and cannot do for now"));
  expect(order.indexOf("slot:last")).toBeGreaterThan(order.indexOf("slot:people"));
  // Opened, a part says what it is in the same words for every world. No word about anything kept from the player.
  for (const part of await parts.all()) await part.getByRole("button").click();
  const words = (await parts.allInnerTexts()).join("\n");
  expect(words).toContain("Every scene up to now.");
  expect(words).not.toMatch(/sealed|secret|hidden/i);
});

test("on a phone the list fits the screen and panels move with the arrows", async ({ browser, request }) => {
  await ensureConnected(request);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await page.goto("/#/settings/presets");
  await section(page).getByRole("button", { name: "New preset" }).click();
  await expect(panel(page, "pov")).toBeVisible();
  const wide = await dialog(page).evaluate((el) => Math.max(...[...el.querySelectorAll("*")].map((x) => x.getBoundingClientRect().right)) - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(1);
  await panel(page, "pov").getByRole("button", { name: "Move down" }).tap();
  expect((await idsIn(page, "style")).slice(0, 2)).toEqual(["speech", "pov"]);
  const arrow = await panel(page, "pov").getByRole("button", { name: "Move up" }).boundingBox();
  expect(arrow!.width).toBeGreaterThanOrEqual(24);
  await context.close();
});
