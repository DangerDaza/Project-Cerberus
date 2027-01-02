// The Phone link page: one switch at the PC, and a code a phone's camera
// reads.
//
// Each test starts a Cerberus of its own, in a folder nobody has used, so
// that none depends on what an earlier test left at the door. A script
// stands in for the tunnel, and a pretend releases page on this machine
// stands in for Cloudflare's: nothing here asks the internet for anything.
//
// The code on the screen is read the way a phone reads it: a picture is taken
// of it and handed to a reader (jsQR) that shares no code with Cerberus.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import jsQR from "jsqr";
import type { RemoteStatus } from "../../src/shared/remote.ts";
import type { AppState } from "../../src/shared/types.ts";
import { freePair } from "../helpers/free-ports.ts";
import { fakeReleases, standinProgram, type FakeReleases } from "../helpers/fake-releases.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const STANDIN = join(root, "tests/fixtures/standin-cloudflared.mjs");
const TUNNEL_ADDRESS = "https://stand-in-tunnel-for-tests.trycloudflare.com";
const PASSWORD = "gravel-otter-seventeen-lamps";
let nextPort = 42241;

interface Copy {
  base: string;
  outside: string;
  data: string;
  stop(): Promise<void>;
}

/** Start a Cerberus of its own, and the tunnel program wherever `env` says. `data` left out is a folder nobody has used. */
async function startCopy(env: Record<string, string>, data = mkdtempSync(join(tmpdir(), "cerberus-phone-link-"))): Promise<Copy> {
  const port = await freePair(nextPort);
  nextPort = port + 2;
  const own: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) own[key] = value;
  const child: ChildProcess = spawn(process.execPath, [join(root, "dist/server/main.js")], {
    cwd: root,
    env: {
      ...own,
      CERBERUS_DATA: data,
      CERBERUS_PORT: String(port),
      CERBERUS_OUTSIDE_PORT: String(port + 1),
      CERBERUS_STANDIN_DELAY_MS: "8",
      CERBERUS_HEADS: "off",
      CERBERUS_WELCOME: "off",
      ...env,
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
    outside: `http://localhost:${port + 1}`,
    data,
    async stop() {
      child.kill();
      await gone;
    },
  };
}

const remoteOf = async (copy: Copy): Promise<RemoteStatus> => (await (await fetch(`${copy.base}/api/remote`)).json()) as RemoteStatus;

async function setPassword(copy: Copy): Promise<void> {
  const res = await fetch(`${copy.base}/api/remote/password`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: PASSWORD }) });
  expect(res.ok).toBe(true);
}

/**
 * What a camera reads from the code on the screen, or null when it reads
 * nothing. A picture is taken of the code as it is shown; an empty page of
 * its own turns the picture into dots, and jsQR reads them here.
 */
async function readCode(page: Page, code: Locator): Promise<string | null> {
  const picture = (await code.screenshot()).toString("base64");
  const blank = await page.context().newPage();
  try {
    const seen = await blank.evaluate(async (png) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const dots = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      return { width: dots.width, height: dots.height, data: Array.from(dots.data) };
    }, picture);
    return jsQR(Uint8ClampedArray.from(seen.data), seen.width, seen.height)?.data ?? null;
  } finally {
    await blank.close();
  }
}

/** The word that leads to it: among the app's own on the front page, and in the list of Settings once there. */
const word = (page: Page): Locator => page.locator('nav[aria-label="Cerberus"], nav[aria-label="Sections of Settings"]').getByRole("link", { name: /^Phone link/ });
const stateLine = (page: Page): Locator => page.getByTestId("phone-link-state");

/** The page is no wider than the screen: nothing has to be scrolled sideways to be read. */
async function fits(page: Page): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
}

let copy: Copy | undefined;
let releases: FakeReleases | undefined;
test.afterEach(async () => {
  await copy?.stop();
  copy = undefined;
  await releases?.close();
  releases = undefined;
});

