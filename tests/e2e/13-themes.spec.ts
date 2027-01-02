import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { contrast } from "../../src/shared/colour.ts";
import { THEMES } from "../../src/shared/theme-list.ts";
import { paled, READABLE, toThemeFile, type Theme } from "../../src/shared/themes.ts";
import type { AppState } from "../../src/shared/types.ts";
import { stateNow, ensureConnected, json, openStory, replies, throwAway, drawnAs } from "./helpers.ts";

// The look: twelve themes to pick from, your own made on the screen, a theme
// as a file, and red and blue that stay red and blue in all of them.

const theme = (id: string): Theme => THEMES.find((t) => t.id === id)!;

/** "rgb(19, 15, 11)" as "#130f0b". */
const hex = (rgb: string): string => {
  const parts = rgb.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  return `#${parts.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
};

const ground = async (page: Page): Promise<string> => hex(await page.evaluate(() => getComputedStyle(document.body).backgroundColor));
const onPage = (page: Page) => page.locator("html");
const look = async (request: APIRequestContext): Promise<AppState["look"]> => (await stateNow(request)).look;

/** The list of themes in Settings, and one line of it. */
const list = (page: Page) => page.getByRole("list", { name: "Themes" });
const item = (page: Page, name: string) => list(page).locator(".look-item").filter({ has: page.locator(".look-name", { hasText: new RegExp(`^${name}(on now|made here)*$`) }) });
const pick = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name}(\\. |$)`) });

async function openLook(page: Page, request: APIRequestContext, all = true): Promise<void> {
  await ensureConnected(request);
  await page.goto("/#/settings/look");
  await expect(page.getByRole("heading", { name: "Theme", exact: true })).toBeVisible();
  if (all) await page.getByRole("button", { name: /^Show all \d+ themes$/ }).click();
}

// Every test leaves the PC as it found it: on Block letters, with nothing made here.
test.afterEach(({ request }) => drawnAs(request, "rows"));

test.afterEach(async ({ request }) => {
  const now = await look(request);
  for (const own of now.own) await request.delete(`/api/look/themes/${own.id}`);
  await request.put("/api/look", { data: { chosen: "block" } });
});

test("Settings shows the look that is on, and the rest when asked", async ({ page, request }) => {
  await openLook(page, request, false);
  await expect(onPage(page)).toHaveAttribute("data-theme", "block");
  await expect(list(page).locator(".look-item")).toHaveCount(1);
  await expect(item(page, "Block letters")).toContainText("on now");
  await expect(pick(page, "Block letters")).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Show all 12 themes" }).click();
  await expect(list(page).locator(".look-item")).toHaveCount(12);
  for (const t of THEMES) await expect(pick(page, t.name)).toBeVisible();
  // Each is shown in its own colours and its own letters, whichever one is on.
  const sample = item(page, "Bone").locator(".look-sample");
  expect(hex(await sample.evaluate((el) => getComputedStyle(el).backgroundColor))).toBe(theme("bone").ground);
  expect(await sample.evaluate((el) => getComputedStyle(el).fontFamily)).toContain("Literata");
  expect(hex(await sample.locator(".look-evil").evaluate((el) => getComputedStyle(el).color))).toBe(theme("bone").evil);
  expect(await ground(page)).toBe("#050202");

  await page.getByRole("button", { name: "Show only the one that is on" }).click();
  await expect(list(page).locator(".look-item")).toHaveCount(1);
});

test("Block letters carries the front page through the app, and leaves the words of a story alone", async ({ page, request }) => {
  const story = await openStory(page, request);
  const font = (at: string): Promise<string> => page.locator(at).first().evaluate((el) => getComputedStyle(el).fontFamily);
  await expect(onPage(page)).toHaveAttribute("data-dress", "block");
  expect(await font('article[aria-label="Narrator"] p')).toContain("Instrument Sans");
  await page.goto(`/#/world/${story.worldId}`);
  const name = page.getByRole("heading", { level: 1 }).first();
  await expect(name).toBeVisible();
  expect(await name.evaluate((el) => getComputedStyle(el).fontFamily)).toContain("Bungee");
  // The front page's red, never Evil's.
  expect(hex(await name.evaluate((el) => getComputedStyle(el).color))).toBe("#dc1810");
  await expect.poll(() => page.evaluate(() => document.fonts.check('30px "Bungee"', "A") && document.fonts.check('20px "League Gothic"', "A"))).toBe(true);

  // Black is still there for whoever wants plain letters, and nothing of it is dressed.
  await request.put("/api/look", { data: { chosen: "black" } });
  await page.reload();
  await expect(onPage(page)).toHaveAttribute("data-dress", "plain");
  expect(await name.evaluate((el) => getComputedStyle(el).fontFamily)).not.toContain("Bungee");
});

