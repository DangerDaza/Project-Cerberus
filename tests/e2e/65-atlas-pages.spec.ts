import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { TagCardsView } from "../../src/shared/rules.ts";
import { atlasLine, elseList, json, openElse, openStory, stateNow, yourPage } from "./helpers.ts";

// The Atlas in three groups. Its front page names its pages once; inside one
// of them the list at the left is the Atlas's own, with the way back on top.
// What was about one character is on that character's page, and the
// addresses of the pages that went lead there. Tags, Maps, Random events and
// Homebrew are pages of their own.

const list = (page: Page) => page.locator(".frame-index");
const headed = (page: Page, name: string) => page.getByRole("heading", { name, level: 1 });

async function ids(request: APIRequestContext, worldId: string): Promise<{ sarah: number; sam: number }> {
  const world = await json<{ people: { id: number; name: string }[] }>(await request.get(`/api/worlds/${worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  return { sarah: id("Sarah"), sam: id("Sam Calloway") };
}

const jealous = { name: "Jealous", rank: "drive", must: "Ask who Sam was with.", cant: "Let it go.", endsWhen: "Sam tells her the truth.", changes: "", cause: "", target: "", how: "", strength: 2 };

test("inside a page of the Atlas the list is the Atlas's pages under their groups, with the way back on top", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await page.goto(`/#/world/${worldId}/atlas`);
  // On the front the list is short, and the page itself names every page once.
  await expect(list(page).getByRole("link")).toHaveText(["Stories", "Atlas", "Sibyl", "Back to the story", "Settings", "Guide", "Save a backup", "All worlds"]);
  await atlasLine(page, "Places").click();
  await expect(headed(page, "Places")).toBeVisible();
  await expect(list(page).locator(".frame-over")).toHaveText(["Characters and places", "What is happening", "Lore and rules"]);
  const words = (await list(page).getByRole("link").allTextContents()).map((w) => w.trim());
  expect(words[0]).toBe("Atlas");
  expect(words.slice(1, 6)).toEqual(["Characters", "Places", "Maps", "Relationships", "Tags"]);
  expect(words.at(-1)).toBe("Sibyl");
  expect(words).not.toContain("Stories");
  await expect(list(page).getByRole("link", { name: "Places", exact: true })).toHaveAttribute("aria-current", "page");
  // From one page to the next without going back, and back out by the word on top.
  await list(page).getByRole("link", { name: "Tags", exact: true }).click();
  await expect(headed(page, "Tags")).toBeVisible();
  await list(page).locator("a[data-way-back]").click();
  await expect(headed(page, "Atlas")).toBeVisible();
  await expect(list(page).getByRole("link", { name: "Stories", exact: true })).toBeVisible();
});

test("the pages that went lead to where what they held is now", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const { sam } = await ids(request, worldId);
  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/quests`, { data: { kind: "promise", text: "Sam promised Sarah he would be home for her birthday." } }));
  const at = `/#/world/${worldId}/story/${storyId}`;

  // Quests: the page of whoever is played, at its Quests tab.
  await page.goto(`${at}/quests`);
  await expect(page).toHaveURL(new RegExp(`/story/${storyId}/people/you/quests$`));
  await expect(yourPage(page).getByRole("heading", { name: "Sam Calloway" })).toBeVisible();
  await expect(yourPage(page).getByRole("tab", { name: "Quests" })).toHaveAttribute("aria-selected", "true");
  await expect(yourPage(page).getByText("Sam promised Sarah he would be home for her birthday.")).toBeVisible();

  // What you have heard: the same page, under Memory, with the fold open.
  await page.goto(`${at}/heard`);
  await expect(yourPage(page).getByRole("tab", { name: "Memory" })).toHaveAttribute("aria-selected", "true");
  await expect(yourPage(page).locator('[data-fold="told"]')).toHaveAttribute("open", "");
  await expect(yourPage(page).locator("[data-heard-mine]")).toBeVisible();

  // Inventory: the list of characters, each with an Inventory tab.
  await page.goto(`/#/world/${worldId}/things`);
  await expect(page).toHaveURL(new RegExp(`#/world/${worldId}/people$`));
  await expect(headed(page, "Characters")).toBeVisible();

  // Knives and chance: the chance cards, which say where the Knives are.
  await page.goto(`/#/world/${worldId}/material`);
  await expect(page).toHaveURL(new RegExp(`#/world/${worldId}/chance$`));
  await expect(headed(page, "Random events")).toBeVisible();
  await expect(page.locator('[data-material="cards"]')).toBeVisible();
  await expect(page.locator('[data-material="knives"]')).toHaveCount(0);
  await expect(page.getByText("under Secrets and Knives")).toBeVisible();

  // "you" with nobody named is the player of the story played last.
  await page.goto(`/#/world/${worldId}/people/you`);
  await expect(page.getByRole("dialog", { name: "Sam Calloway", exact: true })).toBeVisible();
  expect(sam).toBeGreaterThan(0);
});

