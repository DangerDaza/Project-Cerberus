import { expect, test, type Page } from "@playwright/test";
import { COMFORT_OFF, type Comfort } from "../../src/shared/comfort.ts";
import { THEMES } from "../../src/shared/theme-list.ts";
import { themeVars } from "../../src/shared/themes.ts";
import { composer, elseList, ensureConnected, newStory, finished, openStory, part as settingsPart, replies, say } from "./helpers.ts";

// Comfort (Settings, Appearance, under Accessibility): larger letters, more room in the text, an easy
// typeface, less motion, a thick focus line, finding your way by keyboard or
// screen reader, and being told when a reply starts and ends. None of it
// shows until chosen; it is kept on the device, and is laid over whichever theme is on.

const part = (page: Page) => page.locator("#settings-comfort");
const px = (value: string | undefined): number => Number.parseFloat(value ?? "");
const sizeOf = (id: string): number => px(themeVars(THEMES.find((t) => t.id === id)!)["--size"]);

/** The page opens with these choices already kept on the device. */
async function kept(page: Page, change: Partial<Comfort>): Promise<void> {
  await page.addInitScript((value) => {
    if (!window.localStorage.getItem("cerberus.comfort")) window.localStorage.setItem("cerberus.comfort", value);
  }, JSON.stringify({ ...COMFORT_OFF, ...change }));
}

const body = (page: Page) =>
  page.evaluate(() => {
    const drawn = getComputedStyle(document.body);
    return { size: Number.parseFloat(drawn.fontSize), line: Number.parseFloat(drawn.lineHeight), letters: Number.parseFloat(drawn.letterSpacing) || 0, words: Number.parseFloat(drawn.wordSpacing) || 0, face: drawn.fontFamily };
  });

async function openComfort(page: Page): Promise<void> {
  await page.goto("/#/settings/comfort");
  await expect(page.getByRole("heading", { name: "Accessibility", exact: true })).toBeVisible();
}

// The look is the PC's, not the test's: every test leaves it on Block letters.
test.afterEach(async ({ request }) => {
  await request.put("/api/look", { data: { chosen: "block" } });
});