test("picking a theme changes the whole app at once, with no reload, and it is still on at the next visit", async ({ page, request }) => {
  await openLook(page, request);
  await page.evaluate(() => {
    (window as unknown as { samePage: boolean }).samePage = true;
  });

  await pick(page, "Candle").click();
  await expect(onPage(page)).toHaveAttribute("data-theme", "candle");
  const candle = theme("candle");
  expect(await ground(page)).toBe(candle.ground);
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain("Newsreader");
  expect(hex(await page.evaluate(() => getComputedStyle(document.body).color))).toBe(candle.text[0]);
  await expect(item(page, "Candle")).toContainText("on now");
  await expect(pick(page, "Candle")).toHaveAttribute("aria-pressed", "true");
  await expect(pick(page, "Block letters")).toHaveAttribute("aria-pressed", "false");
  // The page was never loaded again.
  expect(await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage)).toBe(true);
  await expect.poll(async () => (await look(request)).chosen).toBe("candle");

  // A light one, straight after: the browser's own parts turn light with it.
  await pick(page, "Concrete").click();
  await expect(onPage(page)).toHaveAttribute("data-theme", "concrete");
  expect(await ground(page)).toBe(theme("concrete").ground);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", theme("concrete").ground);
  await expect.poll(async () => (await look(request)).chosen).toBe("concrete");

  // The page as the PC hands it out already carries the theme, before any of the app has run.
  const served = await (await request.get("/")).text();
  expect(served).toContain('data-theme="concrete"');
  expect(served).toContain(`--ground:${theme("concrete").ground}`);
  await page.reload();
  await expect(onPage(page)).toHaveAttribute("data-theme", "concrete");
  expect(await ground(page)).toBe(theme("concrete").ground);
  // Elsewhere in the app too.
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  expect(await ground(page)).toBe(theme("concrete").ground);
  expect(await page.getByRole("heading", { level: 1 }).first().evaluate((el) => getComputedStyle(el).textTransform)).toBe("uppercase");
});

test("no typeface is fetched from anywhere but Cerberus itself, whichever theme is on", async ({ page, request }) => {
  const elsewhere: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://localhost:") && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) elsewhere.push(r.url());
  });
  await openLook(page, request);
  for (const name of ["Vigil", "Teletype", "Carbon", "Narrow", "Bone"]) {
    await pick(page, name).click();
    await expect(onPage(page)).toHaveAttribute("data-theme", name.toLowerCase());
    await page.evaluate(() => document.fonts.ready);
  }
  // Each theme's letters were really there to draw with: none fell back to the device's own.
  await pick(page, "Vigil").click();
  await expect(onPage(page)).toHaveAttribute("data-theme", "vigil");
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('34px "Grenze Gotisch Variable"'))).toBe(true);
  expect(await page.evaluate(() => document.fonts.check('20px "EB Garamond Variable"'))).toBe(true);
  expect(elsewhere).toEqual([]);
});

