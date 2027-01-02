// What a new player meets first: three steps, a guide, and a world to begin in.
//
// The other browser tests share one server that starts without it, with the
// tests' own street already there. The first launch only ever shows on a
// copy that has never had a world, so each test of it here starts a copy of
// its own, in a folder of its own, and stops it afterwards.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import type { AppState, WorldDetail, WorldSummary } from "../../src/shared/types.ts";
import { freePair } from "../helpers/free-ports.ts";
import { chapter, elseList, finished, json, openElse, openStory, replies, worldWord } from "./helpers.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
let nextPort = 42181;

interface Copy {
  base: string;
  data: string;
  stop(): Promise<void>;
}

/** Start a Cerberus of its own. `data` left out is a folder nobody has used; `welcome` false starts it without the first launch. */
async function startCopy(opts: { data?: string; welcome?: boolean } = {}): Promise<Copy> {
  const port = await freePair(nextPort);
  nextPort = port + 2;
  const data = opts.data ?? mkdtempSync(join(tmpdir(), "cerberus-first-"));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  delete env.CERBERUS_WELCOME;
  const child: ChildProcess = spawn(process.execPath, [join(root, "dist/server/main.js")], {
    cwd: root,
    env: {
      ...env,
      CERBERUS_DATA: data,
      CERBERUS_PORT: String(port),
      CERBERUS_OUTSIDE_PORT: String(port + 1),
      CERBERUS_STANDIN_DELAY_MS: "8",
      CERBERUS_HEADS: "off",
      CERBERUS_CLOUDFLARED: join(root, "tests/fixtures/standin-cloudflared.mjs"),
      ...(opts.welcome === false ? { CERBERUS_WELCOME: "off" } : {}),
    },
    stdio: "ignore",
  });
  const gone = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  const base = `http://localhost:${port}`;
  const until = Date.now() + 20_000;
  for (;;) {
    try {
      if ((await fetch(`${base}/api/state`)).ok) break;
    } catch {
      // Not up yet.
    }
    if (Date.now() > until) {
      child.kill();
      throw new Error("The test's own Cerberus did not start.");
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    base,
    data,
    async stop() {
      child.kill();
      await gone;
    },
  };
}

const state = async (copy: Copy): Promise<AppState> => (await (await fetch(`${copy.base}/api/state`)).json()) as AppState;
const worldsOf = async (copy: Copy): Promise<WorldSummary[]> => ((await (await fetch(`${copy.base}/api/worlds`)).json()) as { worlds: WorldSummary[] }).worlds;

/** The page is no wider than the screen: nothing has to be scrolled sideways to be read. */
async function fits(page: Page): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
}

let copy: Copy | undefined;
test.afterEach(async () => {
  await copy?.stop();
  copy = undefined;
});

