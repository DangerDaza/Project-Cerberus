import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// The rules that ask what kind of creature somebody is go by their sheet (docs/rulebook.md R129). Sam is a Cleric of
// level 5 and Walter Brask's sheet says Undead. Under Features, Turn Undead offers Walter Brask alone: he is turned
// and seared. Sarah, a person, cannot be turned, and the try spends nothing. Once no sheet in the scene says Undead
// the form has nobody to tick and says why. A Construct makes Shatter's saving throw with Disadvantage, and the line
// of the dice says so. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const uses = (page: Page) => page.getByRole("group", { name: "Class features" });
const turnUndead = (page: Page) => uses(page).locator('[data-action="turn-undead"]');
const ticks = (page: Page) => uses(page).getByRole("group", { name: "The Undead turned" });
const bookLines = (page: Page) => page.locator(".book-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const mace = { name: "Mace", reach: "melee", span: "reach 5 ft.", bonus: 2, damage: [{ count: 1, sides: 6, plus: 0, kind: "Bludgeoning" }], rider: "" };
const plain = (initiative: number, more: Record<string, unknown> = {}) => ({ scores: { ...SCORES, wis: 10 }, proficiency: 2, vitals: { ...vitals, hpMax: 80, ac: 12, initiative }, attacks: [mace], ...more });

const NONE = 'Nobody here is an Undead by their sheet: "Kind of creature" on a sheet says what somebody is.';
const NOT_SARAH = 'Turn Undead is for an Undead, and Sarah is a Humanoid. Their sheet does not say what they are, and anyone it does not say of is taken as a Humanoid: "Kind of creature" on their sheet changes it.';

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
  callum: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const rollsOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
const sheetTo = async (request: APIRequestContext, at: At, who: number, sheet: unknown): Promise<void> => {
  await json(await request.put(`/api/worlds/${at.worldId}/people/${who}/sheet`, { data: sheet }));
};

/** A story played the Full way with Sarah, Walter Brask and Callum Reyes in its scene. Sam is a Cleric of level 5 who knows Shatter; Walter Brask's sheet says Undead and Callum Reyes's Construct. */
async function made(request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "What the old chapel kept",
        playerId: id("Sam Calloway"),
        scene: { place: "The chapel at the end of the street", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Sarah"), id("Walter Brask"), id("Callum Reyes")],
        opening: "Sam pushes the chapel door open, and something inside turns to look.",
      },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask"), callum: id("Callum Reyes") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  await sheetTo(request, at, at.sam, {
    remade: true,
    scores: SCORES,
    proficiency: 3,
    vitals: { ...vitals, hpMax: 80, ac: 16, initiative: 9 },
    attacks: [mace],
    casting: { ability: "wis", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: [{ name: "Shatter", per: 0, asLevel: 0 }] },
    character: { cls: "class:cleric", level: 5, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: true } },
  });
  await sheetTo(request, at, at.sarah, plain(4));
  await sheetTo(request, at, at.walter, plain(2, { kind: "Undead" }));
  await sheetTo(request, at, at.callum, plain(0, { kind: "Construct" }));
  return at;
}

/** The story's page, read afresh, with Turn Undead open under Features. */
async function opened(page: Page, at: At, press: (x: Locator) => Promise<void>): Promise<void> {
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  await press(page.getByRole("button", { name: "Features", exact: true }));
  await press(turnUndead(page).locator(".use-name"));
  await expect(ticks(page)).toBeVisible();
}