test("comfort starts switched off, and switched off it changes nothing", async ({ page, request }) => {
  await ensureConnected(request);
  await openComfort(page);

  // Nothing is laid over the theme, and the page is marked in no way.
  expect(await page.evaluate(() => document.documentElement.getAttribute("style") ?? "")).toBe("");
  expect(await page.evaluate(() => ({ ...document.documentElement.dataset }))).toEqual({ theme: "block", dress: "block" });
  await expect(page).toHaveTitle("Cerberus");
  // The way past the list of pages is there for everyone, out of sight.
  expect(await page.locator(".skip").evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  expect((await body(page)).size).toBe(sizeOf("block"));

  await expect(part(page).getByLabel("Size of the letters")).toHaveValue("100");
  await expect(part(page).getByRole("radio", { name: "As the theme has it" })).toBeChecked();
  await expect(part(page).getByRole("radio", { name: /^As this device asks/ })).toBeChecked();
  await expect(part(page).getByRole("radio", { name: "That the narrator is writing, and that the reply is finished" })).toBeChecked();
  for (const box of await part(page).getByRole("checkbox").all()) await expect(box).not.toBeChecked();
  await expect(part(page).getByRole("button", { name: "Switch all of this off" })).toHaveCount(0);
});

test("the letters grow at once, stay that size on this device, and follow a change of theme", async ({ page, request }) => {
  await ensureConnected(request);
  await openComfort(page);
  const before = await body(page);
  const heading = (): Promise<number> => page.getByRole("heading", { name: "Appearance", level: 1 }).evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
  const headBefore = await heading();

  await part(page).getByLabel("Size of the letters").selectOption("150");
  await expect.poll(async () => (await body(page)).size).toBeCloseTo(before.size * 1.5, 1);
  // Headings and the small words grow with the rest.
  expect(await heading()).toBeCloseTo(headBefore * 1.5, 1);

  // Kept on the device: it is still there when the page is loaded again.
  await page.reload();
  await expect(part(page).getByLabel("Size of the letters")).toHaveValue("150");
  expect((await body(page)).size).toBeCloseTo(before.size * 1.5, 1);

  // Another theme, picked on the screen: one and a half times that theme's letters, not the last one's.
  // (Settings shows a part at a time: the look is the part before this one.)
  await (await settingsPart(page, "The look")).click();
  await page.locator("#settings-look").getByRole("button", { name: /^Show all \d+ themes$/ }).click();
  await page.getByRole("button", { name: /^Bone(\. |$)/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "bone");
  await expect.poll(async () => (await body(page)).size).toBeCloseTo(sizeOf("bone") * 1.5, 1);

  // And back to exactly the theme's own when it is all switched off.
  await (await settingsPart(page, "Comfort")).click();
  await part(page).getByRole("button", { name: "Switch all of this off" }).click();
  await expect.poll(async () => (await body(page)).size).toBe(sizeOf("bone"));
  expect(await page.evaluate(() => document.documentElement.getAttribute("style") ?? "")).toBe("");
});

test("more room: lines, letters and words are set apart, on what is pressed as well as what is read", async ({ page, request }) => {
  await ensureConnected(request);
  await openComfort(page);
  const before = await body(page);
  expect(before.letters).toBe(0);

  await part(page).getByRole("radio", { name: /^Most/ }).check();
  const after = await body(page);
  expect(after.size).toBe(before.size);
  expect(after.letters).toBeCloseTo(after.size * 0.12, 1);
  expect(after.words).toBeCloseTo(after.size * 0.16, 1);
  expect(after.line / after.size).toBeGreaterThan(before.line / before.size);
  expect(after.line / after.size).toBeGreaterThanOrEqual(1.5);
  // A word that is pressed is spaced like the words round it.
  const pressed = await part(page).getByRole("button", { name: "Switch all of this off" }).evaluate((el) => Number.parseFloat(getComputedStyle(el).letterSpacing) || 0);
  expect(pressed).toBeCloseTo(after.letters, 1);

  await part(page).getByRole("radio", { name: /^More room/ }).check();
  expect((await body(page)).letters).toBeCloseTo(after.size * 0.06, 1);
});

test("one easy typeface takes the place of the theme's, and a thick line goes round what the keyboard is on", async ({ page, request }) => {
  await ensureConnected(request);
  await request.put("/api/look", { data: { chosen: "candle" } });
  await openComfort(page);
  expect((await body(page)).face).not.toContain("Atkinson");

  await part(page).getByRole("checkbox", { name: /^Read everything in Atkinson Hyperlegible/ }).check();
  expect((await body(page)).face).toMatch(/^"?Atkinson Hyperlegible/);
  expect(await page.getByRole("heading", { name: "Appearance", level: 1 }).evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Atkinson Hyperlegible/);

  const line = part(page).getByRole("checkbox", { name: "A thick line round whatever Tab has reached" });
  await line.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(line).toBeFocused();
  const thin = await line.evaluate((el) => getComputedStyle(el).outlineWidth);
  await page.keyboard.press("Space");
  await expect(line).toBeChecked();
  const thick = await line.evaluate((el) => getComputedStyle(el).outlineWidth);
  expect(px(thick)).toBeGreaterThanOrEqual(3);
  expect(px(thick)).toBeGreaterThan(px(thin));
});

test("less motion, chosen here: the page changes at once with no red across it", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await kept(page, { motion: "less" });
  await page.goto(story.url);
  await finished(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "less");

  await composer(page).focus();
  await page.keyboard.press("Tab");
  await expect(elseList(page)).toBeVisible();
  await expect(page.locator(".wipe")).toHaveCount(0);
  // The block that waits where the app is busy does not blink either.
  await page.goto("/#/settings");
  expect(await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.className = "caret";
    document.body.append(probe);
    const name = getComputedStyle(probe).animationName;
    probe.remove();
    return name;
  })).toBe("none");
});

test("all of the motion, chosen here, on a device that asks for less: the red still crosses", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await kept(page, { motion: "full" });
  await page.clock.install();
  await page.goto(story.url);
  await finished(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

  await composer(page).focus();
  await page.keyboard.press("Tab");
  await expect(page.locator(".wipe")).toHaveAttribute("data-wipe", "cover");
  expect(await page.locator(".wipe").evaluate((el) => getComputedStyle(el).display)).not.toBe("none");
});

test("finding your way: a way past the list of pages, the new page's heading taken to, and the window named after the page", async ({ page, request }) => {
  await ensureConnected(request);
  await kept(page, { way: true, motion: "less" });
  await page.goto("/#/");
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();
  await expect(page).toHaveTitle("Worlds · Cerberus");

  // A page that was loaded is read from its top: the first press of Tab offers the way past the list.
  const skip = page.getByRole("button", { name: "Skip to the page" });
  expect(await skip.evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  expect(await skip.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(40);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeFocused();

  // A page that was changed to: the keyboard is on its heading, and the window says where that is.
  // Settings opens on its first section, beside its list.
  await page.getByRole("navigation", { name: "Cerberus" }).getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "AI", level: 1 })).toBeFocused();
  await expect(page).toHaveTitle("AI · Cerberus");

  // A section picked from the list: the keyboard goes to its heading, and the window is named after it.
  await (await settingsPart(page, "Appearance")).click();
  await expect(page.getByRole("heading", { name: "Appearance", level: 1 })).toBeFocused();
  await expect(page).toHaveTitle("Appearance · Cerberus");
  // One row of a section, come to by its own address: the keyboard goes to that row's heading.
  await page.evaluate(() => {
    window.location.hash = "#/settings/comfort";
  });
  await expect(page.getByRole("heading", { name: "Accessibility", exact: true })).toBeFocused();

  // Switched off again, the window has its plain name, and the way past the list stays.
  await part(page).getByRole("checkbox", { name: "Find my way without a mouse, or with a screen reader" }).uncheck();
  await expect(page).toHaveTitle("Cerberus");
  await expect(skip).toHaveCount(1);
});

