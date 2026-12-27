import { devices, expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { VoicesView } from "../../src/shared/voice.ts";
import { ensureConnected, finished, json, newStory, openStory, replies } from "./helpers.ts";

// What pressing play shows. A press is always answered where it was made, at
// the button: it gives under the finger, a ring turns while the voice is on
// its way, and what the press came to is said at the top of the line. The
// lines here are longer than a phone's screen on purpose: the foot of such a
// line, and the foot of the story, are out of sight when play is pressed.
//
// The voice is the pretend one, which hums and asks no service anything, and
// the voice that fails is an address on this machine where nothing listens.
// No test reaches a real voice service or costs a thing.

const rows = (page: Page) => replies(page).first().locator(".beat");
const play = (row: Locator) => row.getByRole("button", { name: "Listen from here" });
const stop = (row: Locator) => row.getByRole("button", { name: "Stop reading aloud" });
const atFoot = (page: Page) => page.locator(".listen-notice");

/** A telling of several paragraphs, far longer than a phone's screen, and then someone speaking. */
const LONG =
  Array.from({ length: 9 }, (_, i) => `The rain keeps on against the kitchen window, and this is paragraph ${i + 1} of a telling that runs on past the foot of a phone's screen.`).join("\n\n") +
  '\n\n[Nine Coins] "You\'re late."';

/** The pretend voice, the Narrator's voice on it, and the switch. */
async function voicesOn(request: APIRequestContext): Promise<void> {
  const made = await json<VoicesView>(await request.post("/api/voices/services", { data: { name: "Hum", kind: "pretend", baseUrl: "", apiKey: "", model: "" } }));
  await json(await request.put("/api/voices", { data: { enabled: true, narrator: { service: made.services.at(-1)!.id, voice: "low", label: "Low hum" } } }));
}

/** A voice program that is not running: the Narrator's voice is on it, and nothing answers at its address. */
async function voiceThatFails(request: APIRequestContext): Promise<void> {
  const made = await json<VoicesView>(await request.post("/api/voices/services", { data: { name: "Kitchen voice", kind: "openai", baseUrl: "http://127.0.0.1:9", apiKey: "", model: "" } }));
  await json(await request.put("/api/voices", { data: { enabled: true, narrator: { service: made.services.at(-1)!.id, voice: "alloy", label: "Alloy" } } }));
}

/** Writes words of our own in place of the story's opening reply, without the screen, once the narrator has finished it. */
async function rewrite(request: APIRequestContext, story: { worldId: string; storyId: number }, text: string): Promise<void> {
  const base = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  await expect
    .poll(async () => {
      const state = await json<{ messages: { id: number; role: string }[] }>(await request.get(base));
      const reply = state.messages.find((m) => m.role === "narrator");
      return reply ? (await request.put(`${base}/messages/${reply.id}`, { data: { text } })).status() : 0;
    })
    .toBe(200);
}

/** A story whose one reply is the long telling, opened at its top. */
async function longStory(page: Page, request: APIRequestContext): Promise<void> {
  await ensureConnected(request);
  const story = await newStory(request);
  await rewrite(request, story, LONG);
  await page.goto(story.url);
  await finished(page);
  await page.locator(".story").evaluate((el) => el.scrollTo(0, 0));
  await expect(play(rows(page).first())).toBeInViewport();
}

/** True when all of it is on the screen. */
const wholeInView = (el: Locator): Promise<boolean> =>
  el.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= window.innerHeight && box.height > 0;
  });

/** How far below the top of the button it begins: said beside the button means a finger's width, not a screen. */
async function below(el: Locator, button: Locator): Promise<number> {
  return (await el.boundingBox())!.y - (await button.boundingBox())!.y;
}