/** Walter Brask is the only one offered, and is turned. `looked` is asked while the form stands open. */
async function turned(page: Page, request: APIRequestContext, at: At, press: (x: Locator) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await opened(page, at, press);
  await expect(ticks(page).locator("label.check")).toHaveText(["Walter Brask"]);
  await looked();
  const tick = ticks(page).getByRole("checkbox", { name: "Walter Brask" });
  if (!(await tick.isChecked())) await press(ticks(page).locator("label.check"));
  await expect(tick).toBeChecked();
  await press(uses(page).locator("[data-use-go]"));
  await expect(bookLines(page).last()).toContainText("Sam Calloway presents their Holy Symbol and censures the Undead.", { timeout: 15_000 });
  // His saving throw is a 12 against Sam's 14, and Sear Undead's three d8 are 9 Radiant damage.
  const line = rollsOf(await stateOf(request, at)).filter((r) => r.use?.action === "turn-undead");
  expect(line).toHaveLength(1);
  expect(line[0]!.use).toMatchObject({ saves: [{ targetId: at.walter, ability: "wis", dc: 14, success: false }], results: [{ book: { type: "damage", personId: at.walter, kind: "Radiant", amount: 9 } }] });
  expect(line[0]!.use!.notes!.join(" ")).not.toContain("theirs to say");
}

test("Turn Undead offers who is an Undead by their sheet, turns him, and has nobody to tick once no sheet says so", async ({ page, request }) => {
  const at = await made(request);
  await turned(page, request, at, (x) => x.click());

  // A person cannot be turned, whatever is sent: refused with the reason, and nothing is spent or written.
  const before = await stateOf(request, at);
  const no = await request.post(`${storyOf(at)}/book/use`, { data: { personId: at.sam, action: "turn-undead", targets: [at.sarah] } });
  expect(no.status()).toBe(409);
  expect(((await no.json()) as { error: string }).error).toBe(NOT_SARAH);
  const after = await stateOf(request, at);
  expect(after.messages).toHaveLength(before.messages.length);
  expect(rollsOf(after).filter((r) => r.use?.action === "turn-undead")).toHaveLength(1);

  // Walter Brask's sheet says something else now: nobody is left to tick, and the form says why.
  await sheetTo(request, at, at.walter, plain(2, { kind: "Beast" }));
  await opened(page, at, (x) => x.click());
  await expect(ticks(page).locator("label.check")).toHaveCount(0);
  await expect(uses(page).locator("[data-use-go]")).toBeDisabled();
  await expect(uses(page)).toContainText(NONE);
});

test("a Construct makes Shatter's saving throw with Disadvantage, and the line of the dice says so", async ({ page, request }) => {
  const at = await made(request);
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sam, spell: "Shatter", targets: [at.callum, at.sarah] } }));
  const line = rollsOf(cast).find((r) => r.cast?.spell === "Shatter")!;
  const [construct, person] = line.cast!.results;
  expect(construct!.save).toMatchObject({ mode: "disadvantage", because: ["Shatter: Disadvantage for a Construct."] });
  expect(person!.save).toMatchObject({ mode: "normal", because: [] });
  await page.reload();
  await finished(page);
  // The short line says what came of it, and its dice say why.
  await expect(bookLines(page).last()).toContainText("Callum Reyes: fails the save, 9 Thunder damage");
  await bookLines(page).last().getByRole("button", { name: "Dice" }).click();
  await expect(bookLines(page).last().getByText("Shatter: Disadvantage for a Construct.")).toBeVisible();
});

test("on a phone Turn Undead's tick is pressed with a thumb, and nothing runs off the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await made(request);
  const fits = async (): Promise<void> => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  };
  await turned(
    page,
    request,
    at,
    async (x) => {
      await x.scrollIntoViewIfNeeded();
      await x.tap();
    },
    async () => {
      const label = ticks(page).locator("label.check");
      await label.scrollIntoViewIfNeeded();
      expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await fits();
    },
  );
  await fits();
  // With nobody to tick the reason stands on the screen, within its sides.
  await sheetTo(request, at, at.walter, plain(2, { kind: "Beast" }));
  await opened(page, at, async (x) => {
    await x.scrollIntoViewIfNeeded();
    await x.tap();
  });
  await expect(uses(page)).toContainText(NONE);
  await fits();
  await context.close();
});
