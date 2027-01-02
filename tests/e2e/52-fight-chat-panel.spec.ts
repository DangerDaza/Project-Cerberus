import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet, doorsOpen } from "./helpers.ts";

// On a phone, what has happened in a fight on a map is a panel that is swiped in from the right (docs/rulebook.md R191).

const PICTURES = process.env.CERBERUS_PICTURES;
const screen = (page: Page) => page.locator("[data-fight-screen]");
const map = (page: Page) => page.locator("[data-fight-map]");
const chat = (page: Page) => page.locator("[data-fight-chat]");
const opener = (page: Page) => page.locator("[data-chat-open]");
const turn = (page: Page) => page.locator("[data-fight-turn]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const picture = async (page: Page, name: string): Promise<void> => {
  if (PICTURES) await page.screenshot({ path: `${PICTURES}/${name}.png` });
};

const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const bow = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };

type At = { worldId: string; storyId: number; id: (name: string) => number };

/** Sam against Walter, who is hard to bring down, with Sarah beside Sam: Sam acts first, then Sarah, then Walter. */
async function ready(request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The yard behind the house", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { worldId: world.id, storyId };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const casting = { ability: "wis", level: 3, slots: [2, 2, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [{ name: "Fire Bolt", per: null }, { name: "Cure Wounds", per: null }, { name: "Misty Step", per: null }, { name: "Burning Hands", per: null }, { name: "Web", per: null }, { name: "Sleep", per: null }, { name: "Shatter", per: null }] };
  const sheets = { "Sam Calloway": { hpMax: 24, ac: 15, initiative: 9, attacks: [longsword, bow], casting }, Sarah: { hpMax: 16, ac: 14, initiative: 8, attacks: [longsword] }, "Walter Brask": { hpMax: 60, ac: 12, initiative: -5, attacks: [longsword] } };
  for (const [name, { hpMax, ac, initiative, ...rest }] of Object.entries(sheets)) await json(await request.put(`/api/worlds/${at.worldId}/people/${id(name)}/sheet`, { data: { vitals: { ...vitals, hpMax, ac, initiative }, ...rest } }));
  return { ...at, id };
}