test("in a story, Your character opens the page of whoever is played and says how many quests are open", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  await json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/quests`, { data: { kind: "debt", text: "Sam owes the garage for the van's new clutch." } }));
  await page.reload();
  await openElse(page, "Who is here");
  const word = elseList(page).getByRole("link", { name: /^Your character/ });
  await expect(word).toContainText("1 quest open");
  await openElse(page, "Quests");
  await expect(yourPage(page).getByRole("heading", { name: "Sam Calloway" })).toBeVisible();
  await expect(yourPage(page).getByText("Sam owes the garage for the van's new clutch.")).toBeVisible();
});

test("the Tags page changes what a tag does, takes a new one, and puts the starting set back", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  const { sarah } = await ids(request, worldId);
  await page.goto(`/#/world/${worldId}/tags`);
  await expect(headed(page, "Tags")).toBeVisible();
  const cards = page.locator("[data-tags-cards]");
  await expect(cards.locator('[data-tag-rank="body"] [data-tag-card]')).toHaveCount(2);
  await expect(page.locator("[data-tags-reset]")).toHaveCount(0);

  // Reword a starting tag: its name stays, its words change.
  await cards.getByRole("button", { name: "Change Hurt" }).click();
  const form = page.getByRole("dialog", { name: "Change Hurt" });
  await expect(form.getByLabel("Name")).toBeDisabled();
  await form.getByLabel("Must").fill("Favour the other side");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toHaveCount(0);
  await expect(cards.locator('[data-tag-card="Hurt"]')).toContainText("Must: Favour the other side.");

  // Write one of this world's own.
  await cards.getByRole("button", { name: "Write a tag" }).click();
  const fresh = page.getByRole("dialog", { name: "A new tag" });
  await fresh.getByLabel("Name").fill("Homesick");
  await fresh.getByLabel("Must").fill("Bring up home");
  await fresh.getByLabel("Ends when").fill("They go home");
  await fresh.getByRole("button", { name: "Save" }).click();
  await expect(cards.locator('[data-tag-rank="feeling"] [data-tag-card="Homesick"]')).toBeVisible();

  // Both are what is offered when a tag is given, on a character's own page.
  await page.goto(`/#/world/${worldId}/people/${sarah}/tags`);
  const person = page.getByRole("dialog", { name: "Sarah", exact: true });
  await person.getByRole("button", { name: "Give Sarah a tag" }).click();
  const give = page.getByRole("dialog", { name: "Give Sarah a tag" });
  await expect(give.locator('[data-told="Homesick"]')).toContainText("Must: Bring up home.");
  await expect(give.locator('[data-told="Hurt"]')).toContainText("Must: Favour the other side.");
  await give.locator('[data-told="Homesick"] input').check();
  await give.getByRole("button", { name: "Give it" }).click();
  await expect(give).toHaveCount(0);

  // Who has one now, on the Tags page, with a way to their page.
  await page.goto(`/#/world/${worldId}/tags`);
  await expect(page.locator('[data-tags-holder="Sarah"]')).toContainText("Homesick");

  // Take one off the list, then put the starting set back: it asks first.
  await cards.getByRole("button", { name: "Change Smitten" }).click();
  await page.getByRole("dialog", { name: "Change Smitten" }).getByRole("button", { name: "Take it off the list" }).click();
  await page.getByRole("button", { name: "Yes, take it away" }).click();
  await expect(cards.locator('[data-tag-card="Smitten"]')).toHaveCount(0);
  await page.locator("[data-tags-reset]").click();
  await page.getByRole("button", { name: "Yes, put it back" }).click();
  await expect(cards.locator('[data-tag-card="Smitten"]')).toBeVisible();
  await expect(cards.locator('[data-tag-card="Homesick"]')).toHaveCount(0);
  await expect(cards.locator('[data-tag-card="Hurt"]')).toContainText("Must: Work around the injury.");
  expect((await json<TagCardsView>(await request.get(`/api/worlds/${worldId}/tags`))).changed).toBe(false);
  // Sarah keeps the tag she was given, with the words it was given with.
  await expect(page.locator('[data-tags-holder="Sarah"]')).toContainText("Homesick");
});

