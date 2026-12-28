import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet, openSheet } from "./helpers.ts";

// What kind of creature somebody is (docs/rulebook.md R128). Walter Brask's sheet is filled from the Skeleton's stat
// block on the page, which brings "Undead" with it. In a fight Sam chooses Hold Person: the screen says beforehand
// that it is for a Humanoid, the casting at Walter Brask is refused with the reason and spends nothing, and the same
// spell at Callum Reyes, a person, is cast. A sheet's page can say a kind by hand. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const forKind = (page: Page) => screen(page).locator("[data-cast-kind]");
const kindOn = (sheet: Locator) => sheet.locator("[data-sheet-kind]");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const HP = "Hold Person";
const AF = "Animal Friendship";
const FOR = "It is for a Humanoid: not cast at any other kind of creature.";
const REFUSED = "Hold Person is for a Humanoid, and Walter Brask is an Undead.";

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
const castsOf = (state: PlayState, who: number): DiceRoll[] => state.messages.flatMap((m) => (m.dice?.cast?.personId === who ? [m.dice] : []));
const slotsOf = (state: PlayState, who: number): number[] => state.rulebook!.casting!.find((c) => c.personId === who)!.slots.map((s) => s.left);
const kindOf = async (request: APIRequestContext, at: At, who: number): Promise<string | undefined> => (await json<RulebookWorldView>(await request.get(`/api/worlds/${at.worldId}/rulebook`))).sheets[who]?.kind;

/** A story with Sarah, Walter Brask and Callum Reyes in its scene, played the Full way, each with a plain sheet; Sam casts. */
async function made(request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "What came up the cellar steps",
        playerId: id("Sam Calloway"),
        scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" },
        castIds: [id("Sarah"), id("Walter Brask"), id("Callum Reyes")],
        opening: "Sam gets home from a late shift, and something is on the cellar steps.",
      },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask"), callum: id("Callum Reyes") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const sheets = {
    sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [HP, AF]) },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
    walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 2 }, attacks: [dagger] },
    callum: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
  };
  for (const who of ["sam", "sarah", "walter", "callum"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: sheets[who] }));
  return at;
}

/** Walter Brask's sheet is filled from the Skeleton's stat block on the page. `looked` is asked while the choice shows. */
async function skeleton(page: Page, request: APIRequestContext, at: At, press: (x: Locator) => Promise<void>, looked: (sheet: Locator) => Promise<void> = async () => {}): Promise<void> {
  const sheet = await openSheet(page, at.worldId, "Walter Brask");
  // A sheet by hand says no kind until it is told one.
  await expect(kindOn(sheet)).toHaveValue("");
  await sheet.locator(".field").filter({ has: page.locator(".field-label").getByText("Take the numbers from the rule book", { exact: true }) }).locator("input").fill("Skeleton");
  await press(sheet.getByRole("button", { name: /^Skeleton/ }).first());
  await expect(kindOn(sheet)).toHaveValue("Undead");
  await looked(sheet);
  await press(sheet.getByRole("button", { name: "Save" }));
  await expect(sheet).toBeHidden();
  expect(await kindOf(request, at, at.walter)).toBe("Undead");
  expect(await kindOf(request, at, at.callum)).toBeUndefined();
}