test("what a head did keeps its colour in every theme, full on the newest reply and paler after, and can be read in each", async ({ page, request }) => {
  // Older words pale only in "Only the words". The Doom Scroll keeps them as they were.
  await drawnAs(request, "words");
  const story = await openStory(page, request);
  // A second reply, so that one is the newest and one is older.
  await request.post(`/api/worlds/${story.worldId}/stories/${story.storyId}/send`, { data: { text: "I put the kettle on.", note: "" } });
  await expect(replies(page)).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Another version" })).toBeVisible();

  for (const t of THEMES) {
    await request.put("/api/look", { data: { chosen: t.id } });
    await page.reload();
    await expect(page.getByRole("button", { name: "Another version" })).toBeVisible();
    await expect(onPage(page)).toHaveAttribute("data-theme", t.id);

    // The app's own marks for what each head caused, on the first words of each reply.
    const seen = await page.evaluate(() => {
      const out: Record<string, string> = { ground: getComputedStyle(document.body).backgroundColor };
      const told = [...document.querySelectorAll('article[aria-label="Narrator"]')];
      told.forEach((article, i) => {
        const p = article.querySelector("p")!;
        const age = i === told.length - 1 ? "new" : "old";
        for (const head of ["evil", "chaos"]) {
          const span = document.createElement("span");
          span.className = `by-${head}`;
          span.textContent = " words ";
          p.append(span);
          out[`${head}-${age}`] = getComputedStyle(span).color;
        }
        out[`words-${age}`] = getComputedStyle(p).color;
      });
      return out;
    });
    const g = hex(seen.ground!);
    expect(g, t.id).toBe(t.ground);
    expect(hex(seen["evil-new"]!), `${t.id} evil`).toBe(t.evil);
    expect(hex(seen["chaos-new"]!), `${t.id} chaos`).toBe(t.chaos);
    // Paled: half its colour, half an ordinary grey. A browser may round one step either way.
    for (const head of ["evil", "chaos"] as const) {
      const want = paled(t, head);
      const got = hex(seen[`${head}-old`]!);
      for (const at of [1, 3, 5]) expect(Math.abs(parseInt(got.slice(at, at + 2), 16) - parseInt(want.slice(at, at + 2), 16)), `${t.id} ${head} paled`).toBeLessThanOrEqual(1);
      expect(contrast(got, g), `${t.id} ${head} paled`).toBeGreaterThanOrEqual(READABLE);
      expect(contrast(hex(seen[`${head}-new`]!), g), `${t.id} ${head}`).toBeGreaterThanOrEqual(READABLE);
      // And it is not the colour of the words around it.
      expect(got, `${t.id} ${head}`).not.toBe(hex(seen["words-old"]!));
    }
    expect(contrast(hex(seen["words-new"]!), g), `${t.id} words`).toBeGreaterThanOrEqual(READABLE);
    expect(contrast(hex(seen["words-old"]!), g), `${t.id} older words`).toBeGreaterThanOrEqual(READABLE);
  }
});

test("the red that crosses the screen between pages is Evil's red in the theme that is on", async ({ page, request }) => {
  await ensureConnected(request);
  await request.put("/api/look", { data: { chosen: "bone" } });
  await page.goto("/#/settings/look");
  await expect(page.getByRole("heading", { name: "Theme", exact: true })).toBeVisible();
  const wipe = await page.evaluate(() => {
    const slab = document.createElement("div");
    slab.className = "wipe";
    document.body.append(slab);
    const colour = getComputedStyle(slab).backgroundColor;
    slab.remove();
    return colour;
  });
  expect(hex(wipe)).toBe(theme("bone").evil);
});

