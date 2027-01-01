import { expect, test, type Page } from "@playwright/test";
import { THEMES } from "../../src/shared/theme-list.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { WIPE_COVER_MS, WIPE_REVEAL_MS } from "../../src/web/wipe.ts";
import { editLast, composer, elseList, ensureConnected, finished, json, newStory, openStory, replies, say, drawnAs } from "./helpers.ts";

// The story is laid out in rows, each speaker's picture beside what they say,
// and red crosses the screen whenever you go to another page.

/** A real picture, as small as one can be made: 8 by 10 of one colour, as a PNG. */
const PICTURE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAKCAIAAAAGpYjXAAAAFElEQVR4nGOcVhHFgA0wYRUdRhIAZ8kBfLWLoYkAAAAASUVORK5CYII=", "base64");

const storyAt = (s: { worldId: string; storyId: number }): string => `/#/world/${s.worldId}/story/${s.storyId}`;

/** The newest row in which that person speaks. */
const saidBy = (page: Page, name: string) => page.locator(`.beat-say[data-speaker="${name}"]`).last();

async function openPerson(page: Page, worldId: string, name: string) {
  await page.goto(`/#/world/${worldId}/people`);
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  const person = page.getByRole("dialog", { name, exact: true });
  await expect(person).toBeVisible();
  return person;
}

// ---- rows ---------------------------------------------------------------------------

test.afterEach(({ request }) => drawnAs(request, "rows"));

test("what someone says is a row of its own: their name over the words, and a letter beside them until they have a picture", async ({ page, request }) => {
  await openStory(page, request);
  await editLast(page);
  await page
    .getByRole("textbox", { name: "Edit the text" })
    .fill('The kettle clicks off.\n\nNobody pours it.\n\n[Sarah] "You\'re late."\n\n[Sarah] "Sit down."\n\nShe does not turn round.');
  await page.getByRole("button", { name: "Save" }).click();

  const rows = replies(page).first().locator(".beat");
  await expect(rows).toHaveCount(3);

  // Narration that follows narration shares a row, with nobody's name or face on it.
  await expect(rows.nth(0)).toContainText("The kettle clicks off.");
  await expect(rows.nth(0)).toContainText("Nobody pours it.");
  await expect(rows.nth(0).locator(".face")).toHaveCount(0);
  await expect(rows.nth(0).locator(".speech-name")).toHaveCount(0);

  // Someone carrying on stays in the row they began: one name, one face, both things said.
  const said = rows.nth(1);
  await expect(said).toHaveAttribute("data-speaker", "Sarah");
  await expect(said.locator(".speech-name")).toHaveText("Sarah");
  await expect(said.locator(".face")).toHaveCount(1);
  await expect(said.locator(".face")).toHaveAttribute("data-face", "letter");
  await expect(said.locator(".face")).toHaveText("S");
  await expect(said).toContainText("You're late.");
  await expect(said).toContainText("Sit down.");
  await expect(rows.nth(2)).toHaveText("She does not turn round.");

  // In "Only the words", on a PC, the face stands to the left of the column, and the words keep their edge.
  await drawnAs(request, "words");
  await page.reload();
  const face = (await said.locator(".face").boundingBox())!;
  const name = (await said.locator(".speech-name").boundingBox())!;
  const told = (await rows.nth(0).locator("p").first().boundingBox())!;
  expect(face.x + face.width).toBeLessThanOrEqual(name.x);
  expect(Math.abs(name.x - told.x)).toBeLessThanOrEqual(1);
  await drawnAs(request, "rows");
  await page.reload();

  // What you write is a row too, under the name of who you play.
  await say(page, "I hang my coat up.");
  const mine = page.locator(".beat-you").last();
  await expect(mine.locator(".beat-name")).toHaveText(/^Sam Calloway\s*you$/);
  await expect(mine.locator(".face")).toHaveText("S");
  await expect(mine.locator(".msg-player-text")).toHaveText("I hang my coat up.");
});

