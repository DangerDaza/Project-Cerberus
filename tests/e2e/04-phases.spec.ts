import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, PromptView, WorldDetail } from "../../src/shared/types.ts";
import { json, openElse, openStory, sayFrom, undoFrom, who } from "./helpers.ts";

// Phases on the page "Who is here" and on a person's page. The stand-in note-taker
// moves someone on when the player writes "NAME reaches a turning point."

const castRow = (page: Page, name: string) => page.locator(".cast-item", { hasText: name });
const phaseChip = (page: Page, name: string) => castRow(page, name).locator(".condition-phase");

async function fillPhases(dialog: ReturnType<Page["getByRole"]>): Promise<void> {
  await dialog.getByLabel("Name of phase 1").fill("Warm");
  await dialog.getByLabel("What they do").nth(0).fill("KESTREL asks about Sam's day");
  await dialog.getByLabel("If asked what is wrong, they say").nth(0).fill("Only tired");
  await dialog.getByLabel("Moves on when").fill("Sam mentions the letter");
  await dialog.getByLabel("Name of phase 2").fill("Cold");
  await dialog.getByLabel("What they do").nth(1).fill("OSPREY answers in single words");
  await dialog.getByRole("button", { name: "Save phases" }).click();
  await expect(dialog).toBeHidden();
}

/** What the narrator was told for the newest reply, as the screen may see it. */
async function lastPrompt(request: APIRequestContext, worldId: string, storyId: number): Promise<string> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const view = await json<PromptView>(
    await request.get(`/api/worlds/${worldId}/stories/${storyId}/messages/${last.id}/versions/${last.variant!.id}/prompt`),
  );
  return view.messages.at(-1)!.parts.map((p) => p.text).join("\n");
}

test("write someone's phases, watch the story move them on, and see the narrator told only the phase they are in", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await openElse(page, "Who is here");
  await castRow(page, "Nine Coins").hover();
  await castRow(page, "Nine Coins").getByRole("button", { name: "Give Nine Coins phases" }).click();
  await fillPhases(page.getByRole("dialog", { name: "Nine Coins's phases" }));
  await expect(phaseChip(page, "Nine Coins")).toContainText("Warm");
  await expect(phaseChip(page, "Nine Coins")).toContainText("1 of 2");
  // Your own character is never offered phases.
  await castRow(page, "Sam Calloway").hover();
  await expect(castRow(page, "Sam Calloway").getByRole("button", { name: /phases/ })).toHaveCount(0);

  await sayFrom(page, "Who is here", "I sit down at the table.");
  let told = await lastPrompt(request, worldId, storyId);
  expect(told).toContain("<now>\nNine Coins:\n- What they do: KESTREL asks about Sam's day.");
  expect(told).not.toContain("OSPREY");
  expect(told).not.toContain("Sam mentions the letter");

  // The story shows the turning point. She does not change in the middle of the scene.
  await sayFrom(page, "Who is here", "Nine Coins reaches a turning point.");
  await expect(phaseChip(page, "Nine Coins").getByLabel("Moves on when this scene ends")).toBeVisible();
  await phaseChip(page, "Nine Coins").click();
  const details = page.getByRole("dialog", { name: "Nine Coins: Warm" });
  await expect(details).toContainText('Nine Coins moves on to "Cold" when this scene ends.');
  await expect(details).toContainText('The story showed it: "Nine Coins reaches a turning point."');
  await details.getByRole("button", { name: "Close" }).click();
  await sayFrom(page, "Who is here", "I dry the cups.");
  told = await lastPrompt(request, worldId, storyId);
  expect(told).toContain("KESTREL");
  expect(told).not.toContain("OSPREY");

  // The scene ends, and the move takes hold.
  await who(page).getByRole("button", { name: "End the scene" }).click();
  await page.getByRole("button", { name: "Begin scene 2" }).click();
  await expect(who(page).getByRole("heading", { name: "Scene 2" })).toBeVisible();
  await expect(phaseChip(page, "Nine Coins")).toContainText("Cold");
  await expect(phaseChip(page, "Nine Coins")).toContainText("2 of 2");
  await sayFrom(page, "Who is here", "Good morning.");
  told = await lastPrompt(request, worldId, storyId);
  expect(told).toContain("- What they do: OSPREY answers in single words.");
  expect(told).not.toContain("KESTREL");
});

test("move someone on by hand, change your mind, and Undo takes back a move the story made", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");
  await castRow(page, "Nine Coins").hover();
  await castRow(page, "Nine Coins").getByRole("button", { name: "Give Nine Coins phases" }).click();
  await fillPhases(page.getByRole("dialog", { name: "Nine Coins's phases" }));

  await phaseChip(page, "Nine Coins").click();
  let details = page.getByRole("dialog", { name: "Nine Coins: Warm" });
  await details.getByRole("button", { name: "Move on when this scene ends" }).click();
  await expect(phaseChip(page, "Nine Coins").getByLabel("Moves on when this scene ends")).toBeVisible();
  await phaseChip(page, "Nine Coins").click();
  details = page.getByRole("dialog", { name: "Nine Coins: Warm" });
  await expect(details).toContainText("You moved them on by hand.");
  await details.getByRole("button", { name: "Keep them here" }).click();
  await expect(phaseChip(page, "Nine Coins").getByLabel("Moves on when this scene ends")).toHaveCount(0);

  await sayFrom(page, "Who is here", "Nine Coins reaches a turning point.");
  await expect(phaseChip(page, "Nine Coins").getByLabel("Moves on when this scene ends")).toBeVisible();
  await undoFrom(page, "Who is here");
  await expect(phaseChip(page, "Nine Coins").getByLabel("Moves on when this scene ends")).toHaveCount(0);
  await expect(phaseChip(page, "Nine Coins")).toContainText("1 of 2");
});

test("phases can be written on a person's page, and a phase with nothing to do is refused in plain words", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await page.goto(`/#/world/${worldId}`);
  await page.getByRole("link", { name: "People", exact: true }).click();
  await page.getByRole("button", { name: /Walter Brask/ }).click();
  const person = page.getByRole("dialog", { name: "Walter Brask", exact: true });
  await expect(person).toContainText("None. They stay who this page says they are for the whole story.");
  await person.getByRole("button", { name: "Write phases" }).click();
  const editor = page.getByRole("dialog", { name: "Walter Brask's phases" });

  // The server is the one that says no, so a rule cannot be dodged by another screen.
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const walter = world.people.find((p) => p.name === "Walter Brask")!.id;
  const refused = await request.put(`/api/worlds/${worldId}/people/${walter}/phases`, { data: { phases: [{ name: "Only one", does: "x" }] } });
  expect(refused.status()).toBe(400);
  expect(((await refused.json()) as { error: string }).error).toContain("at least 2 phases");

  await editor.getByRole("button", { name: "Add a phase" }).click();
  await expect(editor.getByLabel("Name of phase 3")).toBeVisible();
  await editor.getByRole("button", { name: "Remove phase 3" }).click();
  await fillPhases(editor);
  await expect(person).toContainText('2 phases. Now in "Warm".');
  await person.getByRole("button", { name: "Edit phases" }).click();
  await expect(page.getByRole("dialog", { name: "Walter Brask's phases" }).getByLabel("Name of phase 2")).toHaveValue("Cold");
  await page.getByRole("dialog", { name: "Walter Brask's phases" }).getByRole("button", { name: "Take all phases away" }).click();
  await expect(person).toContainText("None. They stay who this page says they are for the whole story.");
});
