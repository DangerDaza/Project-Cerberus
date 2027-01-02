// What the browser tests share: making a story without the screen, and the
// handful of things every test looks for.

import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { AppState, WorldDetail } from "../../src/shared/types.ts";
import { STREET } from "../helpers/street.ts";

export async function json<T>(res: { ok(): boolean; status(): number; json(): Promise<unknown> }): Promise<T> {
  expect(res.ok(), `request failed with ${res.status()}`).toBe(true);
  return (await res.json()) as T;
}

/** A fresh copy of the tests' own street, made without the screen. */
export async function newStreet(request: APIRequestContext): Promise<WorldDetail> {
  const { id } = await json<WorldDetail>(await request.post("/api/worlds", { data: STREET.world }));
  for (const person of STREET.people) await json(await request.post(`/api/worlds/${id}/people`, { data: person }));
  for (const place of STREET.places) await json(await request.post(`/api/worlds/${id}/places`, { data: place }));
  return json<WorldDetail>(await request.get(`/api/worlds/${id}`));
}

/** A fresh copy of that street with its first story begun, made without the screen. */
export async function newStory(request: APIRequestContext): Promise<{ worldId: string; storyId: number; url: string }> {
  const world = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "A quiet night",
        playerId: id("Sam Calloway"),
        scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Sarah")],
        opening: "Sam gets home from a late shift.",
      },
    }),
  );
  return { worldId: world.id, storyId, url: `/#/world/${world.id}/story/${storyId}` };
}

export async function setNarratorModel(request: APIRequestContext, model: string): Promise<void> {
  const app = await json<AppState>(await request.get("/api/state"));
  await json(await request.put("/api/narrator", { data: { ...app.narrator, model } }));
}

/** One option of a choice that has what each does written beside it. */
export const told = (scope: Page | Locator, label: string, option: string) => scope.getByRole("radiogroup", { name: label }).locator(`[data-told="${option}"] input`);

/** A world's Rules in Settings, reached the way a player does: by the link on the world's Homebrew page. */
export async function worldRules(page: Page, worldId: string): Promise<void> {
  await page.goto(`/#/world/${worldId}/rulebook`);
  await page.locator("[data-rules-moved]").getByRole("link", { name: "Settings, under Rules" }).click();
  await expect(page.locator("#settings-rules[data-rules]")).toBeVisible();
}

export const composer = (page: Page) => page.getByRole("textbox", { name: /does or says/ });
export const replies = (page: Page) => page.locator('article[aria-label="Narrator"]');
/** The buttons under the story only appear once the narrator has finished. */
export const finished = (page: Page) => expect(page.getByRole("button", { name: "Another version" })).toBeVisible();

/**
 * One of the words for what can be done next. On a phone most of them are on the sheet that More opens,
 * so there it is opened first; on a PC, and for the three that stay, it is the word in the row.
 */
export async function storyWord(page: Page, name: string): Promise<Locator> {
  const row = page.getByRole("group", { name: "What to do next" });
  const inRow = row.getByRole("button", { name, exact: true });
  const more = row.getByRole("button", { name: "More", exact: true });
  await expect(inRow.or(more).first()).toBeVisible();
  if ((await inRow.count()) > 0) return inRow;
  await more.click();
  return page.getByRole("dialog", { name: "More" }).getByRole("button", { name, exact: true });
}

/** Opens the newest reply to be changed by hand: Edit is behind the three dots under it. */
export async function editLast(page: Page): Promise<void> {
  const reply = replies(page).last();
  await reply.getByRole("button", { name: "More for this line" }).click();
  await reply.getByRole("button", { name: "Edit this reply" }).click();
}

/** Has stories drawn as the Doom Scroll (rows, cards) or as only the words. Put it back to rows after. */
export async function drawnAs(request: APIRequestContext, chat: "rows" | "cards" | "words"): Promise<void> {
  await json(await request.put("/api/storylook", { data: { chat } }));
}

/** Every test but the first-start one needs an AI connected; the stand-in will do. */
export async function ensureConnected(request: APIRequestContext): Promise<void> {
  const app = await json<AppState>(await request.get("/api/state"));
  if (app.connections.length > 0) return;
  await json(await request.post("/api/connections", { data: { name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "" } }));
}

export async function openStory(page: Page, request: APIRequestContext): Promise<{ worldId: string; storyId: number }> {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.goto(story.url);
  await finished(page);
  return story;
}

