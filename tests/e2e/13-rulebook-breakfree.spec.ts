import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Held in place by a spell (docs/rulebook.md R106). Walter Brask's Entangle holds Sam and Sarah: the fight's screen
// offers each of them the check that breaks it in their own turn, Sam makes it and Sarah does not, and neither walks
// up to strike while their Speed is 0. Then the other way round: Sam's Entangle holds Walter Brask, whom the app
// plays, and he strains against it; and Sam's Ensnaring Strike hurts him as his turn begins. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
/** The rule book's lines on the screen, and what was told to the narrator or done at a command. */
const lines = (page: Page) => screen(page).locator(".book-line, [data-fight-told]");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, slots: number[], spells: string[]) => ({ ability, level: 3, slots, pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const diceOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
const hpOf = (state: PlayState, who: number): number => state.rulebook!.standing!.find((s) => s.personId === who)!.standing.hp;

/** A story with Sarah and Walter Brask in its scene and a fight begun, Sam and Sarah against Walter Brask. */
async function begin(page: Page, request: APIRequestContext, sheets: { sam: object; sarah: object; walter: object }, first: "sam" | "walter"): Promise<At> {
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
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: sheets[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] } }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at[first]);
  return at;
}

async function open(page: Page, at: At): Promise<void> {
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

/**
 * Walter Brask acts first, and his Entangle is cast at Sam and Sarah before the screen opens. His spell save DC is 15
 * (8 + 3 + 4). Sam's Strength saving throw is 14 (12 + 2) and fails; his Strength (Athletics) check is 17
 * (12 + 2 + 3, he is proficient) and breaks it. Sarah adds nothing to either: 12 fails both.
 */
async function held(page: Page, request: APIRequestContext): Promise<At> {
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, str: 14 }, proficiency: 3, skills: ["athletics"], vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 4 }, attacks: [dagger] },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, cha: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("cha", [1], ["Entangle"]) },
    },
    "walter",
  );
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: "Entangle", targets: [at.sam, at.sarah] } }));
  const made = diceOf(cast).at(-1)!;
  expect(made.cast!.results.map((r) => r.save?.success)).toEqual([false, false]);
  expect(made.gives).toMatchObject([
    { what: "restrained", personId: at.sam, by: at.walter, source: "Entangle", breaks: 15 },
    { what: "restrained", personId: at.sarah, by: at.walter, source: "Entangle", breaks: 15 },
    // Whoever it is cast around stands in its plants as well (docs/rulebook.md R111).
    { what: "within", personId: at.sam, by: at.walter, source: "Entangle", out: 20 },
    { what: "within", personId: at.sarah, by: at.walter, source: "Entangle", out: 20 },
  ]);
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while the screen offers Sam the check. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Sam Calloway")).toContainText("restrained");
  await expect(card(page, "Sarah")).toContainText("restrained");
  const free = button(page, "Break free of Entangle");
  await expect(free).toBeVisible();
  await expect(free).toHaveAttribute("title", "Their action: a Strength (Athletics) check against 15");
  await looked();

  // Nobody with a Speed of 0 walks up to strike: nobody has struck anybody by hand yet, so nobody is within reach.
  // A press on Walter Brask's card is a blow with what is in hand, and the screen says why it is refused.
  await press(card(page, "Walter Brask"));
  await expect(page.getByText("Sam Calloway's Speed is 0, and Walter Brask is not within their reach. Nobody is within their reach.", { exact: false })).toBeVisible({ timeout: 15_000 });
  const refused = await request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.sam, targetId: at.walter, attack: "Dagger" } });
  expect(refused.status()).toBe(409);
  expect(JSON.stringify(await refused.json())).toContain("Sam Calloway's Speed is 0, and Walter Brask is not within their reach. Nobody is within their reach.");
  expect(diceOf(await stateOf(request, at)).some((d) => d.attack)).toBe(false);

  // Sam's action: 17 against 15. He is free, and Entangle goes on holding Sarah.
  await press(free);
  await expect(lines(page).filter({ hasText: "Sam Calloway strains to break free of Entangle." })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sam Calloway")).not.toContainText("restrained");
  await expect(card(page, "Sarah")).toContainText("restrained");
  await expect(free).toHaveCount(0);
  const first = await stateOf(request, at);
  const broke = diceOf(first).at(-1)!;
  expect(broke.use).toMatchObject({ personId: at.sam, action: "break-free", name: "Break free" });
  expect(broke.use!.saves![0]).toMatchObject({ ability: "str", skill: "athletics", dc: 15, dice: [12], bonus: 5, success: true });
  expect(broke.spends).toMatchObject({ personId: at.sam, costs: ["action"] });
  expect(broke.lifts).toEqual([{ personId: at.sam, what: "restrained", by: at.walter, source: "Entangle" }]);
  expect(first.rulebook!.casting!.find((c) => c.personId === at.walter)!.holding).toBe("Entangle");

  // Sarah's turn, and her action: 12 against 15. Entangle holds, and her action is spent.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await expect(free).toBeVisible();
  await press(free);
  await expect(lines(page).filter({ hasText: "Sarah strains to break free of Entangle." })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sarah")).toContainText("restrained");
  await expect(free).toBeDisabled();
  const second = diceOf(await stateOf(request, at)).at(-1)!;
  expect(second.use).toMatchObject({ personId: at.sarah, action: "break-free" });
  expect(second.use!.saves![0]).toMatchObject({ dc: 15, dice: [12], bonus: 0, success: false });
  expect(second.lifts ?? []).toEqual([]);

  // Walter Brask's turn is the app's, and the fight goes on.
  await press(button(page, "End turn"));
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });
  await expect(card(page, "Sarah")).toContainText("restrained");
}

