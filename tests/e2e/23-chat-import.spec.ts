// A SillyTavern chat comes in as a story. The chat here is made up.

import { expect, test } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, ensureConnected, finished, json, replies } from "./helpers.ts";

const line = (name: string, isUser: boolean, mes: string, more: Record<string, unknown> = {}): string =>
  JSON.stringify({ name, is_user: isUser, is_system: false, send_date: "November 2, 2026 7:41pm", mes, extra: {}, ...more });

/** A greeting, two exchanges, a hidden line, a last reply kept in two versions, and a last line never answered. */
const CHAT = [
  JSON.stringify({ user_name: "Wren Abbot", character_name: "Marit Vos", create_date: "2026-11-02@19h40m12s", chat_metadata: {} }),
  line("Marit Vos", false, "The lamp is already lit when you come in."),
  line("Wren Abbot", true, "I shake the rain off my coat and ask where the keeper is."),
  line("Marit Vos", false, '"Gone since Tuesday," she says, and goes on trimming the wick.'),
  line("Wren Abbot", true, "/hide", { is_system: true }),
  line("Wren Abbot", true, "I look at the bell."),
  line("Marit Vos", false, "The bell has no clapper.", { swipes: ["The bell is green with age.", "The bell has no clapper."], swipe_id: 1 }),
  line("Wren Abbot", true, "I ask who took it."),
].join("\n");

const chatFile = { name: "Marit Vos - the lamp room.jsonl", mimeType: "application/jsonl", buffer: Buffer.from(CHAT) };

test("a chat comes in as a story to carry on, and its old lines are read into memory only when asked", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await json<WorldDetail>(await request.post("/api/worlds", { data: { starter: true } }));
  await page.goto(`/#/world/${world.id}`);

  // What the chat holds is shown before anything is brought in.
  await page.getByLabel("A SillyTavern chat file").setInputFiles(chatFile);
  const form = page.getByRole("dialog", { name: "Bring in a chat" });
  const look = form.locator("[data-chat-look]");
  await expect(look).toContainText("3 replies and 3 lines of yours");
  await expect(look).toContainText("1 reply has other versions");
  await expect(look).toContainText("1 hidden line is left out");
  await expect(look).toContainText("Marit Vos, 3 replies. New to this world");
  await expect(look).toContainText("stops on a line of yours that was never answered");
  await expect(form.getByLabel("Title")).toHaveValue("Marit Vos - the lamp room");
  await expect(form.getByLabel("What they are called")).toHaveValue("Wren Abbot");
  await expect(form.getByRole("checkbox", { name: /opens with a quotation mark is Marit Vos speaking/ })).toBeChecked();

  await form.getByLabel("Title").fill("The keeper's lamp");
  await form.getByLabel("Where").fill("The lamp room");
  await form.getByLabel("Weather").fill("Rain");
  await form.getByRole("button", { name: "Bring it in" }).click();

  const done = page.getByRole("dialog", { name: "The chat is a story now" });
  await expect(done).toContainText("The keeper's lamp holds 3 exchanges in 1 scene");
  await expect(done).toContainText("1 reply came with other versions");
  await expect(done).toContainText("New in this world, with a name and nothing else yet: Wren Abbot, Marit Vos");
  await expect(done).toContainText("No AI was asked anything");
  await done.getByRole("button", { name: "Stay here" }).click();

  // The story is in the list, and the world's page says what is not in memory yet.
  await expect(page.locator(".story-title", { hasText: "The keeper's lamp" })).toBeVisible();
  const old = page.locator("[data-old-lines]");
  await expect(old).toContainText("The keeper's lamp was brought in from a chat. 3 replies of it are not in memory yet");

  // On its own page it reads as a story, and the line the chat never answered is ready to send.
  await page.locator(".story-title", { hasText: "The keeper's lamp" }).click();
  await finished(page);
  await expect(replies(page)).toHaveCount(3);
  await expect(replies(page).nth(1)).toContainText("Gone since Tuesday");
  await expect(replies(page).nth(1)).toContainText("Marit Vos");
  await expect(page.getByText("I look at the bell.")).toBeVisible();
  await expect(page.getByText("/hide")).toHaveCount(0);
  await expect(composer(page)).toHaveValue("I ask who took it.");

  // The newest reply's other version came along, with the one that was showing still showing.
  const last = replies(page).last();
  await expect(last).toContainText("The bell has no clapper.");
  await expect(last).toContainText("Version 2 of 2");

  // It can be carried on, and Undo takes the new exchange back.
  await page.getByRole("button", { name: "Send" }).click();
  await expect(replies(page)).toHaveCount(4);
  await finished(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(replies(page)).toHaveCount(3);

  // Back on the world's page, the old lines are read only after saying how many requests that takes.
  await page.goto(`/#/world/${world.id}`);
  await expect(old).toContainText("3 replies of it are not in memory yet");
  await old.getByRole("button", { name: "Read them into memory" }).click();
  const ask = page.getByRole("dialog", { name: "Read The keeper's lamp into memory?" });
  await expect(ask).toContainText("This asks the AI that takes your notes 3 times: once for each of 3 replies.");
  await expect(ask).toContainText("You can stop it at any point.");
  await ask.getByRole("button", { name: "Read them: 3 AI requests" }).click();
  // Once they are read, the line goes.
  await expect(old).toHaveCount(0, { timeout: 20_000 });
  const left = await json<{ stories: unknown[] }>(await request.get(`/api/worlds/${world.id}/chats/old-lines`));
  expect(left.stories).toEqual([]);
});

