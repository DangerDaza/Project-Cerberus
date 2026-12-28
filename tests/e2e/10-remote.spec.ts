import { devices, expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import type { RemoteStatus } from "../../src/shared/remote.ts";
import type { AppState, LiveNow, PlayState } from "../../src/shared/types.ts";
import { composer, ensureConnected, finished, json, newStory, replies, setNarratorModel } from "./helpers.ts";

// Playing from another device. The PC's own browser uses the usual address.
// The "phone" is a second browser, sized and named like an iPhone, that comes
// in by the door for other devices. A script stands in for the tunnel.

const OUTSIDE = "http://localhost:42172";
const TUNNEL_ADDRESS = "https://stand-in-tunnel-for-tests.trycloudflare.com";

let password = "";

async function phone(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ ...devices["iPhone 14"], baseURL: OUTSIDE });
  return { context, page: await context.newPage() };
}

async function signIn(page: Page): Promise<void> {
  await page.goto("/#/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeHidden();
}

test.describe.configure({ mode: "serial" });

test.afterAll(async ({ request }) => {
  await request.post("/api/remote/off", { data: {} });
  const app = await json<AppState>(await request.get("/api/state"));
  if (app.narrator.connectionId !== null && app.narrator.model !== "") await setNarratorModel(request, "");
});

test("at the PC: set a password, switch it on, and get the address to open elsewhere", async ({ page, request }) => {
  await ensureConnected(request);
  await page.goto("/#/settings/devices");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Playing from other devices" }) });
  await expect(section.getByText("Cerberus stays on this PC")).toBeVisible();

  // Too short is refused in words.
  await section.getByLabel("Password for other devices").fill("too short");
  await section.getByRole("button", { name: "Set this password" }).click();
  await expect(section.getByRole("alert")).toContainText("at least 15 characters");

  await section.getByRole("button", { name: "Make one for me" }).click();
  await expect(section.getByLabel("Password for other devices")).toHaveValue(/^([a-z]{4}-){4}[a-z]{4}$/);
  password = await section.getByLabel("Password for other devices").inputValue();
  await section.getByRole("button", { name: "Set this password" }).click();
  await expect(section.getByText("Password: set")).toBeVisible();
  // Once saved it is shown nowhere.
  await expect(page.locator("body")).not.toContainText(password);

  // Nothing answers on the other door until it is switched on.
  expect(await request.get(`${OUTSIDE}/api/door`).catch(() => null)).toBeNull();
  await section.getByRole("button", { name: "Switch on" }).click();
  await expect(section.getByText("let in, with the password")).toBeVisible();
  await expect(section.getByTestId("remote-address")).toHaveText(TUNNEL_ADDRESS);
  expect((await request.get(`${OUTSIDE}/api/door`)).status()).toBe(200);
});

test("on the phone: nothing without the password, and wrong ones get locked out", async ({ browser, page: pc, request }) => {
  const { context, page } = await phone(browser);
  await page.goto("/#/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  // The page is there, the story is not.
  expect((await context.request.get("/api/state")).status()).toBe(401);
  expect((await context.request.get("/api/worlds")).status()).toBe(401);

  for (let n = 1; n <= 4; n++) {
    await page.getByLabel("Password").fill(`not-the-password-${n}`);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toContainText(n === 4 ? "One more wrong try" : `${5 - n} more wrong tries`);
  }
  await page.getByLabel("Password").fill("not-the-password-5");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("Too many wrong tries: wait 1 minute");
  await expect(page.getByRole("button", { name: /Try again in 0:\d\d/ })).toBeDisabled();

  // The right password is not looked at while the wait lasts, however it is sent.
  const during = await context.request.post("/api/login", { data: { password } });
  expect(await during.json()).toMatchObject({ ok: false, reason: "wait" });
  expect((await context.request.get("/api/state")).status()).toBe(401);
  // And the phone cannot end the wait itself.
  expect((await context.request.post("/api/remote/reopen", { data: {} })).status()).toBe(401);

  // The PC is told, and can forget the wrong tries.
  await pc.goto("/#/settings/devices");
  const section = pc.locator("section", { has: pc.getByRole("heading", { name: "Playing from other devices" }) });
  await expect(section.getByText("5 wrong passwords in a row. Nobody can try again for")).toBeVisible();
  await section.getByText("What has happened at the door").click();
  await expect(section.getByText("Wrong password from iPhone: a wait began")).toBeVisible();
  await section.getByRole("button", { name: "Forget the wrong tries" }).click();
  await expect(section.getByText("Nobody can try again for")).toBeHidden();
  expect((await json<RemoteStatus>(await request.get("/api/remote"))).wrong).toBe(0);

  await page.reload();
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Worlds" })).toBeVisible();
  // The PC sees who is in.
  await expect(section.getByText("Signed in now")).toBeVisible();
  await expect(section.getByText("iPhone signed in")).toBeVisible();
  await context.close();
});

test("on the phone: one wrong password never leaves the form stuck on a wait that is not there", async ({ browser }) => {
  const { context, page } = await phone(browser);
  // A clock that has moved on each time it is read, as any clock may between two readings.
  await context.addInitScript(() => {
    const real = Date.now.bind(Date);
    let last = 0;
    Date.now = () => (last = Math.max(real(), last + 1));
  });
  await page.goto("/#/");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("more wrong tries and there will be a wait");
  // No wait has begun, so the form takes the next try straight away.
  await page.getByLabel("Password").fill(password);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeHidden();
  await context.close();
});

test("on the phone: a reply finishes on the PC while the phone is cut off, and is there when it comes back", async ({ browser, request }) => {
  const story = await newStory(request);
  const { context, page } = await phone(browser);
  await signIn(page);
  await page.goto(story.url);
  await finished(page);
  await expect(replies(page)).toHaveCount(1);

  await setNarratorModel(request, "stand-in-slow");
  await composer(page).fill("I put the kettle on and ask how the day went.");
  await page.getByRole("button", { name: "Send" }).tap();
  // The reply has begun to arrive, word by word.
  await expect(replies(page)).toHaveCount(2);
  await expect.poll(async () => ((await replies(page).last().textContent()) ?? "").length).toBeGreaterThan(20);

  // The phone's screen locks: it loses its connection half way through.
  await context.setOffline(true);
  const cutAt = ((await replies(page).last().textContent()) ?? "").length;
  await setNarratorModel(request, "");

  // On the PC the reply is written to its end all the same.
  const base = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  await expect.poll(async () => (await json<LiveNow>(await request.get(`${base}/live`))).live, { timeout: 60_000 }).toBeNull();
  const saved = (await json<PlayState>(await request.get(base))).messages.at(-1)!;
  expect(saved.variant?.status).toBe("done");
  expect(saved.text.length).toBeGreaterThan(cutAt);

  // The phone comes back. Without anything being pressed, the whole reply is there.
  await context.setOffline(false);
  await finished(page);
  await expect(replies(page)).toHaveCount(2);
  await expect(replies(page).last()).toContainText(saved.text.trim().split(/\s+/).slice(-4).join(" "));
  await context.close();
});

test("on the phone: a reply can be followed where no live stream gets through", async ({ browser, request }) => {
  const story = await newStory(request);
  const { context, page } = await phone(browser);
  // A path that holds the stream back for ever, as Cloudflare's free tunnel does.
  let held = 0;
  await context.route("**/stream", () => {
    held++;
  });
  await signIn(page);
  await page.goto(story.url);
  await finished(page);
  expect(held).toBeGreaterThan(0);

  await composer(page).fill("I ask what the letter said.");
  await page.getByRole("button", { name: "Send" }).tap();
  await expect(replies(page)).toHaveCount(2);
  await finished(page);
  const base = `/api/worlds/${story.worldId}/stories/${story.storyId}`;
  const saved = (await json<PlayState>(await request.get(base))).messages.at(-1)!;
  await expect(replies(page).last()).toContainText(saved.text.trim().split(/\s+/).slice(-4).join(" "));
  // Nothing on the page says it has lost touch.
  await expect(page.getByText(/lost touch|isn't answering/i)).toHaveCount(0);
  await context.close();
});

test("on the phone: keys and connections stay with the PC", async ({ browser, request }) => {
  await json(
    await request.post("/api/connections", {
      data: { name: "Keyed", kind: "openai", baseUrl: "http://localhost:9", apiKey: "sk-test-PHONEMUSTNOTSEE-TAILWXYZ", defaultModel: "m" },
    }),
  );
  const { context, page } = await phone(browser);
  await signIn(page);
  await page.goto("/#/settings/connections");
  await expect(page.getByText("Connections hold keys, and keys never leave the PC")).toBeVisible();
  const card = page.locator(".card-list > .card", { hasText: "Keyed" });
  await expect(card).toContainText("Set up on the PC");
  await expect(card).toContainText("has a key");
  await expect(page.locator("body")).not.toContainText("WXYZ");
  await expect(page.locator("body")).not.toContainText("localhost:9");
  await expect(page.getByRole("button", { name: "Add a connection" })).toHaveCount(0);
  await expect(card.getByRole("button")).toHaveCount(0);
  // The PC's own page about the door is not offered here.
  await expect(page.getByText("Password for other devices")).toHaveCount(0);

  // Asking the server directly gets no further than the screen does.
  const state = await json<AppState>(await context.request.get("/api/state"));
  const keyed = state.connections.find((c) => c.name === "Keyed")!;
  expect(keyed).toMatchObject({ hasKey: true, keyHint: "", baseUrl: "" });
  expect(JSON.stringify(state)).not.toContain("PHONEMUSTNOTSEE");
  const moved = await context.request.put(`/api/connections/${keyed.id}`, {
    data: { name: "Keyed", kind: "openai", baseUrl: "https://elsewhere.example", apiKey: "", defaultModel: "m" },
  });
  expect(moved.status()).toBe(403);
  expect((await context.request.get("/api/remote")).status()).toBe(403);

  // Signing out on the phone ends it there.
  await page.goto("/#/settings/devices");
  await page.getByRole("button", { name: "Sign out on this device" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect((await context.request.get("/api/state")).status()).toBe(401);

  await request.delete(`/api/connections/${keyed.id}`);
  await context.close();
});

test("at the PC: a device can be signed out, and switching off closes the door", async ({ browser, page: pc, request }) => {
  const { context, page } = await phone(browser);
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Worlds" })).toBeVisible();

  await pc.goto("/#/settings/devices");
  const section = pc.locator("section", { has: pc.getByRole("heading", { name: "Playing from other devices" }) });
  // Earlier tests left their phones signed in, so there are several to choose from.
  const rows = section.locator("li", { hasText: "last here" });
  await expect(section.getByText("Signed in now")).toBeVisible();
  await expect.poll(() => rows.count()).toBeGreaterThan(1);
  const before = await rows.count();
  await rows.first().getByRole("button", { name: "Sign out" }).click();
  await expect(rows).toHaveCount(before - 1);
  await section.getByRole("button", { name: "Sign out every device" }).click();
  await expect(section.getByText("Signed in now")).toBeHidden();

  // The phone is asked for the password again the next time it does anything.
  await page.goto("/#/settings/devices");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await section.getByRole("button", { name: "Switch off" }).click();
  await expect(section.getByText("not let in")).toBeVisible();
  await expect.poll(async () => (await request.get(`${OUTSIDE}/api/door`).catch(() => null)) === null).toBe(true);
  await context.close();
});
