import { crc32 } from "node:zlib";
import { expect, test } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { json, newStory } from "./helpers.ts";

// A SillyTavern character card, a picture or a JSON file, comes in as a
// person in a world. Nothing is saved until Save is pressed.

/** A real picture, as small as one can be made: 8 by 10 of one colour, as a PNG. */
const PICTURE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAKCAIAAAAGpYjXAAAAFElEQVR4nGOcVhHFgA0wYRUdRhIAZ8kBfLWLoYkAAAAASUVORK5CYII=", "base64");

/** That picture with a card packed into it the way SillyTavern does. */
function cardPicture(card: unknown): Buffer {
  const body = Buffer.concat([Buffer.from("tEXt"), Buffer.from("chara\0", "latin1"), Buffer.from(Buffer.from(JSON.stringify(card), "utf8").toString("base64"), "latin1")]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length - 4);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  const end = PICTURE.length - 12;
  return Buffer.concat([PICTURE.subarray(0, end), length, body, crc, PICTURE.subarray(end)]);
}

const CARD = {
  spec: "chara_card_v2",
  data: {
    name: "Hanne Lund",
    description: "{{char}} keeps the lighthouse. She is slow to trust.",
    personality: "dry, watchful",
    first_mes: "The door opens a hand's width.",
    mes_example: '<START>\n{{user}}: Is the light always on?\n{{char}}: "Since before you were born."',
    character_book: { entries: [{ keys: ["light"], content: "The lamp is oil." }] },
  },
};

const chooser = (page: import("@playwright/test").Page) => page.getByLabel("A character's file, from Cerberus or SillyTavern");

test("a card's picture comes in as a person, with their picture, and only once Save is pressed", async ({ page, request }) => {
  const { worldId } = await newStory(request);
  await page.goto(`/#/world/${worldId}/people`);
  const before = (await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people.length;

  await chooser(page).setInputFiles({ name: "Hanne Lund.png", mimeType: "image/png", buffer: cardPicture(CARD) });
  const form = page.getByRole("dialog", { name: "A new person" });
  await expect(form).toBeVisible();
  await expect(form.getByLabel("Name", { exact: true })).toHaveValue("Hanne Lund");
  await expect(form.getByLabel("In one line")).toHaveValue("dry, watchful");
  await expect(form.getByLabel("Anything else the narrator should know")).toHaveValue("Hanne Lund keeps the lighthouse. She is slow to trust.");
  await expect(form.getByLabel("A few lines in their voice")).toHaveValue('"Since before you were born."');
  await expect(form.getByLabel("Your own notes")).toHaveValue(/The card's first message:\nThe door opens a hand's width\./);
  await expect(form.locator("[data-card-said]")).toContainText("Nothing is saved until you press Save");
  await expect(form.locator("[data-card-said]")).toContainText("lorebook of 1 entry");
  // The card's picture is already theirs in the form.
  await expect(form.locator(".face")).toHaveAttribute("data-face", "picture");

  // Nothing has been saved yet.
  expect((await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`))).people.length).toBe(before);

  await form.getByRole("tab", { name: "Dialogue" }).click();
  await form.getByLabel("How they talk").fill("Few words, flat.");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole("button", { name: /Hanne Lund/ })).toBeVisible();

  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const hanne = world.people.find((p) => p.name === "Hanne Lund")!;
  expect(hanne.voice).toBe("Few words, flat.");
  expect(hanne.picture).not.toBe("");
  // The saved picture is a small copy that no longer carries the card inside it.
  const saved = await (await request.get(`/api/worlds/${worldId}/people/${hanne.id}/picture?v=${hanne.picture}`)).body();
  expect(saved.includes(Buffer.from("chara"))).toBe(false);
});

test("a card's JSON file comes in without a picture, a second of the same name is said, and a wrong file is refused in words", async ({ page, request }) => {
  const { worldId } = await newStory(request);
  await page.goto(`/#/world/${worldId}/people`);

  await chooser(page).setInputFiles({ name: "notes.json", mimeType: "application/json", buffer: Buffer.from('{"entries":{}}') });
  await expect(page.getByRole("alert")).toContainText("That file is a lorebook");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await chooser(page).setInputFiles({ name: "plain.png", mimeType: "image/png", buffer: PICTURE });
  await expect(page.getByRole("alert")).toContainText("carries no character card");

  await chooser(page).setInputFiles({ name: "nine.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ name: "Sarah", description: "Another of the name.", first_mes: "" })) });
  const form = page.getByRole("dialog", { name: "A new person" });
  await expect(form.getByLabel("Name", { exact: true })).toHaveValue("Sarah");
  await expect(form.locator(".face")).toHaveAttribute("data-face", "letter");
  await expect(form.locator("[data-card-said]")).toContainText("already has someone called Sarah");
  await form.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toBeHidden();
});

test("a card SillyTavern exported says what of it stays behind, and a kind of card that can't be read says what to do", async ({ page, request }) => {
  const { worldId } = await newStory(request);
  await page.goto(`/#/world/${worldId}/people`);
  await chooser(page).setInputFiles({ name: "Mira Holt.charx", mimeType: "application/octet-stream", buffer: Buffer.from([0x50, 0x4b, 3, 4, 20, 0, 0, 0]) });
  await expect(page.getByRole("alert")).toContainText("export the character from there as PNG or JSON");

  await chooser(page).setInputFiles("tests/fixtures/sillytavern/Mira Holt.json");
  const form = page.getByRole("dialog", { name: "A new person" });
  await expect(form.getByLabel("A few lines in their voice")).toHaveValue('"Eleven, and the lamp oil."\n"Sit down first."');
  const said = form.locator("[data-card-said]");
  await expect(said).toContainText('tied to a lorebook called "Salt Inn"');
  await expect(said).toContainText("1 regex script");
});