test("you can make a theme of your own: the page shows it as you go, an unreadable one is refused, and a saved one can be changed and deleted", async ({ page, request }) => {
  await openLook(page, request, false);
  await page.getByRole("button", { name: "Make my own from this" }).click();
  const maker = page.getByRole("dialog", { name: "Make your own theme" });
  await expect(maker).toBeVisible();
  await expect(maker.getByLabel("What it is called")).toHaveValue("My Block letters");
  const save = maker.getByRole("button", { name: "Save it and use it" });

  await maker.getByLabel("What it is called").fill("Harbour");
  await maker.getByLabel("The ground: the page itself, as letters").fill("#0b1014");
  await maker.getByLabel("The words, at their strongest, as letters").fill("#d8e2ea");
  // The whole page is the sample, before anything is saved.
  await expect.poll(() => ground(page)).toBe("#0b1014");
  expect((await look(request)).own).toEqual([]);
  await expect(maker.getByLabel("How well it can be read")).toContainText("14.");

  // A colour for Evil that nobody could tell from the words.
  await maker.getByLabel("What Evil did, as letters").fill("#c9d2d8");
  await expect(maker.getByText("This can't be saved yet.")).toBeVisible();
  await expect(maker.getByText("Nobody could tell what Evil did.")).toBeVisible();
  await expect(save).toBeDisabled();
  await maker.getByLabel("What Evil did, as letters").fill("#ff6a55");
  await expect(maker.getByText("This can't be saved yet.")).toHaveCount(0);
  await expect(save).toBeEnabled();

  // Letters and the rest.
  await maker.getByLabel("The face of the words").selectOption("literata");
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain("Literata");
  await maker.getByText("Everything else: weights, room, lines and marks").click();
  await maker.getByLabel("Headings are written").selectOption("upper");
  await maker.getByLabel("The mark beside the line you write on").selectOption("§");
  await maker.getByLabel("What waits where you write").selectOption("under");
  // With no name it can't be kept.
  await maker.getByLabel("What it is called").fill("  ");
  await expect(save).toBeDisabled();
  await maker.getByLabel("What it is called").fill("Harbour");

  await save.click();
  await expect(maker).toHaveCount(0);
  const made = (await look(request)).own;
  expect(made).toHaveLength(1);
  expect(made[0]).toMatchObject({ name: "Harbour", ground: "#0b1014", evil: "#ff6a55", face: "literata", headCase: "upper", mark: "§", caret: "under" });
  expect((await look(request)).chosen).toBe(made[0]!.id);
  await expect(onPage(page)).toHaveAttribute("data-theme", made[0]!.id);
  await expect(item(page, "Harbour")).toContainText("on now");
  await expect(item(page, "Harbour")).toContainText("made here");
  await expect(list(page).locator(".look-item")).toHaveCount(13);
  expect(await ground(page)).toBe("#0b1014");

  // It is there after the page is loaded again, already in the page as it arrives.
  await page.reload();
  await expect(onPage(page)).toHaveAttribute("data-theme", made[0]!.id);
  expect(await ground(page)).toBe("#0b1014");
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain("Literata");

  // Changing it, and thinking better of a change.
  await item(page, "Harbour").getByRole("button", { name: "Change it" }).click();
  const changer = page.getByRole("dialog", { name: "Change Harbour" });
  await changer.getByLabel("The ground: the page itself, as letters").fill("#20080a");
  await expect.poll(() => ground(page)).toBe("#20080a");
  await changer.getByRole("button", { name: "Leave it" }).click();
  await throwAway(page);
  await expect(changer).toHaveCount(0);
  await expect.poll(() => ground(page)).toBe("#0b1014");
  expect((await look(request)).own[0]!.ground).toBe("#0b1014");

  await item(page, "Harbour").getByRole("button", { name: "Change it" }).click();
  await changer.getByLabel("What it is called").fill("Harbour at night");
  await changer.getByLabel("A line about it, if you like").fill("Blue-black, for the small hours.");
  await changer.getByRole("button", { name: "Save it and use it" }).click();
  await expect(item(page, "Harbour at night")).toContainText("Blue-black, for the small hours.");
  expect((await look(request)).own).toHaveLength(1);
  expect((await look(request)).own[0]!.id).toBe(made[0]!.id);

  // Deleting asks first, and Block letters comes back.
  await item(page, "Harbour at night").getByRole("button", { name: "Delete" }).click();
  const asking = page.getByRole("dialog", { name: "Delete Harbour at night?" });
  await expect(asking).toContainText("It is the one that is on, so Cerberus goes back to Block letters.");
  await asking.getByRole("button", { name: "Keep it" }).click();
  expect((await look(request)).own).toHaveLength(1);
  await item(page, "Harbour at night").getByRole("button", { name: "Delete" }).click();
  await asking.getByRole("button", { name: "Delete the theme" }).click();
  await expect(item(page, "Harbour at night")).toHaveCount(0);
  await expect(onPage(page)).toHaveAttribute("data-theme", "block");
  expect(await ground(page)).toBe("#050202");
  expect(await look(request)).toEqual({ chosen: "block", own: [] });
});

