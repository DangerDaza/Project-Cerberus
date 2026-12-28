import { expect, test, type Page } from "@playwright/test";
import type { PlayState, PromptView } from "../../src/shared/types.ts";
import { backToStory, finished, json, openElse, openStory, sayFrom, undoFrom, who, told } from "./helpers.ts";

// Conditions on the page "Who is here". The stand-in note-taker ends a condition when
// the player writes "NAME is no longer CONDITION." and starts one on
// "NAME is now hurt: WHAT."

const castRow = (page: Page, name: string) => page.locator(".cast-item", { hasText: name });
const chips = (page: Page, name: string) => castRow(page, name).locator(".condition:not(.condition-add)");

async function give(page: Page, who: string, fill: (dialog: ReturnType<Page["getByRole"]>) => Promise<void>): Promise<void> {
  await castRow(page, who).hover();
  await castRow(page, who).getByRole("button", { name: `Give ${who} a condition` }).click();
  const dialog = page.getByRole("dialog", { name: `Give ${who} a condition` });
  await fill(dialog);
  await dialog.getByRole("button", { name: "Give it" }).click();
  await expect(dialog).toBeHidden();
}

test("give someone a condition, see it beside their name, and the narrator is told its rules", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await openElse(page, "Who is here");
  await give(page, "Sarah", async (dialog) => {
    await told(dialog, "Condition", "Jealous").check();
    await expect(dialog.locator('[data-told="Jealous"]')).toContainText("Find out more about the rival");
    await dialog.getByLabel("About whom or what").fill("Dawn Reyes");
    await dialog.getByLabel("How Sarah does it").fill("With small, friendly questions");
  });
  await expect(chips(page, "Sarah")).toHaveText(["Jealous"]);

  await sayFrom(page, "Who is here", "I mention that Dawn dropped a parcel round.");
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const view = await json<PromptView>(
    await request.get(`/api/worlds/${worldId}/stories/${storyId}/messages/${last.id}/versions/${last.variant!.id}/prompt`),
  );
  const tail = view.messages.at(-1)!.parts.map((p) => p.text).join("\n");
  expect(tail).toContain("Find out more about the rival (this is about: Dawn Reyes)");
  expect(tail).toContain("How Sarah does it: With small, friendly questions");
  // The narrator gets rules of behaviour, not the label.
  expect(tail).not.toContain("Jealous");

  // Its details open from the chip, and it can be ended by hand.
  await chips(page, "Sarah").first().click();
  const details = page.getByRole("dialog", { name: "Sarah is Jealous" });
  await expect(details).toContainText("Admit to being jealous");
  await details.getByRole("button", { name: "End it now" }).click();
  await expect(chips(page, "Sarah")).toHaveCount(0);
});

test("the story ends a condition, and Undo gives it back", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");
  await give(page, "Sarah", async (dialog) => {
    await told(dialog, "Condition", "Smitten").check();
  });
  await expect(chips(page, "Sarah")).toHaveText(["Smitten"]);

  await sayFrom(page, "Who is here", "Sarah is no longer smitten.");
  await expect(chips(page, "Sarah")).toHaveCount(0);

  await undoFrom(page, "Who is here");
  await expect(chips(page, "Sarah")).toHaveText(["Smitten"]);
});

test("an injury in the story shows on the person, and your own character is only offered the body", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");
  await sayFrom(page, "Who is here", "Sarah is now hurt: her right wrist.");
  await expect(chips(page, "Sarah")).toHaveText(["Hurt"]);

  await castRow(page, "Sam Calloway").hover();
  await castRow(page, "Sam Calloway").getByRole("button", { name: "Give Sam Calloway a condition" }).click();
  const dialog = page.getByRole("dialog", { name: "Give Sam Calloway a condition" });
  await expect(dialog.getByRole("radiogroup", { name: "Condition" }).getByRole("radio")).toHaveCount(3);
  for (const name of ["Hurt", "Exhausted", "Your own"]) await expect(told(dialog, "Condition", name)).toHaveCount(1);
  await expect(dialog).toContainText("the app does not decide how you feel");
});

test("a sealed condition leaves no trace on the screen or in anything it can ask for", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await openElse(page, "Who is here");
  const seen: string[] = [];
  page.on("response", (res) => {
    if (res.url().includes("/api/")) void res.text().then((t) => seen.push(t)).catch(() => {});
  });

  await give(page, "Sarah", async (dialog) => {
    await told(dialog, "Condition", "Vengeful").check();
    await dialog.getByLabel("About whom or what").fill("ZEBRA-FINCH the canary");
    await told(dialog, "Who knows", "sealed").check();
    await expect(dialog).toContainText("Only the story can end it.");
  });
  // No chip, no count, no lock.
  await expect(chips(page, "Sarah")).toHaveCount(0);

  await sayFrom(page, "Who is here", "I ask how her day was.");
  await page.reload();
  await expect(who(page)).toBeVisible();
  await expect(chips(page, "Sarah")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("ZEBRA-FINCH");
  // Nor in the story itself.
  await backToStory(page);
  await finished(page);
  await expect(page.locator("body")).not.toContainText("ZEBRA-FINCH");

  // Everything the server answered while this happened, and everything else it can be asked.
  const state = await json<PlayState>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  for (const path of [
    `/api/worlds/${worldId}`,
    `/api/worlds/${worldId}/memory`,
    `/api/worlds/${worldId}/conditions?ended=1`,
    `/api/worlds/${worldId}/stories/${storyId}`,
    `/api/worlds/${worldId}/stories/${storyId}/messages/${last.id}/versions/${last.variant!.id}/prompt`,
  ]) {
    seen.push(await (await request.get(path)).text());
  }
  expect(seen.length).toBeGreaterThan(5);
  for (const answer of seen) expect(answer).not.toContain("ZEBRA-FINCH");
});
