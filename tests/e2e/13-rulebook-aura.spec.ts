import { expect, test, type APIRequestContext, type APIResponse, type Page } from "@playwright/test";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { finished, json, openStory } from "./helpers.ts";

// A Paladin's Aura of Protection for the allies who stand in it (docs/rulebook.md R95). Under the Paladin's
// Features the player ticks who stands in the aura; from then on the app adds the Paladin's bonus to every saving
// throw it rolls for them, a Death Saving Throw among them, and their fear does not count while they stand there.
//
// The test server's d20 always comes up 12 and every other die 3.

// Charisma 16: the aura adds 3.
const SCORES = { str: 16, dex: 12, con: 14, int: 10, wis: 12, cha: 16 };
const vitals = { hpMax: 60, ac: 16, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true };
const paladin = (level: number) => ({
  remade: true,
  scores: SCORES,
  proficiency: 4,
  vitals,
  attacks: [{ name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 7, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" }],
  character: { cls: "class:paladin", level, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: true } },
});
const plain = { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, vitals: { ...vitals, hpMax: 20, ac: 10, initiative: 0 } };
const FRIGHTENED = { name: "Frightened", rank: "danger", must: "", cant: "Willingly move closer to what frightens them", endsWhen: "What frightens them is gone, or the fear wears off", changes: "", cause: "", target: "", how: "", strength: 2, seen: "open" };

const uses = (page: Page) => page.getByRole("group", { name: "Class features" });
const bookLines = (page: Page) => page.locator(".book-line");
const ticks = (page: Page) => uses(page).getByRole("group", { name: "Who stands in it" });

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

/** A story played the Full way: Sam Calloway is a Paladin of a level, and Sarah has a sheet with nothing on it to help her. */
async function begin(page: Page, request: APIRequestContext, level: number): Promise<At> {
  const made = await openStory(page, request);
  const state = await json<PlayState>(await request.get(`/api/worlds/${made.worldId}/stories/${made.storyId}`));
  const at = { ...made, sam: state.story.playerId, sarah: state.people.find((p) => p.name === "Sarah")!.id };
  await json(await request.put(`/api/worlds/${made.worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${made.worldId}/people/${at.sam}/sheet`, { data: paladin(level) }));
  await json(await request.put(`/api/worlds/${made.worldId}/people/${at.sarah}/sheet`, { data: plain }));
  return at;
}

/** The story read afresh, so that whichever screen was open is closed. */
async function afresh(page: Page): Promise<void> {
  await page.reload();
  await finished(page);
}

/** Each of these answers the story as it stands after: the roll it made is the last of its dice lines. */
const made = async (answer: Promise<APIResponse>): Promise<DiceRoll> => (await json<PlayState>(await answer)).messages.flatMap((m) => (m.dice ? [m.dice] : [])).at(-1)!;
const check = (request: APIRequestContext, at: At, who: number, kind: "save" | "check", dc: number): Promise<DiceRoll> => made(request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/check`, { data: { personId: who, kind, ability: "wis", dc } }));
const save = (request: APIRequestContext, at: At, who: number): Promise<DiceRoll> => check(request, at, who, "save", 14);
const hp = (request: APIRequestContext, at: At, data: object): Promise<DiceRoll> => made(request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/hp`, { data }));

async function rolls(request: APIRequestContext, at: At): Promise<DiceRoll[]> {
  const state = await json<PlayState>(await request.get(`/api/worlds/${at.worldId}/stories/${at.storyId}`));
  return state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
}