test("finding your way on a narrow screen, where the list of Settings and each section are pages by themselves: the keyboard goes to the heading that is in sight", async ({ page, request }) => {
  await ensureConnected(request);
  await page.setViewportSize({ width: 390, height: 844 });
  await kept(page, { way: true, motion: "less" });
  await page.goto("/#/");
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();

  // The list of sections is a page, under the heading "Settings".
  await page.getByRole("navigation", { name: "Cerberus" }).getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeFocused();
  await expect(page).toHaveTitle("Settings · Cerberus");
  // A section picked from it is a page too. "Settings" stayed behind with the list, so the section's own heading is taken to.
  await (await settingsPart(page, "Appearance")).click();
  await expect(page.getByRole("heading", { name: "Appearance", level: 1 })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toHaveCount(0);

  // The same when a part is come to from another page, and by the way past the list of pages.
  await page.goto("/#/");
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();
  await page.evaluate(() => {
    window.location.hash = "#/settings/voices";
  });
  await expect(page.getByRole("heading", { name: "Voice", level: 1 })).toBeFocused();
  await page.getByRole("link", { name: "All settings" }).focus();
  await page.getByRole("button", { name: "Skip to the page" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Voice", level: 1 })).toBeFocused();
});

test("with larger letters Settings keeps its list beside the page while there is room for both, and nothing is cut off", async ({ page, request }) => {
  await ensureConnected(request);
  const column = page.getByRole("navigation", { name: "Sections of Settings" });
  const back = page.getByRole("link", { name: "All settings" });
  const fits = (): Promise<string[]> =>
    page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".frame-index a")].filter((a) => a.getClientRects().length > 0 && a.scrollWidth > a.clientWidth + 1).map((a) => a.textContent ?? ""));
  const listWidth = (): Promise<number> => page.locator(".frame-index").evaluate((el) => el.getBoundingClientRect().width);
  const sideways = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  // A little larger, in a window a PC might have: the list and the page still stand side by side, each wider.
  await page.setViewportSize({ width: 1280, height: 860 });
  await kept(page, { text: 130, motion: "less" });
  await openComfort(page);
  await expect(column).toBeVisible();
  await expect(back).toBeHidden();
  expect(await listWidth()).toBeGreaterThan(300);
  expect(await fits()).toEqual([]);

  // Twice the size in the same window: the list is never more than a third of it, so the page keeps its room.
  await part(page).getByLabel("Size of the letters").selectOption("200");
  await expect(column).toBeVisible();
  expect(await listWidth()).toBeLessThanOrEqual(1280 * 0.3 + 1);
  expect(await fits()).toEqual([]);
  expect(await sideways()).toBeLessThanOrEqual(1);
  await expect(part(page).getByLabel("Size of the letters")).toBeVisible();

  // In a narrow window the list is a page and each section is one, as on a phone.
  await page.setViewportSize({ width: 700, height: 860 });
  await expect(column).toBeHidden();
  await expect(back).toBeVisible();
  expect(await sideways()).toBeLessThanOrEqual(1);
  await back.click();
  await expect(column).toBeVisible();
  await expect(page.locator(".settings-page")).toBeHidden();
  expect(await fits()).toEqual([]);
  expect(await sideways()).toBeLessThanOrEqual(1);
  await (await settingsPart(page, "Appearance")).click();
  await expect(part(page).getByLabel("Size of the letters")).toHaveValue("200");

  // Switched off, the widths are the theme's own once more.
  await page.setViewportSize({ width: 1280, height: 860 });
  await part(page).getByRole("button", { name: "Switch all of this off" }).click();
  await expect(column).toBeVisible();
  expect(await listWidth()).toBeLessThan(275);
});