test("a file that is no chat is refused in plain words, and nothing is brought in", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await json<WorldDetail>(await request.post("/api/worlds", { data: { starter: true } }));
  await page.goto(`/#/world/${world.id}`);
  await page.getByLabel("A SillyTavern chat file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("These are only some words.") });
  await expect(page.getByRole("alert")).toContainText("not a SillyTavern chat");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const after = await json<WorldDetail>(await request.get(`/api/worlds/${world.id}`));
  expect(after.stories).toHaveLength(0);
});

test("a chat with several writers says what stays behind, and its hidden lines come along when they are asked for", async ({ page, request }) => {
  await ensureConnected(request);
  const world = await json<WorldDetail>(await request.post("/api/worlds", { data: { starter: true } }));
  await page.goto(`/#/world/${world.id}`);
  await page.getByLabel("A SillyTavern chat file").setInputFiles("tests/fixtures/sillytavern/Mira Holt - chat.jsonl");
  const form = page.getByRole("dialog", { name: "Bring in a chat" });
  const look = form.locator("[data-chat-look]");
  await expect(look).toContainText("6 replies and 2 lines of yours");
  await expect(look).toContainText("2 hidden lines are left out");
  await expect(look).toContainText("1 line of SillyTavern's own");
  await expect(look).toContainText("The Weather, 1 reply. Read as the narrator telling the story");
  await expect(look.locator("[data-chat-left]")).toContainText("author's note stays behind");
  await expect(form.getByRole("checkbox", { name: /said by whoever the chat names over that reply/ })).toBeChecked();

  await form.getByLabel("Title").fill("The Salt Inn");
  await look.getByRole("checkbox", { name: /Bring in the 2 hidden lines too/ }).check();
  await expect(look).toContainText("7 replies and 3 lines of yours");
  await expect(look).toContainText("2 of them are hidden from SillyTavern's AI, and come in with the rest");
  // What was typed stays typed.
  await expect(form.getByLabel("Title")).toHaveValue("The Salt Inn");
  await form.getByRole("button", { name: "Bring it in" }).click();
  const done = page.getByRole("dialog", { name: "The chat is a story now" });
  await expect(done).toContainText("The Salt Inn holds 7 exchanges in 1 scene");
  await done.getByRole("button", { name: "Open the story" }).click();
  await finished(page);
  await expect(page.getByText("I shake the rain off.")).toBeVisible();
  await expect(page.getByText("remember to pay her")).toHaveCount(0);
  await expect(replies(page).last()).toContainText("Mira Holt");
});