test("a Paladin's player ticks who stands in the aura, and the app adds it to that ally's saving throws from then on", async ({ page, request }) => {
  const at = await begin(page, request, 10);
  // Before anything is said, Sarah's saving throw is her own: 12 on the die against 14.
  const alone = await save(request, at, at.sarah);
  expect(alone).toMatchObject({ total: 12, check: { success: false } });
  await afresh(page);

  await page.getByRole("button", { name: "Features", exact: true }).click();
  await uses(page).locator('[data-action="aura"] .use-name').click();
  await expect(uses(page).locator("[data-use-says]")).toHaveText(
    "No action, and at any time: tick the allies who stand within 10 feet of them. From then on the app adds + 3 to every saving throw it rolls for each of them, and while they stand there they cannot be Charmed or Frightened. It stands until it is said anew or the scene ends.",
  );
  // The Paladin is always in their own aura, and is not on the list.
  await expect(ticks(page).locator("label")).not.toContainText(["Sam Calloway"]);
  await ticks(page).getByLabel("Sarah").check();
  await uses(page).locator("[data-use-go]").click();
  await expect(bookLines(page).last()).toContainText("Sarah stands within 10 feet of Sam Calloway, in their Aura of Protection.");
  await expect(bookLines(page).last()).toContainText("They add + 3 to every saving throw the app rolls for them, a Death Saving Throw among them");

  // Where the Features say how things stand, it says who stands in it. The screen is gone once something is used, so it is opened again.
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses(page).locator("[data-use-on]").first()).toContainText("Aura of Protection (Sarah stands in it)");

  // The same saving throw now has the aura's 3: 15 against 14, and the line says where it came from.
  const helped = await save(request, at, at.sarah);
  expect(helped).toMatchObject({ total: 15, check: { success: true } });
  expect(helped.check!.because).toContain("Aura of Protection (Sam Calloway): +3.");
  await afresh(page);
  await expect(page.locator(".check-line").last()).toContainText("Aura of Protection (Sam Calloway): +3.");

  // Her fear is given by hand as ever, and does not count while she stands there: no Disadvantage on a check.
  await json(await request.post(`/api/worlds/${at.worldId}/people/${at.sarah}/conditions`, { data: { ...FRIGHTENED, storyId: at.storyId } }));
  const calm = await check(request, at, at.sarah, "check", 10);
  expect(calm.check).toMatchObject({ mode: "normal" });

  // Down and dying, her Death Saving Throw has it too.
  await hp(request, at, { action: "damage", personId: at.sarah, amount: 20 });
  const death = await hp(request, at, { action: "death-save", personId: at.sarah });
  expect(death).toMatchObject({ rolled: 12, bonus: 3, total: 15, book: { type: "death-save", plus: { amount: 3, by: "Sam Calloway" } } });
  await afresh(page);
  await expect(bookLines(page).last()).toContainText("Death Saving Throw for Sarah: d20 rolled 12, plus 3 for Sam Calloway's Aura of Protection, total 15. Succeeded.");
  await hp(request, at, { action: "heal", personId: at.sarah, amount: 5 });
  await afresh(page);

  // Nobody stands in it any more: the bonus is gone, and her fear counts again.
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await uses(page).locator('[data-action="aura-clear"] .use-name').click();
  await uses(page).locator("[data-use-go]").click();
  await expect(bookLines(page).last()).toContainText("Nobody but Sam Calloway stands in their Aura of Protection now.");
  const after = await save(request, at, at.sarah);
  expect(after.check!.because.join(" ")).not.toContain("Aura of Protection");
  expect(after).toMatchObject({ total: 12 });
  // Frightened: Disadvantage on ability checks, as before she stood there.
  expect((await check(request, at, at.sarah, "check", 10)).check).toMatchObject({ mode: "disadvantage" });
  const said = (await rolls(request, at)).filter((r) => r.use?.action === "aura" || r.use?.action === "aura-clear");
  expect(said.map((r) => r.use!.aura)).toEqual([[at.sarah], []]);
});

test("a Paladin of level 5 has no aura to say anything of", async ({ page, request }) => {
  const at = await begin(page, request, 5);
  await afresh(page);
  await page.getByRole("button", { name: "Features", exact: true }).click();
  await expect(uses(page).locator('[data-action="lay-on-hands"]')).toBeVisible();
  await expect(uses(page).locator('[data-action="aura"]')).toHaveCount(0);
  const refused = await request.post(`/api/worlds/${at.worldId}/stories/${at.storyId}/book/use`, { data: { personId: at.sam, action: "aura", targets: [at.sarah] } });
  expect(refused.status()).toBeGreaterThanOrEqual(400);
});

test("on a phone the aura's ticks are pressed with a thumb, and nothing runs off the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await begin(page, request, 18);
  await afresh(page);
  await page.getByRole("button", { name: "Features", exact: true }).tap();
  const name = uses(page).locator('[data-action="aura"] .use-name');
  await name.scrollIntoViewIfNeeded();
  expect((await name.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await name.tap();
  await expect(uses(page).locator("[data-use-says]")).toContainText("tick the allies who stand within 30 feet of them");
  const tick = ticks(page).locator("label", { hasText: "Sarah" });
  // Brought to the middle of the screen, clear of the foot that holds the Use button.
  await tick.evaluate((el) => el.scrollIntoView({ block: "center" }));
  expect((await tick.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await tick.tap();
  // The button's name is long: it stands under the words beside it, and the foot of the screen stays a foot.
  expect((await uses(page).locator(".roll-now").boundingBox())!.height).toBeLessThan(230);
  await uses(page).locator("[data-use-go]").tap();
  await expect(bookLines(page).last()).toContainText("Sarah stands within 30 feet of Sam Calloway, in their Aura of Protection.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});
