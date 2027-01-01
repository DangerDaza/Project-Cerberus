import { expect, test } from "@playwright/test";
import { TRIAL } from "../helpers/extension.ts";
import { composer, ensureConnected, finished, json, openElse, openStory } from "./helpers.ts";

// An extension from files: what it may use is read first, it runs closed off
// from everything, and it hears and changes only what it asked for.

const PICTURES = process.env.CERBERUS_PICTURES;
const ID = "here--trial";
test.afterEach(async ({ request }) => void (await request.delete(`/api/extensions/${ID}`)));

const file = (name: string, text: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) });

test("an extension is put in after its uses are read, and taken out again", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/extensions");
  await expect(page.locator(".wipe")).toHaveCount(0);
  const part = page.locator("#settings-extensions");
  const chooser = part.getByLabel("An extension's files");
  await chooser.setInputFiles([file("trial.js", TRIAL.code)]);
  await expect(part.getByRole("alert")).toContainText("cerberus.json");
  await chooser.setInputFiles([file("cerberus.json", TRIAL.manifest), file("trial.js", TRIAL.code), file("trial.css", TRIAL.style)]);
  const ask = page.getByRole("dialog");
  await expect(ask).toContainText("Read the story you have open");
  await expect(ask).toContainText("never gets your AI keys");
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/extension-asks.png` });
  await ask.getByRole("button", { name: "Leave it out" }).click();
  await expect(part.getByText("None yet.")).toBeVisible();

  await chooser.setInputFiles([file("cerberus.json", TRIAL.manifest), file("trial.js", TRIAL.code), file("trial.css", TRIAL.style)]);
  await ask.getByRole("button", { name: "Put it in" }).click();
  await expect(part.getByRole("checkbox", { name: /Trial/ })).toBeChecked();
  const cap = part.getByLabel("Most Trial may spend in a day, in dollars");
  await expect(cap).toHaveValue("0.5");
  await cap.fill("1.5");
  await cap.blur();
  await expect.poll(async () => (await json<{ extensions: { dayCap: number }[] }>(await request.get("/api/extensions"))).extensions[0]!.dayCap).toBe(1.5);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/extensions-desktop.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/extensions-phone.png`, fullPage: true });

  await part.getByRole("button", { name: "Remove Trial" }).click();
  await ask.getByRole("button", { name: "Remove it" }).click();
  await expect(part.getByText("None yet.")).toBeVisible();
});

test("in a story it hears what happens and changes a message, and every door is shut to it", async ({ page, request }) => {
  await json(await request.post("/api/extensions/files", { data: TRIAL }));
  const { worldId, storyId } = await openStory(page, request);
  await composer(page).fill("Hello.");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Hello. (said twice)")).toBeVisible();
  await finished(page);
  const state = await json<{ messages: { role: string; text: string; note: string }[] }>(await request.get(`/api/worlds/${worldId}/stories/${storyId}`));
  expect(state.messages.findLast((m) => m.role === "player")).toMatchObject({ text: "Hello. (said twice)", note: "From the extension." });

  await openElse(page, "Extensions");
  const frame = page.frameLocator('iframe[title="Trial"]');
  for (const line of ["app shut", "internet shut", "page shut", "storage shut", "window shut", "opened 1", "unknown </script> word", "open: A quiet night, Sarah, notes false", "reply: true"]) await expect(frame.getByText(line, { exact: true })).toBeVisible();
  await frame.getByRole("button", { name: "Ask" }).click();
  await expect(frame.getByText("answer: true")).toBeVisible();
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/extension-in-story.png` });
  // It was told of the opening, and of one reply: it was never started over by a change of page.
  await expect(frame.getByText(/^opened/)).toHaveCount(1);

  // It can't be sent off to another site with something in the address.
  const away: string[] = [];
  page.on("request", (r) => void (r.url().includes("example.com") && away.push(r.url())));
  await page.frames().find((f) => f.url().includes("/frame"))!.evaluate(() => void (location.href = "https://example.com/?secret"));
  await page.waitForTimeout(500);
  expect(away.filter((u) => u.includes("secret"))).toEqual([]);
  expect(page.frames().some((f) => f.url().includes("example.com"))).toBe(false);
});

test("one that asked for nothing is told nothing", async ({ page, request }) => {
  const manifest = JSON.stringify({ ...(JSON.parse(TRIAL.manifest) as object), uses: [] });
  await json(await request.post("/api/extensions/files", { data: { ...TRIAL, manifest } }));
  await openStory(page, request);
  await composer(page).fill("Hello.");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Hello.", { exact: true })).toBeVisible();
  await finished(page);
  await openElse(page, "Extensions");
  const frame = page.frameLocator('iframe[title="Trial"]');
  await expect(frame.getByText("opened 1")).toBeVisible();
  await frame.getByRole("button", { name: "Ask" }).click();
  await expect(frame.getByText(/no: .*"ai"/)).toBeVisible();
  await expect(frame.getByText(/^(open|reply|person):/)).toHaveCount(0);
});