// ---- a story's other pages ------------------------------------------------------------
// The story's screen holds its words and nothing else. The scene and who is in it, the
// facts about a reply, memory, quests, the heads and the rest are pages of their own,
// one key away, listed under "Everything else".

/** The words that name a story's other pages, as the list of everything else reads. */
export type ElseWord = "Sibyl" | "Who is here" | "Scene tracker" | "Schedules" | "At this hour" | "The last reply" | "Memory" | "Quests" | "What you have heard" | "The two heads" | "Big changes" | "Reputation" | "Mystery" | "Time and cost" | "Extensions" | "Settings";

/** The list of everything a story has besides its words. */
export const elseList = (page: Page) => page.getByRole("navigation", { name: "Everything else" });

/** The leaves of the prompt inspector, by the word that leads to each. */
const LEAVES: readonly ElseWord[] = ["The last reply", "Time and cost"];
/** What is a page of the Atlas, and so a word of the list only while one of the Atlas's pages is open. */
const CHAPTERS: readonly ElseWord[] = ["Scene tracker", "Schedules", "Memory", "Big changes", "Mystery"];
/** What was a page of the Atlas and is now on the page of whoever is played: the tab it is under. */
const ON_YOUR_PAGE: Partial<Record<ElseWord, string>> = { Quests: "Quests", "What you have heard": "Memory", Reputation: "Reputation" };

/** One of the Atlas's pages, on the Atlas's own front page: the line that leads to it. */
export const atlasLine = (page: Page, word: string): Locator =>
  page.locator(".atlas-chapters a", { has: page.locator(".atlas-word", { hasText: new RegExp(`^${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( \\d+)?$`) }) });

/** The page of whoever is played, while it is open over the story. */
export const yourPage = (page: Page): Locator => page.locator("dialog[open]:has(.workshop)");

/** One word of that list, or of the prompt inspector's leaves. Its name can end in a note, such as "Quests 2 open". */
export const elseWord = (page: Page, word: ElseWord) =>
  word === "The two heads"
    ? // Evil and Chaos: a section of Settings.
      page.getByRole("navigation", { name: "Sections of Settings" }).getByRole("link", { name: "Evil and Chaos", exact: true })
    : (LEAVES.includes(word) ? page.getByRole("navigation", { name: "Prompt inspector" }) : elseList(page)).getByRole("link", { name: new RegExp(`^${word}`) });

/**
 * Leaves the story's words for one of its other pages, the way a player does: Tab from the
 * line they write on, then the word. From another of those pages, the word alone.
 */
export async function openElse(page: Page, word: ElseWord): Promise<void> {
  // Settings is no page of the story, so the way from there is through the story.
  if (word !== "The two heads" && word !== "Settings" && (await page.locator(".settings-page").isVisible())) await backToStory(page);
  if (word === "The two heads" && (await elseWord(page, word).isVisible())) return elseWord(page, word).click();
  // A character's page that is still open is in the way of the list.
  if (await yourPage(page).isVisible()) {
    await yourPage(page).getByRole("button", { name: "Close" }).first().click();
    await expect(yourPage(page)).toHaveCount(0);
  }
  if (!(await elseList(page).isVisible())) {
    await composer(page).focus();
    await page.keyboard.press("Tab");
    await expect(elseList(page)).toBeVisible();
  }
  // Inside one of the Atlas's pages the list is the Atlas's own, with the way back out of it on top.
  const out = elseList(page).locator("a[data-way-back]");
  const mine = ON_YOUR_PAGE[word];
  if (mine) {
    if (await out.isVisible()) await out.click();
    await elseList(page).getByRole("link", { name: /^Your character/ }).click();
    await yourPage(page).getByRole("tab", { name: mine }).click();
    if (word === "What you have heard") {
      const fold = yourPage(page).locator('[data-fold="told"]');
      if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await fold.locator(":scope > summary").click();
    }
    return;
  }
  // Who would be where right now is the top of the Schedules page.
  const name: ElseWord = word === "At this hour" ? "Schedules" : word;
  if (name === "Settings" || name === "The two heads") {
    if (await out.isVisible()) await out.click();
    await elseList(page).getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page.locator(".settings-page")).toBeVisible();
    if (name === "Settings") return;
  } else if (LEAVES.includes(name)) {
    if (await out.isVisible()) await out.click();
    await elseList(page).getByRole("link", { name: "Prompt inspector" }).click();
  } else if (CHAPTERS.includes(name)) {
    if (!(await elseWord(page, name).isVisible())) {
      // From the Atlas's front page, where each of its pages has a line.
      await elseList(page).getByRole("link", { name: /^Atlas/ }).click();
      await atlasLine(page, name).click();
    }
  } else if (!(await elseWord(page, name).isVisible()) && (await out.isVisible())) {
    await out.click();
  }
  await elseWord(page, name).click();
  await expect(elseWord(page, name)).toHaveAttribute("aria-current", "page");
  if (word === "At this hour") await expect(page.locator('[data-page="hour"]')).toBeVisible();
}

