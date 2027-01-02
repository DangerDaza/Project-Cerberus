import { devices, expect, test, type Page, type Request } from "@playwright/test";
import type { LiveNow } from "../../src/shared/types.ts";
import { composer, ensureConnected, finished, json, newStory, replies } from "./helpers.ts";

// Every page, opened by a phone that has signed in at the door for other
// devices. Two questions are asked of each: does it get everything it asks
// for, and can everything on it be hit with a finger.
//
// The pages are found the way a player finds them, from the lists of words
// that lead to them, so a page added later is opened here by itself.

const OUTSIDE = "http://localhost:42172";
const PASSWORD = "gravel-otter-seventeen-lamps";
/** How tall a thing to press is under a finger (decision C93). Half a pixel is lost to rounding. */
const FINGER = 43.5;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  await json(await request.put("/api/remote/password", { data: { password: PASSWORD } }));
  await json(await request.post("/api/remote/on", { data: {} }));
});

test.afterAll(async ({ request }) => {
  await request.post("/api/remote/off", { data: {} });
  for (const extra of ["word", "days", "tellings", "leftoff"]) await request.put(`/api/${extra}`, { data: { on: false } });
});

/** What the page has asked for and not been given yet, and what it was refused. The stream of a reply never ends, so it is left out. */
function listen(page: Page): { waiting: Set<Request>; bad: string[] } {
  const waiting = new Set<Request>();
  const bad: string[] = [];
  const counts = (r: Request): boolean => r.url().includes("/api/") && !r.url().endsWith("/stream");
  const where = (r: Request): string => `${r.method()} ${new URL(r.url()).pathname}`;
  page.on("request", (r) => {
    if (counts(r)) waiting.add(r);
  });
  page.on("requestfinished", (r) => waiting.delete(r));
  page.on("requestfailed", (r) => {
    // A page that is left lets go of what it was still asking for. That is not a refusal.
    waiting.delete(r);
    if (counts(r) && r.failure()?.errorText !== "net::ERR_ABORTED") bad.push(`${where(r)}: ${r.failure()?.errorText}`);
  });
  page.on("response", (r) => {
    if (counts(r.request()) && r.status() >= 400) bad.push(`${where(r.request())}: ${r.status()}`);
  });
  page.on("pageerror", (e) => bad.push(`an error on the page: ${e.message}`));
  return { waiting, bad };
}

/** The addresses the links inside `within` lead to, without leaving the app or saving a file. */
const linksIn = (page: Page, within: string): Promise<string[]> =>
  page.locator(`${within} a[href^="#/"]:not([download])`).evaluateAll((all) => all.map((a) => a.getAttribute("href")!));

/**
 * What on the page is too short for a finger, and what does not answer when it is pressed in its middle
 * because something else lies over it. A field is as tall as the label that holds it, since that takes the press for it.
 */
function hardToPress(page: Page): Promise<string[]> {
  return page.evaluate((finger) => {
    const found: string[] = [];
    const name = (el: Element): string => `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"`;
    // What stands behind a page opened over everything (a character's page) takes no finger until that is closed.
    const over = document.querySelector("dialog:modal");
    for (const el of document.querySelectorAll("a[href], button, summary, select, textarea, input, [role=button]")) {
      if (over && !over.contains(el)) continue;
      if (!el.checkVisibility({ visibilityProperty: true }) || el.classList.contains("sr-only")) continue;
      // The way past the list of pages is for the keyboard, and has no size until Tab reaches it.
      if (el.classList.contains("skip")) continue;
      const target = el.closest("label") ?? el;
      const lines = [...target.getClientRects()];
      if (lines.length === 0) continue;
      const height = Math.min(...lines.map((r) => r.height));
      if (height < finger) found.push(`${name(el)} is ${Math.round(height)} pixels tall`);
      if (el.tagName !== "A") continue;
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const words = el.getClientRects()[0]!;
      const hit = document.elementFromPoint(words.left + words.width / 2, words.top + words.height / 2);
      if (!hit || !el.contains(hit)) found.push(`${name(el)} is covered by ${hit ? name(hit) : "nothing"}`);
    }
    return found;
  }, FINGER);
}

