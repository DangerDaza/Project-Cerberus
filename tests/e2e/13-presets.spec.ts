import { expect, test, type Locator, type Page } from "@playwright/test";
import type { PromptView, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { stateNow, ensureConnected, json, newStory, told } from "./helpers.ts";

// Presets, as Settings shows them: flipping switches and saving them under a
// name, setting a world to one, and bringing one over
// from a SillyTavern preset file. The file below is made up for this test.

const section = (page: Page) => page.locator("[data-presets]");
const dialog = (page: Page) => page.getByRole("dialog");
/** One panel of the preset being edited, by its id. */
const panel = (page: Page, id: string) => dialog(page).locator(`[data-panel-id="${id}"]`);
/** Opens a panel to show what is inside, if it is shut. */
async function open(row: Locator): Promise<Locator> {
  const name = row.locator(".preset-panel-name");
  if ((await name.getAttribute("aria-expanded")) !== "true") await name.click();
  return row;
}

test.afterEach(async ({ request }) => {
  const app = await stateNow(request);
  for (const p of app.presets.filter((x) => !x.builtin)) await json(await request.delete(`/api/presets/${p.id}`));
});

test("switches are flipped, saved under a name, and reach the narrator of a world set to it", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/presets");
  await expect(section(page).locator("[data-preset]")).toHaveCount(2);

  await section(page).getByRole("button", { name: "New preset" }).click();
  await dialog(page).getByLabel("Name", { exact: true }).fill("Night shift");
  await (await open(panel(page, "speech"))).getByRole("combobox", { name: "How much people talk" }).selectOption("much");
  await dialog(page).getByRole("checkbox", { name: /Never retell what I just wrote/ }).check();
  await dialog(page).getByRole("checkbox", { name: /Say it as it is/ }).check();
  await (await open(panel(page, "prose"))).getByRole("textbox", { name: "The prose, in your own words" }).fill("The radiators are always ticking.");
  // A standard switch can have your own wording slotted in instead.
  const literal = await open(dialog(page).locator('[data-switch="literal"]'));
  await literal.getByRole("button", { name: "Use my own wording" }).click();
  await expect(literal.getByRole("textbox")).toHaveValue(/^Say a thing as it is\./);
  await literal.getByRole("textbox").fill("Give the measurement.");
  // And a patch of your own covers what no switch does. One can be read last.
  await dialog(page).getByRole("button", { name: "Add a patch" }).click();
  const patch = dialog(page).locator("[data-patch]").first();
  await patch.getByLabel("Patch name").fill("Endings");
  await patch.getByLabel("What it says").fill("End on a sound.");
  await told(patch, "Where the narrator reads it", "last").check();
  await expect(dialog(page).locator("[data-told-last]")).toHaveText("End on a sound.");
  // Text that would fight the app gets a word of caution, and is still allowed.
  await dialog(page).getByRole("button", { name: "Add a patch" }).click();
  const second = panel(page, "patch:patch2");
  await second.getByLabel("What it says").fill("Now and then a random event interrupts.");
  await expect(second.getByRole("status")).toContainText("This may pull against Cerberus.");
  await second.getByRole("button", { name: "Remove this patch" }).click();
  await expect(dialog(page).locator("[data-patch]")).toHaveCount(1);
  await dialog(page).getByLabel(/^Temperature/).fill("0.8");
  // What the narrator will be told is shown as it is built.
  await expect(dialog(page).locator(".preset-told").first()).toContainText("Begin with what happens next.");
  await expect(dialog(page).locator(".preset-told").first()).toContainText("The radiators are always ticking.");
  await dialog(page).getByRole("button", { name: "Save preset" }).click();
  await expect(section(page).locator('[data-preset="Night shift"]')).toContainText("2 switches on");

  // A world picks it in Settings, under Writing, and its About page says which it has.
  const story = await newStory(request);
  await page.goto("/#/settings/preset");
  // Settings lists the worlds as they were when it was opened: the new one is there once it is opened again.
  await page.reload();
  await page.locator("[data-settings-world]").selectOption(story.worldId);
  await page.locator("[data-world-preset]").selectOption({ label: "Night shift" });
  const app = await stateNow(request);
  await expect.poll(async () => (await json<WorldDetail>(await request.get(`/api/worlds/${story.worldId}`))).presetId).toBe(app.presets.find((p) => p.name === "Night shift")!.id);
  await page.goto(`/#/world/${story.worldId}/about`);
  await expect(page.locator("[data-world-preset-said]")).toContainText("Night shift");
  await expect(page.getByRole("radiogroup", { name: "Preset" })).toHaveCount(0);

  // The next reply is written with it.
  const done = async (): Promise<number> =>
    (await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`))).messages.filter((m) => m.role === "narrator" && m.variant?.status === "done").length;
  await expect.poll(done).toBe(1);
  await json(await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/send`, { data: { text: "I put the kettle on.", note: "" } }));
  await expect.poll(done).toBe(2);
  const state = await json<PlayState>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}`));
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const prompt = await json<PromptView>(await request.get(`/api/worlds/${story.worldId}/stories/${story.storyId}/messages/${last.id}/versions/${last.variant!.id}/prompt`));
  expect(prompt.system[1]!.text).toContain("The radiators are always ticking.");
  expect(prompt.system[1]!.text).toContain("Give the measurement.");
  expect(prompt.system[1]!.text).not.toContain("Say a thing as it is.");
  expect(prompt.messages.at(-1)!.parts.at(-1)!.text).toContain("End on a sound.");
});

test("a preset that came with Cerberus can be copied but not changed, and one of your own can be removed", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/presets");
  const shipped = section(page).locator('[data-preset="Close and literal"]');
  await expect(shipped.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(shipped.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await shipped.getByRole("button", { name: "Copy" }).click();
  await expect(dialog(page).getByLabel("Name", { exact: true })).toHaveValue("Close and literal (mine)");
  await dialog(page).getByRole("button", { name: "Save preset" }).click();
  const mine = section(page).locator('[data-preset="Close and literal (mine)"]');
  await expect(mine).toBeVisible();
  await mine.getByRole("button", { name: "Remove" }).click();
  await dialog(page).getByRole("button", { name: "Remove it" }).click();
  await expect(mine).toHaveCount(0);
});

test("a SillyTavern preset file is shown block by block, and what is ticked becomes a preset", async ({ page, request }) => {
  await ensureConnected(request);
  const file = {
    temperature: 0.7,
    top_p: 1,
    prompts: [
      { identifier: "main", name: "Main", role: "system", content: "You are the narrator. Never speak for {{user}}." },
      { identifier: "prose", name: "Prose notes", role: "user", content: "Rooms smell of something. Never parrot {{user}}." },
      { identifier: "gfx", name: "Screens", role: "user", content: 'Render phones as <div style="font-family: monospace">.' },
      { identifier: "chatHistory", name: "Chat History", marker: true },
      { identifier: "off", name: "Unused", role: "system", content: "Not used." },
    ],
    prompt_order: [{ character_id: 100001, order: [{ identifier: "main", enabled: true }, { identifier: "chatHistory", enabled: true }, { identifier: "prose", enabled: true }, { identifier: "gfx", enabled: true }, { identifier: "off", enabled: false }] }],
  };
  await page.goto("/#/settings/presets");
  await section(page).getByLabel("Choose a preset file").setInputFiles({ name: "From elsewhere.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });

  const box = dialog(page).locator("[data-st-import]");
  await expect(box.locator("[data-st-block]")).toHaveCount(3);
  await expect(box.locator('[data-st-block="keep"]').getByRole("checkbox")).toBeChecked();
  await expect(box.locator('[data-st-block="covered"]').getByRole("checkbox")).not.toBeChecked();
  await expect(box.locator('[data-st-block="clash"]').getByRole("checkbox")).not.toBeChecked();
  await expect(box.locator('[data-st-block="clash"]')).toContainText("markup");
  await expect(box).toContainText("1 more block is in the file but switched off");
  await dialog(page).getByRole("button", { name: "Make a preset from what is ticked" }).click();

  // It opens as a preset to look over. Nothing is kept until it is saved.
  await expect(dialog(page).getByLabel("Name", { exact: true })).toHaveValue("From elsewhere");
  const patch = await open(dialog(page).locator('[data-patch="Prose notes"]'));
  await expect(patch.getByLabel("What it says")).toHaveValue("Rooms smell of something. Never parrot the player's character.");
  await expect(dialog(page).locator("[data-patch]")).toHaveCount(1);
  await expect(dialog(page).getByRole("checkbox", { name: /Never retell what I just wrote/ })).toBeChecked();
  await expect(dialog(page).getByLabel(/^Temperature/)).toHaveValue("0.7");
  expect((await stateNow(request)).presets.filter((p) => !p.builtin)).toHaveLength(0);
  await dialog(page).getByRole("button", { name: "Save preset" }).click();
  await expect(section(page).locator('[data-preset="From elsewhere"]')).toBeVisible();
});

test("a file that is no preset is turned away in words", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/presets");
  await section(page).getByLabel("Choose a preset file").setInputFiles({ name: "notes.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') });
  await expect(section(page).getByRole("alert")).toContainText("neither a Cerberus preset nor a SillyTavern chat preset");
  await section(page).getByLabel("Choose a preset file").setInputFiles({ name: "ChatML.json", mimeType: "application/json", buffer: Buffer.from('{"name":"x","input_sequence":"a","output_sequence":"b"}') });
  await expect(section(page).getByRole("alert")).toContainText("instruct template");
});

test("a preset SillyTavern saved says what else its file holds, and doesn't tick a block that only goes with some requests", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/presets");
  await section(page).getByLabel("Choose a preset file").setInputFiles("tests/fixtures/sillytavern/Made up - preset.json");
  const box = dialog(page).locator("[data-st-import]");
  await expect(box.locator("[data-st-block]")).toHaveCount(3);
  await expect(box.locator('[data-st-block="covered"]', { hasText: "Carry on" })).toContainText("only when a reply is carried on");
  await expect(box.locator('[data-st-block="keep"]')).toHaveCount(1);
  await expect(box.locator("[data-st-left]")).toContainText("frequency penalty 0.4");
});

test("the whole panel can be taken out, and what is sent is then worked on directly", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/presets");
  await section(page).locator('[data-preset="A told tale"]').getByRole("button", { name: "Copy" }).click();
  await expect(dialog(page).locator('[data-switch="slow"]')).toBeVisible();
  const before = await dialog(page).locator(".preset-told").first().innerText();

  await dialog(page).getByRole("button", { name: "Take the panel out" }).click();
  // The switches are gone, and everything that was on is an entry with its words.
  await expect(dialog(page).locator("[data-switch]")).toHaveCount(0);
  await expect(dialog(page).locator("[data-prompt-map]")).toContainText("The narrator's rules");
  // The app's own parts stand in the same list, and open to a description, never to what was sent.
  const story = dialog(page).locator('[data-app-panel="What Cerberus adds for this reply"]');
  await story.getByRole("button").click();
  await expect(story).toContainText("put together anew for every reply");
  await expect(dialog(page).locator("[data-patch]")).toHaveCount(8);
  await expect((await open(dialog(page).locator('[data-patch="Take it slowly"]'))).getByLabel("What it says")).toHaveValue(/^Take your time\./);
  // The narrator is told the same as before.
  expect(await dialog(page).locator(".preset-told").first().innerText()).toBe(before);

  // An entry is changed and moved.
  const first = dialog(page).locator("[data-patch]").first();
  await expect(first).toHaveAttribute("data-patch", "Point of view and tense");
  await first.getByRole("button", { name: "Move down" }).click();
  await expect(dialog(page).locator("[data-patch]").first()).toHaveAttribute("data-patch", "How much people talk");
  await (await open(dialog(page).locator("[data-patch]").first())).getByLabel("What it says").fill("People say little, and mean it.");
  await dialog(page).getByLabel(/^What it is for/).fill("");
  await dialog(page).getByRole("button", { name: "Save preset" }).click();

  await expect(section(page).locator('[data-preset="A told tale (mine)"]')).toContainText("No panel: 8 entries sent as written");
  const app = await stateNow(request);
  const saved = app.presets.find((p) => p.name === "A told tale (mine)")!;
  expect(saved.panel).toBe("direct");
  expect(saved.patches[0]!.text).toBe("People say little, and mean it.");
  expect(saved.switches).toEqual([]);
});