/** Opens one page of a world's Atlas, from any page of the world that has its list beside it. */
export async function chapter(page: Page, word: string): Promise<void> {
  const link = page.locator(".frame-index").getByRole("link", { name: word, exact: true });
  if (!(await link.isVisible())) {
    // From the Atlas's front page, where each of its pages has a line.
    await page.locator(".frame-index").getByRole("link", { name: /^Atlas/ }).click();
    await atlasLine(page, word).click();
    return;
  }
  await link.click();
}

/** A word of a world's own list (Stories, Settings, Guide), from any of its pages: from inside the Atlas, by the way back out of it. */
export async function worldWord(page: Page, word: string): Promise<void> {
  const out = page.locator(".frame-index a[data-way-back]");
  if (await out.isVisible()) await out.click();
  await page.locator(".frame-index").getByRole("link", { name: word, exact: true }).click();
}

/** What is set now in a world, or in the one Settings opens on: the one played last. */
export async function stateNow(request: APIRequestContext, worldId?: string): Promise<AppState> {
  const all = await json<AppState>(await request.get("/api/state"));
  const of = worldId ?? all.settingsFirst;
  return of ? json<AppState>(await request.get(`/api/state?of=${of}`)) : all;
}

/** A section of Settings by its name in the list at the left: "Memory", "Voice". */
export async function part(page: Page, word: string): Promise<Locator> {
  return page.getByRole("navigation", { name: "Sections of Settings" }).getByRole("link", { name: word, exact: true });
}

