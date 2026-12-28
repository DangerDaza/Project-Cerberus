import { expect, test, type APIRequestContext, type APIResponse, type Locator, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Protection from Evil and Good (docs/rulebook.md R137). Walter Brask is an Undead by his sheet. Sam casts the spell on
// Sarah from the fight's screen: her card says so, Walter's blow at her is rolled with Disadvantage, and his charm
// does not take hold of her. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
const keeps = (page: Page) => screen(page).locator("[data-cast-keeps]");
/** The rule book's lines on the screen. */
const lines = (page: Page) => screen(page).locator(".book-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, spells: string[]) => ({ ability, level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const P = "Protection from Evil and Good";
const KEEPS =
  'The target is protected against Aberrations, Celestials, Elementals, Fey, Fiends and Undead for 10 minutes at most, while Protection from Evil and Good is held. The app rolls their attack rolls against the target with Disadvantage, leaves nothing of theirs on the target that is Charmed or Frightened, and gives a saving throw made again against what one of them already left Advantage. What somebody is, "Kind of creature" on their sheet says.';

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const diceOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
/** Each of these answers the story as it stands after: the roll it made is the last of its dice lines. */
const made = async (answer: Promise<APIResponse>): Promise<DiceRoll> => diceOf(await json<PlayState>(await answer)).at(-1)!;

/** A fight: Sam acts first, then Walter Brask, who is an Undead and can charm, then Sarah. */
async function begin(page: Page, request: APIRequestContext): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const all = {
    sam: { scores: { ...SCORES, wis: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("wis", [P]) },
    sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    walter: { kind: "Undead", scores: { ...SCORES, cha: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger], casting: casting("cha", ["Charm Person"]) },
  };
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: all[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, {
      data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] },
    }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at.sam);
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the spell's words stand on the screen. */
async function protect(page: Page, request: APIRequestContext, at: At, press: (at: Locator) => Promise<void>, looked: (parts: Locator[]) => Promise<void> = async () => {}): Promise<void> {
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps before it is cast, and somebody has to be named.
  await press(button(page, "Cast"));
  await press(spell(page, P));
  await expect(keeps(page)).toContainText(KEEPS);
  await expect(button(page, `Cast ${P}`)).toBeDisabled();
  await looked([keeps(page), button(page, `Cast ${P}`)]);
  await press(card(page, "Sarah"));
  await press(button(page, `Cast ${P}`));

  // It is on her, with no roll, and Sam holds it.
  await expect(lines(page).filter({ hasText: P }).last()).toContainText("Sarah: now protected from evil and good.", { timeout: 15_000 });
  await expect(card(page, "Sarah")).toContainText("protected from evil and good");
  await looked([card(page, "Sarah")]);

  // Walter's turn: an Undead's blow at her is rolled with Disadvantage, and at Sam as before.
  await json(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  const blow = await made(request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.walter, targetId: at.sarah, attack: "Dagger" } }));
  expect(blow.attack).toMatchObject({ mode: "disadvantage" });
  expect(blow.attack!.because).toContain("Protection from Evil and Good: Disadvantage against Sarah for an Undead.");

  // A round on, his charm fails her saving throw and still does not take hold of her.
  for (let n = 0; n < 3; n++) await json(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  const charm = await made(request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: "Charm Person", targets: [at.sarah] } }));
  expect(charm.cast).toMatchObject({ results: [{ targetId: at.sarah, save: { success: false } }] });
  expect(charm.gives ?? []).toEqual([]);
  expect(charm.cast!.own).toContain("Sarah cannot be Charmed by an Undead: Protection from Evil and Good.");
  await page.reload();
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
  await expect(lines(page).filter({ hasText: "Charm Person" }).last()).toContainText("Sarah cannot be Charmed by an Undead: Protection from Evil and Good.");
  await expect(card(page, "Sarah")).toContainText("protected from evil and good");
  await expect(card(page, "Sarah")).not.toContainText("Charmed");
}

test("Protection from Evil and Good from the screen: an Undead's blow has Disadvantage and their charm does not take hold", async ({ page, request }) => {
  const at = await begin(page, request);
  await protect(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await begin(page, request);
  await protect(page, request, at, (x) => x.tap(), async (parts) => {
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});