test("at the PC: a password, one switch, and a code that reads as the address", async ({ page, browser }) => {
  copy = await startCopy({ CERBERUS_CLOUDFLARED: STANDIN });
  await page.goto(`${copy.base}/`);

  // The word is among the app's own, and says nothing while the link is off.
  await expect(word(page)).toHaveText("Phone link");
  await word(page).click();
  // It is one page, a section of Settings.
  await expect(page).toHaveURL(/#\/settings\/phone$/);
  await expect(page.getByRole("heading", { name: "Phone link", level: 1 })).toBeVisible();

  // A new copy has no password yet, and nothing can be switched on without one.
  await expect(page.getByRole("heading", { name: "First, a password" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch on" })).toHaveCount(0);
  await expect(page.getByTestId("qr")).toHaveCount(0);
  await page.getByLabel("Password for other devices").fill(PASSWORD);
  await page.getByRole("button", { name: "Set this password" }).click();
  await expect(page.locator("body")).not.toContainText(PASSWORD);

  await expect(stateLine(page)).toContainText("The phone link is off.");
  await expect(stateLine(page)).toContainText("Nothing outside this PC can reach Cerberus.");
  await expect(page.getByTestId("qr")).toHaveCount(0);
  expect(await fetch(`${copy.outside}/api/door`).catch(() => null)).toBeNull();

  await page.getByRole("button", { name: "Switch on" }).click();
  await expect(stateLine(page)).toContainText("The phone link is on.");
  await expect(page.getByTestId("remote-address")).toHaveText(TUNNEL_ADDRESS);
  const code = page.getByTestId("qr");
  await expect(code).toBeVisible();
  await expect(code).toHaveAccessibleName(/code/i);
  expect(await readCode(page, code)).toBe(TUNNEL_ADDRESS);
  // An open door is never out of sight: the word says so on every page that lists it.
  await expect(word(page)).toHaveText(/Phone link\s*on/);
  expect((await fetch(`${copy.outside}/api/door`)).status).toBe(200);

  // The address it had before, and the one it had as a part of Settings, both lead to the same page.
  await page.goto(`${copy.base}/#/phone`);
  await expect(page).toHaveURL(/#\/settings\/phone$/);
  await page.goto(`${copy.base}/#/settings/devices`);
  const section = page.locator("#settings-devices");
  await expect(section.getByTestId("remote-address")).toHaveText(TUNNEL_ADDRESS);
  expect(await readCode(page, section.getByTestId("qr"))).toBe(TUNNEL_ADDRESS);
  await expect(page.getByTestId("qr")).toHaveCount(1);
  await expect(word(page)).toHaveText(/Phone link\s*on/);

  // On a narrow window the code still fits and still reads.
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(`${copy.base}/#/phone`);
  await expect(page.getByRole("heading", { name: "Phone link", exact: true })).toBeVisible();
  await expect(page.locator(".wipe")).toHaveCount(0);
  await expect(page.getByTestId("qr")).toBeVisible();
  await fits(page);
  expect(await readCode(page, page.getByTestId("qr"))).toBe(TUNNEL_ADDRESS);
  await page.setViewportSize({ width: 1440, height: 900 });

  // A phone that scanned it is asked for the password, and has the same page there.
  const context = await browser.newContext({ ...devices["iPhone 14"], baseURL: copy.outside });
  const phone = await context.newPage();
  await phone.goto("/#/");
  await expect(phone.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await phone.getByLabel("Password").fill(PASSWORD);
  await phone.getByRole("button", { name: "Sign in" }).click();
  await expect(phone.getByRole("heading", { name: "Worlds", level: 1 })).toBeVisible();
  expect(((await (await context.request.get("/api/state")).json()) as AppState).phoneLink).toBe(true);
  await phone.goto("/#/phone");
  await expect(phone.getByRole("heading", { name: "Phone link", level: 1 })).toBeVisible();
  await expect(phone.getByTestId("remote-address")).toHaveText(TUNNEL_ADDRESS);
  await fits(phone);
  // Switching off from here would cut this phone off, so it asks first.
  await phone.getByRole("button", { name: "Switch off" }).click();
  await expect(phone.getByText("This device is cut off at once")).toBeVisible();
  await phone.getByRole("button", { name: "No", exact: true }).click();
  await expect(phone.getByRole("button", { name: "Switch off" })).toBeVisible();

  await expect(stateLine(page)).toContainText("1 device is signed in.");

  // Cerberus is closed and opened again. The password and the switch are as
  // they were left, the program is where it was, and the page shows the code
  // without asking for anything: no password, nothing to fetch.
  const data = copy.data;
  await copy.stop();
  copy = await startCopy({ CERBERUS_CLOUDFLARED: STANDIN }, data);
  await page.goto(`${copy.base}/#/phone`);
  await expect(stateLine(page)).toContainText("The phone link is on.");
  await expect(page.getByTestId("remote-address")).toHaveText(TUNNEL_ADDRESS);
  expect(await readCode(page, page.getByTestId("qr"))).toBe(TUNNEL_ADDRESS);
  await expect(page.getByRole("heading", { name: "First, a password" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Get it for me" })).toHaveCount(0);
  await expect(page.getByText("is not on this PC yet")).toHaveCount(0);
  // A program the player put there is theirs to keep up to date: Cerberus offers to fetch nothing.
  await page.goto(`${copy.base}/#/settings/devices`);
  await expect(page.getByTestId("remote-address")).toHaveText(TUNNEL_ADDRESS);
  await expect(page.getByRole("button", { name: "Fetch the newest" })).toHaveCount(0);
  await page.goto(`${copy.base}/#/phone`);

  // One switch shuts the door.
  await expect(stateLine(page)).toContainText("The phone link is on.");
  await page.getByRole("button", { name: "Switch off" }).click();
  await expect(stateLine(page)).toContainText("The phone link is off.");
  await expect(page.getByTestId("qr")).toHaveCount(0);
  await expect(page.getByTestId("remote-address")).toHaveCount(0);
  await expect(word(page)).toHaveText("Phone link");
  expect(await fetch(`${copy.outside}/api/door`).catch(() => null)).toBeNull();
  await context.close();
});

// A file that says what runs it stands in for the program Cerberus fetches. Windows has no such files.
test.describe("a PC without Cloudflare's tunnel program", () => {
  test.skip(process.platform === "win32", "the stand-in program is a script with a first line that Windows does not read");

  test("is offered it, fetches it on a press, and then shows the code", async ({ page }) => {
    releases = await fakeReleases({ file: "cloudflared-linux-amd64", program: standinProgram(readFileSync(STANDIN, "utf8")), how: "slow", pieces: 8, pauseMs: 250 });
    const kept = join(mkdtempSync(join(tmpdir(), "cerberus-no-program-")), "cloudflared");
    copy = await startCopy({ CERBERUS_CLOUDFLARED: kept, CERBERUS_CLOUDFLARED_RELEASES: releases.latest });
    await setPassword(copy);

    await page.goto(`${copy.base}/#/phone`);
    await page.getByRole("button", { name: "Switch on" }).click();
    await expect(stateLine(page)).toContainText("The phone link is on.");
    await expect(page.getByText("Cloudflare's tunnel program (cloudflared) is not on this PC yet.")).toBeVisible();
    // It says where the program would come from before anything is pressed.
    await expect(page.getByRole("link", { name: "Cloudflare's own releases page" })).toHaveAttribute("href", "https://github.com/cloudflare/cloudflared/releases/latest");
    await expect(page.getByText("It is checked against the checksum Cloudflare publishes")).toBeVisible();
    await expect(page.getByTestId("qr")).toHaveCount(0);
    // The way to get it by hand is still there.
    await page.getByText("Or get it yourself").click();
    await expect(page.getByRole("link", { name: "developers.cloudflare.com" })).toBeVisible();

    // Switching on, and trying the tunnel again, fetched nothing.
    await page.getByRole("button", { name: "Try the tunnel again" }).click();
    await expect(page.getByRole("button", { name: "Get it for me" })).toBeEnabled();
    expect(releases.asked).toHaveLength(0);
    expect(existsSync(kept)).toBe(false);

    await page.getByRole("button", { name: "Get it for me" }).click();
    const fetching = page.getByRole("status").filter({ hasText: "Fetching Cloudflare's tunnel program" });
    await expect(fetching).toBeVisible();
    await expect(fetching.getByRole("progressbar")).toBeVisible();

    // Once it has arrived and been checked, the tunnel starts by itself.
    await expect(page.getByTestId("remote-address")).toHaveText(TUNNEL_ADDRESS, { timeout: 20_000 });
    expect(await readCode(page, page.getByTestId("qr"))).toBe(TUNNEL_ADDRESS);
    expect(releases.asked.map((a) => a.path)).toEqual([
      "/repos/cloudflare/cloudflared/releases/latest",
      "/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-linux-amd64",
      "/kept-elsewhere/cloudflared-linux-amd64",
    ]);
    expect(existsSync(kept)).toBe(true);
    expect((await remoteOf(copy)).program).toMatchObject({ state: "idle", problem: "", have: { version: "2026.12.2" } });

    // Settings says which version Cerberus fetched, and can fetch the newest.
    await page.goto(`${copy.base}/#/settings/devices`);
    const section = page.locator("#settings-devices");
    await expect(section.getByText("version 2026.12.2")).toBeVisible();
    await expect(section.getByRole("button", { name: "Fetch the newest" })).toBeVisible();
  });

  test("keeps nothing that is not the published file, says so, and can try again", async ({ page }) => {
    const program = standinProgram(readFileSync(STANDIN, "utf8"));
    const changed = Buffer.from(program);
    changed[changed.length - 2] = changed[changed.length - 2]! ^ 1;
    releases = await fakeReleases({ file: "cloudflared-linux-amd64", program, sends: changed });
    const kept = join(mkdtempSync(join(tmpdir(), "cerberus-no-program-")), "cloudflared");
    copy = await startCopy({ CERBERUS_CLOUDFLARED: kept, CERBERUS_CLOUDFLARED_RELEASES: releases.latest });
    await setPassword(copy);

    await page.goto(`${copy.base}/#/phone`);
    await page.getByRole("button", { name: "Switch on" }).click();
    await page.getByRole("button", { name: "Get it for me" }).click();
    await expect(page.getByText(/is not the cloudflared-linux-amd64 that Cloudflare published.*It was not kept/)).toBeVisible();
    await expect(page.getByTestId("qr")).toHaveCount(0);
    expect(existsSync(kept)).toBe(false);
    expect(existsSync(`${kept}.part`)).toBe(false);
    expect((await remoteOf(copy)).tunnel.state).toBe("missing");

    // The real file comes the second time.
    releases.now = { ...releases.now, sends: undefined };
    await page.getByRole("button", { name: "Try fetching it again" }).click();
    await expect(page.getByTestId("remote-address")).toHaveText(TUNNEL_ADDRESS, { timeout: 20_000 });
    expect(await readCode(page, page.getByTestId("qr"))).toBe(TUNNEL_ADDRESS);
    await expect(page.getByText(/It was not kept/)).toHaveCount(0);
  });
});