test("a theme can be saved as a file and brought in from one, and a file that is not a theme is refused in words", async ({ page, request }) => {
  await openLook(page, request);
  /** Where the look's own part of Settings says what happened. */
  const told = page.locator(".look");

  // Saved: any theme, the ones that ship included.
  const [download] = await Promise.all([page.waitForEvent("download"), item(page, "Vigil").getByRole("link", { name: "Save as a file" }).click()]);
  expect(download.suggestedFilename()).toBe("Vigil.cerberus-theme.json");
  const saved = JSON.parse(readFileSync((await download.path())!, "utf8")) as ReturnType<typeof toThemeFile>;
  expect(saved.cerberus).toBe("theme");
  expect(saved.theme).toEqual({ ...theme("vigil"), id: undefined });

  // Brought in: the same file, changed by whoever it was sent to.
  const file = (name: string, text: string) => ({ name, mimeType: "application/json", buffer: Buffer.from(text, "utf8") });
  const friends = { ...saved, theme: { ...saved.theme, name: "From a friend", about: "Vigil, but warmer.", ground: "#140c0a" } };
  await page.getByLabel("Choose a theme file").setInputFiles(file("From-a-friend.cerberus-theme.json", JSON.stringify(friends)));
  await expect(told.getByRole("status")).toHaveText(/From a friend is in the list\. Pick it to use it\./);
  await expect(item(page, "From a friend")).toContainText("made here");
  // In the list, not yet on.
  expect((await look(request)).chosen).toBe("block");
  await pick(page, "From a friend").click();
  await expect.poll(() => ground(page)).toBe("#140c0a");
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain("EB Garamond");
  await expect.poll(async () => (await look(request)).chosen).toMatch(/^own-/);

  // The same file twice is two themes, told apart by name.
  await page.getByLabel("Choose a theme file").setInputFiles(file("again.json", JSON.stringify(friends)));
  await expect(item(page, "From a friend 2")).toBeVisible();

  // Not a theme at all.
  await page.getByLabel("Choose a theme file").setInputFiles(file("world.json", JSON.stringify({ name: "A world", people: [] })));
  await expect(told.getByRole("alert")).toContainText("That file is not a Cerberus theme.");
  await told.getByRole("alert").getByRole("button", { name: "Dismiss" }).click();
  // A theme nobody could read.
  await page.getByLabel("Choose a theme file").setInputFiles(file("dim.json", JSON.stringify({ cerberus: "theme", version: 1, theme: { name: "Dim", ground: "#000000", ink: "#2a2a2a" } })));
  await expect(told.getByRole("alert")).toContainText("That theme can't be used as it is. The newest words stand off the ground by");
  await told.getByRole("alert").getByRole("button", { name: "Dismiss" }).click();
  // A file that tries to carry more than colours and sizes: it is taken, and what it tried is gone.
  const sly = {
    cerberus: "theme",
    version: 1,
    theme: { name: "Sly", ground: "#000000", ink: "#ffffff", face: 'device:x"; } body { display: none } /*', mark: "<img src=x onerror=alert(1)>", size: "17px; } * { display: none" },
  };
  await page.getByLabel("Choose a theme file").setInputFiles(file("sly.json", JSON.stringify(sly)));
  await expect(item(page, "Sly")).toBeVisible();
  await pick(page, "Sly").click();
  await expect.poll(async () => (await look(request)).own.find((o) => o.name === "Sly")?.id === (await look(request)).chosen).toBe(true);
  await expect(page.getByRole("heading", { name: "Theme", exact: true })).toBeVisible();
  const sure = (await look(request)).own.find((o) => o.name === "Sly")!;
  expect(sure.face).toBe("instrument");
  expect(sure.mark).toBe("›");
  expect(sure.size).toBe(17);
  expect((await look(request)).own.map((o) => o.name)).toEqual(["From a friend", "From a friend 2", "Sly"]);
});

test("on a phone the themes can be picked and made, and nothing runs off the side", async ({ browser, request }) => {
  await ensureConnected(request);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL: "http://localhost:42171" });
  const page = await context.newPage();
  const fits = async (): Promise<void> => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  };
  await page.goto("/#/settings/look");
  await expect(page.getByRole("heading", { name: "Theme", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Show all \d+ themes$/ }).click();
  await expect(list(page).locator(".look-item")).toHaveCount(12);
  await fits();

  for (const name of ["Teletype", "Concrete", "Vigil", "Narrow", "Carbon"]) {
    await pick(page, name).tap();
    await expect(onPage(page)).toHaveAttribute("data-theme", name.toLowerCase());
    await page.evaluate(() => document.fonts.ready);
    await fits();
  }

  await item(page, "Carbon").getByRole("button", { name: "Make my own from this" }).tap();
  const maker = page.getByRole("dialog", { name: "Make your own theme" });
  await expect(maker).toBeVisible();
  await maker.getByText("Everything else: weights, room, lines and marks").tap();
  await maker.getByLabel("What it is called").fill("Pocket");
  // Nothing in the form is wider than the phone.
  const widest = await maker.evaluate((el) => Math.max(...[...el.querySelectorAll("input, select, label, .look-sample")].map((x) => x.getBoundingClientRect().right)));
  expect(widest).toBeLessThanOrEqual(390);
  await maker.getByRole("button", { name: "Save it and use it" }).tap();
  await expect(maker).toHaveCount(0);
  await expect(item(page, "Pocket")).toContainText("on now");
  await fits();
  await context.close();
});

test("another device playing from the same PC arrives in the look that was chosen", async ({ page, browser, request }) => {
  await openLook(page, request);
  await pick(page, "Iron").click();
  await expect.poll(async () => (await look(request)).chosen).toBe("iron");

  const other = await browser.newContext({ baseURL: "http://localhost:42171" });
  const second = await other.newPage();
  await second.goto("/#/settings/look");
  await expect(second.locator("html")).toHaveAttribute("data-theme", "iron");
  expect(await ground(second)).toBe(theme("iron").ground);
  await expect(second.getByRole("heading", { name: "Theme", exact: true })).toBeVisible();
  await expect(second.getByRole("list", { name: "Themes" }).locator(".look-item")).toContainText("Iron");
  await other.close();
});