test("the Tags page neither shows nor counts a tag that was sealed when it was given", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const { sarah, sam } = await ids(request, worldId);
  const give = async (who: number, seen: string, name: string, rank: string): Promise<void> => {
    await json(await request.post(`/api/worlds/${worldId}/people/${who}/conditions`, { data: { ...jealous, name, rank, seen, storyId } }));
  };
  await give(sarah, "sealed", "Vengeful", "drive");
  await page.goto(`/#/world/${worldId}/tags`);
  await expect(page.locator("[data-tags-now]")).toContainText("Nobody has a tag right now.");
  await expect(page.locator("[data-tags-holder]")).toHaveCount(0);
  // An open one on someone else shows; the sealed one still does not.
  // Sam is played: only a tag of the body can be given to him.
  await give(sam, "open", "Hurt", "body");
  await page.reload();
  await expect(page.locator("[data-tags-holder]")).toHaveCount(1);
  await expect(page.locator('[data-tags-holder="Sam Calloway"]')).toContainText("Hurt");
  await expect(page.locator("[data-tags-now]")).not.toContainText("Sarah");
  await expect(page.locator("[data-tags-now]")).not.toContainText("Vengeful");
});

test("Maps is a page of its own, and Homebrew is in the Atlas only in a world played by the rule book", async ({ page, request }) => {
  const { worldId } = await openStory(page, request);
  await page.goto(`/#/world/${worldId}/atlas`);
  await expect(atlasLine(page, "Maps")).toBeVisible();
  await expect(atlasLine(page, "Homebrew")).toHaveCount(0);
  await atlasLine(page, "Maps").click();
  await expect(headed(page, "Maps")).toBeVisible();
  await expect(page.locator("[data-own-grounds]")).toBeVisible();
  await expect(page.locator("[data-maps-idle]")).toBeVisible();

  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await page.goto(`/#/world/${worldId}/atlas`);
  // The page was not told that the rules changed behind it: read afresh, as it is when Settings is left.
  await page.reload();
  await atlasLine(page, "Homebrew").click();
  await expect(headed(page, "Homebrew")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`#/world/${worldId}/rulebook$`));
  // The maps are no longer at its foot, and it says where they are.
  await expect(page.locator("[data-own-grounds]")).toHaveCount(0);
  await page.getByRole("link", { name: "Maps", exact: true }).last().click();
  await expect(page.locator("[data-own-grounds]")).toBeVisible();
  await expect(page.locator("[data-maps-idle]")).toHaveCount(0);
});

test("Schedules has who would be where right now on top, and At this hour leads there", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const app = await stateNow(request, worldId);
  expect(app.days).toBe(false);
  await json(await request.put("/api/days", { data: { on: true }, headers: { "x-cerberus-world": worldId } }));
  await page.goto(`/#/world/${worldId}/story/${storyId}/hour`);
  await expect(page).toHaveURL(new RegExp(`/story/${storyId}/days$`));
  await expect(headed(page, "Schedules")).toBeVisible();
  const hour = page.locator('[data-page="hour"]');
  await expect(hour.getByRole("heading", { name: "At this hour", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Everyone's schedule", level: 2 })).toBeVisible();
  await expect(page.locator("[data-days-page]")).toBeVisible();
  // From the world itself it speaks of the story played last, and says which.
  await page.goto(`/#/world/${worldId}/days`);
  await expect(page.locator('[data-page="hour"]')).toContainText("the story played last");
});

test("Memory is headed Memory and can show the notes about no one", async ({ page, request }) => {
  const { worldId, storyId } = await openStory(page, request);
  const { sam } = await ids(request, worldId);
  const note = async (text: string, about: string[]): Promise<void> => {
    await json(await request.post(`/api/worlds/${worldId}/memory`, { data: { text, about, knowerIds: [sam], since: "", storyId } }));
  };
  await note("The river froze over in the hard winter.", []);
  await note("Sarah works nights at the hospital twice a week.", ["Sarah"]);
  await page.goto(`/#/world/${worldId}/memory`);
  await expect(headed(page, "Memory")).toBeVisible();
  await page.getByLabel("About whom").selectOption({ label: "About no one: the world" });
  await expect(page.getByText("The river froze over in the hard winter.")).toBeVisible();
  await expect(page.getByText("Sarah works nights at the hospital twice a week.")).toHaveCount(0);
});
