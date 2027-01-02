import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { LoreView } from "../../src/shared/lore.ts";
import { ensureConnected, job, json, openElse, openStory } from "./helpers.ts";

// Sibyl, used the way a player would: she is asked for a book, nothing is in
// the world until it is kept, one Undo takes it back, and something changed by
// hand since is not taken back without a question. The stand-in AI gives back
// what it is handed, so a test says what she suggests.

const sibyl = (page: Page) => page.locator("[data-sibyl]");
const card = (page: Page, title: string) => sibyl(page).getByRole("article", { name: new RegExp(title) });
const lore = async (request: APIRequestContext, worldId: string): Promise<LoreView> => json<LoreView>(await request.get(`/api/worlds/${worldId}/lore`));
const world = async (request: APIRequestContext, name: string): Promise<string> => (await json<{ id: string }>(await request.post("/api/worlds", { data: { name, premise: "" } }))).id;

async function ask(page: Page, text: string): Promise<void> {
  await sibyl(page).getByLabel("What would you like made or changed?").fill(text);
  await sibyl(page).getByRole("button", { name: "Ask", exact: true }).click();
}

test.beforeEach(async ({ request }) => {
  await ensureConnected(request);
});

test("a book is asked for beside the Lorebooks page, kept, and taken back", async ({ page, request }) => {
  const id = await world(request, "Sibyl's guild");
  await page.goto(`/#/world/${id}/lore`);
  await page.getByRole("button", { name: "Have Sibyl write some" }).click();
  const beside = page.getByRole("complementary", { name: "Sibyl" });
  await expect(beside).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/world/${id}/lore`));
  await ask(page, "Make a guild book.");
  await expect(card(page, "The Lamplighters' Guild").first()).toBeVisible();
  expect((await lore(request, id)).books).toHaveLength(0);

  await beside.getByRole("button", { name: /^Keep all 4/ }).click();
  await expect(beside.getByText("You kept 4 together.")).toBeVisible();
  // The page beside her shows it without being opened again.
  await expect(page.getByRole("region", { name: "Lorebooks" }).getByText("The Lamplighters' Guild")).toBeVisible();
  expect((await lore(request, id)).books).toHaveLength(1);

  await beside.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("region", { name: "Lorebooks" }).getByText("The Lamplighters' Guild")).toHaveCount(0);
  expect((await lore(request, id)).books).toHaveLength(0);

  // No page reaches in under her, the wall of people included.
  await page.goto(`/#/world/${id}/people`);
  await expect(page.getByRole("heading", { name: "Characters" })).toBeVisible();
  const edge = (await beside.boundingBox())!.x;
  const main = (await page.locator(".frame-main").boundingBox())!;
  expect(main.x + main.width).toBeLessThanOrEqual(edge);
  await beside.getByRole("button", { name: "Close" }).click();
  await expect(beside).toHaveCount(0);
});

test("on a phone she has a page of her own, and what was asked is still there after looking elsewhere", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const id = await world(request, "Sibyl on a phone");
  await page.goto(`/#/world/${id}`);
  await page.getByRole("link", { name: "More" }).click();
  await page.getByRole("link", { name: "Sibyl" }).click();
  await expect(page).toHaveURL(new RegExp(`/world/${id}/sibyl`));
  await ask(page, "Make a guild book.");
  await expect(card(page, "The Lamplighters' Guild").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await sibyl(page).getByLabel("What would you like made or changed?").fill("half a thought");
  await page.goBack();
  await expect(page).not.toHaveURL(/sibyl$/);
  await page.getByRole("link", { name: "Sibyl" }).click();
  await expect(sibyl(page).getByLabel("What would you like made or changed?")).toHaveValue("half a thought");
  await expect(card(page, "The Lamplighters' Guild").first()).toBeVisible();
});

