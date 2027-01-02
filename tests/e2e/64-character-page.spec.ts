import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { MemoryView } from "../../src/shared/types.ts";
import { json, openPerson, openStory, told } from "./helpers.ts";

// A character's page has two rows of tabs. "Who they are" is what you write
// about them. "In the story" is what the story has made of them: their tags,
// what they have, what is owed, what is remembered. Each tab of the story is
// the same list its own page holds, with only this character's part of it.

const PHONE = { width: 390, height: 844 };

/** Sarah with something on every tab of the story: a tag, two things, three notes, a Knife, a promise. */
async function filled(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number; sarah: number; sam: number }> {
  const { worldId, storyId } = await openStory(page, request);
  const world = await json<{ people: { id: number; name: string }[] }>(await request.get(`/api/worlds/${worldId}`));
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const sarah = id("Sarah");
  const sam = id("Sam Calloway");
  const post = async (path: string, data: unknown): Promise<void> => {
    await json(await request.post(`/api/worlds/${worldId}${path}`, { data, headers: { "x-cerberus-world": worldId } }));
  };
  await post(`/people/${sarah}/conditions`, { name: "Jealous", rank: "feeling", must: "Ask who Sam was with.", cant: "Let it go.", endsWhen: "Sam tells her the truth.", changes: "", cause: "A text she saw", target: "Sam Calloway", how: "", strength: 2, seen: "shown", storyId });
  await post("/web/links", { type: "HOLDS", kind: "wears", from: sarah, toName: "a silver ring" });
  await post("/web/links", { type: "HOLDS", kind: "carries", from: sarah, toName: "a ring of house keys" });
  await post("/web/links", { type: "HOLDS", kind: "owns", from: sam, toName: "a dented van" });
  await post("/memory", { text: "Sarah works nights at the hospital twice a week.", about: ["Sarah"], knowerIds: [sam], since: "", storyId });
  await post("/memory", { text: "Sarah says she was at her sister's on Friday.", about: ["Sarah"], knowerIds: [sam], since: "", storyId, saidById: sarah });
  await post("/memory", { text: "Sam keeps his van keys on the hook by the door.", about: ["Sam Calloway"], knowerIds: [sam, sarah], since: "", storyId });
  await post("/knives", { personId: sarah, text: "She owes her brother money she cannot pay back." });
  await post(`/stories/${storyId}/quests`, { kind: "promise", text: "Sam promised Sarah he would be home for her birthday." });
  await post(`/stories/${storyId}/quests`, { kind: "debt", text: "Sam owes the garage for the van's new clutch." });
  return { worldId, storyId, sarah, sam };
}

const count = (person: ReturnType<Page["getByRole"]>, tab: string) => person.locator(`[data-count="${tab}"]`);

