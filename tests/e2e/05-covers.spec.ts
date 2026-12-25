import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, PromptView, WorldDetail } from "../../src/shared/types.ts";
import { backToStory, json, openElse, openStory, say, sayFrom } from "./helpers.ts";

// What a person hides, on the page "Who is here" and on a person's page. The stand-in
// reads "NAME gives her answer.", "NAME adds that DETAIL." and "The truth
// about NAME is out." the way a real second reader would read the story.

const castRow = (page: Page, name: string) => page.locator(".cast-item", { hasText: name });
const hidesChip = (page: Page, name: string) => castRow(page, name).getByRole("button", { name: /^Hides \d/ });

async function fillOne(dialog: ReturnType<Page["getByRole"]>): Promise<void> {
  await dialog.getByLabel("What it is about").fill("the evening of the storm");
  await dialog.getByLabel("What is really so").fill("HERON she was up at the quarry");
  await dialog.getByLabel("What they say instead").fill("FINCH she was at her sister's");
  await dialog.getByLabel("What they own up to").fill("that she came home late");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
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

test("give someone something to hide, and watch the story show her answer, a detail she adds, and the truth coming out", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await openElse(page, "Who is here");
  await castRow(page, "Nine Coins").hover();
  await castRow(page, "Nine Coins").getByRole("button", { name: "Give Nine Coins something to hide" }).click();
  await fillOne(page.getByRole("dialog", { name: "What Nine Coins hides" }));
  await expect(hidesChip(page, "Nine Coins")).toHaveText("Hides 1");
  // Your own character is never offered one: you decide what they say.
  await castRow(page, "Sam Calloway").hover();
  await expect(castRow(page, "Sam Calloway").getByRole("button", { name: /something to hide/ })).toHaveCount(0);

  // The narrator is given her answer, and never what is really so.
  await sayFrom(page, "Who is here", "I sit down at the table.");
  let told = await lastPrompt(request, worldId, storyId);
  expect(told).toContain("<says>\nNine Coins, about the evening of the storm:\n- Their answer: FINCH she was at her sister's.");
  expect(told).toContain("they own up to this much and no more: that she came home late.");
  expect(told).not.toContain("HERON");

  // She adds something. It is written down, and she keeps to it from then on.
  await sayFrom(page, "Who is here", "Nine Coins adds that her sister made soup.");
  await hidesChip(page, "Nine Coins").click();
  let details = page.getByRole("dialog", { name: "What Nine Coins hides" });
  await expect(details).toContainText("HERON she was up at the quarry");
  await expect(details).toContainText("Added: her sister made soup");
  await expect(details.locator("q")).toHaveText("Nine Coins adds that her sister made soup.");
  await details.getByRole("button", { name: "Close" }).first().click();
  await sayFrom(page, "Who is here", "I ask what kind of soup.");
  told = await lastPrompt(request, worldId, storyId);
  expect(told).toContain("- They have since added, and keep to it: her sister made soup.");

  // The truth comes out in the story. She stops giving the answer.
  await sayFrom(page, "Who is here", "The truth about Nine Coins is out.");
  await expect(hidesChip(page, "Nine Coins")).toContainText("Hides 0");
  await expect(hidesChip(page, "Nine Coins")).toContainText("1 out");
  await hidesChip(page, "Nine Coins").click();
  details = page.getByRole("dialog", { name: "What Nine Coins hides" });
  await expect(details).toContainText('The story showed it: "The truth about Nine Coins is out."');
  // What the story showed can only be taken back by undoing the reply.
  await expect(details.getByRole("button", { name: "Take that back" })).toHaveCount(0);
  await details.getByRole("button", { name: "Close" }).first().click();
  await sayFrom(page, "Who is here", "I say nothing.");
  told = await lastPrompt(request, worldId, storyId);
  expect(told).not.toContain("FINCH");
  // From here she is played knowing it is known, so the narrator is told what came out.
  expect(told).toContain("- It has come out, and they no longer deny it: HERON she was up at the quarry.");

  await backToStory(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await openElse(page, "Who is here");
  await expect(hidesChip(page, "Nine Coins")).toHaveText("Hides 1");
});

test("mark the truth as out by hand, take it back, change the answer and keep what was said, then take it all away", async ({ page, request }) => {
  await openStory(page, request);
  await openElse(page, "Who is here");
  await castRow(page, "Nine Coins").hover();
  await castRow(page, "Nine Coins").getByRole("button", { name: "Give Nine Coins something to hide" }).click();
  await fillOne(page.getByRole("dialog", { name: "What Nine Coins hides" }));
  await sayFrom(page, "Who is here", "Nine Coins gives her answer.");

  await hidesChip(page, "Nine Coins").click();
  let details = page.getByRole("dialog", { name: "What Nine Coins hides" });
  await expect(details).toContainText("Gave the answer");
  await details.getByRole("button", { name: "The truth is out" }).click();
  await expect(details).toContainText("You marked it by hand");
  await expect(hidesChip(page, "Nine Coins")).toContainText("1 out");
  await details.getByRole("button", { name: "Take that back" }).click();
  await expect(details.getByRole("button", { name: "The truth is out" })).toBeVisible();
  await expect(hidesChip(page, "Nine Coins")).toHaveText("Hides 1");

  // Change the answer. It is still the same thing she hides, so what she was shown saying stays.
  await details.getByRole("button", { name: "Edit" }).click();
  const editor = page.getByRole("dialog", { name: "What Nine Coins hides" });
  await expect(editor.getByLabel("What they say instead")).toHaveValue("FINCH she was at her sister's");
  await editor.getByLabel("What they say instead").fill("WREN she was at the late shift");
  await editor.getByLabel("How well they keep it straight").selectOption("clumsy");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
  await hidesChip(page, "Nine Coins").click();
  details = page.getByRole("dialog", { name: "What Nine Coins hides" });
  await expect(details).toContainText("WREN she was at the late shift");
  await expect(details).toContainText("Gave the answer");

  await details.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("dialog", { name: "What Nine Coins hides" }).getByRole("button", { name: "Take all of it away" }).click();
  await expect(hidesChip(page, "Nine Coins")).toHaveCount(0);
});

test("what someone hides can be written on their page, and the rules are the server's to keep", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await page.goto(`/#/world/${worldId}`);
  await page.getByRole("link", { name: "People", exact: true }).click();
  await page.getByRole("button", { name: /Walter Brask/ }).click();
  const person = page.getByRole("dialog", { name: "Walter Brask", exact: true });
  await expect(person).toContainText("Nothing. They answer everything as this page says.");

  // The server is the one that says no, so a rule cannot be dodged by another screen.
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const thing = { matter: "the shed", truth: "x", story: "y" };
  const noAnswer = await request.put(`/api/worlds/${worldId}/people/${id("Walter Brask")}/covers`, { data: { covers: [{ ...thing, story: "" }] } });
  expect(noAnswer.status()).toBe(400);
  expect(((await noAnswer.json()) as { error: string }).error).toContain("the answer they give instead");
  const tooMany = await request.put(`/api/worlds/${worldId}/people/${id("Walter Brask")}/covers`, { data: { covers: [thing, thing, thing, thing] } });
  expect(((await tooMany.json()) as { error: string }).error).toContain("at most 3 things");
  const yours = await request.put(`/api/worlds/${worldId}/people/${id("Sam Calloway")}/covers`, { data: { covers: [thing] } });
  expect(((await yours.json()) as { error: string }).error).toContain("character you play");

  await person.getByRole("button", { name: "Give them something to hide" }).click();
  const editor = page.getByRole("dialog", { name: "What Walter Brask hides" });
  await editor.getByRole("button", { name: "Add something else they hide" }).click();
  await expect(editor.getByRole("group", { name: "Thing 2" })).toBeVisible();
  await editor.getByRole("button", { name: "Remove thing 2" }).click();
  await fillOne(editor);
  await expect(person).toContainText("One thing, each with the answer they give instead.");
  await person.getByRole("button", { name: "Edit what they hide" }).click();
  await expect(page.getByRole("dialog", { name: "What Walter Brask hides" }).getByLabel("What it is about")).toHaveValue("the evening of the storm");
});