/** A row of a page of Settings, by its name: the name, its one line, and what is set at its right. */
export const settingRow = (page: Page, name: string | RegExp): Locator => page.locator(".set-row", { has: page.locator(".set-name", { hasText: typeof name === "string" ? new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(Every world)?$`) : name }) });

/** The switch of a row of Settings, by the row's name. */
export const settingSwitch = (page: Page, name: string): Locator => page.getByRole("checkbox", { name, exact: true });

/** One job's line in the table of who does what, under AI: "Narrator", "Memory", "Scene tracker", "Evil", "Chaos", "Suggestions", "Sibyl the helper". */
export const job = (page: Page, name: string) => ({
  ai: page.getByLabel(`${name}: AI`, { exact: true }),
  model: page.getByLabel(`${name}: model`, { exact: true }),
  effort: page.getByLabel(`${name}: effort`, { exact: true }),
});

/** Back to the story's words, by the hint that says Esc does it (on a narrow screen, by the words "The story"). */
export async function backToStory(page: Page): Promise<void> {
  // A character's page that is open over the list is in the way of the word that leads back.
  const person = page.locator("dialog[open]:has(.workshop)");
  if (await person.isVisible()) {
    await person.getByRole("button", { name: "Close" }).first().click();
    await expect(person).toHaveCount(0);
  }
  // In Settings the list at the left has the way back too: the first of the two is as good as the other.
  await page.getByRole("link", { name: /back to the story$|^The story$/i }).first().click();
  await expect(composer(page)).toBeVisible();
}

/** The page with the scene and who is in it. */
export const who = (page: Page) => page.getByRole("main", { name: "Who is here" });

/** On the story's Memory page: what was written down from the last reply. */
export const lastNotes = (page: Page) => page.getByRole("region", { name: "Remembered from the last reply" });

export async function say(page: Page, text: string): Promise<void> {
  await composer(page).fill(text);
  await composer(page).press("Enter");
  await expect(page.locator(".msg-player-text").last()).toHaveText(text);
  await finished(page);
}

/** From one of the story's other pages: back to the story, say something, and return to that page once the reply is in. */
export async function sayFrom(page: Page, word: ElseWord, text: string): Promise<void> {
  await backToStory(page);
  await say(page, text);
  await openElse(page, word);
}

/** From one of the story's other pages: back to the story, Undo once, and return to that page. */
export async function undoFrom(page: Page, word: ElseWord): Promise<void> {
  await backToStory(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await openElse(page, word);
}

// ---- a person's sheet ---------------------------------------------------------------------
// In a world played by the rule book, a person's class, level and sheet are on the People
// page: a button beside each person. The sheet opens on class and level; its loose numbers
// are behind a fold.

/** The fold of a sheet that holds its loose numbers, opened if it is shut. */
export async function byHand(sheet: Locator): Promise<void> {
  const fold = sheet.locator("[data-sheet-by-hand]");
  if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await fold.locator(":scope > summary").click();
}

/** Someone's own page, opened from their portrait on the People page unless it is up already. */
export async function openPerson(page: Page, worldId: string, name: string, tab?: string): Promise<Locator> {
  // From a story the page lies over it, at the story's own address.
  if (!new RegExp(`#/world/${worldId}(/story/\\d+)?/people$`).test(page.url())) await page.goto(`/#/world/${worldId}/people`);
  const person = page.getByRole("dialog", { name, exact: true });
  if (!(await person.isVisible())) {
    // Somebody else's page is in the way.
    const other = page.locator("dialog[open]:has(#person-form)");
    if (await other.isVisible()) {
      await other.getByRole("button", { name: "Close" }).first().click();
      await expect(other).toHaveCount(0);
    }
    const tile = personRow(page, name);
    await expect(tile).toHaveCount(1);
    // An enemy out of a fight is under a fold of their own.
    if (!(await tile.isVisible())) await page.locator("[data-enemies] > summary").click();
    await tile.locator(".person-open").click();
    await expect(person).toBeVisible();
  }
  // On a narrow screen the tabs are a list of their own and a part opens in its place: the way to another part is back through the list.
  const all = person.locator("[data-all-parts]");
  if (tab && (await all.isVisible())) await all.click();
  // Without a tab asked for, they are opened on Identity there too, as on a wide screen.
  const want = tab ?? ((await person.locator('.workshop-editor[data-at="list"]').count()) > 0 ? "Identity" : undefined);
  if (want) await person.getByRole("tab", { name: want }).click();
  return person;
}

/** Opens someone's sheet from their own page, with its loose numbers showing. Saving or closing it leads back to that page. */
export async function openSheet(page: Page, worldId: string, name: string, opts: { folded?: boolean } = {}): Promise<Locator> {
  await openPerson(page, worldId, name, "Attributes");
  await page.locator(`[data-sheet-of="${name}"]`).click();
  const sheet = page.getByRole("dialog", { name: `${name}'s sheet` });
  await expect(sheet).toBeVisible();
  if (!opts.folded) await byHand(sheet);
  return sheet;
}

/** Someone's portrait on the People page. What their sheet says is on their own page (`openPerson`). */
export const personRow = (page: Page, name: string): Locator => page.locator(`[data-person-row="${name}"]`);


/** Chooses weapons on the list of masteries, from wherever its question is asked, and closes the list. */
export async function chooseMasteries(scope: Locator, weapons: readonly string[]): Promise<void> {
  await scope.locator("[data-weapon-choose]").click();
  const chooser = scope.page().getByRole("dialog", { name: "Choose weapon masteries" });
  for (const weapon of weapons) await chooser.locator(`[data-weapon-add="${weapon}"]`).click();
  await chooser.getByRole("button", { name: "Done" }).click();
  await expect(chooser).toHaveCount(0);
}

/** Opens the screen a roll is made on, in a world played by the rule book, with every box that is folded away in sight. */
export async function openRoll(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  await page.locator("[data-roll-hand] > summary").click();
}

export async function closeRoll(page: Page): Promise<void> {
  await page.getByRole("dialog", { name: "Roll" }).getByRole("button", { name: "Close" }).click();
}

/** Nothing of the rule book is on the screen a roll is made on: only a die. */
export async function expectOnlyDice(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(page.getByRole("form", { name: "Roll dice" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Roll a check" })).toHaveCount(0);
  await closeRoll(page);
}

const choices = (form: Locator, group: string): Locator => form.getByRole("group", { name: group, exact: true });

/** Presses one of the buttons a choice is made with on the Attack and Cast screens. What stands beside its name is no part of it. */
export async function choose(form: Locator, group: string, name: string): Promise<void> {
  const one = choices(form, group).locator("button[aria-pressed]").filter({ hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z ])`) });
  await one.first().click();
  await expect(one.first()).toHaveAttribute("aria-pressed", "true");
}

export const chosen = (form: Locator, group: string): Locator => choices(form, group).locator('button[aria-pressed="true"]');

/** Shuts whichever screen lies over the story. */
export async function closeOver(page: Page): Promise<void> {
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await atRest(page);
}

/** Once the last dialog is gone and its entry in the browser's history is too. A page loaded again before that stops half-way. */
export async function atRest(page: Page): Promise<void> {
  // A sheet that closes leads back to the page of whoever it is about.
  const person = page.locator("dialog[open]:has(#person-form)");
  if ((await person.count()) > 0 && (await page.locator("dialog[open]").count()) === 1) await person.getByRole("button", { name: "Close" }).first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForFunction(() => !(history.state as { layer?: number } | null)?.layer);
}

/** Says yes to leaving a form with words in it that were not saved. */
export async function throwAway(page: Page): Promise<void> {
  const question = page.getByRole("dialog", { name: "Leave without saving?" });
  await question.getByRole("button", { name: "Throw it away" }).click();
  await expect(question).toHaveCount(0);
}

/** Says yes to taking away for good what a form is about. */
export async function yesTakeAway(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Yes, take it away" }).click();
}

// ---- the pages that make a character ----------------------------------------------------------

/** Goes to one of the pages by its name in the list of pages, which a phone keeps behind a button. */
export async function makerPage(maker: Locator, page: string): Promise<Locator> {
  const list = maker.locator("[data-create-list]");
  if ((await list.isVisible()) && (await list.getAttribute("aria-expanded")) !== "true") await list.click();
  await maker.locator(`[data-create-to="${page}"]`).click();
  const step = maker.locator(`[data-maker-step="${page}"]`);
  await expect(step).toBeVisible();
  return step;
}

/** From a sheet with no class: opens the pages and answers race, class with its level, and background. */
export async function makeFrom(sheet: Locator, from: { cls: string; level: string; background: string; species: string }): Promise<Locator> {
  const maker = sheet.locator("[data-maker]");
  const open = sheet.locator("[data-maker-open-steps]");
  // Given a class from the person's own page, the pages come up over the sheet by themselves.
  await expect(async () => {
    if ((await maker.count()) === 0) await open.click({ timeout: 500 });
    await expect(maker).toBeVisible({ timeout: 500 });
  }).toPass();
  const next = maker.locator("[data-create-next]");
  await maker.getByRole("radio", { name: new RegExp(`^${from.species}`) }).check();
  await makerPage(maker, "class");
  await maker.locator("[data-create-level]").selectOption(from.level);
  await maker.getByRole("radio", { name: new RegExp(`^${from.cls}`) }).check();
  await next.click();
  await maker.getByRole("radio", { name: new RegExp(`^${from.background}`) }).check();
  await next.click();
  await expect(maker.locator('[data-maker-step="scores"]')).toBeVisible();
  return maker;
}

/** The four boxes that fill a sheet quickly, behind their fold on a sheet with no class. Pages opened over the sheet are closed first. */
export async function quickStart(sheet: Locator): Promise<Locator> {
  const start = sheet.locator("[data-sheet-from-class]");
  const fold = start.locator("[data-quick-start]");
  await expect(fold).toBeAttached();
  const over = sheet.page().getByRole("dialog", { name: /^Make / });
  if ((await over.count()) > 0) await over.getByRole("button", { name: "Close" }).click();
  if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await fold.locator(":scope > summary").click();
  return start;
}

/** A fight on a map opens with its doors (src/web/rulebook/doors). A press by place, or a key, is for them until they are open. */
export const doorsOpen = (page: Page): Promise<void> => expect(page.locator(".fight-doors")).toHaveCount(0, { timeout: 15_000 });

/** Takes a fight that is on off its map by the screen's own buttons, for a test of what a fight without one does. */
export async function offMap(page: Page): Promise<void> {
  const fight = page.locator("[data-fight-screen]");
  await fight.getByRole("button", { name: "Change the map", exact: true }).click();
  await fight.locator('[data-told="none"]').click();
  await fight.getByRole("button", { name: "Go on without a map", exact: true }).click();
  await expect(page.locator("[data-fight-map]")).toHaveCount(0);
}

/** The front page without what it opens with (src/web/opening), as in a window that has shown it already. */
export const pastTheGate = (page: Page) => page.addInitScript(() => window.sessionStorage.setItem("cerberus.opening", "seen"));