test("a card is changed before it is kept, and one thing can be passed over", async ({ page, request }) => {
  const id = await world(request, "Sibyl's cards");
  await page.goto(`/#/world/${id}/sibyl`);
  await ask(page, "Make a guild book.");
  const entry = sibyl(page).locator('[data-card="make_entry"]').first();
  await entry.getByRole("button", { name: /^Change/ }).click();
  await entry.getByLabel("Title").fill("My own title");
  await entry.getByRole("button", { name: "Done" }).click();
  await expect(card(page, "My own title")).toBeVisible();
  await sibyl(page).locator('[data-card="make_entry"]').last().getByRole("button", { name: /^Pass over/ }).click();
  await sibyl(page).getByRole("button", { name: "Keep all 3" }).click();
  await expect(sibyl(page).getByText("You kept 3 together.")).toBeVisible();
  await page.goto(`/#/world/${id}/lore`);
  await page.getByRole("region", { name: "Lorebooks" }).getByText("The Lamplighters' Guild").click();
  await expect(page.getByRole("region", { name: "The book" }).getByText("My own title")).toBeVisible();
});

test("a delete stands apart, and a hand change since is asked about", async ({ page, request }) => {
  const id = await world(request, "Sibyl's shelf");
  const made = await json<{ book: { book: { id: number } } }>(await request.post(`/api/worlds/${id}/lore/books`, { data: { name: "Old tides", about: "", links: [] } }));
  const bookId = made.book.book.id;
  await page.goto(`/#/world/${id}/sibyl`);
  await ask(page, `{"say":"Renamed.","changes":[{"do":"change_book","book":${bookId},"name":"New tides"}]}`);
  await card(page, "tides").getByRole("button", { name: /^Keep/ }).click();
  await expect(sibyl(page).getByText("You kept one.")).toBeVisible();
  await request.patch(`/api/worlds/${id}/lore/books/${bookId}`, { data: { name: "My tides" } });
  await sibyl(page).getByRole("button", { name: "Undo" }).click();
  const asked = page.getByRole("dialog", { name: "You changed this since" });
  await expect(asked).toContainText("My tides");
  await asked.getByRole("button", { name: "Leave what I changed" }).click();
  await expect(asked).toHaveCount(0);
  expect((await lore(request, id)).books[0]!.name).toBe("My tides");

  await ask(page, `{"say":"Gone.","changes":[{"do":"delete_book","book":${bookId}}]}`);
  const gone = sibyl(page).locator('[data-card="delete_book"]');
  await expect(gone).toBeVisible();
  await expect(sibyl(page).getByRole("button", { name: /^Keep all/ })).toHaveCount(0);
  await gone.getByRole("button", { name: /^Delete/ }).click();
  await expect.poll(async () => (await lore(request, id)).books.length).toBe(0);
  await sibyl(page).getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await lore(request, id)).books[0]?.name).toBe("My tides");
});

test("a person is made beside the Characters page, changed in the card first, and shows there at once", async ({ page, request }) => {
  const id = await world(request, "Sibyl's people");
  await page.goto(`/#/world/${id}/people`);
  await page.getByRole("navigation", { name: "Sibyl's people" }).getByRole("link", { name: "Sibyl", exact: true }).click();
  await ask(page, '{"say":"Here she is.","changes":[{"do":"make_person","name":"Tilda Brack","summary":"Keeps the inn.","want":"A quiet year."},{"do":"make_place","name":"The Long Table","area":"Dockside"}]}');
  const tilda = sibyl(page).locator('[data-card="make_person"]');
  await tilda.getByRole("button", { name: /^Change/ }).click();
  await tilda.getByLabel("What they want").fill("A loud year.");
  await tilda.getByRole("button", { name: "Done" }).click();
  await expect(tilda).toContainText("A loud year.");
  await sibyl(page).getByRole("button", { name: "Keep all 2" }).click();
  await expect(page.locator(".frame-main").getByText("Tilda Brack")).toBeVisible();
  const people = (await json<{ people: { name: string; want: string }[] }>(await request.get(`/api/worlds/${id}`))).people;
  expect(people.map((p) => [p.name, p.want])).toEqual([["Tilda Brack", "A loud year."]]);
  await sibyl(page).getByRole("button", { name: "Undo" }).click();
  await expect(page.locator('[data-person-row="Tilda Brack"]')).toHaveCount(0);
});