test("finding your way in a story: it is named, Tab moves through the page, and a box that asks for the keyboard keeps it", async ({ page, request }) => {
  await ensureConnected(request);
  const story = await newStory(request);
  await kept(page, { way: true, motion: "less" });
  await page.goto("/#/");
  await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();

  // Arriving in a story: its name is the heading the keyboard is taken to.
  await page.goto(story.url);
  await finished(page);
  const name = page.getByRole("heading", { level: 1 });
  await expect(name).toBeFocused();
  await expect(name).toHaveText("A quiet night");
  // The story names the window itself; the heading is not said twice.
  await expect(page).toHaveTitle("A quiet night, Cerberus");

  // Tab from the line you write on goes to the button beside it, not to another page.
  await composer(page).fill("I wait.");
  await page.keyboard.press("Tab");
  await expect(page).toHaveURL(new RegExp(`/story/${story.storyId}$`));
  await expect(elseList(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send" })).toBeFocused();
  // And the way to everything else no longer says that Tab is its key.
  await expect(page.locator(".hint")).toHaveText("everything else");

  // One of the story's pages: its heading goes in front of the story's name.
  await page.goto(`${story.url}/who`);
  await expect(page.getByRole("heading", { name: "Who is here", level: 1 })).toBeFocused();
  await expect(page).toHaveTitle("Who is here · A quiet night, Cerberus");
});

test("with nothing chosen, the first press of Tab offers a way past the list of pages", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/");
  const title = page.getByRole("heading", { name: "Worlds", level: 1 });
  await expect(title).toBeVisible();
  const skip = page.getByRole("button", { name: "Skip to the page" });
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  expect(await skip.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(40);
  await page.keyboard.press("Enter");
  await expect(title).toBeFocused();
  await expect(page).toHaveTitle("Cerberus");
});

test("with nothing chosen, and even where a device kept the old \"nothing\", a screen reader is told when a reply starts and when it is finished, and nothing in between", async ({ page, request }) => {
  await page.addInitScript(() => window.localStorage.setItem("cerberus.comfort", JSON.stringify({ text: 100, say: "nothing" })));
  await openStory(page, request);
  const said = page.locator("[data-said]");
  await expect(said).toHaveAttribute("role", "status");
  await expect(said).toHaveAttribute("aria-live", "polite");
  // The story's opening may still have been on its way when the page opened; either way it is over now.
  await expect(said).toHaveText(/^(The reply is finished\.)?$/);

  // Everything the line says from here on is written down as it is said.
  await said.evaluate((el) => {
    const heard: string[] = [];
    (window as unknown as { heard: string[] }).heard = heard;
    new MutationObserver(() => {
      const text = el.textContent ?? "";
      if (text && heard.at(-1) !== text) heard.push(text);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
  const before = await replies(page).count();
  await say(page, "I look at the door.");
  await expect(replies(page)).toHaveCount(before + 1);
  await expect(said).toHaveText("The reply is finished.");
  const heard = await page.evaluate(() => (window as unknown as { heard: string[] }).heard);
  expect(heard.at(-1)).toBe("The reply is finished.");
  // Never a piece of the reply itself.
  for (const text of heard) expect(["The narrator is writing.", "The reply is finished."]).toContain(text);
  // The keyboard stayed on the line you write on.
  await expect(composer(page)).toBeFocused();
});

test("with the reply chosen too, the finished reply is read out after it is announced", async ({ page, request }) => {
  await kept(page, { say: "reply" });
  await openStory(page, request);
  const before = await replies(page).count();
  await say(page, "I wait.");
  await expect(replies(page)).toHaveCount(before + 1);
  const said = page.locator("[data-said]");
  await expect(said).toHaveText(/^The reply is finished\. \S/);
  // What is read out is the reply that is on the page.
  const first = (await replies(page).last().locator(".beat").first().innerText()).split("\n").at(-1)!.trim().slice(0, 30);
  expect(await said.textContent()).toContain(first);
});

for (const size of [
  { name: "a PC", width: 1180, height: 860 },
  { name: "a phone", width: 390, height: 844 },
]) {
  test(`at twice the size with the most room, nothing runs off the side of ${size.name}`, async ({ page, request }) => {
    await ensureConnected(request);
    const story = await newStory(request);
    await page.setViewportSize({ width: size.width, height: size.height });
    await kept(page, { text: 200, room: "most", motion: "less" });
    for (const at of ["/#/", "/#/settings", "/#/guide", story.url, `${story.url}/who`, `${story.url}/now`, `${story.url}/else`, `/#/world/${story.worldId}/people`]) {
      await page.goto("about:blank");
      await page.goto(at);
      await expect(page.locator("#root main").first()).toBeAttached();
      await expect(page.locator(".loading")).toHaveCount(0);
      await page.waitForTimeout(250);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `${at} is wider than the screen`).toBeLessThanOrEqual(1);
    }
    expect((await body(page)).size).toBeGreaterThan(30);
  });
}