test.describe("the first launch", () => {
  test("meets a new player with three steps and ends in the first story of the world they picked", async ({ page }) => {
    copy = await startCopy();
    expect((await state(copy)).firstLaunch).toBe(true);
    expect(await worldsOf(copy)).toEqual([]);

    // 1. An AI. Nothing of the ordinary app is around it: no list of worlds, no index of words.
    await page.goto(copy.base);
    await expect(page.getByRole("heading", { name: "An AI to tell the story" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Worlds" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "1. An AI" })).toHaveAttribute("aria-current", "step");
    await expect(page.getByRole("button", { name: "Go on without one" })).toBeVisible();

    await page.getByRole("button", { name: /The stand-in/ }).click();
    await page.getByRole("button", { name: "Test it" }).click();
    await expect(page.getByText(/It answered in/)).toBeVisible();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Connected: Stand-in.")).toBeVisible();

    // 2. A look. The page changes the moment one is picked, and the PC remembers it.
    await page.getByRole("button", { name: "Next: a look" }).click();
    await expect(page.getByRole("heading", { name: "A look" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Themes" }).getByRole("button")).toHaveCount(12);
    const ground = (): Promise<string> => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ground").trim());
    const before = await ground();
    await page.getByRole("button", { name: /^Bone\./ }).click();
    await expect(page.getByRole("button", { name: /^Bone\./ })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(ground).not.toBe(before);
    await expect.poll(async () => (await state(copy!)).look.chosen).toBe("bone");

    // 3. A world. Two come with Cerberus; one with secrets offers to keep them, and does unless told otherwise.
    await page.getByRole("button", { name: "Next: a world" }).click();
    await expect(page.getByRole("heading", { name: "A world to begin in" })).toBeVisible();
    const starters = page.getByRole("list", { name: "Worlds that come with Cerberus" });
    await expect(starters.getByRole("listitem")).toHaveCount(2);
    await starters.getByRole("button", { name: /Halfway/ }).click();
    await expect(page.getByRole("checkbox", { name: "Keep its secrets from me" })).toBeChecked();
    await page.getByRole("button", { name: "Begin in Halfway" }).click();

    // The world's own page, in the look that was picked, saying what it keeps and showing none of it.
    await expect(page.getByRole("heading", { name: "Halfway", level: 1 })).toBeVisible();
    await expect(page.getByText("This world keeps 4 plots, 3 things people hide and 4 pieces of talk sealed.")).toBeVisible();
    expect(await ground()).not.toBe(before);
    await expect.poll(async () => (await state(copy!)).firstLaunch).toBe(false);
    await chapter(page, "Plots");
    await expect(page.getByText("No plots that this page can show.")).toBeVisible();
    await expect(page.getByText("This world keeps 4 plots sealed.")).toBeVisible();
    // Her Knife is on her own page.
    await chapter(page, "Characters");
    await page.locator('[data-person-row="Mirelle Sato"] .person-open').click();
    const mirelle = page.getByRole("dialog", { name: "Mirelle Sato", exact: true });
    await mirelle.getByRole("tab", { name: "Secrets" }).click();
    await expect(mirelle.getByRole("heading", { name: "Knives", exact: true })).toBeVisible();
    // Knives are never sealed. One that would give a secret away is worded so that it does not.
    await expect(page.getByText("Is eleven months from her pension, and cannot afford one mark against her name before then.")).toBeVisible();
    await expect(page.getByText("the very fund the Line has been topping up", { exact: false })).toHaveCount(0);

    // And its first story begins as it is offered.
    await mirelle.getByRole("button", { name: "Close" }).first().click();
    await worldWord(page, "Stories");
    await page.getByRole("button", { name: "Start the first story" }).click();
    await expect(page.getByLabel("Title")).toHaveValue("The quiet car");
    await expect(page.getByLabel("Who you play")).toContainText("Tam Okoro");
    await page.getByRole("button", { name: "Begin" }).click();
    await finished(page);
    await expect(replies(page)).toHaveCount(1);

    // The first launch is over for good: the front page is the list of worlds, now and after a reload.
    await page.goto(`${copy.base}/#/`);
    await expect(page.getByRole("heading", { name: "Worlds" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Halfway/ })).toBeVisible();
    await page.goto(`${copy.base}/#/welcome/look`);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Worlds" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "A look" })).toHaveCount(0);
  });

  test("shows a world's secrets when asked to: any step can be gone to, and nothing has to be connected first", async ({ page }) => {
    copy = await startCopy();
    await page.goto(`${copy.base}/#/welcome/world`);
    await expect(page.getByRole("heading", { name: "A world to begin in" })).toBeVisible();
    await page.getByRole("button", { name: /Greywether/ }).click();
    await page.getByRole("checkbox", { name: "Keep its secrets from me" }).uncheck();
    await expect(page.getByText("Everything is on the world's pages", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Begin in Greywether" }).click();

    await expect(page.getByRole("heading", { name: "Greywether", level: 1 })).toBeVisible();
    await expect(page.getByText(/This world keeps/)).toHaveCount(0);
    // No AI was connected on the way, and the world's page says so.
    await expect(page.getByText("No AI is connected yet", { exact: false })).toBeVisible();
    await chapter(page, "Plots");
    for (const title of ["The wardenship", "The last caravan", "The folded fleeces", "The Duke's levy"]) await expect(page.getByText(title, { exact: true })).toBeVisible();
    await chapter(page, "Rumours");
    await expect(page.getByText("Nothing is going round yet.")).toHaveCount(0);
    expect((await state(copy)).firstLaunch).toBe(false);
  });

  test("can be gone through backwards, and skipped: the list of worlds is then empty, and nothing was made", async ({ page }) => {
    copy = await startCopy();
    await page.goto(copy.base);
    await page.getByRole("button", { name: "Go on without one" }).click();
    await expect(page.getByRole("heading", { name: "A look" })).toBeVisible();
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByRole("heading", { name: "An AI to tell the story" })).toBeVisible();
    await page.getByRole("link", { name: "3. A world" }).click();
    await expect(page.getByRole("heading", { name: "A world to begin in" })).toBeVisible();

    await page.getByRole("button", { name: "Skip all of this" }).click();
    await expect(page.getByRole("heading", { name: "Worlds" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "First, connect an AI to write the story" })).toBeVisible();
    await expect(page.getByRole("button", { name: "New world" })).toBeVisible();
    expect(await worldsOf(copy)).toEqual([]);
    expect((await state(copy)).firstLaunch).toBe(false);
  });

  test("lets a new player begin with an empty world of their own", async ({ page }) => {
    copy = await startCopy();
    await page.goto(`${copy.base}/#/welcome/world`);
    await page.getByRole("button", { name: "A world of my own" }).click();
    const dialog = page.getByRole("dialog", { name: "A new world" });
    // The ready-made ones are on the page behind it, so the dialog does not offer them again.
    await expect(dialog.getByRole("button", { name: "Use a ready-made world instead" })).toHaveCount(0);
    await dialog.getByLabel("Name").fill("The Salt Road");
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("heading", { name: "The Salt Road", level: 1 })).toBeVisible();
    await expect.poll(async () => (await state(copy!)).firstLaunch).toBe(false);
    expect((await worldsOf(copy)).map((w) => w.name)).toEqual(["The Salt Road"]);
  });

  test("leads to the guide and back without losing its place", async ({ page }) => {
    copy = await startCopy();
    await page.goto(`${copy.base}/#/welcome/look`);
    await page.getByRole("link", { name: "What Cerberus does, in plain words" }).click();
    await expect(page.getByRole("heading", { name: "The guide" })).toBeVisible();
    await page.getByRole("link", { name: /The short version/ }).click();
    await expect(page.getByRole("heading", { name: "The short version" })).toBeVisible();
    // "Worlds" in the index is where the first launch stands, for as long as it waits.
    await page.getByRole("link", { name: "Worlds", exact: true }).click();
    await expect(page.getByRole("heading", { name: "An AI to tell the story" })).toBeVisible();
  });

  test("fits a phone, every step of it", async ({ page }) => {
    copy = await startCopy();
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [step, heading] of [["", "An AI to tell the story"], ["/look", "A look"], ["/world", "A world to begin in"]] as const) {
      await page.goto(`${copy.base}/#/welcome${step}`);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await fits(page);
    }
    await page.getByRole("button", { name: /Greywether/ }).click();
    await expect(page.getByRole("button", { name: "Begin in Greywether" })).toBeVisible();
    await fits(page);
  });

  test("is never shown to someone who already has worlds", async ({ page }) => {
    // A copy from before there was a first launch: it has its world and nothing written down about any welcome.
    const old = await startCopy({ welcome: false });
    expect((await fetch(`${old.base}/api/worlds`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "An old world", premise: "", style: "" }) })).ok).toBe(true);
    expect((await worldsOf(old)).map((w) => w.name)).toEqual(["An old world"]);
    await old.stop();

    // The same folder, opened by a Cerberus that has the first launch.
    copy = await startCopy({ data: old.data });
    expect((await state(copy)).firstLaunch).toBe(false);
    await page.goto(`${copy.base}/#/`);
    await expect(page.getByRole("heading", { name: "Worlds" })).toBeVisible();
    await expect(page.getByRole("link", { name: /An old world/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "An AI to tell the story" })).toHaveCount(0);
    // Even its address leads to the list of worlds.
    await page.goto(`${copy.base}/#/welcome/world`);
    await expect(page.getByRole("heading", { name: "Worlds" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "A world to begin in" })).toHaveCount(0);
    expect((await worldsOf(copy)).map((w) => w.name)).toEqual(["An old world"]);
  });
});

// From here on: the shared server, as every other browser test uses it.

test.describe("the guide", () => {
  test("is one word away from the front page, and reads chapter to chapter", async ({ page }) => {
    await page.goto("/#/");
    await page.getByRole("navigation", { name: "Cerberus" }).getByRole("link", { name: "Guide" }).click();
    await expect(page.getByRole("heading", { name: "The guide" })).toBeVisible();
    for (const group of ["Begin here", "What the app keeps for you", "Characters", "The other two heads", "A world that moves", "Making it yours", "Keeping it"]) {
      await expect(page.getByRole("heading", { name: group, exact: true })).toBeVisible();
    }

    await page.getByRole("link", { name: /^The two heads/ }).click();
    await expect(page.getByRole("heading", { name: "The two heads", level: 1 })).toBeVisible();
    await expect(page).toHaveTitle("The two heads, the guide, Cerberus");
    await expect(page.getByText("Where it is")).toBeVisible();
    // A way to another chapter, inside the words.
    await page.getByRole("main").getByRole("link", { name: "Knives and chance cards" }).first().click();
    await expect(page.getByRole("heading", { name: "Knives and chance cards", level: 1 })).toBeVisible();
    // And chapter to chapter, at the foot.
    await page.getByRole("navigation", { name: "Other chapters" }).getByRole("link", { name: /Before/ }).click();
    await expect(page.getByRole("heading", { name: "The two heads", level: 1 })).toBeVisible();
    await page.getByRole("navigation", { name: "Other chapters" }).getByRole("link", { name: /All of it/ }).click();
    await expect(page.getByRole("heading", { name: "The guide" })).toBeVisible();

    // A chapter that does not exist says so and still offers the rest.
    await page.goto("/#/guide/nothing-here");
    await expect(page.getByText("There is no chapter of that name.", { exact: false })).toBeVisible();
    await expect(page.getByRole("link", { name: /The short version/ })).toBeVisible();
  });

  test("opens from inside a story and leads back to it", async ({ page, request }) => {
    const story = await openStory(page, request);
    await openElse(page, "Who is here");
    await elseList(page).getByRole("link", { name: "Guide", exact: true }).click();
    await expect(page.getByRole("heading", { name: "The guide" })).toBeVisible();
    await page.getByRole("link", { name: /The story screen/ }).click();
    await expect(page.getByRole("heading", { name: "The story screen" })).toBeVisible();
    await page.getByRole("navigation", { name: "Cerberus" }).getByRole("link", { name: "Back to the story" }).click();
    await finished(page);
    await expect(page).toHaveURL(new RegExp(`#/world/${story.worldId}/story/${story.storyId}$`));
  });

  test("fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#/guide");
    await expect(page.getByRole("heading", { name: "The guide" })).toBeVisible();
    await fits(page);
    await page.goto("/#/guide/secrets");
    await expect(page.getByRole("heading", { name: "What people hide" })).toBeVisible();
    await fits(page);
  });
});

test.describe("a new world, where there are worlds already", () => {
  test("offers the three ready-made worlds from the New world dialog", async ({ page, request }) => {
    await page.goto("/#/");
    await page.getByRole("button", { name: "New world" }).click();
    await page.getByRole("button", { name: "Use a ready-made world instead" }).click();
    const dialog = page.getByRole("dialog", { name: "A ready-made world" });
    await expect(dialog.getByRole("list", { name: "Worlds that come with Cerberus" }).getByRole("listitem")).toHaveCount(2);
    await dialog.getByRole("button", { name: /Greywether/ }).click();
    await dialog.getByRole("button", { name: "Begin in Greywether" }).click();
    await expect(page.getByRole("heading", { name: "Greywether", level: 1 })).toBeVisible();
    const worldId = /#\/world\/([^/]+)/.exec(page.url())![1]!;
    const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
    expect(world.kept).toEqual({ plots: 4, hidden: 3, talk: 4 });
    expect(world.people).toHaveLength(8);
  });
});
