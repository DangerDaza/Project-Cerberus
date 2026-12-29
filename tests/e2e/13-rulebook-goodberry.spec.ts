import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { choose, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Goodberry (docs/rulebook.md R145). Sam casts it and holds ten berries. On the Hit Points screen "Eat a berry" is
// one more thing that can happen: it restores 1 Hit Point and leaves nine. In a fight his card says what he holds,
// "Eat a berry" among his moves takes his Bonus Action and not his action, and a second one has to wait for his
// next turn. On Sarah's turn she eats one of his. At a desk and on a phone.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const leftOf = (page: Page, what: string) => page.locator(`[data-left="${what}"]`);
const berry = (page: Page) => screen(page).locator("[data-berry]");
const hp = (page: Page) => page.getByRole("form", { name: "Hit Points" });

const GB = "Goodberry";
const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const fightPage = (at: At): string => `/#/world/${at.worldId}/story/${at.storyId}/fight`;
const hpNow = async (request: APIRequestContext, at: At, who: number): Promise<number> => (await json<PlayState>(await request.get(storyOf(at)))).rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;

/** A story played the Full way: Sam has the spell and is 10 Hit Points short of his 30. The opening is written. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The yard behind the house", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 30, ac: 12, initiative: 9 }, attacks: [dagger], casting: { ability: "wis", level: 1, slots: [2], pact: null, dc: null, attack: null, spells: [{ name: GB, per: null }] } },
    sarah: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 30, ac: 12, initiative: 5 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 2, vitals: { ...vitals, hpMax: 30, ac: 12, initiative: -5 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  await json(await request.post(`${storyOf(at)}/book/hp`, { data: { action: "damage", personId: at.sam, amount: 10 } }));
  return at;
}

interface Hands {
  press: (at: Locator) => Promise<void>;
  /** Asked with what should be inside the screen's width. */
  looked: (parts: Locator[]) => Promise<void>;
}

/** The whole of it, with a mouse or a thumb. */
async function berries(page: Page, request: APIRequestContext, at: At, hands: Hands): Promise<void> {
  // Nobody holds a berry yet: the Hit Points screen does not offer one.
  await page.reload();
  await finished(page);
  await hands.press(page.getByRole("button", { name: "Hit Points", exact: true }));
  await expect(hp(page)).toBeVisible();
  await expect(hp(page).getByRole("group", { name: "What happens", exact: true }).getByRole("button", { name: /^Eat a berry/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Sam casts it: ten berries, his for a day.
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sam, spell: GB, targets: [] } }));
  expect(cast.rulebook!.lasting!.filter((g) => g.what === "berries").map((g) => [g.personId, g.amount, g.minutes])).toEqual([[at.sam, 10, 1440]]);
  await page.reload();
  await finished(page);
  await expect(page.locator(".book-line").last()).toContainText("Sam Calloway casts Goodberry");

  // On the Hit Points screen: one more thing that can happen, and what it will do before it is pressed.
  await hands.press(page.getByRole("button", { name: "Hit Points", exact: true }));
  await choose(hp(page), "Who", "Sam Calloway");
  await choose(hp(page), "What happens", "Eat a berry");
  await expect(hp(page).locator("[data-hp-now]")).toHaveText("Sam Calloway eats one of their 10 berries of Goodberry and regains 1 Hit Point.");
  await hands.looked([hp(page).locator("[data-hp-now]"), hp(page).getByRole("button", { name: "Eat it", exact: true })]);
  await hands.press(hp(page).getByRole("button", { name: "Eat it", exact: true }));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".book-line").last()).toContainText("Sam Calloway eats one of the berries of Goodberry.");
  await expect(page.locator(".book-line").last()).toContainText("Sam Calloway has 9 berries left.");
  // The short line of it says what was eaten.
  await expect(page.locator(".book-line").last()).toContainText("Sam Calloway eats a berry and is healed by 1. Sam Calloway is hurt. Sam Calloway has 9 berries left.");
  expect(await hpNow(request, at, at.sam)).toBe(21);

  // A fight: Sam acts first, then Sarah, then Walter Brask.
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, {
      data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-fight-turn]")).toHaveText("Your turn");
  await expect(page.locator(".wipe")).toHaveCount(0);
  await expect(card(page, "Sam Calloway")).toContainText("holds 9 berries");
  await expect(card(page, "Sarah")).not.toContainText("berries");

  // Among his moves: it takes his Bonus Action, and his action is still his.
  await expect(berry(page)).toHaveText("Eat a berry");
  await expect(berry(page)).toBeEnabled();
  await hands.looked([berry(page), card(page, "Sam Calloway")]);
  await hands.press(berry(page));
  await expect(screen(page).locator(".fight-log")).toContainText("Sam Calloway eats one of the berries of Goodberry", { timeout: 15_000 });
  await expect(screen(page).locator(".fight-log")).toContainText("Sam Calloway eats a berry and is healed by 1. Sam Calloway is hurt. Sam Calloway has 8 berries left.");
  await expect(leftOf(page, "Bonus Action")).toContainText("used");
  await expect(leftOf(page, "Action")).not.toContainText("used");
  await expect(card(page, "Sam Calloway")).toContainText("holds 8 berries");
  expect(await hpNow(request, at, at.sam)).toBe(22);
  // A turn holds one Bonus Action: the next berry waits for his next turn.
  await expect(berry(page)).toBeDisabled();
  await expect(berry(page)).toHaveAttribute("title", "Their Bonus Action is used this turn.");

  // Sarah's turn: she holds none, and eats one of his.
  await page.goto("about:blank");
  expect((await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }))).rulebook!.fight!.turn).toBe(at.sarah);
  await page.goto(fightPage(at));
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-fight-turn]")).toHaveText("Sarah's turn");
  await expect(berry(page)).toBeEnabled();
  await expect(berry(page)).toHaveAttribute("data-berry", String(at.sam));
  await hands.press(berry(page));
  await expect(screen(page).locator(".fight-log")).toContainText("Sarah eats one of Sam Calloway's berries of Goodberry", { timeout: 15_000 });
  await expect(screen(page).locator(".fight-log")).toContainText("Sarah is unhurt already, and it restores nothing.");
  await expect(screen(page).locator(".fight-log")).toContainText("Sarah eats a berry, and it restores nothing. Sarah is unhurt. Sam Calloway has 7 berries left.");
  await expect(card(page, "Sam Calloway")).toContainText("holds 7 berries");
  await hands.looked([card(page, "Sam Calloway")]);
}

test("Goodberry: ten berries their caster holds, eaten one at a time from the Hit Points screen and in a fight for the Bonus Action", async ({ page, request }) => {
  const at = await begin(page, request);
  await berries(page, request, at, { press: (x) => x.click(), looked: async () => {} });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("the same is done with a thumb, and nothing runs over the side", async ({ page, request }) => {
    const at = await begin(page, request);
    await berries(page, request, at, {
      press: (x) => x.tap(),
      looked: async (parts) => {
        for (const part of parts) {
          const box = await part.boundingBox();
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(390);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      },
    });
  });
});
