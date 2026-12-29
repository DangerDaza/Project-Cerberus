import { expect, test, type Page } from "@playwright/test";
import type { PicturesView } from "../../src/shared/pictures.ts";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { fakeComfy, type FakeComfy } from "../helpers/fake-comfy.mjs";
import { ensureConnected, json, newStory, replies } from "./helpers.ts";

// Pictures as a player meets them. ComfyUI is a pretend one that hands back
// a plain grey picture, so no test ever asks a real graphics card for one.

let comfy: FakeComfy;
test.beforeEach(async ({ request }) => {
  comfy = await fakeComfy();
  await ensureConnected(request);
});
test.afterEach(async ({ request }) => {
  await json(await request.put("/api/pictures/address", { data: { address: "" } }));
  await json(await request.put("/api/pictures", { data: { portrait: "anima", scene: "moss", every: 0 } }));
  await comfy.close();
});

const setUp = async (page: Page): Promise<void> => {
  await json(await page.request.put("/api/pictures/address", { data: { address: comfy.url } }));
};
const section = (page: Page) => page.locator("#settings-pictures");
const picture = (page: Page) => page.locator(".scene-picture");

async function open(page: Page): Promise<{ worldId: string; storyId: number }> {
  const story = await newStory(page.request);
  await expect
    .poll(async () => (await json<PlayState>(await page.request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`))).live)
    .toBeNull();
  await page.goto(story.url);
  await expect(replies(page)).toHaveCount(1);
  return story;
}

test("nothing about drawing shows until ComfyUI is set up, and Settings sets it up", async ({ page }) => {
  const { worldId } = await open(page);
  await replies(page).first().getByRole("button", { name: "More for this line" }).click();
  await expect(page.getByRole("button", { name: "Show the facts about this reply" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Picture this moment" })).toHaveCount(0);

  await page.goto("/#/settings/pictures");
  await section(page).getByLabel("ComfyUI answers at").fill("http://127.0.0.1:1");
  await section(page).getByRole("button", { name: "Test it" }).click();
  await expect(section(page).getByRole("alert")).toContainText("isn't answering");
  await section(page).getByLabel("ComfyUI answers at").fill(comfy.url);
  await section(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(section(page).getByRole("status")).toContainText("ComfyUI answers, version 0.42.1");
  // The Anima file goes by another name in this ComfyUI, and was found.
  await expect(section(page).locator('[data-way="Anima"]')).toContainText("anima_baseV10");

  await section(page).locator('[data-way="Moss Image"]').getByRole("button", { name: "Change" }).click();
  await page.getByRole("button", { name: "Check it" }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("has everything this needs");
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(worldId).toBeTruthy();
});

test("a workflow of one's own is brought in as a file, and a wrong one says what is wrong", async ({ page }) => {
  await setUp(page);
  await page.goto("/#/settings/pictures");
  await section(page).getByRole("button", { name: "Add a way" }).click();
  const file = (body: unknown) => ({ name: "My Moss.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(body)) });
  await page.getByLabel("Workflow file").setInputFiles(file({ nodes: [], links: [] }));
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("My Moss");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Export (API)");
  await page.getByLabel("Workflow file").setInputFiles(file({ 1: { class_type: "CLIPTextEncode", inputs: { text: "%prompt%" } } }));
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(section(page).locator('[data-way="My Moss"]')).toBeVisible();
  await section(page).locator('[data-way="My Moss"]').getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete this way to draw" }).click();
  await expect(section(page).locator('[data-way="My Moss"]')).toHaveCount(0);
});

test("a reply is drawn, drawn again another way, put back, and taken away", async ({ page }) => {
  await setUp(page);
  comfy.hold = true;
  await open(page);
  await replies(page).last().getByRole("button", { name: "More for this line" }).click();
  await page.getByRole("button", { name: "Picture this moment" }).click();
  await expect(picture(page)).toHaveAttribute("data-picture", "drawing");
  await expect(picture(page)).toContainText("Drawing…");
  comfy.release();
  const img = picture(page).locator("img");
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1216);
  await expect(img).toHaveAttribute("alt", /lamplit kitchen/);

  await page.getByRole("button", { name: "Draw again" }).click();
  await page.getByLabel("What to draw").fill("Only a kettle on a stove.");
  await page.getByLabel("Draw it with").selectOption({ label: "Anima" });
  await page.getByRole("button", { name: "Draw it", exact: true }).click();
  await expect(img).toHaveAttribute("alt", "Only a kettle on a stove.");
  expect(JSON.stringify(comfy.graphs.at(-1))).toContain("anima_baseV10");

  await page.getByRole("button", { name: "Put the one before back" }).click();
  await expect(img).toHaveAttribute("alt", /lamplit kitchen/);

  await page.reload();
  await expect(img).toBeVisible();

  await page.getByRole("button", { name: "Draw again" }).click();
  await page.getByRole("button", { name: "Take the picture away" }).click();
  await page.getByRole("button", { name: "Press again" }).click();
  await expect(picture(page)).toHaveCount(0);
});

test("a picture that fails says why and leaves the story alone", async ({ page }) => {
  await setUp(page);
  comfy.breaks = { node_type: "KSampler", exception_message: "Allocation on device 0" };
  await open(page);
  await replies(page).last().getByRole("button", { name: "More for this line" }).click();
  await page.getByRole("button", { name: "Picture this moment" }).click();
  await expect(picture(page)).toContainText("ran out of memory");
  await page.getByRole("button", { name: "Dismiss this line" }).click();
  await expect(picture(page)).toHaveCount(0);
  await expect(replies(page)).toHaveCount(1);
});

test("a person's portrait is drawn from their look, and is theirs once it is used and saved", async ({ page }) => {
  await setUp(page);
  const { worldId } = await open(page);
  const world = async (): Promise<WorldDetail> => json<WorldDetail>(await page.request.get(`/api/worlds/${worldId}`));
  const sarah = (await world()).people.find((p) => p.name === "Sarah")!;
  await page.goto(`/#/world/${worldId}/people`);
  await page.getByRole("button", { name: /^Sarah/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Appearance" }).click();
  await dialog.getByRole("button", { name: "Draw a picture" }).click();
  await expect(dialog.getByLabel("What to draw")).toHaveValue(/head and shoulders/);
  await dialog.getByRole("button", { name: "Have the AI describe them" }).click();
  await expect(dialog.getByLabel("What to draw")).toHaveValue(/grey braid/);
  await dialog.getByRole("button", { name: "Draw it", exact: true }).click();
  await expect(dialog.locator(".maker-drawn img")).toBeVisible();
  expect((await world()).people.find((p) => p.id === sarah.id)!.picture).toBe(sarah.picture);
  await dialog.getByRole("button", { name: "Use this picture" }).click();
  await expect(dialog.locator('[data-stage] .face[data-face="picture"]')).toBeVisible();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect((await world()).people.find((p) => p.id === sarah.id)!.picture).not.toBe(sarah.picture);
});

test("on a phone's width a picture fits the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setUp(page);
  await open(page);
  await replies(page).first().click();
  await replies(page).last().getByRole("button", { name: "More for this line" }).click();
  await page.getByRole("button", { name: "Picture this moment" }).click();
  await expect(picture(page).locator("img")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const box = (await picture(page).locator("img").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});