/** A fight begun in it: Sam first, against the others. The fight's screen is open. */
async function begin(page: Page, request: APIRequestContext, at: At): Promise<void> {
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, {
      data: {
        do: "start",
        fighters: [
          { personId: at.sam, side: "with", surprised: false },
          { personId: at.sarah, side: "with", surprised: false },
          { personId: at.walter, side: "against", surprised: false },
          { personId: at.callum, side: "against", surprised: false },
        ],
      },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

/** Hold Person at the Skeleton, then at a person. `looked` is asked while the refusal stands on the screen. */
async function held(page: Page, request: APIRequestContext, at: At, press: (x: Locator) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");
  const before = await stateOf(request, at);
  expect(slotsOf(before, at.sam)).toEqual([4, 3]);
  await press(button(page, "Cast"));
  await press(spell(page, HP));
  await expect(forKind(page)).toHaveText(FOR);
  await press(card(page, "Walter Brask"));
  await press(button(page, "Cast Hold Person"));
  await expect(page.getByRole("alert").filter({ hasText: REFUSED })).toBeVisible({ timeout: 15_000 });
  await looked();
  // Nothing was cast and nothing was spent.
  const refused = await stateOf(request, at);
  expect(castsOf(refused, at.sam)).toEqual([]);
  expect(slotsOf(refused, at.sam)).toEqual([4, 3]);
  expect(refused.messages).toHaveLength(before.messages.length);
  await expect(card(page, "Walter Brask")).not.toContainText("paralyzed");

  // The same spell at Callum Reyes, a person whose sheet says no kind: his saving throw is a 12 against Sam's 14.
  await press(card(page, "Callum Reyes"));
  await press(button(page, "Cast Hold Person"));
  await expect.poll(async () => castsOf(await stateOf(request, at), at.sam).length, { timeout: 15_000 }).toBe(1);
  const cast = await stateOf(request, at);
  expect(castsOf(cast, at.sam)[0]!.cast).toMatchObject({ spell: HP, slot: 2, results: [{ targetId: at.callum, save: { dc: 14, success: false } }] });
  expect(slotsOf(cast, at.sam)).toEqual([4, 2]);
  await expect(card(page, "Callum Reyes")).toContainText("paralyzed", { timeout: 15_000 });
}

test("a stat block brings its kind to a sheet, and a spell for a Humanoid is refused at a Skeleton and cast at a person", async ({ page, request }) => {
  const at = await made(request);
  await skeleton(page, request, at, (x) => x.click());
  await begin(page, request, at);
  await held(page, request, at, (x) => x.click());
});

test("a sheet's page says a kind by hand, and the spells go by it", async ({ page, request }) => {
  const at = await made(request);
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  // Sarah is a person: Animal Friendship is refused, and the refusal says where a sheet says otherwise.
  const no = await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sam, spell: AF, targets: [at.sarah] } });
  expect(no.status()).toBe(409);
  expect(((await no.json()) as { error: string }).error).toBe(
    'Animal Friendship is for a Beast, and Sarah is a Humanoid. Their sheet does not say what they are, and anyone it does not say of is taken as a Humanoid: "Kind of creature" on their sheet changes it.',
  );

  // Her sheet's page says she is a Beast.
  const sheet = await openSheet(page, at.worldId, "Sarah");
  await expect(kindOn(sheet)).toHaveValue("");
  await expect(kindOn(sheet).locator("option")).toHaveText(["Not said", "Aberration", "Beast", "Celestial", "Construct", "Dragon", "Elemental", "Fey", "Fiend", "Giant", "Humanoid", "Monstrosity", "Ooze", "Plant", "Undead"]);
  await kindOn(sheet).selectOption("Beast");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  expect(await kindOf(request, at, at.sarah)).toBe("Beast");
  // Opened again it is as it was saved.
  const again = await openSheet(page, at.worldId, "Sarah");
  await expect(kindOn(again)).toHaveValue("Beast");
  await again.getByRole("button", { name: "Cancel" }).click();
  await expect(again).toBeHidden();

  // Now Animal Friendship is cast at her, and Hold Person is not.
  const yes = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sam, spell: AF, targets: [at.sarah] } }));
  expect(castsOf(yes, at.sam).at(-1)!.cast).toMatchObject({ spell: AF, results: [{ targetId: at.sarah }] });
  const held = await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sam, spell: HP, targets: [at.sarah] } });
  expect(held.status()).toBe(409);
  expect(((await held.json()) as { error: string }).error).toBe("Hold Person is for a Humanoid, and Sarah is a Beast.");
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await made(request);
  const fits = async (boxes: ({ x: number; width: number } | null)[]): Promise<void> => {
    for (const box of boxes) {
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  };
  await skeleton(page, request, at, (x) => x.tap(), async (sheet) => fits([await kindOn(sheet).boundingBox()]));
  await begin(page, request, at);
  await held(page, request, at, (x) => x.tap(), async () => fits([await forKind(page).boundingBox(), await page.getByRole("alert").filter({ hasText: REFUSED }).boundingBox()]));
  await context.close();
});