test.afterEach(async ({ request }) => {
  // Back to how a new install has it: off, no voice, no voice service.
  const view = await json<VoicesView>(await request.put("/api/voices", { data: { enabled: false, narrator: null, speed: 1, auto: false, autoLimit: 20_000, readOn: false } }));
  for (const s of view.services) await json(await request.delete(`/api/voices/services/${s.id}`));
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a tap shows on the button itself, for long enough to be seen", async ({ page, request }) => {
    await longStory(page, request);
    const button = play(rows(page).first());
    await expect(button).not.toHaveAttribute("data-down");
    // What the button looks like at rest, and pressed.
    const look = (): Promise<{ fill: string; size: string }> =>
      button.locator("svg").evaluate((svg) => ({ fill: getComputedStyle(svg).backgroundColor, size: getComputedStyle(svg).transform }));
    const rest = await look();

    await page.evaluate(() => {
      // Every look the button has from now on, as it changes.
      const seen: boolean[] = [];
      (window as unknown as { downs: boolean[] }).downs = seen;
      const el = document.querySelector(".listen")!;
      new MutationObserver(() => seen.push(el.hasAttribute("data-down"))).observe(el, { attributes: true, attributeFilter: ["data-down"] });
    });
    const tapped = Date.now();
    await button.tap();
    await expect(button).toHaveAttribute("data-down", "");
    // Pressed, it is filled where it was hollow, and smaller.
    await expect.poll(async () => (await look()).fill).not.toBe(rest.fill);
    await expect.poll(async () => (await look()).size).toContain("0.86");
    // The finger was down for no time at all; the press still shows for a moment, and then lets go.
    await expect(button).not.toHaveAttribute("data-down");
    expect(Date.now() - tapped).toBeGreaterThanOrEqual(150);
    expect(await page.evaluate(() => (window as unknown as { downs: boolean[] }).downs)).toEqual([true, false]);
    await expect.poll(async () => (await look()).fill).toBe(rest.fill);
  });

  test("with voices off, what is missing is said beside the button, in sight, however long the line is", async ({ page, request }) => {
    await longStory(page, request);
    const row = rows(page).first();
    const sent: string[] = [];
    page.on("request", (req) => {
      if (/\/speak$/.test(new URL(req.url()).pathname)) sent.push(req.url());
    });
    // The line is taller than the screen: its foot, where this used to be said, cannot be seen from its top.
    expect((await row.boundingBox())!.height).toBeGreaterThan(844);

    await play(row).tap();
    const said = row.locator(".listen-missing");
    await expect(said).toHaveText("Reading aloud is not switched on yet. Set up a voice");
    expect(await wholeInView(said)).toBe(true);
    expect(await below(said, play(row))).toBeLessThan(60);
    // It stands before the line's own words, not after them.
    expect(await row.evaluate((el) => el.firstElementChild?.classList.contains("listen-missing"))).toBe(true);
    // Its words keep clear of the button, and nothing is pushed sideways.
    const box = (await said.boundingBox())!;
    const text = await said.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().right;
    });
    expect(text).toBeLessThanOrEqual((await play(row).boundingBox())!.x + 1);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(said.getByRole("link", { name: "Set up a voice" })).toHaveAttribute("href", /\/settings\/voices$/);

    // A second tap takes it away again. Nothing was asked of anything.
    await play(row).tap();
    await expect(said).toHaveCount(0);
    expect(sent).toEqual([]);
  });

  test("while the voice is on its way a ring turns round the button, until the first sound of it", async ({ page, request }) => {
    await voicesOn(request);
    await longStory(page, request);
    const row = rows(page).first();
    // A voice service takes its time: every line comes most of a second after it is asked for.
    await page.route("**/speak", async (route) => {
      await new Promise((r) => setTimeout(r, 700));
      await route.continue();
    });
    await page.evaluate(() => {
      // How the button stood each time that changed: waiting, being heard, or neither.
      const seen: string[] = [];
      (window as unknown as { stood: string[] }).stood = seen;
      const el = document.querySelector(".listen")!;
      const look = (): void => {
        const now = el.hasAttribute("data-wait") ? "wait" : el.hasAttribute("data-on") ? "on" : "rest";
        if (seen.at(-1) !== now) seen.push(now);
      };
      new MutationObserver(look).observe(el, { attributes: true, attributeFilter: ["data-wait", "data-on"] });
      look();
    });

    await play(row).tap();
    const button = stop(row);
    await expect(button).toHaveAttribute("data-wait", "");
    await expect(button).toHaveAttribute("aria-busy", "true");
    await expect(button).toHaveAttribute("title", "Getting the voice. Press to stop.");
    // The ring is drawn round the button and turns. The line is lit from the press on, not from the first sound.
    const ring = (): Promise<{ turns: string; drawn: string }> =>
      button.evaluate((el) => {
        const after = getComputedStyle(el, "::after");
        return { turns: after.animationName, drawn: after.content };
      });
    expect(await ring()).toEqual({ turns: "listen-wait", drawn: '""' });
    await expect(row).toHaveAttribute("data-speaking", "");

    // The sound comes: the ring goes and the stop button stays. The next paragraph is late too, so the ring comes back for it.
    await expect.poll(() => page.evaluate(() => (window as unknown as { stood: string[] }).stood.slice(0, 4))).toEqual(["rest", "wait", "on", "wait"]);
    await expect(button).not.toHaveAttribute("data-wait");
    expect((await ring()).drawn).toBe("none");

    // A press while it waits stops it at once, and nothing more is asked for.
    await expect(button).toHaveAttribute("data-wait", "");
    await button.tap();
    await expect(play(row)).toBeVisible();
    await expect(row).not.toHaveAttribute("data-speaking");
    await expect(play(row)).not.toHaveAttribute("aria-busy");
  });

  test("with less motion asked for, the ring stands still and still shows", async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await voicesOn(request);
    await longStory(page, request);
    const row = rows(page).first();
    await page.route("**/speak", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await play(row).tap();
    const button = stop(row);
    await expect(button).toHaveAttribute("data-wait", "");
    expect(
      await button.evaluate((el) => {
        const after = getComputedStyle(el, "::after");
        return { turns: after.animationName, line: after.borderTopStyle, drawn: after.content };
      }),
    ).toEqual({ turns: "none", line: "dotted", drawn: '""' });
    await button.tap();
  });

  test("when the voice lets the line down, why is said beside the button, and not out of sight at the story's foot", async ({ page, request }) => {
    await voiceThatFails(request);
    await longStory(page, request);
    const row = rows(page).first();
    const asked: string[] = [];
    page.on("request", (req) => {
      if (/\/speak$/.test(new URL(req.url()).pathname)) asked.push(req.url());
    });

    await play(row).tap();
    const said = row.getByRole("alert");
    await expect(said).toContainText("Couldn't reach Kitchen voice: nothing answered at http://127.0.0.1:9. If it is a program on this PC, check that it is running.");
    expect(await wholeInView(said)).toBe(true);
    expect(await below(said, play(row))).toBeLessThan(60);
    // It is said once: here, and not at the foot of the story as well.
    await expect(atFoot(page)).toHaveCount(0);
    // The button is back to play, and the story is not left dimmed.
    await expect(play(row)).toBeVisible();
    await expect(page.locator(".transcript-inner")).not.toHaveAttribute("data-speaking");

    // Dismiss takes it away, without the page being moved by the press.
    const before = await page.locator(".story").evaluate((el) => el.scrollTop);
    await said.getByRole("button", { name: "Dismiss" }).tap();
    await expect(row.getByRole("alert")).toHaveCount(0);
    expect(await page.locator(".story").evaluate((el) => el.scrollTop)).toBe(before);

    // Pressing play again asks again, once, and says again what came of it.
    await play(row).tap();
    await expect(row.getByRole("alert")).toContainText("Couldn't reach Kitchen voice");
    expect(asked).toHaveLength(2);

    // The sentence belongs to this line of this story: it does not follow to another page and back.
    await page.goto("/#/settings/voices");
    await expect(page.getByRole("heading", { name: "Voices", exact: true })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("a reading that ends on a line that has left the screen says why at the foot of the story", async ({ page, request }) => {
    await voicesOn(request);
    await longStory(page, request);
    const row = rows(page).first();
    // The first paragraph is read. The second is let down, a moment later.
    let count = 0;
    await page.route("**/speak", async (route) => {
      count += 1;
      if (count === 1) return route.continue();
      await new Promise((r) => setTimeout(r, 900));
      await route.fulfill({ status: 424, contentType: "application/json", body: JSON.stringify({ error: "Hum is having trouble on its side. Try again in a moment." }) });
    });

    await play(row).tap();
    await expect(row).toHaveAttribute("data-speaking", "");
    // Meanwhile the reader has gone on down the story, to its newest words.
    await page.locator(".story").evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(atFoot(page)).toContainText("Hum is having trouble on its side. Try again in a moment.");
    expect(await wholeInView(atFoot(page))).toBe(true);
    // Said once: not at the top of the line as well, for whoever scrolls back up.
    await expect(row.getByRole("alert")).toHaveCount(0);
    await atFoot(page).getByRole("button", { name: "Dismiss" }).tap();
    await expect(atFoot(page)).toHaveCount(0);
  });
});

test("with a mouse the button gives while it is held down, and the line being read still says why it ended", async ({ page, request }) => {
  await voiceThatFails(request);
  await openStory(page, request);
  const row = rows(page).first();
  await row.hover();
  const button = play(row);
  const box = (await button.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(button).toHaveAttribute("data-down", "");
  await expect.poll(() => button.locator("svg").evaluate((svg) => getComputedStyle(svg).transform)).toContain("0.86");
  await page.mouse.up();
  await expect(row.getByRole("alert")).toContainText("Couldn't reach Kitchen voice");
  await expect(atFoot(page)).toHaveCount(0);
  await expect(button).not.toHaveAttribute("data-down");
});

test.describe("through the phone link", () => {
  const OUTSIDE = "http://localhost:42172";
  const PASSWORD = "gravel-otter-seventeen-lamps";

  test.beforeAll(async ({ request }) => {
    await json(await request.put("/api/remote/password", { data: { password: PASSWORD } }));
    await json(await request.post("/api/remote/on", { data: {} }));
  });

  test.afterAll(async ({ request }) => {
    await request.post("/api/remote/off", { data: {} });
  });

  /** A phone, signed in at the door for other devices, with the long story open at its top. */
  async function phone(browser: import("@playwright/test").Browser, request: APIRequestContext): Promise<Page> {
    await ensureConnected(request);
    const story = await newStory(request);
    await rewrite(request, story, LONG);
    const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: OUTSIDE });
    const page = await context.newPage();
    await page.goto("/");
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).tap();
    await expect(page.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();
    await page.evaluate((to) => (window.location.hash = to), story.url.replace(/^\//, ""));
    await finished(page);
    await page.locator(".story").evaluate((el) => el.scrollTo(0, 0));
    return page;
  }

  test("play reads on a phone that came in by the link, a paragraph at a time", async ({ browser, request }) => {
    await voicesOn(request);
    const page = await phone(browser, request);
    const row = rows(page).first();
    const answers: number[] = [];
    page.on("response", (res) => {
      if (/\/speak$/.test(new URL(res.url()).pathname)) answers.push(res.status());
    });
    await play(row).tap();
    await expect(row).toHaveAttribute("data-speaking", "");
    await expect(stop(row)).toBeVisible();
    // The hum of the first paragraphs came back from the PC as sound.
    await expect.poll(() => answers.length).toBeGreaterThanOrEqual(2);
    expect(answers.every((status) => status === 200)).toBe(true);
    await stop(row).tap();
    await expect(play(row)).toBeVisible();
    await page.context().close();
  });

  test("a voice program that is not running is said beside the button, without its address", async ({ browser, request }) => {
    await voiceThatFails(request);
    const page = await phone(browser, request);
    const row = rows(page).first();
    await play(row).tap();
    const said = row.getByRole("alert");
    await expect(said).toContainText("Couldn't reach Kitchen voice: nothing answered at its address. If it is a program on the PC Cerberus runs on, check there that it is running.");
    expect(await wholeInView(said)).toBe(true);
    // Where the voice program is stays at the PC.
    expect(await page.content()).not.toContain("127.0.0.1");
    await page.context().close();
  });
});