test("she changes a setting at once when it is kept, sets it back, and shows the way to the rest", async ({ page, request }) => {
  const id = await world(request, "Sibyl's settings");
  const ground = (): Promise<string> => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto(`/#/world/${id}/sibyl`);
  await ask(page, '{"say":"A light one, then. Bigger letters are yours to set.","changes":[{"do":"change_setting","setting":"theme","to":"bone"}],"show":["comfort"]}');
  const card = sibyl(page).locator('[data-card="change_setting"]');
  const before = await ground();
  await expect(card).toContainText("In every world");
  await expect(card).toContainText("Not set yet");
  await card.getByRole("button", { name: "Keep Theme" }).click();
  await expect.poll(ground).not.toBe(before);
  await expect(card.getByRole("link", { name: "See it in Settings" })).toHaveAttribute("href", "#/settings/look");
  await sibyl(page).getByRole("button", { name: "Undo" }).click();
  await expect.poll(ground).toBe(before);
  await card.getByRole("button", { name: "Change Theme" }).click();
  await card.getByLabel("Theme").selectOption({ label: "Ash" });
  await card.getByRole("button", { name: "Done" }).click();
  await expect(card).toContainText("Ash");

  await ask(page, '{"say":"Shorter, then.","changes":[{"do":"change_setting","setting":"reply_length","to":"40 to 90"}]}');
  const length = card.filter({ hasText: "Reply length" });
  await expect(length).toContainText("120 to 220 words");
  await length.getByRole("button", { name: "Change Reply length" }).click();
  await length.getByLabel("Reply length: at least").fill("60");
  await length.getByLabel("Reply length: at most").fill("110");
  await length.getByRole("button", { name: "Done" }).click();
  await expect(length).toContainText("60 to 110 words");
  await length.getByRole("button", { name: "Keep Reply length" }).click();
  await expect(length).toContainText("See it in Settings");
  await sibyl(page).getByRole("button", { name: "Undo" }).first().click();
  await expect(length.getByRole("button", { name: "Keep Reply length" })).toBeVisible();

  await sibyl(page).getByRole("link", { name: "Settings, Accessibility" }).click();
  await expect(page.locator("#settings-comfort")).toBeVisible();
});

test("her AI is chosen in Settings", async ({ page, request }) => {
  // An address from before the table of who does what leads to it.
  await page.goto("/#/settings/sibyl");
  await expect(page.getByRole("heading", { name: "AI", level: 1 })).toBeVisible();
  const before = (await json<{ sibyl: { effort: string } }>(await request.get("/api/state"))).sibyl;
  await job(page, "Sibyl the helper").effort.selectOption("low");
  await expect.poll(async () => (await json<{ sibyl: { effort: string } }>(await request.get("/api/state"))).sibyl.effort).toBe("low");
  await request.put("/api/sibyl", { data: before });
});

test("from a story she opens over it, and Esc goes back to the story", async ({ page, request }) => {
  const { storyId } = await openStory(page, request);
  await openElse(page, "Sibyl");
  await expect(page).toHaveURL(new RegExp(`/story/${storyId}/sibyl$`));
  await expect(page.getByRole("heading", { name: "Sibyl", level: 1 })).toBeVisible();
  await expect(sibyl(page).getByLabel("What would you like made or changed?")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`/story/${storyId}$`));
});

test("she stands on the box without covering a word, moves, and stands still where less motion is asked for", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const id = await world(request, "Sibyl stands");
  await page.goto(`/#/world/${id}/sibyl`);
  const figure = page.locator(".sibyl-figure");
  await expect(figure).toHaveAttribute("data-doing", "idle");
  const at = (await figure.boundingBox())!;
  const box = (await sibyl(page).getByLabel("What would you like made or changed?").boundingBox())!;
  expect(Math.abs(at.y + at.height - box.y)).toBeLessThanOrEqual(1);
  const words = await page.locator(".sibyl-ask .field-label").evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().right;
  });
  expect(words).toBeLessThanOrEqual(at.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  const moves = (): Promise<number> => figure.evaluate((el) => el.getAnimations().length);
  expect(await moves()).toBe(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await moves()).toBe(0);

  // While she works her orb is lit.
  await page.route("**/sibyl", async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), busy: true } });
  });
  await page.reload();
  await expect(figure).toHaveAttribute("data-doing", "thinking");
});