test("a signed-in phone can open every page, is refused nothing, and can press everything on it", async ({ browser, request }) => {
  test.setTimeout(120_000);
  await ensureConnected(request);
  const { worldId, storyId } = await newStory(request);
  const api = `/api/worlds/${worldId}`;
  const settled = (): Promise<void> => expect.poll(async () => (await json<LiveNow>(await request.get(`${api}/stories/${storyId}/live`))).live).toBeNull();
  await settled();
  // A world with something on its pages: played by the rule book in full, and a story with a turn in it.
  await json(await request.put(`${api}/rulebook`, { data: { mode: "full" } }));
  // Every extra is on, so the pages that are only listed once they are switched on are opened too.
  for (const extra of ["word", "days", "seeds", "tellings", "leftoff"]) await json(await request.put(`/api/${extra}`, { data: { on: true } }));
  await json(await request.post(`${api}/stories/${storyId}/send`, { data: { text: "I ask what the letter said.", note: "" } }));
  await settled();

  // The red wipe is left out, as on a phone that asks for less motion, so that a page shows at once.
  const context = await browser.newContext({ ...devices["iPhone 14"], baseURL: OUTSIDE, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/#/");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Worlds" })).toBeVisible();

  const asked = listen(page);
  const wrong: string[] = [];
  const open = async (address: string): Promise<void> => {
    await page.evaluate((to) => {
      window.location.hash = to;
    }, address);
    // Two frames for the page to change, then whatever it asks for.
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await expect.poll(() => asked.waiting.size, { message: `${address} got everything it asked for`, intervals: [20, 50, 100] }).toBe(0);
    // On a phone a list of words is a page of its own, and then the page beside it is not shown.
    await expect(page.locator("main, .frame-index").filter({ visible: true }).first(), address).toBeVisible();
    await expect(page.locator(".loading"), address).toHaveCount(0);
  };

  const world = `#/world/${worldId}`;
  const story = `${world}/story/${storyId}`;
  await open("#/");
  const root = await linksIn(page, ".frame-index");
  await open("#/guide");
  const guide = await linksIn(page, "main");
  await open("#/rulebook");
  const chapter = (await linksIn(page, ".rule-chapter")).slice(0, 2);
  await open(`${world}/pages`);
  const ofWorld = await linksIn(page, ".frame-index");
  await open(`${world}/atlas`);
  ofWorld.push(...(await linksIn(page, "main")));
  await open(`${story}/else`);
  const ofStory = await linksIn(page, ".frame-index");
  await open(`${story}/atlas`);
  ofStory.push(...(await linksIn(page, "main")));
  await open(`${story}/reply`);
  ofStory.push(...(await linksIn(page, ".inspector-leaves")));
  expect(guide.length, "chapters of the guide").toBeGreaterThan(15);
  expect(ofWorld.length, "pages of a world").toBeGreaterThan(8);
  expect(ofStory.length, "pages of a story").toBeGreaterThan(8);
  expect(ofStory).toContain(`${story}/people/you`);
  expect(ofWorld).toContain(`${world}/days`);
  expect(ofWorld).toContain(`${world}/start`);
  expect(ofStory).toContain(`${story}/days`);

  const every = [...new Set([...root, ...guide, ...chapter, `${world}/pages`, ...ofWorld, story, `${story}/else`, ...ofStory])];
  for (const address of every) {
    await open(address);
    for (const what of await hardToPress(page)) wrong.push(`${address}: ${what}`);
    for (const what of asked.bad.splice(0)) wrong.push(`${address}: ${what}`);
  }
  expect(wrong).toEqual([]);

  // And after all of that the story still plays.
  await open(story);
  const before = await replies(page).count();
  await composer(page).fill("I put the kettle on.");
  await page.getByRole("button", { name: "Send" }).tap();
  await expect(replies(page)).toHaveCount(before + 1);
  await finished(page);
  await context.close();
});

test("the whole height of the line you write on takes the finger, and two rows written on it are not cut off", async ({ browser, request }) => {
  await ensureConnected(request);
  const { worldId, storyId } = await newStory(request);
  const context = await browser.newContext({ ...devices["iPhone 14"], baseURL: OUTSIDE, reducedMotion: "reduce" });
  await json(await context.request.post("/api/login", { data: { password: PASSWORD } }));
  const page = await context.newPage();
  await page.goto(`/#/world/${worldId}/story/${storyId}`);
  await finished(page);
  // Asked of the page itself: a browser may help a finger that lands just beside something, and not every one does.
  const takes = await page.locator(".line").evaluate((el) => {
    const box = el.getBoundingClientRect();
    return [box.top + 2, box.bottom - 2].map((y) => document.elementFromPoint(box.left + box.width / 2, y)?.tagName);
  });
  expect(takes).toEqual(["TEXTAREA", "TEXTAREA"]);
  // A line of two rows is still as tall as its words, with nothing cut off.
  await composer(page).fill("First.\nSecond.");
  const cut = await composer(page).evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(cut).toBe(0);
  await context.close();
});