test("whoever Entangle holds is offered the check that breaks it, in their own turn", async ({ page, request }) => {
  const at = await held(page, request);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await held(page, request);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    const box = (await button(page, "Break free of Entangle").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("an enemy the app plays strains against Entangle, and Ensnaring Strike hurts him as his turn begins", async ({ page, request }) => {
  // Sam acts first, with a spell save DC of 14 (8 + 3 + 3). Walter Brask adds nothing to a Strength saving throw or
  // check, and has a Dagger and nothing that reaches farther: 12 fails every roll he makes against it.
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [4, 2], ["Entangle", "Ensnaring Strike"]) },
      sarah: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
      walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
    },
    "sam",
  );
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");

  // The screen says what the app keeps of Entangle before it is cast.
  await button(page, "Cast").click();
  await spell(page, "Entangle").click();
  await expect(screen(page).locator("[data-cast-keeps]")).toContainText("On a failed saving throw: The target is Restrained for a minute, while Entangle is held, with an action and a Strength (Athletics) check against the caster's spell save DC to break free.");
  await card(page, "Walter Brask").click();
  await button(page, "Cast Entangle").click();
  await expect(card(page, "Walter Brask")).toContainText("restrained", { timeout: 15_000 });

  // His turn: nobody is within his reach and a Dagger reaches nobody, so his action goes to the check. It fails.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await expect(lines(page).filter({ hasText: "Walter Brask strains to break free of Entangle." })).toHaveCount(1);
  const first = await stateOf(request, at);
  const strained = diceOf(first).findLast((d) => d.use?.personId === at.walter)!;
  expect(strained.use).toMatchObject({ action: "break-free" });
  expect(strained.use!.saves![0]).toMatchObject({ ability: "str", skill: "athletics", dc: 14, dice: [12], bonus: 0, success: false });
  expect(diceOf(first).some((d) => d.attack?.personId === at.walter)).toBe(false);
  await expect(card(page, "Walter Brask")).toContainText("restrained");
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 20_000 });

  // Sam walks up, strikes him, and casts Ensnaring Strike on the hit: Entangle is let go of for it, and the vines
  // hold him in its place. The Dagger does 5.
  await json(await request.post(`${storyOf(at)}/book/attack`, { data: { personId: at.sam, targetId: at.walter, attack: "Dagger" } }));
  const snared = diceOf(await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sam, spell: "Ensnaring Strike", targets: [at.walter] } }))).at(-1)!;
  expect(snared.cast!.results[0]!.save).toMatchObject({ ability: "str", success: false });
  expect(snared.gives).toMatchObject([{ what: "restrained", personId: at.walter, by: at.sam, source: "Ensnaring Strike", breaks: 14, starts: { count: 1, sides: 6, kind: "Piercing" } }]);
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  await expect(card(page, "Walter Brask")).toContainText("restrained");

  // As his turn begins the vines do 1d6, a 3. Sam stands within his reach now, so he strikes back, with Disadvantage.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  const after = await stateOf(request, at);
  const vines = diceOf(after).findLast((d) => d.began)!;
  expect(vines.book).toMatchObject({ type: "damage", personId: at.walter, amount: 3, kind: "Piercing", taken: 3, from: "Ensnaring Strike" });
  expect(hpOf(after, at.walter)).toBe(80 - 5 - 3);
  const back = diceOf(after).findLast((d) => d.attack?.personId === at.walter)!;
  expect(back.attack).toMatchObject({ targetId: at.sam, mode: "disadvantage" });
  // The short line says what did it, and the reason with its dice is behind "Dice".
  const short = lines(page).filter({ hasText: "takes 3 Piercing damage from Ensnaring Strike." });
  await expect(short).toHaveCount(1);
  await expect(short).toContainText("Ensnaring Strike: 1d6 as their turn begins, 3.");
});