async function fight(page: Page, request: APIRequestContext, at: At, ground?: string): Promise<PlayState> {
  // The opening is written first.
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const state = await json<PlayState>(
    await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/fight`, {
      data: { do: "start", ...(ground ? { ground } : {}), fighters: [{ personId: at.id("Sam Calloway"), side: "with", surprised: false }, { personId: at.id("Sarah"), side: "with", surprised: false }, { personId: at.id("Walter Brask"), side: "against", surprised: false }] },
    }),
  );
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await doorsOpen(page);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(page.locator(".wipe")).toHaveCount(0);
  return state;
}

/** A finger that goes from one place to another, by the browser's own touches. */
async function swipe(page: Page, from: [number, number], to: [number, number], lift = true): Promise<() => Promise<void>> {
  const touch = await page.context().newCDPSession(page);
  const send = (type: string, points: [number, number][]) => touch.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  await send("touchStart", [from]);
  for (let n = 1; n <= 8; n++) await send("touchMove", [[from[0] + ((to[0] - from[0]) * n) / 8, from[1] + ((to[1] - from[1]) * n) / 8]]);
  const up = () => send("touchEnd", []).then(() => undefined);
  if (lift) await up();
  return up;
}

const view = (page: Page) => Promise.all(["data-cell", "data-left", "data-top"].map((a) => map(page).getAttribute(a)));
const middle = async (page: Page): Promise<number> => {
  const box = (await map(page).boundingBox())!;
  return box.y + box.height / 2;
};
const isIn = async (page: Page): Promise<void> => {
  await expect(chat(page)).toBeVisible();
  await expect.poll(async () => (await chat(page).boundingBox())!.x).toBe(0);
  await expect(map(page)).toBeHidden();
};
const isOut = async (page: Page): Promise<void> => {
  await expect(chat(page)).toBeHidden();
  await expect(map(page)).toBeVisible();
};

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("a swipe from the map's right edge brings it in, and one to the right goes back to the map as it was", async ({ page, request }) => {
    const at = await ready(request);
    await fight(page, request, at, "yard");
    await isOut(page);
    await expect(screen(page).locator(".fight-log")).toHaveCount(1);
    await picture(page, "phone-the-map");
    const before = await view(page);
    const y = await middle(page);

    // It goes along under the finger, and the map stays where it is.
    const up = await swipe(page, [350, y], [200, y], false);
    await expect(chat(page)).toBeVisible();
    // The browser may hold the finger's last step back until the next one.
    const x = async () => (await chat(page).boundingBox())!.x;
    await expect.poll(x).toBeLessThan(265);
    expect(await x()).toBeGreaterThanOrEqual(239);
    await picture(page, "phone-on-its-way");
    await up();
    await isIn(page);
    await picture(page, "phone-the-panel");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);

    // Up and down reads, and does not put it away.
    await swipe(page, [200, 300], [210, 500]);
    await isIn(page);
    await swipe(page, [100, 400], [330, 410]);
    await isOut(page);
    expect(await view(page)).toEqual(before);
    await expect(page.locator("[data-map-walk]")).toHaveCount(0);
  });

  test("in the middle of the map a finger still drags the map, and under it a swipe brings the panel in", async ({ page, request }) => {
    const at = await ready(request);
    await fight(page, request, at, "yard");
    const y = await middle(page);
    const before = await view(page);
    await swipe(page, [220, y], [120, y]);
    await isOut(page);
    expect(await view(page)).not.toEqual(before);
    // Close to the edge too, when it goes up or down.
    const dragged = await view(page);
    await swipe(page, [350, y], [345, y - 80]);
    await isOut(page);
    expect(await view(page)).not.toEqual(dragged);

    const under = (await turn(page).boundingBox())!;
    await swipe(page, [300, under.y + 8], [100, under.y + 12]);
    await isIn(page);
    // Back puts the panel away, and the fight is still there.
    await page.waitForTimeout(600);
    await page.goBack();
    await isOut(page);
    await expect(page).toHaveURL(/\/fight$/);
  });

  test("a press does it too: it says how many lines are new, and the narrator is told from the panel", async ({ page, request }) => {
    const at = await ready(request);
    await fight(page, request, at, "yard");
    await expect(page.locator("[data-unread]")).toHaveCount(0);
    expect((await opener(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await button(page, "All").tap();
    await page.locator('[data-token="Walter Brask"]').tap();
    await page.locator("[data-map-go]").tap();
    await expect(page.locator("[data-unread]")).toHaveText(/^\d+ new$/);
    await isOut(page);
    await picture(page, "phone-new-lines");

    await opener(page).tap();
    await isIn(page);
    const log = chat(page).locator(".fight-log");
    await expect(log).toContainText(/Sam Calloway (hits|misses) Walter Brask/);
    // It opens on the newest line.
    expect(await log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(5);
    const line = chat(page).getByLabel("Tell the narrator what you do");
    await line.fill("I kick over the bucket");
    await chat(page).getByRole("button", { name: "Tell", exact: true }).tap();
    await expect(log).toContainText("I kick over the bucket", { timeout: 15_000 });
    await expect(line).toHaveValue("", { timeout: 15_000 });
    await picture(page, "phone-told");
    await button(page, "Back to the map").tap();
    await isOut(page);
    await expect(page.locator("[data-unread]")).toHaveCount(0);
  });
});

test("on a PC it stays beside the map, with no panel", async ({ page, request }) => {
  const at = await ready(request);
  await fight(page, request, at, "yard");
  await expect(map(page)).toBeVisible();
  await expect(screen(page).locator(".fight-log")).toBeVisible();
  await expect(opener(page)).toBeHidden();
  await expect(button(page, "Back to the map")).toBeHidden();
  await expect(screen(page).getByLabel("Tell the narrator what you do")).toHaveCount(1);
  await picture(page, "pc-as-it-was");
});
