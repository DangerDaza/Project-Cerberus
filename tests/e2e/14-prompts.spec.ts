import { expect, test, type Page } from "@playwright/test";
import type {
  PromptEdit,
  PromptView,
  PlayState,
} from "../../src/shared/types.ts";
import { ensureConnected, json, newStory } from "./helpers.ts";

// The prompts the app runs on, as Settings shows them: a plain warning first,
// then every prompt open to change, with a way back to how each one came.

const section = (page: Page) => page.locator("[data-prompts]");
const dialog = (page: Page) => page.getByRole("dialog");

test.afterEach(async ({ request }) => {
  await json(await request.delete("/api/prompts"));
});

test("the prompts are behind a warning, and backing out opens nothing", async ({
  page,
}) => {
  await page.goto("/#/settings/prompts");
  await expect(section(page).locator("[data-prompt]")).toHaveCount(0);
  await section(page).getByRole("button", { name: "Open the prompts" }).click();
  await expect(dialog(page)).toContainText(
    "You can seriously fuck your shit up here",
  );
  await expect(dialog(page)).toContainText(
    "It does not bring back anything a story has already written",
  );
  await dialog(page)
    .getByRole("button", { name: "Get me out of here" })
    .click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(section(page).locator("[data-prompt]")).toHaveCount(0);
});

test("a prompt is changed, reaches the narrator, and is restored", async ({
  page,
  request,
}) => {
  await ensureConnected(request);
  const story = await newStory(request);
  const base = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  const done = async (): Promise<number> =>
    (await json<PlayState>(await request.get(base))).messages.filter(
      (m) => m.role === "narrator" && m.variant?.status === "done",
    ).length;
  await expect.poll(done).toBe(1);
  // Settings opens on the world that was open last.
  await page.goto(`/#/world/${story.worldId}`);
  await expect(page.getByText("A quiet night")).toBeVisible();
  await page.goto("/#/settings/prompts");
  await section(page).getByRole("button", { name: "Open the prompts" }).click();
  await dialog(page).getByRole("button", { name: "Let me in" }).click();
  // However many prompts the app lists, each one has its card.
  const { prompts } = (await json(await request.get("/api/prompts"))) as { prompts: PromptEdit[] };
  expect(prompts.length).toBeGreaterThanOrEqual(10);
  await expect(section(page).locator("[data-prompt]")).toHaveCount(prompts.length);
  await expect(section(page)).toContainText("Every prompt is the default.");

  const card = section(page).locator('[data-prompt="narrator"]');
  await expect(card).toHaveAttribute("data-prompt-state", "default");
  await card.getByRole("button", { name: "Open" }).click();
  await expect(card).toContainText("What the app leans on in this one");
  const box = card.getByRole("textbox");
  const theDefault = await box.inputValue();
  expect(theDefault.length).toBeGreaterThan(500);
  await box.fill(`${theDefault}\n\nEvery reply mentions the ticking radiator.`);
  await card.getByRole("button", { name: "Save my version" }).click();
  await expect(card).toHaveAttribute("data-prompt-state", "yours");
  await expect(section(page)).toContainText(`1 of ${prompts.length} is your own version.`);

  // The next reply is written with it.
  await json(await request.post(`${base}/send`, { data: { text: "I listen.", note: "" } }));
  await expect.poll(done).toBe(2);
  const state = await json<PlayState>(await request.get(base));
  const reply = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const sent = await json<PromptView>(
    await request.get(
      `${base}/messages/${reply.id}/versions/${reply.variant!.id}/prompt`,
    ),
  );
  expect(sent.system[0]!.text).toContain(
    "Every reply mentions the ticking radiator.",
  );

  // One prompt goes back alone.
  await card.getByRole("button", { name: "Restore default" }).click();
  await expect(card).toHaveAttribute("data-prompt-state", "default");
  await expect(box).toHaveValue(theDefault);

  // And all of them at once, after being asked.
  await box.fill("Mine.");
  await card.getByRole("button", { name: "Save my version" }).click();
  await section(page)
    .getByRole("button", { name: "Restore all defaults" })
    .click();
  await dialog(page)
    .getByRole("button", { name: "Restore all defaults" })
    .click();
  await expect(section(page)).toContainText("Every prompt is the default.");
  const list = await json<{ prompts: PromptEdit[] }>(
    await request.get("/api/prompts"),
  );
  expect(list.prompts.every((p) => p.text === null)).toBe(true);
});