test("a picture chosen on a person's page stands beside what they say, and can be taken away again", async ({ page, request }) => {
  const story = await openStory(page, request);
  await say(page, "I wait.");
  await expect(saidBy(page, "Sarah").locator(".face")).toHaveAttribute("data-face", "letter");

  let person = await openPerson(page, story.worldId, "Sarah");
  await person.getByRole("tab", { name: "Appearance" }).click();
  await person.getByLabel("Picture file").setInputFiles({ name: "her.png", mimeType: "image/png", buffer: PICTURE });
  await expect(person.getByRole("button", { name: "Choose another picture" })).toBeVisible();
  await expect(person.locator(".face img")).toBeVisible();
  await person.getByRole("button", { name: "Save" }).click();
  await expect(person).toBeHidden();

  // It is kept in the world's own file, and sent as the kind of picture it is.
  let world = await json<WorldDetail>(await request.get(`/api/worlds/${story.worldId}`));
  const sarah = world.people.find((p) => p.name === "Sarah")!;
  expect(sarah.picture).toMatch(/^[0-9a-f]{12}$/);
  const sent = await request.get(`/api/worlds/${story.worldId}/people/${sarah.id}/picture`);
  expect(sent.status()).toBe(200);
  expect(sent.headers()["content-type"]).toMatch(/^image\/(webp|jpeg)$/);

  await page.goto(storyAt(story));
  await finished(page);
  const hers = saidBy(page, "Sarah");
  await expect(hers.locator(".face")).toHaveAttribute("data-face", "picture");
  const img = hers.locator(".face img");
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  // The Doom Scroll shows it in its own colours.
  expect(await img.evaluate((el) => getComputedStyle(el).filter)).toBe("none");
  // So does the story as only words, in every theme that ships.
  await drawnAs(request, "words");
  for (const t of THEMES) {
    await request.put("/api/look", { data: { chosen: t.id } });
    await page.reload();
    await finished(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", t.id);
    await expect(img).toBeVisible();
    expect(await img.evaluate((el) => getComputedStyle(el).filter), t.id).toBe("none");
  }
  await request.put("/api/look", { data: { chosen: "block" } });
  await drawnAs(request, "rows");
  await page.reload();
  await finished(page);
  // Whoever has no picture keeps their letter.
  await expect(page.locator(".beat-you").last().locator(".face")).toHaveAttribute("data-face", "letter");

  person = await openPerson(page, story.worldId, "Sarah");
  await person.getByRole("tab", { name: "Appearance" }).click();
  await expect(person.locator(".face img")).toBeVisible();
  await person.getByRole("button", { name: "Take the picture away" }).click();
  await expect(person.getByRole("button", { name: "Choose a picture" })).toBeVisible();
  await person.getByRole("button", { name: "Save" }).click();
  await expect(person).toBeHidden();
  world = await json<WorldDetail>(await request.get(`/api/worlds/${story.worldId}`));
  expect(world.people.find((p) => p.name === "Sarah")!.picture).toBe("");

  await page.goto(storyAt(story));
  await finished(page);
  await expect(saidBy(page, "Sarah").locator(".face")).toHaveAttribute("data-face", "letter");
  await expect(saidBy(page, "Sarah").locator(".face")).toHaveText("S");
});

test("a file that is not a picture is refused in plain words, on the page and by the server", async ({ page, request }) => {
  const story = await openStory(page, request);
  const person = await openPerson(page, story.worldId, "Sarah");
  await person.getByRole("tab", { name: "Appearance" }).click();
  await person.getByLabel("Picture file").setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from("These are words, not a picture.") });
  await expect(person).toContainText("That file could not be read as a picture.");
  await expect(person.getByRole("button", { name: "Choose a picture" })).toBeVisible();

  // The server is the one that says no, so the check cannot be dodged by another screen.
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${story.worldId}`));
  const sarah = world.people.find((p) => p.name === "Sarah")!.id;
  const refused = await request.put(`/api/worlds/${story.worldId}/people/${sarah}/picture`, {
    headers: { "content-type": "image/png" },
    data: Buffer.from("These are words, not a picture."),
  });
  expect(refused.status()).toBe(400);
  expect(((await refused.json()) as { error: string }).error).toContain("not a picture");
  expect((await request.get(`/api/worlds/${story.worldId}/people/${sarah}/picture`)).status()).toBe(404);
});

test("on a narrow screen the picture stands at the start of its row and nothing runs off the side", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStory(page, request);
  await say(page, "I wait.");
  const hers = saidBy(page, "Sarah");
  const row = (await hers.boundingBox())!;
  const face = (await hers.locator(".face").boundingBox())!;
  // Where the letters of the name begin, which is not where its box does: the words run round the face.
  const nameStarts = await hers.locator(".speech-name").evaluate((el) => {
    const letters = document.createRange();
    letters.selectNodeContents(el);
    return letters.getClientRects()[0]!.left;
  });
  // After the coloured edge of the row, and a little room.
  expect(face.x - row.x).toBeLessThanOrEqual(18);
  expect(nameStarts).toBeGreaterThanOrEqual(face.x + face.width);
  expect(row.x + row.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

// ---- the red wipe ---------------------------------------------------------------------

/** Opens a story with the page's clock in the test's hands, so each half of the wipe can be looked at standing still. */
async function openWithClock(page: Page, request: Parameters<typeof ensureConnected>[0]): Promise<{ worldId: string; storyId: number }> {
  await ensureConnected(request);
  const story = await newStory(request);
  await page.clock.install();
  await page.goto(story.url);
  await finished(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  return story;
}

const wipe = (page: Page) => page.locator(".wipe");
const covered = (page: Page) => page.evaluate(() => document.elementFromPoint(720, 450)?.classList.contains("wipe") ?? false);

test("going to another page, red crosses the screen: the page you leave stays until it is covered, then the new one is there", async ({ page, request }) => {
  const story = await openWithClock(page, request);
  await expect(wipe(page)).toHaveCount(0);

  await composer(page).focus();
  await page.keyboard.press("Tab");

  // First half: the red is on its way over the story, which has not gone anywhere.
  await expect(wipe(page)).toHaveAttribute("data-wipe", "cover");
  await expect(page).toHaveURL(new RegExp(`/story/${story.storyId}/atlas$`));
  await expect(composer(page)).toBeAttached();
  await expect(elseList(page)).toHaveCount(0);
  expect(await wipe(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 74, 54)");
  // Once it is across, nothing under it can be pressed.
  await expect.poll(() => covered(page)).toBe(true);

  // Second half: the page has changed behind the red, which is on its way off.
  await page.clock.runFor(WIPE_COVER_MS);
  await expect(wipe(page)).toHaveAttribute("data-wipe", "reveal");
  await expect(elseList(page)).toBeVisible();

  await page.clock.runFor(WIPE_REVEAL_MS);
  await expect(wipe(page)).toHaveCount(0);
  await expect(elseList(page)).toBeVisible();
  expect(await covered(page)).toBe(false);
});

/**
 * Holds the wipe still at one point of the half it is in (0 is its start, 1
 * its end, by the clock and not by distance) and says whether the red is over
 * each of four spots just inside the screen's corners.
 */
const cornersAt = (page: Page, part: number) =>
  wipe(page).evaluate((el, at) => {
    const run = el.getAnimations()[0];
    if (!run) throw new Error("the wipe is not moving");
    run.pause();
    run.currentTime = at * Number(run.effect?.getComputedTiming().duration);
    const w = document.documentElement.clientWidth;
    const h = document.documentElement.clientHeight;
    const red = (x: number, y: number): boolean => document.elementFromPoint(x, y) === el;
    return {
      name: (run as CSSAnimation).animationName,
      bottomLeft: red(40, h - 40),
      topLeft: red(40, 40),
      bottomRight: red(w - 40, h - 40),
      topRight: red(w - 40, 40),
      // The very corners, for the moment the red covers everything.
      all: red(0, 0) && red(w - 1, 0) && red(0, h - 1) && red(w - 1, h - 1) && red(w / 2, h / 2),
      none: !red(0, 0) && !red(w - 1, 0) && !red(0, h - 1) && !red(w - 1, h - 1) && !red(w / 2, h / 2),
      wide: document.documentElement.scrollWidth,
      tall: document.documentElement.scrollHeight,
    };
  }, part);

for (const screen of [
  { name: "a wide screen", width: 1440, height: 900 },
  { name: "a phone held upright", width: 390, height: 844 },
]) {
  test(`the red comes in at the bottom left corner and goes out at the top right one, on ${screen.name}`, async ({ page, request }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    const story = await openWithClock(page, request);
    const before = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, tall: document.documentElement.scrollHeight }));

    await page.evaluate((to) => {
      window.location.hash = to;
    }, `#/world/${story.worldId}/story/${story.storyId}/who`);
    await expect(wipe(page)).toHaveAttribute("data-wipe", "cover");

    // Coming in. At its start the red is nowhere on the screen.
    const start = await cornersAt(page, 0);
    expect(start.name).toBe("wipe-cover");
    expect(start.none).toBe(true);
    // Part of the way: over the bottom left, not yet at the top right.
    const coming = await cornersAt(page, 0.6);
    expect(coming.bottomLeft).toBe(true);
    expect(coming.topRight).toBe(false);
    // The red adds nothing to the page's size: no bar to scroll by appears while it crosses.
    expect({ wide: coming.wide, tall: coming.tall }).toEqual(before);
    // At its end the red is over all of it, to the very corners.
    const over = await cornersAt(page, 1);
    expect(over.all).toBe(true);

    await page.clock.runFor(WIPE_COVER_MS);
    await expect(wipe(page)).toHaveAttribute("data-wipe", "reveal");

    // Going out. It starts over everything,
    const held = await cornersAt(page, 0);
    expect(held.name).toBe("wipe-reveal");
    expect(held.all).toBe(true);
    // leaves the bottom left first, with the top right still under it,
    const going = await cornersAt(page, 0.2);
    expect(going.bottomLeft).toBe(false);
    expect(going.topRight).toBe(true);
    // and at its end is nowhere on the screen.
    const gone = await cornersAt(page, 1);
    expect(gone.none).toBe(true);

    await page.clock.runFor(WIPE_REVEAL_MS);
    await expect(wipe(page)).toHaveCount(0);
  });
}