test("what someone only says is remembered as their word, and you can change whose word it is", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await say(page, "Nine Coins says that the shed is locked.");
  await page.goto(`/#/world/${worldId}/memory`);
  const note = page.locator(".fact", { hasText: "Nine Coins says that the shed is locked." });
  await expect(note).toContainText("On Nine Coins's word");

  await note.getByRole("button", { name: "Change" }).click();
  const form = page.getByRole("dialog", { name: "Change this note" });
  await expect(form.getByLabel("Whose word it rests on")).toHaveValue(/\d+/);
  await form.getByLabel("Whose word it rests on").selectOption({ label: "Nobody's. The story showed it." });
  await form.getByRole("button", { name: "Save the change" }).click();
  await expect(form).toBeHidden();
  await expect(note).not.toContainText("word");
});

test("list what can be found about it: a clue turns up only where it is, and proof brings the truth out", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await openElse(page, "Who is here");
  await castRow(page, "Nine Coins").hover();
  await castRow(page, "Nine Coins").getByRole("button", { name: "Give Nine Coins something to hide" }).click();
  const editor = page.getByRole("dialog", { name: "What Nine Coins hides" });
  await editor.getByRole("button", { name: "Add something that can be found" }).click();
  await editor.getByLabel("What is found (1)").fill("WREN a bus ticket to the quarry road");
  await editor.getByLabel("Where it is (1)").fill("the kitchen table");
  // A clue with no ordinary explanation is refused: it would be proof.
  await editor.getByLabel("The ordinary explanation (1)").fill("ROOK her sister lives out that way");
  await editor.getByRole("button", { name: "Add something that can be found" }).click();
  await editor.getByLabel("What is found (2)").fill("LARK quarry dust in her coat pocket");
  await editor.getByLabel("Where it is (2)").fill("her coat in the hall");
  await editor.getByLabel(/This is proof \(2\)/).check();
  await expect(editor.getByLabel("The ordinary explanation (2)")).toHaveCount(0);
  // Only proof can say what it shows.
  await expect(editor.getByLabel("What it shows (1)")).toHaveCount(0);
  await editor.getByLabel("What it shows (2)").fill("SWIFT grey dust from the quarry face and a stub of fuse");
  await fillOne(editor);

  // What was written for the proof is still there when the editor is opened again, and saving leaves it alone.
  await hidesChip(page, "Nine Coins").click();
  await page.getByRole("dialog", { name: "What Nine Coins hides" }).getByRole("button", { name: "Edit" }).click();
  const again = page.getByRole("dialog", { name: "What Nine Coins hides" });
  await expect(again.getByLabel("What it shows (2)")).toHaveValue("SWIFT grey dust from the quarry face and a stub of fuse");
  await again.getByRole("button", { name: "Save", exact: true }).click();
  await expect(again).toBeHidden();

  // In the kitchen, the narrator is told of the ticket, with its ordinary explanation. The coat is not here.
  await sayFrom(page, "Who is here", "I look around.");
  let told = await lastPrompt(request, worldId, storyId);
  expect(told).toContain(
    "<here>\n- Can be found (the kitchen table): WREN a bus ticket to the quarry road. If anyone remarks on it, the ordinary explanation is: ROOK her sister lives out that way.\n</here>",
  );
  expect(told).not.toContain("LARK");
  expect(told).not.toContain("HERON");

  // The story shows it found. It settles nothing.
  await sayFrom(page, "Who is here", "Sam finds the bus ticket to the quarry road.");
  await hidesChip(page, "Nine Coins").click();
  let details = page.getByRole("dialog", { name: "What Nine Coins hides" });
  await expect(details.locator("li", { hasText: "WREN" }).locator("q")).toHaveText("Sam finds the bus ticket to the quarry road.");
  await expect(details.locator("li", { hasText: "LARK" })).toContainText("Not found yet");
  await expect(details.locator("li", { hasText: "LARK" })).toContainText("proof");
  await details.getByRole("button", { name: "Close" }).first().click();
  await expect(hidesChip(page, "Nine Coins")).toHaveText("Hides 1");

  // Proof is found. The truth is out without her saying a word.
  await sayFrom(page, "Who is here", "I go to her coat in the hall. Sam finds the quarry dust in her coat pocket.");
  // With the coat within reach, the narrator was told what the proof shows, in the words written for it, and not what is really so.
  const atCoat = await lastPrompt(request, worldId, storyId);
  expect(atCoat).toContain(
    "- Can be found (her coat in the hall): LARK quarry dust in her coat pocket. There is no ordinary explanation for it. Found, it shows this and nothing else: SWIFT grey dust from the quarry face and a stub of fuse.",
  );
  expect(atCoat).not.toContain("HERON");
  await expect(hidesChip(page, "Nine Coins")).toContainText("1 out");
  await hidesChip(page, "Nine Coins").click();
  details = page.getByRole("dialog", { name: "What Nine Coins hides" });
  await expect(details).toContainText('The story showed it: "Sam finds the quarry dust in her coat pocket."');
  await details.getByRole("button", { name: "Close" }).first().click();
  await sayFrom(page, "Who is here", "I turn to her.");
  told = await lastPrompt(request, worldId, storyId);
  expect(told).toContain("- It has come out, and they no longer deny it: HERON she was up at the quarry.");
  expect(told).not.toContain("<here>");
});