test("a character's page has two rows of tabs, and the tabs of the story say how much they hold", async ({ page, request }) => {
  const { worldId, sarah } = await filled(page, request);
  const person = await openPerson(page, worldId, "Sarah");
  await expect(person.locator('[data-row="Who they are"] [role="tab"]')).toHaveText(["Identity", "Appearance", "Dialogue", "Description", "Voice", "Secrets and Knives"]);
  await expect(person.locator('[data-row="In the story"] .tab-word')).toHaveText(["Tags", "Inventory", "Quests", "Relationships", "Memory"]);
  await expect(person.getByRole("tablist", { name: "Who they are" })).toBeVisible();
  await expect(person.getByRole("tablist", { name: "In the story" })).toBeVisible();

  const memory = await json<MemoryView>(await request.get(`/api/worlds/${worldId}/memory`));
  const about = memory.facts.filter((f) => !f.removed && !f.ended && f.aboutIds.includes(sarah)).length;
  expect(about).toBeGreaterThanOrEqual(3);
  await expect(count(person, "tags")).toHaveText("1");
  await expect(count(person, "inventory")).toHaveText("2");
  await expect(count(person, "quests")).toHaveText("1");
  await expect(count(person, "memory")).toHaveText(String(about));

  // The arrow keys go from one row into the other.
  await person.getByRole("tab", { name: "Secrets and Knives" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(person.getByRole("tab", { name: "Tags" })).toBeFocused();
  await expect(person.getByRole("tab", { name: "Tags" })).toHaveAttribute("aria-selected", "true");
  await expect(person.locator("[data-tags-of]")).toBeVisible();
});

test("Tags shows what they are under and gives another, and a sealed tag is neither shown nor counted", async ({ page, request }) => {
  const { worldId, storyId, sarah } = await filled(page, request);
  await json(
    await request.post(`/api/worlds/${worldId}/people/${sarah}/conditions`, {
      data: { name: "Vengeful", rank: "drive", must: "Work against them.", cant: "Forgive.", endsWhen: "It is settled.", changes: "", cause: "", target: "ZEBRA-FINCH the canary", how: "", strength: 2, seen: "sealed", storyId },
    }),
  );
  const person = await openPerson(page, worldId, "Sarah", "Tags");
  const tags = person.locator("[data-tags-of]");
  await expect(tags.locator(".condition:not(.condition-add)")).toHaveText(["Jealous"]);
  await expect(count(person, "tags")).toHaveText("1");
  await expect(person).not.toContainText("Vengeful");
  await expect(page.locator("body")).not.toContainText("ZEBRA-FINCH");

  await tags.getByRole("button", { name: "Give Sarah a tag" }).click();
  const dialog = page.getByRole("dialog", { name: "Give Sarah a tag" });
  await told(dialog, "Tag", "Frightened").check();
  await dialog.getByLabel("About whom or what").fill("the dark on the stairs");
  await dialog.getByRole("button", { name: "Give it" }).click();
  await expect(dialog).toBeHidden();
  await expect(tags.locator(".condition:not(.condition-add)")).toHaveText(["Jealous", "Frightened"]);
  await expect(count(person, "tags")).toHaveText("2");

  // Nothing was typed into the fields that Save keeps, so closing asks nothing.
  await person.getByRole("button", { name: "Close" }).first().click();
  await expect(person).toBeHidden();
});

test("Inventory is what they wear, carry and own, and a thing is given there", async ({ page, request }) => {
  const { worldId } = await filled(page, request);
  const person = await openPerson(page, worldId, "Sarah", "Inventory");
  const things = person.locator("[data-things-of]");
  await expect(things.locator('[data-held="Wearing"]')).toContainText("silver ring");
  await expect(things.locator('[data-held="Carrying"]')).toContainText("ring of house keys");
  // What somebody else has is not here.
  await expect(things).not.toContainText("dented van");

  await things.getByLabel("How they have it").selectOption("owns");
  await things.getByLabel("What it is").fill("a blue hatchback");
  await things.getByRole("button", { name: "Add it" }).click();
  await expect(things.locator('[data-held="Owns"]')).toContainText("blue hatchback");
  await expect(count(person, "inventory")).toHaveText("3");
});

test("Quests names what is between you and them, and the character you play has them all", async ({ page, request }) => {
  const { worldId } = await filled(page, request);
  const sarah = await openPerson(page, worldId, "Sarah", "Quests");
  await expect(sarah.locator("[data-quests-of]")).toContainText("home for her birthday");
  await expect(sarah.locator("[data-quests-of]")).not.toContainText("new clutch");
  await sarah.getByRole("button", { name: "Close" }).first().click();

  const sam = await openPerson(page, worldId, "Sam Calloway", "Quests");
  await expect(sam.locator("[data-quests-of]")).toContainText("home for her birthday");
  await expect(sam.locator("[data-quests-of]")).toContainText("new clutch");
  await expect(count(sam, "quests")).toHaveText("2");
});

test("Memory is every note about them, with what they told you and what they know folded at its foot", async ({ page, request }) => {
  const { worldId } = await filled(page, request);
  const person = await openPerson(page, worldId, "Sarah", "Memory");
  const about = person.locator('[data-memory-of="about:Sarah"]');
  await expect(about).toContainText("works nights at the hospital");
  await expect(about).not.toContainText("van keys on the hook");

  const told = person.locator('[data-fold="told"]');
  const knows = person.locator('[data-fold="knows"]');
  await expect(told).not.toHaveAttribute("open", "");
  await expect(knows).not.toHaveAttribute("open", "");
  await told.locator("summary").click();
  await expect(told.locator("[data-heard-of]")).toContainText("at her sister's on Friday");
  await knows.locator("summary").click();
  await expect(knows.locator('[data-memory-of="knows:Sarah"]')).toContainText("van keys on the hook");

  // A note added here is about them from the start.
  await about.getByRole("button", { name: "Add a note" }).click();
  const form = page.getByRole("dialog", { name: /note/i }).last();
  await expect(form.getByLabel("Who or what it is about")).toHaveValue("Sarah");
});

test("Knives sit beside their secrets, and one is added from their page", async ({ page, request }) => {
  const { worldId } = await filled(page, request);
  const person = await openPerson(page, worldId, "Sarah", "Secrets");
  const knives = person.locator("[data-knives-of]");
  await expect(knives).toContainText("owes her brother money");
  await expect(person.getByText("What they hide")).toBeVisible();
  await knives.getByRole("button", { name: "Add a Knife" }).click();
  const form = page.getByRole("dialog").last();
  await form.getByRole("textbox").first().fill("She lied on her nursing application.");
  await form.getByRole("button", { name: /^(Save|Add)/ }).click();
  await expect(knives).toContainText("lied on her nursing application");
});

test("an address opens a character at one tab, over the story it was opened from, and Back closes the page", async ({ page, request }) => {
  const { worldId, storyId, sarah } = await filled(page, request);
  await page.goto(`/#/world/${worldId}/story/${storyId}/people/${sarah}/inventory`);
  const person = page.getByRole("dialog", { name: "Sarah", exact: true });
  await expect(person.getByRole("tab", { name: "Inventory" })).toHaveAttribute("aria-selected", "true");
  await expect(person.locator("[data-things-of]")).toBeVisible();
  await page.waitForTimeout(150);
  await page.goBack();
  await expect(person).toBeHidden();
  await expect(page.locator("[data-person-row]").first()).toBeVisible();

  // "told" opens Memory with what they told you unfolded.
  await page.goto(`/#/world/${worldId}/story/${storyId}/people/${sarah}/told`);
  await expect(person.locator('[data-fold="told"] [data-heard-of]')).toContainText("at her sister's on Friday");
});

test("a name in Who is here leads to that character's page", async ({ page, request }) => {
  const { worldId, storyId, sarah } = await filled(page, request);
  await page.goto(`/#/world/${worldId}/story/${storyId}/who`);
  await page.locator('[data-their-page="Sarah"]').click();
  await expect(page).toHaveURL(new RegExp(`/story/${storyId}/people/${sarah}$`));
  await expect(page.getByRole("dialog", { name: "Sarah", exact: true })).toBeVisible();
});

test("on a phone the tabs are a list of parts, a part opens in its place, and Back leads to the list", async ({ page, request }) => {
  await page.setViewportSize(PHONE);
  const { worldId } = await filled(page, request);
  await page.goto(`/#/world/${worldId}/people`);
  await page.locator('[data-person-row="Sarah"] .person-open').click();
  const person = page.getByRole("dialog", { name: "Sarah", exact: true });
  const editor = person.locator(".workshop-editor");
  await expect(editor).toHaveAttribute("data-at", "list");
  await expect(person.getByRole("tabpanel")).toHaveCount(0);
  const inventory = person.getByRole("tab", { name: "Inventory" });
  await expect(inventory).toContainText("What they wear, carry and own.");
  await expect(inventory.locator("[data-count]")).toHaveText("2");
  expect(await person.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

  await inventory.click();
  await expect(editor).toHaveAttribute("data-at", "part");
  await expect(person.locator("[data-things-of]")).toBeVisible();
  await expect(person.getByRole("tab")).toHaveCount(0);
  // A part of the story has the screen to itself.
  await expect(person.locator("[data-stage]")).toBeHidden();
  await expect(person.getByRole("button", { name: "Save", exact: true })).toBeHidden();

  await page.waitForTimeout(150);
  await page.goBack();
  await expect(editor).toHaveAttribute("data-at", "list");
  await expect(person).toBeVisible();

  await person.getByRole("tab", { name: "Identity" }).click();
  await expect(person.getByLabel("Name", { exact: true })).toBeVisible();
  await expect(person.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await person.locator("[data-all-parts]").click();
  await expect(editor).toHaveAttribute("data-at", "list");
  await page.waitForTimeout(150);
  await page.goBack();
  await expect(person).toBeHidden();
});

test("opened from the world, the tabs speak of every story, each under its story's name", async ({ page, request }) => {
  const { worldId } = await filled(page, request);
  await page.goto(`/#/world/${worldId}`);
  const sam = await openPerson(page, worldId, "Sam Calloway", "Quests");
  const quests = sam.locator("[data-quests-of]");
  await expect(quests).toHaveCount(1);
  await expect(quests.getByRole("heading", { name: "In “A quiet night”" })).toBeVisible();
  await expect(quests).toContainText("new clutch");
  // Over the world there is no scene, so the scene tracker has no line about them.
  await expect(sam.locator("[data-person-now]")).toHaveCount(0);
});

test.describe("Reputation", () => {
  test.afterEach(async ({ request }) => {
    // Off again, so no other test meets it.
    await request.put("/api/word", { data: { on: false } });
  });

  test("is a tab of the character you play, once it is switched on, and of nobody else", async ({ page, request }) => {
    const { worldId } = await filled(page, request);
    const off = await openPerson(page, worldId, "Sam Calloway");
    await expect(off.getByRole("tab", { name: "Reputation" })).toHaveCount(0);
    await off.getByRole("button", { name: "Close" }).first().click();

    await json(await request.put("/api/word", { data: { on: true }, headers: { "x-cerberus-world": worldId } }));
    await page.reload();
    const sam = await openPerson(page, worldId, "Sam Calloway", "Reputation");
    await expect(sam.locator('[data-pane="word"] [data-page="word"]')).toBeVisible();
    await sam.getByRole("button", { name: "Close" }).first().click();
    const sarah = await openPerson(page, worldId, "Sarah");
    await expect(sarah.getByRole("tab", { name: "Reputation" })).toHaveCount(0);
  });
});