test("two changes of page in quick succession end on the last one, behind a single wipe", async ({ page, request }) => {
  const story = await openWithClock(page, request);
  await page.evaluate((to) => void (window.location.hash = to), `#/world/${story.worldId}/people`);
  await expect(wipe(page)).toHaveAttribute("data-wipe", "cover");
  await page.evaluate(() => void (window.location.hash = "#/settings"));
  await expect(wipe(page)).toHaveAttribute("data-wipe", "cover");

  await page.clock.runFor(WIPE_COVER_MS);
  await expect(wipe(page)).toHaveAttribute("data-wipe", "reveal");
  await expect(page.getByRole("heading", { name: "Everyone in this world" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveAttribute("aria-current", "page");

  await page.clock.runFor(WIPE_REVEAL_MS);
  await expect(wipe(page)).toHaveCount(0);
});

test("a change of page while the red is leaving sends it across again", async ({ page, request }) => {
  const story = await openWithClock(page, request);
  await page.evaluate((to) => void (window.location.hash = to), `#/world/${story.worldId}/people`);
  await page.clock.runFor(WIPE_COVER_MS);
  await expect(wipe(page)).toHaveAttribute("data-wipe", "reveal");
  await expect(page.getByRole("heading", { name: "Everyone in this world" })).toBeVisible();

  await page.evaluate(() => void (window.location.hash = "#/settings"));
  await expect(wipe(page)).toHaveAttribute("data-wipe", "cover");
  // The page it was leaving stays until it is covered again.
  await expect(page.getByRole("heading", { name: "Everyone in this world" })).toBeAttached();
  await page.clock.runFor(WIPE_COVER_MS);
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveAttribute("aria-current", "page");
  await page.clock.runFor(WIPE_REVEAL_MS);
  await expect(wipe(page)).toHaveCount(0);
});

test("where the device asks for less motion there is no red, and the page changes at once", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openWithClock(page, request);
  await composer(page).focus();
  await page.keyboard.press("Tab");
  // The clock is standing still, so anything that waited on a timer would never arrive.
  await expect(elseList(page)).toBeVisible();
  await expect(wipe(page)).toHaveCount(0);
});
